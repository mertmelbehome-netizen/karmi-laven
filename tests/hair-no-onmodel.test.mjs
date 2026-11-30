// Owner 23 Nov 2026: "hair claws ve clips on model oturmamis" - the on-model (worn in hair) renders for Hair Clips and
// Hair Claws are withdrawn. No hair card carries a photo until a product-only image passes 2 referees (or a real photo);
// with no sellable hair card the Hair tab is hidden (storefront sfVisibleTabs). Re-adding a hair photo = a new reviewed PR.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const CARDS = JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url), 'utf8')).cards
const HAIR = ['1849', '1850', '1854', '1859', '1863', '1864', '1865', '03010002', '03010009', '03010013', '03010025', '03010035']

// 30 Nov 2026 (Mert: ops-photo renders, product-only on satin, no hand/hair): the 7 CLIPS carry a product-only render (AI-styled);
// the 5 CLAWS (0301xxxx) stay without a photo (supplier-image reference only, not verified against a real photo).
test('hair: no on-model render; clips = product-only renders, claws still no photo', () => {
  const hair = CARDS.filter((c) => c.tab === 'hair')
  assert.ok(hair.length >= 12)
  const CLAWS = HAIR.filter((b) => b.startsWith('0301'))
  for (const c of hair) {
    if (CLAWS.includes(c.barcode)) { assert.equal(c.photo, null, c.barcode); assert.equal(c.photo_qc, false, c.barcode); assert.ok(!c.ai_image, c.barcode) }
    else if (HAIR.includes(c.barcode)) { assert.equal(c.photo, `/img/fam/${c.barcode}.jpg`, c.barcode); assert.equal(c.photo_qc, true, c.barcode); assert.equal(c.ai_image, true, c.barcode) }
  }
  for (const bc of CLAWS) assert.equal(existsSync(new URL(`../img/fam/${bc}.jpg`, import.meta.url)), false, bc)
})
