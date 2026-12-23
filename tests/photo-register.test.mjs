// Approved photo register (23 Dec 2026, Komuta): every main and gallery file on a card is listed in data/photo-approved.json with its
// sha1, card and basis. A new or changed file that is not registered FAILS: it needs a K&D check against the real photo first, then a
// new entry. No raw shoots (Mert 23 Dec): only AI renders / styled images, never our own phone or till photos.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'

const rd = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url), 'utf8'))
const CARDS = rd('data/cards.json').cards
const REG = rd('data/photo-approved.json')
const files = []
for (const c of CARDS) {
  if (c.photo) files.push([c.photo, c])
  for (const p of c.photos || []) files.push([p.src, c, p])
}
const sha1 = (src) => createHash('sha1').update(readFileSync(new URL('..' + src, import.meta.url))).digest('hex')

test('register: every main and gallery photo file is listed with a matching sha1 (an unlisted or changed file fails)', () => {
  const bad = []
  for (const [src, c] of files) {
    const e = REG[src]
    if (!e) { bad.push(`${c.barcode}: ${src} not in data/photo-approved.json`); continue }
    if (!existsSync(new URL('..' + src, import.meta.url))) { bad.push(`${src} missing`); continue }
    if (e.sha1 !== sha1(src)) bad.push(`${c.barcode}: ${src} changed since it was registered (new name _vN + new entry)`)
    if (e.card !== c.barcode) bad.push(`${src} registered for ${e.card}, used by ${c.barcode}`)
    if (!/^(live-pre-23dec|kd-pass:PR \d+|kd-pass:[\w.-]+)$/.test(e.basis)) bad.push(`${src}: basis "${e.basis}"`)
  }
  assert.deepEqual(bad, [])
})

const BIG = rd('data/photo-2x.json')
delete BIG._doc

test('register: the @2x large file of every card photo is listed too, with a matching sha1 and the same card', () => {
  const bad = []
  for (const [src, c] of files) {
    const b = BIG[src]
    if (!b) continue
    const e = REG[b.src]
    if (!e) { bad.push(`${c.barcode}: ${b.src} not in data/photo-approved.json`); continue }
    if (e.sha1 !== sha1(b.src)) bad.push(`${b.src} changed since it was registered`)
    if (e.card !== c.barcode) bad.push(`${b.src} registered for ${e.card}, used by ${c.barcode}`)
  }
  assert.deepEqual(bad, [])
})

test('register: no stale entries (a registered file that no card uses is removed from the register)', () => {
  const used = new Set([...files.map(([s]) => s), ...files.map(([s]) => BIG[s] && BIG[s].src).filter(Boolean)])
  assert.deepEqual(Object.keys(REG).filter((k) => k !== '_doc' && !used.has(k)), [])
})

test('register: no raw-shoot file names (ops/, nk_real, site_real, till/stockroom/staff photos) as a card photo', () => {
  for (const [src] of files) assert.doesNotMatch(src, /\/(ops|nk_real|site_real|raw|store)[_/]|IMG_\d|PXL_|WhatsApp/i, src)
})

test('gallery: no two photos of one card are the same file or the same bytes, and extra photos carry a boolean ai flag + their own alt', () => {
  for (const c of CARDS) {
    const ph = c.photos || []
    if (!ph.length) continue
    assert.equal(new Set(ph.map((p) => p.src)).size, ph.length, c.barcode + ' duplicate src')
    assert.equal(new Set(ph.map((p) => sha1(p.src))).size, ph.length, c.barcode + ' same pose (identical bytes)')
    assert.equal(new Set(ph.map((p) => p.alt)).size, ph.length, c.barcode + ' two photos with the same alt text')
    ph.forEach((p, i) => { if (i > 0) assert.equal(typeof p.ai, 'boolean', c.barcode + ' ai flag ' + i) })
    assert.equal(ph[0].src, c.photo, c.barcode + ' photos[0] is the main photo')
  }
})

test('7011: both photos carry ai true and different alt texts (K&D PR 218 notes)', () => {
  const c = CARDS.find((x) => x.barcode === '7011')
  assert.deepEqual(c.photos.map((p) => p.ai), [true, true])
  assert.notEqual(c.photos[0].alt, c.photos[1].alt)
})
