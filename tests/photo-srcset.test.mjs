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

test('catalogue items without a mapped large file keep image2x null (page unchanged)', () => {
  assert.ok(loadCatalog().filter((x) => x.image && !JSON.parse(readFileSync('data/photo-2x.json', 'utf8'))[x.image]).every((x) => x.image2x === null))
})

// ---- the real large files (data/photo-2x.json, scripts/gen-photo-2x.py; Komuta 23 Dec 2026) ----
import { readFileSync, existsSync, statSync } from 'node:fs'
import { jpegSize } from '../scripts/photo-quality.mjs'
const BIG = JSON.parse(readFileSync('data/photo-2x.json', 'utf8')); delete BIG._doc

test('photo-2x map: every large file exists, is <=1600 wide, 4:5, never smaller than the live file, and is light', () => {
  const live = Object.keys(BIG)
  assert.ok(live.length >= 100, 'the 103 files Content Studio delivered')
  for (const p of live) {
    const b = BIG[p], f = b.src.replace(/^\//, ''), lf = p.replace(/^\//, '')
    assert.ok(existsSync(f) && existsSync(lf), p)
    assert.equal(b.src, p.replace('.jpg', '@2x.jpg'))
    const [w, h] = jpegSize(readFileSync(f)), [lw, lh] = jpegSize(readFileSync(lf))
    assert.deepEqual([w, h], [b.w, b.h], p)
    // 960: the 23 Dec close-ups of 7003/7005/7021 are used as delivered (970-1158 px), never enlarged
    assert.ok(w <= 1600 && w >= 960, `${p} width ${w}`)
    assert.ok(Math.abs(w / h - 0.8) < 0.005, `${p} must be 4:5, is ${w}x${h}`)
    assert.ok(h >= lh * (lw > lh ? 1 : 1.2) - 1 && w > lw * 0.99, `${p} is larger than the live file`)
    assert.ok(statSync(f).size <= 520_000, `${p} ${statSync(f).size} bytes`)
  }
})

test('catalogue + product page: mapped photos carry srcset with true widths; gradient 900x794 counts as 635 px of 4:5', () => {
  const cat = loadCatalog()
  const mapped = cat.filter((x) => x.image && BIG[x.image])
  assert.ok(mapped.length >= 60, 'main photos of the live catalogue that now have a large file')
  assert.ok(mapped.every((x) => x.image2x === BIG[x.image].src))
  const g = cat.find((x) => x.kind === 'gradient' && x.image && BIG[x.image]); assert.ok(g, 'a gradient item with a large file')
  const html = renderProductPage(g, offerFor(g, { ok: false, stock: {}, sellable: {}, price_pence: {}, online_group: {}, shown: {}, ladders: {} }), [])
  assert.ok(html.includes(`srcset="${g.image} 635w, ${BIG[g.image].src} ${BIG[g.image].w}w"`), 'gradient srcset')
  assert.ok(html.includes('sizes="(min-width:760px) 45vw, 100vw"'))
})
