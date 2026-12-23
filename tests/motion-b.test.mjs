// Animation B (light on the stones, Sparkle Line close-ups only): js/glints.js. Source-level pins (the browser behaviour is checked on the preview).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const JS = read('js/glints.js'), HTML = read('index.html')
const CODE = JS.replace(/\/\*[\s\S]*?\*\//g, '')
const STONES = (() => { const m = CODE.match(/var STONES = (\{[\s\S]*?\n  \})/); return vm.runInNewContext('(' + m[1] + ')') })()

test('glints.js is loaded once and does not touch price, bag, checkout or the api', () => {
  assert.equal((HTML.match(/<script src="\/js\/glints\.js\?v=\d+" defer><\/script>/g) || []).length, 1)
  assert.doesNotMatch(CODE, /fetch\(|XMLHttpRequest|\/api\/|£|price|checkout|data-kl-add|localStorage|sendBeacon/i)
  assert.doesNotMatch(read('js/storefront.js'), /glints|klgl/)
})

test('only real Sparkle Line close-ups are marked; never the faulty renders 81006, 81009, 81014', () => {
  const cards = JSON.parse(read('data/cards.json')), cards2 = Array.isArray(cards) ? cards : cards.cards
  const keys = Object.keys(STONES)
  assert.ok(keys.length >= 2)
  for (const k of keys) {
    const bc = k.split('_')[0]
    assert.ok(!['81006', '81009', '81014'].includes(bc), k)
    const c = cards2.find((x) => x.barcode === bc)
    assert.ok(c && c.line === 'Sparkle Line', k)
    assert.ok((c.photos || []).some((p) => p.src === '/img/fam/' + k), 'the file is one of the card photos: ' + k)
    for (const [x, y] of STONES[k].p) assert.ok(x > 3 && x < 97 && y > 3 && y < 97, k + ' ' + x + ',' + y)
    assert.ok(STONES[k].p.length <= 8, 'a few glints, not a shower')
  }
})

test('only transform and opacity move; one pass of at most 1.3 s; reduced motion draws nothing', () => {
  assert.match(CODE, /@keyframes klgl\{0%\{opacity:0;transform:scale\(\.3\)\}45%\{opacity:\.8;transform:scale\(1\)\}100%\{opacity:0;transform:scale\(\.6\)\}\}/)
  assert.match(CODE, /animation:klgl \.8s ease-out both;animation-delay:var\(--d\)/)
  assert.doesNotMatch(CODE.match(/@keyframes klgl[^']*/)[0], /left|top|width|height|margin|filter|blur|background/)
  const maxDelay = Math.max(...Object.values(STONES).map((a) => (a.p.length - 1) * 80))
  assert.ok(maxDelay + 800 <= 1300, 'last glint ends within 1.3 s: ' + (maxDelay + 800))
  assert.match(CODE, /var PLAY_MS = 1300/)
  assert.match(CODE, /prefers-reduced-motion:reduce\)\{\.kl-gl\{display:none\}/)
  assert.match(CODE, /if \(!key \|\| played\[key\] \|\| still\(\)\) return/)
  assert.match(CODE, /if \(still\(\) \|\| !W\.IntersectionObserver\) return/)
})

test('the layer takes no taps, is hidden from screen readers, plays once per photo per visit, at 70% in view', () => {
  assert.match(CODE, /\.kl-gl\{[^}]*pointer-events:none/)
  assert.match(CODE, /setAttribute\('aria-hidden', 'true'\)/)
  assert.match(CODE, /played\[key\] = 1/)
  assert.match(CODE, /intersectionRatio >= 0\.7/)
  assert.doesNotMatch(CODE, /setInterval|requestAnimationFrame|mousemove|pointermove|scroll'/)
})

test('the glint is sized to the stone, not the photo: 81013_2 pave stones about 4% wide, 81004_2 marquise 6%; the line is 1px', () => {
  assert.equal(STONES['81013_2.jpg'].s, 4)
  assert.equal(STONES['81004_2.jpg'].s, 6)
  for (const k of Object.keys(STONES)) assert.ok(STONES[k].s >= 3 && STONES[k].s <= 7, k + ' size')
  assert.match(CODE, /width:var\(--s\);aspect-ratio:1/)
  assert.match(CODE, /height:1px;margin-top:-\.5px/)
  assert.doesNotMatch(CODE, /height:[2-9]px/)
  assert.match(CODE, /style\.setProperty\('--s', STONES\[key\]\.s \+ '%'\)/)
})
