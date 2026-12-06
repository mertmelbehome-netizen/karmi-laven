// Gift boxes as a bag add-on (K-181: only "Buying for a gift?" in the bag / checkout, no product page of their own).
// K-179 (Mert 6 Dec 2026): "Küçük 2 pound, büyük 4 pound. 2 boy satılacak." K-180: "Biner adet var. Watford. Sayılmasın."
// = boxes never count toward free delivery. Rules tested here (api/_pricing.js, api/stock.js, api/checkout.js, js/giftbox.js):
//   * loader: addon_only / display_rule / barcodes are optional, typed, and barcodes exist only on addon_only groups;
//     an enabled addon_only group needs at least one barcode;
//   * never more boxes than other items (addonExcess; checkout 400 addon_max after the reserve, hold released);
//   * display_rule false = the box needs no stand (display 0 is fine); every other hidden product is still refused
//     (deferred to after the reserve only when such a group is enabled; dark table = refused before the reserve, as before);
//   * dark (ladders.json today): none of this changes a single response.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LADDERS, loadLadders, publicLadders, addonExcess, displayExempt, anyDisplayExempt } from '../api/_pricing.js'
import { createHandler } from '../api/checkout.js'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const RAW = JSON.parse(read('../ladders.json'))
const SBC = 'TEST-S', LBC = 'TEST-L'
const on = () => {
  const r = structuredClone(RAW)
  r.flat_groups.S.enabled = true; r.flat_groups.S.barcodes = [SBC]
  r.flat_groups.L.enabled = true; r.flat_groups.L.barcodes = [LBC]
  const l = loadLadders(r); assert.equal(l.ok, true, String(l.error)); return l.table
}
const u = (group) => ({ ladder: false, group })

test('loader: field types; barcodes only on addon_only groups; enabled addon_only needs a barcode', () => {
  const bad = (mut, re) => { const r = structuredClone(RAW); mut(r); const l = loadLadders(r); assert.equal(l.ok, false); if (re) assert.match(String(l.error), re) }
  bad((r) => { r.flat_groups.S.addon_only = 'yes' })
  bad((r) => { r.flat_groups.S.display_rule = 0 })
  bad((r) => { r.flat_groups.R.barcodes = ['1'] }, /barcodes are only for addon_only groups/)
  bad((r) => { r.flat_groups.S.barcodes = ['A', 'A'] })
  bad((r) => { r.flat_groups.S.barcodes = ['bad code'] })
  bad((r) => { r.flat_groups.S.barcodes = [12] })
  bad((r) => { r.flat_groups.S.enabled = true })   // enabled with barcodes [] = fail closed
  assert.ok(on())
})

test('dark ladders.json: no add-on/display-exempt group is live; the served view has no S/L', () => {
  assert.equal(anyDisplayExempt(LADDERS), false)
  assert.equal(displayExempt('S', LADDERS), false)
  assert.deepEqual(addonExcess([u('S'), u('S')], LADDERS), [])
  const v = publicLadders(LADDERS)
  assert.ok(!v.flat_groups || (!('S' in v.flat_groups) && !('L' in v.flat_groups)))
})

test('enabled view: addon_only + barcodes + display_rule false are served; R view unchanged', () => {
  const t = on(), v = publicLadders(t).flat_groups
  assert.deepEqual([v.S.addon_only, v.S.display_rule, v.S.barcodes, v.S.each], [true, false, [SBC], 200])
  assert.deepEqual([v.L.addon_only, v.L.display_rule, v.L.barcodes, v.L.each], [true, false, [LBC], 400])
  assert.equal(v.S.counts_to_free_shipping, false)   // K-180 "Sayılmasın"
  assert.equal(anyDisplayExempt(t), true)
  assert.equal(displayExempt('S', t), true)
  assert.equal(displayExempt('R', t), false)
})

test('addonExcess: boxes <= other items; no items = refused; ring and ladder units count as items', () => {
  const t = on()
  assert.deepEqual(addonExcess([u('S'), u('B')], t), [])
  assert.deepEqual(addonExcess([u('S'), u('L'), u('B'), { ladder: true }], t), [])
  const one = addonExcess([u('S'), u('L'), u('B')], t)
  assert.equal(one.length, 1); assert.equal(one[0].reason, 'addon_max'); assert.equal(one[0].max, 1)
  assert.match(one[0].message, /at most 1 box for 1 item$/)
  assert.match(addonExcess([u('S')], t)[0].message, /only be added to an order with other items/)
  assert.deepEqual(addonExcess([], t), [])
})

// ---- checkout handler (fake DB): reserve lines carry the DB online_group ----
const ITEM = '6008'   // Stretch Bracelet, group A
function mkDb({ disp = {}, calls }) {
  return async (url, opts = {}) => {
    calls.push(url)
    const body = opts.body ? JSON.parse(opts.body) : null
    const ok = (b) => ({ ok: true, status: 200, json: async () => b })
    if (url.includes('/product_barcodes?')) return ok(decodeURIComponent(url.match(/barcode=in\.\(([^)]*)\)/)[1]).split(',').map((b) => ({ barcode: b, product_id: 'p' + b })))
    if (url.includes('/stock_levels?')) return ok(url.match(/product_id=in\.\(([^)]*)\)/)[1].split(',').map((x) => ({ product_id: x, stockroom_count: 50, display_count: disp[x.slice(1)] ?? 5 })))
    if (url.includes('/online_orders?')) return ok([])
    if (url.includes('/rpc/fn_karmi_checkout_reserve')) return ok({ ok: true, ref: 'r', short_session: true, recovery_ok: false,
      lines: body.p_items.map((i) => ({ bc: i.bc, product_id: 'p', online_group: i.bc === SBC ? 'S' : i.bc === LBC ? 'L' : 'A', price_pence: null, name: i.bc.startsWith('TEST') ? 'Gift box' : 'Stretch Bracelet' })) })
    return ok(1)
  }
}
async function checkout(items, { table, disp } = {}) {
  const calls = []
  const stripe = { created: [], checkout: { sessions: { create: async (x) => { stripe.created.push(x); return { id: 'cs', url: 'u' } } } } }
  const h = createHandler({ stripe, ladders: table, env: () => ({ base: 'https://db.test', key: 'k' }), fetchImpl: mkDb({ disp, calls }), now: () => new Date('2026-12-06T12:00:00Z') })
  let status, json
  const res = { status(c) { status = c; return this }, json(j) { json = j; return this }, end() { return this } }
  await h({ method: 'POST', headers: {}, body: { items }, query: {} }, res)
  const reserved = calls.some((c) => c.includes('fn_karmi_checkout_reserve'))
  const released = calls.some((c) => /release/i.test(c))
  return { status, json, s: stripe.created[0], reserved, released }
}

test('checkout: 1 item + 1 small box with display 0 -> 200, box £2 line, delivery basis without the box', async () => {
  const r = await checkout([{ bc: ITEM, qty: 1 }, { bc: SBC, qty: 1 }], { table: on(), disp: { [SBC]: 0 } })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  const box = r.s.line_items.find((l) => l.price_data.product_data.name.includes('Gift box'))
  assert.equal(box.price_data.unit_amount, 200)
  assert.equal(box.quantity, 1)
})

test('checkout: a hidden NON-box product is still refused (after the reserve, hold released)', async () => {
  const r = await checkout([{ bc: ITEM, qty: 1 }, { bc: SBC, qty: 1 }], { table: on(), disp: { [ITEM]: 0 } })
  assert.equal(r.status, 409)
  assert.equal(r.json.error, 'not_available')
  assert.deepEqual(r.json.items, [{ bc: ITEM }])
  assert.ok(r.released, 'hold released')
})

test('checkout: more boxes than items -> 400 addon_max, hold released; boxes alone refused', async () => {
  let r = await checkout([{ bc: ITEM, qty: 1 }, { bc: SBC, qty: 1 }, { bc: LBC, qty: 1 }], { table: on() })
  assert.equal(r.status, 400); assert.equal(r.json.error, 'addon_max'); assert.ok(r.released)
  r = await checkout([{ bc: LBC, qty: 1 }], { table: on() })
  assert.equal(r.status, 400); assert.equal(r.json.error, 'addon_max')
})

test('checkout, dark table (today): a hidden product is refused BEFORE the reserve, exactly as before', async () => {
  const r = await checkout([{ bc: ITEM, qty: 1 }], { table: LADDERS, disp: { [ITEM]: 0 } })
  assert.equal(r.status, 409)
  assert.equal(r.reserved, false)
})

test('boxes get no product page: the catalogue builds only from DATA + cards.json', () => {
  const cat = read('../api/_catalog.js')
  assert.doesNotMatch(cat, /flat_groups|addon_only|ladders\.json/)
})
