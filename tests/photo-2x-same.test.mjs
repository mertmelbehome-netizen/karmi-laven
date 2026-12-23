// Every @2x file must be the SAME PICTURE as its small file (K&D N2, Komuta 23 Dec 2026). A phone on the product page swaps the small
// file for the large one: if the large one is a different crop or a different shot, the photo jumps. 6099 was exactly that (the
// large file showed the whole tassel, the live file a tighter crop) and was dropped from data/photo-2x.json.
// data/photo-2x-sig.json is written by scripts/photo-2x-sig.py (Pillow): d = grey-thumbnail difference small vs large, c = a control
// (small vs ANOTHER picture's large file). The sha1s tie the numbers to the files: change a photo, run the script again.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const BIG = JSON.parse(readFileSync('data/photo-2x.json', 'utf8')); delete BIG._doc
const SIG = JSON.parse(readFileSync('data/photo-2x-sig.json', 'utf8'))
const sha = (p) => createHash('sha1').update(readFileSync(p.replace(/^\//, ''))).digest('hex')
const SAME = 4   // same picture at two sizes measures 1-1.4 here; a different picture 7+

test('photo-2x-sig covers exactly the mapped files and is not stale', () => {
  assert.deepEqual(Object.keys(SIG).sort(), Object.keys(BIG).sort(), 'run: py -3 -I -X utf8 scripts/photo-2x-sig.py')
  for (const p of Object.keys(BIG)) {
    assert.equal(SIG[p].s, sha(p), `${p} changed since the signature was made`)
    assert.equal(SIG[p].b, sha(BIG[p].src), `${BIG[p].src} changed since the signature was made`)
  }
})

test('every @2x file is the same picture as its small file', () => {
  const bad = Object.keys(BIG).filter((p) => !(SIG[p].d <= SAME))
  assert.deepEqual(bad, [], `different picture (or crop) at 2x: ${bad.join(', ')}`)
})

test('the check can tell pictures apart: every control (another picture) measures above the limit', () => {
  const weak = Object.keys(BIG).filter((p) => !(SIG[p].c > SAME * 1.5))
  assert.deepEqual(weak, [], `control too close to the limit: ${weak.join(', ')}`)
})
