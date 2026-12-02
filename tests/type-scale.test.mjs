// T-06 / T-09 type scale (Dec 2026). T-06: smallest visible text >= 13 px on phones; 12 px only on uppercase
// letter-spaced kickers. T-09: uppercase only on kickers, buttons and tabs. The 390 px numbers are measured in a
// real browser (PR body); these tests keep the rules that produce them from being dropped by a later edit.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const sf = read('css/storefront.css')
const a11y = read('css/a11y.css')
const xmas = read('js/christmas.js')
const html = read('index.html')

test('storefront.css: no sub-13 px font-size except the uppercase kickers', () => {
  const lines = sf.split(/\r?\n/)
  const small = lines.filter((l) => /font-size:\s*(?:\d|1[0-2])(?:\.\d+)?px/.test(l))
  for (const l of small) {
    assert.match(l, /\.kl-hs-k\{|\.cbody \.sub\{/, `sub-13 px outside the kicker list: ${l.trim()}`)
  }
  assert.ok(small.length <= 3, `expected at most 3 kicker lines, got ${small.length}`)
})

test('kickers that stay 12 px are uppercase and letter-spaced', () => {
  assert.match(sf, /\.kl-hs-k\{font-size:12px; letter-spacing:\.24em; text-transform:uppercase/)
})

test('a11y.css carries the T-06/T-09 override block (beats the inline <style> on equal specificity)', () => {
  const i = a11y.indexOf('T-06 / T-09 type scale')
  assert.ok(i > 0, 'T-06/T-09 block missing')
  const block = a11y.slice(i)
  for (const sel of ['.cbody .fee', '.cbody .add', '.stickybar .sbtn', '.cart-checkout', '.ci-p', '.legal', '.cb-btn', '.klpop-submit']) {
    assert.ok(block.includes(sel), `13 px override missing for ${sel}`)
  }
  assert.match(block, /\.klpop-consent\{ font-size:13px !important \}/)
  assert.doesNotMatch(block, /font-size:\s*(?:\d|1[0-2])(?:\.\d+)?px/, 'no sub-13 px size inside the T-06 block')
})

test('T-09: sentence-like lines are not uppercase', () => {
  const block = a11y.slice(a11y.indexOf('T-06 / T-09 type scale'))
  for (const sel of ['.announce{', '.hero .launch .lbl{', '.cbody .ship24{', '.modal .mstock{', '.cart-pre, .cart-wallet{', '.toast{', '.secure, .fbot{']) {
    const j = block.indexOf(sel)
    assert.ok(j >= 0, `T-09 rule missing for ${sel}`)
    assert.match(block.slice(j, block.indexOf('}', j) + 1), /text-transform:none/, `${sel} must be text-transform:none`)
  }
})

test('christmas.js pill is 13 px and its cache key is bumped', () => {
  assert.match(xmas, /\.kl-xmas\{font-size:13px;/)
  assert.ok(html.includes('/js/christmas.js?v=2'))
  assert.ok(html.includes('/css/a11y.css?v=a11y2'))
  assert.ok(html.includes('/css/storefront.css?v=chips2'))
})
