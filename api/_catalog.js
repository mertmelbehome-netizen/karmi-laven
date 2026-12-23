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
// Not on a product page (rings: never shown until a QC photo + flat group R is on). Hair got pages on 23 Dec 2026 (Hair chip
// is live with sellable clips B / claws C; a tap on a hair card was a dead tap): cards need a photo or a sellable tile, like every tab.
export const EXCLUDED_TABS = Object.freeze(['rings']);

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

// Product page names (title, h1, JSON-LD name, slug) that differ from "<card name> <line>" (Online & Wholesale, K&D D1/D2,
// 1 Dec 2026; the Merchant feed takes its titles from the live page). The card's `line` (home page grouping key) is NOT
// changed. A changed slug is safe: the old URL ends in the same barcode and gets a 301 to the new one.
//   LINE_PAGE_NAME: a line whose name does not say the product type gets it on the page ("Sparkle Line" -> "... Bracelet").
//   NAME_FIX: one-off names keyed by barcode (6180: "Rose, starfish charm Charm Necklace" said "charm" twice).
//   'Bead Necklace' / 'Crystal Necklace' -> 'Faceted Bead Necklace' (23 Dec 2026, Komuta N4; before: "Glass Crystal ..." from K&D 2 Dec).
//   No title, slug or material line says glass or crystal (Mert 23 Nov: plastic, not glass; K-279 asks for the exact material);
//   the old "glass-crystal" URLs end in the same barcode and 301 to the new one (tests/n4-faceted-bead.test.mjs).
export const LINE_PAGE_NAME = Object.freeze({ 'Sparkle Line': 'Sparkle Line Bracelet', 'Bead Necklace': 'Faceted Bead Necklace', 'Crystal Necklace': 'Faceted Bead Necklace' });
export const NAME_FIX = Object.freeze({ '6180': 'Rose Starfish Charm Necklace', '1402': 'Mist Starfish Bead Necklace', '1328': 'Seafoam Starfish Bead Necklace' });
// K&D #172 F3: 1402 (rough grey pieces) and 1328 (plain opaque round beads) are not faceted beads: no material word in title, no material line
export const NO_GLASS_FAMILY = Object.freeze(['1402', '1328']);
// Gradient Edit page type by DB type: the DB types say 'Lux', which never reaches a customer title; the title says
// "Faceted Bead" instead (23 Dec 2026; "Glass Crystal" before). index.html DATA `type` is NOT changed.
export const GRADIENT_PAGE_TYPE = Object.freeze({ 'Lux Bracelet': 'Faceted Bead Bracelet', 'Lux Cobra Bracelet': 'Faceted Bead Cobra Bracelet' });
// The one material line of the product page ("Faceted beads", 23 Dec 2026; no JSON-LD material): ONLY the Gradient Edit and the lines
// below; every other product has no material line (products.material is empty, no supplier spec).
// K&D #170 F1 / #169 F1: 1251 (plain opaque round beads) and 1796 (frosted cylinders) hold no faceted glass, so its title carries no 'Faceted Bead' (type without the material word)
export const NO_GLASS_TYPE = Object.freeze({ '1251': 'Cobra Bracelet', '1796': 'Cobra Bracelet' });
// Gradient Edit pieces that share colour AND type got the same page name (7 pairs/triples, Online & Wholesale 9 Dec 2026): the charm is what tells them apart,
// so the name carries it. Keyed by barcode; looked at in the card photos (1082/1304 in the real ops photos: 1082 has the larger starfish, 1304 the smaller (both have gold beads beside it)).
// Old URLs end in the same barcode and 301 to the new one. 'Evil eye' is never written (Karmi no-nazar rule): those two say Star.
export const GRADIENT_NAME = Object.freeze({
  '1074': 'Champagne Faceted Bead Starfish Bracelet', '1049': 'Champagne Faceted Bead Heart Bracelet',
  '1082': 'Baby Green Faceted Bead Large Starfish Bracelet', '1304': 'Baby Green Faceted Bead Petite Starfish Bracelet',
  '1077': 'Dusty Rose Faceted Bead Starfish Bracelet', '1068': 'Dusty Rose Faceted Bead Daisy Bracelet',
  '1062': 'Baby Pink Faceted Bead Daisy Bracelet', '1059': 'Baby Pink Faceted Bead Heart Bracelet',
  '1045': 'Clear Faceted Bead Heart Bracelet', '1070': 'Clear Faceted Bead Daisy Bracelet', '1307': 'Clear Faceted Bead Starfish Bracelet',
  '1112': 'Lotus Pink Faceted Bead Heart Cobra Bracelet', '1103': 'Lotus Pink Faceted Bead Star Cobra Bracelet',
  '1110': 'Teal Faceted Bead Heart Cobra Bracelet', '1104': 'Teal Faceted Bead Star Cobra Bracelet',
});
export const FACETED_BEADS = 'Faceted beads';
export const FACETED_LINES = Object.freeze(['Bead Necklace', 'Crystal Necklace']);
// "Natural Stone" (K&D 2 Dec 2026): allowed in a customer text ONLY for a barcode listed here, each with a written supplier
// record naming the stone (DN / invoice / spec line). Empty today: the stone categories keep neutral names
// ("Double Stretch Bracelets", "Chip Necklaces"). Data, not free text; tests/claims.test.mjs enforces it.
// 3 Dec 2026 (owner, Mert's own words: 'double stretch dogaltas olsun ismi'): the Double Stretch line is named Natural Stone; its 13 barcodes
// (cards.json line 'Stretch Double Bracelet'; 0624 is sold as Cube Bead Stretch and is NOT in it) are the owner-named list.
export const NATURAL_STONE_SKUS = Object.freeze(['7114', '7112', '0562', '1369', '0649', '1361', '0626', '0962', '1368', '1366', '1362', '1359', '1358']);

/** The product page type of a Gradient Edit DB type (never 'Lux'). */
export function gradientPageType(type) {
  return GRADIENT_PAGE_TYPE[type] || String(type || '').replace(/\blux\s+/gi, '');
}

/** The product page name of a family card. */
export function familyPageName(c) {
  const bc = String(c.barcode);
  if (NAME_FIX[bc]) return NAME_FIX[bc];
  return `${c.name} ${LINE_PAGE_NAME[c.line] || c.line}`;
}

/** Large-photo fields of a catalogue item: image2x (file) + the two srcset widths, or image2x null (= today's single file). */
function bigOf(big, img, own2x) {
  const b = img && big[img];
  if (b && b.src) return { image2x: b.src, image1w: b.w1 || 800, image2xw: b.w || 1600 };
  return { image2x: img && own2x ? own2x : null, image1w: 800, image2xw: 1600 };
}

/** Look-closer pair of a family card (animation E): { src, src2x, w2x, x, y } or null. Needs the card's QC main photo AND a QC <bc>_2 gallery photo, and a listed focus point. */
function closeOf(close, big, c) {
  const f = close[String(c.barcode)];
  if (!f || !c.photo || !c.photo_qc || !Number.isFinite(f.x) || !Number.isFinite(f.y)) return null;
  const want = `/img/fam/${c.barcode}_2.jpg`;
  const g = (c.photos || []).find((p) => p && p.src === want && p.qc === true);
  if (!g) return null;
  const b = big[want];
  return { src: want, src2x: b && b.src ? b.src : null, w1: b && b.w1 ? b.w1 : 800, w2x: b && b.w ? b.w : 1600, x: f.x, y: f.y };
}

/** Catalogue entries from the two sources (pure; tests pass fixtures). */
export function buildCatalog(gradientRows, cards, big, close) {
  const out = [];
  close = close || {};   // data/photo-close.json: barcode -> { x, y } (the look-closer pairs: worn main photo + its <bc>_2 close-up)
  big = big || {};   // data/photo-2x.json: live photo path -> { src, w, w1 } (the large file, its width, the width the small file gives a 4:5 box)
  const seen = new Set();
  for (const d of gradientRows || []) {
    if (!d || !d.barcode || seen.has(String(d.barcode))) continue;
    const bc = String(d.barcode), type = NO_GLASS_TYPE[String(d.barcode)] || gradientPageType(d.type), name = GRADIENT_NAME[bc] || `${d.color_en} ${type}`;
    const tile = !d.img || String(d.img).indexOf('/img/tone/') === 0;
    seen.add(bc);
    out.push({ barcode: bc, kind: 'gradient', tab: 'gradient', name, line: d.type, type, material: d.nomat ? null : FACETED_BEADS, mdesc: d.mdesc || null, colour: d.color_en, swatch: d.swatch || null,
      image: tile ? null : d.img, ...bigOf(big, tile ? null : d.img), ai_image: !tile && String(d.img).indexOf('/img/gradient/') === 0, path: productPath(name, bc) });
  }
  for (const c of cards || []) {
    if (!c || !c.barcode || seen.has(String(c.barcode))) continue;
    if (EXCLUDED_TABS.indexOf(c.tab) >= 0) continue;
    if (!c.photo && !c.tile_sellable) continue;   // "Photo coming" and not sellable: no page (same as the card)
    const bc = String(c.barcode), name = familyPageName(c);
    seen.add(bc);
    out.push({ barcode: bc, kind: 'family', tab: c.tab, name, line: c.line, type: NO_GLASS_FAMILY.indexOf(bc) >= 0 ? c.line : (LINE_PAGE_NAME[c.line] || c.line),   // K&D #172 R2: crumbs / p.line of 1402 / 1328 say plain "Bead Necklace"
      material: FACETED_LINES.indexOf(c.line) >= 0 && NO_GLASS_FAMILY.indexOf(bc) < 0 ? FACETED_BEADS : null, colour: c.name, swatch: c.swatch || null, mdesc: c.mdesc || null,
      image: c.photo || null, image_alt: c.photo_alt || null, ...bigOf(big, c.photo, c.photo_2x), close: closeOf(close, big, c), ai_image: !!c.ai_image, path: productPath(name, bc) });
  }
  return out;
}

let cached = null;
/** The deployed catalogue (read once per cold start; <cwd> = project root on Vercel and in npm test). */
export function loadCatalog() {
  if (cached) return cached;
  const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
  const cards = JSON.parse(readFileSync(join(process.cwd(), 'data', 'cards.json'), 'utf8')).cards;
  let big = {}; try { big = JSON.parse(readFileSync(join(process.cwd(), 'data', 'photo-2x.json'), 'utf8')); delete big._doc; } catch (e) { big = {}; }
  let close = {}; try { close = JSON.parse(readFileSync(join(process.cwd(), 'data', 'photo-close.json'), 'utf8')); delete close._doc; } catch (e) { close = {}; }
  cached = buildCatalog(parseGradientData(html), cards, big, close);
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
