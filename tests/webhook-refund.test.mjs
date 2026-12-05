// 4 Dec 2026: a refund that ops v2 did not save makes the webhook answer 500, so Stripe sends it again. Before, the answer
// was ignored and the refunded order could still be packed and sent. Real signature check, faked fetch.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const CHARGE = { id: 'ch_1', livemode: true, payment_intent: 'pi_1', amount_refunded: 599, metadata: {} }

async function refund({ charge = CHARGE, ops = { status: 200, body: { ok: true, status: 'refunded' } }, env = {}, sessions = [{ id: 'cs_live_1' }], stripeDown = false, lost = false } = {}) {
  const { default: StripeLib } = await import('stripe')
  const wh = await import('../api/stripe-webhook.js')
  const real = new StripeLib('sk_test_unit')
  const SECRET = 'whsec_unit_test'
  const saved = { ...process.env }, realFetch = globalThis.fetch
  const { warn, log, error } = console
  console.warn = console.log = console.error = () => {}
  Object.assign(process.env, { STRIPE_WEBHOOK_SECRET: SECRET, OPS_APP_URL: 'https://ops.test', WEBHOOK_SECRET: 's', OPS_SUPABASE_URL: 'https://db.test', OPS_SUPABASE_SERVICE_KEY: 'k' })
  for (const [k, v] of Object.entries(env)) if (v === null) delete process.env[k]; else process.env[k] = v
  const calls = []
  globalThis.fetch = async (url, o = {}) => {
    calls.push({ url: String(url), body: o.body ? JSON.parse(o.body) : null, auth: o.headers && o.headers.Authorization, signal: o.signal })
    if (!String(url).endsWith('/api/orders/refund')) return { ok: true, status: 201 }
    if (lost) throw new Error('The operation was aborted due to timeout')
    return { ok: ops.status < 300, status: ops.status, json: async () => { if (ops.body === undefined) throw new Error('not json'); return ops.body } }
  }
  const stripe = { webhooks: real.webhooks,
    paymentIntents: { retrieve: async () => { if (stripeDown) throw new Error('stripe down'); return { metadata: {} } } },
    checkout: { sessions: { list: async () => ({ data: sessions }) } } }
  const payload = JSON.stringify({ id: 'evt_1', type: 'charge.refunded', livemode: true, data: { object: charge } })
  const handlers = {}
  const req = { method: 'POST', headers: { 'stripe-signature': real.webhooks.generateTestHeaderString({ payload, secret: SECRET }) },
    on(e, f) { handlers[e] = f; if (e === 'end') setImmediate(() => { handlers.data && handlers.data(Buffer.from(payload)); f() }); return this } }
  let status
  const res = { status(c) { status = c; return this }, json() { return this }, send() { return this } }
  try {
    await wh.createWebhookHandler({ stripe })(req, res)
  } finally {
    globalThis.fetch = realFetch; Object.assign(console, { warn, log, error })
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
    Object.assign(process.env, saved)
  }
  return { status, ops: calls.filter((c) => c.url.endsWith('/api/orders/refund')), runs: calls.filter((c) => c.url.endsWith('/agent_runs')) }
}

test('a saved refund answers 200 and sends session, charge and total refunded', async () => {
  const r = await refund()
  assert.equal(r.status, 200)
  assert.deepEqual(r.ops[0].body, { stripe_session_id: 'cs_live_1', charge_id: 'ch_1', refund_amount: 5.99 })
  assert.equal(r.ops[0].auth, 'Bearer s')
  assert.ok(r.ops[0].signal, 'the call has a time limit')
  assert.equal(r.runs.length, 0)
})

test('ops refuses, fails, is lost or answers something else: 500 and one error row', async () => {
  for (const o of [{ ops: { status: 500, body: { ok: false } } }, { ops: { status: 401, body: { ok: false } } },
    { ops: { status: 200, body: { ok: false } } }, { ops: { status: 200 } }, { lost: true }]) {
    const r = await refund(o)
    assert.equal(r.status, 500, JSON.stringify(o))
    assert.equal(r.runs.length, 1)
    assert.equal(r.runs[0].body.routine, 'adhoc:karmi-webhook-refund')
    assert.equal(r.runs[0].body.meta.charge_id, 'ch_1')
    assert.equal(r.runs[0].body.meta.refund_amount, 5.99, 'the running refunded total, so ops can tell a second refund from the first')
  }
})

test('Stripe cannot be read or the ops settings are missing: 500, nothing is sent', async () => {
  for (const o of [{ stripeDown: true }, { env: { WEBHOOK_SECRET: null } }, { env: { OPS_APP_URL: null } }]) {
    const r = await refund(o)
    assert.equal(r.status, 500, JSON.stringify(o))
    assert.equal(r.ops.length, 0)
  }
})

test('a charge without a checkout session, or an order ops does not know, is not sent again', async () => {
  let r = await refund({ sessions: [] })
  assert.equal(r.status, 200)
  assert.equal(r.ops.length, 0)
  r = await refund({ ops: { status: 200, body: { ok: true, warning: 'order_not_found', results: [] } } })
  assert.equal(r.status, 200)
})

test('an order ops does not know yet: a young charge is sent again, an older one is written down once', async () => {
  const unknown = { status: 200, body: { ok: true, warning: 'order_not_found', results: [] } }
  const at = (days) => ({ ...CHARGE, created: Math.floor(Date.now() / 1000 - days * 86400) })
  let r = await refund({ charge: at(0.1), ops: unknown })
  assert.equal(r.status, 500)
  assert.equal(r.runs.length, 1)
  assert.equal(r.runs[0].body.meta.charge_id, 'ch_1')
  for (const charge of [at(3.1), CHARGE]) {
    r = await refund({ charge, ops: unknown })
    assert.equal(r.status, 200)
    assert.equal(r.runs.length, 1)
    assert.deepEqual(r.runs[0].body.meta, { charge_id: 'ch_1', error: 'order_not_found', refund_amount: 5.99 })
  }
  r = await refund({ charge: at(0.1) })
  assert.equal(r.status, 200, 'a young charge of a known order is saved at once')
  assert.equal(r.runs.length, 0)
})
