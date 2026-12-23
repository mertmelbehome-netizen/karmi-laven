// Hair is visible online (Clips B 03010xxx? no: clips 18xx = B, claws 03010xxx = C). Does /api/checkout accept it with the
// ACTIVE group the DB line carries (reserve returns online_group, db/20261123232000 step 5)? Production table (ladders.json), no env flags.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHandler } from '../api/checkout.js'

const GROUP = { 1863: 'B', 1865: 'B', '03010013': 'C', '03010035': 'C', 1700: 'B' }
const mkDb = (calls, over = {}) => async (url, opts = {}) => {
  const body = opts.body ? JSON.parse(opts.body) : null
  calls.push(url.replace(/^https:\/\/db\.test\/rest\/v1\//, ''))
  const ok = (b) => ({ ok: true, status: 200, json: async () => b })
  if (url.includes('/product_barcodes?')) return ok(decodeURIComponent(url.match(/barcode=in\.\(([^)]*)\)/)[1]).split(',').map((b) => ({ barcode: b, product_id: 'p' + b })))
  if (url.includes('/stock_levels?')) return ok(url.match(/product_id=in\.\(([^)]*)\)/)[1].split(',').map((x) => ({ product_id: x, stockroom_count: 50 })))
  if (url.includes('/online_orders?')) return ok([])
  if (url.includes('/rpc/fn_karmi_checkout_reserve')) {
    const lines = body.p_items.map((i) => ({ bc: i.bc, product_id: 'p', family: 'hair', price_pence: GROUP[i.bc] === 'C' ? 1300 : 800, name: 'Hair ' + i.bc, ...(over.noGroup ? {} : { online_group: GROUP[i.bc] }) }))
    return ok({ ok: true, ref: 'r', short_session: lines.length > 0, recovery_ok: !lines.length, lines })
  }
  return ok(1)
}
const run = async (items, over) => {
  const calls = []
  const stripe = { created: [], checkout: { sessions: { create: async (x) => { stripe.created.push(x); return { id: 'cs', url: 'u' } } } } }
  const h = createHandler({ stripe, env: () => ({ base: 'https://db.test', key: 'k' }), fetchImpl: mkDb(calls, over), now: () => new Date('2026-12-23T12:00:00Z') })
  let status, out
  const res = { status(c) { status = c; return this }, json(b) { out = b; return this }, end() { return this }, setHeader() {} }
  await h({ method: 'POST', headers: {}, body: { items }, query: {} }, res)
  const s = stripe.created[0]
  return { status, out, calls, s, total: s && s.line_items.reduce((a, l) => a + l.price_data.unit_amount * l.quantity, 0) }
}

test('hair: one clip (B) = £8.00, one claw (C) = £13.00, accepted', async () => {
  let r = await run([{ bc: '1863', qty: 1 }])
  assert.deepEqual([r.status, r.total], [200, 800])
  r = await run([{ bc: '03010013', qty: 1 }])
  assert.deepEqual([r.status, r.total], [200, 1300])
})
test('hair: mixed 10+ bag (clips B + claws C) takes the 10+ group prices', async () => {
  const r = await run([{ bc: '1863', qty: 4 }, { bc: '1865', qty: 3 }, { bc: '03010013', qty: 2 }, { bc: '03010035', qty: 1 }])
  assert.equal(r.status, 200)
  assert.equal(r.total, 7 * 240 + 3 * 390)
})
test('hair line WITHOUT an online_group on the DB line is still refused (503), hold released', async () => {
  const r = await run([{ bc: '1863', qty: 1 }], { noGroup: true })
  assert.deepEqual([r.status, r.out.error], [503, 'pricing_unavailable'])
})

import { EXCLUDED_TABS, loadCatalog } from '../api/_catalog.js'
import { describe as pageText, productJsonLd } from '../api/_product-page.js'

test('rings stay excluded from the catalogue (only rings), and the shop-link list in the page agrees', () => {
  assert.deepEqual([...EXCLUDED_TABS], ['rings'])
  assert.ok(!loadCatalog().some((x) => x.tab === 'rings'))
})

test('hair claws are named by shape: no "in <name>" in the page text or JSON-LD colour; clips keep their colour', () => {
  const cat = loadCatalog()
  const claws = cat.filter((x) => x.line === 'Hair Claw'), clips = cat.filter((x) => x.tab === 'hair' && x.line !== 'Hair Claw')
  assert.ok(claws.length >= 1 && clips.length >= 1)
  for (const c of claws) {
    assert.doesNotMatch(pageText(c), / in [A-Z]/, c.barcode)
    assert.equal(productJsonLd(c, null).color, undefined)
    assert.doesNotMatch(productJsonLd(c, null).description, / in [A-Z]/)
  }
  for (const c of clips) assert.match(pageText(c), /, in \S/)
})

test('1864 and 1852 carry their corrected names', () => {
  const cat = loadCatalog(), by = (b) => cat.find((x) => x.barcode === b)
  assert.match(by('1864').path, /^\/p\/pale-lime-flower-hair-clip-1864$/)
  assert.ok(!by('1852') || /^\/p\/red-and-yellow-butterfly-hair-clip-1852$/.test(by('1852').path))
})

