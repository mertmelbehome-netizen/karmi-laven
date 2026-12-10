// SEO PR-1 (5 Dec 2026): the home page carries a plain, crawlable link to every product page (no JS needed), and the
// product pages link to their siblings. The home list is generated (scripts/gen-shop-links.mjs); this test fails when it is stale.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loadCatalog } from '../api/_catalog.js'
import { shopLinksBlock, START, END } from '../scripts/gen-shop-links.mjs'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n')

test('home page: shop link list is current and links every catalogue page', () => {
  const list = loadCatalog()
  const i = html.indexOf(START), j = html.indexOf(END)
  assert.ok(i > 0 && j > i && html.indexOf(START, i + 1) < 0, 'exactly one block')
  assert.equal(html.slice(i, j + END.length), shopLinksBlock(list), 'stale: run node scripts/gen-shop-links.mjs')
  for (const it of list) assert.ok(html.includes(`href="${it.path}"`), it.path)
})

test('shop link list: no prices, no stock words, no claims', () => {
  const i = html.indexOf(START), j = html.indexOf(END), b = html.slice(i, j)
  assert.ok(!/£|\d+%|sold out|in stock|off\b/i.test(b))
})

import { renderProductPage, offerFor, relatedItems } from '../api/_product-page.js'

test('product page: links to up to 8 sibling pages of the same type, never itself', () => {
  const list = loadCatalog(), it = list.find((x) => x.barcode === '1074'), rel = relatedItems(it, list)
  assert.ok(rel.length > 0 && rel.length <= 8)
  assert.ok(rel.every((x) => x.barcode !== it.barcode && x.tab === it.tab && x.type === it.type))
  const h = renderProductPage(it, offerFor(it, null), rel)
  for (const x of rel) assert.ok(h.includes(`href="${x.path}"`))
  assert.ok(!h.includes(`href="${it.path}"`) || h.includes('rel="canonical"'))
  assert.ok(!renderProductPage(it, offerFor(it, null)).includes('class="more"'), 'no related list when none given')
})
test('product page: first and last item of a type still get a related set', () => {
  const list = loadCatalog()
  for (const it of [list[0], list[list.length - 1]]) assert.ok(relatedItems(it, list).length > 0 || list.filter((x) => x.type === it.type).length < 2)
})

test('product page: "Shop this piece" points at that piece on the home page, and the home page reads it', () => {
  const it = loadCatalog().find((x) => x.barcode === '1074')
  assert.ok(renderProductPage(it, offerFor(it, null), []).includes('<a class="cta" href="/#piece-1074">Shop this piece</a>'))
  for (const off of [{ known: true, pricePence: 800, inStock: false }, { known: true, pricePence: null }]) {   // sold out / not sold online: no such card to point at
    const h = renderProductPage(it, off, [])
    assert.ok(h.includes('<a class="cta" href="/">See what is in stock</a>') && !h.includes('Shop this piece'))
  }
  const js = readFileSync(new URL('../js/storefront.js', import.meta.url), 'utf8')
  assert.ok(js.includes('/^#piece-([A-Za-z0-9]+)$/.exec(location.hash)'))
})
