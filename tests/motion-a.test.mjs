// Motion PR 3 (A, swipe from colour to colour): rules from orchestrator/outputs/2026-12-23_karmi_animasyon_kurallar.md.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const JS = read('../js/colourswipe.js')
const CODE = JS.replace(/\/\*[\s\S]*?\*\//g, '')
const CSS = read('../css/storefront.css')
const HTML = read('../index.html')
const SF = read('../js/storefront.js')

const load = () => { const w = {}; vm.runInNewContext(JS, { window: w, document: undefined }); return w.klColourStrip }

test('loaded once, deferred; no api, checkout, price, bag or fetch in the file', () => {
  assert.equal((HTML.match(/<script src="\/js\/colourswipe\.js\?v=\d+" defer><\/script>/g) || []).length, 1)
  assert.doesNotMatch(CODE, /import\.meta|\/api\/|checkout|fetch\(|XMLHttpRequest|sendBeacon|localStorage|klCart|addToCart|data-kl-add/)
  assert.doesNotMatch(CODE, /£|&pound;|\bGBP\b|\bpence\b|price/i)
})

test('every word is in KLM_TEXT; none of the banned words (acrylic, plastic, glass, crystal, lux)', () => {
  const body = JS.replace(/var KLM_TEXT = \{[\s\S]*?\r?\n  \}\r?\n/, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  assert.doesNotMatch(body, /Swipe for more|Charm bracelets by colour|'See '|' below'|'Colour '|Previous bracelet|Next bracelet/)
  // N2: any other string literal in the script must be code, not a word a shopper could read (no run of letters with a space)
  const lits = [...body.matchAll(/'([^'\n]*)'/g)].map((m) => m[1]).filter((s) => /[A-Za-z]{3,} [A-Za-z]{2,}/.test(s) && !/[<>=#.\[\]()]/.test(s) && !/^(prefers|\(prefers|use strict)/.test(s))
  assert.deepEqual(lits, [], 'words outside KLM_TEXT: ' + lits.join(' | '))
  assert.doesNotMatch(JS, /acrylic|plastic|glass|crystal|\blux\b/i)
})

test('model: only sellable / single cards with a photo; fewer than 3 colours = no strip; order kept', () => {
  const M = load()
  const c = (bc, state, src = '/img/fam/' + bc + '.jpg') => ({ bc, name: 'N' + bc, src, alt: 'a', swatch: '#fff', state })
  const out = M.model([c('1', 'sellable'), c('2', 'soldout'), c('3', 'single'), c('4', 'photo'), c('5', 'cap'), c('6', 'sellable', ''), c('7', 'sellable')])
  assert.equal(JSON.stringify(out.map((x) => x.bc)), '["1","3","7"]')
  assert.equal(M.model([c('1', 'sellable'), c('2', 'sellable')]).length, 0)
  assert.equal(M.model(null).length, 0)
})

test('storefront draws the box only for Bracelets > Charm Bracelets, as the first cell of the grid', () => {
  const m = SF.match(/if \(tab === 'bracelets' && sk === 'charm'\) g\.insertAdjacentHTML\('afterbegin', '<div class="kl-cs" data-kl-cs><\/div>'\)/g) || []
  assert.equal(m.length, 1)
  assert.match(CSS, /\.kl-cs\{grid-column:1\/-1/)
})

test('the box height is reserved by css (no layout shift) and only while the script is present', () => {
  assert.match(CSS, /html\.kl-v2\.kl-cs-on \.kl-cs\{[^}]*min-height:calc\(min\(168px,43vw\)\*1\.25 \+ 96px\)/)
  assert.match(CSS, /\.kl-cs-in\{[^}]*height:calc\(min\(168px,43vw\)\*1\.25 \+ 96px\)/)
  assert.match(JS, /classList\.add\('kl-cs-on'\)/)
})

test('only opacity moves (the colour wash), <= 500 ms; reduced motion = no transition and no smooth scroll', () => {
  const blocks = [...CSS.matchAll(/[^{}]*\.kl-cs[^{}]*\{[^}]*\}/g)].map((x) => x[0])
  assert.ok(blocks.length > 10)
  for (const b of blocks) {
    for (const t of b.matchAll(/transition:\s*([^;}]*)/g)) {
      if (t[1].trim() === 'none') continue
      assert.match(t[1], /^opacity /, 'transition ' + t[1])
      const ms = /\.(\d+)s|(\d+)ms/.exec(t[1]); assert.ok(Number('0.' + ms[1]) <= 0.5)
    }
    assert.doesNotMatch(b, /animation:|@keyframes|will-change/)
  }
  assert.match(CSS, /@media \(prefers-reduced-motion:reduce\)\{html\.kl-v2 \.kl-cs-w\{transition:none\}\}/)
  assert.match(JS, /still\(\) \? 'auto' : 'smooth'/)
  assert.doesNotMatch(CODE, /\.animate\(|setInterval|autoplay|requestAnimationFrame\([^)]*requestAnimationFrame/)   // no self-moving strip
  assert.equal((CODE.match(/setTimeout/g) || []).length, 1, 'the only timer is the aria-live debounce')
})

test('44 px targets (dots, slides), no sideways page scroll (the strip scrolls inside its box), page scroll stays free', () => {
  assert.match(CSS, /\.kl-cs-d\{[^}]*width:44px; height:44px/)
  assert.match(CSS, /\.kl-cs-in\{[^}]*overflow:hidden/)
  assert.match(CSS, /\.kl-cs-t\{[^}]*overflow-x:auto[^}]*overscroll-behavior-x:contain[^}]*touch-action:pan-x pan-y/)
  assert.match(CSS, /scroll-snap-type:x mandatory/)
})

test('a tap jumps to the colour\'s own card; nothing is added to the bag from the strip', () => {
  assert.match(JS, /#klFamGrid article\[data-bc=/)
  assert.doesNotMatch(CODE, /data-kl-add|click\(\)/)
})

test('any number of colours gets a control: prev/next buttons (44 px, disabled at the ends) always; dots only up to 8 (rules: a single-pointer alternative to swiping)', () => {
  assert.match(CSS, /\.kl-cs-a\{[^}]*width:44px; height:44px/)
  assert.match(CSS, /\.kl-cs-a:disabled\{opacity:\.25/)
  assert.match(JS, /class="kl-cs-a kl-cs-pv"[^\n]*disabled/)
  assert.match(JS, /class="kl-cs-a kl-cs-nx"/)
  assert.match(JS, /pv\.disabled = i === 0; nx\.disabled = i === n - 1/)
  assert.match(JS, /pv\.addEventListener\('click'[\s\S]*nx\.addEventListener\('click'/)
  // 14 colours: the model keeps all 14 (dots are skipped above DOTS_MAX, the buttons are not)
  const M = load(), cards = Array.from({ length: 14 }, (_, i) => ({ bc: String(i), name: 'N' + i, src: '/x' + i + '.jpg', alt: 'a', swatch: '#fff', state: 'sellable' }))
  assert.equal(M.model(cards).length, 14)
  assert.ok(M.DOTS_MAX < 14)
})

test('the aria-live announcement waits until the swipe has settled (debounced), not on every scroll frame', () => {
  assert.match(JS, /W\.clearTimeout\(lt\); lt = W\.setTimeout\(function \(\) \{ live\.textContent/)
  assert.doesNotMatch(JS, /class="kl-cs-c"[^>]*aria-live/)
})

test('a redraw of the grid (the 60 s stock refresh) keeps the strip on the same colour and the same focus', () => {
  assert.match(JS, /var keep = \{ sig: '', idx: 0, focus: '' \}/)
  assert.match(JS, /cur = i; keep\.idx = i/)
  assert.match(JS, /back = same \? keep\.idx : 0/)
  assert.match(JS, /bind\(box, items, back\)/)
  assert.match(JS, /track\.scrollLeft = s\[start\]\.offsetLeft - s\[0\]\.offsetLeft; show\(start\)/)
  assert.match(JS, /f\.focus\(\{ preventScroll: true \}\)/)
})

test('the aria-live debounce is exactly 600 ms', () => {
  assert.match(JS, /live\.textContent = KLM_TEXT\.count\(i \+ 1, n\) \}, 600\)/)
})


test('shorter strip (24 Dec): slide width min(168px,43vw), box = photo + 96 px, photo stays 4:5 (never cropped); at 390 px the box is under 320 px', () => {
  assert.doesNotMatch(CSS, /250px,62vw/)
  assert.match(CSS, /\.kl-cs-im\{[^}]*aspect-ratio:4\/5/)
  assert.match(CSS, /\.kl-cs-n\{[^}]*height:32px/)
  const W = Math.min(168, 0.43 * 390); assert.ok(W * 1.25 + 96 < 320)
  assert.match(JS, /prev: 'Previous bracelet'/); assert.match(JS, /next: 'Next bracelet'/)
})

test('focus that leaves to plain page area is forgotten (no pull-back on the next redraw)', () => {
  assert.match(JS, /addEventListener\('focusout', function \(e\) \{/)
  assert.match(JS, /if \(e\.relatedTarget\) return\n\s+W\.requestAnimationFrame\(function \(\) \{ var a = DOC\.activeElement; if \(!a \|\| a === DOC\.body \|\| !a\.closest \|\| !a\.closest\('\.kl-cs'\)\) keep\.focus = '' \}\)/)
})
