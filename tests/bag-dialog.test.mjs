// Bag drawer behaves as a dialog (23 Dec 2026, design PR item 4): role, Escape, focus in/out, page behind locked. No Back-button handling on purpose (storefront.js popstate).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
test('bag is a modal dialog with a name', () => {
  assert.match(html, /<aside class="cart" id="cart" role="dialog" aria-modal="true" aria-label="Your bag" tabindex="-1">/)
})
test('openCart locks page scroll and moves focus in; closeCart unlocks and returns focus', () => {
  const o = html.slice(html.indexOf('function openCart()'), html.indexOf('function syncOvl'))
  assert.match(o, /classList\.add\('bag-lock'\)/); assert.match(o, /classList\.remove\('bag-lock'\)/)
  assert.match(o, /\.cart-head button/); assert.match(o, /bagOpener\.focus/)
  assert.match(html, /html\.bag-lock,html\.bag-lock body\{overflow:hidden\}/)
})
test('Escape closes the bag and Tab stays inside it; Back (popstate) is not touched', () => {
  assert.match(html, /e\.key==='Escape'\)\{e\.preventDefault\(\);closeCart\(\)/)
  assert.match(html, /e\.key!=='Tab'\)return/)
  const o = html.slice(html.indexOf('var bagOpener'), html.indexOf('function syncOvl'))
  assert.doesNotMatch(o, /popstate|history\./)
})
