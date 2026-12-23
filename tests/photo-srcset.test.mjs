// Large product-page photo (Mert 23 Dec 2026, pixelated on phones): a card with a <barcode>@2x.jpg (photo_2x) gets srcset
// 800w + 1600w and sizes on its product page; a card without one keeps today's single file; the grid card markup is not touched.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { buildCards } from '../scripts/gen-cards.mjs'
import { buildCatalog, loadCatalog } from '../api/_catalog.js'
import { renderProductPage, offerFor } from '../api/_product-page.js'

const item = (bc) => ({ barcode: bc, name_status: 'final', tab: 'Necklaces', family: 'f', customer_name_en: 'Mint — Daisy Necklace', tone_group: 'green_teal' })
const page = (c) => {
  const it = buildCatalog([], [c])[0]
  return renderProductPage(it, offerFor(it, { ok: false, stock: {}, sellable: {}, price_pence: {}, online_group: {}, shown: {}, ladders: {} }), [])
}

test('gen-cards: <bc>@2x.jpg next to the main photo becomes photo_2x; no file, no key', (t) => {
  const d = mkdtempSync(join(tmpdir(), 'gc2-')); t.after(() => rmSync(d, { recursive: true, force: true }))
  for (const f of ['111.jpg', '111@2x.jpg', '222.jpg', '333@2x.jpg']) writeFileSync(join(d, f), 'x')
  const [a, b, c] = buildCards([item('111'), item('222'), item('333')], d)
  assert.equal(a.photo_2x, '/img/fam/111@2x.jpg')
  assert.ok(!('photo_2x' in b), 'no large file = byte-identical card')
  assert.ok(!('photo_2x' in c) && c.photo === null, 'a large file without a QC main photo changes nothing')
})

test('product page: srcset 800w/1600w + sizes + width/height when a large photo exists; today\'s tag when not', () => {
  const base = { barcode: '9001', tab: 'necklaces', line: 'Bead Necklace', name: 'Mint Daisy', swatch: '#abc', photo: '/img/fam/9001.jpg', photo_qc: true }
  const big = page({ ...base, photo_2x: '/img/fam/9001@2x.jpg' }), small = page(base)
  assert.match(big, /<img src="\/img\/fam\/9001\.jpg" srcset="\/img\/fam\/9001\.jpg 800w, \/img\/fam\/9001@2x\.jpg 1600w" sizes="\(min-width:760px\) 45vw, 100vw" width="800" height="1000"/)
  assert.match(small, /<img src="\/img\/fam\/9001\.jpg" width="800" height="1000" alt=/)
  assert.doesNotMatch(small, /srcset/)
  assert.equal(big.replace(/ srcset="[^"]*" sizes="[^"]*"/, ''), small, 'nothing else on the page moves')
})

test('the live catalogue today has no large photo yet: every product page is byte-for-byte what it was', () => {
  assert.ok(loadCatalog().every((x) => x.kind !== 'family' || x.image2x === null))
})
