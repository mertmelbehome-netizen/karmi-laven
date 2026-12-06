/* js/giftbox.js — "Buying for a gift?" bag add-on (gift boxes; K-179 prices, K-180 no free-delivery count, K-181 add-on only).
 *
 * Runs ONLY when /api/stock serves an enabled flat group with addon_only true (ladders.json flat_groups S / L). With the
 * groups dark (today) every function below returns early: the bag, the page and every request are exactly as before.
 *
 * - The box products are no card and have no product page: the server adds their barcodes to every ?bc= stock request
 *   (api/stock.js), and this file gives them a bag entry (BY) so a bag line can show them.
 * - The row sits under the bag lines: one button per size, price = the served `each` (the server charges the same).
 *   A size shows only while /api/stock says it is sellable (DB stock, caps, online_group).
 * - Never more boxes than other items (= api/_pricing.js addonExcess; the server refuses it too): extra boxes are taken
 *   out of the bag (newest first) with a short note; the last item gone = no box left.
 * Tests: tests/giftbox-ui.test.mjs.
 */
(function () {
  'use strict';
  function T() { try { return window.klLadders || null; } catch (e) { return null; } }
  /** Enabled add-on groups of the served table: [{key, label, each, barcodes}] sorted by price. */
  function addonGroups() {
    var t = T(), F = t && t.flat_groups, out = [];
    if (!F) return out;
    Object.keys(F).forEach(function (k) {
      var f = F[k];
      if (f && f.enabled === true && f.addon_only === true && Number.isInteger(f.each) && f.each > 0 && Array.isArray(f.barcodes) && f.barcodes.length) {
        out.push({ key: k, label: String(f.label || ''), each: f.each, barcodes: f.barcodes.map(String) });
      }
    });
    return out.sort(function (a, b) { return a.each - b.each; });
  }
  function boxOf(bc) {
    var gs = addonGroups(); bc = String(bc);
    for (var i = 0; i < gs.length; i++) if (gs[i].barcodes.indexOf(bc) >= 0) return gs[i];
    return null;
  }
  function singular(label) { return label.replace(/boxes$/i, 'box'); }
  function money(p) { return '£' + (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2)); }
  function avail(bc) { return typeof window.klAvail === 'function' ? window.klAvail(bc) : 0; }
  function sellable(bc) { var a = avail(bc); return a > 0 && a !== Infinity && typeof window.klGroup === 'function' && !!window.klGroup(bc); }

  /** bag entries for the box barcodes + saved box lines back from __klPendingCart (index.html migrateCart). */
  function register() {
    var gs = addonGroups(); if (!gs.length || typeof BY === 'undefined') return false;
    var changed = false;
    gs.forEach(function (g) {
      g.barcodes.forEach(function (bc) {
        if (!BY[bc]) BY[bc] = { barcode: bc, type: 'Gift box', color_en: singular(g.label), swatch: '#efe6da', img: '', addon: true };
      });
    });
    var pend = window.__klPendingCart || [];
    window.__klPendingCart = pend.filter(function (l) {
      if (!boxOf(l.bc) || !BY[l.bc]) return true;
      if (!cart.some(function (c) { return c.bc === l.bc; })) { cart.push({ bc: l.bc, qty: l.qty }); changed = true; }
      return false;
    });
    return changed;
  }

  /** Never more boxes than other items: trims box lines (last first). Returns the number of boxes taken out. */
  function enforce() {
    if (!addonGroups().length) return 0;
    var other = 0, boxes = 0;
    cart.forEach(function (c) { if (boxOf(c.bc)) boxes += c.qty; else other += c.qty; });
    var over = boxes - other; if (over <= 0) return 0;
    var taken = over;
    for (var i = cart.length - 1; i >= 0 && over > 0; i--) {
      if (!boxOf(cart[i].bc)) continue;
      var d = Math.min(cart[i].qty, over); cart[i].qty -= d; over -= d;
      if (cart[i].qty <= 0) cart.splice(i, 1);
    }
    return taken;
  }

  function rowHtml() {
    var gs = addonGroups(); if (!gs.length) return '';
    var other = 0, boxes = 0;
    cart.forEach(function (c) { if (boxOf(c.bc)) boxes += c.qty; else other += c.qty; });
    if (!other) return '';
    var btns = [];
    gs.forEach(function (g) {
      var bc = g.barcodes.filter(sellable)[0]; if (!bc) return;
      var inBag = cart.filter(function (c) { return c.bc === bc; }).reduce(function (a, c) { return a + c.qty; }, 0);
      var full = boxes >= other || inBag >= avail(bc);
      btns.push('<button type="button" class="ga-add" data-bc="' + bc + '"' + (full ? ' disabled aria-disabled="true"' : '') +
        ' aria-label="Add one ' + singular(g.label).toLowerCase() + ', ' + money(g.each) + '">+ ' + singular(g.label) + ' · ' + money(g.each) + '</button>');
    });
    if (!btns.length) return '';
    return '<div class="ga-h"><b>Buying for a gift?</b> Add a gift box.</div><div class="ga-b">' + btns.join('') + '</div>' +
      '<div class="ga-n">Up to one box per item. Boxes are packed with your order.</div>';
  }

  function draw() {
    var el = document.getElementById('cartAddon'); if (!el) return;
    var h = rowHtml();
    if (el.innerHTML !== h) el.innerHTML = h;
    el.hidden = !h;
  }

  function sync(opts) {
    var ch = register();
    var taken = enforce();
    if (ch || taken) {
      try { save(); } catch (e) {}
      try { updateBag(); } catch (e) {}
    }
    if (taken && !(opts && opts.quiet) && typeof toast === 'function') toast('Gift boxes go with your items: at most one box per item', 4000);
    return ch || taken;
  }

  // the bag: trim before every draw, then the row under the lines
  if (typeof window.renderCart === 'function' && !window.renderCart.__klGift) {
    var origR = window.renderCart;
    window.renderCart = function () { sync(); var r = origR.apply(this, arguments); draw(); return r; };
    window.renderCart.__klGift = true;
  }
  // every /api/stock answer (index.html boot(data)): box entries, saved box lines, the trim (quiet: nothing was tapped)
  var origB = window.klStorefrontBoot;
  window.klStorefrontBoot = function (data) {
    try { if (typeof origB === 'function') return origB.apply(this, arguments); }
    finally { try { if (sync({ quiet: true })) { var c = document.getElementById('cart'); if (c && c.classList.contains('open')) window.renderCart(); } } catch (e) {} }
  };
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#cartAddon .ga-add') : null;
    if (!b || b.disabled) return;
    var bc = String(b.dataset.bc || ''); if (!boxOf(bc) || !sellable(bc)) return;
    addToCartSilent(bc); save(); updateBag(); window.renderCart();
  });
  window.klGiftbox = { addonGroups: addonGroups, boxOf: boxOf, enforce: enforce, rowHtml: rowHtml, register: register };
})();
