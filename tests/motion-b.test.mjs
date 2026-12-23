// Animation B round 2 (a light passes once over the stones, the marked stones flare in order): js/glints.js.
// Source pins + a timing/area model of the sweep. The pixel result (peak frame at 390 px, 2x) is measured on the preview and sent with the PR.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const JS = read('js/glints.js'), HTML = read('index.html')
const CODE = JS.replace(/\/\*[\s\S]*?\*\//g, '')
const STONES = (() => { const m = CODE.match(/var STONES = (\{[\s\S]*?\n  \})/); return vm.runInNewContext('(' + m[1] + ')') })()
const SWEEP = 1300, FLARE = 520, ASPECT = 1.25

test('glints.js is loaded once and does not touch price, bag, checkout or the api', () => {
  assert.equal((HTML.match(/<script src="\/js\/glints\.js\?v=\d+" defer><\/script>/g) || []).length, 1)
  assert.doesNotMatch(CODE, /fetch\(|XMLHttpRequest|\/api\/|£|price|checkout|data-kl-add|localStorage|sendBeacon/i)
  assert.doesNotMatch(read('js/storefront.js'), /glints|klgl|kllt/)
})

test('only real Sparkle Line close-ups are marked; never the faulty renders 81006, 81009, 81014', () => {
  const cards = JSON.parse(read('data/cards.json')), list = Array.isArray(cards) ? cards : cards.cards
  for (const k of Object.keys(STONES)) {
    const bc = k.split('_')[0]
    assert.ok(!['81006', '81009', '81014'].includes(bc), k)
    const c = list.find((x) => x.barcode === bc)
    assert.ok(c && c.line === 'Sparkle Line', k)
    assert.ok((c.photos || []).some((p) => p.src === '/img/fam/' + k), 'the file is one of the card photos: ' + k)
  }
})

test('stone marks: many stones, each flare sized to its stone, centres inside the photo, no two flares stacked', () => {
  for (const [k, list] of Object.entries(STONES)) {
    assert.ok(list.length >= 20 && list.length <= 50, k + ' count ' + list.length)
    for (const [x, y, d] of list) {
      assert.ok(x > 1 && x < 99 && y > 1 && y < 99, k + ' centre ' + x + ',' + y)
      assert.ok(d >= 3 && d <= 9, k + ' flare size ' + d)
    }
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const dist = Math.hypot(list[i][0] - list[j][0], (list[i][1] - list[j][1]) * ASPECT)
      assert.ok(dist >= 0.25 * Math.max(list[i][2], list[j][2]), k + ' stacked marks ' + i + ' and ' + j)
    }
  }
  assert.equal(Object.keys(STONES).length, 2)
})

// the same arithmetic as peakMs() in the source (pinned below), so the model cannot drift from the code
const peakMs = (x, y) => { let best = 1e9, bp = 0; for (let s = 0; s <= 100; s++) { const p = s / 100, q = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2, lx = .12 + .76 * q, ly = .02 + .98 * q, d = Math.hypot(x / 100 - lx, (y / 100 - ly) * ASPECT); if (d < best) { best = d; bp = p } } return Math.round(bp * SWEEP) }
const delayOf = (x, y) => Math.max(0, Math.min(SWEEP - FLARE, peakMs(x, y) - Math.round(FLARE * .4)))
const STAR = (() => { const P = [[50, 0], [54.5, 45.5], [100, 50], [54.5, 54.5], [50, 100], [45.5, 54.5], [0, 50], [45.5, 45.5]]; let a = 0; for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length]; a += x1 * y2 - x2 * y1 } return Math.abs(a) / 2 / 10000 })()
const flare = (u) => (u < 0 || u > FLARE) ? { o: 0, s: 0 } : u <= FLARE * .4 ? { o: u / (FLARE * .4), s: .2 + .8 * u / (FLARE * .4) } : { o: (FLARE - u) / (FLARE * .6), s: 1 - .5 * (u - FLARE * .4) / (FLARE * .6) }

test('the source uses the arithmetic the model uses', () => {
  assert.match(CODE, /var SWEEP_MS = 1300, FLARE_MS = 520, DWELL_MS = 600, ASPECT = 1\.25/)
  assert.match(CODE, /q = p < \.5 \? 2 \* p \* p : 1 - Math\.pow\(-2 \* p \+ 2, 2\) \/ 2/)
  assert.match(CODE, /lx = \.12 \+ \.76 \* q, ly = \.02 \+ \.98 \* q/)
  assert.match(CODE, /Math\.max\(0, Math\.min\(SWEEP_MS - FLARE_MS, peakMs\(p\[0\], p\[1\]\) - Math\.round\(FLARE_MS \* \.4\)\)\)/)
  assert.match(CODE, /@keyframes klgl\{0%\{opacity:0;transform:scale\(\.2\) rotate\(0\)\}40%\{opacity:1;transform:scale\(1\) rotate\(16deg\)\}100%\{opacity:0;transform:scale\(\.5\) rotate\(40deg\)\}\}/)
})

test('one sweep of at most 1.3 s: the light passes once, the stones flare in order along it, and the last flare ends inside the sweep', () => {
  for (const [k, list] of Object.entries(STONES)) {
    const ends = list.map(([x, y]) => delayOf(x, y) + FLARE)
    assert.ok(Math.max(...ends) <= SWEEP, k + ' last flare ends ' + Math.max(...ends))
    const order = list.map(([x, y]) => peakMs(x, y))
    assert.ok(new Set(order).size >= 10, k + ' the flares are spread in time, not all at once')
    // top-left stone flares before bottom-right stone
    const first = list.reduce((a, b) => (peakMs(a[0], a[1]) <= peakMs(b[0], b[1]) ? a : b)), last = list.reduce((a, b) => (peakMs(a[0], a[1]) >= peakMs(b[0], b[1]) ? a : b))
    assert.ok(first[0] + first[1] < last[0] + last[1], k + ' sweep runs top left to bottom right')
  }
  assert.match(CODE, /\.kl-gl\.on \.lt\{animation:kllt ' \+ SWEEP_MS \+ 'ms cubic-bezier/)
  assert.match(CODE, /\.kl-gl\.on i\{animation:klgl ' \+ FLARE_MS \+ 'ms ease-out both;animation-delay:var\(--t\)\}/)
})

test('visible at phone size: at the peak the flares alone cover at least 0.5% of the photo (area model, star shape only; the soft glow is extra)', () => {
  for (const [k, list] of Object.entries(STONES)) {
    let best = 0
    for (let t = 0; t <= SWEEP; t += 10) {
      let a = 0
      for (const [x, y, d] of list) { const f = flare(t - delayOf(x, y)); if (f.o >= .6) a += (f.s * d / 100) ** 2 * STAR / ASPECT }
      best = Math.max(best, a)
    }
    assert.ok(best >= 0.005, k + ' peak coverage ' + (best * 100).toFixed(2) + '%')
  }
})

test('nothing stays: every animation ends at opacity 0 and the layer is removed from play after the sweep', () => {
  assert.match(CODE, /100%\{opacity:0;transform:translate\(76%,129%\)\}/)
  assert.match(CODE, /classList\.remove\('on'\)/)
  assert.match(CODE, /SWEEP_MS \+ 100\)/)
  assert.match(CODE, /\.kl-gl i\{[^}]*opacity:0;transform:scale\(\.2\)/)
})

test('only transform and opacity move; reduced motion draws nothing; the layer takes no taps or swipes; no follow-the-finger', () => {
  assert.doesNotMatch(CODE.match(/@keyframes kllt[^']*/)[0] + CODE.match(/@keyframes klgl[^']*/)[0], /left|top|width|height|margin|filter|blur|background/)
  assert.match(CODE, /prefers-reduced-motion:reduce\)\{\.kl-gl\{display:none\}/)
  assert.match(CODE, /if \(!key \|\| played\[key\] \|\| still\(\)\) return/)
  assert.match(CODE, /if \(still\(\) \|\| !W\.IntersectionObserver\) return/)
  assert.match(CODE, /\.kl-gl\{[^}]*pointer-events:none/)
  assert.match(CODE, /setAttribute\('aria-hidden', 'true'\)/)
  assert.doesNotMatch(CODE, /pointerdown|pointermove|touchstart|touchmove|mousemove|addEventListener|setInterval|requestAnimationFrame/)
})

test('it plays only when really seen: more than 70% in the window, five points of the photo uncovered (cookie banner, header), image loaded, 600 ms dwell, once per photo per visit', () => {
  assert.match(CODE, /vis < 0\.7\) return false/)
  assert.match(CODE, /DOC\.elementFromPoint\(r\.left \+ r\.width \* pts\[i\]\[0\], r\.top \+ r\.height \* pts\[i\]\[1\]\)/)
  assert.match(CODE, /!img\.complete \|\| !img\.naturalWidth \|\| DOC\.hidden \|\| !seen\(slide\)/)
  assert.match(CODE, /rgba\(255,255,255,\.5\),rgba\(255,255,255,0\)/)
  assert.match(CODE, /e\.intersectionRatio >= 0\.7\) s\.__glT = W\.setTimeout\(function \(\) \{ s\.__glT = 0; play\(s\) \}, DWELL_MS\)/)
  assert.match(CODE, /if \(s\.__glT\) \{ W\.clearTimeout\(s\.__glT\); s\.__glT = 0 \}/)
  assert.match(CODE, /played\[key\] = 1/)
})
