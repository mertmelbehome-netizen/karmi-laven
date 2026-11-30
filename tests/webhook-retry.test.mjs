// PR #28 port (30 Nov 2026): a paid LIVE order that is not written to ops must make the webhook answer 500, so Stripe
// retries; missing ops config is an error, not a silent skip; the insert has a timeout. Real signature check, faked fetch.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('webhook: insert fails -> 500 (Stripe retries), side steps skipped; config missing -> 500; success -> 200', async () => {
  const { default: StripeLib } = await import('stripe')
  const wh = await import('../api/stripe-webhook.js')
  const real = new StripeLib('sk_test_unit')
  const SECRET = 'whsec_unit_test'
  const saved = { ...process.env }
  const realFetch = globalThis.fetch
  const realWarn = console.warn, realLog = console.log, realErr = console.error
  console.warn = console.log = console.error = () => {}
  process.env.STRIPE_WEBHOOK_SECRET = SECRET
  delete process.env.OPS_APP_URL; delete process.env.META_PIXEL_ID; delete process.env.GA4_MEASUREMENT_ID
  const stripe = { webhooks: real.webhooks, checkout: { sessions: { listLineItems: async () => ({ data: [{ description: 'Stretch Charm — Rose', quantity: 1, amount_total: 599, price: { product: { metadata: { bc: '6101' } } } }] }) } } }
  const body = JSON.stringify({ id: 'evt_r', type: 'checkout.session.completed', livemode: true,
    data: { object: { id: 'cs_live_r', livemode: true, metadata: {}, customer_details: {}, amount_total: 599 } } })
  const send = async () => {
    const handlers = {}
    const req = { method: 'POST', headers: { 'stripe-signature': real.webhooks.generateTestHeaderString({ payload: body, secret: SECRET }) },
      on(e, f) { handlers[e] = f; if (e === 'end') setImmediate(() => { handlers.data && handlers.data(Buffer.from(body)); f() }); return this } }
    let status
    const res = { status(c) { status = c; return this }, json() { return this }, send() { return this } }
    await wh.createWebhookHandler({ stripe })(req, res)
    return status
  }
  const run = async (insertStatus) => {
    const calls = []
    globalThis.fetch = async (url, o = {}) => {
      calls.push({ url: String(url), signal: o.signal })
      if (String(url).endsWith('/online_orders')) return { ok: insertStatus < 300, status: insertStatus, text: async () => 'boom' }
      return { ok: true, status: 200, json: async () => ({ ok: true, data: {} }), text: async () => '' }
    }
    return { status: await send(), calls }
  }
  try {
    process.env.OPS_SUPABASE_URL = 'https://db.test'; process.env.OPS_SUPABASE_SERVICE_KEY = 'k'
    let r = await run(503)
    assert.equal(r.status, 500)
    assert.ok(!r.calls.some((c) => c.url.includes('fn_karmi_flag_late_order')), 'late-order flag waits for the retry')
    assert.ok(r.calls.find((c) => c.url.endsWith('/online_orders')).signal, 'insert has a timeout signal')
    r = await run(201)
    assert.equal(r.status, 200)
    assert.ok(r.calls.some((c) => c.url.includes('fn_karmi_flag_late_order')))
    delete process.env.OPS_SUPABASE_SERVICE_KEY
    r = await run(201)
    assert.equal(r.status, 500)
    assert.ok(!r.calls.some((c) => c.url.endsWith('/online_orders')))
    await assert.rejects(wh.recordOrder({ id: 'cs_x', metadata: {}, customer_details: {} }, { stripeClient: stripe }), /ops config missing/)
  } finally {
    globalThis.fetch = realFetch; console.warn = realWarn; console.log = realLog; console.error = realErr
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
    Object.assign(process.env, saved)
  }
})

test('no import.meta in api/stripe-webhook.js (Vercel CJS rule); insert timeout is 8 s', async () => {
  assert.ok(!readFileSync(new URL('../api/stripe-webhook.js', import.meta.url), 'utf8').includes('import.meta'))
  assert.equal((await import('../api/stripe-webhook.js')).INSERT_TIMEOUT_MS, 8000)
})
