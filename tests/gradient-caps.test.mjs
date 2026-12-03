// Gradient online unit caps (3 Dec 2026, merch 2026-12-03_karmi_lux_cobra_caps_5.md, T2 Mert, K&D agreed):
// api/_gradient.js GRADIENT_CAPS = barcode -> max units sold ONLINE from GRADIENT_CAPS_FROM. /api/stock and /api/checkout
// both go through api/_stock-lib.js withGradientCaps(), so the page and the payment step use the same number.
// Pieces without an entry stay uncapped (live WAT available only).
import './fixtures/use-live-table.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GRADIENT, GRADIENT_CAPS, GRADIENT_CAPS_FROM, gradientCap, isGradient } from '../api/_gradient.js'
import { applyGradientCaps, soldByBarcode, withGradientCaps, fetchAvailable, ONLINE_STOCKROOM_BUFFER } from '../api/_stock-lib.js'
import stockHandler from '../api/stock.js'
import { createHandler } from '../api/checkout.js'

const B = ONLINE_STOCKROOM_BUFFER
const LIVE = 30 + 10 - B // stockroom 30 + display 10 − buffer = 37 (6187 live opened 36 before the cap)

/** Fake ops DB. sold = rows of the sold-counter query (or 'fail'); paid = paid-holds rows. Records every URL. */
function fakeDb({ sold = [], paid = [], reserve = { ok: true, ref: 'r', lines: [], short_session: false, recovery_ok: true } } = {}) {
  const calls = []
  const fn = async (url, opts = {}) => {
    calls.push(url)
    const ok = (b) => ({ ok: true, status: 200, json: async () => b })
    const u = decodeURIComponent(url)
    if (u.includes('/product_barcodes?')) {
      const bcs = u.match(/barcode=in\.\(([^)]*)\)/)[1].split(',')
      return ok(bcs.map((b) => ({ barcode: b, product_id: 'p' + b })))
    }
    if (u.includes('/stock_levels?')) {
      const pids = u.match(/product_id=in\.\(([^)]*)\)/)[1].split(',')
      return ok(pids.map((p) => ({ product_id: p, stockroom_count: 30, display_count: 10 })))
    }
    if (u.includes('/online_orders?') && u.includes('source=eq.karmilaven')) {
      if (sold === 'fail') return { ok: false, status: 500, json: async () => ({}) }
      return ok(sold)
    }
    if (u.includes('/online_orders?')) return ok(paid)
    if (u.includes('/rpc/fn_karmi_checkout_reserve')) return ok(reserve)
    if (u.includes('/rpc/')) return ok({ window: { open: true }, items: {} })
    throw new Error('unexpected ' + url)
  }
  fn.calls = calls
  fn.soldCalls = () => calls.filter((c) => decodeURIComponent(c).includes('source=eq.karmilaven'))
  return fn
}

async function stockCall(query, db) {
  process.env.OPS_SUPABASE_URL = 'https://db.test'
  process.env.OPS_SUPABASE_SERVICE_KEY = 'k'
  const real = globalThis.fetch
  globalThis.fetch = db
  try {
    let body
    const res = { setHeader() {}, status() { return this }, json(b) { body = b; return this } }
    await stockHandler({ query }, res)
    return body
  } finally {
    globalThis.fetch = real
  }
}

function checkout(db) {
  const stripe = { created: [], checkout: { sessions: { create: async (p) => { stripe.created.push(p); return { id: 'cs_test_1', url: 'https://pay/x' } } } } }
  const h = createHandler({ stripe, env: () => ({ base: 'https://db.test', key: 'k' }), fetchImpl: db, now: () => new Date('2026-12-04T12:00:00Z') })
  return async (items) => {
    let status, json
    const res = { status(c) { status = c; return this }, json(b) { json = b; return this }, end() { return this } }
    await h({ method: 'POST', headers: {}, body: { items } }, res)
    return { status, json, stripe }
  }
}

test('caps config: 6187=5, 7015=22, 7018=21, 1796=16, 7019=21; all Gradient; 1799 (not on the site) has none; the rest uncapped', () => {
  assert.deepEqual({ ...GRADIENT_CAPS }, { 6187: 5, 7015: 22, 7018: 21, 1796: 16, 7019: 21 })
  for (const bc of Object.keys(GRADIENT_CAPS)) assert.ok(isGradient(bc), `${bc} is a Gradient barcode`)
  assert.equal(gradientCap('1799'), null)
  const uncapped = Object.keys(GRADIENT).filter((bc) => !(bc in GRADIENT_CAPS))
  assert.equal(uncapped.length, Object.keys(GRADIENT).length - 5)
  for (const bc of uncapped) assert.equal(gradientCap(bc), null, bc)
  assert.equal(gradientCap('6101'), null, 'a non-Gradient barcode is never capped here (DB caps)')
  assert.equal(GRADIENT_CAPS_FROM, '2026-12-03T00:00:00Z')
  assert.ok(Object.isFrozen(GRADIENT_CAPS))
})

test('pure maths: min(live, cap − sold), floored at 0; uncapped unchanged; qty parsed like fn_karmi__sold_lines', () => {
  assert.deepEqual(applyGradientCaps({ 6187: 37, 7015: 10, 1267: 37 }, {}), { 6187: 5, 7015: 10, 1267: 37 })
  assert.deepEqual(applyGradientCaps({ 6187: 37, 1267: 37 }, { 6187: 3, 1267: 9 }), { 6187: 2, 1267: 37 })
  assert.deepEqual(applyGradientCaps({ 6187: 37 }, { 6187: 9 }), { 6187: 0 })
  assert.deepEqual(applyGradientCaps({ 6187: 0 }, {}), { 6187: 0 }, 'no live stock stays 0')
  assert.deepEqual(soldByBarcode([{ items: [{ bc: ' 6187 ', qty: 2 }, { bc: '6187', qty: '1' }, { bc: '6187', qty: 'x' }, { bc: '6187', qty: 12345 }] }, { items: null }, null]), { 6187: 3 })
})

test('withGradientCaps: no DB call when nothing capped is asked; counter query = karmilaven, since the cap start, not cancelled/refunded', async () => {
  let db = fakeDb()
  const s = await withGradientCaps(['1267'], { 1267: 37 }, { base: 'https://db.test', key: 'k', fetchImpl: db })
  assert.deepEqual(s, { 1267: 37 })
  assert.equal(db.calls.length, 0)
  db = fakeDb({ sold: [{ items: [{ bc: '6187', qty: 1 }] }] })
  assert.deepEqual(await withGradientCaps(['6187'], { 6187: 37 }, { base: 'https://db.test', key: 'k', fetchImpl: db }), { 6187: 4 })
  const u = decodeURIComponent(db.soldCalls()[0])
  assert.match(u, /source=eq\.karmilaven/)
  assert.match(u, /created_at=gte\.2026-12-03T00:00:00Z/)
  assert.match(u, /or=\(status\.is\.null,status\.not\.in\.\(cancelled,refunded\)\)/)
})

test('/api/stock: capped pieces = min(live, cap); uncapped Gradient pieces unchanged; gradient_capped lists the capped ones', async () => {
  const body = await stockCall({ bc: '6187,7015,7018,1796,1267,1271' }, fakeDb())
  assert.equal(body.ok, true)
  assert.deepEqual(body.stock, { 6187: 5, 7015: 22, 7018: 21, 1796: 16, 1267: LIVE, 1271: LIVE })
  assert.deepEqual(body.gradient_capped, ['6187', '7015', '7018', '1796'])
})

test('/api/stock: units sold online since the cap start come off the cap; cap used up = 0 (card goes like sold-out)', async () => {
  const sold = [{ items: [{ bc: '6187', qty: 3 }, { bc: '1267', qty: 5 }] }, { items: [{ bc: '7015', qty: 22 }] }]
  const body = await stockCall({ bc: '6187,7015,1267' }, fakeDb({ sold }))
  assert.deepEqual(body.stock, { 6187: 2, 7015: 0, 1267: LIVE }, '1267 has no cap: its online sales do not lower it here')
})

test('/api/stock: low live stock wins over the cap; sold counter down = the cap still holds as a ceiling', async () => {
  let body = await stockCall({ bc: '6187,7015' }, fakeDb({ paid: [{ items: [{ bc: '7015', qty: 30 }] }] }))
  assert.equal(body.stock['7015'], LIVE - 30, 'paid holds: live 7 < cap 22')
  body = await stockCall({ bc: '6187,7015,1267' }, fakeDb({ sold: 'fail' }))
  assert.deepEqual(body.stock, { 6187: 5, 7015: 22, 1267: LIVE })
})

test('/api/stock: a call with no capped piece makes no counter query and has no gradient_capped field (unchanged response)', async () => {
  const db = fakeDb()
  const body = await stockCall({ bc: '1267,1271' }, db)
  assert.deepEqual(body.stock, { 1267: LIVE, 1271: LIVE })
  assert.equal('gradient_capped' in body, false)
  assert.equal(db.soldCalls().length, 0)
})

test('checkout: 6 × 6187 is refused with available 5 (the cap); 5 × 6187 goes to Stripe', async () => {
  let r = await checkout(fakeDb())([{ bc: '6187', qty: 6 }])
  assert.equal(r.status, 409)
  assert.deepEqual(r.json, { error: 'out_of_stock', items: [{ bc: '6187', requested: 6, available: 5 }] })
  r = await checkout(fakeDb())([{ bc: '6187', qty: 5 }])
  assert.equal(r.status, 200)
  assert.equal(r.stripe.created.length, 1)
})

test('checkout: earlier online sales count (3 sold -> 3 more refused, 2 fine); uncapped pieces keep the live stock', async () => {
  const sold = [{ items: [{ bc: '6187', qty: 3 }] }]
  let r = await checkout(fakeDb({ sold }))([{ bc: '6187', qty: 3 }])
  assert.equal(r.status, 409)
  assert.deepEqual(r.json.items, [{ bc: '6187', requested: 3, available: 2 }])
  r = await checkout(fakeDb({ sold }))([{ bc: '6187', qty: 2 }, { bc: '1267', qty: 30 }])
  assert.equal(r.status, 200, '30 × uncapped 1267 within live 37')
  r = await checkout(fakeDb({ sold }))([{ bc: '1267', qty: 38 }])
  assert.deepEqual(r.json.items, [{ bc: '1267', requested: 38, available: LIVE }])
})

test('same number: /api/stock and the checkout stock read give the same value for every capped piece', async () => {
  const sold = [{ items: [{ bc: '6187', qty: 1 }, { bc: '7018', qty: 4 }] }]
  const bcs = [...Object.keys(GRADIENT_CAPS), '1267']
  const page = await stockCall({ bc: bcs.join(',') }, fakeDb({ sold }))
  const chk = await fetchAvailable(bcs, { base: 'https://db.test', key: 'k', fetchImpl: fakeDb({ sold }) })
  assert.equal(chk.ok, true)
  assert.deepEqual(chk.stock, page.stock)
  assert.deepEqual(chk.stock, { 6187: 4, 7015: 22, 7018: 17, 1796: 16, 7019: 21, 1267: LIVE })
})

test('page: a capped Gradient qty never becomes "Only N left" (GCAP from gradient_capped)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(html, /var GCAP=\{\};/)
  assert.match(html, /\(Array\.isArray\(data\.gradient_capped\)\?data\.gradient_capped:\[\]\)\.forEach\(function\(bc\)\{ GCAP\[String\(bc\)\]=1; \}\);/)
  assert.match(html, /q<=LOWMAX && !GCAP\[bc\]\) \? \('Only '\+q\+' left'\)/)
})

test('api files stay CommonJS-safe (no import.meta)', () => {
  for (const f of ['_gradient.js', '_stock-lib.js', 'stock.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../api/${f}`, import.meta.url), 'utf8'), /import\.meta/, f)
  }
})
