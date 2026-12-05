import Stripe from 'stripe';
import crypto from 'crypto';
import { complete, release, flagLate, overshoot, notifyHeaders, pushNotify } from './_caps-lib.js';
import { fromSession, ATTRIBUTION_KEYS } from './_attribution.js';

const stripe = new Stripe(process.env.STRIPE_SECRET);

// NOTE: The "export const config = { api: { bodyParser: false } }" convention is
// Next.js-ONLY and is completely ignored by @vercel/node plain serverless functions.
// @vercel/node adds Express-like helpers that auto-parse req.body, consuming the
// readable stream before our code runs.
//
// FIX: Read raw bytes via event-based Node.js stream API (req.on('data'/'end')).
// This bypasses any middleware parsing and delivers the verbatim bytes Stripe signed.
// Additionally, vercel.json sets "helpers: false" for this route so @vercel/node
// does not pre-populate req.body and does not interfere with the raw stream.
function rawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const sha = (v) =>
  v ? crypto.createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex') : undefined;

// Aggregate Stripe line items by barcode. Barcode = product metadata.bc; legacy sessions: description "{bc} · {colour}".
export function parseLineItems(lineItems) {
  const byBc = new Map();
  for (const li of lineItems) {
    const desc = li.description || '';
    const sep = desc.indexOf(' · ');
    const pm = (li.price && li.price.product && li.price.product.metadata) || {};
    const bc = pm.bc ? String(pm.bc).trim() : (sep > 0 ? desc.slice(0, sep).trim() : '');
    const name = pm.bc ? desc : (sep > 0 ? desc.slice(sep + 3).trim() : desc);
    const qty = li.quantity || 1;
    const revenue = (li.amount_total || 0) / 100; // £, ex-shipping, post-discount
    const k = bc || name;
    const e = byBc.get(k) || { bc, name, qty: 0, revenue: 0 };
    e.qty += qty;
    e.revenue = Math.round((e.revenue + revenue) * 100) / 100;
    byBc.set(k, e);
  }
  return [...byBc.values()];
}

// Best-effort ops agent_runs row (routine/status/meta). Never throws, never fails the webhook.
export async function opsAgentRun(row, { base = process.env.OPS_SUPABASE_URL, key = process.env.OPS_SUPABASE_SERVICE_KEY, fetchImpl = fetch } = {}) {
  if (!base || !key) return false;
  try {
    const r = await fetchImpl(`${base}/rest/v1/agent_runs`, { method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row) });
    return !!(r && r.ok);
  } catch (e) { console.warn('[stripe-webhook] agent_runs write failed (non-fatal):', e.message); return false; }
}

// New-order push text (owner rule 27 Nov 2026: online orders are picked from the WAT display, so the push carries
// the barcodes): "bc×qty, bc×qty · pick from display", same barcode summed, cut with "+N more" at 160 characters.
// Barcode and quantity only (no customer name / email). Twin of ops-v2 src/lib/order-alert.ts.
export function orderPushDetail(items, max = 160) {
  if (!Array.isArray(items)) return undefined;
  const sums = new Map();
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const q = Math.trunc(Number(it.qty));
    const qty = Number.isFinite(q) && q > 0 ? q : 1;
    const bc = typeof it.bc === 'string' && it.bc.trim() ? it.bc.trim() : 'no barcode';
    sums.set(bc, (sums.get(bc) || 0) + qty);
  }
  if (!sums.size) return undefined;
  const parts = [...sums].map(([bc, n]) => `${bc}×${n}`);
  const tail = ' · pick from display';
  let text = '';
  for (let i = 0; i < parts.length; i++) {
    const next = text ? `${text}, ${parts[i]}` : parts[i];
    const more = parts.length - i - 1;
    const reserve = more > 0 ? ` +${more} more`.length : 0;
    if (next.length + reserve + tail.length > max && text) return `${text} +${parts.length - i} more${tail}`;
    text = next;
  }
  return `${text}${tail}`;
}

// Record the paid order into ops v2 (online_orders) so it can be fulfilled from
// the /orders page (display-first WAT decrement, ops-v2 27 Nov 2026). Idempotent on stripe_session_id.
export const INSERT_TIMEOUT_MS = 8000;

export async function recordOrder(s, { stripeClient = stripe } = {}) {
  const base = process.env.OPS_SUPABASE_URL, key = process.env.OPS_SUPABASE_SERVICE_KEY;
  if (!base || !key) {
    // Port of PR #28 (30 Nov 2026): a paid order must never be lost silently. Throw, so the handler answers 500 and
    // Stripe retries the event (up to 3 days) once the config is fixed.
    console.error('[stripe-webhook] recordOrder: OPS_SUPABASE_URL or OPS_SUPABASE_SERVICE_KEY not set');
    throw new Error('ops config missing: order not recorded');
  }

  // Pull line items to get the per-barcode breakdown + exact line revenue.
  let lineItems = [];
  try {
    const li = await stripeClient.checkout.sessions.listLineItems(s.id, { limit: 100, expand: ['data.price.product'] });
    lineItems = li.data || [];
  } catch (e) {
    console.warn('[stripe-webhook] listLineItems failed (fallback to metadata):', e.message);
  }

  // Aggregate by barcode (parseLineItems).
  let items = parseLineItems(lineItems);
  // A line with no barcode (neither product metadata.bc nor a legacy "{bc} · name" description) cannot be matched to
  // stock: keep the order, log loudly so it is fixed by hand.
  for (const it of items) if (!it.bc) {
    console.warn('[stripe-webhook] line item without a barcode (no metadata.bc, no legacy prefix):', s.id, it.name);
    await opsAgentRun({ routine: 'adhoc:karmi-webhook-no-bc', status: 'error', meta: { session_id: s.id, name: it.name } });
    // Owner-queue alert, same path as the late-order / cap-overshoot alarms (push via /api/orders/notify). No PII.
    await pushNotify('Online order line without a barcode', `Online order line without a barcode: ${it.name} (session ${s.id})`);
  }
  // Fallback to metadata.items ("1077x1,1111x2") if line items were unavailable.
  if (!items.length && s.metadata && s.metadata.items) {
    items = s.metadata.items.split(',').map((p) => {
      const [bc, q] = p.split('x');
      return { bc: (bc || '').trim(), name: '', qty: parseInt(q) || 1, revenue: 0 };
    });
  }

  const d = s.customer_details || {};
  const ship =
    s.shipping_details ||
    (s.collected_information && s.collected_information.shipping_details) ||
    {};
  const row = {
    source: 'karmilaven',
    stripe_session_id: s.id,
    event_id: (s.metadata && s.metadata.event_id) || s.client_reference_id || null,
    customer_name: ship.name || d.name || null,
    email: d.email || null,
    phone: d.phone || null,
    address: ship.address || d.address || null,
    currency: (s.currency || 'gbp').toUpperCase(),
    amount_total: (s.amount_total || 0) / 100,
    shipping_total:
      s.total_details && s.total_details.amount_shipping
        ? s.total_details.amount_shipping / 100
        : 0,
    items,
    store_id: 'WAT',
    status: 'paid',
    // where the order came from (24 Nov 2026): utm_* / landing_path / referrer_host, cleaned again here; only the
    // non-empty ones, so an order with no campaign link writes nothing extra
    ...fromSession(s),
  };

  console.log('[stripe-webhook] recordOrder → inserting session', s.id, 'items:', items.length);
  let insertStatus = null;
  let insertBody = null;
  try {
    const post = (body) => fetch(`${base}/rest/v1/online_orders`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates,return=minimal',
      },
      body: JSON.stringify(body),
      // PR #28 port: a hung ops DB must not hold the function until Vercel kills it (then nothing is logged)
      signal: AbortSignal.timeout(INSERT_TIMEOUT_MS),
    });
    let resp = await post(row);
    // The attribution columns come from ops-v2 migrations 20261124110500 (5 columns) and 20261130130000 (utm_content,
    // 30 Nov 2026). If one is not there yet (PGRST204 / 42703 'column ... does not exist'), the ORDER must still be
    // recorded: first retry without utm_content only (the newest column, so the other fields are kept), then once
    // more without every attribution field.
    if (!resp.ok && ATTRIBUTION_KEYS.some((k) => k in row)) {
      let t = await resp.text().catch(() => '');
      if ('utm_content' in row && /utm_content/.test(t)) {
        console.warn('[stripe-webhook] utm_content column missing, order recorded without it');
        const lessRow = { ...row };
        delete lessRow.utm_content;
        resp = await post(lessRow);
        t = resp.ok ? '' : await resp.text().catch(() => '');
      }
      if (resp.ok) {
        // recorded (without utm_content)
      } else if (/PGRST204|42703|utm_|landing_path|referrer_host/.test(t)) {
        console.warn('[stripe-webhook] attribution columns missing, order recorded without them');
        const plain = { ...row };
        for (const k of ATTRIBUTION_KEYS) delete plain[k];
        resp = await post(plain);
      } else {
        resp = { ok: false, status: resp.status, text: async () => t };
      }
    }
    insertStatus = resp.status;
    // Read body for logging only on non-2xx
    if (!resp.ok) {
      insertBody = await resp.text().catch(() => '(unreadable)');
      console.error('[stripe-webhook] recordOrder ops insert FAILED', insertStatus, insertBody);
      // PR #28 port: before, a failed insert was only logged and Stripe got 200, so the order was lost. Now the
      // handler answers 500 and Stripe retries; the insert is idempotent (ignore-duplicates on stripe_session_id).
      throw Object.assign(new Error(`ops insert failed: ${insertStatus}`), { opsInsertFailed: true });
    } else {
      console.log('[stripe-webhook] recordOrder ops insert OK', insertStatus);
    }
  } catch (e) {
    console.error('[stripe-webhook] recordOrder fetch error:', e.message);
    // Re-throw so Stripe retries the webhook (non-2xx will trigger retry)
    throw e;
  }

  // Best-effort push notification to owner + currently-clocked-in WAT staff.
  // Uses /api/orders/notify which fans out to owner subscriptions AND any WAT
  // staff whose clock_records row has clock_in set and clock_out null today.
  const appUrl = process.env.OPS_APP_URL;
  if (appUrl) {
    try {
      await fetch(`${appUrl}/api/orders/notify`, {
        method: 'POST',
        headers: notifyHeaders(), // + WEBHOOK_SECRET bearer when set (ops-v2 reads the body only then)
        body: JSON.stringify({
          title: 'Yeni online sipariş — Karmi Laven',
          detail: orderPushDetail(items), // barcodes x qty, no customer data
          url: '/orders',
        }),
      });
    } catch (e) {
      console.warn('[stripe-webhook] owner push failed (non-fatal):', e.message);
    }
  }
  return row;
}

// Tell ops v2 about a Stripe refund: the order becomes 'refunded', a part refund leaves a note on it. No stock moves from
// here, ops only wants the session, the charge and the total refunded so far (ops-v2 #1200).
// Throws when ops did not save it: the handler then answers 500 and Stripe sends the event again (up to 3 days). Before,
// a refused or lost call was ignored, the order stayed 'paid' and could be packed and sent after the refund. Sending it
// twice is safe: ops writes one note line per charge and state.
// charge object: https://stripe.com/docs/api/charges/object
export const REFUND_TIMEOUT_MS = 8000;
// A refund for an order ops does not know yet is sent again while the charge is younger than this.
const ORDER_WAIT_MS = 3 * 24 * 3600 * 1000;

export async function handleRefund(charge, { stripeClient = stripe } = {}) {
  // Resolve the checkout session: charge metadata, then the payment intent, then a search by payment intent.
  // A Stripe error is thrown on purpose: "could not look" is not "no order".
  let sessionId = charge.metadata && charge.metadata.stripe_session_id;
  if (!sessionId && charge.payment_intent) {
    const pi = await stripeClient.paymentIntents.retrieve(charge.payment_intent);
    sessionId = (pi.metadata && pi.metadata.stripe_session_id) || null;
    if (!sessionId) {
      const sessions = await stripeClient.checkout.sessions.list({ payment_intent: charge.payment_intent, limit: 1 });
      sessionId = (sessions.data[0] && sessions.data[0].id) || null;
    }
  }
  if (!sessionId) return { skipped: 'no checkout session' }; // not a website order

  const appUrl = process.env.OPS_APP_URL, secret = process.env.WEBHOOK_SECRET;
  if (!appUrl || !secret) throw new Error('OPS_APP_URL or WEBHOOK_SECRET not set');

  const resp = await fetch(`${appUrl}/api/orders/refund`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}` },
    body: JSON.stringify({
      stripe_session_id: sessionId,
      charge_id: charge.id,
      refund_amount: (charge.amount_refunded || 0) / 100,
    }),
    signal: AbortSignal.timeout(REFUND_TIMEOUT_MS),
  });
  const answer = await resp.json().catch(() => null);
  if (!resp.ok || !answer || answer.ok !== true) throw new Error(`ops refund answered ${resp.status}`);
  if (answer.warning) console.warn('[stripe-webhook] refund:', answer.warning, sessionId);
  if (answer.warning === 'order_not_found') {
    // The order itself may still be waiting for a Stripe retry of checkout.session.completed: while the charge is
    // young, ask Stripe to send the refund again (Stripe retries for up to 3 days). An older one is written down for
    // the ops health check (karmi_refund_not_saved) instead of being dropped without a trace.
    const young = charge.created && Date.now() - charge.created * 1000 < ORDER_WAIT_MS;
    if (young) throw new Error('ops does not know the order yet');
    await opsAgentRun({ routine: 'adhoc:karmi-webhook-refund', status: 'error', meta: { charge_id: charge.id, error: 'order_not_found', refund_amount: (charge.amount_refunded || 0) / 100 } });
  }
  return answer;
}

// Order paid after the Christmas cut-off or beyond the 13–15 Dec total (command centre, 22 Nov): NO automatic refund.
// fn_karmi_flag_late_order appends a "FLAG manual check" note to online_orders.fulfilment_note; we log it and push
// the owner/staff notification. Best effort: it never fails the webhook (the order is already recorded).
export async function flagLateOrder(s, { env = { base: process.env.OPS_SUPABASE_URL, key: process.env.OPS_SUPABASE_SERVICE_KEY },
  appUrl = process.env.OPS_APP_URL, fetchImpl = fetch, secret = process.env.WEBHOOK_SECRET } = {}) {
  if (!s || !s.id) return null;
  const r = await flagLate(s.id, { ...env, fetchImpl });
  if (!r.ok) { console.warn('[stripe-webhook] late-order check failed (non-fatal):', r.error); return null; }
  const d = r.data || {};
  if (!d.flagged) return d;
  console.warn('[stripe-webhook] LATE ORDER flagged for manual handling (no refund):', s.id, d.reason);
  if (appUrl) {
    try {
      await fetchImpl(`${appUrl}/api/orders/notify`, {
        method: 'POST',
        headers: notifyHeaders(secret),
        body: JSON.stringify({ title: 'Karmi order needs a manual check', detail: `Christmas rule: ${d.reason}`, url: '/orders' }),
      });
    } catch (e) {
      console.warn('[stripe-webhook] late-order push failed (non-fatal):', e.message);
    }
  }
  return d;
}

// Cap overshoot alarm (F1, K&D 23 Nov): after the order row is written, any product / family of this order whose
// sold + open holds is over its cap (e.g. a webhook so late that the hold had no Stripe session to wait for) is
// logged and pushed via the same /api/orders/notify route. NEVER refunds or cancels. Best effort.
export async function alarmOvershoot(s, { env = { base: process.env.OPS_SUPABASE_URL, key: process.env.OPS_SUPABASE_SERVICE_KEY },
  appUrl = process.env.OPS_APP_URL, fetchImpl = fetch, secret = process.env.WEBHOOK_SECRET } = {}) {
  if (!s || !s.id) return null;
  const r = await overshoot(s.id, { ...env, fetchImpl });
  if (!r.ok) { console.warn('[stripe-webhook] cap overshoot check failed (non-fatal):', r.error); return null; }
  const over = (r.data && Array.isArray(r.data.over)) ? r.data.over : [];
  if (!over.length) return { over };
  // N6: name the product (customer-safe line name + the ordered barcode) so staff can tell which one it is;
  // K3: and the family it belongs to (family_name = display_label from the K-items migration, else the family key).
  const fam = (name, key) => (name ? `${name} (${key})` : key);
  const detail = over.slice(0, 5).map((o) => `${o.kind === 'family'
      ? `family ${fam(o.name, o.family)}`
      : `${o.name || o.family + ' product'}${o.bc ? ` (${o.bc})` : ''} in ${fam(o.family_name, o.family)}`}: `
    + `${o.sold} sold + ${o.held} held > cap ${o.cap}`).join('; ');
  console.warn('[stripe-webhook] CAP OVERSHOOT (manual check, no refund):', s.id, detail);
  if (appUrl) {
    try {
      await fetchImpl(`${appUrl}/api/orders/notify`, {
        method: 'POST',
        headers: notifyHeaders(secret),
        body: JSON.stringify({ title: 'Karmi online cap exceeded: manual check', detail, url: '/orders' }),
      });
    } catch (e) {
      console.warn('[stripe-webhook] overshoot push failed (non-fatal):', e.message);
    }
  }
  return { over };
}

// Online caps reservation (db/20261122230000_karmi_online_caps.sql): hold_ref is set by api/checkout.js.
async function holdCall(fn, s, ...args) {
  const ref = s && s.metadata && s.metadata.hold_ref;
  if (!ref) return;
  const r = await fn(ref, ...args, { base: process.env.OPS_SUPABASE_URL, key: process.env.OPS_SUPABASE_SERVICE_KEY });
  if (!r.ok) console.warn('[stripe-webhook] hold', fn.name, 'failed (non-fatal):', r.error);
}

// Cookie consent the buyer gave on the storefront, carried in the Stripe session metadata by
// api/checkout.js (21 Nov 2026). Sessions created before that have no field = no consent.
function hasConsent(s) {
  return !!(s && s.metadata && s.metadata.consent === 'accepted');
}

// Link the buyer's email ↔ their anonymous browsing session in ops-v2 funnel_events.
// This is a legit soft opt-in: the customer completed a purchase. Fire-and-forget +
// fully wrapped — it can NEVER affect order recording or the webhook response.
async function linkFunnelIdentity(s) {
  if (!hasConsent(s)) return; // PECR: no browsing<->buyer link without cookie consent
  try {
    const email = s.customer_details && s.customer_details.email;
    const klSid = s.metadata && s.metadata.kl_sid;
    if (!email) return; // nothing to link without an email
    await fetch('https://melbehome-ops-v2.vercel.app/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_type: 'purchase',
        email,
        session_id: klSid || null,
        cart_value: (s.amount_total || 0) / 100,
      }),
    }).catch(() => {});
  } catch (e) {
    console.warn('[stripe-webhook] funnel identity link failed (non-fatal):', e.message);
  }
}

export function createWebhookHandler({ stripe: stripeClient = stripe } = {}) {
return async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let event;
  try {
    // Read raw bytes via Node.js stream events — the only reliable way to get the
    // verbatim body bytes that Stripe signed on a plain @vercel/node function.
    const buf = await rawBody(req);
    const sig = req.headers['stripe-signature'];
    event = stripeClient.webhooks.constructEvent(buf, sig, process.env.STRIPE_WEBHOOK_SECRET);
    console.log('[stripe-webhook] signature verified, event type:', event.type, 'id:', event.id);
  } catch (e) {
    console.error('[stripe-webhook] signature verify failed:', e.message);
    return res.status(400).send(`Webhook Error: ${e.message}`);
  }

  // LIVEMODE GUARD (after the signature check): a verified TEST-mode event never touches ops, holds, caps, funnel or
  // ad pixels. Only the barcode/qty/name breakdown is logged (no email, no customer details). livemode comes from the
  // verified event / its session object only.
  const obj = event.data && event.data.object;
  if (event.livemode === false || (obj && obj.livemode === false)) {
    if (event.type === 'checkout.session.completed' && obj && obj.id) {
      try {
        const li = await stripeClient.checkout.sessions.listLineItems(obj.id, { limit: 100, expand: ['data.price.product'] });
        const its = parseLineItems(li.data || []).map((i) => ({ bc: i.bc, qty: i.qty, name: i.name }));
        console.log(`[stripe-webhook] test-mode session ${obj.id}: items ${JSON.stringify(its)}`);
      } catch (e) { console.log(`[stripe-webhook] test-mode session ${obj.id}: line items unavailable`); }
    }
    return res.status(200).json({ received: true, test_mode: true });
  }

  if (event.type === 'checkout.session.completed') {
    const s = event.data.object;
    const value = (s.amount_total || 0) / 100,
      currency = (s.currency || 'gbp').toUpperCase();
    const d = s.customer_details || {};

    // Online caps reservation FIRST: link it to this session (if checkout.js could not) and mark it complete, so it
    // keeps counting even if writing the order below fails (F1). Once the order row exists the order counts instead.
    // Best effort, never blocks.
    await holdCall(complete, s, s.id);

    // Record order → ops v2 (stock decrement happens on manual fulfilment). If it is not recorded, answer 500 so
    // Stripe retries this event (PR #28 port, 30 Nov 2026); the side steps below run on the retry that records it.
    try {
      await recordOrder(s, { stripeClient });
    } catch (e) {
      console.error('[stripe-webhook] order NOT recorded, asking Stripe to retry:', e.message);
      return res.status(500).json({ error: 'order not recorded, retry' });
    }

    // Late Christmas order (e.g. paid through a recovery link issued before 13 Dec): flag for manual handling.
    await flagLateOrder(s);

    // Cap overshoot (sold + held > cap) → warning + push for manual handling. Never refunds.
    await alarmOvershoot(s);

    // Link buyer email ↔ browsing session (funnel identity). Fully wrapped, best-effort.
    await linkFunnelIdentity(s);

    // Meta Conversions API (server-side, accurate ROI)
    // Meta CAPI only with cookie consent (PECR, 21 Nov 2026): no hashed e-mail/phone to Meta otherwise.
    if (hasConsent(s) && process.env.META_PIXEL_ID && process.env.META_CAPI_TOKEN) {
      await fetch(
        `https://graph.facebook.com/v19.0/${process.env.META_PIXEL_ID}/events?access_token=${process.env.META_CAPI_TOKEN}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            data: [
              {
                event_name: 'Purchase',
                event_time: Math.floor(Date.now() / 1000),
                action_source: 'website',
                event_source_url: 'https://karmilaven.com/',
                event_id:
                  (s.metadata && s.metadata.event_id) || s.client_reference_id || s.id,
                user_data: {
                  em: sha(d.email),
                  ph: sha((d.phone || '').replace(/\D/g, '')),
                },
                custom_data: { value, currency },
              },
            ],
          }),
        },
      ).catch((e) => console.warn('[stripe-webhook] Meta CAPI failed (non-fatal):', e.message));
    }

    // GA4 Measurement Protocol (server-side). Only with cookie consent, like Meta CAPI (PECR; K&D 30 Nov 2026: this gate
    // must be live BEFORE GA4_API_SECRET is set). Without consent no purchase hit goes to Google.
    if (hasConsent(s) && process.env.GA4_MEASUREMENT_ID && process.env.GA4_API_SECRET) {
      await fetch(
        `https://www.google-analytics.com/mp/collect?measurement_id=${process.env.GA4_MEASUREMENT_ID}&api_secret=${process.env.GA4_API_SECRET}`,
        {
          method: 'POST',
          body: JSON.stringify({
            client_id: s.id,
            events: [{ name: 'purchase', params: { currency, value, transaction_id: s.id } }],
          }),
        },
      ).catch((e) => console.warn('[stripe-webhook] GA4 failed (non-fatal):', e.message));
    }
  }

  // ── charge.refunded → the order is marked refunded in ops v2 (full or part refund) ──
  // Error rows carry refund_amount (the charge's running refunded total, £): the ops check karmi_refund_not_saved then
  // finds a second refund on the same charge that failed after a first one was saved (ops-v2 #1205 N1).
  if (event.type === 'charge.refunded') {
    try {
      await handleRefund(event.data.object, { stripeClient });
    } catch (e) {
      console.error('[stripe-webhook] refund NOT saved, asking Stripe to retry:', event.data.object.id, e.message);
      await opsAgentRun({ routine: 'adhoc:karmi-webhook-refund', status: 'error', meta: { charge_id: event.data.object.id, error: e.message, refund_amount: (event.data.object.amount_refunded || 0) / 100 } });
      return res.status(500).json({ error: 'refund not saved, retry' });
    }
  }

  // ── checkout.session.expired → free the online caps reservation early (it also expires on its own after 40 min).
  // Requires this event to be enabled on the Stripe webhook endpoint; harmless if it is not.
  if (event.type === 'checkout.session.expired') {
    await holdCall(release, event.data.object);
  }

  res.status(200).json({ received: true });
};
}

export default createWebhookHandler();
