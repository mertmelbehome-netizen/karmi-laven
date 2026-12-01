// api/_catalog.js — the product list behind the product pages (/p/<slug>-<barcode>) and the sitemap (1 Dec 2026).
//
// Identity only (names, images, tabs): the SAME two sources the home page draws its cards from:
//   - Gradient Edit: index.html `const DATA=[...]` (type + colour + image);
//   - families:      data/cards.json `cards` (line + name + photo).
// Prices, stock and availability are NEVER read here: they come from /api/stock (api/product.js calls the same handler).
//
// URL rule (Online & Wholesale, Merchant feed link, 1 Dec 2026): /p/<slug(name)>-<lowercase barcode>. The barcode at the end is
// the key: a request whose tail is a known barcode always resolves, and a different name part (renamed product, typo, bare
// /p/<barcode>) gets a 301 to the current canonical URL, so a name change never breaks a link.
//
// Files are read with fs from process.cwd() (vercel.json includeFiles), NOT import.meta: Vercel compiles api/*.js to CommonJS.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SITE = 'https://www.karmilaven.com';
// Not on a product page (design note B, "Hair stays on HOLD"; rings: never shown until a QC photo + flat group R is on).
export const EXCLUDED_TABS = Object.freeze(['hair', 'rings']);

/** ASCII, lowercase, hyphen-separated. Same function as js/product-links.js klSlug (tests/product-pages.test.mjs). */
export function slugify(s) {
  return String(s || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** The product path for a name + barcode: /p/<slug(name)>-<lowercase barcode>. */
export function productPath(name, barcode) {
  const s = slugify(name), b = slugify(barcode);
  return '/p/' + (s ? s + '-' : '') + b;
}

/** index.html DATA rows (Gradient Edit) from the page source. */
export function parseGradientData(html) {
  const m = String(html).match(/const DATA=(\[[\s\S]*?\]), PRICE=/);
  if (!m) throw new Error('index.html: DATA not found');
  return JSON.parse(m[1]);
}

/** Catalogue entries from the two sources (pure; tests pass fixtures). */
export function buildCatalog(gradientRows, cards) {
  const out = [];
  const seen = new Set();
  for (const d of gradientRows || []) {
    if (!d || !d.barcode || seen.has(String(d.barcode))) continue;
    const bc = String(d.barcode), name = `${d.color_en} ${d.type}`;
    const tile = !d.img || String(d.img).indexOf('/img/tone/') === 0;
    seen.add(bc);
    out.push({ barcode: bc, kind: 'gradient', tab: 'gradient', name, line: d.type, colour: d.color_en, swatch: d.swatch || null,
      image: tile ? null : d.img, ai_image: !tile && String(d.img).indexOf('/img/gradient/') === 0, path: productPath(name, bc) });
  }
  for (const c of cards || []) {
    if (!c || !c.barcode || seen.has(String(c.barcode))) continue;
    if (EXCLUDED_TABS.indexOf(c.tab) >= 0) continue;
    if (!c.photo && !c.tile_sellable) continue;   // "Photo coming" and not sellable: no page (same as the card)
    const bc = String(c.barcode), name = `${c.name} ${c.line}`;
    seen.add(bc);
    out.push({ barcode: bc, kind: 'family', tab: c.tab, name, line: c.line, colour: c.name, swatch: c.swatch || null,
      image: c.photo || null, ai_image: !!c.ai_image, path: productPath(name, bc) });
  }
  return out;
}

let cached = null;
/** The deployed catalogue (read once per cold start; <cwd> = project root on Vercel and in npm test). */
export function loadCatalog() {
  if (cached) return cached;
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
  const cards = JSON.parse(readFileSync(join(process.cwd(), 'data', 'cards.json'), 'utf8')).cards;
  cached = buildCatalog(parseGradientData(html), cards);
  return cached;
}

/**
 * Resolve the part after /p/. Returns { item, canonical } (canonical=false -> 301 to item.path) or null (404).
 * The barcode at the end decides; the longest matching barcode wins (barcodes may contain '-').
 */
export function resolveSlug(slug, list) {
  const raw = String(slug || '').replace(/\/+$/, ''), s = raw.toLowerCase();
  if (!s || s.length > 200) return null;
  let best = null;
  for (const it of list) {
    const b = slugify(it.barcode);
    if (s === b || s.endsWith('-' + b)) { if (!best || b.length > slugify(best.barcode).length) best = it; }
  }
  if (!best) return null;
  return { item: best, canonical: '/p/' + raw === best.path };   // case or name differs -> 301
}
