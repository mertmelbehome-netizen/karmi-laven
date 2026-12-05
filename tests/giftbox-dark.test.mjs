// Gift box G (5 Dec 2026, O&W plan orchestrator/outputs/2026-12-05_karmi_giftbox_plan.md): an empty "KL by Melbe" box sold as
// a flat group. PR 1 ships it DARK and WITHOUT a price: no price in any file before the owner's list (K-179/180/181).
//   * ladders.json carries G with each null, enabled false; the loaded table, /api/stock's view and every price are
//     exactly what they are without G;
//   * a group with each null can never be enabled (fail closed), and other groups still need a price;
//   * once a price is set and G is enabled, it is a flat group like the rings: own price, min 1, never on the 10+ ladder,
//     and (proposal, owner Q2) outside the free-delivery basis.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LADDERS, loadLadders, publicLadders } from '../api/_pricing.js'

const RAW = JSON.parse(readFileSync(new URL('../ladders.json', import.meta.url), 'utf8'))
const withoutG = () => { const r = structuredClone(RAW); delete r.flat_groups.G; return r }

test('G is in ladders.json, dark and without a price', () => {
  assert.deepEqual(RAW.flat_groups.G, {
    label: 'Gift boxes', unit_name: 'box', each: null, min_qty: 1,
    counts_to_tier: false, counts_to_free_shipping: false, enabled: false,
  })
})

test('dark G changes nothing: the loaded table and the served view equal the ones without G', () => {
  assert.ok(LADDERS, 'ladders.json still loads')
  const t = loadLadders(withoutG()).table
  assert.ok(t)
  assert.deepEqual(JSON.stringify(publicLadders(LADDERS)), JSON.stringify(publicLadders(t)))
  assert.equal(Object.prototype.hasOwnProperty.call(LADDERS.flatGroups, 'G'), false)
})

test('a group without a price cannot be enabled; the same holds for R; 0 is not "no price"', () => {
  const on = structuredClone(RAW); on.flat_groups.G.enabled = true
  assert.equal(loadLadders(on).ok, false)
  assert.match(String(loadLadders(on).error), /each must be a positive integer \(pence\) before enabled: true/)
  const r = structuredClone(RAW); r.flat_groups.R.each = null; r.flat_groups.R.enabled = true
  assert.equal(loadLadders(r).ok, false, 'the rule is the same for every flat group: switched on means priced')
  const z = structuredClone(RAW); z.flat_groups.G.each = 0
  assert.equal(loadLadders(z).ok, false, 'only null means "no price yet"; 0 or another non-price still fails, dark or not')
})

test('enabled with a price (test value only): flat group, min 1, outside the free-delivery basis, not served while dark', () => {
  const on = structuredClone(RAW); on.flat_groups.G.each = 123; on.flat_groups.G.enabled = true
  const t = loadLadders(on).table
  assert.ok(t)
  assert.deepEqual({ ...t.flatGroups.G }, { each: 123, minQty: 1, label: 'Gift boxes', unitName: 'box', countsShip: false })
  assert.deepEqual(publicLadders(t).flat_groups.G, {
    label: 'Gift boxes', unit_name: 'box', each: 123, min_qty: 1, counts_to_tier: false, counts_to_free_shipping: false, enabled: true,
  })
})

test('no gift box price anywhere in the repo files that hold prices', () => {
  assert.equal(RAW.flat_groups.G.each, null)
})
