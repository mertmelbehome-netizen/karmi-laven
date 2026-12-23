/* Animation B (Komuta 23 Dec 2026, round 2): one soft light passes once, top left to bottom right, over a Sparkle Line close-up
 * when the shopper sees it. Every marked stone flares (a small four-point star, warm white) at the moment the light reaches it, then
 * fades: the stones flare in order along the light, 1.3 s in all, nothing left after. Only transform + opacity move, on a layer above
 * the photo (the photo is never changed: last frame = first frame). Plays once per photo per visit, only after the photo has been
 * more than 70% in view and uncovered for 300 ms; the shop redraws the grid about once a minute and that never replays it.
 * Reduced motion: nothing is drawn. The layer is aria-hidden and takes no taps or swipes. No follow-the-finger on the card: a finger
 * on the photo is a swipe between photos and the light would fight it. Never touches prices, the bag, checkout or the api.
 * STONES: [x, y, d] = stone centre and flare size, percent of the photo width (x, d) and height (y), marked by eye on each file;
 * every centre sits on a stone, d follows the stone (about 1.3 x its length). Add a piece only after marking it. */
(function () {
  'use strict'
  var W = typeof window !== 'undefined' ? window : {}, DOC = typeof document !== 'undefined' ? document : null
  if (!DOC) return
  var STONES = {
    '81004_2.jpg': [
      [45.0, 36.4, 8.0], [51.2, 37.7, 8.0], [42.8, 40.3, 8.0], [56.7, 40.9, 8.0],
      [41.7, 44.0, 8.0], [50.5, 42.4, 8.0], [61.2, 44.0, 8.0], [49.5, 48.4, 8.0],
      [56.2, 46.4, 8.0], [63.8, 47.7, 8.0], [42.2, 49.3, 8.0], [63.8, 52.4, 8.0],
      [53.8, 52.4, 8.0], [50.0, 56.0, 8.0], [57.2, 57.7, 8.0], [65.0, 57.7, 8.0],
      [45.5, 52.9, 8.0], [60.0, 65.3, 7.3], [62.8, 68.4, 7.3], [65.8, 72.9, 7.3],
      [69.5, 78.3, 7.3], [73.3, 83.1, 7.3], [76.3, 88.0, 7.3], [79.7, 92.9, 7.3],
      [83.0, 97.7, 7.3]
    ],
    '81013_2.jpg': [
      [2.0, 30.9, 7.5], [5.0, 33.1, 7.5], [7.5, 35.6, 7.5], [11.2, 38.0, 7.5],
      [15.0, 39.9, 7.5], [17.8, 41.6, 7.5], [21.3, 43.6, 7.5], [25.5, 44.9, 7.5],
      [80.0, 56.8, 7.5], [84.5, 58.7, 7.5], [89.2, 60.7, 7.5], [94.0, 62.8, 7.5],
      [98.3, 65.5, 7.5], [32.3, 46.1, 5.0], [35.2, 46.3, 5.0], [38.2, 46.8, 5.0],
      [33.5, 47.7, 5.0], [36.7, 48.0, 5.0], [39.2, 48.8, 5.0], [34.8, 49.5, 5.0],
      [41.0, 47.5, 5.0], [41.0, 51.1, 5.0], [40.8, 52.7, 5.0], [44.0, 52.3, 5.0],
      [43.7, 54.0, 5.0], [48.3, 41.1, 5.0], [51.5, 40.8, 5.0], [47.7, 43.2, 5.0],
      [51.2, 42.5, 5.0], [52.8, 42.9, 5.0], [49.3, 44.7, 5.0], [47.7, 46.9, 5.0],
      [51.2, 46.8, 5.0], [54.0, 47.6, 5.0], [49.0, 48.5, 5.0], [51.5, 49.3, 5.0],
      [54.2, 50.1, 5.0], [61.0, 48.8, 5.0], [58.7, 51.2, 5.0], [60.8, 51.3, 5.0],
      [62.3, 50.3, 5.0], [57.3, 55.2, 5.0], [59.3, 54.7, 5.0], [61.2, 52.9, 5.0],
      [63.2, 53.9, 5.0], [57.0, 56.8, 5.0], [59.2, 56.7, 5.0], [61.2, 56.1, 5.0],
      [64.5, 57.9, 5.0]
    ]
  }
  var SWEEP_MS = 1300, FLARE_MS = 520, DWELL_MS = 600, ASPECT = 1.25
  var still = function () { try { return !!(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches) } catch (e) { return false } }
  var CSS = '.kl-gl{position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;overflow:hidden}' +
    '.kl-gl .lt{position:absolute;left:0;top:0;width:70%;aspect-ratio:1;border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,.5),rgba(255,255,255,0));mix-blend-mode:soft-light;opacity:0;transform:translate(-33%,-46%)}' +
    '.kl-gl i{position:absolute;left:var(--x);top:var(--y);width:var(--d);aspect-ratio:1;margin:calc(var(--d) / -2) 0 0 calc(var(--d) / -2);opacity:0;transform:scale(.2);' +
    'background:radial-gradient(closest-side,#fff 0 14%,rgba(255,252,240,.6) 26%,rgba(255,252,240,0) 62%)}' +
    '.kl-gl i:before{content:"";position:absolute;left:0;top:0;right:0;bottom:0;background:#fff;clip-path:polygon(50% 0,54.5% 45.5%,100% 50%,54.5% 54.5%,50% 100%,45.5% 54.5%,0 50%,45.5% 45.5%)}' +
    '.kl-gl.on .lt{animation:kllt ' + SWEEP_MS + 'ms cubic-bezier(.45,0,.55,1) both}' +
    '.kl-gl.on i{animation:klgl ' + FLARE_MS + 'ms ease-out both;animation-delay:var(--t)}' +
    '@keyframes kllt{0%{opacity:0;transform:translate(-33%,-46%)}17%{opacity:1}83%{opacity:1}100%{opacity:0;transform:translate(76%,129%)}}' +
    '@keyframes klgl{0%{opacity:0;transform:scale(.2) rotate(0)}40%{opacity:1;transform:scale(1) rotate(16deg)}100%{opacity:0;transform:scale(.5) rotate(40deg)}}' +
    '@media (prefers-reduced-motion:reduce){.kl-gl{display:none}}'
  var st = DOC.createElement('style'); st.textContent = CSS; DOC.head.appendChild(st)

  // when (ms) the light is nearest to a stone: the light runs x .12 to .88, y .02 to 1.0, ease-in-out, over the sweep
  function peakMs(x, y) {
    var best = 1e9, bp = 0
    for (var s = 0; s <= 100; s++) {
      var p = s / 100, q = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2
      var lx = .12 + .76 * q, ly = .02 + .98 * q, d = Math.hypot(x / 100 - lx, (y / 100 - ly) * ASPECT)
      if (d < best) { best = d; bp = p }
    }
    return Math.round(bp * SWEEP_MS)
  }
  var played = {}, io = null
  function fileOf(img) { var s = img.getAttribute('src') || '', k = s.split('?')[0].split('/').pop(); return STONES[k] ? k : '' }
  function layerFor(slide, key) {
    var l = slide.querySelector(':scope > .kl-gl')
    if (l) return l
    l = DOC.createElement('div'); l.className = 'kl-gl'; l.setAttribute('aria-hidden', 'true'); l.setAttribute('data-gl', key)
    var h = '<div class="lt"></div>'
    STONES[key].forEach(function (p) {
      var t = Math.max(0, Math.min(SWEEP_MS - FLARE_MS, peakMs(p[0], p[1]) - Math.round(FLARE_MS * .4)))
      h += '<i style="--x:' + p[0] + '%;--y:' + p[1] + '%;--d:' + p[2] + '%;--t:' + t + 'ms"></i>'
    })
    l.innerHTML = h; slide.appendChild(l)
    return l
  }
  // really seen: more than 70% inside the window and the middle of the photo is not under the header or a panel
  function seen(slide) {
    var r = slide.getBoundingClientRect(), vh = W.innerHeight || 0, vw = W.innerWidth || 0
    if (!r.width || !r.height) return false
    var vis = (Math.min(r.bottom, vh) - Math.max(r.top, 0)) * (Math.min(r.right, vw) - Math.max(r.left, 0)) / (r.width * r.height)
    if (vis < 0.7) return false
    var pts = [[.5, .5], [.2, .2], [.8, .2], [.2, .8], [.8, .8]]
    for (var i = 0; i < pts.length; i++) {
      var el = DOC.elementFromPoint(r.left + r.width * pts[i][0], r.top + r.height * pts[i][1])
      if (!(el && slide.contains(el))) return false
    }
    return true
  }
  function play(slide) {
    var img = slide.querySelector('img'), key = img && fileOf(img)
    if (!key || played[key] || still()) return
    if (!img.complete || !img.naturalWidth || DOC.hidden || !seen(slide)) { slide.__glT = W.setTimeout(function () { slide.__glT = 0; play(slide) }, 400); return } // not ready or covered (cookie banner, header): look again while it stays in view
    played[key] = 1
    if (io) io.unobserve(slide)
    var l = layerFor(slide, key)
    l.classList.add('on')
    W.setTimeout(function () { l.classList.remove('on') }, SWEEP_MS + 100)
  }
  function scan() {
    if (still() || !W.IntersectionObserver) return
    if (!io) io = new W.IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var s = e.target
        if (s.__glT) { W.clearTimeout(s.__glT); s.__glT = 0 }
        if (e.isIntersecting && e.intersectionRatio >= 0.7) s.__glT = W.setTimeout(function () { s.__glT = 0; play(s) }, DWELL_MS)
      })
    }, { threshold: [0, 0.7] })
    var slides = DOC.querySelectorAll('#klFamGrid .kl-slide')
    for (var i = 0; i < slides.length; i++) {
      var img = slides[i].querySelector('img'), k = img && fileOf(img)
      if (k && !played[k] && !slides[i].getAttribute('data-gl-seen')) { slides[i].setAttribute('data-gl-seen', '1'); io.observe(slides[i]) }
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
