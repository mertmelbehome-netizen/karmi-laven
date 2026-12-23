// Photo quality gate (Mert 23 Dec 2026: "some product photos are pixelated" + "we said we never show the same angle"):
// scripts/photo-quality.mjs rules W / S / P / T / H. Today's failures are the known list (tests/fixtures/photo-quality-known.json);
// the list may only shrink: a new or changed photo that is under 1200 px wide, or sits next to a look-alike, FAILS.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { failures, load, lookDistance, jpegSize, MIN_W, LOOK_ALIKE } from '../scripts/photo-quality.mjs'

const KNOWN = JSON.parse(readFileSync(new URL('./fixtures/photo-quality-known.json', import.meta.url), 'utf8'))
const L = load()
const F = failures(L.cards, L.sig, L.tags, L.sha1Of, L.sizeOf, L.big)

test('H: data/photo-sig.json matches every photo on disk (sha1 + pixel size), so a replaced photo is re-checked', () => {
  assert.deepEqual(F.H, [])
})

for (const [k, what] of [['W', `a main photo under ${MIN_W} px wide`], ['S', 'neighbouring cards with the same pose + background tag'],
  ['P', 'neighbouring cards that look alike in the pixels'], ['T', 'a photo without a pose + bg tag']]) {
  test(`${k}: no new failure - ${what}`, () => {
    const fresh = F[k].filter((x) => !KNOWN[k].includes(x))
    assert.deepEqual(fresh, [], `new: ${fresh.join(', ')}  (fix the photo / the order / the tag; do NOT add it to the known list)`)
  })
  test(`${k}: the known list only shrinks (an entry that no longer fails must be removed)`, () => {
    const gone = KNOWN[k].filter((x) => !F[k].includes(x))
    assert.deepEqual(gone, [], `fixed, remove from tests/fixtures/photo-quality-known.json: ${gone.join(', ')}`)
  })
}

test('the checker itself: small width, equal tags, look-alike pixels and a stale hash all fail; distinct cards pass', () => {
  const card = (bc) => ({ barcode: bc, tab: 'necklaces', line: 'X', photo: `/img/fam/${bc}.jpg` })
  const same = '80'.repeat(180), other = Array.from({ length: 180 }, (_, i) => (i % 7 < 3 ? '20' : 'e0')).join('')
  const sig = { a: { sha1: 'x', w: 800, h: 1000, sig: same }, b: { sha1: 'x', w: 1600, h: 2000, sig: same }, c: { sha1: 'x', w: 1600, h: 2000, sig: other } }
  const tag = { pose: 'p', bg: 'g' }
  let f = failures([card('a'), card('b')], sig, { a: tag, b: tag })
  assert.deepEqual(f.W, ['a']); assert.deepEqual(f.S, ['a|b']); assert.deepEqual(f.P, ['a|b'])
  f = failures([card('b'), card('c')], sig, { b: tag, c: { pose: 'q', bg: 'g' } })
  assert.deepEqual([f.W, f.S, f.P, f.T], [[], [], [], []])
  f = failures([card('b'), card('c')], sig, { b: tag })
  assert.deepEqual(f.T, ['c'])
  f = failures([card('b')], sig, { b: tag }, () => 'other', () => [1600, 2000])
  assert.equal(f.H.length, 1)
  assert.ok(lookDistance(same, other) > LOOK_ALIKE)
  // the JPEG header reader agrees with the signature file for a real photo
  assert.deepEqual(jpegSize(readFileSync(new URL('../img/fam/7011_v3.jpg', import.meta.url))), [L.sig['7011'].w, L.sig['7011'].h])
})
