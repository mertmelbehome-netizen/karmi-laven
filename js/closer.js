/* Look closer (animation E, Komuta 23 Dec 2026). Product page only: the worn photo zooms in on the piece (origin = where the piece sits,
 * data/photo-close.json) and settles into the real close-up photo of the same piece. A spring, so a second tap catches it mid-way and turns it round.
 * Only transform + opacity. Reduced motion: no movement, a 180 ms crossfade. No JS: the page stays as it was (button hidden, close-up at opacity 0).
 * Never touches prices, the bag or checkout. */
(function () {
  'use strict'
  var DOC = document
  var mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false }

  function spring(x, draw) {
    var o = { x: x, v: 0, to: x, on: false }, raf = 0, last = 0, resp = .4, eps = .002
    function f(now) {
      var dt = Math.min(.034, (now - last) / 1000), w = 2 * Math.PI / resp; last = now
      for (; dt > 0; dt -= .002) { var h = Math.min(.002, dt); o.v += (-w * w * (o.x - o.to) - 2 * w * o.v) * h; o.x += o.v * h }
      if (Math.abs(o.x - o.to) < eps && Math.abs(o.v) < eps * 20) { o.x = o.to; o.v = 0; o.on = false; draw(o.x); return }
      draw(o.x); raf = requestAnimationFrame(f)
    }
    o.go = function (to, r) { o.to = to; resp = r; if (!o.on) { o.on = true; last = performance.now(); raf = requestAnimationFrame(f) } }
    o.set = function (v) { cancelAnimationFrame(raf); o.on = false; o.x = o.to = v; o.v = 0; draw(v) }
    return o
  }

  function wire(box) {
    var f = box.querySelector('.e-f'), c = box.querySelector('.e-c'), b = box.querySelector('.e-pill')
    if (!f || !c || !b) return
    var near = false
    var sp = spring(0, function (x) {
      f.style.transform = 'scale(' + (1 + 2.4 * x).toFixed(4) + ')'
      c.style.opacity = Math.max(0, Math.min(1, (x - .7) / .25))
    })
    function toggle() {
      near = !near
      b.setAttribute('aria-pressed', near ? 'true' : 'false')
      b.textContent = near ? 'Back' : 'Look closer'
      if (mq.matches) {
        sp.set(0)
        c.style.transition = 'opacity .18s linear'; c.style.opacity = near ? 1 : 0
        return
      }
      c.style.transition = ''
      sp.go(near ? 1 : 0, near ? .42 : .36)
    }
    b.addEventListener('click', toggle)
    b.hidden = false
  }

  var boxes = DOC.querySelectorAll('[data-close]')
  for (var i = 0; i < boxes.length; i++) wire(boxes[i])
})()
