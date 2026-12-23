// Animation E (look closer, Komuta 23 Dec 2026): only a piece with a WORN main photo and a real close-up of the same piece.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { loadCatalog } from '../api/_catalog.js'
import { renderProductPage, offerFor } from '../api/_product-page.js'

const CLOSE = JSON.parse(readFileSync('data/photo-close.json', 'utf8')); delete CLOSE._doc
const CARDS = JSON.parse(readFileSync('data/cards.json', 'utf8')).cards
const BIG = JSON.parse(readFileSync('data/photo-2x.json', 'utf8'))

test('photo-close: each listed piece has its main photo, a QC close-up in the card gallery, and a focus point inside the frame', () => {
  assert.ok(Object.keys(CLOSE).length >= 1)
  for (const [bc, f] of Object.entries(CLOSE)) {
    const c = CARDS.find((x) => x.barcode === bc)
    assert.ok(c && c.photo && c.photo_qc, `${bc}: card with a QC main photo`)
    assert.ok(existsSync(`img/fam/${bc}.jpg`) && existsSync(`img/fam/${bc}_2.jpg`), `${bc}: both files`)
    assert.ok((c.photos || []).some((p) => p.src === `/img/fam/${bc}_2.jpg` && p.qc === true), `${bc}: close-up is a QC gallery photo`)
    assert.ok(typeof f.real === 'string' && /\.(jpe?g|png)$/i.test(f.real), `${bc}: path of the REAL product photo it was compared with`)
    assert.match(f.pass || '', /^2026-\d\d-\d\d$/, `${bc}: date of the real-photo PASS`)
    assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y) && f.x >= 10 && f.x <= 90 && f.y >= 10 && f.y <= 90, `${bc}: focus point`)
  }
})

test('photo-close: the product page of a listed piece carries the pair; every other page is untouched', () => {
  const list = loadCatalog()
  const withClose = list.filter((x) => x.close)
  assert.equal(withClose.length, Object.keys(CLOSE).length)
  for (const x of list) {
    const h = renderProductPage(x, offerFor(x, null))
    if (x.close) {
      assert.match(h, /class="e-ph" data-close style="--ox:\d+(\.\d+)?%;--oy:\d+(\.\d+)?%"/)
      assert.match(h, new RegExp(`class="e-c" src="/img/fam/${x.barcode}_2\\.jpg"`))
      assert.match(h, /<button class="e-pill" type="button" aria-pressed="false" hidden>Look closer<\/button>/, 'hidden until JS')
      assert.match(h, /<script src="\/js\/closer\.js\?v=\d+" defer><\/script>/)
      assert.match(h, /close-up detail/)
    } else {
      assert.doesNotMatch(h, /data-close|closer\.js|class="e-pill"/, x.barcode)
    }
  }
})

test('photo-close: the large close-up is offered as srcset only when its @2x file is mapped', () => {
  for (const x of loadCatalog().filter((y) => y.close)) {
    const h = renderProductPage(x, offerFor(x, null)), m = BIG[`/img/fam/${x.barcode}_2.jpg`]
    if (m) assert.match(h, new RegExp(`class="e-c" src="[^"]+" srcset="/img/fam/${x.barcode}_2\\.jpg \\d+w, ${m.src.replace(/[.]/g, '\\.')} ${m.w}w"`))
    else assert.doesNotMatch(h.match(/<img class="e-c"[^>]*>/)[0], /srcset/)
  }
})

test('closer.js: only transform + opacity, reduced motion = crossfade only, the button is shown by the script', () => {
  const src = readFileSync('js/closer.js', 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.match(src, /prefers-reduced-motion/)
  assert.match(src, /aria-pressed/)
  assert.doesNotMatch(src, /style\.(width|height|top|left|margin)\b/)
  assert.doesNotMatch(src, /checkout|\/api\/|localStorage|price/i)
})
