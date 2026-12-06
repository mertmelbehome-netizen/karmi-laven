// Gift boxes (O&W plan orchestrator/outputs/2026-12-05_karmi_giftbox_plan.md, update 6 Dec): an empty "KL by Melbe" box,
// two sizes. K-179 (Mert 6 Dec 2026, relayed by Komuta): small £2, large £4, both sold. A flat group carries ONE price,
// so two flat groups, no schema change: S (200 p) and L (400 p; one-letter keys = DB karmi_online_groups CHECK ^[A-Z]$). They SHIP DARK until K-180 (do boxes count toward
// free delivery?) is answered and stock exists (K&D N1); false is the proposal and must be confirmed in the enable PR.
//   * dark: the loaded table, /api/stock's view and every price are exactly what they are without the boxes;
//   * a group may carry each null only while dark (the single price-less G of #189 is gone);
//   * enabled (test-only table): own price per size, min 1, never on the 10+ ladder, in or out of the free-delivery
//     basis per counts_to_free_shipping, also with rings R in the same bag (three flat groups at once).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LADDERS, loadLadders, publicLadders, priceUnits, shipBasis, shippingFeeP, flatMinShortfall, cartSummary, progress } from '../api/_pricing.js'

const RAW = JSON.parse(readFileSync(new URL('../ladders.json', import.meta.url), 'utf8'))
const BOX = (label, each) => ({ label, unit_name: 'box', each, min_qty: 1, counts_to_tier: false, counts_to_free_shipping: false, addon_only: true, display_rule: false, barcodes: [], enabled: false })
const withoutBoxes = () => { const r = structuredClone(RAW); delete r.flat_groups.S; delete r.flat_groups.L; return r }
const enabled = (ship = false, rings = false) => {
  const r = structuredClone(RAW)
  for (const k of ['S', 'L']) { r.flat_groups[k].enabled = true; r.flat_groups[k].counts_to_free_shipping = ship; r.flat_groups[k].barcodes = ['TEST-' + k] }
  if (rings) r.flat_groups.R.enabled = true
  return loadLadders(r).table
}
const unit = (group, unitP) => () => ({ ladder: false, unitP, group })
const n = (k, f) => Array.from({ length: k }, f)
const gs = unit('S', 1), gl = unit('L', 1), ring = unit('R', 299), b = unit('B', 800)
const fee = (u, t) => { const tot = priceUnits(u, t); const sb = shipBasis(u, tot, t); return { tot, fee: shippingFeeP(sb.amountP, sb.units, t), sb } }

test('ladders.json: S £2 and L £4 (K-179), dark, min 1, off the 10+ ladder; no price-less G left', () => {
  assert.deepEqual(RAW.flat_groups.S, BOX('Small gift boxes', 200))
  assert.deepEqual(RAW.flat_groups.L, BOX('Large gift boxes', 400))
  assert.equal('G' in RAW.flat_groups, false)
})

test('dark boxes change nothing: loaded table and served view equal the ones without them', () => {
  assert.ok(LADDERS, 'ladders.json still loads')
  const t = loadLadders(withoutBoxes()).table
  assert.ok(t)
  assert.equal(JSON.stringify(publicLadders(LADDERS)), JSON.stringify(publicLadders(t)))
  for (const k of ['S', 'L']) assert.equal(Object.prototype.hasOwnProperty.call(LADDERS.flatGroups, k), false)
})

test('price-less group: allowed only while dark; on + null, 0 and a text price fail closed', () => {
  const r = structuredClone(RAW); r.flat_groups.X = { ...BOX('Test', null) }
  assert.equal(loadLadders(r).ok, true)
  r.flat_groups.X.enabled = true
  assert.match(String(loadLadders(r).error), /each must be a positive integer \(pence\) before enabled: true/)
  for (const bad of [0, '200', 2.5]) { const z = structuredClone(RAW); z.flat_groups.S.each = bad; assert.equal(loadLadders(z).ok, false, String(bad)) }
})

test('enabled (test only): each size at its own price, min 1 never short, served view lists both', () => {
  const t = enabled()
  let u = [gs()]; assert.equal(priceUnits(u, t), 200); assert.equal(u[0].price, 200)
  u = [gl()]; assert.equal(priceUnits(u, t), 400)
  u = [...n(2, gs), ...n(3, gl), b()]; assert.equal(priceUnits(u, t), 2 * 200 + 3 * 400 + 800)
  assert.deepEqual(flatMinShortfall([gs(), gl()], t), [])
  const v = publicLadders(t).flat_groups
  assert.deepEqual(Object.keys(v).sort(), ['L', 'S'])
  assert.deepEqual([v.S.each, v.L.each], [200, 400])
})

test('boxes never count toward the 10+ price: 9 pieces + 2 boxes stay at the 1-9 price', () => {
  const t = enabled()
  const u = [...n(9, b), gs(), gl()]
  assert.equal(priceUnits(u, t), 9 * 800 + 600)
  assert.ok(u.filter((x) => x.pool === 'B').every((x) => x.price === 800))
  const s = cartSummary([...n(9, b), gs(), gl()], t)
  assert.equal(s.tier_units, 9); assert.equal(s.tier_unlocked, false); assert.equal(s.to_unlock, 1)
  assert.equal(progress([...n(9, b), gs(), gl()], t).lines[0].startsWith('Add 1 more'), true)
})

test('free delivery (live rule, free from the £30 paid): boxes out of the basis when false, in when true', () => {
  // 3 pieces £24 + 2 large boxes £8 = £32 paid
  const bag = () => [...n(3, b), ...n(2, gl)]
  let r = fee(bag(), enabled(false))
  assert.equal(r.tot, 3200); assert.deepEqual(r.sb, { amountP: 2400, units: 3 }); assert.equal(r.fee, enabled(false).freeShip.feeP, 'proposal: boxes cannot lift a bag over £30')
  r = fee(bag(), enabled(true))
  assert.deepEqual(r.sb, { amountP: 3200, units: 5 }); assert.equal(r.fee, 0)
  const off = enabled(false)
  assert.equal(cartSummary(bag(), off).shipping_pence, off.freeShip.feeP, 'the bag view charges delivery the same way')
  assert.equal(cartSummary(bag(), enabled(true)).shipping_pence, 0)
})

test('three flat groups in one bag: rings R + both boxes + pieces', () => {
  const t = enabled(false, true)
  const u = [...n(5, ring), gs(), gl(), ...n(2, b)]
  assert.equal(priceUnits(u, t), 5 * 400 + 200 + 400 + 2 * 800)
  assert.deepEqual(shipBasis(u, 4200, t), { amountP: 3600, units: 7 }, 'rings count (K-070), boxes do not')
  const short = flatMinShortfall([...n(4, ring), gs(), gl()], t)
  assert.deepEqual(short.map((x) => x.group), ['R'], 'only the rings minimum can be short')
  assert.throws(() => priceUnits([...n(4, ring), gs()], t), /rings_min_5/)
  const s = cartSummary([...n(5, ring), gs(), gl(), ...n(2, b)], t)
  assert.equal(s.tier_units, 2)
  assert.deepEqual(s.groups.map((g) => `${g.group}:${g.qty}x${g.each_charged}`), ['B:2x800', 'L:1x400', 'R:5x400', 'S:1x200'])
})

test('every flat group key is one capital letter (DB karmi_online_groups CHECK ^[A-Z]$ + online_group FK)', () => {
  for (const k of Object.keys(RAW.flat_groups)) assert.match(k, /^[A-Z]$/, k)
})
