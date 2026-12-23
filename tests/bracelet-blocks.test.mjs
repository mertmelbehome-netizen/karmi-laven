// Bracelet blocks (Komuta 27 Nov, owner: 'kategori butonları kötü; bileklikleri gerekiyorsa üst başlıkta ayır'; option A
// + C on desktop). 2 Dec 2026 (owner): the Bracelets row = All + 5 photo chips (Stretch | Charm | Crystal | Bangle |
// Sparkle; Crystal = the Gradient Edit, Classic + Cobra merged into ONE group). Owner 3 Dec 2026: the group is 'Crystal
// Bracelets' (no 'Glass') and the Double line is its own 6th block 'Natural Stone' (phone 'Stone'): All + 6 = 7 chips; one line at
// 375 / 390 px; a block's cards grouped by line under small headings (none above the first cards on phones, V-01);
// desktop shows the open block's lines in a 2nd row. Labels and block -> lines live in ONE constant (SF_BLOCKS).
// Pure functions run as-is from js/storefront.js (KL-SF-CORE); the DOM / css wiring is pinned on its source lines.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const HTML = read('../index.html')
const SF = read('../js/storefront.js')
const CSS = read('../css/storefront.css')
const CORE = SF.match(/\/\*KL-SF-CORE-START\*\/([\s\S]*?)\/\*KL-SF-CORE-END\*\//)[1]
const core = new Function(`${CORE}; return { SF_SUBS, SF_BLOCKS, SF_ALIAS, SF_GRAD_MAX, sfBlock, sfBlockOf, sfSubOf, sfInSub, sfParseHash, sfHash, sfVisibleSubs, sfVisibleBlocks, sfBlockButtons, sfLineButtons, sfBlockRows, sfTabPick, sfGradCap };`)()
const CARDS = JSON.parse(read('../data/cards.json')).cards
const DATA = JSON.parse(HTML.match(/const DATA=(\[[\s\S]*?\]), PRICE=/)[1])
const ON_SALE = ['1266', '1267', '1268', '1269', '1271', '1272', '1302', '1310']   // live 26 Nov (as tests/gradient-in-bracelets)
const gsub = () => ['colour']   // = storefront gradSubs (Classic + Cobra = one group, 2 Dec 2026)
const B = core.SF_BLOCKS.bracelets
const famIt = CARDS.filter((c) => c.tab === 'bracelets').map((c) => ({ line: c.line, ok: true }))
const gradIt = DATA.filter((d) => ['Lux Bracelet', 'Lux Cobra Bracelet'].includes(d.type)).map((d) => ({ line: d.type, ok: ON_SALE.includes(d.barcode), sub: gsub(d.type) }))

test('one constant: All | Stretch | Stone | Charm | Crystal | Bangle | Sparkle; every bracelet line in exactly one block', () => {
  // owner 3 Dec 2026: Double = its own block 'Natural Stone' / 'Stone'; Stretch holds the stretch line only; Crystal Bracelets / 'Crystal'
  assert.deepEqual(B.map((b) => b.k), ['stretch-all', 'double', 'charm', 'colour', 'bangle', 'sparkle'])
  assert.deepEqual(B.map((b) => b.short), ['Stretch', 'Stone', 'Charm', 'Faceted Beads', 'Bangle', 'Sparkle'])
  assert.deepEqual(B.map((b) => b.label), ['Stretch', 'Natural Stone', 'Charm', 'Faceted Bead Bracelets', 'Bangle', 'Sparkle'])
  assert.deepEqual(B.map((b) => b.subs), [['stretch'], ['double'], ['charm'], ['colour'], ['bangle'], ['sparkle']])
  const lineKeys = core.SF_SUBS.bracelets.map((x) => x.k)
  assert.ok(!lineKeys.includes('colour-classic') && !lineKeys.includes('colour-cobra'), 'Classic / Cobra lines retired (one group)')
  for (const k of lineKeys) {
    const n = B.filter((b) => b.subs.includes(k)).length
    assert.equal(n, 1, k + ' sits in one block')
  }
  for (const b of B) for (const s of b.subs) assert.ok(lineKeys.includes(s), s + ' is a SF_SUBS line')
  // a block key equals a line key only for a one-line block (= that line: '#bracelets-charm' keeps its meaning)
  for (const b of B) assert.ok(!lineKeys.includes(b.k) || (b.subs.length === 1 && b.subs[0] === b.k), b.k)
  // every bracelet card's line lands in a block (nothing only under All)
  for (const c of CARDS.filter((x) => x.tab === 'bracelets')) assert.ok(core.sfBlockOf('bracelets', core.sfSubOf('bracelets', c.line)), c.barcode + ' ' + c.line)
  // a rename = one place: the labels live in storefront.js (SF_BLOCKS row), never copied into index.html
  const row = SF.match(/var SF_BLOCKS = \{[\s\S]*?\n {2}\};/)[0]
  for (const l of new Set(B.flatMap((b) => [b.label, b.short]))) {
    assert.ok(row.includes("'" + l + "'"), l + ' in the SF_BLOCKS row')
    assert.ok(!HTML.includes("'" + l + "'"), l + ' not repeated in index.html')
  }
  // the Crystal panel title = the 'colour' line label (one name for the group, SF_SUBS + SF_BLOCKS)
  assert.equal(core.SF_SUBS.bracelets.find((x) => x.k === 'colour').label, core.sfBlock('bracelets', 'colour').label)
  // D-002 + the K-08 wording rules: no 'gradient' near prices; 'crystal' only as the glass-crystal group's label / phone chip
  // (allow-listed in tests/fixtures/claims.mjs); never Lux / diamond / steel; stone / natural only as the Double block's
  // own 'Natural Stone' / 'Stone' (owner 3 Dec 2026)
  for (const b of B) for (const l of [b.label, b.short]) {
    assert.doesNotMatch(l, /gradient|beaded|\blux\b|diamond|steel/i, l)
    assert.doesNotMatch(l, /glass|crystal/i, l)
    if (/faceted/i.test(l)) assert.ok(b.k === 'colour' && ['Faceted Bead Bracelets', 'Faceted Beads'].includes(l), l)
    if (/stone|natural/i.test(l)) assert.ok(b.k === 'double' && ['Natural Stone', 'Stone'].includes(l), l)
  }
  assert.ok(!core.SF_BLOCKS.necklaces && !core.SF_BLOCKS.rings, 'blocks: Bracelets only')
})

test('hashes: new block links round-trip; every old link lands sensibly; colour = the Crystal (Gradient Edit) view', () => {
  assert.deepEqual(core.sfParseHash('#bracelets-stretch-all'), { tab: 'bracelets', sub: 'stretch-all' })
  assert.equal(core.sfHash('bracelets', 'stretch-all'), '#bracelets-stretch-all')
  for (const b of B.filter((x) => x.k !== 'colour')) assert.deepEqual(core.sfParseHash(core.sfHash('bracelets', b.k)), { tab: 'bracelets', sub: b.k })
  // the retired Bangle & Sparkle block (27 Nov - 2 Dec): its old links land on Bracelets > All (both lines are there)
  assert.deepEqual(core.sfParseHash('#bracelets-bangle-sparkle'), { tab: 'bracelets', sub: 'all' })
  assert.deepEqual(core.SF_ALIAS, { bracelets: { 'bangle-sparkle': 'all' } })
  assert.equal(core.sfHash('bracelets', core.sfParseHash('#bracelets-bangle-sparkle').sub), '#bracelets', 'written back as #bracelets')
  // old: '#bracelets-stretch' = the Stretch Bracelet line ONLY (not the block); its block chip shows selected
  assert.deepEqual(core.sfParseHash('#bracelets-stretch'), { tab: 'bracelets', sub: 'stretch' })
  assert.equal(core.sfBlockOf('bracelets', 'stretch').k, 'stretch-all')
  assert.equal(core.sfInSub('bracelets', { line: 'Stretch Charm Bracelet' }, 'stretch'), false)
  assert.equal(core.sfInSub('bracelets', { line: 'Stretch Charm Bracelet' }, 'stretch-all'), false, 'Charm is its own chip (2 Dec 2026)')
  assert.equal(core.sfInSub('bracelets', { line: 'Stretch Double Bracelet' }, 'stretch-all'), false, 'Double is its own chip (owner 3 Dec 2026)')
  assert.equal(core.sfInSub('bracelets', { line: 'Stretch Double Bracelet' }, 'double'), true)
  assert.equal(core.sfInSub('bracelets', { line: 'Stretch Charm Bracelet' }, 'charm'), true, 'a one-line block = its line (no recursion)')
  for (const [h, sub, blk] of [['#bracelets-charm', 'charm', 'charm'], ['#bracelets-double', 'double', 'double'],
    ['#bracelets-bangle', 'bangle', 'bangle'], ['#bracelets-sparkle', 'sparkle', 'sparkle']]) {
    assert.deepEqual(core.sfParseHash(h), { tab: 'bracelets', sub }, h)
    assert.equal(core.sfHash('bracelets', sub), h, h + ' written back unchanged')
    assert.equal(core.sfBlockOf('bracelets', sub).k, blk, h)
  }
  // Classic + Cobra merged (2 Dec 2026): every old style link lands on the whole Crystal group, written back as '#bracelets-colour'
  for (const h of ['#bracelets-colour', '#bracelets-colour-cobra', '#bracelets-colour-classic', '#gradient', '#gradient-cobra',
    '#gradient-classic', '#bracelets-beaded']) {
    assert.deepEqual(core.sfParseHash(h), { tab: 'gradient', sub: 'all' }, h)
    assert.equal(core.sfHash('gradient', 'all'), '#bracelets-colour', h)
  }
  assert.deepEqual(core.sfParseHash('#bracelets'), { tab: 'bracelets', sub: 'all' })
  assert.deepEqual(core.sfParseHash('#bracelets-stretch-nope'), { tab: 'bracelets', sub: 'all' })
  // the Crystal block chip goes through setTab's Gradient guard (sfIsGradSub('colour')), so the #grid / gall logic is unchanged
  assert.match(SF, /if \(t === 'bracelets' && s && sfIsGradSub\(s\)\) \{ t = 'gradient'; s = sfGradSub\(s\); \}/)
  assert.match(SF, /function sfGradSub\(s\) \{ return 'all'; \}/, 'no Classic / Cobra filter left')
  assert.match(SF, /gall = tab === 'bracelets' && sub\.bracelets === 'all'/)
})

test('Crystal group: up to 20 pieces on sale (client side, once live stock is known); sold-out rows kept after them', () => {
  assert.equal(core.SF_GRAD_MAX, 20)
  const list = Array.from({ length: 30 }, (_, i) => ({ bc: i, on: i % 3 !== 0 }))   // 20 on sale, 10 sold out
  const more = list.concat(Array.from({ length: 6 }, (_, i) => ({ bc: 100 + i, on: true })))   // 26 on sale
  const ok = (d) => d.on
  assert.equal(core.sfGradCap(more, ok, true).filter(ok).length, 20)
  assert.deepEqual(core.sfGradCap(more, ok, true).filter(ok).map((d) => d.bc), more.filter(ok).slice(0, 20).map((d) => d.bc), 'catalogue order kept')
  assert.equal(core.sfGradCap(more, ok, true).filter((d) => !ok(d)).length, 10, 'sold-out rows stay (sold-out shelf rules decide)')
  assert.equal(core.sfGradCap(more, ok, false), more, 'before stock is known: untouched (nothing hidden on a guess)')
  assert.equal(core.sfGradCap(list, ok, true).filter(ok).length, 20)
  assert.equal(core.sfGradCap(more, ok, true, 3).filter(ok).length, 3)
  assert.equal(core.sfGradCap(null, ok, true), null)
  assert.match(SF, /list = sfGradCap\(list, function \(d\) \{ return gradOk\(d\.barcode\); \}, !!\(window\.klStockReady && window\.klStockReady\(\)\)\);/)
})

test('block counts = the union of their lines; All = every piece on sale; the from-price pick follows the block', () => {
  const items = famIt.concat(gradIt)
  const v = core.sfVisibleBlocks('bracelets', items), by = Object.fromEntries(v.map((x) => [x.k, x]))
  const line = Object.fromEntries(core.sfVisibleSubs('bracelets', items).map((x) => [x.k, x.n]))
  assert.deepEqual(v.map((x) => x.k), ['all', 'stretch-all', 'double', 'charm', 'colour', 'bangle', 'sparkle'])
  assert.equal(by['stretch-all'].n, line.stretch || 0); assert.equal(by.double.n, line.double)   // owner 3 Dec 2026: two blocks
  assert.equal(by.charm.n, line.charm); assert.equal(by.bangle.n, line.bangle); assert.equal(by.sparkle.n, line.sparkle)
  assert.equal(by.colour.n, 8); assert.deepEqual(by.colour.subs.map((s) => s.k + ':' + s.n), ['colour:8'], 'one group, no Classic / Cobra split')
  assert.equal(by.all.n, famIt.length + 8)
  assert.equal(B.reduce((a, b) => a + by[b.k].n, 0), by.all.n, 'every piece on sale sits in one block')
  assert.deepEqual(by['stretch-all'].subs.map((s) => s.label), ['Stretch Bracelets'])
  assert.deepEqual(by.double.subs.map((s) => s.label), ['Natural Stone Bracelets'])
  // sfTabPick (hero / sticky 'from' price): a block = the union of its lines' picks
  const rows = CARDS.filter((c) => c.tab === 'bracelets').map((c) => ({ bc: c.barcode, tab: 'bracelets', line: c.line, ok: true }))
    .concat(DATA.map((d) => ({ bc: d.barcode, tab: 'bracelets', line: d.type, sub: gsub(d.type), ok: ON_SALE.includes(d.barcode) })))
  for (const b of B) {
    const u = b.subs.flatMap((s) => core.sfTabPick('bracelets', s, rows))
    assert.deepEqual(core.sfTabPick('bracelets', b.k, rows).sort(), [...new Set(u)].sort(), b.k)
  }
  assert.deepEqual(core.sfTabPick('bracelets', 'stretch-all', rows).filter((bc) => ON_SALE.includes(bc)), [], 'no Gradient piece in Stretch')
  assert.deepEqual(core.sfTabPick('bracelets', 'colour', rows).filter((bc) => ON_SALE.includes(bc)).sort(), [...ON_SALE].sort(), 'Crystal = every Gradient piece on sale')
})

test('a block with nothing on sale is hidden (K-01), its empty lines too; fewer than 2 blocks = no row', () => {
  const it = (line, ok = true) => ({ line, ok })
  const v = core.sfVisibleBlocks('bracelets', [it('Stretch Bracelet'), it('Bangle'), it('Sparkle Line', false), it('Stretch Double Bracelet', false)])
  assert.deepEqual(v.map((x) => x.k + ':' + x.n), ['all:2', 'stretch-all:1', 'bangle:1'], 'Charm / Crystal / Sparkle hidden (nothing on sale)')
  assert.deepEqual(v[1].subs.map((s) => s.k), ['stretch'], 'Double hidden inside the block')
  assert.deepEqual(core.sfVisibleBlocks('bracelets', [it('Bangle'), it('Bangle'), it('Stretch Bracelet', false)]), [], 'one block on sale = no row')
  assert.deepEqual(core.sfVisibleBlocks('bracelets', []), [])
  assert.deepEqual(core.sfVisibleBlocks('rings', [it('Charm Ring')]), [], 'no blocks outside Bracelets')
  // renderSubs: the Bracelets row is the block row; a sub not shown falls back to All; the line row needs >= 2 lines
  assert.match(SF, /var vb = SF_BLOCKS\[t\] \? sfVisibleBlocks\(t, items\) : null;/)
  assert.match(SF, /if \(keys\.indexOf\(sub\[t\]\) < 0\) sub\[t\] = 'all';/)
  assert.match(SF, /var show = !row\.hidden && !!bx && bx\.subs\.length >= 2;/)
})

test('grid: a block groups its cards by line under small .kl-gh headings, never one above the first cards on phones', () => {
  const x = (line, id) => ({ c: { line, id }, s: 'sellable' })
  const list = [x('Stretch Double Bracelet', 1), x('Stretch Bracelet', 2), x('Cube Bead Stretch Bracelet', 3), x('Stretch Double Bracelet', 4)]
  const r = core.sfBlockRows('bracelets', 'stretch-all', list)
  // owner 3 Dec 2026: every Bracelets block is now ONE line (Double split out of Stretch), so no heading shows in any of them;
  // the heading logic stays in sfBlockRows for a multi-line block
  assert.deepEqual(r.map((y) => y.h ? 'h:' + y.h + (y.first ? '*' : '') : y.x.c.id), [2, 3], 'Stretch block: the stretch line only, no heading')
  assert.deepEqual(core.sfBlockRows('bracelets', 'double', list).map((y) => y.h ? 'h:' + y.h : y.x.c.id), [1, 4], 'Natural Stone block = the Double line, no heading')
  for (const b of B) assert.equal(b.subs.length, 1, b.k + ' one line: no block heading shows')
  assert.deepEqual(core.sfBlockRows('bracelets', 'stretch-all', [x('Stretch Bracelet', 1)]).map((y) => y.h || y.x.c.id), [1], 'one group = no heading')
  assert.deepEqual(core.sfBlockRows('bracelets', 'charm', [x('Stretch Charm Bracelet', 1), x('Stretch Charm Bracelet', 2)]).map((y) => y.h || y.x.c.id), [1, 2], 'a one-line block = no heading')
  assert.deepEqual(core.sfBlockRows('bracelets', 'bangle', [x('Bangle', 1)]).map((y) => y.h || y.x.c.id), [1], 'a line = no heading')
  assert.deepEqual(core.sfBlockRows('bracelets', 'all', list).map((y) => y.x.c.id), [1, 2, 3, 4], 'All: as before')
  assert.match(SF, /g\.innerHTML = sfBlockRows\(tab, sk, list\)\.map\(function \(r\) \{ return r\.h \? '<h3 class="kl-gh' \+ \(r\.first \? ' kl-gh0' : ''\) \+ '">'/)
  assert.match(SF, /sk === 'all' \|\| sfInSub\(tab, \{ line: c\.line \}, sk\)/)
  const phone = CSS.match(/@media\(max-width:620px\)\{([\s\S]*?)\n\}/)[1]
  assert.match(phone, /\.kl-fam \.grid > \.kl-gh\.kl-gh0\{display:none\}/)
  assert.match(CSS, /\.kl-fam \.grid > \.kl-gh\{grid-column:1\/-1;/, 'the Gifts heading style, reused')
})

test('markup: block row + desktop line row, role=tab, short label on phones, the Bracelet styles tablist kept', () => {
  const h = core.sfBlockButtons('bracelets', 'klFamGrid')
  assert.equal((h.match(/role="tab"/g) || []).length, 1 + B.length)
  assert.match(h, /id="klblk-bracelets-all"[^>]*data-sub="all"[^>]*aria-selected="true" tabindex="0"/)
  assert.match(h, /id="klblk-bracelets-stretch-all"[^>]*data-sub="stretch-all" aria-controls="klFamGrid" aria-selected="false" tabindex="-1"/)
  assert.match(h, /<span class="kl-bl">Faceted Bead Bracelets<\/span><span class="kl-bs">Faceted Beads<\/span>/)
  assert.match(h, /<span class="kl-bl">Natural Stone<\/span><span class="kl-bs">Stone<\/span>/, 'owner 3 Dec 2026')
  for (const s of ['Stretch', 'Charm', 'Bangle', 'Sparkle']) assert.ok(h.includes('<span class="kl-bt">' + s + ' <span class="n"></span></span>'), s)
  const l = core.sfLineButtons('bracelets', 'klFamGrid')
  assert.equal((l.match(/role="tab"/g) || []).length, B.reduce((a, b) => a + 1 + b.subs.length, 0))
  assert.match(l, /id="klline-bracelets-stretch-all"[^>]*data-sub="stretch-all" data-block="stretch-all"[^>]*hidden>All /)
  assert.match(l, /id="klsub-bracelets-double"[^>]*data-sub="double" data-block="double"/, 'owner 3 Dec 2026: Double is its own block')
  assert.doesNotMatch(l, /colour-(classic|cobra)/, 'no Classic / Cobra line chips any more')
  assert.match(SF, /id="klBSubs" role="tablist" aria-label="Bracelet styles" hidden>' \+ sfBlockButtons\('bracelets', 'klFamGrid'\)/)
  assert.match(SF, /id="klBLines" data-lines="bracelets" role="tablist" aria-label="Bracelet types" hidden>' \+ sfLineButtons\('bracelets', 'klFamGrid'\)/)
  assert.match(SF, /var bsr = \$\('#klBSubs'\), blr = \$\('#klBLines'\); if \(bsr\) bsr\.hidden = true; if \(blr\) blr\.hidden = true;/, 'both rows off outside Bracelets')
})

test('photo chips: every Bracelets block has its own mini photo (< 15 KB); All and the desktop line row stay text', () => {
  const mini = SF.match(/var SF_MINI = (\{[\s\S]*?\});/)[1]
  for (const b of B) {
    const f = mini.match(new RegExp("'?" + b.k + "'?: '([a-z-]+)'"))
    assert.ok(f, b.k + ' has a mini')
    const buf = readFileSync(new URL('../img/mini/' + f[1] + '.jpg', import.meta.url))
    assert.ok(buf.length < 15000, f[1] + ' under 15 KB')
  }
  assert.ok(!/\ball:/.test(mini), 'All has no photo')
  assert.match(SF, /im\.src = '\/img\/mini\/' \+ m\[k\] \+ '\.jpg'/)
  assert.match(SF, /data-block/, 'the desktop line row (data-block buttons) is skipped')
})

test('phone (<= 620 px): ONE row, no sideways scroll, every label fits its button at 375 and 390 px; desktop wraps', () => {
  const phone = CSS.match(/@media\(max-width:620px\)\{([\s\S]*?)\n\}/)[1]
  const btn = phone.match(/html\.kl-v2 #klBSubs \.kl-sub\{([^}]*)\}/)[1]
  assert.match(btn, /flex:1 1 0;/); assert.match(btn, /min-width:0;/); assert.match(btn, /white-space:normal;/)
  assert.match(phone, /html\.kl-v2 #klBSubs\{flex-wrap:nowrap; overflow:visible; gap:2px; align-items:flex-start\}/)
  assert.match(phone, /html\.kl-v2 #klBLines\{display:none !important\}/, 'no 2nd row on phones (V-01)')
  assert.match(phone, /\.kl-sub \.kl-bl\{display:none\}/); assert.match(phone, /\.kl-sub \.kl-bs\{display:inline\}/)
  assert.match(CSS, /html\.kl-v2 #klBSubs, html\.kl-v2 #klBLines\{flex-wrap:wrap; overflow:visible\}/, 'desktop: wraps, never scrolls')
  assert.match(CSS, /html\.kl-v2 #klBSubs, html\.kl-v2 #klRSubs\{margin:0 -16px 8px; padding:0 16px\}/, 'phone gutter 16 px (row width = screen - 32)')
  assert.match(CSS, /\.kl-sub\{[^}]*min-height:44px/)
  // the photo chips' phone padding (4px 2px) and a mini that shrinks with the button (max 56 px)
  const mp = CSS.match(/html\.kl-v2 #klBSubs \.kl-sub\.kl-hasmini, html\.kl-v2 #klNSubs \.kl-sub\.kl-hasmini\{padding:(\d+)px (\d+);/)
  assert.ok(mp, 'phone mini-chip padding')
  assert.match(CSS, /html\.kl-v2 #klBSubs \.kl-sub\.kl-hasmini \.kl-mini\{width:100%; max-width:56px; height:auto; aspect-ratio:1\}/)
  // the width sum: 7 equal buttons (All + 6, owner 3 Dec 2026); text box = (screen - 32 - 6 gaps) / 7 - 2x side padding - 2x1 border.
  // EM 0.5 = Jost's measured average (2 Dec 2026 Playwright at 375 px: every chip scrollWidth = clientWidth, page scroll 0;
  // C:\tmp\chips_375.png). The old 0.6 margin assumed a 4-button row; 6 photo chips at 13 px need the real metric.
  const px = Number(btn.match(/font-size:(\d+)px/)[1]), pad = Number(mp[2]), gap = Number(phone.match(/#klBSubs\{[^}]*gap:(\d+)px/)[1])
  // 3 Dec 2026 (7 chips): widest word 'Sparkle' measured 43.2 px at 13 px Jost = 0.475 em, so 0.48 is the real metric.
  const EM = 0.48
  const w = (s) => s.length * EM * px
  for (const screen of [375, 390]) {
    const box = (screen - 32 - 6 * gap) / 7 - 2 * pad - 2
    for (const b of [{ short: 'All' }].concat(B)) {
      for (const wd of (b.short + ' 199').split(' ')) assert.ok(w(wd) <= box, `${screen}: '${wd}' wider than ${box.toFixed(1)} px (it would be cut)`)
    }
  }
  assert.equal(1 + B.length, 7, 'seven chips in the row (All + 6)')
  assert.ok(px >= 13, 'site type scale minimum 13 px')
})
