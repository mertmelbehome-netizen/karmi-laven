// scripts/photo-quality.mjs - the photo rules behind tests/photo-quality.test.mjs (Mert 23 Dec 2026: pixelated product photos, same
// angle on neighbouring cards). Reads data/cards.json, data/photo-sig.json (scripts/photo-sig.py), data/photo-tags.json.
//   node scripts/photo-quality.mjs          prints today's failures (to refresh tests/fixtures/photo-quality-known.json by hand)
// Rules (a failure is listed in the known file or it fails the test; the known file may only SHRINK):
//   W  a card's main photo is at least MIN_W px wide (phone product page needs ~1074 px: 358 CSS px at 3x)
//   S  two neighbouring cards of one line (data order, = the grid order) must not share pose + background tag
//   P  ... nor look alike in the pixels: whole-image 12x15 grey thumbnails, mean removed, mean abs diff < LOOK_ALIKE
//      (the 10 Crystal Necklaces are one background recoloured: tags alone would not have caught that)
//   T  a card with a photo carries a pose + bg tag (cards without one are listed as known; a new card must have one)
//   H  the signature file is current: sha1 + pixel size of the file on disk (stale = run scripts/photo-sig.py)
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIN_W = 1200;
export const LOOK_ALIKE = 8.5;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const cells = (s) => Array.from({ length: s.length / 2 }, (_, i) => parseInt(s.slice(i * 2, i * 2 + 2), 16));
export function lookDistance(a, b) {
  const x = cells(a), y = cells(b), mx = x.reduce((p, q) => p + q, 0) / x.length, my = y.reduce((p, q) => p + q, 0) / y.length;
  let t = 0; for (let i = 0; i < x.length; i++) t += Math.abs((x[i] - mx) - (y[i] - my));
  return t / x.length;
}
/** Pixel size of a JPEG from its header (no image library): [w, h] or null. */
export function jpegSize(buf) {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}
/** All current failures: { W:[bc], S:['a|b'], P:['a|b'], T:[bc] } (H is returned apart: it is never "known"). */
export function failures(cards, sig, tags, sha1Of, sizeOf, big = {}) {
  const out = { W: [], S: [], P: [], T: [], H: [] };
  const withPhoto = cards.filter((c) => c.photo);
  for (const c of withPhoto) {
    const g = sig[c.barcode];
    if (!g) { out.H.push(`${c.barcode}: no entry in data/photo-sig.json (run scripts/photo-sig.py)`); continue; }
    if (sha1Of) {
      const sz = sizeOf(c.photo);
      if (sha1Of(c.photo) !== g.sha1 || !sz || sz[0] !== g.w || sz[1] !== g.h) out.H.push(`${c.barcode}: ${c.photo} changed since data/photo-sig.json (run scripts/photo-sig.py)`);
    }
    if (Math.max(g.w, (big[c.photo] && big[c.photo].w) || 0) < MIN_W) out.W.push(c.barcode);   // the large file (data/photo-2x.json) counts: the product page loads it
    const t = tags[c.barcode];
    if (!t || !t.pose || !t.bg) out.T.push(c.barcode);
  }
  const lines = new Map();
  for (const c of withPhoto) { const k = c.tab + '/' + c.line; if (!lines.has(k)) lines.set(k, []); lines.get(k).push(c); }
  for (const L of lines.values()) for (let i = 1; i < L.length; i++) {
    const a = L[i - 1], b = L[i], key = a.barcode + '|' + b.barcode, ta = tags[a.barcode], tb = tags[b.barcode];
    if (ta && tb && ta.pose && ta.bg && ta.pose === tb.pose && ta.bg === tb.bg) out.S.push(key);
    if (sig[a.barcode] && sig[b.barcode] && lookDistance(sig[a.barcode].sig, sig[b.barcode].sig) < LOOK_ALIKE) out.P.push(key);
  }
  return out;
}
const rd = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
export function load() {
  const cards = rd('data/cards.json').cards, sig = rd('data/photo-sig.json'), tags = rd('data/photo-tags.json'), big = rd('data/photo-2x.json');
  delete tags._doc; delete big._doc;
  const file = (p) => readFileSync(join(ROOT, p.replace(/^\//, '')));
  return { cards, sig, tags, sha1Of: (p) => createHash('sha1').update(file(p)).digest('hex'), sizeOf: (p) => jpegSize(file(p)), big };
}
import { createHash } from 'node:crypto';
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { cards, sig, tags, sha1Of, sizeOf, big } = load();
  console.log(JSON.stringify(failures(cards, sig, tags, sha1Of, sizeOf, big), null, 1));
}
