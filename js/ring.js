/* Animation F (Komuta 23 Dec 2026): the round category chips (Bracelets / Necklaces rows). One ring slides to the chip you pressed; the grid
 * fades out 90 ms, then the new cards fade + rise in (260 ms, 45 ms apart, first 8). Only transform + opacity. Reduced motion: no ring slide,
 * no grid movement (the swap is instant, as before). The chips, their order, counts and what a tap does are storefront.js's, untouched.
 * Never touches prices, the bag or checkout. */
(function () {
  'use strict'
  var W = typeof window !== 'undefined' ? window : {}, DOC = typeof document !== 'undefined' ? document : null
  if (!DOC) return
  var still = function () { try { return !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) } catch (e) { return false } }
  var $ = function (q) { return DOC.querySelector(q) }
  var CSS = '#klBSubs,#klNSubs{position:relative}' +
    '.kl-ring{position:absolute;left:0;top:0;pointer-events:none;border:2px solid var(--ink);border-radius:var(--kl-mini-r,50%);box-sizing:border-box;opacity:0;transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .2s linear;will-change:transform}' +
    '#klBSubs.kl-ringed .kl-sub.kl-hasmini[aria-selected=true] .kl-mini,#klNSubs.kl-ringed .kl-sub.kl-hasmini[aria-selected=true] .kl-mini{border-color:transparent}' +
    '@media (prefers-reduced-motion:reduce){.kl-ring{transition:none}}'
  var st = DOC.createElement('style'); st.textContent = CSS; DOC.head.appendChild(st)

  var ROWS = ['#klBSubs', '#klNSubs'], GRIDS = ['#klFamGrid', '#grid'], pend = 0, passing = false, run = 0, live = []
  function ringOf(row) {
    var r = row.querySelector(':scope > .kl-ring')
    if (!r) { r = DOC.createElement('i'); r.className = 'kl-ring'; r.setAttribute('aria-hidden', 'true'); row.appendChild(r) }
    return r
  }
  function placeRing(row, mini) {
    var ring = ringOf(row)
    mini = mini || row.querySelector('.kl-sub[aria-selected="true"] .kl-mini')
    if (row.hidden || !mini || !mini.offsetWidth) { ring.style.opacity = '0'; ring.dataset.on = ''; row.classList.remove('kl-ringed'); return }
    var a = row.getBoundingClientRect(), r = mini.getBoundingClientRect()
    var slide = ring.dataset.on === '1'
    if (!slide) ring.style.transition = 'none'
    ring.style.width = ring.style.height = mini.offsetWidth + 'px'
    ring.style.transform = 'translate(' + (r.left - a.left + row.scrollLeft) + 'px,' + (r.top - a.top + row.scrollTop) + 'px)'
    ring.style.opacity = '1'; ring.dataset.on = '1'; row.classList.add('kl-ringed')
    if (!slide) { void ring.offsetWidth; ring.style.transition = '' }
  }
  function placeAll() { ROWS.forEach(function (q) { var row = $(q); if (row) placeRing(row) }) }
  /* the rows and grids are built by storefront.js after /api/stock answers (after this file has loaded): wire each one the moment it appears */
  function wireRow(q) {
    var row = $(q); if (!row || row.__klRing) return
    row.__klRing = 1
    try { new MutationObserver(function () { placeRing(row) }).observe(row, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'hidden'] }) } catch (e) {}
    placeRing(row)
  }
  function wireGrid(q) {
    var g = $(q); if (!g || g.__klRing) return
    g.__klRing = 1
    try {
      new MutationObserver(function () {
        if (!pend || still()) return
        var kids = visibleKids(g).slice(0, 12)
        kids.forEach(function (e, k) { try { e.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: Math.min(k, 8) * 45, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }) } catch (x) {} })
      }).observe(g, { childList: true })
    } catch (e) {}
  }
  function wireAll() { ROWS.forEach(wireRow); GRIDS.forEach(wireGrid) }
  wireAll()
  try {
    var wq = 0, wo = new MutationObserver(function () { if (wq) return; wq = W.requestAnimationFrame ? W.requestAnimationFrame(function () { wq = 0; wireAll() }) : 1 })
    wo.observe(DOC.documentElement, { childList: true, subtree: true })
    W.setTimeout(function () { wo.disconnect() }, 20000)
  } catch (e) {}
  W.addEventListener('resize', placeAll)
  if (DOC.fonts && DOC.fonts.ready) DOC.fonts.ready.then(placeAll)
  W.addEventListener('load', placeAll)

  function visibleKids(g) { var out = [], k = g.children; for (var i = 0; i < k.length; i++) if (k[i].getBoundingClientRect().height > 0) out.push(k[i]); return out }
  DOC.addEventListener('click', function (e) {
    if (passing || still() || !e.isTrusted) return
    var b = e.target && e.target.closest ? e.target.closest('.kl-sub') : null
    if (!b) return
    var row = b.closest(ROWS.join(',')); if (!row) return
    if (live.length) { run++; pend = 0; live.forEach(function (an) { try { an.cancel() } catch (x) {} }); live = [] }   // a fade is still running: this tap replaces it (the cards come back at once)
    if (b.getAttribute('aria-selected') === 'true') { var cm = b.querySelector('.kl-mini'); if (cm) placeRing(row, cm); return }   // back to the chip that is still selected: nothing to switch
    var grids = GRIDS.map($).filter(Boolean), kids = []
    grids.forEach(function (g) { kids = kids.concat(visibleKids(g)) })
    var mini = b.querySelector('.kl-mini'); if (mini) placeRing(row, mini)
    pend = 1; setTimeout(function () { pend = 0 }, 900)
    if (!kids.length) return
    e.stopImmediatePropagation(); e.preventDefault()
    var my = ++run, outs = live = [], done = kids.map(function (k) { try { var an = k.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 90, easing: 'linear', fill: 'forwards' }); outs.push(an); return an.finished.catch(function () {}) } catch (x) { return Promise.resolve() } })
    W.setTimeout(function () { outs.forEach(function (an) { try { an.cancel() } catch (x) {} }) }, 600)   // safety: if the grid was not rebuilt, the old cards come back (rebuilt = they are gone already)
    Promise.all(done).then(function () { if (my !== run) return; live = []; passing = true; try { b.click() } finally { passing = false } })
  }, true)

})()
