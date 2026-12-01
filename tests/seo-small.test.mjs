// SEO small pass (30 Nov 2026): K-125 wording, Search Console tag, meta length, canonical + description on the
// legal pages, en-GB, sitemap lastmod, image cache header, Organization/WebSite JSON-LD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const html = read('index.html');
const PAGES = ['privacy', 'terms', 'shipping-returns', 'contact'];

test('K-125: every "70% off" in the static pages has the 10+ condition in the same phrase (right before or after it)', () => {
  for (const f of ['index.html', ...PAGES.map((p) => p + '.html')]) {
    const s = read(f).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
    for (const m of s.matchAll(/70% off/g)) {
      const near = s.slice(Math.max(0, m.index - 80), m.index + 90).replace(/<[^>]+>/g, '');
      assert.match(near, /(when you buy|when your bag has|any) (any )?10\+|10\+ items|10 or more/, f + ': unconditional "70% off": ' + near);
    }
  }
});

test('K-125: the offer bar keeps its condition: "70% off when you buy 10+ items" (static copies + the renderer); slide-1 dot says it too', () => {
  const bar = '<b class="bm-pct">Instant 70% off</b> <span class="bm-when">when you buy any 10+ items</span>';
  assert.equal(html.split(bar).length - 1, 4);
  assert.ok(html.includes('aria-label="Slide 1 of 3: Instant 70% off when you buy any 10+ items"'));
});

test('home: Search Console / Merchant Center verification tag, title <= 60, meta keeps the 10+ condition next to 70%', () => {
  assert.match(html, /<meta name="google-site-verification" content="dP8gv7_1BEHBfPnW9VmaD5yx3lqcOP17txKIle-G4wA">/);
  const d = html.match(/<meta name="description" content="([^"]*)">/)[1];
  assert.match(d, /when you buy any 10\+ items \(Instant 70% off every item, any mix\)/);
  const t = html.match(/<title>([^<]*)<\/title>/)[1].replace(/&amp;/g, '&');
  assert.ok(t.length <= 60, 'title ' + t.length);
});

test('legal pages: canonical (www) + meta description; en-GB everywhere', () => {
  assert.match(html, /<html lang="en-GB">/);
  for (const p of PAGES) {
    const s = read(p + '.html');
    assert.match(s, /<html lang="en-GB">/, p);
    assert.match(s, new RegExp('<link rel="canonical" href="https://www\.karmilaven\.com/' + p + '\.html">'), p);
    const d = s.match(/<meta name="description" content="([^"]*)">/);
    assert.ok(d && d[1].length >= 50 && d[1].length <= 155, p);
  }
});

// 1 Dec 2026 (feat/product-pages): sitemap.xml is served by api/sitemap.js (static pages + product pages); same checks on its output
test('sitemap: every url has lastmod, no changefreq/priority', async () => {
  const { sitemapXml } = await import('../api/_product-page.js');
  const { loadCatalog } = await import('../api/_catalog.js');
  const s = sitemapXml(loadCatalog(), null, '2026-12-01');
  const n = (s.match(/<url>/g) || []).length;
  assert.equal((s.match(/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g) || []).length, n);
  assert.ok(!/changefreq|priority/.test(s));
});

test('vercel.json: /img/ cache is short (no immutable: image names are not hashed)', () => {
  const v = JSON.parse(read('vercel.json'));
  const h = v.headers.find((x) => x.source === '/img/(.*)').headers.find((x) => x.key === 'Cache-Control').value;
  assert.match(h, /max-age=86400/);
  assert.ok(!/immutable/.test(h));
});

test('JSON-LD: Organization + WebSite graph parses; the collection description keeps the 10+ condition', () => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const g = blocks.find((b) => b['@graph']);
  assert.deepEqual(g['@graph'].map((x) => x['@type']).sort(), ['Organization', 'WebSite']);
  const c = blocks.find((b) => b['@type'] === 'ProductCollection');
  assert.match(c.description, /when you buy any 10 or more items \(any mix\), or £5, £8 or £13 each for 1–9 items/);
  assert.equal(c.offers.lowPrice, '5.00');
});
