// N4 (23 Dec 2026, Komuta): "glass" / "crystal" out of every customer-facing name and material claim of the faceted-bead
// families; "Faceted Bead ..." instead. These tests prove (1) all 75 old product URLs reach the new canonical URL in ONE
// permanent redirect, (2) the new URL answers 200 and is the canonical / sitemap / feed link, (3) barcodes and feed ids
// are unchanged, (4) no glass / crystal word in title, slug, chip, description, alt text or JSON-LD of these families.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadCatalog, resolveSlug } from '../api/_catalog.js'
import handler, { _setDeps } from '../api/product.js'
import { renderProductPage, offerFor, productJsonLd, describe } from '../api/_product-page.js'
import { isFacetedLine } from './fixtures/claims.mjs'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const OLD = JSON.parse(read('./fixtures/n4-old-paths.json')).paths
const CAT = loadCatalog()
const by = Object.fromEntries(CAT.map((x) => [x.barcode, x]))
const BAD = /glass|crystal/i

function call(slug) {
  const res = { h: {}, code: 200, body: '', setHeader(k, v) { this.h[k] = v }, status(c) { this.code = c; return this }, send(b) { this.body = b; return this } }
  return Promise.resolve(handler({ query: { slug } }, res)).then(() => res)
}

// 24 Dec 2026 (Komuta): 1398 'Photo coming', not sellable (real beads are taupe, the name and render said peach): no page until a true render passes.
const OFF_PAGE = ['1398']

test('all 75 old URLs: one 301 to the new path, and the new path answers 200', async () => {
  _setDeps({ catalog: () => CAT, live: async () => ({}) })
  const bcs = Object.keys(OLD)
  assert.equal(bcs.length, 75)
  const seenNew = new Set()
  for (const bc of bcs) {
    if (OFF_PAGE.includes(bc)) { assert.equal(by[bc], undefined, bc + ' has no page while its photo is off (24 Dec)'); continue }
    const x = by[bc]
    assert.ok(x, bc + ' still in the catalogue')
    assert.doesNotMatch(x.path, BAD, x.path)
    assert.notEqual(x.path, OLD[bc], bc + ' the path really changed')
    assert.ok(!seenNew.has(x.path), 'no two pieces share a new path ' + x.path); seenNew.add(x.path)
    const r1 = await call(OLD[bc].replace(/^\/p\//, ''))
    assert.equal(r1.code, 301, OLD[bc])
    assert.equal(r1.h.Location, x.path, OLD[bc] + ' -> ' + x.path)
    // one hop: the target is canonical, no second redirect
    const r2 = await call(r1.h.Location.replace(/^\/p\//, ''))
    assert.equal(r2.code, 200, x.path)
    assert.equal(r2.h.Location, undefined, x.path + ' is not redirected again')
  }
})

test('canonical, sitemap and feed use the new path; barcodes (feed ids) unchanged', () => {
  for (const bc of Object.keys(OLD)) {
    if (OFF_PAGE.includes(bc)) continue
    const x = by[bc]
    assert.equal(x.barcode, bc)
    const h = renderProductPage(x, offerFor(x, null))
    assert.match(h, new RegExp(`<link rel="canonical" href="[^"]*${x.path.replace(/[/.]/g, '\\$&')}">`), bc + ' canonical')
    assert.doesNotMatch(h, BAD, bc + ' page has no glass / crystal word anywhere (title, h1, crumbs, description, alt, JSON-LD)')
    const ld = productJsonLd(x, null)
    assert.equal(ld.material, undefined, bc + ' no JSON-LD material until Mert answers K-279')
    assert.doesNotMatch(JSON.stringify(ld), BAD, bc)
    assert.doesNotMatch(describe(x), BAD, bc)
  }
})

test('family-wide: no glass / crystal word in any title or slug of a faceted-bead piece; the page material line is "Faceted beads"', () => {
  for (const x of CAT) {
    if (!isFacetedLine(x.line) && x.kind === 'family') continue
    assert.doesNotMatch(x.name + ' ' + x.path + ' ' + (x.type || '') + ' ' + (x.image_alt || ''), BAD, x.barcode)
    if (x.material) assert.equal(x.material, 'Faceted beads', x.barcode)
  }
})

test('7002 is "Sea Green Daisy"; the old Seaglass URL redirects', () => {
  assert.equal(by['7002'].colour, 'Sea Green Daisy')
  assert.equal(by['7002'].path, '/p/sea-green-daisy-faceted-bead-necklace-7002')
  const r = resolveSlug('seaglass-daisy-glass-crystal-necklace-7002', CAT)
  assert.equal(r.item.barcode, '7002'); assert.equal(r.canonical, false)
})
