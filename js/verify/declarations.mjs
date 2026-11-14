/**
 * What each theorem asks Beluga to check about its totality (docs/MARKETPLACE.md §1).
 *
 * Read from the parse, so a totality declaration in a comment is nothing, as it
 * is to Beluga. (`parseTotality` in the prover reads commented ones on purpose,
 * as the author's hint to the search; that is a different question.)
 */
import { firstIdentChild } from '../editor-src/tree-helpers.mjs';

const IDENT = new Set(['LowerIdentifier', 'UpperIdentifier']);

function kids(node, name) {
  const out = [];
  for (let c = node.firstChild; c; c = c.nextSibling) if (!name || c.name === name) out.push(c);
  return out;
}

function stripComments(text) {
  return String(text || '').replace(/%\{[\s\S]*?\}%/g, ' ').replace(/%[^\n]*/g, ' ');
}

/**
 * A totality declaration's text as Beluga reads it: { kind: 'trust' }, { kind: 'bare' }
 * (no recursion allowed), { kind: 'measured' } (an order Beluga checks), or null
 * for text that is no declaration.
 */
export function readTotality(text) {
  const m = /^\/\s*(total|trust)\b([\s\S]*?)\/$/.exec(stripComments(text).trim());
  if (!m) return null;
  if (m[1] === 'trust') return { kind: 'trust' };
  const measure = m[2].trim();
  // `/ total (f a b) /`, a call and no order, is a function that does not recurse.
  if (!measure || /^\(/.test(measure)) return { kind: 'bare' };
  return { kind: 'measured' };
}

/**
 * Every theorem in a file: `{ kind: 'rec'|'proof', name, line, totality, skipped }`.
 * `totality` is null when it has none. `skipped` marks one under `--not`, which
 * Beluga expects to fail and never adds to the signature.
 */
export function theoremsOf(tree, src) {
  const out = [];
  const lineOf = (pos) => src.slice(0, pos).split('\n').length;
  const nameOf = (node) => {
    const id = kids(node).find((k) => IDENT.has(k.name)) || firstIdentChild(kids(node).find((k) => k.name === 'datatypeName') || node);
    return id ? src.slice(id.from, id.to) : null;
  };
  let notNext = false;
  for (let decl = tree.topNode.firstChild; decl; decl = decl.nextSibling) {
    const inner = decl.firstChild;
    if (!inner) continue;
    if (inner.name === 'NotPragma') { notNext = true; continue; }
    if (inner.name === 'LineComment' || inner.name === 'BlockComment') continue;
    const skipped = notNext;
    notNext = false;
    if (inner.name === 'RecDeclaration') {
      const bodies = [...kids(inner, 'RecBody'), ...kids(inner, 'RecContinuation').flatMap((k) => kids(k, 'RecBody'))];
      for (const b of bodies) {
        const ann = kids(b, 'TotalityAnnotation')[0];
        out.push({
          kind: 'rec',
          name: nameOf(b),
          line: lineOf(b.from),
          totality: ann ? readTotality(src.slice(ann.from, ann.to)) : null,
          skipped,
        });
      }
    } else if (inner.name === 'ProofDeclaration') {
      // A Harpoon proof's script is one token to the parser: its declaration leads it.
      const script = kids(inner, 'ProofScript')[0];
      const head = script ? /^\s*(\/[^/]*\/)/.exec(stripComments(src.slice(script.from, script.to))) : null;
      out.push({ kind: 'proof', name: nameOf(inner), line: lineOf(inner.from), totality: head ? readTotality(head[1]) : null, skipped });
    }
  }
  return out;
}

/** How many functions of a Beluga file Beluga is asked about: every rec and proof not under --not (js/verify/checks.mjs). */
export function functionCount(tree, src) {
  return theoremsOf(tree, src).filter((t) => !t.skipped).length;
}
