// api/product.js — product pages, served at /p/<slug>-<barcode> (vercel.json rewrite -> /api/product?slug=...). 1 Dec 2026.
//   known barcode, current name part -> 200 page (Product JSON-LD; price + availability from /api/stock, same handler)
//   known barcode, other name part / bare barcode -> 301 to the canonical URL (renames never break a link)
//   anything else -> 404 page
// No import.meta (Vercel compiles api/*.js to CommonJS: import.meta once took checkout down).
import { loadCatalog, resolveSlug } from './_catalog.js';
import { offerFor, renderProductPage, renderNotFound, relatedItems } from './_product-page.js';
import { liveStock } from './_live.js';

let deps = { catalog: () => loadCatalog(), live: liveStock };
/** Test hook. */
export function _setDeps(d) { deps = { ...deps, ...d }; }

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  let hit = null;
  try { hit = resolveSlug(req.query && req.query.slug, deps.catalog()); } catch (e) { hit = null; }
  if (!hit) {
    res.setHeader('Cache-Control', 'public, s-maxage=300');
    return res.status(404).send(renderNotFound());
  }
  if (!hit.canonical) {
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
    res.setHeader('Location', hit.item.path);
    return res.status(301).send('');
  }
  const live = await deps.live([hit.item.barcode]);
  const offer = offerFor(hit.item, live);
  // stock is not second-critical (api/stock: 30 s); a page without live data is retried soon
  res.setHeader('Cache-Control', offer.known ? 'public, s-maxage=120, stale-while-revalidate=600' : 'public, s-maxage=30');
  return res.status(200).send(renderProductPage(hit.item, offer, relatedItems(hit.item, deps.catalog())));
}
