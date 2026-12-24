// N4 (23 Dec 2026): K&D found "Crystal Necklace" still visible on 16 cards (sub line) and in 13 photo alts, because the
// internal till line key 'Crystal Necklace' went through sfLineLabel unchanged. This renders every family card and
// checks every customer-visible string (card HTML, alts, bag label source, product-view type, cards.json) has no glass/crystal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const SF = read('../js/storefront.js')
const CORE = SF.match(/\/\*KL-SF-CORE-START\*\/([\s\S]*?)\/\*KL-SF-CORE-END\*\//)[1]
const core = new Function(`${CORE}; return { sfFamCard, sfLineLabel };`)()
const CARDS = JSON.parse(read('../data/cards.json'))
const list = Array.isArray(CARDS) ? CARDS : (CARDS.cards || Object.values(CARDS).find(Array.isArray))
const BAD = /glass|crystal/i
const stripKeys = (h) => h.replace(/\s(?:data-[\w-]+|href|id|class)="[^"]*"/g, '')   // internal keys/URLs are not customer text

test('sfLineLabel never returns glass/crystal for any card line', () => {
  assert.ok(list.length > 50)
  for (const c of list) assert.doesNotMatch(core.sfLineLabel(c.line), BAD, `${c.barcode} ${c.name}`)
  assert.equal(core.sfLineLabel('Crystal Necklace'), 'Faceted Bead Necklace')
})

test('every family card renders with no glass/crystal in visible text or alt', () => {
  for (const c of list) {
    const h = stripKeys(core.sfFamCard(c, 'single', { line: { p: 0, html: '' }, badge: '', ship: '', dis: false }))
    assert.doesNotMatch(h, BAD, `${c.barcode} ${c.name}: ${(h.match(/.{30}(glass|crystal).{20}/i) || [])[0]}`)
  }
})

test('cards.json customer fields (name, mdesc, photo_alt, photos[].alt) have no glass/crystal', () => {
  for (const c of list) {
    for (const k of ['name', 'mdesc', 'photo_alt']) if (c[k]) assert.doesNotMatch(String(c[k]), BAD, `${c.barcode} ${k}`)
    for (const p of c.photos || []) if (p && p.alt) assert.doesNotMatch(p.alt, BAD, `${c.barcode} photos alt "${p.alt}"`)
  }
})

test('storefront.js shows the line only through sfLineLabel (bag label, product-view type, mdesc fallback, alt fallbacks)', () => {
  const raw = SF.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /(\+\s*c\.line\b|sfEsc\(c\.line\)|\bc\.line\s*\+|\(c\.line\))/.test(l) && !/sfLineLabel\(c\.line\)/.test(l))
  assert.deepEqual(raw.map(([n]) => n), [], 'raw c.line used in customer text on lines ' + raw.map(([n]) => n))
})

// Komuta 23 Dec 2026: the 11 pieces of line 'Bead Necklace' (9 faceted + 1328/1402) are one group, "Y-Shape Necklaces", chip and link list alike.
test('Y-Shape Necklaces: shop chip, phone chip and the index.html link list name the same 10 pieces (1398 off while its photo is off)', () => {
  const y = list.filter((c) => c.line === 'Bead Necklace' && String(c.barcode) !== '1398').map((c) => String(c.barcode)).sort()   // 1398: 'Photo coming', no page (24 Dec)
  assert.equal(y.length, 10)
  assert.ok(y.includes('1328') && y.includes('1402'))
  assert.match(SF, /\{ k: 'drop', label: 'Y-Shape Necklaces', short: 'Y-Shape'/)
  const html = read('../index.html')
  const block = html.slice(html.indexOf('SHOP-LINKS:START'), html.indexOf('SHOP-LINKS:END'))
  const sec = (h) => (block.match(new RegExp('<h3>' + h + '</h3>\\n<p>([^\\n]*)</p>')) || [])[1] || ''
  const codes = (s) => [...s.matchAll(/href="\/p\/[^"]*?-(\d+)"/g)].map((m) => m[1]).sort()
  assert.deepEqual(codes(sec('Y-Shape Necklaces')), y)
  const f = list.filter((c) => c.line === 'Crystal Necklace').map((c) => String(c.barcode)).sort()
  assert.deepEqual(codes(sec('Faceted Bead Necklaces')), f)
  assert.doesNotMatch(block, /<h3>Bead Necklaces<\/h3>/)
})
