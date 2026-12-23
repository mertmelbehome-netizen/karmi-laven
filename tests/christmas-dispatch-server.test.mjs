import test from 'node:test';
import assert from 'node:assert/strict';
import { xdActive, XD_SHORT } from '../api/_xmas-dispatch.js';
import { describe } from '../api/_product-page.js';
import { readFileSync } from 'node:fs';

test('server rule: active only London days 24-28 Dec 2026', () => {
  assert.equal(xdActive(new Date('2026-12-23T23:59:00Z')), false);
  assert.equal(xdActive(new Date('2026-12-24T00:00:00Z')), true);
  assert.equal(xdActive(new Date('2026-12-28T23:59:00Z')), true);
  assert.equal(xdActive(new Date('2026-12-29T00:00:00Z')), false);
});
test('product description uses the Christmas line only while active', () => {
  const item = { kind: 'gradient', name: 'Test', barcode: '6187' };
  assert.match(describe(item, new Date('2026-12-25T12:00:00Z')), /ship from Tuesday 29 December/);
  assert.match(describe(item, new Date('2026-12-30T12:00:00Z')), /Ships within 1–2 business days/);
  assert.ok(!/guarantee|before Christmas/i.test(XD_SHORT));
});
test('checkout omits the Stripe delivery estimate while active (source guard)', () => {
  const src = readFileSync(new URL('../api/checkout.js', import.meta.url), 'utf8');
  assert.equal((src.match(/xdActive\(\) \? \{\}/g) || []).length, 2);
});
