// What the Beluga reading of a .calf file shows, and how its lines answer the Calf lines
// (calf/editor-plan.md E2; the pane is beluga-reading.mjs). Pure: no CodeMirror and no page, so
// Node tests it (tests/test-calf-reading.mjs).
//
// Four things live here:
//   forms     the Beluga shown first, with the checks Calf adds erased, or the Beluga checked;
//   links     which Calf lines each Beluga line answers to, read from the reader's own parse;
//   spelling  the Beluga as the editor spells it, `|-` as ⊢, with each line's columns mapped;
//   refusal   where Beluga stopped in the Beluga it was given, and what it said there.
import { CALF_BLOCK_COMMENT } from './elaborator.mjs';

// ───────────────────────── forms ─────────────────────────

/**
 * The reading's two forms of one elaboration (calf/contract.md D15). 'shown': the Beluga a person
 * writes, the checks Calf adds erased (restates, case declarations, annotated drawings), which
 * the pane shows first. 'checked': the Beluga that Beluga checked, every one of them in place.
 * Beluga's verdict is always on the checked form.
 */
export const READING_FORMS = Object.freeze(['shown', 'checked']);

/** One form of `tr` as `{ lines, bel, file }`, or null with no elaboration. */
export function readingForm(tr, form) {
  if (!tr) return null;
  if (form === 'checked' || !tr.shown) return { lines: tr.lines, bel: tr.bel, file: tr.file };
  return { lines: tr.shown.lines, bel: tr.shown.bel, file: tr.file };
}

// ───────────────────────── links ─────────────────────────

/**
 * The .calf text with its comments blanked, line for line and column for column, as the reader
 * lexes it (elaborator.mjs `lex`): a word in a comment is not a word of the file.
 */
export function calfCodeLines(text) {
  const src = String(text ?? '')
    .replace(new RegExp(CALF_BLOCK_COMMENT.source, 'g'), (m) => m.replace(/[^\n]/g, ' '))
    .replace(/%[^\n]*/g, (m) => ' '.repeat(m.length));
  return src.split('\n');
}

/** Is there nothing in this .calf text but comments and space? Then there is nothing to check. */
export function isBlankCalf(text) {
  return calfCodeLines(text).every((l) => !l.trim());
}

/**
 * The last line of the statement that starts at line `from`: the line whose last token is the
 * '.' that ends it, the reader's own rule (elaborator.mjs `theorem`). `codeLines` from calfCodeLines.
 */
function statementEnd(codeLines, from) {
  for (let n = from; n <= codeLines.length && n < from + 64; n++) {
    if (/\.\s*$/.test(codeLines[n - 1] || '')) return n;
  }
  return from;
}

/**
 * Which Calf lines each Beluga line answers to. translate's line map gives one Calf line per
 * Beluga line, its anchor: a rule's line of dashes, a case's `case` line, a theorem's first line.
 * A construct written over several lines answers as a whole: a rule's premises and conclusion
 * with its dashes, a case's drawn rule with its `case` line, a statement over every line it takes.
 *
 * In the shown form a rule fact used later is written where it is used, not on a line of its
 * own: the line it is written in answers to its Calf line as well (`also`).
 *
 * `tr` is one form (readingForm) or a whole elaboration, whose checked form is read.
 * `{ lines, byCalf }`: `lines[i]` is Beluga line i + 1's `{ anchor, from, to, also }` (Calf
 * lines), or null for a line Calf added of its own (`--coverage`, a blank); `byCalf` gives, for a
 * Calf line, the Beluga lines that answer to it, in order.
 */
export function readingLinks(tr, calfText = '') {
  const lines = [];
  const byCalf = new Map();
  if (!tr) return { lines, byCalf };
  const file = tr.file || {};
  const codeLines = calfCodeLines(calfText);
  const rules = new Map();
  for (const r of (file.rules && file.rules.values ? file.rules.values() : [])) {
    const at = [r.line, ...(r.prems || []).map((p) => p.line), r.concl && r.concl.line].filter(Number.isFinite);
    rules.set(r.line, { from: Math.min(...at), to: Math.max(...at) });
  }
  const theorems = new Map();
  for (const th of file.thms || []) {
    const parsed = [th.line, ...(th.hyps || []).map((h) => h.line), th.goal && th.goal.line].filter(Number.isFinite);
    theorems.set(th.line, Math.max(statementEnd(codeLines, th.line), ...parsed));
  }
  tr.lines.forEach((l, i) => {
    const anchor = l.src;
    if (!anchor) { lines.push(null); return; }
    let from = anchor;
    let to = anchor;
    const drawn = l.branch && l.branch.rule;
    if (drawn && l.branch.line === anchor) {
      // `case rule` and the rule drawn under it: the pattern that matches it
      const at = [...(drawn.prems || []).map((p) => p.line), drawn.line, drawn.concl && drawn.concl.line].filter(Number.isFinite);
      to = Math.max(anchor, ...at);
    } else if (rules.has(anchor) && !l.item) {
      ({ from, to } = rules.get(anchor));
    } else if (theorems.has(anchor) && !l.item) {
      to = theorems.get(anchor);
    }
    const also = [...new Set(l.also || [])].filter((n) => n < from || n > to).sort((a, b) => a - b);
    lines.push({ anchor, from, to, also });
    const add = (n) => {
      if (!byCalf.has(n)) byCalf.set(n, []);
      byCalf.get(n).push(i + 1);
    };
    for (let n = from; n <= to; n++) add(n);
    also.forEach(add);
  });
  return { lines, byCalf };
}

// ───────────────────────── spelling ─────────────────────────

/** The notation the reading draws as a glyph, when the editor does: Beluga reads `->` and → alike. */
export const READING_GLYPH_KEYS = Object.freeze(['|-', '->', '=>']);

/**
 * The glyphs to draw, from the editor's alias pairs ([ascii, glyph], the user's own included):
 * only the notation above, so a binder Calf writes (`\tau.`) is never taken for an alias.
 */
export function readingGlyphs(pairs) {
  const out = [];
  for (const key of READING_GLYPH_KEYS) {
    const hit = (pairs || []).find((p) => p && p[0] === key && p[1]);
    if (hit) out.push([key, String(hit[1])]);
  }
  return out.sort((a, b) => b[0].length - a[0].length);
}

/**
 * `text` spelled with `glyphs` (from readingGlyphs), and for each line a map from a column in the
 * text Beluga read to the column drawn: `columns[i][c]`, 0-based, for line i + 1. Lines stay lines,
 * so the line map and the links hold as they are.
 */
export function spellBeluga(text, glyphs) {
  const out = [];
  const columns = [];
  for (const line of String(text ?? '').split('\n')) {
    let shown = '';
    const map = [];
    for (let c = 0; c < line.length;) {
      const hit = (glyphs || []).find(([seq]) => line.startsWith(seq, c));
      if (hit) {
        for (let k = 0; k < hit[0].length; k++) map.push(shown.length);
        shown += hit[1];
        c += hit[0].length;
      } else {
        map.push(shown.length);
        shown += line[c];
        c += 1;
      }
    }
    map.push(shown.length);
    out.push(shown);
    columns.push(map);
  }
  return { text: out.join('\n'), columns };
}

// ───────────────────────── refusal ─────────────────────────

/**
 * Where Beluga stopped and what it said, from its output: `{ line, column, message }`, the line
 * and column (1-based) in the text Beluga was given; null when it names no place.
 */
export function refusalIn(output) {
  const text = String(output ?? '');
  const loc = /line (\d+), column (\d+)/.exec(text);
  if (!loc) return null;
  const message = text
    .slice(loc.index + loc[0].length)
    .replace(/^:?\s*/, '')
    .replace(/^Error:\s*/, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
  return { line: Number(loc[1]), column: Number(loc[2]), message };
}

const OPEN = '([{';
const CLOSE = ')]}';

/**
 * The part of a line that a column points into: the bracketed group that opens there, or the
 * word; the line's text when the column is past it. Columns are 0-based; `{ from, to }`.
 */
export function refusalSpan(lineText, column) {
  const s = String(lineText ?? '');
  const lead = s.length - s.trimStart().length;
  const end = s.trimEnd().length;
  let from = Math.max(0, Math.floor(Number(column) || 0));
  if (from >= end) return { from: Math.min(lead, end), to: end };
  while (from < end && s[from] === ' ') from += 1;
  const k = OPEN.indexOf(s[from]);
  if (k >= 0) {
    let depth = 0;
    for (let i = from; i < end; i++) {
      if (s[i] === OPEN[k]) depth += 1;
      else if (s[i] === CLOSE[k] && --depth === 0) return { from, to: i + 1 };
    }
    return { from, to: end };
  }
  const word = /^[^\s()[\]{},;]+/.exec(s.slice(from));
  return { from, to: word ? from + word[0].length : end };
}

/**
 * Where Beluga's refusal (`said`, from refusalIn: a line and column of the checked form, which is
 * what Beluga was given) falls in `form` of `tr`: `{ line, from, to }`, line 1-based and columns
 * 0-based in that form's text, or null. In the checked form it is the part refusalSpan finds. In
 * the shown form, a line the two forms share is the same text; any other is the line written for
 * the same construct, and in it the same part (the justification, an argument by name, a case's
 * pattern), or the term of a fact written in place there; the justification when the part Beluga
 * named is a check that was erased. A part written the same way in both forms is marked as the
 * checked form marks it: the same word, or the same bracketed group.
 */
export function refusalAt(tr, said, form = 'checked') {
  const f = readingForm(tr, form);
  if (!f || !said) return null;
  const L = tr.lines[said.line - 1];
  if (!L) return null;
  const col = said.column - 1;
  let k = f.lines.indexOf(L);
  if (k >= 0) return { line: k + 1, ...refusalSpan(L.text, col) };
  const named = (L.spans || []).filter((x) => x.from <= col && col < x.to).sort((a, b) => (a.to - a.from) - (b.to - b.from))[0];
  let via = null;
  k = f.lines.findIndex((x) => x.src === L.src && x.item === L.item && x.branch === L.branch);
  if (k < 0 && L.src != null) {
    k = f.lines.findIndex((x) => (x.also || []).includes(L.src));
    via = L.src;
  }
  if (k < 0) return null;
  const T = f.lines[k];
  const spans = T.spans || [];
  const hit = (via != null && spans.find((x) => x.role === 'arg' && (x.also || []).includes(via)))
    || (named && spans.find((x) => x.role === named.role && (named.role !== 'arg' || x.name === named.name)))
    || spans.find((x) => x.role === 'pattern')
    || spans.find((x) => x.role === 'just');
  if (hit) {
    // The same part written the same way (the checked form may only wrap it in parentheses): the
    // same word in it, as the checked form marks it.
    if (named && hit.role === named.role) {
      const part = T.text.slice(hit.from, hit.to);
      const c = col - named.from - L.text.slice(named.from, named.to).indexOf(part);
      if (part && L.text.slice(named.from, named.to).includes(part) && c >= 0 && c < part.length) {
        const s = refusalSpan(T.text, hit.from + c);
        if (s.from >= hit.from && s.to <= hit.to) return { line: k + 1, ...s };
      }
    }
    return { line: k + 1, from: hit.from, to: hit.to };
  }
  const text = T.text;
  return { line: k + 1, from: text.length - text.trimStart().length, to: text.trimEnd().length };
}

// ───────────────────────── the pane's words ─────────────────────────

/**
 * What the pane's header says beside its label: nothing while the reading is current, and while
 * nothing has elaborated (the body says so); else that it is stale, and why.
 * `{ text, line }`: `line` is the Calf line it names, which the header offers to go to.
 */
export function readingNote({ tr, declined }) {
  if (!tr || !declined) return { text: '', line: null };
  if (!declined.line) return { text: 'Stale: Calf stopped', line: null };
  return { text: `Stale: line ${declined.line} does not elaborate`, line: declined.line };
}

/** The name a download of the reading takes: the .calf file's, as Beluga. */
export function readingFileName(calfPath) {
  const base = String(calfPath ?? '').split('/').pop().replace(/\.calf$/i, '');
  return (base || 'calf') + '.bel';
}
