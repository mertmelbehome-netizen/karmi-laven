/* Karmi Laven: Christmas last-order notice (23 Nov 2026; command centre approved, CMA: the condition is visible and
 * there is no delivery promise). UI text English.
 *
 * The date comes ONLY from /api/stock `christmas.last_order_date` (karmi_online_window, api/_christmas.js); nothing here
 * hard-codes a date. No field (DB unreadable, no window, window closed) or the date has passed (London) = no notice and
 * no DOM change at all: the page is exactly as before.
 *
 * index.html: the live-stock loader calls window.klXmasApply(data.christmas) once /api/stock answers.
 * shipping-returns.html: <script src="/js/christmas.js" data-kl-xmas-fetch> fetches /api/stock itself.
 * tests/christmas.test.mjs evaluates the KL-XMAS-CORE block as-is. */
(function (W) {
  /*KL-XMAS-CORE-START*/
  var XM_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var XM_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function xmLondonToday(now) {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now); }
    catch (e) { return now.toISOString().slice(0, 10); }
  }
  // The last order day as {w, d, m} (weekday index, day, month index), or null = show nothing.
  function xmDay(c, now) {
    if (!c || typeof c !== 'object') return null;
    var iso = String(c.last_order_date || ''), m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return null;
    now = now || new Date();
    var closes = Date.parse(c.closes_at);
    if (isFinite(closes) && now.getTime() >= closes) return null;          // closed: the existing closed message handles it
    if (xmLondonToday(now) > iso) return null;                              // the date has passed
    var dt = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (dt.getUTCMonth() !== +m[2] - 1 || dt.getUTCDate() !== +m[3]) return null;
    return { w: dt.getUTCDay(), d: +m[3], m: +m[2] - 1 };
  }
  // long date, e.g. "Monday 1 March"
  function xmLongDate(c, now) { var x = xmDay(c, now); return x ? XM_DAYS[x.w] + ' ' + x.d + ' ' + XM_MONTHS[x.m] : ''; }
  // short date, e.g. "Mon 1 Mar"
  function xmShortDate(c, now) { var x = xmDay(c, now); return x ? XM_DAYS[x.w].slice(0, 3) + ' ' + x.d + ' ' + XM_MONTHS[x.m].slice(0, 3) : ''; }
  // FAQ / Shipping & Returns answer (approved sentence, verbatim apart from the date)
  function xmLongText(c, now) {
    var d = xmLongDate(c, now);
    return d ? 'Last online order date for Christmas: ' + d + ' (or earlier if our Christmas order limit is reached). '
      + "We dispatch within 1–2 business days; Royal Mail usually takes 2–5 business days, so we can't guarantee delivery before Christmas for late orders." : '';
  }
  // next to the delivery line and under the bag totals
  function xmShortText(c, now) {
    var d = xmShortDate(c, now);
    return d ? 'Christmas: last online order ' + d + ' (or earlier if our limit is reached) · delivery not guaranteed before Christmas for late orders' : '';
  }
  var XM_FAQ_Q = 'Last order date for Christmas?';
  /*KL-XMAS-CORE-END*/

  /*KL-XMAS-DISPATCH-START*/
  // Christmas dispatch line (22 Dec 2026, Mert: the shop stays open all through Christmas). 25 and 28 Dec are bank
  // holidays, so "ships within 1-2 business days" is not true for orders placed in these days. They ship from
  // Tuesday 29 December. Pure date rule on the London calendar day: it starts and ends by itself, nothing in the DB.
  var XD_FROM = '2026-12-24', XD_TO = '2026-12-28';
  var XD_SHORT = 'Orders placed over Christmas ship from Tuesday 29 December';
  var XD_LONG = 'Orders placed from Thursday 24 to Monday 28 December ship from Tuesday 29 December (25 and 28 December are bank holidays); delivery usually takes 2\u20135 business days after dispatch.';
  function xdActive(now) { var d = xmLondonToday(now || new Date()); return d >= XD_FROM && d <= XD_TO; }
  /*KL-XMAS-DISPATCH-END*/

  if (!W || !W.document) return;
  var doc = W.document;
  var CSS = '.kl-xmas{font-size:13px;line-height:1.55;color:#5c554a;font-weight:400;letter-spacing:.01em}'
    + '.hero .kl-xmas-hero,#klInfo .kl-xmas-hero{margin-top:6px;max-width:440px}'
    + '.kl-xmas-bag{margin:-6px 0 14px}'
    + '.kl-xmas-faq .faq-a{color:#5c554a}';

  function style() {
    if (doc.getElementById('klXmasCss')) return;
    var s = doc.createElement('style'); s.id = 'klXmasCss'; s.textContent = CSS; doc.head.appendChild(s);
  }
  function after(anchor, el) { if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(el, anchor.nextSibling); }
  function drop(id) { var e = doc.getElementById(id); if (e && e.parentNode) e.parentNode.removeChild(e); }
  function line(id, cls, tag, text, anchor) {
    drop(id);
    if (!text || !anchor) return;
    var e = doc.createElement(tag); e.id = id; e.className = cls; e.textContent = text; after(anchor, e);
  }

  function apply(c) {
    var long = xmLongText(c), short = xmShortText(c);
    if (!long) { ['klXmasHero', 'klXmasBag', 'klXmasFaq', 'klXmasShip'].forEach(drop); return; }
    style();
    // (b) next to the delivery line (hero "+ £x UK delivery …")
    // (families view: storefront.js sfLayout moves that delivery line into #klInfo under the product grids; the notice follows it)
    line('klXmasHero', 'kl-xmas kl-xmas-hero', 'div', short, doc.querySelector('.hero .launchfee') || doc.querySelector('#klInfo .launchfee'));
    // (c) under the bag totals
    line('klXmasBag', 'kl-xmas kl-xmas-bag', 'div', short, doc.getElementById('cartPre'));
    // (a) index.html "Good to know" FAQ: right after "When will my order arrive?"
    drop('klXmasFaq');
    var grid = doc.querySelector('.gtknow-grid');
    if (grid) {
      var f = doc.createElement('div'); f.id = 'klXmasFaq'; f.className = 'faq kl-xmas-faq';
      var q = doc.createElement('p'); q.className = 'faq-q'; q.textContent = XM_FAQ_Q;
      var a = doc.createElement('p'); a.className = 'faq-a'; a.textContent = long;
      f.appendChild(q); f.appendChild(a);
      var qs = grid.querySelectorAll('.faq-q'), at = null;
      for (var i = 0; i < qs.length; i++) if (/^When will my order arrive/.test(qs[i].textContent)) at = qs[i].parentNode;
      if (at) after(at, f); else grid.appendChild(f);
    }
    // shipping-returns.html: under the delivery list
    line('klXmasShip', 'kl-xmas-ship', 'p', long, doc.querySelector('[data-kl-xmas-anchor]'));
  }
  W.klXmasApply = function (c) { try { apply(c); } catch (e) { /* no notice */ } };

  // Dispatch line: announce bar, delivery line, bag, FAQ, Shipping & Returns. Active only on the London days XD_FROM..XD_TO;
  // outside them it restores the normal wording, so it needs no clean-up.
  var XD_NORMAL = 'Ships within 1\u20132 business days \u00b7 ';
  function dispatchApply(now) {
    try {
      var on = xdActive(now), an = doc.querySelector('.announce .an-ship');
      if (an) an.textContent = on ? XD_SHORT + ' \u00b7 ' : XD_NORMAL;
      ['klXdHero', 'klXdBag', 'klXdFaq', 'klXdShip'].forEach(drop);
      if (!on) return;
      style();
      line('klXdHero', 'kl-xmas kl-xmas-hero', 'div', XD_SHORT, doc.querySelector('.hero .launchfee') || doc.querySelector('#klInfo .launchfee'));
      line('klXdBag', 'kl-xmas kl-xmas-bag', 'div', XD_SHORT, doc.getElementById('cartPre'));
      line('klXdShip', 'kl-xmas-ship', 'p', XD_LONG, doc.querySelector('[data-kl-xmas-anchor]'));
      var grid = doc.querySelector('.gtknow-grid');
      if (grid) {
        var f = doc.createElement('div'); f.id = 'klXdFaq'; f.className = 'faq kl-xmas-faq';
        var q = doc.createElement('p'); q.className = 'faq-q'; q.textContent = 'When will my Christmas order ship?';
        var a = doc.createElement('p'); a.className = 'faq-a'; a.textContent = XD_LONG;
        f.appendChild(q); f.appendChild(a);
        var qs = grid.querySelectorAll('.faq-q'), at = null;
        for (var i = 0; i < qs.length; i++) if (/^When will my order arrive/.test(qs[i].textContent)) at = qs[i].parentNode;
        if (at) after(at, f); else grid.appendChild(f);
      }
    } catch (e) { /* no change */ }
  }
  // The page's other "ships within 1-2 business days" sentences (bag line, product card, FAQ, delivery list) would
  // contradict the line above while it is active: rewrite them in place (and again when the page re-renders them).
  var XD_RE = /(ships?|ship from our Watford shop|dispatch)( within| in) 1[\u2013-]2 business days/i, XD_SEL = '.announce .an-ship,#cartPre,.cart-pre,.ship24,#mStock,.faq-a,.gtknow-grid p,li', xdBusy = false, xdObs = null;
  function xdRewrite() {
    if (xdBusy || !xdActive()) return;
    xdBusy = true;
    try {
      var els = doc.querySelectorAll(XD_SEL);
      for (var i = 0; i < els.length; i++) {
        var e = els[i];
        if (e.id === 'klXdFaq' || e.closest && e.closest('#klXdFaq, #klXdShip')) continue;
        for (var n = e.firstChild; n; n = n.nextSibling) {
          if (n.nodeType === 3 && XD_RE.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(XD_RE, function (m, v) { return /^dispatch/i.test(v) ? 'dispatch from Tuesday 29 December' : v.replace(/ within$| in$/, '') + ' from Tuesday 29 December'; });
        }
      }
    } catch (e) { /* ignore */ } finally { xdBusy = false; }
  }
  function xdWatch() {
    if (xdObs || !xdActive() || typeof W.MutationObserver !== 'function' || !doc.body) return;
    var t = null;
    xdObs = new W.MutationObserver(function () { if (t) return; t = setTimeout(function () { t = null; xdRewrite(); }, 50); });
    xdObs.observe(doc.body, { childList: true, subtree: true, characterData: true });
    xdRewrite();
  }
  W.klXmasDispatch = function (now) { dispatchApply(now); xdRewrite(); xdWatch(); };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { W.klXmasDispatch(); }); else W.klXmasDispatch();

  // Pages without the live-stock loader ask /api/stock themselves (short timeout; any failure = no notice).
  var me = doc.currentScript;
  if (me && me.hasAttribute('data-kl-xmas-fetch')) {
    var go = function () {
      try {
        var ac = typeof AbortController === 'function' ? new AbortController() : null;
        var t = setTimeout(function () { if (ac) ac.abort(); }, 5000);
        fetch('/api/stock', ac ? { signal: ac.signal } : {}).then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) { clearTimeout(t); W.klXmasApply(d && d.christmas); })
          .catch(function () { clearTimeout(t); });
      } catch (e) { /* no notice */ }
    };
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', go); else go();
  }
})(typeof window !== 'undefined' ? window : null);
