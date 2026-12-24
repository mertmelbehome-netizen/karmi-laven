/* Karmi motion, PR 3: A (swipe from colour to colour). Charm Bracelets view only (#klFamGrid holds a [data-kl-cs] box there).
   Rules (orchestrator/outputs/2026-12-23_karmi_animasyon_kurallar.md): the swiping itself is the phone's own scroll (scroll-snap,
   no spring code); only opacity moves in script (the colour wash); reduced motion = the wash simply changes, no fade and no
   smooth scrolling; nothing moves off screen; no price, no bag, no checkout, no api in this file; the box has a fixed height in
   css/storefront.css (reserved before this file fills it), so nothing shifts.
   The strip is built from the cards the shop has ALREADY drawn (sellable or single, real photo): a colour that is sold out,
   capped, hidden or without a photo is not there, and every picture is that card's own approved lead photo. No recolouring.
   All words live in KLM_TEXT only. */
(function () {
  'use strict'
  var KLM_TEXT = {
    region: 'Charm bracelets by colour',
    hint: 'Swipe for more',
    count: function (i, n) { return i + ' of ' + n },
    dot: function (i, n) { return 'Colour ' + i + ' of ' + n },
    see: function (name) { return 'See ' + name + ' below' },
    prev: 'Previous bracelet',
    next: 'Next bracelet'
  }
  var W = typeof window !== 'undefined' ? window : {}
  var DOC = typeof document !== 'undefined' ? document : null
  var MIN = 3, DOTS_MAX = 8

  /* Pure: cards = [{bc, name, src, alt, swatch, state}] in page order -> the slides. Only sellable / single cards that have a photo. */
  function model(cards) {
    var out = []
    ;(cards || []).forEach(function (c) {
      if (!c || !c.bc || !c.src) return
      if (c.state !== 'sellable' && c.state !== 'single') return
      out.push({ bc: String(c.bc), name: String(c.name || ''), src: String(c.src), alt: String(c.alt || c.name || ''), swatch: String(c.swatch || '') })
    })
    return out.length >= MIN ? out : []
  }
  W.klColourStrip = { model: model, TEXT: KLM_TEXT, MIN: MIN, DOTS_MAX: DOTS_MAX }
  if (!DOC) return

  var still = function () { try { return !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) } catch (e) { return false } }
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }
  DOC.documentElement.classList.add('kl-cs-on')   // css: reserve the box height only when this file is here to fill it

  function readCards(grid) {
    var cards = []
    var list = grid.querySelectorAll('article[data-kl-card]')
    for (var i = 0; i < list.length; i++) {
      var a = list[i], img = a.querySelector('.imgwrap img'), nm = a.querySelector('.nm'), d = a.querySelector('.sub .d')
      cards.push({ bc: a.getAttribute('data-bc'), state: a.getAttribute('data-kl-state'), name: nm ? nm.textContent : '',
        src: img ? img.getAttribute('src') : '', alt: img ? img.getAttribute('alt') : '', swatch: d ? d.style.backgroundColor : '' })
    }
    return cards
  }

  var keep = { sig: '', idx: 0, focus: '' }   // survives a redraw of the grid (the shop redraws it about once a minute for stock): same colours = same place, same focus
  DOC.addEventListener('focusin', function (e) {
    var t = e.target, c = t && t.closest ? t.closest('.kl-cs-a, .kl-cs-t, .kl-cs-d') : null
    keep.focus = c ? (c.classList.contains('kl-cs-pv') ? 'pv' : c.classList.contains('kl-cs-nx') ? 'nx' : c.classList.contains('kl-cs-t') ? 't' : '') : ''
  })

  DOC.addEventListener('focusout', function (e) {   // focus left to plain page area: forget it, so a redraw does not pull it back. A redraw removes the control too (focusout fires), then the rebuilt strip takes focus back: so look one frame later
    if (e.relatedTarget) return
    W.requestAnimationFrame(function () { var a = DOC.activeElement; if (!a || a === DOC.body || !a.closest || !a.closest('.kl-cs')) keep.focus = '' })
  })

  function build(box, grid) {
    var items = model(readCards(grid))
    if (!items.length) { box.hidden = true; return }
    var n = items.length, slides = '', dots = ''
    items.forEach(function (it, i) {
      slides += '<button type="button" class="kl-cs-s" data-bc="' + esc(it.bc) + '" data-sw="' + esc(it.swatch) + '" aria-label="' + esc(KLM_TEXT.see(it.name)) + '">'
        + '<span class="kl-cs-im"><img src="' + esc(it.src) + '" width="400" height="500" alt="' + esc(it.alt) + '" ' + (i < 2 ? 'loading="eager"' : 'loading="lazy" decoding="async"') + '></span>'
        + '<span class="kl-cs-n">' + esc(it.name) + '</span></button>'
      if (n <= DOTS_MAX) dots += '<button type="button" class="kl-cs-d" data-i="' + i + '" aria-label="' + esc(KLM_TEXT.dot(i + 1, n)) + '"' + (i ? '' : ' aria-current="true"') + '></button>'
    })
    box.hidden = false
    box.innerHTML = '<div class="kl-cs-in" role="region" aria-roledescription="carousel" aria-label="' + esc(KLM_TEXT.region) + '">'
      + '<i class="kl-cs-w" aria-hidden="true"></i><i class="kl-cs-w" aria-hidden="true"></i>'
      + '<div class="kl-cs-t" tabindex="0">' + slides + '</div>'
      + '<div class="kl-cs-f"><button type="button" class="kl-cs-a kl-cs-pv" aria-label="' + esc(KLM_TEXT.prev) + '" disabled></button>'
      + '<span class="kl-cs-m"><span class="kl-cs-c">' + esc(KLM_TEXT.hint) + ' · ' + esc(KLM_TEXT.count(1, n)) + '</span>' + (dots ? '<span class="kl-cs-ds">' + dots + '</span>' : '') + '</span>'
      + '<button type="button" class="kl-cs-a kl-cs-nx" aria-label="' + esc(KLM_TEXT.next) + '"></button><span class="kl-cs-l" role="status" aria-live="polite"></span></div></div>'
    box.setAttribute('data-ready', '1')
    var sig = items.map(function (x) { return x.bc }).join(','), same = keep.sig === sig, back = same ? keep.idx : 0, fk = same ? keep.focus : ''
    keep.sig = sig
    bind(box, items, back)
    if (fk) {
      var f = box.querySelector(fk === 'pv' ? '.kl-cs-pv' : fk === 'nx' ? '.kl-cs-nx' : '.kl-cs-t')
      if (f && !f.disabled) f.focus({ preventScroll: true })
    }
  }

  function bind(box, items, start) {
    var track = box.querySelector('.kl-cs-t'), s = box.querySelectorAll('.kl-cs-s'), washes = box.querySelectorAll('.kl-cs-w')
    var cnt = box.querySelector('.kl-cs-c'), live = box.querySelector('.kl-cs-l'), pv = box.querySelector('.kl-cs-pv'), nx = box.querySelector('.kl-cs-nx'), lt = 0, dts = box.querySelectorAll('.kl-cs-d'), n = items.length, cur = -1, wash = 0, raf = 0
    function show(i) {   // wash: two layers, only opacity changes (the colour of the incoming layer is set while it is invisible)
      if (i === cur) return
      cur = i; keep.idx = i
      var inc = washes[wash ^ 1], out = washes[wash], sw = s[i].getAttribute('data-sw')
      inc.style.backgroundColor = sw
      inc.classList.add('on'); out.classList.remove('on')
      wash ^= 1
      cnt.textContent = KLM_TEXT.hint + ' · ' + KLM_TEXT.count(i + 1, n)
      pv.disabled = i === 0; nx.disabled = i === n - 1
      W.clearTimeout(lt); lt = W.setTimeout(function () { live.textContent = KLM_TEXT.count(i + 1, n) }, 600)   // announced once the swipe has settled
      for (var k = 0; k < dts.length; k++) { if (k === i) dts[k].setAttribute('aria-current', 'true'); else dts[k].removeAttribute('aria-current') }
    }
    function nearest() {
      var x = track.scrollLeft, best = 0, bd = 1e9
      for (var i = 0; i < s.length; i++) { var d = Math.abs(s[i].offsetLeft - s[0].offsetLeft - x); if (d < bd) { bd = d; best = i } }
      return best
    }
    track.addEventListener('scroll', function () { if (raf) return; raf = W.requestAnimationFrame(function () { raf = 0; show(nearest()) }) }, { passive: true })
    function go(i) { var t = s[Math.max(0, Math.min(n - 1, i))]; if (t) track.scrollTo({ left: t.offsetLeft - s[0].offsetLeft, behavior: still() ? 'auto' : 'smooth' }) }
    for (var k = 0; k < dts.length; k++) dts[k].addEventListener('click', function (e) { go(Number(e.currentTarget.getAttribute('data-i'))) })
    pv.addEventListener('click', function () { go(nearest() - 1) }); nx.addEventListener('click', function () { go(nearest() + 1) })
    track.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(nearest() + 1) } else if (e.key === 'ArrowLeft') { e.preventDefault(); go(nearest() - 1) }
    })
    // a tap on a colour = jump to that colour's own card (its Add to bag button stays on the card, nothing is added here)
    track.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('.kl-cs-s') : null
      if (!b) return
      var card = DOC.querySelector('#klFamGrid article[data-bc="' + b.getAttribute('data-bc') + '"]')
      if (!card) return
      card.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' })
      card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true })
    })
    if (start) { track.scrollLeft = s[start].offsetLeft - s[0].offsetLeft; show(start) } else show(0)   // a redraw puts the shopper back on the same colour, without animation
  }

  function fill() {
    var grid = DOC.getElementById('klFamGrid'), box = grid && grid.querySelector('[data-kl-cs]')
    if (box && !box.getAttribute('data-ready')) build(box, grid)
  }
  function start() {
    var grid = DOC.getElementById('klFamGrid')
    if (!grid) return false
    fill()
    if (W.MutationObserver) new W.MutationObserver(fill).observe(grid, { childList: true })   // the shop redraws the grid (tab, stock): a new box arrives
    return true
  }
  if (!start()) {   // the grid is made by js/storefront.js once the shop data is in: wait for it
    if (W.MutationObserver) {
      var wait = new W.MutationObserver(function () { if (start()) wait.disconnect() })
      wait.observe(DOC.documentElement, { childList: true, subtree: true })
    }
  }
})()
