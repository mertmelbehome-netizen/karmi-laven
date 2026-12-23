// Bag drawer behaves as a dialog (23 Dec 2026, design PR item 4): role, Escape, focus in/out, page behind locked. No Back-button handling on purpose (storefront.js popstate).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
test('closed bag is hidden and inert and NOT a modal dialog (VoiceOver would hide the shop behind it)', () => {
  const tag = html.match(/<aside class="cart" id="cart"[^>]*>/)[0]
  assert.match(tag, /aria-label="Your bag"/); assert.match(tag, /aria-hidden="true"/); assert.match(tag, /\binert\b/)
  assert.doesNotMatch(tag, /role=|aria-modal/)
})
test('dialog state exists only while open: openCart adds role+aria-modal and removes hidden/inert, closeCart reverses', () => {
  const o = html.slice(html.indexOf('function openCart()'), html.indexOf('function closeCart()'))
  const c = html.slice(html.indexOf('function closeCart()'), html.indexOf('function syncOvl'))
  assert.match(o, /setAttribute\('role','dialog'\).*setAttribute\('aria-modal','true'\).*removeAttribute\('aria-hidden'\).*removeAttribute\('inert'\)/)
  assert.match(c, /removeAttribute\('role'\).*removeAttribute\('aria-modal'\).*setAttribute\('aria-hidden','true'\).*setAttribute\('inert',''\)/)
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
test('qty +/-/remove re-render keeps focus inside the bag (same line/button, else Close); also after a delayed re-render', () => {
  assert.match(html, /box\.addEventListener\('click',function\(e\)\{var b=e\.target\.closest&&e\.target\.closest\('\.ci-q button,\.ci-x'\)/)
  assert.match(html, /new MutationObserver\(fix\)\.observe\(box,\{childList:true,subtree:true\}\)/)
  assert.match(html, /\|\|c\.querySelector\('\.cart-head button'\)/)
})

test('opening focuses Close even when the drawer is still visibility:hidden for a moment (html.kl-v2 transition): retried at 60 and 450 ms, only while open and focus is outside', () => {
  assert.match(html, /function f\(\)\{if\(x&&c\.classList\.contains\('open'\)&&!c\.contains\(document\.activeElement\)\)try\{x\.focus\(\{preventScroll:true\}\)\}catch\(e\)\{\}\}f\(\);setTimeout\(f,60\);setTimeout\(f,450\)/)
})
