/**
 * The default aliases: what a typed ASCII spelling becomes in the editor
 * (`|-` is ⊢). One table, read by the editor (aliases.mjs, which adds the
 * user's own and when they apply) and by the pages that show Beluga without the
 * editor, which spell it the same way (the Library's record pages).
 *
 * ⛔ Nothing imported here: a page without CodeMirror reads this file.
 */

export const DEFAULT_ALIAS_MAP = {
  '\\Leftrightarrow': '⇔',
  '\\rightarrow': '→',
  '\\Rightarrow': '⇒',
  '\\tailrightarrow': '↣',
  '\\twoheadrightarrow': '↠',
  '\\lambda': 'λ',
  '\\Lambda': 'Λ',
  '\\Gamma': 'Γ',
  '\\gamma': 'γ',
  '\\Delta': 'Δ',
  '\\delta': 'δ',
  '\\theta': 'θ',
  '\\Pi': 'Π',
  '\\pi': 'π',
  '\\Sigma': 'Σ',
  '\\sigma': 'σ',
  '\\tau': 'τ',
  '\\phi': 'φ',
  '\\psi': 'ψ',
  '\\omega': 'ω',
  '\\Omega': 'Ω',
  '\\forall': '∀',
  '\\exists': '∃',
  '\\land': '∧',
  '\\lor': '∨',
  '\\vee': '∨',
  '\\wedge': '∧',
  '\\lnot': '¬',
  '\\neg': '¬',
  '\\top': '⊤',
  '\\bot': '⊥',
  '\\implies': '⊃',
  '\\supset': '⊃',
  '\\subset': '⊂',
  '\\eqsubset': '⊆',
  '\\eqsupset': '⊇',
  '\\cup': '∪',
  '\\cap': '∩',
  '\\sqcup': '⊔',
  '\\sqcap': '⊓',
  '\\equiv': '≡',
  '\\neq': '≠',
  '\\leq': '≤',
  '\\geq': '≥',
  '\\prec': '≺',
  '\\succ': '≻',
  '\\eqprec': '≼',
  '\\eqsucc': '≽',
  '\\sim': '∼',
  '\\approx': '≈',
  '\\elem': '∈',
  '\\notin': '∉',
  '\\notelem': '∉',
  '\\cdot': '·',
  '\\times': '×',
  '\\pm': '±',
  '\\emptyset': '∅',
  '\\infty': '∞',
  '\\ldots': '…',
  '\\nabla': '∇',
  '\\partial': '∂',
  '\\prod': '∏',
  '\\sum': '∑',
  '\\mid': '∣',
  '\\parallel': '∥',
  '\\models': '⊨',
  '\\vdash': '⊢',
  '\\dashv': '⊣',
  '|-': '⊢',
  '->': '→',
  '=>': '⇒',
};

export const ALIAS_PAIRS = Object.entries(DEFAULT_ALIAS_MAP)
  .sort((a, b) => b[0].length - a[0].length || a[0].localeCompare(b[0]));

/** `text` with every alias in `pairs` (longest first) spelled as its glyph. */
export function expandWith(pairs, text) {
  let out = String(text ?? '');
  for (const [seq, glyph] of pairs) {
    if (!out.includes(seq)) continue;
    out = out.split(seq).join(glyph);
  }
  return out;
}
