// Christmas dispatch line (22 Dec 2026): 25 and 28 Dec are bank holidays, so "ships within 1-2 business days" is not
// true for orders placed 24-28 Dec; they ship from Tuesday 29 Dec. Pure London-date rule in js/christmas.js
// (KL-XMAS-DISPATCH block, evaluated as-is): on from 24 Dec to 28 Dec, off before and after (drops off by itself).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const JS = readFileSync(new URL('../js/christmas.js', import.meta.url), 'utf8')
const core = JS.match(/\/\*KL-XMAS-CORE-START\*\/([\s\S]*?)\/\*KL-XMAS-CORE-END\*\//)[1]
const disp = JS.match(/\/\*KL-XMAS-DISPATCH-START\*\/([\s\S]*?)\/\*KL-XMAS-DISPATCH-END\*\//)[1]
const P = new Function(`${core}\n${disp}\n; return { xdActive, XD_SHORT, XD_LONG };`)()
const at = (iso) => new Date(iso)

test('active only on London days 24-28 Dec 2026', () => {
  assert.equal(P.xdActive(at('2026-12-22T12:00:00Z')), false)
  assert.equal(P.xdActive(at('2026-12-23T23:59:00Z')), false)
  assert.equal(P.xdActive(at('2026-12-24T00:00:00Z')), true)
  assert.equal(P.xdActive(at('2026-12-26T12:00:00Z')), true)
  assert.equal(P.xdActive(at('2026-12-28T23:59:00Z')), true)
  assert.equal(P.xdActive(at('2026-12-29T00:00:00Z')), false)
  assert.equal(P.xdActive(at('2027-01-05T12:00:00Z')), false)
})

test('wording is the agreed truthful line and promises no delivery date', () => {
  assert.equal(P.XD_SHORT, 'Orders placed over Christmas ship from Tuesday 29 December')
  assert.match(P.XD_LONG, /ship from Tuesday 29 December/)
  assert.doesNotMatch(P.XD_LONG + P.XD_SHORT, /guarantee|before Christmas|by Christmas/i)
})

test('page wires the line: scripts load on index and shipping pages; no DB or date field is needed', () => {
  assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /\/js\/christmas\.js/)
  assert.match(readFileSync(new URL('../shipping-returns.html', import.meta.url), 'utf8'), /\/js\/christmas\.js/)
  assert.match(JS, /klXmasDispatch/)
})
