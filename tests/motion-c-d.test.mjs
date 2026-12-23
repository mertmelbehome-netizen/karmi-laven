// Motion PR 1 (C fly-to-bag, D tray of 10): rules from orchestrator/outputs/2026-12-23_karmi_animasyon_kurallar.md.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const JS = read('../js/motion.js')
const CODE = JS.replace(/\/\*[\s\S]*?\*\//g, '')   // comments out
const HTML = read('../index.html')

test('motion.js is loaded deferred, once, after the page scripts; no api/ and no checkout reference', () => {
  assert.equal((HTML.match(/<script src="\/js\/motion\.js\?v=\d+" defer><\/script>/g) || []).length, 1)
  assert.doesNotMatch(CODE, /import\.meta|\/api\/|checkout|fetch\(|XMLHttpRequest|sendBeacon/)
})

test('no price in motion.js (D reads the page engine); all of D\'s words sit in KLM_TEXT', () => {
  assert.doesNotMatch(CODE, /£|&pound;|\bGBP\b|\bpence\b/i)
  const body = JS.replace(/var KLM_TEXT = \{[\s\S]*?\n  \}\n/, '')
  assert.doesNotMatch(body, /more for the 10\+ price|price unlocked/)
  assert.match(JS, /var KLM_TEXT = \{[\s\S]*more for the 10\+ price[\s\S]*price unlocked/)
})

test('only transform and opacity animate; every duration <= 500 ms; reduced motion = no movement', () => {
  const frames = [...JS.matchAll(/\.animate\(\[([\s\S]*?)\],\s*\{([^}]*)\}/g)]
  assert.ok(frames.length >= 4)
  for (const [, f, o] of frames) {
    for (const k of f.matchAll(/(\w+)\s*:/g)) assert.ok(['transform', 'opacity', 'offset'].includes(k[1]), 'animated property ' + k[1])
    const d = Number(/duration:\s*(\d+)/.exec(o)[1]); assert.ok(d <= 500, 'duration ' + d)
  }
  assert.doesNotMatch(JS, /transition\s*:|@keyframes|setInterval|requestAnimationFrame/)
  assert.match(JS, /function fly\(bc\) \{\s*if \(still\(\)/)
  assert.match(JS, /open && !still\(\)/)
})

test('CSS injected: flyer and tray are fixed/pointer-less or inside the bag footer; nothing is a tap target', () => {
  assert.match(JS, /\.kl-fly\{position:fixed;[^']*pointer-events:none/)
  assert.doesNotMatch(JS, /onclick|addEventListener\('(?!click')/)   // only the capture click that remembers the tapped button
})

// trayModel: load the file with a stub window and no document
const W = {}
vm.runInNewContext(JS, { window: W })
const M = W.klMotion
const U = (n) => Array.from({ length: n }, (_, i) => ({ bc: 'b' + i }))

test('trayModel: reads the engine numbers; below 10, at 10, above 10; empty and off', () => {
  const s = (o) => Object.assign({ tier_from: 10, units: 3, tier_units: 3, to_unlock: 7, tier_unlocked: false }, o)
  assert.equal(M.trayModel(U(0), s({ units: 0, tier_units: 0 })), null)
  assert.equal(M.trayModel(U(3), null), null)
  assert.equal(M.trayModel(U(3), { units: 3 }), null)
  const a = M.trayModel(U(3), s())
  assert.deepEqual([a.n, a.from, a.full, a.count, a.text, a.slots.length], [3, 10, false, '3 / 10', '7 more for the 10+ price', 3])
  const b = M.trayModel(U(10), s({ units: 10, tier_units: 10, to_unlock: 0, tier_unlocked: true }))
  assert.deepEqual([b.n, b.full, b.count, b.text], [10, true, '10 / 10', '10+ price unlocked'])
  const c = M.trayModel(U(14), s({ units: 14, tier_units: 14, to_unlock: 0, tier_unlocked: true }))
  assert.deepEqual([c.n, c.count, c.slots.length], [10, '10 / 10', 10])
  const d = M.trayModel(U(12), s({ units: 12, tier_units: 6, to_unlock: 4 }))   // rings: units count, tier_units is what counts
  assert.deepEqual([d.n, d.count, d.text, d.slots.length], [6, '6 / 10', '4 more for the 10+ price', 6])   // 12 listed units, only 6 count: 6 slots
  assert.match(JS, /!grp\(l\.bc\)/)   // ungrouped lines (gift box add-ons) are skipped like rings
})

test('wrap: addedFeedback and renderCart are wrapped once and still return the original result', () => {
  const calls = []
  const w = { addedFeedback: (bc) => (calls.push('a' + bc), 'r1'), renderCart: () => (calls.push('r'), 'r2') }
  const doc = { createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), head: { appendChild() {} }, addEventListener() {}, querySelector: () => null }
  vm.runInNewContext(JS, { window: w, document: doc, getComputedStyle: () => ({ display: 'none' }) })
  assert.equal(w.addedFeedback('1'), 'r1'); assert.equal(w.renderCart(), 'r2')
  assert.deepEqual(calls, ['a1', 'r'])
  assert.equal(w.addedFeedback.__klm, true)
})
