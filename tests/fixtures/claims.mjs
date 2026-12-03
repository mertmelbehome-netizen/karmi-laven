// Customer wording allow-list (K&D 2 Dec 2026, quality-audit 2026-12-02_karmi_category_claims_check; owner category
// names 2 Dec 2026). Replaces the blanket "never crystal / stone" bans of 23-27 Nov for the surfaces that now carry the
// three glass-crystal categories:
//   - 'Lux' and 'diamond': banned everywhere (unchanged).
//   - 'crystal': ONLY (a) as one of the Crystal category labels below (or the phone chip 'Crystal'), or (b) as "glass
//     crystal" in a text of a glass-crystal line (Gradient Edit + Bead Necklace: product title / material line). Never
//     genuine / natural / quartz / Swarovski / lead / real crystal.
//   - 'stone' / 'Natural Stone': only for a barcode on api/_catalog.js NATURAL_STONE_SKUS (written supplier record per SKU),
//     plus (owner 3 Dec 2026) the Double line's own label / chip below; Chip Necklaces keep a neutral name.
import { GRADIENT_PAGE_TYPE, GLASS_CRYSTAL_LINES, NATURAL_STONE_SKUS } from '../../api/_catalog.js'

// 2 Dec 2026 (owner + Komuta): the Gradient Edit's Classic + Cobra are ONE group (the retired 'Crystal Colour-Fade Bracelets' /
// 'Crystal Cobra Bracelets' are no longer labels anywhere); owner 3 Dec 2026: its label is 'Crystal Bracelets' (no 'Glass')
export const CRYSTAL_LABELS = Object.freeze(['Crystal Bracelets', 'Glass Crystal Bead Necklaces'])
export const CRYSTAL_SHORTS = Object.freeze(['Glass Crystal', 'Crystal'])   // phone chips: Glass Crystal Bead Necklaces ('Glass Crystal'), Crystal Bracelets ('Crystal')
// owner 3 Dec 2026 ('double stretch dogaltas olsun ismi'): the Double line label / chip may say Natural Stone, exactly these words
export const STONE_LABELS = Object.freeze(['Natural Stone', 'Natural Stone Bracelets'])
export const STONE_SHORTS = Object.freeze(['Stone'])
// the SF_SUBS / block keys allowed to carry a Stone label
export const STONE_KEYS = Object.freeze({ bracelets: ['double'] })
// the SF_SUBS keys allowed to carry a Crystal label (tab -> keys)
export const CRYSTAL_KEYS = Object.freeze({ bracelets: ['colour'], necklaces: ['drop'] })
export const NEVER = /\blux\b|diamond/i
export const STONE = /\bstone\b/i
export const MATERIAL_BAD = /gemstone|genuine|natural crystal|quartz|swarovski|\blead\b|real crystal|crystal glass|\bk9\b/i

/** a product line / Gradient DB type whose pieces are glass crystal (title says "Glass Crystal", page has the material line) */
export function isCrystalLine(line) {
  return GLASS_CRYSTAL_LINES.includes(line) || Object.prototype.hasOwnProperty.call(GRADIENT_PAGE_TYPE, line)
}

/**
 * true when s keeps the wording rules. opts.crystalLine: s belongs to a glass-crystal line (then "glass crystal" is
 * allowed); opts.barcode: the product, for the NATURAL_STONE_SKUS list. A whole string equal to a Crystal label / chip is
 * allowed (labels are checked by key in tests/claims.test.mjs).
 */
export function wordingOk(s, opts = {}) {
  const t = String(s == null ? '' : s).trim()
  if (NEVER.test(t) || MATERIAL_BAD.test(t)) return false
  if (STONE_LABELS.includes(t) || STONE_SHORTS.includes(t)) return true   // owner 3 Dec 2026: whole-string label / chip only
  if (STONE.test(t) && !(opts.barcode != null && NATURAL_STONE_SKUS.includes(String(opts.barcode)))) return false
  if (CRYSTAL_LABELS.includes(t) || CRYSTAL_SHORTS.includes(t)) return true
  const rest = t.replace(/glass crystal/gi, '')
  if (/crystal/i.test(rest)) return false   // 'crystal' without 'glass'
  if (rest !== t && !opts.crystalLine) return false   // "glass crystal" outside the glass-crystal lines
  return true
}

/** a chip row's markup: the Crystal labels / chips removed as whole element texts, then the tags; the rest must keep the rules */
export function rowWordingOk(html) {
  let t = String(html)
  // a chip's own text node: '>Label<' (phone / desktop spans) or '>Label <span class="n">' (count after a space)
  for (const l of CRYSTAL_LABELS.concat(CRYSTAL_SHORTS, STONE_LABELS, STONE_SHORTS)) t = t.split('>' + l + '<').join('><').split('>' + l + ' <').join('> <')
  return wordingOk(t.replace(/<[^>]*>/g, ' '))
}
