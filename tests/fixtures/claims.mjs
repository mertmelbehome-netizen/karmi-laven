// Customer wording allow-list (K&D 2 Dec 2026; REPLACED 23 Dec 2026, Komuta N4: "take 'glass' and 'crystal' out of every
// customer-facing material claim and name; use 'faceted bead'"). Why: Mert 23 Nov: the beads are plastic, not glass
// (OPERATING_MODEL section 9 says "faceted beads"); no supplier record says glass; K-279 asks Mert for the exact material.
// This replaces the 2 Dec requirement that these titles say "Glass Crystal".
//   - 'Lux' and 'diamond': banned everywhere (unchanged).
//   - 'glass' and 'crystal': banned in every customer wording (title, slug, chip, label, description, alt text, JSON-LD).
//   - 'acrylic' / 'plastic' stay unwritten until Mert answers K-279.
//   - the faceted-bead categories are named with the labels below (whole-string only).
//   - 'stone' / 'Natural Stone': only for a barcode on api/_catalog.js NATURAL_STONE_SKUS (written supplier record per SKU),
//     plus (owner 3 Dec 2026) the Double line's own label / chip below; Chip Necklaces keep a neutral name.
import { GRADIENT_PAGE_TYPE, FACETED_LINES, NATURAL_STONE_SKUS } from '../../api/_catalog.js'

export const FACETED_LABELS = Object.freeze(['Faceted Bead Bracelets', 'Faceted Bead Necklaces'])
export const FACETED_SHORTS = Object.freeze(['Faceted Beads'])   // phone chip (plain 'Faceted' only if this does not fit at 375 px)
// owner 3 Dec 2026 ('double stretch dogaltas olsun ismi'): the Double line label / chip may say Natural Stone, exactly these words
export const STONE_LABELS = Object.freeze(['Natural Stone', 'Natural Stone Bracelets'])
export const STONE_SHORTS = Object.freeze(['Stone'])
// the SF_SUBS / block keys allowed to carry a Stone label
export const STONE_KEYS = Object.freeze({ bracelets: ['double'] })
// the SF_SUBS keys allowed to carry a Faceted Bead label (tab -> keys)
export const FACETED_KEYS = Object.freeze({ bracelets: ['colour'], necklaces: ['crystal'] })   // keys (= URLs) unchanged
export const NEVER = /\blux\b|diamond/i
export const STONE = /\bstone\b/i
export const MATERIAL_BAD = /gemstone|genuine|natural crystal|quartz|swarovski|\blead\b|real crystal|crystal glass|\bk9\b|glass|crystal|acrylic|plastic/i

/** a product line / Gradient DB type whose pieces are titled "Faceted Bead ..." (page has the material line "Faceted beads") */
export function isFacetedLine(line) {
  return FACETED_LINES.includes(line) || Object.prototype.hasOwnProperty.call(GRADIENT_PAGE_TYPE, line)
}

/**
 * true when s keeps the wording rules. opts.barcode: the product, for the NATURAL_STONE_SKUS list. A whole string equal to
 * a Faceted Bead label / chip is allowed (labels are checked by key in tests/claims.test.mjs). 'glass' / 'crystal' never.
 */
export function wordingOk(s, opts = {}) {
  const t = String(s == null ? '' : s).trim()
  if (NEVER.test(t) || MATERIAL_BAD.test(t)) return false
  if (STONE_LABELS.includes(t) || STONE_SHORTS.includes(t)) return true   // owner 3 Dec 2026: whole-string label / chip only
  if (STONE.test(t) && !(opts.barcode != null && NATURAL_STONE_SKUS.includes(String(opts.barcode)))) return false
  return true
}

/** a chip row's markup: the Faceted Bead labels / chips removed as whole element texts, then the tags; the rest must keep the rules */
export function rowWordingOk(html) {
  let t = String(html)
  // a chip's own text node: '>Label<' (phone / desktop spans) or '>Label <span class="n">' (count after a space)
  for (const l of FACETED_LABELS.concat(FACETED_SHORTS, STONE_LABELS, STONE_SHORTS)) t = t.split('>' + l + '<').join('><').split('>' + l + ' <').join('> <')
  return wordingOk(t.replace(/<[^>]*>/g, ' '))
}
