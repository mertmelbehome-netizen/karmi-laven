// api/_pricing.js — server price maths for /api/checkout, driven by the ladder table in ../ladders.json (23 Nov 2026).
//
//   * Units are grouped into POOLS. A Gradient Edit unit (api/_gradient.js) is in pool 'gradient'. Any other unit is in
//     the pool keyed by its WAT till single price in pence (from fn_karmi_checkout_reserve), e.g. '599': every product
//     at that price shares one ladder, whatever its family. A price with no pool in the table gets NO multi-buy:
//     n × its single price.
//   * Per pool: cheapest combination of the pool's single price, its bundles ({qty: total}) and its optional per-unit
//     tail(s) ({from, each}); then the MONOTONIC rule f(q) = min f(q'), q <= q' <= max_units (no quantity ever costs
//     more than a larger one). The pool total is spread penny-exactly over its units: floor share each, the leftover
//     pennies +1 on the first units in cart order (rule.rounding = 'integer-pence-floor-spread').
//   * Shipping (table block `shipping`): free when subtotal >= free_threshold_pence (integer pence, penny-exact), or
//     when free_at_qty.enabled and units >= free_at_qty.qty; otherwise below_threshold_fee_pence. Optional
//     `derive_threshold: {pool, qty}` LOWERS the threshold to that pool's qty total (never raises it); default null (off).
//   * `rules` (EXTENSION POINT, not implemented): cart-level mechanics such as {type:'cart_discount', min_spend_pence,
//     percent | amount_pence} ("spend £30, get x off"). Only [] is accepted today; any entry makes the table invalid
//     (fail closed) until applyCartRules() is implemented and tested. See docs/LADDERS.md.
//   * `ui.progress_line` (default false): whether the page may show the new bag progress line from progress(); the
//     page does not read it yet (PR-2), so customers see no change.
//   * Fail closed: a table that does not validate leaves LADDERS = null; priceUnits() and freeShipping() then throw
//     and /api/checkout answers 503 before reserving anything. Never charge from a guessed table.
// The default table (ladders.json) = the live prices before this change: Gradient 1 = £2.99, 2 = £5.50, 3 = £7.50,
// 5 = £12 (cheapest combination); no family multi-buy; free shipping >= £12 or 5+ units. tests/pricing.test.mjs
// proves it charges exactly what the old hard-coded DENOMS code charged (golden + legacy comparison).
// Schema extension (23 Nov 2026, backwards-compatible): `mode: 'cart_qty_groups'` (see loadGroupTable) = group single
// price + one cart-wide 10+ price, non-monotonic by design; used only by PREVIEW tables in ladders-preview/ (e.g.
// M1_mert_list), selectable via previewLadders() on a Vercel preview. A table without `mode` = the pools model above.
// index.html still mirrors the Gradient ladder between /*KL-PRICING-START*/ and /*KL-PRICING-END*/; the tests keep the
// page = this table. /api/stock serves publicLadders() as `ladders` so the page can read the table (PR-2).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const RULE_ROUNDING = 'integer-pence-floor-spread';
const MAX_UNITS_LIMIT = 999;
const isPosInt = (n) => Number.isInteger(n) && n > 0;
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

/** Cheapest-combination totals 0..maxUnits for one pool, then the monotonic rule. */
function poolTotals(single, bundles, tails, maxUnits) {
  const denoms = [[1, single], ...bundles];
  const dp = [0];
  for (let i = 1; i <= maxUnits; i++) {
    let best = Infinity;
    for (const [d, c] of denoms) if (d <= i) best = Math.min(best, dp[i - d] + c);
    for (const t of tails) if (i >= t.from) best = Math.min(best, i * t.each);
    dp[i] = best;
  }
  const f = dp.slice();
  for (let i = maxUnits - 1; i >= 1; i--) f[i] = Math.min(f[i], f[i + 1]);
  return f;
}

function normalisePool(key, p, maxUnits) {
  const where = `ladders: pool '${key}'`;
  if (!isObj(p)) throw new Error(`${where} is not an object`);
  if (!isPosInt(p.single)) throw new Error(`${where}: single must be a positive integer (pence)`);
  if (key !== 'gradient' && p.single !== Number(key)) throw new Error(`${where}: single ${p.single} != pool key`);
  const bundles = [];
  if (p.bundles !== undefined) {
    if (!isObj(p.bundles)) throw new Error(`${where}: bundles must be {qty: total_pence}`);
    for (const [q, c] of Object.entries(p.bundles)) {
      const n = Number(q);
      if (!/^[1-9]\d*$/.test(q) || n < 2 || n > maxUnits) throw new Error(`${where}: bundle qty '${q}' must be 2..${maxUnits}`);
      if (!isPosInt(c)) throw new Error(`${where}: bundle ${q} total must be a positive integer (pence)`);
      bundles.push([n, c]);
    }
  }
  const rawTails = p.tail === undefined || p.tail === null ? [] : Array.isArray(p.tail) ? p.tail : [p.tail];
  const tails = rawTails.map((t) => {
    if (!isObj(t) || !Number.isInteger(t.from) || t.from < 2 || t.from > maxUnits || !isPosInt(t.each)) {
      throw new Error(`${where}: tail must be {from: 2..${maxUnits}, each: pence}`);
    }
    return { from: t.from, each: t.each };
  });
  const totals = poolTotals(p.single, bundles, tails, maxUnits);
  // A bundle cheaper than the single price would make ONE unit cost less than its own price: reject the table.
  if (totals[1] !== p.single) throw new Error(`${where}: 1 unit would cost ${totals[1]}, not its single price ${p.single}`);
  for (let q = 1; q <= maxUnits; q++) {
    if (!Number.isFinite(totals[q]) || totals[q] < q) throw new Error(`${where}: ${q} units would cost under 1p each`);
  }
  return Object.freeze({
    single: p.single,
    bundles: Object.freeze(bundles.sort((a, b) => a[0] - b[0]).map((b) => Object.freeze(b))),
    tails: Object.freeze(tails.map((t) => Object.freeze(t))),
    totals: Object.freeze(totals),
  });
}

export const MODE_POOLS = 'pools';
export const MODE_GROUPS = 'cart_qty_groups';
export const MONOTONIC_EXCEPTION = 'cart_qty_threshold';

/**
 * mode 'cart_qty_groups' (schema extension, 23 Nov 2026; Mert's list, K-046 — NOT the live table):
 *   every product belongs to a GROUP with an ONLINE single price (not the till price) and a group tier price;
 *   the cart's TOTAL unit count (all groups mixed) decides: n < cart_qty_tier.from -> every unit at its group's
 *   single, n >= from -> every unit at its group's tier_each. No intermediate steps. Non-monotonic BY DESIGN
 *   (9 × £8 = £72 > 10 × £2.40 = £24), so the table must say rule.monotonic = false and
 *   rule.monotonic_exception = 'cart_qty_threshold'; the cart shows "add k more" instead (progress / cartSummary).
 *   Group of a unit: Gradient Edit -> gradient_group; any other -> u.group (caller: DB online_group, else
 *   family_groups[family]); no group = not priced (throws; checkout answers 503).
 */
function loadGroupTable(raw) {
  const r = raw.rule;
  if (!isObj(r)) throw new Error('ladders: rule missing');
  if (r.monotonic !== false || r.monotonic_exception !== MONOTONIC_EXCEPTION) {
    throw new Error(`ladders: mode '${MODE_GROUPS}' is non-monotonic by design: rule.monotonic must be false and rule.monotonic_exception '${MONOTONIC_EXCEPTION}'`);
  }
  if (r.rounding !== RULE_ROUNDING) throw new Error(`ladders: rule.rounding must be '${RULE_ROUNDING}'`);
  if (!isPosInt(r.max_units) || r.max_units > MAX_UNITS_LIMIT) throw new Error('ladders: rule.max_units invalid');
  const maxUnits = r.max_units;
  const ct = raw.cart_qty_tier;
  if (!isObj(ct) || !Number.isInteger(ct.from) || ct.from < 2 || ct.from > maxUnits || ct.counts !== 'all_units') {
    throw new Error(`ladders: cart_qty_tier must be {from: 2..${maxUnits}, counts: 'all_units'}`);
  }
  const sh = raw.shipping;
  if (!isObj(sh) || !(sh.free_threshold_pence === null || isPosInt(sh.free_threshold_pence))
    || !Number.isInteger(sh.below_threshold_fee_pence) || sh.below_threshold_fee_pence < 0) {
    throw new Error('ladders: shipping must have free_threshold_pence (>0 or null) and below_threshold_fee_pence (>=0), integer pence');
  }
  const fq = sh.free_at_qty;
  if (!isObj(fq) || typeof fq.enabled !== 'boolean' || !isPosInt(fq.qty)) throw new Error('ladders: shipping.free_at_qty must be {enabled: bool, qty: int}');
  if (sh.derive_threshold !== undefined && sh.derive_threshold !== null) throw new Error(`ladders: shipping.derive_threshold is not supported in mode '${MODE_GROUPS}'`);
  if (!Array.isArray(raw.rules)) throw new Error('ladders: rules must be an array ([] = none)');
  if (raw.rules.length) throw new Error('ladders: cart-level rules are an extension point only');
  const ui = raw.ui === undefined ? {} : raw.ui;
  if (!isObj(ui) || (ui.progress_line !== undefined && typeof ui.progress_line !== 'boolean')) throw new Error('ladders: ui.progress_line must be boolean');
  // ui.percent_claim (owner decision K-046, 23 Nov 2026): the ONE "x% off" figure the page may state. It is shown only for
  // a group whose discount, computed from its own prices, is EXACTLY that whole number; absent/null = no percentage (S1).
  if (ui.percent_claim !== undefined && ui.percent_claim !== null && !(Number.isInteger(ui.percent_claim) && ui.percent_claim >= 1 && ui.percent_claim <= 99)) {
    throw new Error('ladders: ui.percent_claim must be a whole number 1..99 (or null)');
  }
  if (raw.pools !== undefined && !(isObj(raw.pools) && Object.keys(raw.pools).length === 0)) {
    throw new Error(`ladders: mode '${MODE_GROUPS}' takes groups, not pools`);
  }
  if (!isObj(raw.groups) || !Object.keys(raw.groups).length) throw new Error('ladders: groups missing');
  const groups = {};
  for (const [k, gr] of Object.entries(raw.groups)) {
    const where = `ladders: group '${k}'`;
    if (!/^[A-Z][A-Z0-9_]{0,15}$/.test(k)) throw new Error(`${where}: key must be A..Z (e.g. 'A')`);
    if (!isObj(gr) || !isPosInt(gr.single) || !isPosInt(gr.tier_each)) throw new Error(`${where}: single and tier_each must be positive integers (pence)`);
    if (gr.tier_each > gr.single) throw new Error(`${where}: tier_each ${gr.tier_each} above single ${gr.single}`);
    if (gr.label !== undefined && typeof gr.label !== 'string') throw new Error(`${where}: label must be text`);
    groups[k] = Object.freeze({ single: gr.single, tier_each: gr.tier_each, label: gr.label || k });
  }
  const gg = raw.gradient_group === undefined ? null : raw.gradient_group;
  if (gg !== null && !groups[gg]) throw new Error(`ladders: gradient_group '${gg}' is not a group`);
  const fg = raw.family_groups === undefined ? {} : raw.family_groups;
  if (!isObj(fg)) throw new Error('ladders: family_groups must be {family: group}');
  for (const [fam, gk] of Object.entries(fg)) {
    if (!/^[a-z][a-z_]*$/.test(fam) || fam === 'gradient') throw new Error(`ladders: family_groups key '${fam}' must be a DB family`);
    if (!groups[gk]) throw new Error(`ladders: family_groups.${fam} -> '${gk}' is not a group`);
  }
  const flatGroups = loadFlatGroups(raw.flat_groups, groups, maxUnits);
  return {
    ok: true,
    table: Object.freeze({
      mode: MODE_GROUPS,
      version: raw.version,
      maxUnits,
      tierFrom: ct.from,
      groups: Object.freeze(groups),
      gradientGroup: gg,
      familyGroups: Object.freeze({ ...fg }),
      flatGroups, // ENABLED flat groups only; a disabled one is not in the loaded table at all (ships dark)
      freeShip: Object.freeze({ fromP: sh.free_threshold_pence, units: fq.enabled ? fq.qty : null, feeP: sh.below_threshold_fee_pence, derivedFrom: null }),
      rules: Object.freeze([]),
      progressLine: ui.progress_line === true,
      percentClaim: Number.isInteger(ui.percent_claim) ? ui.percent_claim : null,
      pools: Object.freeze({}),
    }),
  };
}

/**
 * mode cart_qty_groups, optional `flat_groups` (K-069, 23 Nov 2026: rings £4 each, min 5 per order, NOT on the 10+ ladder).
 * A flat group is NOT in `groups`: one price per unit (`each`, any quantity >= min_qty), a minimum per order (`min_qty`;
 * 1..min_qty-1 units of it = the bag cannot check out), counts_to_tier: false (`true` is not implemented and makes the
 * table invalid = fail closed) and counts_to_free_shipping: true | false (K-070, Mert 24 Nov 2026: rings DO count toward
 * the free-delivery item count, never toward the 10+ / 70% price). `enabled: false` = SHIPS DARK: the entry is validated but left out of the loaded
 * table, so pricing, lineGroup, publicLadders() (/api/stock) and every page text are exactly what they are without it
 * (a product with that online_group is then unpriced -> /api/checkout 503, never sold at a guessed price).
 * The page's customer texts (FAQ, meta, JSON-LD range, hero) read `groups` only, so even an ENABLED flat group never
 * changes them; ring texts are added by the page on purpose (Rings tab).
 *   "flat_groups": { "R": { "label": "Rings", "unit_name": "ring", "each": 400, "min_qty": 5,
 *                           "counts_to_tier": false, "counts_to_free_shipping": true, "enabled": false } }
 * A dark group may have "each": null (no price yet; the gift box G of 5 Dec 2026 shipped that way before its price); it can only be enabled with a price.
 */
function loadFlatGroups(rawFlat, groups, maxUnits) {
  const fl = rawFlat === undefined || rawFlat === null ? {} : rawFlat;
  if (!isObj(fl)) throw new Error('ladders: flat_groups must be {KEY: {...}}');
  const out = {};
  for (const [k, f] of Object.entries(fl)) {
    const where = `ladders: flat group '${k}'`;
    if (!/^[A-Z][A-Z0-9_]{0,15}$/.test(k)) throw new Error(`${where}: key must be A..Z (e.g. 'R')`);
    if (Object.prototype.hasOwnProperty.call(groups, k)) throw new Error(`${where}: key is also a ladder group`);
    if (!isObj(f)) throw new Error(`${where} is not an object`);
    if (typeof f.enabled !== 'boolean') throw new Error(`${where}: enabled must be true or false`);
    // each: null is allowed ONLY while the group ships dark (5 Dec 2026: a price is set only from the owner's list);
    // enabling a group without a price makes the table invalid = fail closed.
    if (!(f.each === null && f.enabled === false) && !isPosInt(f.each)) throw new Error(`${where}: each must be a positive integer (pence)${f.each === null ? ' before enabled: true' : ''}`);
    if (!Number.isInteger(f.min_qty) || f.min_qty < 1 || f.min_qty > maxUnits) throw new Error(`${where}: min_qty must be 1..${maxUnits}`);
    if (f.counts_to_tier !== false) throw new Error(`${where}: counts_to_tier must be false (true is not implemented)`);
    if (typeof f.counts_to_free_shipping !== 'boolean') throw new Error(`${where}: counts_to_free_shipping must be true or false`);
    if (typeof f.label !== 'string' || !f.label.trim()) throw new Error(`${where}: label must be text`);
    if (typeof f.unit_name !== 'string' || !/^[a-z]{1,24}$/.test(f.unit_name)) throw new Error(`${where}: unit_name must be a lower-case word (e.g. 'ring')`);
    // Add-on groups (gift boxes, K-179/K-181, 6 Dec 2026): addon_only true = sold only from the bag's add-on row with other
    // items (never more add-on units than other units: addonExcess), never a product page; `barcodes` = the products the row
    // offers (each needs DB karmi_online_products.online_group = this key). display_rule false = the 27 Nov display rule
    // (display > 0 AND stockroom > 0) does not apply: packing material is not on a shop stand; DB stock still limits it.
    // Both fields are optional; absent = the group behaves exactly as before (rings R).
    const addon = f.addon_only === undefined ? false : f.addon_only;
    if (typeof addon !== 'boolean') throw new Error(`${where}: addon_only must be true or false`);
    const disp = f.display_rule === undefined ? true : f.display_rule;
    if (typeof disp !== 'boolean') throw new Error(`${where}: display_rule must be true or false`);
    if (!addon && f.barcodes !== undefined) throw new Error(`${where}: barcodes are only for addon_only groups`);
    const bcs = addon ? (f.barcodes === undefined ? [] : f.barcodes) : [];
    if (!Array.isArray(bcs) || bcs.some((b) => typeof b !== 'string' || !/^[A-Za-z0-9-]{1,32}$/.test(b)) || new Set(bcs).size !== bcs.length) {
      throw new Error(`${where}: barcodes must be a list of distinct barcodes`);
    }
    if (addon && f.enabled && !bcs.length) throw new Error(`${where}: an enabled addon_only group needs its barcodes`);
    if (f.enabled) out[k] = Object.freeze({ each: f.each, minQty: f.min_qty, label: f.label, unitName: f.unit_name, countsShip: f.counts_to_free_shipping,
      ...(addon ? { addonOnly: true, barcodes: Object.freeze([...bcs]) } : {}), ...(disp ? {} : { displayRule: false }) });
  }
  return Object.freeze(out);
}

/** Validates a raw ladder table. Returns { ok: true, table } or { ok: false, error } — never throws. */
export function loadLadders(raw) {
  try {
    if (!isObj(raw)) throw new Error('ladders: not an object');
    if (typeof raw.version !== 'string' || !raw.version.trim()) throw new Error('ladders: version missing');
    if (raw.mode !== undefined && raw.mode !== MODE_POOLS && raw.mode !== MODE_GROUPS) throw new Error(`ladders: unknown mode '${raw.mode}'`);
    if (raw.mode === MODE_GROUPS) return loadGroupTable(raw);
    const r = raw.rule;
    if (!isObj(r)) throw new Error('ladders: rule missing');
    if (r.monotonic !== true) throw new Error('ladders: rule.monotonic must be true');
    if (r.rounding !== RULE_ROUNDING) throw new Error(`ladders: rule.rounding must be '${RULE_ROUNDING}'`);
    if (!isPosInt(r.max_units) || r.max_units > MAX_UNITS_LIMIT) throw new Error('ladders: rule.max_units invalid');
    const maxUnits = r.max_units;
    const sh = raw.shipping;
    if (!isObj(sh) || !isPosInt(sh.free_threshold_pence) || !Number.isInteger(sh.below_threshold_fee_pence) || sh.below_threshold_fee_pence < 0) {
      throw new Error('ladders: shipping must have free_threshold_pence (>0) and below_threshold_fee_pence (>=0), integer pence');
    }
    const fq = sh.free_at_qty;
    if (!isObj(fq) || typeof fq.enabled !== 'boolean' || !isPosInt(fq.qty)) throw new Error('ladders: shipping.free_at_qty must be {enabled: bool, qty: int}');
    if (!Array.isArray(raw.rules)) throw new Error('ladders: rules must be an array ([] = none)');
    if (raw.rules.length) {
      const t = isObj(raw.rules[0]) ? String(raw.rules[0].type) : typeof raw.rules[0];
      throw new Error(`ladders: rule type '${t}' not implemented (cart-level rules are an extension point only)`);
    }
    const ui = raw.ui === undefined ? {} : raw.ui;
    if (!isObj(ui) || (ui.progress_line !== undefined && typeof ui.progress_line !== 'boolean')) throw new Error('ladders: ui.progress_line must be boolean');
    if (!isObj(raw.pools)) throw new Error('ladders: pools missing');
    const pools = {};
    for (const [key, p] of Object.entries(raw.pools)) {
      if (key !== 'gradient' && !/^[1-9]\d{0,5}$/.test(key)) throw new Error(`ladders: pool key '${key}' must be 'gradient' or a price in pence`);
      pools[key] = normalisePool(key, p, maxUnits);
    }
    if (!pools.gradient) throw new Error("ladders: pool 'gradient' missing (the Gradient Edit has no other price source)");
    let fromP = sh.free_threshold_pence, derivedFrom = null;
    if (sh.derive_threshold !== undefined && sh.derive_threshold !== null) {
      const d = sh.derive_threshold;
      if (!isObj(d) || typeof d.pool !== 'string' || !pools[d.pool] || !Number.isInteger(d.qty) || d.qty < 1 || d.qty > maxUnits) {
        throw new Error('ladders: shipping.derive_threshold must be {pool: <existing pool>, qty: 1..max_units}');
      }
      fromP = Math.min(fromP, pools[d.pool].totals[d.qty]);
      derivedFrom = Object.freeze({ pool: d.pool, qty: d.qty });
    }
    return {
      ok: true,
      table: Object.freeze({
        version: raw.version,
        maxUnits,
        freeShip: Object.freeze({ fromP, units: fq.enabled ? fq.qty : null, feeP: sh.below_threshold_fee_pence, derivedFrom }),
        rules: Object.freeze([]),
        progressLine: ui.progress_line === true,
        pools: Object.freeze(pools),
      }),
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// The deployed table: <project root>/ladders.json. Read with fs from process.cwd(), NOT import.meta /
// createRequire: Vercel compiles api/*.js to CommonJS (no "type": "module"), where import.meta is a
// load-time SyntaxError (preview 16f6c32: FUNCTION_INVOCATION_FAILED). vercel.json includeFiles puts the
// file in the checkout + stock bundles; locally npm test runs from the repo root.
// TEST-ONLY: under `node --test` (NODE_TEST_CONTEXT is set by the runner, never on Vercel) a test file may pin the
// default table to a fixture in tests/fixtures/ (tests/fixtures/use-live-table.mjs) so the pools-table tests keep
// proving the 23 Nov behaviour after ladders.json moves to M1. Any other path is ignored.
const TEST_TABLE = (() => {
  const f = process.env.NODE_TEST_CONTEXT ? process.env.KL_TEST_LADDERS_FILE : undefined;
  return typeof f === 'string' && /^tests\/fixtures\/ladders\.[A-Za-z0-9_.-]+\.json$/.test(f) ? f : null;
})();
const loaded = (() => {
  let raw;
  try { raw = JSON.parse(readFileSync(join(process.cwd(), TEST_TABLE || 'ladders.json'), 'utf8')); } catch (e) { return { ok: false, error: `ladders.json unreadable: ${e.message}` }; }
  return loadLadders(raw);
})();
export const LADDERS = loaded.ok ? loaded.table : null;
export const LADDERS_ERROR = loaded.ok ? null : loaded.error;
if (!loaded.ok) console.error('pricing: ladder table rejected, checkout fails closed:', LADDERS_ERROR);

// PREVIEW-ONLY tables (23 Nov 2026): ladders-preview/<name>.json, selectable with ?ladder=<name> (/api/stock) or
// body.ladder (/api/checkout) ONLY on a Vercel preview deployment (VERCEL_ENV = 'preview') or when
// KL_LADDER_PREVIEW = '1' (tests / local). In production the parameter is ignored: the default ladders.json is used.
export const PREVIEW_LADDERS = Object.freeze(['M1_mert_list']);
export const previewAllowed = (env = process.env) => env.VERCEL_ENV === 'preview' || env.KL_LADDER_PREVIEW === '1';
const previewCache = new Map();
/**
 * null = no (honoured) selection: use the default table. Otherwise { ok: true, name, table } or { ok: false, error }.
 * Never throws; same validator as the default table.
 */
export function previewLadders(name, env = process.env) {
  if (name === undefined || name === null || name === '') return null;
  if (!previewAllowed(env)) return null;
  const n = String(name);
  if (!PREVIEW_LADDERS.includes(n)) return { ok: false, error: `unknown preview ladder '${n.slice(0, 40)}'` };
  if (!previewCache.has(n)) {
    let r;
    try { r = loadLadders(JSON.parse(readFileSync(join(process.cwd(), 'ladders-preview', `${n}.json`), 'utf8'))); }
    catch (e) { r = { ok: false, error: `ladders-preview/${n}.json unreadable: ${e.message}` }; }
    previewCache.set(n, r.ok ? { ok: true, name: n, table: r.table } : { ok: false, error: r.error });
  }
  return previewCache.get(n);
}

const need = (table) => {
  if (!table) throw new Error(`ladder table invalid: ${LADDERS_ERROR || 'none'}`);
  return table;
};
const isGroups = (t) => t.mode === MODE_GROUPS;
const hasOwn = (o, k) => !!o && typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const anyFlat = (t) => isGroups(t) && !!t.flatGroups && Object.keys(t.flatGroups).length > 0;
/** true when group key k is an ENABLED flat group (K-069 rings) of a cart_qty_groups table. */
export const isFlatGroup = (k, table = LADDERS) => {
  const t = need(table);
  return isGroups(t) && hasOwn(t.flatGroups, k);
};
/** Single (unit) price in pence of group k: a ladder group's single, or a flat group's each; null = no such group. */
export function groupSingleP(k, table = LADDERS) {
  const t = need(table);
  if (!isGroups(t)) return null;
  if (hasOwn(t.groups, k)) return t.groups[k].single;
  if (hasOwn(t.flatGroups, k)) return t.flatGroups[k].each;
  return null;
}

/** Pool key of one unit in `table`: 'gradient', the price key, or null (no multi-buy). */
export function poolKey(u, table = LADDERS) {
  if (isGroups(need(table))) return groupKey(u, table);
  if (u.ladder) return 'gradient';
  const k = String(u.unitP);
  return Object.prototype.hasOwnProperty.call(need(table).pools, k) ? k : null;
}

/** mode cart_qty_groups: the group of one unit (Gradient -> gradient_group; else u.group), or null = cannot price. */
export function groupKey(u, table = LADDERS) {
  const t = need(table);
  if (!isGroups(t)) throw new Error('groupKey: table is not in cart_qty_groups mode');
  const k = u.ladder ? t.gradientGroup : u.group;
  return hasOwn(t.groups, k) || hasOwn(t.flatGroups, k) ? k : null;
}

/** mode cart_qty_groups: the group for a DB checkout line ({family, online_group?}); null = no group. */
export function lineGroup(line, table = LADDERS) {
  const t = need(table);
  if (!isGroups(t) || !line) return null;
  const own = typeof line.online_group === 'string' ? line.online_group : null; // future DB column (K-046)
  if (own !== null) return hasOwn(t.groups, own) || hasOwn(t.flatGroups, own) ? own : null;
  const f = typeof line.family === 'string' ? line.family : '';
  return Object.prototype.hasOwnProperty.call(t.familyGroups, f) ? t.familyGroups[f] : null;
}

/** Total (pence) for q units of one pool; q = 0 -> 0. Throws on an unknown pool or q above max_units. */
export function poolTotalP(key, q, table = LADDERS) {
  const t = need(table);
  if (isGroups(t)) throw new Error('poolTotalP: cart_qty_groups prices depend on the whole cart (use priceUnits)');
  if (q <= 0) return 0;
  const p = t.pools[key];
  if (!p) throw new Error(`no ladder pool '${key}'`);
  if (!Number.isInteger(q) || q > t.maxUnits) throw new Error(`pool '${key}': ${q} units above max_units ${t.maxUnits}`);
  return p.totals[q];
}

// Backward-compatible exports (same names and values as before 23 Nov 2026), now read from the table.
// A cart_qty_groups default table (M1 go-live) has no 'gradient' pool: these legacy names must not crash the module
// load (that would take /api/stock and /api/checkout down). UNIT = the Gradient group's single price; DENOMS = null.
const POOLS_DEFAULT = !!(LADDERS && !isGroups(LADDERS));
export const UNIT = !LADDERS ? null : POOLS_DEFAULT ? LADDERS.pools.gradient.single
  : (LADDERS.gradientGroup ? LADDERS.groups[LADDERS.gradientGroup].single : null);
export const FREE_SHIP_P = LADDERS ? LADDERS.freeShip.fromP : null;
export const FREE_SHIP_UNITS = LADDERS ? LADDERS.freeShip.units : null;
export const SHIP_FEE_P = LADDERS ? LADDERS.freeShip.feeP : null;
export const DENOMS = POOLS_DEFAULT
  ? Object.freeze([...LADDERS.pools.gradient.bundles, [1, LADDERS.pools.gradient.single]].sort((a, b) => b[0] - a[0]))
  : null;
/** Ladder total (pence) for q Gradient Edit units (cheapest combination + monotonic rule). */
export const bestPriceP = (q) => poolTotalP('gradient', q);
export const ladderTotalP = (q) => (q > 0 ? poolTotalP('gradient', q) : 0);

/**
 * Sets u.price (pence) and u.pool on every unit and returns the cart total (pence).
 * units: [{ ladder: boolean, unitP?: int }]. A non-ladder unit without a positive integer unitP throws:
 * the caller must never reach Stripe with a guessed price. So does an invalid/missing table.
 */
export function priceUnits(units, table = LADDERS) {
  const t = need(table);
  if (isGroups(t)) return priceGroupUnits(units, t);
  const byPool = new Map();
  let other = 0;
  for (const u of units) {
    if (!u.ladder && (!Number.isInteger(u.unitP) || u.unitP <= 0)) throw new Error('unpriced unit');
    const k = poolKey(u, t);
    u.pool = k;
    if (k === null) { u.price = u.unitP; other += u.unitP; continue; }
    if (!byPool.has(k)) byPool.set(k, []);
    byPool.get(k).push(u);
  }
  let total = other;
  for (const [k, list] of byPool) {
    const amount = poolTotalP(k, list.length, t);
    const base = Math.floor(amount / list.length);
    const rem = amount - base * list.length; // 0 .. n-1 leftover pennies, one each on the first `rem`
    list.forEach((u, i) => { u.price = base + (i < rem ? 1 : 0); });
    total += amount;
  }
  return total;
}

const NUM_PLURAL = { 2: 'twos', 3: 'threes', 4: 'fours', 5: 'fives', 6: 'sixes', 7: 'sevens', 8: 'eights', 9: 'nines', 10: 'tens' };
/**
 * mode cart_qty_groups: the flat groups (K-069 rings) in this bag below their min_qty. [] = fine (0 units, or >= min).
 * Each: { group, qty, min_qty, add, reason: '<unit_name>s_min_<min>' (e.g. 'rings_min_5'), message (English) }.
 * Units with no / an unknown group are skipped here (priceUnits refuses them).
 */
export function flatMinShortfall(units, table = LADDERS) {
  const t = need(table);
  if (!anyFlat(t)) return [];
  const qty = {};
  for (const u of units) { const k = groupKey(u, t); if (hasOwn(t.flatGroups, k)) qty[k] = (qty[k] || 0) + 1; }
  const out = [];
  for (const k of Object.keys(qty).sort()) {
    const f = t.flatGroups[k], q = qty[k];
    if (q >= f.minQty) continue;
    const add = f.minQty - q;
    out.push({
      group: k, qty: q, min_qty: f.minQty, add,
      reason: `${f.unitName}s_min_${f.minQty}`,
      message: `${f.label} are sold in ${NUM_PLURAL[f.minQty] || `${f.minQty}s`} or more: add ${add} more ${f.unitName}${add === 1 ? '' : 's'}`,
    });
  }
  return out;
}

/** true when k is an enabled flat group the display rule does not apply to (display_rule false, gift boxes). */
export function displayExempt(k, table = LADDERS) {
  const t = need(table);
  return anyFlat(t) && hasOwn(t.flatGroups, k) && t.flatGroups[k].displayRule === false;
}
/** true when the table has an enabled group with display_rule false (checkout then defers the display check). */
export const anyDisplayExempt = (table = LADDERS) => anyFlat(need(table)) && Object.values(table.flatGroups).some((f) => f.displayRule === false);

/** Add-on rule (gift boxes, K-181): add-on units (addon_only groups) may not outnumber the other units of the bag.
 *  Returns [] when fine, else one entry { reason: 'addon_max', qty, max, message }. units = priced units ({ladder, group}). */
export function addonExcess(units, table = LADDERS) {
  const t = need(table);
  if (!anyFlat(t)) return [];
  let add = 0, other = 0;
  for (const u of units) { const k = groupKey(u, t); if (k !== null && hasOwn(t.flatGroups, k) && t.flatGroups[k].addonOnly) add++; else other++; }
  if (add === 0 || add <= other) return [];
  return [{ reason: 'addon_max', qty: add, max: other,
    message: other ? `Gift boxes go with the items in your bag: at most ${other} box${other === 1 ? '' : 'es'} for ${other} item${other === 1 ? '' : 's'}` : 'Gift boxes can only be added to an order with other items' }];
}

/**
 * mode cart_qty_groups: n = the cart's LADDER units (every ladder group mixed; flat-group units, e.g. K-069 rings, are
 * NOT counted). n < tierFrom -> each ladder unit its group single; n >= tierFrom -> each its group tier_each. A flat-group
 * unit is always its `each`. Whole pence per unit, so no spreading is needed (line items sum exactly).
 * Sets u.pool = group, u.single = group single (flat: each), u.price. Throws on an ungrouped unit and (enforceMin) on a
 * flat group below its min_qty: the server never charges a bag that breaks a minimum.
 */
function priceGroupUnits(units, t, enforceMin = true) {
  if (units.length > t.maxUnits) throw new Error(`cart: ${units.length} units above max_units ${t.maxUnits}`);
  const keys = units.map((u) => {
    const k = groupKey(u, t);
    if (k === null) throw new Error(u.ladder ? 'gradient not sold under this table' : 'ungrouped unit');
    return k;
  });
  if (enforceMin) { const short = flatMinShortfall(units, t); if (short.length) throw new Error(short[0].reason); }
  const tier = keys.filter((k) => !hasOwn(t.flatGroups, k)).length >= t.tierFrom;
  let total = 0;
  for (const [i, u] of units.entries()) {
    const k = keys[i];
    if (hasOwn(t.flatGroups, k)) {
      const f = t.flatGroups[k];
      u.pool = k; u.single = f.each; u.price = f.each;
      total += u.price;
      continue;
    }
    const gr = t.groups[k];
    u.pool = k;
    u.single = gr.single;
    u.price = tier ? gr.tier_each : gr.single;
    total += u.price;
  }
  return total;
}

/** true when flat group k is left out of the free-delivery basis (counts_to_free_shipping false). */
const flatOutOfShip = (t, k) => hasOwn(t.flatGroups, k) && !t.flatGroups[k].countsShip;

/**
 * What free delivery is judged on, after total = priceUnits(units, table): { amountP, units }. Units of a flat group with
 * counts_to_free_shipping false are taken out of both; K-070 rings (true) stay in. No such group = { total, units.length }.
 */
export function shipBasis(units, total, table = LADDERS) {
  const t = need(table);
  if (!anyFlat(t)) return { amountP: total, units: units.length };
  let amountP = total, n = units.length;
  for (const u of units) if (flatOutOfShip(t, u.pool)) { amountP -= u.price; n--; }
  return { amountP, units: n };
}

export const freeShipping = (amountP, totalUnits, table = LADDERS) => {
  const f = need(table).freeShip;
  return (f.fromP !== null && amountP >= f.fromP) || (f.units !== null && totalUnits >= f.units);
};
/** Shipping charge (pence) for a priced bag: 0 when free, else the table's below-threshold fee. */
export const shippingFeeP = (amountP, totalUnits, table = LADDERS) =>
  (freeShipping(amountP, totalUnits, table) ? 0 : need(table).freeShip.feeP);

/**
 * EXTENSION POINT (not implemented): cart-level rules from the table's `rules` array, e.g. a 'spend £X, get y off'
 * basket discount ({type:'cart_discount', min_spend_pence, percent | amount_pence}). The loader only accepts
 * rules = [], so this is the identity today; it refuses to run with any rule so a future table can never be charged
 * by half-built code. Not called by /api/checkout in PR-1.
 */
export function applyCartRules(totalP, rules = (LADDERS ? LADDERS.rules : [])) {
  if (!Array.isArray(rules)) throw new Error('rules must be an array');
  if (rules.length) throw new Error('cart rules not implemented');
  return totalP;
}

const gbp = (p) => `£${(p / 100).toFixed(2)}`;

/**
 * Bag progress from the table: ONE function for both nudges (ladder step and free delivery).
 * units: [{ ladder, unitP }] in cart order; the last unit's pool = the pool the shopper touched last.
 * Returns
 *   next_tier:         { pool, qty, add, total_pence, each_pence|null, same_total } | null. The smallest `add` units
 *                      of the last-touched pool after which the average price per unit drops (exact integer
 *                      comparison). each_pence only when the total splits evenly (else null: never show a rounded
 *                      "each" the bag does not charge). same_total = the total does not rise ("still £x").
 *   best_unlocked:     true when the last-touched pool already has a multi-buy price and no further step lowers it.
 *   free_delivery_gap: null when delivery is already free, else { pence, units } still needed (units = null when
 *                      free_at_qty is off).
 *   lines:             English text, next tier first, then delivery; no %, no strike-through, no "save £x".
 * The page may show `lines` only when the table's ui.progress_line is true (default false: today's bag text).
 */
export function progress(units, table = LADDERS) {
  const t = need(table);
  if (isGroups(t)) return groupProgress(units, t);
  const priced = units.map((u) => ({ ladder: !!u.ladder, unitP: u.unitP }));
  const amount = priced.length ? priceUnits(priced, t) : 0;
  let next = null, bestUnlocked = false;
  const last = priced[priced.length - 1];
  if (last && last.pool !== null) {
    const k = last.pool;
    const q = priced.filter((u) => u.pool === k).length;
    const now = poolTotalP(k, q, t);
    for (let add = 1; q + add <= t.maxUnits; add++) {
      const tot = poolTotalP(k, q + add, t);
      if (tot * q < now * (q + add)) {
        const n = q + add;
        next = { pool: k, qty: n, add, total_pence: tot, each_pence: tot % n === 0 ? tot / n : null, same_total: tot === now };
        break;
      }
    }
    if (!next && now < q * t.pools[k].single) bestUnlocked = true;
  }
  const f = t.freeShip;
  const gap = freeShipping(amount, priced.length, t) ? null
    : { pence: f.fromP - amount, units: f.units === null ? null : f.units - priced.length };
  const lines = [];
  if (next) {
    const each = next.each_pence !== null ? ` (${gbp(next.each_pence)} each)` : '';
    lines.push(next.same_total ? `Add ${next.add} more, still ${gbp(next.total_pence)}${each}`
      : `Add ${next.add} more: ${next.qty} for ${gbp(next.total_pence)}${each}`);
  } else if (bestUnlocked) {
    lines.push('Best multi-buy price unlocked');
  }
  if (gap) lines.push(`Add ${gbp(gap.pence)} for free delivery`);
  return { amount_pence: amount, next_tier: next, best_unlocked: bestUnlocked, free_delivery_gap: gap, lines };
}

const copyUnits = (units) => units.map((u) => ({ ladder: !!u.ladder, unitP: u.unitP, group: u.group }));

/**
 * Discount of one group from its own prices, as a whole-number percentage, ONLY when it is exact and equals the table's
 * ui.percent_claim (owner-approved figure); else null (the page then shows no percentage). Integer arithmetic, no float.
 */
export function pctOff(gr, table = LADDERS) {
  const t = need(table);
  if (!isGroups(t) || !gr || t.percentClaim === null || t.percentClaim === undefined) return null;
  const num = (gr.single - gr.tier_each) * 100;
  if (num % gr.single !== 0) return null;
  const p = num / gr.single;
  return p === t.percentClaim ? p : null;
}
function groupsPctOff(groups, t) {
  if (!groups.length) return null;
  const ps = groups.map((g) => pctOff(g, t));
  return ps.every((p) => p !== null && p === ps[0]) ? ps[0] : null;
}

/**
 * mode cart_qty_groups: BOTH prices and the difference, for the cart (Mert, 23 Nov: "cart must show both prices and
 * the saving"). single_total = every unit at its group single; tier_total = every unit at its group tier price;
 * charged = what the bag costs now (single_total below the threshold, tier_total from it).
 * Unlock (Komuta rule, 23 Nov 2026: the figure comes from THIS cart, never a generic "cheapest 10"): to_unlock = units
 * still needed; unlock_group = the group IN THIS CART with the lowest tier_each (tie: alphabetical; a group that is not
 * in the cart is never assumed); unlock_total = tier_total + to_unlock x that tier_each = what the bag would cost at the
 * threshold. shipping_pence = delivery charged now; unlock_shipping_pence = delivery at the threshold;
 * unlock_lowers_total = unlock_total + unlock_shipping < charged + shipping (only then may the cart say "drops").
 * Wording of a "saving" line on the page is LEGAL-CHECK (CMA/DMCC reference price): numbers only here.
 */
export function cartSummary(units, table = LADDERS) {
  const t = need(table);
  if (!isGroups(t)) throw new Error('cartSummary: table is not in cart_qty_groups mode');
  const priced = copyUnits(units);
  // flat groups (K-069 rings): a bag below a minimum is still summarised (the cart shows it); checkout refuses it
  const charged = priced.length ? priceGroupUnits(priced, t, false) : 0;
  let singleTotal = 0, tierTotal = 0, flatTotal = 0, flatShipOutP = 0, flatShipInN = 0;
  const byGroup = {};
  for (const u of priced) {
    const flat = hasOwn(t.flatGroups, u.pool);
    const gr = flat ? { single: u.price, tier_each: u.price } : t.groups[u.pool];
    singleTotal += gr.single; tierTotal += gr.tier_each;
    if (flat) { flatTotal += u.price; if (flatOutOfShip(t, u.pool)) flatShipOutP += u.price; else flatShipInN++; }
    const b = byGroup[u.pool] || (byGroup[u.pool] = { group: u.pool, qty: 0, single: gr.single, tier_each: gr.tier_each, each_charged: u.price });
    b.qty++;
  }
  const n = priced.length;
  const groups = Object.values(byGroup).sort((a, b) => (a.group < b.group ? -1 : 1));
  const ladderGroups = groups.filter((g) => !hasOwn(t.flatGroups, g.group));
  const tierN = ladderGroups.reduce((s, g) => s + g.qty, 0); // = n with no flat group
  const toUnlock = tierN >= t.tierFrom ? 0 : t.tierFrom - tierN;
  let pad = null;
  for (const g of ladderGroups) if (!pad || g.tier_each < pad.tier_each) pad = g;
  const unlockTotal = toUnlock && pad ? tierTotal + toUnlock * pad.tier_each : null;
  const basis = shipBasis(priced, charged, t);
  const shipping = n ? shippingFeeP(basis.amountP, basis.units, t) : 0;
  // after unlocking: the 10 ladder units + the flat units that count toward free delivery (K-070 rings)
  const unlockShipping = unlockTotal === null ? null : shippingFeeP(unlockTotal - flatShipOutP, t.tierFrom + flatShipInN, t);
  // additive, flat tables only; ship_units = units free delivery is judged on (rings counted when counts_to_free_shipping)
  const flatInfo = anyFlat(t) ? { tier_units: tierN, ship_units: basis.units, flat_short: flatMinShortfall(priced, t) } : {};
  return {
    units: n,
    ...flatInfo,
    tier_from: t.tierFrom,
    tier_unlocked: tierN >= t.tierFrom,
    single_total_pence: singleTotal,
    tier_total_pence: tierTotal,
    charged_pence: charged,
    difference_pence: singleTotal - charged, // 0 below the threshold
    shipping_pence: shipping,
    to_unlock: toUnlock,
    unlock_group: toUnlock && pad ? pad.group : null,
    unlock_tier_each_pence: toUnlock && pad ? pad.tier_each : null,
    unlock_total_pence: unlockTotal,
    unlock_shipping_pence: unlockShipping,
    unlock_lowers_total: unlockTotal !== null && unlockTotal + unlockShipping < charged + shipping,
    pct_off: groupsPctOff(ladderGroups, t),
    groups,
  };
}

function groupProgress(units, t) {
  const s = cartSummary(units, t);
  const f = t.freeShip;
  // flat groups never count toward the 10+ price; toward free delivery only with counts_to_free_shipping (K-070 rings)
  const sb = { amountP: s.charged_pence, units: s.units };
  for (const g of s.groups) if (flatOutOfShip(t, g.group)) { sb.amountP -= g.qty * g.each_charged; sb.units -= g.qty; }
  const free = freeShipping(sb.amountP, sb.units, t);
  const gap = free ? null : {
    pence: f.fromP === null ? null : f.fromP - sb.amountP,
    units: f.units === null ? null : f.units - sb.units,
  };
  let next = null;
  if (s.to_unlock && s.unlock_total_pence !== null) {
    next = { pool: s.unlock_group, qty: t.tierFrom, add: s.to_unlock, total_pence: s.unlock_total_pence, each_pence: null, same_total: s.unlock_total_pence === s.charged_pence };
  }
  const bestUnlocked = s.tier_unlocked;
  const lines = (s.flat_short || []).map((x) => x.message); // K-069: "Rings are sold in fives or more: add 2 more rings"
  // "with free delivery" on the unlock line only when delivery turns free exactly AT the unlock; counted rings (K-070) can
  // make it free sooner (5 rings + 3 items: 2 more for free delivery, 7 more for the 10+ price) -> its own delivery line below
  const freeAtTier = s.unlock_shipping_pence === 0 && s.shipping_pence > 0 && !(gap && gap.units !== null && gap.units < s.to_unlock);
  // owner 25 Nov 2026 (free over £30 on the basket paid): a 10+ total below the threshold names its delivery charge
  const fd = freeAtTier ? ' with free delivery' : (s.unlock_shipping_pence > 0 ? ` + ${gbp(s.unlock_shipping_pence)} delivery` : '');
  // K-046 (23 Nov): "for x% off every item" only when every group in the cart is exactly the table's claimed percentage.
  const pctFor = s.pct_off !== null ? ` for ${s.pct_off}% off every item` : '';
  if (next && pctFor) {
    if (s.unlock_lowers_total) {
      lines.push(next.add === 1
        ? `Add 1 more${pctFor}: total drops to ${gbp(next.total_pence)}${fd}`
        : `Add ${next.add} more${pctFor}: your total becomes ${gbp(next.total_pence)}${fd}`);
    } else {
      lines.push(`Add ${next.add} more${pctFor} (from ${gbp(s.unlock_tier_each_pence)} each)${freeAtTier ? ' and free UK delivery' : ''}`);
    }
  } else if (next) {
    // Komuta rule (23 Nov): the figure is THIS cart at the threshold (cheapest group already in the cart). "drops" /
    // "becomes" only when that total (delivery included) is lower than the bag now; otherwise only name the unlock.
    if (s.unlock_lowers_total) {
      lines.push(next.add === 1
        ? `Add 1 more: total drops to ${gbp(next.total_pence)}${fd}`
        : `Add ${next.add} more: your total becomes ${gbp(next.total_pence)}${fd}`);
    } else {
      lines.push(`Add ${next.add} more to unlock ${t.tierFrom}+ prices (from ${gbp(s.unlock_tier_each_pence)} each)${freeAtTier ? ' and free UK delivery' : ''}`);
    }
  } else if (bestUnlocked) lines.push('Best multi-buy price unlocked');
  if (gap && !freeAtTier) {
    if (gap.pence !== null) lines.push(`Add ${gbp(gap.pence)} for free delivery`);
    else if (gap.units !== null) lines.push(`Add ${gap.units} more for free delivery`);
  }
  return { amount_pence: s.charged_pence, next_tier: next, best_unlocked: bestUnlocked, free_delivery_gap: gap, lines, summary: s };
}

/** The table as /api/stock serves it (`ladders`): additive, read-only, null when the table is invalid. */
export function publicLadders(table = LADDERS) {
  if (!table) return null;
  if (isGroups(table)) {
    // `flat_groups` (K-069 rings) is served ONLY when one is enabled: with R disabled this view is byte-identical to the
    // view of a table without flat_groups (tests/rings-group.test.mjs).
    const flat = anyFlat(table) ? {
      flat_groups: Object.fromEntries(Object.entries(table.flatGroups).map(([k, f]) => [k, {
        label: f.label, unit_name: f.unitName, each: f.each, min_qty: f.minQty, counts_to_tier: false, counts_to_free_shipping: f.countsShip, enabled: true,
        ...(f.addonOnly ? { addon_only: true, barcodes: [...f.barcodes] } : {}), ...(f.displayRule === false ? { display_rule: false } : {}),
      }])),
    } : {};
    return {
      version: table.version,
      mode: MODE_GROUPS,
      rule: { monotonic: false, monotonic_exception: MONOTONIC_EXCEPTION, rounding: RULE_ROUNDING, max_units: table.maxUnits },
      cart_qty_tier: { from: table.tierFrom, counts: 'all_units' },
      groups: Object.fromEntries(Object.entries(table.groups).map(([k, gr]) => [k, { label: gr.label, single: gr.single, tier_each: gr.tier_each }])),
      gradient_group: table.gradientGroup,
      family_groups: { ...table.familyGroups },
      shipping: {
        free_threshold_pence: table.freeShip.fromP,
        below_threshold_fee_pence: table.freeShip.feeP,
        free_at_qty: table.freeShip.units === null ? { enabled: false } : { enabled: true, qty: table.freeShip.units },
        derived_from: null,
      },
      rules: [],
      ui: { progress_line: table.progressLine, percent_claim: table.percentClaim },
      pools: {},
      ...flat,
    };
  }
  const pools = {};
  for (const [k, p] of Object.entries(table.pools)) {
    pools[k] = {
      single: p.single,
      bundles: Object.fromEntries(p.bundles.map(([q, c]) => [String(q), c])),
      tail: p.tails.map((x) => ({ from: x.from, each: x.each })),
      totals: [...p.totals], // totals[q] = what q units of this pool cost (q = 0..max_units), as charged
    };
  }
  return {
    version: table.version,
    rule: { monotonic: true, rounding: RULE_ROUNDING, max_units: table.maxUnits },
    shipping: {
      free_threshold_pence: table.freeShip.fromP,
      below_threshold_fee_pence: table.freeShip.feeP,
      free_at_qty: table.freeShip.units === null ? { enabled: false } : { enabled: true, qty: table.freeShip.units },
      derived_from: table.freeShip.derivedFrom,
    },
    rules: [],
    ui: { progress_line: table.progressLine },
    pools,
  };
}
