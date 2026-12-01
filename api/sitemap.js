// api/sitemap.js — /sitemap.xml (vercel.json rewrite; the static file was removed 1 Dec 2026): static pages + product pages.
// Product URLs come from api/_catalog.js; "sold online" from the /api/stock handler (same source as the pages).
// No import.meta (Vercel compiles api/*.js to CommonJS).
import { loadCatalog } from './_catalog.js';
import { sitemapXml } from './_product-page.js';
import { liveStock } from './_live.js';

let deps = { catalog: () => loadCatalog(), live: liveStock, today: () => new Date().toISOString().slice(0, 10) };
/** Test hook. */
export function _setDeps(d) { deps = { ...deps, ...d }; }

export default async function handler(req, res) {
  const list = deps.catalog();
  const live = await deps.live(list.map((it) => it.barcode));
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  return res.status(200).send(sitemapXml(list, live, deps.today()));
}
