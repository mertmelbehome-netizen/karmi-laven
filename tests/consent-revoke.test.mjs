// PECR withdraw (Komuta 30 Nov 2026): Reject after an earlier Accept stops GA4 / Meta Pixel / own events at once,
// without a reload; a "Cookie settings" footer link re-opens the banner; re-Accept grants again.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const html = read('index.html')

function fnSrc(name) {
  const at = html.indexOf('function ' + name + '(')
  assert.ok(at >= 0, name)
  let i = html.indexOf('{', at), d = 0
  for (; i < html.length; i++) { if (html[i] === '{') d++; else if (html[i] === '}' && --d === 0) break }
  return html.slice(at, i + 1)
}
const varSrc = (name) => html.match(new RegExp('var ' + name + '=[^\n]*'))[0]

function page(consent) {
  const store = { kl_cookie_consent: consent }
  const scripts = [], cookieWrites = [], fbqCalls = []
  const ctx = {
    ANALYTICS: { ga4: '' },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v) }, removeItem: (k) => { delete store[k] } },
    location: { hostname: 'www.karmilaven.com', hash: '' },
    document: {
      createElement: () => ({}),
      head: { appendChild: (s) => scripts.push(s) },
      get cookie() { return '_ga=GA1.1.1; _ga_ABC=GS1; _fbp=fb.1; kl_keep=1' },
      set cookie(v) { cookieWrites.push(v) },
    },
    fbq: (...a) => fbqCalls.push(a),
  }
  ctx.window = ctx
  vm.createContext(ctx)
  vm.runInContext([fnSrc('klConsent'), fnSrc('initGA4'), varSrc('KL_DENIED'), fnSrc('klRevokeAnalytics'), fnSrc('klGrantAgain'), fnSrc('track')].join('\n'), ctx)
  return { ctx, store, scripts, cookieWrites, fbqCalls, dl: () => JSON.parse(JSON.stringify((ctx.dataLayer || []).map((a) => Array.from(a)))) }
}

test('Accept -> GA4 loads; Reject mid-visit -> consent denied + ga-disable + Pixel revoke + cookies cleared + no more events', () => {
  const p = page('accepted')
  p.ctx.initGA4('G-TEST1')
  assert.equal(p.scripts.length, 1)
  p.ctx.track('AddToCart', 'add_to_cart', { value: 8 })
  assert.deepEqual(p.dl().at(-1), ['event', 'add_to_cart', { value: 8 }])
  assert.deepEqual(p.fbqCalls.at(-1)[0], 'track')

  p.store.kl_cookie_consent = 'rejected'          // cookieChoice(false) writes this first, then revokes
  p.ctx.klRevokeAnalytics()
  assert.deepEqual(p.dl().at(-1), ['consent', 'update', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' }])
  assert.equal(p.ctx['ga-disable-G-TEST1'], true)
  assert.deepEqual(p.fbqCalls.at(-1), ['consent', 'revoke'])
  for (const n of ['_ga', '_ga_ABC', '_fbp']) assert.ok(p.cookieWrites.some((w) => w.startsWith(n + '=; Max-Age=0')), n)
  assert.ok(!p.cookieWrites.some((w) => w.startsWith('kl_keep=')), 'own non-analytics cookies untouched')

  const n = p.dl().length, f = p.fbqCalls.length
  p.ctx.track('AddToCart', 'add_to_cart', { value: 8 })
  assert.equal(p.dl().length, n, 'no GA event after Reject')
  assert.equal(p.fbqCalls.length, f, 'no Pixel event after Reject')

  p.store.kl_cookie_consent = 'accepted'          // re-Accept in the same visit
  p.ctx.klGrantAgain()
  assert.equal(p.ctx['ga-disable-G-TEST1'], false)
  assert.deepEqual(p.dl().at(-1), ['consent', 'update', { analytics_storage: 'granted' }])
  assert.deepEqual(p.fbqCalls.at(-1), ['consent', 'grant'])
})

test('Reject while /api/analytics-config is in flight: GA4 never loads; no consent -> nothing at all', () => {
  for (const c of ['rejected', undefined]) {
    const p = page(c)
    p.ctx.initGA4('G-TEST1')
    assert.equal(p.scripts.length, 0)
    assert.equal(p.ctx.gtag, undefined)
    p.ctx.track('PageView', 'page_view', {})
    assert.equal(p.fbqCalls.length, 0)
  }
})

test('static wiring: footer "Cookie settings" re-opens the banner; Reject revokes; Accept after Reject grants again; privacy link', () => {
  assert.ok(html.includes('<a href="#cookie-settings" onclick="openCookieSettings();return false;">Cookie settings</a>'))
  assert.ok(fnSrc('openCookieSettings').includes("void b.offsetWidth; b.classList.add('visible')"))
  assert.ok(html.includes("else if(location.hash==='#cookie-settings'){ setTimeout(openCookieSettings, 300); }"))
  assert.ok(fnSrc('cookieChoice').includes("if(typeof klRevokeAnalytics==='function') klRevokeAnalytics();"))
  assert.ok(fnSrc('initConsentedAnalytics').includes('if(window.__consentedAnalytics){ klGrantAgain(); return; }'))
  assert.ok(fnSrc('kl').includes("klConsent()==='accepted'") && fnSrc('klId').includes("klConsent()==='accepted'"))
  assert.ok(read('privacy.html').includes('<a href="/#cookie-settings">our home page</a>'))
})
