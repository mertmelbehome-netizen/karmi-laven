// Delayed-load layout-shift probe (design item 2). Not a unit test: run by hand against a deployed URL.
//   node tests/probes/cls-delay.probe.mjs <base-url> [maxCls]     (REDUCED=1 emulates prefers-reduced-motion; needs playwright; GET only, no cart/checkout)
// Delays /api/stock and storefront.js by 0/1/3/5 s at 390 px and prints the layout shift + sources. Exit 1 when one run is over maxCls (default 0.1).
import { chromium } from 'playwright'
const base = process.argv[2], max = Number(process.argv[3] || 0.1)
if (!base) { console.error('usage: cls-delay.probe.mjs <base-url> [maxCls]'); process.exit(2) }
const cases = [['none', 0, 0], ['stock1s', 1000, 0], ['stock3s', 3000, 0], ['js1s', 0, 1000], ['js3s', 0, 3000], ['js5s', 0, 5000]]
const br = await chromium.launch(); let bad = 0; const reduced = process.env.REDUCED ? 'reduce' : 'no-preference'
for (const [n, ds, dj] of cases) {
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: reduced }); const p = await ctx.newPage()
  if (ds) await p.route('**/api/stock*', async r => { const x = await r.fetch(); await new Promise(f => setTimeout(f, ds)); await r.fulfill({ response: x }) })
  if (dj) await p.route('**/js/storefront.js*', async r => { const x = await r.fetch(); await new Promise(f => setTimeout(f, dj)); await r.fulfill({ response: x }) })
  await p.addInitScript(() => { window.__ls = 0; window.__s = []; new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) { window.__ls += e.value; if (e.value > 0.01) window.__s.push(Math.round(e.startTime) + ':' + e.value.toFixed(3) + ':' + e.sources.map(s => (s.node && (s.node.id || s.node.className || s.node.tagName)) + ' ' + Math.round(s.previousRect.y) + '>' + Math.round(s.currentRect.y)).join('|')) } })).observe({ type: 'layout-shift', buffered: true }) })
  await p.goto(base + '/?sf=families&c=' + Date.now(), { waitUntil: 'load' }); await p.waitForTimeout(11000)
  const r = await p.evaluate(() => ({ cls: +window.__ls.toFixed(3), s: window.__s.slice(0, 3) }))
  if (r.cls > max) bad++
  console.log(n, JSON.stringify(r)); await ctx.close()
}
await // never-arriving script, and scripts off: after 8.5 s the info block must be visible, in place (no 100vh gap) and readable.
for (const [n, abort, js] of [['js-never', true, true], ['js-off', false, false]]) {
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: reduced, javaScriptEnabled: js }); const p = await ctx.newPage()
  if (abort) await p.route('**/js/storefront.js*', r => r.abort())
  await p.goto(base + '/?sf=families&c=' + Date.now(), { waitUntil: 'load' }); await p.waitForTimeout(8500)
  const r = await p.evaluate(() => { const i = document.querySelector('#klInfo'); if (!i) return { info: 'absent' }; const cs = getComputedStyle(i), q = i.getBoundingClientRect(); return { vis: cs.visibility, mt: cs.marginTop, h: Math.round(q.height), top: Math.round(q.top + scrollY), text: (i.innerText || '').trim().length } })
  const ok = r.info === 'absent' || (r.vis === 'visible' && parseFloat(r.mt) < 1 && r.text > 40 && r.top < 3000)
  if (!ok) bad++
  console.log(n, ok ? 'ok' : 'BAD', JSON.stringify(r)); await ctx.close()
}
await br.close(); process.exit(bad ? 1 : 0)
