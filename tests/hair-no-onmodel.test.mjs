// Owner 23 Nov 2026: "hair claws ve clips on model oturmamis" - the on-model (worn in hair) renders for Hair Clips and
// Hair Claws are withdrawn. No hair card carries a photo until a product-only image passes 2 referees (or a real photo);
// with no sellable hair card the Hair tab is hidden (storefront sfVisibleTabs). Re-adding a hair photo = a new reviewed PR.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const CARDS = JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url), 'utf8')).cards
const HAIR = ['1849', '1850', '1854', '1859', '1863', '1864', '1865', '03010002', '03010009', '03010013', '03010025', '03010035']

// 30 Nov 2026 (Mert: ops-photo renders, product-only on satin, no hand/hair): the 7 CLIPS carry a product-only render (AI-styled);
// 4 Dec 2026 (Mert: 'Hair claws photos are missing, put their renders in'): the 5 CLAWS (0301xxxx) now carry the same product-only render
// (content-studio site_renders_2026-11-30 heroes; reference = ops supplier image, K&D to check each against it).
test('hair: no on-model render; clips and claws = product-only renders', () => {
  const hair = CARDS.filter((c) => c.tab === 'hair')
  assert.ok(hair.length >= 12)
  for (const c of hair) {
    if (HAIR.includes(c.barcode)) { assert.equal(c.photo, ['1863', '1865'].includes(c.barcode) ? `/img/fam/${c.barcode}_v3.jpg` : `/img/fam/${c.barcode}.jpg`, c.barcode);   // 23 Dec: 1863/1865 main = K&D PASS sm_a2/sm_a1 (_v3)
    assert.equal(c.photo_qc, true, c.barcode); assert.equal(c.ai_image, true, c.barcode) }
  }
  for (const bc of HAIR.filter((b) => b.startsWith('0301'))) assert.equal(existsSync(new URL(`../img/fam/${bc}.jpg`, import.meta.url)), true, bc)
})
