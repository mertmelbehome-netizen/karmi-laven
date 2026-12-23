// Product pages /p/<slug>-<barcode> + sitemap (1 Dec 2026, SEO item 1, design note 2026-11-30_karmi_product_pages_ga4_design B).
// URL rule (Online & Wholesale, Merchant feed): /p/<slugify(name)>-<lowercase barcode>; the barcode alone resolves the page.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { slugify, productPath, buildCatalog, loadCatalog, parseGradientData, resolveSlug, familyPageName } from '../api/_catalog.js'
import { offerFor, productJsonLd, renderProductPage, sitemapXml, describe } from '../api/_product-page.js'
import { liveStock } from '../api/_live.js'
import productHandler, { _setDeps as setProductDeps } from '../api/product.js'
import sitemapHandler, { _setDeps as setSitemapDeps } from '../api/sitemap.js'
import { LADDERS, publicLadders } from '../api/_pricing.js'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const CAT = loadCatalog()
const CARDS = JSON.parse(read('data/cards.json')).cards
const DATA = parseGradientData(read('index.html'))
const LAD = publicLadders(LADDERS)
const G = CAT.find((x) => x.kind === 'gradient')
const F = CAT.find((x) => x.kind === 'family' && x.image)

function live({ stock = {}, sellable = {}, price_pence = {}, online_group = {}, shown = {}, ok = true } = {}) {
  return { ok, store: 'WAT', stock, sellable, price_pence, online_group, shown, ladders: LAD }
}
function fakeRes() {
  return { code: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v }, status(c) { this.code = c; return this }, send(b) { this.body = b; return this } }
}
const ldOf = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]))

test('slug: ASCII, lowercase, hyphens; path = /p/<slug(name)>-<lowercase barcode>', () => {
  assert.equal(slugify('Ice Blue Lux Cobra Bracelet'), 'ice-blue-lux-cobra-bracelet')
  assert.equal(slugify('  Rosé & Gold / Charm!! '), 'rose-and-gold-charm')
  assert.equal(slugify('—'), '')
  assert.equal(productPath('Ice Blue Lux Cobra Bracelet', '1268'), '/p/ice-blue-lux-cobra-bracelet-1268')
  assert.equal(productPath('Aqua Clover Stretch Charm Bracelet', '03010013'), '/p/aqua-clover-stretch-charm-bracelet-03010013')
  assert.equal(productPath('', '1268'), '/p/1268')
})

test('catalogue: every Gradient DATA row + photo/tile-sellable cards (hair included since 23 Dec); no rings; paths unique and end in the barcode', () => {
  assert.equal(CAT.filter((x) => x.kind === 'gradient').length, DATA.length)
  const fam = CARDS.filter((c) => c.tab !== 'rings' && (c.photo || c.tile_sellable))
  assert.equal(CAT.filter((x) => x.kind === 'family').length, fam.length)
  assert.ok(!CAT.some((x) => x.tab === 'rings') && CAT.some((x) => x.tab === 'hair'))
  const paths = CAT.map((x) => x.path)
  assert.equal(new Set(paths).size, paths.length)
  for (const x of CAT) {
    assert.match(x.path, /^\/p\/[a-z0-9]+(-[a-z0-9]+)*$/, x.path)
    assert.ok(x.path.endsWith('-' + x.barcode.toLowerCase()), x.path)
  }
})

test('home links (js/product-links.js) build the same path for every barcode as the server catalogue', () => {
  const ctx = { window: { DATA } }
  vm.runInNewContext(read('js/product-links.js'), ctx)
  const client = ctx.window.klProductPaths(DATA, CARDS)
  const server = Object.fromEntries(CAT.map((x) => [x.barcode, x.path]))
  assert.deepEqual({ ...client }, server)
  assert.match(read('index.html'), /<script src="\/js\/product-links\.js\?v=chips9" defer><\/script>/)
})

test('resolve: canonical path; other name part or bare barcode -> redirect target; unknown -> null', () => {
  const s = G.path.slice(3)
  assert.deepEqual(resolveSlug(s, CAT), { item: G, canonical: true })
  assert.deepEqual(resolveSlug('old-name-' + G.barcode, CAT), { item: G, canonical: false })
  assert.deepEqual(resolveSlug(G.barcode, CAT), { item: G, canonical: false })
  assert.deepEqual(resolveSlug(s.toUpperCase(), CAT), { item: G, canonical: false })
  assert.equal(resolveSlug('no-such-piece-999999', CAT), null)
  assert.equal(resolveSlug('', CAT), null)
  assert.equal(resolveSlug(undefined, CAT), null)
  // a barcode that is the tail of a longer one never steals it: the longest barcode match wins
  const list = buildCatalog([], [{ barcode: '13', tab: 'bracelets', line: 'L', name: 'A', photo: '/x.jpg' }, { barcode: '0013', tab: 'bracelets', line: 'L', name: 'B', photo: '/y.jpg' }])
  assert.equal(resolveSlug('b-l-0013', list).item.barcode, '0013')
  assert.equal(resolveSlug('a-l-13', list).item.barcode, '13')
})

test('offer: price + availability only from the /api/stock body (Gradient = gradient_group single; others = price_pence, sellable)', () => {
  const gp = LAD.groups[LAD.gradient_group].single
  assert.deepEqual(offerFor(G, null), { known: false })
  assert.deepEqual(offerFor(G, { ok: false, stock: {} }), { known: false })
  const o = offerFor(G, live({ stock: { [G.barcode]: 5 }, shown: { [G.barcode]: true } }))
  assert.equal(o.pricePence, gp); assert.equal(o.inStock, true)
  assert.equal(offerFor(G, live({ stock: { [G.barcode]: 0 } })).inStock, false)
  assert.equal(offerFor(G, live({ stock: { [G.barcode]: 4 }, shown: { [G.barcode]: false } })).inStock, false)
  const f = offerFor(F, live({ sellable: { [F.barcode]: 3 }, price_pence: { [F.barcode]: 1300 }, online_group: { [F.barcode]: 'C' } }))
  assert.equal(f.pricePence, 1300); assert.equal(f.inStock, true)
  assert.deepEqual(f.deal, { each: LAD.groups.C.tier_each, from: LAD.cart_qty_tier.from, pct: 70 })
  assert.equal(offerFor(F, live({ sellable: { [F.barcode]: 0 }, price_pence: { [F.barcode]: 1300 }, online_group: { [F.barcode]: 'C' } })).inStock, false)
  assert.deepEqual(offerFor(F, live({ sellable: { [F.barcode]: 0 } })), { known: true, pricePence: null, inStock: false })
})

test('JSON-LD Product shape: name, image, sku/mpn, brand, url; Offer GBP price, availability, return policy, shipping', () => {
  const o = offerFor(G, live({ stock: { [G.barcode]: 5 } }))
  const ld = productJsonLd(G, o)
  assert.equal(ld['@type'], 'Product')
  assert.equal(ld.name, G.name)
  assert.equal(ld.sku, G.barcode); assert.equal(ld.mpn, G.barcode)
  assert.equal(ld.brand.name, 'Karmi Laven')
  assert.equal(ld.url, 'https://www.karmilaven.com' + G.path)
  if (G.image) assert.deepEqual(ld.image, ['https://www.karmilaven.com' + G.image])
  assert.equal(ld.offers['@type'], 'Offer')
  assert.equal(ld.offers.priceCurrency, 'GBP')
  assert.equal(ld.offers.price, (o.pricePence / 100).toFixed(2))
  assert.equal(ld.offers.availability, 'https://schema.org/InStock')
  assert.equal(ld.offers.url, ld.url)
  assert.equal(ld.offers.hasMerchantReturnPolicy.merchantReturnDays, 14)
  assert.equal(ld.offers.shippingDetails.shippingRate.value, '3.99')
  assert.equal(ld.offers.shippingDetails.shippingDestination.addressCountry, 'GB')
  assert.equal(productJsonLd(G, offerFor(G, live({ stock: {} }))).offers.availability, 'https://schema.org/OutOfStock')
  assert.equal(productJsonLd(G, { known: false }).offers, undefined)
  assert.ok(describe(G).split(/\s+/).length >= 50 && describe(F).split(/\s+/).length >= 50)
})

test('page: h1, canonical, og, image, the same price in text and JSON-LD, K-125 10+ line, delivery sentence, shared footer', () => {
  const o = offerFor(F, live({ sellable: { [F.barcode]: 3 }, price_pence: { [F.barcode]: 800 }, online_group: { [F.barcode]: 'B' } }))
  const h = renderProductPage(F, o)
  assert.match(h, new RegExp('<h1>' + F.name + '</h1>'))
  assert.match(h, new RegExp(`<link rel="canonical" href="https://www\\.karmilaven\\.com${F.path}">`))
  assert.match(h, /<meta property="og:title" content="[^"]+">/)
  assert.match(h, /<meta name="description" content="[^"]{50,}">/)
  assert.match(h, new RegExp(`<img src="${F.image}" width="\\d+" height="\\d+"`))
  assert.ok(h.includes('<b>£8.00</b> each'))
  assert.equal(ldOf(h)[0].offers.price, '8.00')
  assert.ok(h.includes('70% off when you buy 10+ items, £2.40 each'))
  assert.ok(h.includes('£3.99 UK delivery, free on orders of £30 or more'))
  assert.ok(h.includes('<a href="/#cookie-settings">Cookie settings</a>'))
  assert.ok(!/noindex/.test(h))
  const not = renderProductPage(F, offerFor(F, live({})))
  assert.match(not, /<meta name="robots" content="noindex">/)
  assert.ok(not.includes('Not available online right now'))
  assert.equal(ldOf(not)[0].offers, undefined)
  assert.ok(renderProductPage(G, offerFor(G, live({ stock: {} }))).includes('Sold out online'))
})

test('handler: unknown slug -> 404 page (not 500); other name part -> 301 to canonical; known -> 200 with live data', async () => {
  let asked = null
  setProductDeps({ live: async (bcs) => { asked = bcs; return live({ stock: { [G.barcode]: 9 } }) } })
  let r = fakeRes(); await productHandler({ query: { slug: 'nothing-here-1' } }, r)
  assert.equal(r.code, 404); assert.match(r.body, /Page not found/); assert.match(r.body, /noindex/)
  r = fakeRes(); await productHandler({ query: {} }, r); assert.equal(r.code, 404)
  r = fakeRes(); await productHandler({ query: { slug: G.barcode } }, r)
  assert.equal(r.code, 301); assert.equal(r.headers.location, G.path)
  r = fakeRes(); await productHandler({ query: { slug: G.path.slice(3) } }, r)
  assert.equal(r.code, 200); assert.deepEqual(asked, [G.barcode])
  assert.match(r.headers['content-type'], /text\/html/)
  assert.equal(ldOf(r.body)[0].offers.availability, 'https://schema.org/InStock')
  setProductDeps({ live: async () => null })
  r = fakeRes(); await productHandler({ query: { slug: G.path.slice(3) } }, r)
  assert.equal(r.code, 200); assert.equal(ldOf(r.body)[0].offers, undefined)
  setProductDeps({ live: liveStock })
})

test('liveStock: in-process call of the /api/stock handler with ?bc=; null when it throws', async () => {
  let q = null
  const body = await liveStock(['1268', '2025'], async (req, res) => { q = req.query; res.status(200).json({ ok: true, stock: {} }) })
  assert.deepEqual(q, { bc: '1268,2025' }); assert.deepEqual(body, { ok: true, stock: {} })
  assert.equal(await liveStock(['1'], async () => { throw new Error('x') }), null)
})

test('sitemap: static pages + every sold-online product URL; not-sold pieces left out; no live answer = all products', async () => {
  const sold = live({ stock: { [G.barcode]: 0 }, sellable: { [F.barcode]: 0 }, price_pence: { [F.barcode]: 800 }, online_group: { [F.barcode]: 'B' } })
  const x = sitemapXml(CAT, sold, '2026-12-01')
  assert.ok(x.includes('<loc>https://www.karmilaven.com/</loc>'))
  assert.ok(x.includes('<loc>https://www.karmilaven.com/shipping-returns.html</loc>'))
  assert.ok(x.includes(`<loc>https://www.karmilaven.com${G.path}</loc>`))   // sold out: still listed (page says OutOfStock)
  assert.ok(x.includes(`<loc>https://www.karmilaven.com${F.path}</loc>`))
  const other = CAT.find((c) => c.kind === 'family' && c !== F)
  assert.ok(!x.includes(other.path))   // no price in the live answer = not sold online
  const all = sitemapXml(CAT, null, '2026-12-01')
  for (const c of CAT) assert.ok(all.includes(`https://www.karmilaven.com${c.path}</loc>`), c.path)
  setSitemapDeps({ live: async () => null, today: () => '2026-12-01' })
  const r = fakeRes(); await sitemapHandler({ query: {} }, r)
  assert.equal(r.code, 200); assert.match(r.headers['content-type'], /application\/xml/)
  assert.equal((r.body.match(/<url>/g) || []).length, 5 + CAT.length)
  setSitemapDeps({ live: liveStock })
})

test('vercel.json: /p/:slug and /sitemap.xml rewrites; no static sitemap.xml left to shadow the rewrite', () => {
  const v = JSON.parse(read('vercel.json'))
  assert.ok(v.rewrites.some((r) => r.source === '/p/:slug' && r.destination === '/api/product?slug=:slug'))
  assert.ok(v.rewrites.some((r) => r.source === '/sitemap.xml' && r.destination === '/api/sitemap'))
  assert.throws(() => read('sitemap.xml'))
  assert.match(read('robots.txt'), /Sitemap: https:\/\/www\.karmilaven\.com\/sitemap\.xml/)
})

test('page names (O&W / K&D D1-D2, 1 Dec 2026): Sparkle Line says Bracelet, 6180 has no double "charm"; line key unchanged; old URL -> 301', () => {
  const by = Object.fromEntries(CAT.map((x) => [x.barcode, x]))
  const sparkle = CAT.filter((x) => x.line === 'Sparkle Line')
  assert.ok(sparkle.length >= 10)
  for (const x of sparkle) {
    assert.match(x.name, / Sparkle Line Bracelet$/, x.name)
    assert.equal(x.line, 'Sparkle Line')   // the home grouping key stays
  }
  assert.equal(by['81004'].name, 'Gold-tone Swan Sparkle Line Bracelet')
  assert.equal(by['81004'].path, '/p/gold-tone-swan-sparkle-line-bracelet-81004')
  assert.equal(by['6180'].name, 'Rose Starfish Charm Necklace')
  assert.equal(by['6180'].path, '/p/rose-starfish-charm-necklace-6180')
  assert.equal(by['6180'].line, 'Charm Necklace')
  // other cards keep "<name> <line>"
  const other = CARDS.find((c) => c.line === 'Bangle' && by[String(c.barcode)])
  assert.equal(familyPageName(other), `${other.name} Bangle`)
  // the old URLs still resolve to the item and redirect to the new canonical path
  for (const [old, bc] of [['gold-tone-swan-sparkle-line-81004', '81004'], ['rose-starfish-charm-charm-necklace-6180', '6180']]) {
    const r = resolveSlug(old, CAT)
    assert.equal(r.item.barcode, bc)
    assert.equal(r.canonical, false)
  }
})

// 23 Dec photo tap: behaviour, not text. A tiny fake DOM drives the real handlers in js/product-links.js.
function photoTapEnv() {
  const listeners = {}, nav = { href: null, opened: [] }
  const mk = (tag, attrs = {}, parent = null) => ({ tag, attrs, parent, scrollLeft: 0,
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null }, setAttribute(k, v) { this.attrs[k] = v },
    closest(sel) { const tags = sel.includes(',') ? sel.split(',').map(x => x.trim()) : null
      for (let n = this; n; n = n.parent) { if (tags ? tags.includes(n.tag) : (sel === '[data-kl-photolink]' && n.attrs['data-kl-photolink'])) return n } return null },
    querySelector(sel) { return sel === '.kl-track' ? (this.track || null) : null } })
  const doc = { readyState: 'complete', querySelectorAll: () => [], body: {},
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f) } }
  const win = { location: { set href(v) { nav.href = v } }, open: (...a) => nav.opened.push(a[0]) }
  vm.runInNewContext(read('js/product-links.js'), { window: win, document: doc, console })
  const fire = (t, e) => (listeners[t] || []).forEach(f => f(Object.assign({ defaultPrevented: false, button: 0 }, e)))
  const card = (kind) => { const w = mk('div', kind === 'gradient' ? { onclick: 'x' } : { 'data-kl-photolink': '/p/x-1' })
    const img = mk('img', {}, w)
    if (kind === 'car') { const tr = mk('div', {}, w); w.track = tr; const dot = mk('button', {}, w); return { w, img: mk('img', {}, tr), dot, tr } }
    return { w, img }
  }
  return { fire, nav, card, mk }
}
test('photo tap (behaviour): plain card tap opens the page; Gradient card, Add to bag and a button are left alone', () => {
  const { fire, nav, card, mk } = photoTapEnv(), c = card('plain')
  fire('pointerdown', { target: c.img, clientX: 50, clientY: 50 }); fire('click', { target: c.img, clientX: 50, clientY: 50 })
  assert.equal(nav.href, '/p/x-1')
  nav.href = null; const g = card('gradient')
  fire('pointerdown', { target: g.img, clientX: 5, clientY: 5 }); fire('click', { target: g.img, clientX: 5, clientY: 5 })
  assert.equal(nav.href, null, 'Gradient onclick card: the product view handles it, no navigation')
  const add = mk('button', {}); fire('click', { target: add, clientX: 5, clientY: 5 })
  assert.equal(nav.href, null, 'Add to bag')
})
test('photo tap (behaviour): carousel tap opens the page; swipe, strip scroll, dots and other buttons never do', () => {
  const { fire, nav, card } = photoTapEnv(), c = card('car')
  fire('pointerdown', { target: c.img, clientX: 100, clientY: 100 }); fire('click', { target: c.img, clientX: 103, clientY: 98 })
  assert.equal(nav.href, '/p/x-1', 'tap (3 px) on a carousel photo')
  nav.href = null
  fire('pointerdown', { target: c.img, clientX: 300, clientY: 100 }); c.tr.scrollLeft = 360; fire('click', { target: c.img, clientX: 60, clientY: 102 })
  assert.equal(nav.href, null, 'swipe (moved 240 px, strip scrolled)')
  c.tr.scrollLeft = 0
  fire('pointerdown', { target: c.img, clientX: 100, clientY: 100 }); c.tr.scrollLeft = 40; fire('click', { target: c.img, clientX: 101, clientY: 100 })
  assert.equal(nav.href, null, 'strip scrolled with no pointer travel (trackpad / snap)')
  fire('pointerdown', { target: c.img, clientX: 100, clientY: 100 }); fire('click', { target: c.img, clientX: 125, clientY: 100 })
  assert.equal(nav.href, null, 'desktop drag > 10 px')
  fire('pointerdown', { target: c.dot, clientX: 10, clientY: 10 }); fire('click', { target: c.dot, clientX: 10, clientY: 10 })
  assert.equal(nav.href, null, 'dot button')
})
test('photo tap (behaviour): Ctrl / Cmd / Shift click opens a new tab (like the name link); middle / right button do nothing', () => {
  const { fire, nav, card } = photoTapEnv(), c = card('plain')
  for (const k of ['ctrlKey', 'metaKey', 'shiftKey']) { fire('pointerdown', { target: c.img, clientX: 1, clientY: 1 }); fire('click', { target: c.img, clientX: 1, clientY: 1, [k]: true }) }
  assert.deepEqual(nav.opened, ['/p/x-1', '/p/x-1', '/p/x-1']); assert.equal(nav.href, null)
  fire('click', { target: c.img, clientX: 1, clientY: 1, button: 1 }); fire('click', { target: c.img, clientX: 1, clientY: 1, button: 2 })
  assert.equal(nav.href, null)
})
test('photo tap: the carousel is no longer excluded in linkify; only onclick (Gradient) cards are', () => {
  const js = read('js/product-links.js')
  assert.match(js, /if \(w && !w\.getAttribute\('onclick'\)\) \{ w\.setAttribute\('data-kl-photolink'/)
  assert.doesNotMatch(js, /kl-car\\b\/\.test\(w\.className\)/)
})
