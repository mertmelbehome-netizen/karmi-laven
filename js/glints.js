/* Animation B (Komuta 23 Dec 2026): light on the stones, Sparkle Line close-ups only. When a close-up photo in a product card's
 * carousel is more than 70% in view, a few small white glints open and close on the stones marked below, once, 1.3 s in all
 * (the last glint starts at 0.5 s and lasts 0.8 s). Only transform + opacity, drawn on a layer on top of the photo: the photo
 * itself is never changed, and the glints are small and only on stones, so the piece is not shown brighter than it is.
 * Plays once per photo per visit (the shop redraws the grid about once a minute: that does not replay it). Reduced motion:
 * nothing is drawn. The layer is aria-hidden and takes no taps. Never touches prices, the bag, checkout or the api.
 * STONES: s = glint size and x, y = stone centres, all percent of the photo width/height (checked by eye on each file; s follows the stone, K&D 23 Dec: the glint must not be wider than the stone it sits on); add a piece here only after its stones are marked. */
(function () {
  'use strict'
  var W = typeof window !== 'undefined' ? window : {}, DOC = typeof document !== 'undefined' ? document : null
  if (!DOC) return
  var STONES = {
    '81004_2.jpg': { s: 6, p: [[50, 47], [60, 42], [40, 44], [53, 38], [65, 53], [58, 64], [66, 73]] },
    '81013_2.jpg': { s: 4, p: [[26, 45], [36, 47], [47, 44], [53, 48], [50, 41], [61, 53], [80, 56]] }
  }
  var PLAY_MS = 1300
  var still = function () { try { return !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) } catch (e) { return false } }
  var CSS = '.kl-gl{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;overflow:hidden}' +
    '.kl-gl i{position:absolute;left:var(--x);top:var(--y);width:var(--s);aspect-ratio:1;margin:calc(var(--s) / -2) 0 0 calc(var(--s) / -2);opacity:0;transform:scale(.3)}' +
    '.kl-gl i:before,.kl-gl i:after{content:"";position:absolute;left:0;top:50%;width:100%;height:1px;margin-top:-.5px;background:linear-gradient(90deg,transparent,#fff 50%,transparent)}' +
    '.kl-gl i:after{transform:rotate(90deg)}' +
    '.kl-gl.on i{animation:klgl .8s ease-out both;animation-delay:var(--d)}' +
    '@keyframes klgl{0%{opacity:0;transform:scale(.3)}45%{opacity:.8;transform:scale(1)}100%{opacity:0;transform:scale(.6)}}' +
    '@media (prefers-reduced-motion:reduce){.kl-gl{display:none}}'
  var st = DOC.createElement('style'); st.textContent = CSS; DOC.head.appendChild(st)

  var played = {}, io = null
  function fileOf(img) { var s = img.getAttribute('src') || '', k = s.split('?')[0].split('/').pop(); return STONES[k] ? k : '' }
  function layerFor(slide, key) {
    var l = slide.querySelector(':scope > .kl-gl')
    if (l) return l
    l = DOC.createElement('div'); l.className = 'kl-gl'; l.setAttribute('aria-hidden', 'true'); l.setAttribute('data-gl', key); l.style.setProperty('--s', STONES[key].s + '%')
    var h = ''
    STONES[key].p.forEach(function (p, i) { h += '<i style="--x:' + p[0] + '%;--y:' + p[1] + '%;--d:' + (i * 80) + 'ms"></i>' })
    l.innerHTML = h; slide.appendChild(l)
    return l
  }
  function play(slide) {
    var img = slide.querySelector('img'), key = img && fileOf(img)
    if (!key || played[key] || still()) return
    played[key] = 1
    var l = layerFor(slide, key)
    l.classList.add('on')
    W.setTimeout(function () { l.classList.remove('on') }, PLAY_MS + 100)
  }
  function scan() {
    if (still() || !W.IntersectionObserver) return
    if (!io) io = new W.IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting && e.intersectionRatio >= 0.7) { play(e.target); io.unobserve(e.target) } }) }, { threshold: [0.7] })
    var slides = DOC.querySelectorAll('#klFamGrid .kl-slide')
    for (var i = 0; i < slides.length; i++) {
      var img = slides[i].querySelector('img')
      if (img && fileOf(img) && !played[fileOf(img)] && !slides[i].getAttribute('data-gl-seen')) { slides[i].setAttribute('data-gl-seen', '1'); io.observe(slides[i]) }
    }
  }
  function start() {
    var grid = DOC.getElementById('klFamGrid')
    if (!grid) return false
    scan()
    if (W.MutationObserver) new W.MutationObserver(scan).observe(grid, { childList: true })
    return true
  }
  if (!start() && W.MutationObserver) {
    var wait = new W.MutationObserver(function () { if (start()) wait.disconnect() })
    wait.observe(DOC.documentElement, { childList: true, subtree: true })
  }
})()
