// PR 2 of the animation programme (23 Dec 2026): bag fix (one progress signal), F = category ring + grid fade (js/ring.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const HTML = readFileSync('index.html', 'utf8')
const RING = readFileSync('js/ring.js', 'utf8')
const MOTION = readFileSync('js/motion.js', 'utf8')
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

test('ring.js is loaded deferred, once, after motion.js; no api, no checkout, no price, no storage', () => {
  assert.equal((HTML.match(/<script src="\/js\/ring\.js\?v=\d+" defer><\/script>/g) || []).length, 1)
  assert.ok(HTML.indexOf('/js/ring.js') > HTML.indexOf('/js/motion.js'))
  assert.doesNotMatch(strip(RING), /import\.meta|\/api\/|checkout|fetch\(|XMLHttpRequest|sendBeacon|localStorage|£|\bpence\b/i)
})

test('ring.js: only transform + opacity move; the grid fade is 90 ms out, 260 ms in, 45 ms apart; reduced motion = no movement', () => {
  const s = strip(RING)
  assert.match(s, /transition:transform \.28s[^']*,opacity \.2s linear/)
  assert.doesNotMatch(s, /transition:[^']*(width|height|left|top|margin|padding)/)
  assert.match(s, /duration: 90/); assert.match(s, /duration: 260/); assert.match(s, /\* 45/)
  assert.match(s, /prefers-reduced-motion:reduce\)\{\.kl-ring\{transition:none\}/)
  assert.match(s, /if \(passing \|\| still\(\) \|\| !e\.isTrusted\) return/, 'reduced motion and script clicks pass straight through')
  for (const m of s.matchAll(/duration: (\d+)/g)) assert.ok(Number(m[1]) <= 500)
})

test('ring.js: the chips and what a tap does stay storefront.js\'s (the click is re-sent, not replaced; selected chip is never delayed)', () => {
  const s = strip(RING)
  assert.match(s, /getAttribute\('aria-selected'\) === 'true'\) \{[^}]*return \}/)
  assert.match(s, /b\.click\(\)/)
  assert.doesNotMatch(s, /dataset\.sub\s*=|setAttribute\('aria-selected'/)
})

test('bag: the thin bar is hidden only while the tray shows the same fraction; the 10+ line is not cut off at 375x667 (geometry measured in the browser, see PR)', () => {
  const s = strip(MOTION)
  assert.match(s, /classList\.toggle\('kl-dup', !!same\)/)
  assert.match(s, /!m\.full && fill && Math\.abs\(parseFloat\(fill\.style\.width\) - m\.n \/ m\.from \* 100\) < 1/)
  assert.match(s, /\.shipbar\.kl-dup\{display:none\}/)
  assert.match(s, /\.kl-tray\{padding:2px 0 1px\}/)
})

// ---- quick return (Komuta finding 3): All -> Stone -> All within the 90 ms fade must end on All ----
import vm from 'node:vm'
function rig() {
  const RING = readFileSync('js/ring.js', 'utf8')
  const handlers = {}, anims = []
  const mkAnim = () => { let res; const a = { cancelled: false, finished: new Promise((r) => { res = r }), cancel() { a.cancelled = true; res() }, end() { res() } }; anims.push(a); return a }
  const kid = { getBoundingClientRect: () => ({ height: 100, top: 0, left: 0, width: 50 }), animate: () => mkAnim() }
  const grid = { children: [kid, kid], getBoundingClientRect: () => ({ height: 100 }) }
  const mini = { offsetWidth: 40, getBoundingClientRect: () => ({ left: 0, top: 0, width: 40 }) }
  const chips = {}, clicks = []
  const row = { hidden: false, scrollLeft: 0, scrollTop: 0, getBoundingClientRect: () => ({ left: 0, top: 0 }), classList: { add() {}, remove() {} }, querySelector: () => null, appendChild() {} }
  for (const n of ['all', 'stone']) {
    chips[n] = { sel: n === 'all', getAttribute(a) { return a === 'aria-selected' ? String(this.sel) : null }, closest: (q) => (q.includes('.kl-sub') ? chips[n] : row), querySelector: () => mini }
  }
  const doc = {
    createElement: () => ({ style: {}, setAttribute() {}, dataset: {} }), head: { appendChild() {} }, documentElement: {},
    addEventListener: (t, f) => { handlers[t] = f }, fonts: null,
    querySelector: (q) => (q === '#klBSubs' ? row : q === '#klFamGrid' ? grid : null),
  }
  const win = { matchMedia: () => ({ matches: false }), addEventListener() {}, requestAnimationFrame: (f) => f(), setTimeout: () => 0 }
  vm.runInNewContext(RING, { window: win, document: doc, MutationObserver: class { observe() {} disconnect() {} }, setTimeout: () => 0, Promise })
  // a tap = the capture handler; storefront's own handling = switching aria-selected when the click is let through
  const tap = (n) => {
    let stopped = false
    const ev = { isTrusted: true, target: chips[n], stopImmediatePropagation() { stopped = true }, preventDefault() {} }
    handlers.click(ev)
    if (!stopped && !chips[n].sel) { for (const k of Object.keys(chips)) chips[k].sel = k === n; clicks.push(n) }
    return stopped
  }
  // the re-sent click (passing=true) arrives through the same handler: emulate via chips[n].click
  for (const n of Object.keys(chips)) chips[n].click = () => { handlers.click({ isTrusted: false, target: chips[n], stopImmediatePropagation() {}, preventDefault() {} }); for (const k of Object.keys(chips)) chips[k].sel = k === n; clicks.push(n) }
  return { tap, chips, anims, clicks }
}
const tick = () => new Promise((r) => setImmediate(r))

test('ring.js: All -> Stone -> All inside the fade ends on All, the fades are cancelled, Stone never switches', async () => {
  const r = rig()
  assert.equal(r.tap('stone'), true, 'first tap is held for the fade')
  assert.equal(r.anims.length, 2)
  r.tap('all')                       // back before the 90 ms are over
  r.anims.forEach((a) => a.end?.())
  await tick(); await tick()
  assert.ok(r.anims.every((a) => a.cancelled), 'the running fades are cancelled (cards come back)')
  assert.deepEqual(r.clicks, [], 'Stone was never switched to')
  assert.equal(r.chips.all.sel, true); assert.equal(r.chips.stone.sel, false)
})

test('ring.js: a normal tap still switches once, after the fade', async () => {
  const r = rig()
  assert.equal(r.tap('stone'), true)
  r.anims.forEach((a) => a.end())
  await tick(); await tick()
  assert.deepEqual(r.clicks, ['stone'])
  assert.equal(r.chips.stone.sel, true)
})
