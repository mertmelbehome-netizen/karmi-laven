// GA4 Measurement Protocol purchase only with cookie consent (K&D 30 Nov 2026: gate live before GA4_API_SECRET is set).
import { test } from 'node:test'
import assert from 'node:assert/strict'

test('webhook: GA4 MP purchase is sent only when the buyer accepted cookies; Meta CAPI the same', async () => {
  const { default: StripeLib } = await import('stripe')
  const wh = await import('../api/stripe-webhook.js')
  const real = new StripeLib('sk_test_unit')
  const SECRET = 'whsec_unit_test'
  const saved = { ...process.env }
  const realFetch = globalThis.fetch
  const realWarn = console.warn, realLog = console.log, realErr = console.error
  console.warn = console.log = console.error = () => {}
  const stripe = { webhooks: real.webhooks, checkout: { sessions: { listLineItems: async () => ({ data: [{ description: 'Stretch Charm — Rose', quantity: 1, amount_total: 599, price: { product: { metadata: { bc: '6101' } } } }] }) } } }
  const send = async (consent) => {
    const body = JSON.stringify({ id: 'evt_g', type: 'checkout.session.completed', livemode: true,
      data: { object: { id: 'cs_live_g', livemode: true, metadata: consent ? { consent } : {}, customer_details: { email: 'a@b.test' }, amount_total: 599, currency: 'gbp' } } })
    const handlers = {}
    const req = { method: 'POST', headers: { 'stripe-signature': real.webhooks.generateTestHeaderString({ payload: body, secret: SECRET }) },
      on(e, f) { handlers[e] = f; if (e === 'end') setImmediate(() => { handlers.data && handlers.data(Buffer.from(body)); f() }); return this } }
    let status
    const res = { status(c) { status = c; return this }, json() { return this }, send() { return this } }
    const calls = []
    globalThis.fetch = async (url) => {
      calls.push(String(url))
      if (String(url).endsWith('/online_orders')) return { ok: true, status: 201, text: async () => '' }
      return { ok: true, status: 200, json: async () => ({ ok: true, data: {} }), text: async () => '' }
    }
    await wh.createWebhookHandler({ stripe })(req, res)
    return { status, ga: calls.filter((u) => u.includes('google-analytics.com/mp/collect')).length, meta: calls.filter((u) => u.includes('graph.facebook.com')).length }
  }
  try {
    Object.assign(process.env, { STRIPE_WEBHOOK_SECRET: SECRET, OPS_SUPABASE_URL: 'https://db.test', OPS_SUPABASE_SERVICE_KEY: 'k',
      GA4_MEASUREMENT_ID: 'G-UNIT', GA4_API_SECRET: 'unit', META_PIXEL_ID: '1', META_CAPI_TOKEN: 't' })
    delete process.env.OPS_APP_URL
    for (const c of [undefined, 'none', 'rejected']) {
      const r = await send(c)
      assert.equal(r.status, 200, String(c))
      assert.equal(r.ga, 0, `no GA4 purchase without consent (${c})`)
      assert.equal(r.meta, 0, `no CAPI without consent (${c})`)
    }
    const r = await send('accepted')
    assert.equal(r.status, 200)
    assert.equal(r.ga, 1, 'GA4 purchase with consent')
    assert.equal(r.meta, 1, 'CAPI with consent')
  } finally {
    globalThis.fetch = realFetch; console.warn = realWarn; console.log = realLog; console.error = realErr
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
    Object.assign(process.env, saved)
  }
})
