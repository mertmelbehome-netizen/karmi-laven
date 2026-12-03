// Customer wording allow-list (K&D 2 Dec 2026, quality-audit 2026-12-02_karmi_category_claims_check; owner category names
// 2 Dec 2026). Conditions: (a) every product title of a glass-crystal line says "Glass Crystal" (Gradient Edit + Bead
// Necklace), 'Lux' never in a customer title; (b) only those product pages carry the material line "Glass crystal beads"
// and nothing stronger (genuine / natural / quartz / Swarovski / lead); (c) no material claim added to meta / OG
// descriptions; (d) 'crystal' only on the three Crystal categories, 'stone' only for a barcode on NATURAL_STONE_SKUS
// (empty today), Lux / diamond never. Rules: tests/fixtures/claims.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadCatalog, resolveSlug, NATURAL_STONE_SKUS, GLASS_CRYSTAL } from '../api/_catalog.js'
import { renderProductPage, offerFor, productJsonLd, describe } from '../api/_product-page.js'
import { NO_GLASS_TYPE, NO_GLASS_FAMILY } from '../api/_catalog.js'
import { wordingOk, isCrystalLine, CRYSTAL_LABELS, CRYSTAL_SHORTS, CRYSTAL_KEYS, MATERIAL_BAD, STONE_LABELS, STONE_SHORTS, STONE_KEYS } from './fixtures/claims.mjs'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const SF = read('../js/storefront.js')
const CORE = SF.match(/\/\*KL-SF-CORE-START\*\/([\s\S]*?)\/\*KL-SF-CORE-END\*\//)[1]
const core = new Function(`${CORE}; return { SF_SUBS, SF_BLOCKS, sfSubOf };`)()
const CAT = loadCatalog()
const CARDS = JSON.parse(read('../data/cards.json')).cards
const by = Object.fromEntries(CAT.map((x) => [x.barcode, x]))
const text = (h) => h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ')

test('the fixture itself: Crystal labels pass, loose crystal / stone / Lux / diamond / stronger claims fail', () => {
  for (const l of CRYSTAL_LABELS) assert.ok(wordingOk(l), l)
  assert.ok(!wordingOk('Glass Crystal'), 'the old phone chip / glass in a group label is gone (owner 3 Dec 2026)')
  assert.ok(wordingOk('Crystal'), 'phone chip of Crystal Bracelets (owner 3 Dec 2026)')
  for (const l of STONE_LABELS.concat(STONE_SHORTS)) assert.ok(wordingOk(l), l + ' (owner 3 Dec 2026)')
  assert.ok(wordingOk('Ice Blue Glass Crystal Cobra Bracelet', { crystalLine: true }))
  assert.ok(!wordingOk('Ice Blue Glass Crystal Cobra Bracelet'), 'glass crystal outside a glass-crystal line')
  for (const s of ['Crystal Bracelet', 'Crystal Chip Necklaces', 'Natural Stone Necklaces', 'Gemstone Bracelets', 'Stone Bracelets', 'Lux Bracelet', 'Diamond Line',
    'Genuine Glass Crystal', 'Swarovski Glass Crystal', 'Quartz Glass Crystal Bead', 'Lead Glass Crystal'])
    assert.ok(!wordingOk(s, { crystalLine: true }), s)
  assert.ok(Object.isFrozen(NATURAL_STONE_SKUS))
  // owner 3 Dec 2026: the 13 Double Stretch barcodes (cards.json line 'Stretch Double Bracelet'; 0624 is Cube Bead Stretch, not in it)
  assert.deepEqual([...NATURAL_STONE_SKUS], ['7114', '7112', '0562', '1369', '0649', '1361', '0626', '0962', '1368', '1366', '1362', '1359', '1358'])
})

test('(a) titles: every Gradient / Bead Necklace page says "Glass Crystal"; no title says Lux; other titles no crystal / stone', () => {
  const crystal = CAT.filter((x) => isCrystalLine(x.line))
  assert.ok(crystal.length >= 40, 'Gradient Edit + Bead Necklace pieces')
  assert.ok(crystal.some((x) => x.kind === 'gradient') && crystal.some((x) => x.line === 'Bead Necklace'))
  for (const x of CAT) {
    assert.doesNotMatch(x.name, /\blux\b/i, x.name)
    assert.doesNotMatch(x.type || '', /\blux\b/i, x.barcode)
    assert.ok(wordingOk(x.name, { crystalLine: isCrystalLine(x.line), barcode: x.barcode }), x.name)
    assert.equal(/glass crystal/i.test(x.name), isCrystalLine(x.line) && !NO_GLASS_TYPE[x.barcode] && !NO_GLASS_FAMILY.includes(x.barcode), x.name)   // K&D #170 F1: 1251 (plain opaque round beads) is titled without the material words
    assert.doesNotMatch(x.path, /-lux-/, x.path)
  }
  assert.equal(by['1268'].name, 'Ice Blue Glass Crystal Cobra Bracelet')
  assert.equal(by['1268'].path, '/p/ice-blue-glass-crystal-cobra-bracelet-1268')
  assert.equal(by['1268'].line, 'Lux Cobra Bracelet', 'the DB type / grouping key is unchanged')
  assert.equal(by['7058'].name, 'Mint Daisy Glass Crystal Bead Necklace')
  assert.equal(by['7058'].line, 'Bead Necklace')
  // old URLs (titles carried 'Lux' / plain 'Bead Necklace' before) resolve by barcode -> 301 to the new canonical
  for (const [old, bc] of [['ice-blue-lux-cobra-bracelet-1268', '1268'], ['mint-daisy-bead-necklace-7058', '7058']]) {
    const r = resolveSlug(old, CAT)
    assert.equal(r.item.barcode, bc); assert.equal(r.canonical, false)
  }
})

// K&D #169 F2 (3 Dec 2026): 1413 / 1415 have no 'Glass crystal beads' material line (photo shows faceted + round beads, no supplier record); the title may stay.
const NO_MAT = new Set(['1413', '1415', '1251', '1258', '1264', '1412', '7025', '7015', '7013', '6185', '1796', '1402', '1328'])   // K&D #172 F3: 1402 rough grey, 1328 plain opaque round: no material word
test('(b) material line "Glass crystal beads" only on glass-crystal pages; nothing stronger anywhere on any page', () => {
  assert.equal(GLASS_CRYSTAL, 'Glass crystal beads')
  for (const x of CAT) {
    assert.equal(x.material || null, (isCrystalLine(x.line) && !NO_MAT.has(x.barcode)) ? GLASS_CRYSTAL : null, x.barcode)
    const h = renderProductPage(x, offerFor(x, null))
    assert.equal(h.includes('<p class="mat">Glass crystal beads</p>'), (isCrystalLine(x.line) && !NO_MAT.has(x.barcode)), x.barcode)
    assert.doesNotMatch(text(h), MATERIAL_BAD, x.barcode)
    assert.doesNotMatch(text(h), /\bstone\b|\blux\b|diamond/i, x.barcode)
    assert.equal(productJsonLd(x, null).material, (isCrystalLine(x.line) && !NO_MAT.has(x.barcode)) ? GLASS_CRYSTAL : undefined, x.barcode)
  }
})

test('(c) meta / OG descriptions add no material claim (the only crystal words are the product name itself)', () => {
  for (const x of CAT) {
    const h = renderProductPage(x, offerFor(x, null))
    const metas = [...h.matchAll(/<meta (?:name="description"|property="og:description") content="([^"]*)">/g)].map((m) => m[1])
    assert.equal(metas.length, 2, x.barcode)
    for (const d of metas) assert.doesNotMatch(d.split(x.name).join(' ').split(x.colour || x.name).join(' '), /crystal|glass|stone|quartz|genuine|natural/i, x.barcode)
    assert.doesNotMatch(describe(x).split(x.name).join(' ').split(x.colour || x.name).join(' '), /crystal|glass|stone|quartz|genuine|natural/i, x.barcode)
  }
})

test('(d) storefront labels: Crystal names only on the glass-crystal categories; their lines are glass-crystal lines', () => {
  for (const t of Object.keys(core.SF_SUBS)) {
    for (const s of core.SF_SUBS[t]) {
      const crystal = /crystal/i.test(s.label + ' ' + (s.short || ''))
      assert.equal(crystal, !!(CRYSTAL_KEYS[t] && CRYSTAL_KEYS[t].includes(s.k)), t + '/' + s.k)
      if (crystal) assert.ok(CRYSTAL_LABELS.includes(s.label), s.label)
      assert.doesNotMatch(s.label, /\blux\b|diamond/i, s.label)
      // owner 3 Dec 2026: 'Stone' wording only on the Double line (label 'Natural Stone Bracelets')
      const stone = /stone/i.test(s.label + ' ' + (s.short || ''))
      assert.equal(stone, !!(STONE_KEYS[t] && STONE_KEYS[t].includes(s.k)), t + '/' + s.k + ' stone')
      if (stone) assert.ok(STONE_LABELS.includes(s.label), s.label)
    }
  }
  // every card under a Crystal group is a glass-crystal line (Bead Necklace); the Gradient keys hold Gradient DB types only
  for (const c of CARDS.filter((x) => x.tab === 'necklaces')) {
    if (CRYSTAL_KEYS.necklaces.includes(core.sfSubOf('necklaces', c.line))) assert.ok(isCrystalLine(c.line), c.barcode + ' ' + c.line)
  }
  for (const c of CARDS.filter((x) => x.tab === 'bracelets')) {
    assert.ok(!CRYSTAL_KEYS.bracelets.includes(core.sfSubOf('bracelets', c.line)), c.barcode + ' a family card never lands in a Crystal group')
  }
  // a Bracelets block names crystal only when it IS the glass-crystal group (2 Dec 2026: Classic + Cobra merged into
  // 'Crystal Bracelets' / phone 'Crystal', owner 3 Dec 2026); no gradient / Lux / diamond name on any block; stone / natural
  // only on the Double block ('Natural Stone' / 'Stone', owner 3 Dec 2026)
  for (const b of core.SF_BLOCKS.bracelets) {
    const crystal = /crystal/i.test(b.label + ' ' + b.short)
    assert.equal(crystal, b.subs.length === 1 && CRYSTAL_KEYS.bracelets.includes(b.subs[0]), b.k)
    if (crystal) { assert.ok(CRYSTAL_LABELS.includes(b.label), b.label); assert.ok(CRYSTAL_SHORTS.includes(b.short), b.short) }
    assert.doesNotMatch(b.label + ' ' + b.short, /gradient|\blux\b|diamond/i, b.k)
    const stone = /stone|natural/i.test(b.label + ' ' + b.short)
    assert.equal(stone, b.subs.length === 1 && STONE_KEYS.bracelets.includes(b.subs[0]), b.k + ' stone')
    if (stone) { assert.ok(STONE_LABELS.includes(b.label), b.label); assert.ok(STONE_SHORTS.includes(b.short), b.short) }
  }
  for (const s of core.SF_SUBS.necklaces.concat(core.SF_SUBS.bracelets.filter((x) => !STONE_KEYS.bracelets.includes(x.k)))) assert.doesNotMatch(s.label, /\bstone\b|natural/i, s.label)
})

// K&D #172 R2: the 1402 / 1328 pages carry no glass / crystal word anywhere (title, crumbs, type line, material, JSON-LD)
test('1402 / 1328 pages have no "glass" or "crystal" anywhere', () => {
  for (const bc of NO_GLASS_FAMILY) {
    const x = CAT.find((y) => y.barcode === bc)
    assert.ok(x, bc)
    const h = renderProductPage(x, offerFor(x, null))
    assert.doesNotMatch(h, /glass|crystal/i, bc)
  }
})
