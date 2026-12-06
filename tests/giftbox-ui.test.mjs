// js/giftbox.js (gift box bag add-on, K-181): dark = does nothing; enabled = a row with one button per sellable size at the
// served price, never more boxes than other items (= api/_pricing.js addonExcess), saved box lines come back after a reload.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LADDERS, loadLadders, publicLadders } from '../api/_pricing.js'
import { blocks, pageData } from './fixtures/page-snapshot.mjs'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const SRC = read('../js/giftbox.js'), RAW = JSON.parse(read('../ladders.json')), HTML = read('../index.html')
const SBC = 'TEST-S', LBC = 'TEST-L', ITEM = '6008'
const onView = () => {
  const r = structuredClone(RAW)
  r.flat_groups.S.enabled = true; r.flat_groups.S.barcodes = [SBC]
  r.flat_groups.L.enabled = true; r.flat_groups.L.barcodes = [LBC]
  return publicLadders(loadLadders(r).table)
}
function load({ view, cart = [], pending, stock = {} }) {
  const BY = { [ITEM]: { barcode: ITEM, type: 'Stretch Bracelet', color_en: 'Blush' } }
  const els = { cartAddon: { innerHTML: '', hidden: true }, cart: { classList: { contains: () => false } } }
  const calls = { save: 0, toast: [], render: 0 }
  const group = { [ITEM]: 'A', [SBC]: 'S', [LBC]: 'L' }
  const window = { klLadders: view, __klPendingCart: pending, klAvail: (bc) => stock[bc] ?? 0, klGroup: (bc) => group[bc] || null,
    renderCart: () => { calls.render++ }, klStorefrontBoot: () => {} }
  const document = { getElementById: (id) => els[id] || null, addEventListener: () => {} }
  const box = { cart }
  new Function('window', 'document', 'BY', 'box', 'save', 'updateBag', 'toast', 'addToCartSilent',
    'const cart = box.cart;\n' + SRC)(window, document, BY, box,   // giftbox.js only mutates the bag array (push / splice)
    () => { calls.save++ }, () => {}, (m) => calls.toast.push(m), () => {})
  return { window, els, calls, BY, box }
}

test('dark (ladders.json): no add-on group, the row stays hidden, the bag is untouched', () => {
  const g = load({ view: publicLadders(LADDERS), cart: [{ bc: ITEM, qty: 1 }], stock: { [SBC]: 50 } })
  assert.deepEqual(g.window.klGiftbox.addonGroups(), [])
  g.window.renderCart()
  assert.equal(g.els.cartAddon.hidden, true)
  assert.equal(g.els.cartAddon.innerHTML, '')
  assert.deepEqual(g.box.cart, [{ bc: ITEM, qty: 1 }])
  assert.equal(g.calls.save, 0)
})

test('enabled: row under an item bag, Small £2 then Large £4, only sizes in stock; no row for an empty bag', () => {
  const g = load({ view: onView(), cart: [{ bc: ITEM, qty: 2 }], stock: { [SBC]: 50, [LBC]: 50 } })
  g.window.renderCart()
  const h = g.els.cartAddon.innerHTML
  assert.equal(g.els.cartAddon.hidden, false)
  assert.match(h, /Buying for a gift\?/)
  assert.ok(h.indexOf('Small gift box · £2') >= 0 && h.indexOf('Small gift box · £2') < h.indexOf('Large gift box · £4'), h)
  assert.doesNotMatch(h, /premium|luxury|handmade|free gift/i)
  const g2 = load({ view: onView(), cart: [{ bc: ITEM, qty: 1 }], stock: { [SBC]: 50 } })
  g2.window.renderCart()
  assert.doesNotMatch(g2.els.cartAddon.innerHTML, /Large/)
  const g3 = load({ view: onView(), cart: [], stock: { [SBC]: 50 } })
  g3.window.renderCart()
  assert.equal(g3.els.cartAddon.hidden, true)
})

test('never more boxes than items: extra boxes are taken out (last first) with a note; buttons disabled at the limit', () => {
  const g = load({ view: onView(), cart: [{ bc: ITEM, qty: 1 }, { bc: SBC, qty: 1 }, { bc: LBC, qty: 2 }], stock: { [SBC]: 50, [LBC]: 50 } })
  g.window.renderCart()
  assert.deepEqual(g.box.cart, [{ bc: ITEM, qty: 1 }, { bc: SBC, qty: 1 }])
  assert.equal(g.calls.toast.length, 1)
  assert.ok(g.calls.save >= 1)
  assert.match(g.els.cartAddon.innerHTML, /disabled/)
})

test('a saved box line comes back from __klPendingCart once the box group is served', () => {
  const g = load({ view: onView(), cart: [{ bc: ITEM, qty: 1 }], pending: [{ bc: SBC, qty: 1 }, { bc: 'OTHER', qty: 1 }], stock: { [SBC]: 50 } })
  g.window.klStorefrontBoot({})
  assert.deepEqual(g.box.cart, [{ bc: ITEM, qty: 1 }, { bc: SBC, qty: 1 }])
  assert.deepEqual(g.window.__klPendingCart, [{ bc: 'OTHER', qty: 1 }])
  assert.equal(g.BY[SBC].type, 'Gift box')
})

test('page: the row container and the deferred script are in index.html; ring wording ignores add-on groups', () => {
  assert.match(HTML, /<div class="cart-addon" id="cartAddon" hidden><\/div>/)
  assert.match(HTML, /<script src="\/js\/giftbox\.js\?v=1" defer><\/script>/)
  assert.match(HTML, /function m1RingKeys\(\)\{ return m1FlatKeys\(\)\.filter\(k=>m1Flat\(k\)\.addon_only!==true\); \}/)
})

// K-180: boxes never count toward free delivery, so a bag of £24 items + £8 boxes (subtotal £32) still pays delivery;
// the spend lines say why ("gift boxes not included"). No box in the bag = the lines exactly as before.
test('bag spend lines: "(gift boxes not included)" only while a box is in the bag', () => {
  const view = onView(), DATA = pageData(HTML), BY = {}
  for (const d of DATA) BY[d.barcode] = d
  const PRICE = Number(HTML.match(/\],\s*PRICE=([\d.]+);/)[1])
  const LADDER_TYPES = JSON.parse(HTML.match(/const LADDER_TYPES=(\[[^\]]*\]);/)[1].replace(/'/g, '"'))
  const group = { RB: 'B', [SBC]: 'S', [LBC]: 'L' }
  BY.RB = { barcode: 'RB', type: 'Stretch Charm Bracelet', color_en: 'X' }
  const window = { klPrice: () => null, klGroup: (bc) => group[bc] || null, klLadders: view }
  const b = blocks(HTML)
  const p = new Function('BY', 'LADDER_TYPES', 'PRICE', 'window', `${b.pricing}\n${b.delivery}\n${b.m1}\n; return { applyLadderShipping, m1Lines, m1Summary, klBoxShipNote };`)(BY, LADDER_TYPES, PRICE, window)
  p.applyLadderShipping(view)
  const items = [{ bc: 'RB', qty: 3 }]
  assert.equal(p.m1Lines(items).delivery, 'Add £6.00 for free delivery')
  assert.equal(p.klBoxShipNote(items), '')
  const withBoxes = [{ bc: 'RB', qty: 3 }, { bc: LBC, qty: 2 }]
  assert.equal(p.m1Summary(withBoxes).charged_pence, 3200)
  assert.equal(p.m1Summary(withBoxes).shipping_pence, 399)
  assert.equal(p.m1Lines(withBoxes).delivery, 'Add £6.00 for free delivery (gift boxes not included)')
  assert.match(HTML, /shipSentence\(\)\+klBoxShipNote\(\)\+'<\/span>'/)
})
