// Every product page has its own name (9 Dec 2026): seven colour+type groups of Gradient Edit pieces used to share one name
// (and one title in the "Shop all pieces" list and the Merchant feed). The charm now sets them apart (api/_catalog.js GRADIENT_NAME).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCatalog, parseGradientData, resolveSlug, GRADIENT_NAME } from '../api/_catalog.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const cards = JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url), 'utf8')).cards;
const list = buildCatalog(parseGradientData(html), cards);

test('no two product pages share a name', () => {
  const by = new Map();
  for (const it of list) by.set(it.name, (by.get(it.name) || []).concat(it.barcode));
  const dup = [...by].filter(([, v]) => v.length > 1);
  assert.deepEqual(dup, []);
});

test('GRADIENT_NAME: every key is a real Gradient Edit barcode, no evil-eye/nazar word, no new material claim', () => {
  const g = new Map(list.filter((i) => i.kind === 'gradient').map((i) => [i.barcode, i]));
  for (const [bc, name] of Object.entries(GRADIENT_NAME)) {
    assert.ok(g.has(bc), bc + ' is not a Gradient Edit barcode');
    assert.equal(g.get(bc).name, name);
    assert.ok(name.startsWith(g.get(bc).colour + ' Glass Crystal '), name + ' keeps colour + Glass Crystal');
    assert.ok(!/\b(eye|nazar|lux|stone|real|genuine|natural)\b/i.test(name), name);
  }
});

test('the old shared-name URL still resolves with a 301 target (renames never break a link)', () => {
  const r = resolveSlug('champagne-glass-crystal-bracelet-1074', list);
  assert.equal(r.canonical, false);
  assert.equal(r.item.path, '/p/champagne-glass-crystal-starfish-bracelet-1074');
});
