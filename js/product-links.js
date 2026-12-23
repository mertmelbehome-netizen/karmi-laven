/* Product page links on the home grid (1 Dec 2026). Every card whose product has a page (/p/<slug>-<barcode>, api/_catalog.js)
 * gets its name turned into a link to that page. The card itself (Gradient photo -> product view, Add to bag) is unchanged; from 23 Dec the photo of the other cards opens the page too.
 * Catalogue = index.html DATA (window.DATA) + /data/cards.json with the same rules as api/_catalog.js buildCatalog
 * (tests/product-pages.test.mjs runs this file and compares every path with the server's). Plain ES5 (old-Safari guard). */
(function () {
  var EXCLUDED = { hair: 1, rings: 1 };
  // same as api/_catalog.js LINE_PAGE_NAME / NAME_FIX / GRADIENT_PAGE_TYPE (page names, 1 + 2 Dec 2026)
  var LINE_PAGE_NAME = { 'Sparkle Line': 'Sparkle Line Bracelet', 'Bead Necklace': 'Glass Crystal Bead Necklace', 'Crystal Necklace': 'Glass Crystal Necklace' };
  var NAME_FIX = { '6180': 'Rose Starfish Charm Necklace', '1402': 'Mist Starfish Bead Necklace', '1328': 'Seafoam Starfish Bead Necklace' };
  // same as api/_catalog.js GRADIENT_NAME (9 Dec 2026): charm in the name where colour + type would repeat
  var GRADIENT_NAME = { '1074': 'Champagne Glass Crystal Starfish Bracelet', '1049': 'Champagne Glass Crystal Heart Bracelet', '1082': 'Baby Green Glass Crystal Large Starfish Bracelet', '1304': 'Baby Green Glass Crystal Petite Starfish Bracelet', '1077': 'Dusty Rose Glass Crystal Starfish Bracelet', '1068': 'Dusty Rose Glass Crystal Daisy Bracelet', '1062': 'Baby Pink Glass Crystal Daisy Bracelet', '1059': 'Baby Pink Glass Crystal Heart Bracelet', '1045': 'Clear Glass Crystal Heart Bracelet', '1070': 'Clear Glass Crystal Daisy Bracelet', '1307': 'Clear Glass Crystal Starfish Bracelet', '1112': 'Lotus Pink Glass Crystal Heart Cobra Bracelet', '1103': 'Lotus Pink Glass Crystal Star Cobra Bracelet', '1110': 'Teal Glass Crystal Heart Cobra Bracelet', '1104': 'Teal Glass Crystal Star Cobra Bracelet' };
  var GRADIENT_PAGE_TYPE = { 'Lux Bracelet': 'Glass Crystal Bracelet', 'Lux Cobra Bracelet': 'Glass Crystal Cobra Bracelet' };
  function klPageName(c) { return NAME_FIX[String(c.barcode)] || (c.name + ' ' + (LINE_PAGE_NAME[c.line] || c.line)); }
  function klGradName(d) { return GRADIENT_NAME[String(d.barcode)] || d.color_en + ' ' + (d.barcode === '1251' || d.barcode === '1796' ? 'Cobra Bracelet' : GRADIENT_PAGE_TYPE[d.type] || String(d.type || '').replace(/\blux\s+/gi, '')); }
  function klSlug(s) {
    s = String(s == null ? '' : s);
    if (s.normalize) s = s.normalize('NFKD');
    return s.replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function klPath(name, bc) { var s = klSlug(name), b = klSlug(bc); return '/p/' + (s ? s + '-' : '') + b; }
  /** barcode -> path, same membership as the server catalogue. */
  function klPaths(data, cards) {
    var out = {};
    (data || []).forEach(function (d) { if (d && d.barcode && !out[d.barcode]) out[String(d.barcode)] = klPath(klGradName(d), d.barcode); });
    (cards || []).forEach(function (c) {
      if (!c || !c.barcode || out[c.barcode] || EXCLUDED[c.tab]) return;
      if (!c.photo && !c.tile_sellable) return;
      out[String(c.barcode)] = klPath(klPageName(c), c.barcode);
    });
    return out;
  }
  var root = typeof window !== 'undefined' ? window : this;
  root.klProductPaths = klPaths; root.klProductSlug = klSlug;
  if (typeof document === 'undefined' || !document.querySelectorAll) return;

  var PATHS = null;
  function linkify() {
    if (!PATHS) return;
    var cards = document.querySelectorAll('[data-kl-card][data-bc]');
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i], nm = c.querySelector('.nm'), p = PATHS[c.getAttribute('data-bc')];
      if (!nm || !p || nm.querySelector('a')) continue;
      var a = document.createElement('a');
      a.href = p; a.className = 'kl-plink'; a.textContent = nm.textContent;
      nm.textContent = ''; nm.appendChild(a);
      // the photo opens the same page (one tap, like the name). Not for Gradient cards (onclick -> product view).
      // Carousels (.kl-car) too: a tap opens the page, a swipe / dot never does (see the click handler). The name stays
      // the keyboard / screen-reader link.
      var w = c.querySelector('.imgwrap');
      if (w && !w.getAttribute('onclick')) { w.setAttribute('data-kl-photolink', p); w.style.cursor = 'pointer'; }
    }
  }
  var down = null;   // pointer start: where, and how far the carousel strip had scrolled
  function stripOf(w) { return w && w.querySelector ? w.querySelector('.kl-track') : null; }
  document.addEventListener('pointerdown', function (e) {
    var w = e.target && e.target.closest ? e.target.closest('[data-kl-photolink]') : null;
    var tr = stripOf(w);
    down = w ? { x: e.clientX, y: e.clientY, sl: tr ? tr.scrollLeft : 0, w: w } : null;
  }, true);
  document.addEventListener('click', function (e) {
    var t = e.target, w = t && t.closest ? t.closest('[data-kl-photolink]') : null;
    if (!w || (t.closest('a, button, input, select, textarea, label'))) return;
    if (e.defaultPrevented || e.button > 0) return;
    var d = down; down = null;
    if (d && d.w === w) {   // a drag / swipe / scroll of the strip is not a tap (> 10 px, or the strip moved)
      var tr = stripOf(w);
      if (Math.abs(e.clientX - d.x) > 10 || Math.abs(e.clientY - d.y) > 10 || (tr && Math.abs(tr.scrollLeft - d.sl) > 2)) return;
    }
    var href = w.getAttribute('data-kl-photolink');
    if (e.metaKey || e.ctrlKey || e.shiftKey) { window.open(href, '_blank', 'noopener'); return; }   // like the name link: new tab
    window.location.href = href;
  });
  function start(cards) {
    PATHS = klPaths(root.DATA, cards);
    linkify();
    if (typeof MutationObserver === 'function') {
      var t = null;
      new MutationObserver(function () { if (t) return; t = setTimeout(function () { t = null; linkify(); }, 50); })
        .observe(document.body, { childList: true, subtree: true });
    }
  }
  function load() {
    fetch('/data/cards.json').then(function (r) { return r.ok ? r.json() : { cards: [] }; })
      .then(function (j) { start((j && j.cards) || []); }, function () { start([]); });
  }
  if (typeof fetch !== 'function') return;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
