/* Karmi motion, PR 1: C (the piece flies to the bag bar) and D (the tray of 10 in the bag).
   Rules (orchestrator/outputs/2026-12-23_karmi_animasyon_kurallar.md): only transform + opacity move; every move <= 500 ms;
   prefers-reduced-motion = no movement (the end state is simply there); nothing moves off screen; nothing delays price,
   delivery or bag; no price in this file (D reads the page's own 10+ engine: m1Summary); no api/ and no checkout change.
   D's words live in KLM_TEXT only (three new ways of explaining the deal are being designed: change them there). */
(function () {
  'use strict'
  var KLM_TEXT = {
    count: function (n, from) { return n + ' / ' + from },
    more: function (m) { return m + ' more for the 10+ price' },
    full: '10+ price unlocked'
  }
  var W = typeof window !== 'undefined' ? window : {}
  var DOC = typeof document !== 'undefined' ? document : null
  var still = function () { try { return !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) } catch (e) { return false } }

  /* D, pure part: what the tray shows. units = [{bc}] one entry per piece that counts toward the 10+ price (rings are flat
     groups and do not count: tier_units), from = the engine's tier_from. No price, no count of its own: the engine's numbers. */
  function trayModel(units, s) {
    if (!s || !(s.tier_from >= 1)) return null
    var from = s.tier_from, n = typeof s.tier_units === 'number' ? s.tier_units : s.units
    if (!(n > 0)) return null
    var full = !!s.tier_unlocked
    return { from: from, n: Math.min(n, from), full: full,
      text: full ? KLM_TEXT.full : KLM_TEXT.more(Math.max(0, s.to_unlock)),
      count: KLM_TEXT.count(Math.min(n, from), from),
      slots: units.slice(0, Math.min(n, from)).map(function (u) { return u.bc }) }
  }
  W.klMotion = { trayModel: trayModel, TEXT: KLM_TEXT }
  if (!DOC) return

  var CSS = '.kl-fly{position:fixed;left:0;top:0;z-index:70;pointer-events:none;margin:0;overflow:hidden;border-radius:6px;will-change:transform,opacity}' +
    '.kl-fly img{display:block;width:100%;height:100%;object-fit:cover}' +
    '.kl-tray{padding:2px 0 1px}.kl-tray[hidden]{display:none}' +
    '.kl-tray .kt-row{display:grid;grid-template-columns:repeat(10,1fr);gap:4px}' +
    '.kl-tray .kt-s{aspect-ratio:1.15;border:1px dashed rgba(0,0,0,.28);border-radius:4px;overflow:hidden;background:transparent}' +
    '.kl-tray .kt-s.on{border:1px solid rgba(0,0,0,.18)}' +
    '.kl-tray .kt-s img,.kl-tray .kt-s i{display:block;width:100%;height:100%;object-fit:cover}' +
    '.kl-tray .kt-t{display:flex;justify-content:space-between;gap:8px;margin-top:2px;font-size:12px;color:var(--ink)}' +
    '.kl-tray .kt-t b{font-weight:500}' +
    '.shipbar.kl-dup{display:none}'
  var st = DOC.createElement('style'); st.textContent = CSS; DOC.head.appendChild(st)

  var $ = function (s) { return DOC.querySelector(s) }
  var visible = function (r) { return r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < (W.innerHeight || 0) && r.left < (W.innerWidth || 0) }

  /* C: the piece flies to the bag bar. 'Added ✓' + the 'Added · Bag (N)' bar stay as they are (they carry the meaning). */
  var lastBtn = null, flying = 0
  DOC.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('[data-kl-add]') : null; if (b) lastBtn = b }, true)
  function fly(bc) {
    if (still() || flying >= 3) return
    var btn = lastBtn && lastBtn.getAttribute('data-bc') === bc ? lastBtn : $('[data-kl-add][data-bc="' + bc + '"]')
    lastBtn = null
    var card = btn && btn.closest ? btn.closest('.card, article, li, .kl-card') : null
    var img = card && card.querySelector('img')
    var tgt = null, cands = [$('#stickyCart'), $('#stickybar'), $('.bagbtn')]
    for (var q = 0; q < cands.length && !tgt; q++) if (cands[q] && visible(cands[q].getBoundingClientRect())) tgt = cands[q]   /* first one on screen: the phone bar, else the header bag button on desktop */
    if (!img || !tgt) return
    var a = img.getBoundingClientRect(), z = tgt.getBoundingClientRect()
    if (!visible(a) || !visible(z)) return
    var w = Math.min(a.width, 160), h = w * (a.height / a.width), x0 = a.left + (a.width - w) / 2, y0 = a.top + (a.height - h) / 2
    var f = DOC.createElement('div'); f.className = 'kl-fly'; f.setAttribute('aria-hidden', 'true'); f.style.width = w + 'px'; f.style.height = h + 'px'
    var im = DOC.createElement('img'); im.alt = ''; im.src = img.currentSrc || img.src; f.appendChild(im); DOC.body.appendChild(f)
    var cx = z.left + z.width / 2 - w / 2, cy = z.top + z.height / 2 - h / 2
    flying++
    var ended = false
    var done = function () { if (ended) return; ended = true; flying--; if (f.parentNode) f.parentNode.removeChild(f); pulse(tgt) }
    setTimeout(done, 700)   // a hidden tab never finishes an animation: the flyer must not stay behind or block the next one
    try {
      f.animate([{ transform: 'translate(' + x0 + 'px,' + y0 + 'px) scale(1)', opacity: 1 },
        { transform: 'translate(' + (x0 + (cx - x0) * .8) + 'px,' + (y0 + (cy - y0) * .8 - 18) + 'px) scale(.45)', opacity: 1, offset: .7 },
        { transform: 'translate(' + cx + 'px,' + cy + 'px) scale(.12)', opacity: .2 }],
        { duration: 440, easing: 'cubic-bezier(.4,.1,.6,1)', fill: 'forwards' }).finished.then(done, done)
    } catch (e) { done() }
  }
  function pulse(el) { try { el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 220 }) } catch (e) {} }

  /* D: the tray of 10 at the top of the bag's footer. aria-hidden: the same facts are already spoken by #cartM1 / #cartShip. */
  var tray = null, prevN = 0
  function ensureTray() {
    if (tray) return tray
    var foot = $('#cart .cart-foot'); if (!foot) return null
    tray = DOC.createElement('div'); tray.className = 'kl-tray'; tray.id = 'klTray'; tray.hidden = true; tray.setAttribute('aria-hidden', 'true')
    foot.insertBefore(tray, foot.firstChild); return tray
  }
  function units() {
    var out = [], c = typeof cart !== 'undefined' ? cart : []
    var flat = typeof m1FlatOf === 'function' && typeof m1FlatKeys === 'function' && m1FlatKeys().length ? m1FlatOf : function () { return null }
    var grp = typeof m1Group === 'function' ? m1Group : function () { return true }
    c.forEach(function (l) { if (flat(l.bc) || !grp(l.bc)) return; for (var i = 0; i < l.qty; i++) out.push({ bc: l.bc }) })
    return out
  }
  function slotHtml(bc) {
    var d = typeof BY !== 'undefined' ? BY[bc] : null
    var inner = d && d.img ? '<img alt="" width="48" height="60" src="' + d.img + '">' : '<i style="background:' + ((d && d.swatch) || '#ddd') + '"></i>'
    return '<span class="kt-s on">' + inner + '</span>'
  }
  function renderTray() {
    var t = ensureTray(); if (!t) return
    var m = null
    try { m = typeof m1On === 'function' && m1On() ? trayModel(units(), m1Summary(cart)) : null } catch (e) { m = null }
    if (!m) { t.hidden = true; prevN = 0; var b0 = $('#shipBar'); if (b0) b0.classList.remove('kl-dup'); return }
    var html = ''
    for (var i = 0; i < m.from; i++) html += i < m.slots.length ? slotHtml(m.slots[i]) : '<span class="kt-s"></span>'
    t.innerHTML = '<div class="kt-row">' + html + '</div><div class="kt-t"><b>' + m.count + '</b><span>' + m.text + '</span></div>'
    t.hidden = false
    /* the thin bar under the tray says the same thing (same fraction): drop it while the tray is showing it (24 Dec: duplicate + pushed the 10+ line out of 375x667) */
    var bar = $('#shipBar'), fill = $('#shipFill')
    if (bar) { var same = !m.full && fill && Math.abs(parseFloat(fill.style.width) - m.n / m.from * 100) < 1; bar.classList.toggle('kl-dup', !!same) }
    var open = $('#cart') && $('#cart').classList.contains('open')
    if (open && !still() && m.n > prevN) {
      var s = t.querySelectorAll('.kt-s')
      for (var k = prevN; k < m.n && k < s.length; k++) {
        try { s[k].animate([{ opacity: 0, transform: 'translateY(-22px) scale(1.1)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }) } catch (e) {}
      }
      if (m.full && prevN < m.from) {
        for (var j = 0; j < s.length; j++) { try { s[j].animate([{ transform: 'none' }, { transform: 'translateY(-5px)' }, { transform: 'none' }], { duration: 260, delay: 60 + j * 22 }) } catch (e) {} }
      }
    }
    prevN = m.n
  }


  function wrap(name, after) {
    var orig = W[name]; if (typeof orig !== 'function' || orig.__klm) return
    var w = function () { var r = orig.apply(this, arguments); try { after.apply(this, arguments) } catch (e) {} return r }
    w.__klm = true; W[name] = w
  }
  wrap('addedFeedback', function (bc) { fly(bc) })
  wrap('renderCart', function () { renderTray() })
  renderTray()
})()
