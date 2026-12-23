// api/_product-page.js — pure parts of the product pages and the sitemap (1 Dec 2026): offer from the /api/stock answer,
// page HTML, Product JSON-LD, sitemap XML. No I/O here (tests call these with fixtures). No import.meta (Vercel = CommonJS).
//
// Price + availability come ONLY from the /api/stock body (same handler, same ladders.json table checkout charges from):
//   Gradient Edit:  price = ladders.groups[ladders.gradient_group].single; in stock = stock[bc] > 0 and shown[bc] !== false
//   other pieces:   price = price_pence[bc] (served only for a sold-online group); in stock = sellable[bc] > 0
// Nothing is priced from this file. No answer (ok:false) = no price on the page, no Offer in the JSON-LD.
import { SITE } from './_catalog.js';
import { xdActive, XD_SHORT } from './_xmas-dispatch.js';

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const gbp = (p) => '£' + (p / 100).toFixed(2);
const gbpShort = (p) => (p % 100 === 0 ? '£' + p / 100 : gbp(p));   // same as the home page gbpShort ('£8', '£2.40')

// Copied from the home page JSON-LD (index.html Organization / AggregateOffer), unchanged.
export const RETURN_POLICY = Object.freeze({
  '@type': 'MerchantReturnPolicy', applicableCountry: 'GB',
  returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 14,
  returnMethod: 'https://schema.org/ReturnByMail', returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
  merchantReturnLink: SITE + '/shipping-returns.html#returns',
});
const DELIVERY_TIME = Object.freeze({
  '@type': 'ShippingDeliveryTime',
  businessDays: { '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((d) => 'https://schema.org/' + d) },
  handlingTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 2, unitCode: 'DAY' },
  transitTime: { '@type': 'QuantitativeValue', minValue: 2, maxValue: 5, unitCode: 'DAY' },
});

/** Delivery sentence from the served table (home page shipSentence form). null when the table has no shipping. */
export function shipSentence(ladders) {
  const s = ladders && ladders.shipping;
  if (!s || !Number.isInteger(s.below_threshold_fee_pence)) return null;
  if (s.below_threshold_fee_pence === 0) return 'Free UK delivery';
  const fee = gbp(s.below_threshold_fee_pence);
  return Number.isInteger(s.free_threshold_pence) ? `${fee} UK delivery, free on orders of ${gbpShort(s.free_threshold_pence)} or more` : `${fee} UK delivery`;
}

/** % off for the 10+ price: only when it is a whole number AND equals ladders.ui.percent_claim (home page m1Pct). */
function pct(gr, ladders) {
  const c = ladders && ladders.ui ? ladders.ui.percent_claim : null;
  if (!gr || !Number.isInteger(c)) return null;
  const num = (gr.single - gr.tier_each) * 100;
  if (num % gr.single !== 0) return null;
  return num / gr.single === c ? c : null;
}

/**
 * The offer for one catalogue item from one /api/stock body.
 * { known:false } = no live answer; { known:true, pricePence:null } = not sold online; else price + inStock + deal.
 */
export function offerFor(item, live) {
  if (!live || live.ok !== true) return { known: false };
  const L = live.ladders || null, bc = item.barcode;
  const groups = L && L.groups ? L.groups : {};
  let g = null, pricePence = null, inStock = false;
  if (item.kind === 'gradient') {
    g = L ? L.gradient_group : null;
    pricePence = g && groups[g] && Number.isInteger(groups[g].single) ? groups[g].single : null;
    const q = Number(live.stock && live.stock[bc]);
    inStock = q > 0 && !(live.shown && live.shown[bc] === false);
  } else {
    g = live.online_group ? live.online_group[bc] || null : null;
    const p = live.price_pence ? live.price_pence[bc] : null;
    pricePence = Number.isInteger(p) && p > 0 ? p : null;
    inStock = Number(live.sellable && live.sellable[bc]) > 0;
  }
  if (!pricePence) return { known: true, pricePence: null, inStock: false };
  const gr = g ? groups[g] : null;
  const from = L && L.cart_qty_tier ? L.cart_qty_tier.from : null;
  const deal = gr && Number.isInteger(gr.tier_each) && gr.single === pricePence && Number.isInteger(from)
    ? { each: gr.tier_each, from, pct: pct(gr, L) } : null;
  return { known: true, pricePence, inStock, deal, ship: shipSentence(L), shipFeeP: L && L.shipping ? L.shipping.below_threshold_fee_pence : null };
}

/** 50+ word description. Material words only where the site already states them (Gradient Edit: index.html mdesc). */
export function describe(item, now) {
  const ship = xdActive(now) ? XD_SHORT + '; delivery usually 2–5 business days after dispatch. 14-day returns.' : 'Ships within 1–2 business days; delivery usually 2–5 business days after dispatch. 14-day returns.';
  if (item.kind === 'gradient') {
    const body = item.mdesc ? `${item.name}: ${item.mdesc} ` : `${item.name} is a single thread of 4mm faceted beads on a gold-tone chain with a delicate charm. `
    return body
      + `Wear it alone, or stack a few shades. Mix it with any other pieces from the shop: the 10+ price applies to every item once your bag holds 10 or more. ${ship}`;
  }
  // hair claws are named by their shape (Blue Fish, Hummingbird), not a colour: no "in <name>" (K&D N3, Komuta 23 Dec 2026)
  const inColour = item.line === 'Hair Claw' ? '' : `, in ${item.colour}`
  return `${item.name} from Karmi Laven${inColour}. ${item.mdesc ? item.mdesc + ' ' : ''}Wear it on its own or mix it with other colours and pieces from the shop; `
    + `the 10+ price applies to every item once your bag holds 10 or more, any mix. Colours on screen are a guide. ${ship}`;
}

/** Product JSON-LD (one Offer, only when the price is known). */
export function productJsonLd(item, offer) {
  const url = SITE + item.path;
  const ld = {
    '@context': 'https://schema.org/', '@type': 'Product', '@id': url + '#product',
    name: item.name, description: describe(item), sku: item.barcode, mpn: item.barcode,
    brand: { '@type': 'Brand', name: 'Karmi Laven' }, url,
  };
  if (item.colour && item.line !== 'Hair Claw') ld.color = item.colour;
  // no JSON-LD material (Komuta 23 Dec 2026): the page's material line says "Faceted beads" only; no glass / plastic / acrylic claim until the owner answers (K-279)
  if (item.image) ld.image = [SITE + item.image];
  if (offer && offer.known && offer.pricePence) {
    const o = {
      '@type': 'Offer', url, priceCurrency: 'GBP', price: (offer.pricePence / 100).toFixed(2),
      availability: offer.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: 'Karmi Laven', url: SITE + '/' },
      hasMerchantReturnPolicy: RETURN_POLICY,
    };
    if (offer.ship && Number.isInteger(offer.shipFeeP)) {
      o.shippingDetails = {
        '@type': 'OfferShippingDetails',
        shippingRate: { '@type': 'MonetaryAmount', value: (offer.shipFeeP / 100).toFixed(2), currency: 'GBP' },
        shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'GB' },
        description: offer.ship, deliveryTime: xdActive() ? { ...DELIVERY_TIME, handlingTime: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 5, unitCode: 'DAY' } } : DELIVERY_TIME,
      };
    }
    ld.offers = o;
  }
  return ld;
}

const CSS = `*{margin:0;box-sizing:border-box}
body{background:#faf7f1;color:#34302a;font-family:'Jost',sans-serif;font-weight:400;line-height:1.6}
.wrap{max-width:1040px;margin:0 auto;padding:0 16px}
header{padding:22px 0;text-align:center}
header a{font-family:'Herr Von Muellerhoff',cursive;font-size:48px;color:#34302a;text-decoration:none;line-height:.9}
nav.crumbs{font-size:12px;letter-spacing:.08em;color:#766d5e;margin:6px 0 18px}
nav.crumbs a{color:#85672f;text-decoration:none}
nav.more{font-size:13px;line-height:1.9;color:#766d5e;padding-bottom:30px}nav.more h2{font-size:15px;margin:0 0 6px}nav.more a{color:#85672f;text-decoration:none}
.pdp{display:grid;grid-template-columns:1fr;gap:24px;padding-bottom:40px}
@media(min-width:760px){.pdp{grid-template-columns:1fr 1fr;gap:40px}}
.pimg img,.pimg .tile{width:100%;height:auto;aspect-ratio:4/5;object-fit:cover;border-radius:6px;display:block;background:#fffefb}
.pimg .e-ph{position:relative;overflow:hidden;border-radius:6px;background:#fffefb}
.pimg .e-ph>.e-f{transform-origin:var(--ox,50%) var(--oy,50%);will-change:transform}
.pimg .e-ph>.e-c{position:absolute;inset:0;height:100%;opacity:0;pointer-events:none;border-radius:0}
.pimg .e-ph .e-pill{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);min-height:44px;min-width:44px;padding:0 18px;border:1px solid rgba(0,0,0,.18);border-radius:22px;background:rgba(255,254,251,.92);color:#34302a;font:inherit;font-size:14px;letter-spacing:.02em;cursor:pointer;touch-action:manipulation;transition:transform .1s}
.pimg .e-ph .e-pill:active{transform:translateX(-50%) scale(.97)}
.pimg .e-ph .e-pill:focus-visible{outline:2px solid #34302a;outline-offset:2px}
.pimg .tile{display:flex;align-items:flex-end;padding:14px;font-size:13px;color:#34302a}
h1{font-family:'Cormorant Garamond',serif;font-weight:400;font-size:clamp(28px,5vw,40px);line-height:1.15;margin-bottom:10px}
.line{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#766d5e;margin-bottom:16px}
.mat{font-size:14px;color:#4a453d;margin:-8px 0 14px}
.price{font-size:22px;margin-bottom:4px}.price b{font-weight:500}
.deal,.ship,.avail{font-size:14px;color:#4a453d;margin-bottom:6px}
.avail.out{color:#9a3b2f}
.desc{font-size:15px;color:#4a453d;margin:18px 0 22px}
.cta{display:inline-block;background:#34302a;color:#fffefb;text-decoration:none;padding:13px 26px;border-radius:999px;font-size:14px;letter-spacing:.06em}
footer{border-top:1px solid rgba(52,48,42,.13);text-align:center;padding:30px 0 46px;font-size:12px;color:#766d5e}
footer .flinks a{color:#85672f;text-decoration:none;margin:0 8px;display:inline-block;padding:4px 0}
footer p{margin-top:12px}`;

/** Shared footer (home page links incl. Cookie settings, which opens the banner on the home page). */
export function footerHtml(ship) {
  return `<footer class="wrap"><div class="flinks"><a href="/">Shop</a><a href="/shipping-returns.html">Shipping &amp; returns</a>`
    + `<a href="/privacy.html">Privacy &amp; Cookies</a><a href="/#cookie-settings">Cookie settings</a><a href="/contact.html">Contact</a>`
    + `<a href="/terms.html">Terms</a></div>`
    + `<p>Some images on this site are created or styled with AI technology.</p>`
    + `<p>Karmi Laven is operated by Melbe Home UK Ltd, registered in England and Wales, company number 15549022. Registered office: 8 Turner Court, High Street, Berkhamsted, HP4 3ZE.</p>`
    + `<p>© 2026 Karmi Laven${ship ? ' · ' + esc(ship) : ''}</p></footer>`;
}

function head({ title, desc, canonical, image, noindex, ld }) {
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ''}${canonical ? `<link rel="canonical" href="${esc(canonical)}">\n` : ''}<meta property="og:type" content="product">
<meta property="og:site_name" content="Karmi Laven">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${canonical ? `<meta property="og:url" content="${esc(canonical)}">\n` : ''}<meta property="og:image" content="${esc(image || SITE + '/og-image.jpg')}">
<meta name="twitter:card" content="summary_large_image">
<link href="/fonts/fonts.css" rel="stylesheet">
<style>${CSS}</style>
${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n` : ''}</head>`;
}

/** The product page. */
/** Animation E (look closer): the worn main photo with its close-up stacked on top; js/closer.js drives it. Only for items with a close pair (data/photo-close.json).
 *  Without JS nothing changes: the close-up stays at opacity 0, the button stays hidden, the frame is the same 4:5 box. */
function closeWrap(item, imgHtml) {
  const c = item.close;
  if (!c) return imgHtml;
  const main = imgHtml.replace('<img ', '<img class="e-f" ');
  const set = c.src2x ? ` srcset="${esc(c.src)} ${c.w1}w, ${esc(c.src2x)} ${c.w2x}w" sizes="(min-width:760px) 45vw, 100vw"` : '';
  return `<div class="e-ph" data-close style="--ox:${Number(c.x)}%;--oy:${Number(c.y)}%">${main}<img class="e-c" src="${esc(c.src)}"${set} width="800" height="1000" alt="${esc(item.name)}, close-up detail" loading="lazy" decoding="async"><button class="e-pill" type="button" aria-pressed="false" hidden>Look closer</button></div>
<script src="/js/closer.js?v=1" defer></script>`;
}

/** Up to n other pages of the same product type (plain links; the page graph for crawlers). Identity only: no price, no stock. */
export function relatedItems(item, list, n = 8) {
  const same = (list || []).filter((x) => x.barcode !== item.barcode && x.tab === item.tab && (x.type || x.line) === (item.type || item.line));
  const at = same.findIndex((x) => x.barcode > item.barcode);
  const rot = at < 0 ? same : same.slice(at).concat(same.slice(0, at));   // start after this item: every page gets a different set
  return rot.slice(0, n);
}

export function renderProductPage(item, offer, related = []) {
  const canonical = SITE + item.path;
  const sold = offer.known && offer.pricePence;
  const noindex = offer.known && !offer.pricePence;   // not sold online: page answers, but stays out of the index
  let priceHtml = '';
  if (sold) {
    priceHtml = `<p class="price"><b>${gbp(offer.pricePence)}</b> each</p>`;
    if (offer.deal) priceHtml += `<p class="deal">${offer.deal.pct ? offer.deal.pct + '% off when you buy ' + offer.deal.from + '+ items, ' : 'When you buy any ' + offer.deal.from + '+ items: '}${gbp(offer.deal.each)} each (any mix)</p>`;
    if (offer.ship) priceHtml += `<p class="ship">${esc(offer.ship)}</p>`;
    priceHtml += offer.inStock ? '<p class="avail">In stock · ' + (xdActive() ? XD_SHORT.charAt(0).toLowerCase() + XD_SHORT.slice(1) : 'ships within 1–2 business days') + '</p>' : '<p class="avail out">Sold out online</p>';
  } else if (offer.known) {
    priceHtml = '<p class="avail out">Not available online right now</p>';
  } else {
    priceHtml = '<p class="avail">Price and stock are shown in the shop.</p>';
  }
  const desc = (sold ? `${item.name}, ${gbp(offer.pricePence)}` + (offer.deal && offer.deal.pct ? `, or ${gbp(offer.deal.each)} each when you buy ${offer.deal.from}+ items (${offer.deal.pct}% off)` : '') + '. ' : item.name + '. ')
    + (offer.ship ? offer.ship + '.' : 'Karmi Laven, UK.');
  const img = item.image
    ? closeWrap(item, `<img src="${esc(item.image)}"${item.image2x ? ` srcset="${esc(item.image)} ${item.image1w || 800}w, ${esc(item.image2x)} ${item.image2xw || 1600}w" sizes="(min-width:760px) 45vw, 100vw"` : ''} width="800" height="1000" alt="${esc(item.image_alt || item.name)}" fetchpriority="high">`)   // no per-image AI label (owner 27 Nov): the footer carries the note
    : `<div class="tile" style="background-color:${esc(item.swatch || '#eee')}" role="img" aria-label="${esc(item.colour)} colour tile, not a photo">Photo coming · colour tile is a guide only</div>`;
  return head({ title: `${item.name} | Karmi Laven`, desc, canonical, image: item.image ? SITE + item.image : null, noindex, ld: productJsonLd(item, offer) })
    + `
<body>
<header class="wrap"><a href="/">Karmi Laven</a></header>
<main class="wrap">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Shop</a> · ${esc(item.type || item.line)}</nav>
<article class="pdp">
<div class="pimg">${img}</div>
<div class="pinfo">
<h1>${esc(item.name)}</h1>
<p class="line">${esc(item.type || item.line)}</p>
${item.material ? `<p class="mat">${esc(item.material)}</p>\n` : ''}${priceHtml}
<p class="desc">${esc(describe(item))}</p>
${!offer.known || (sold && offer.inStock) ? `<a class="cta" href="/#piece-${esc(item.barcode)}">Shop this piece</a>` : '<a class="cta" href="/">See what is in stock</a>'}
</div>
</article>
${related.length ? `<nav class="more" aria-label="More ${esc(item.type || item.line)}s"><h2>More ${esc(item.type || item.line)}s</h2><p>${related.map((x) => `<a href="${esc(x.path)}">${esc(x.name)}</a>`).join(' · ')}</p></nav>
` : ''}</main>
${footerHtml(sold ? offer.ship : null)}
</body>
</html>
`;
}

/** 404 page (unknown product). */
export function renderNotFound() {
  return head({ title: 'Page not found | Karmi Laven', desc: 'This product page does not exist. Browse the Karmi Laven shop.', canonical: null, noindex: true, ld: null })
    + `
<body>
<header class="wrap"><a href="/">Karmi Laven</a></header>
<main class="wrap" style="padding:40px 16px 60px;text-align:center">
<h1>Page not found</h1>
<p class="desc">We could not find that piece. It may have a new link.</p>
<a class="cta" href="/">Go to the shop</a>
</main>
${footerHtml(null)}
</body>
</html>
`;
}

// Static pages of the site (were the whole static sitemap.xml until 1 Dec 2026; lastmod = real change date, #151).
export const STATIC_URLS = Object.freeze([
  { loc: SITE + '/', lastmod: '2026-11-30' },
  { loc: SITE + '/shipping-returns.html', lastmod: '2026-12-01' },
  { loc: SITE + '/privacy.html', lastmod: '2026-12-01' },
  { loc: SITE + '/terms.html', lastmod: '2026-12-01' },
  { loc: SITE + '/contact.html', lastmod: '2026-12-01' },
]);

/**
 * sitemap.xml: the static pages + every catalogue product that is sold online (has a price in the live answer; sold-out
 * pieces stay listed, their pages say OutOfStock). No live answer = every catalogue product (fail open).
 */
export function sitemapXml(list, live, lastmod) {
  const urls = STATIC_URLS.slice();
  for (const it of list) {
    const o = offerFor(it, live);
    if (o.known && !o.pricePence) continue;   // not sold online: noindex page, not in the sitemap
    urls.push({ loc: SITE + it.path, lastmod });
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.map((u) => `  <url>\n    <loc>${esc(u.loc)}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n  </url>\n`).join('')
    + '</urlset>\n';
}
