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
  assert.match(s, /getAttribute\('aria-selected'\) === 'true'\) return/)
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
