// Calf in the editor: highlighting, indentation and folding for .calf files (calf/editor-plan.md
// E1). Not a grammar: a line tokenizer over the reader's own token rules and words
// (elaborator.mjs CALF_WORD, CALF_BAR, SURFACE_WORDS), so there is one definition of what a
// token is. It works on text that does not parse, which is most text while it is typed.
//
// What it colours, by position on the line, never by meaning: Calf's own words; comments; the
// rule bar and the rule's name after it; a name after `theorem`, `lemma` or `notation`; a rule
// or theorem cited after `by rule` / `by theorem`; a name before `:` (a fact, a hypothesis) and
// the names after `on`; a category before `::=`; every name a `variables` line declares;
// capitalised words (metavariables, D1).
import { StreamLanguage, LanguageSupport, indentService, foldService, syntaxHighlighting } from '@codemirror/language';
import { Prec } from '@codemirror/state';
import { tags as t } from '@lezer/highlight';
import { CALF_BAR, CALF_WORD, SURFACE_WORDS } from './elaborator.mjs';
import { calfCodeLines } from './reading-model.mjs';
import { defaultBelugaHighlightStyle } from '../language.mjs';

const WORDS = new Set(SURFACE_WORDS);
const WORD = new RegExp(`^(?:${CALF_WORD.source})`);
const BAR = new RegExp(`^(?:${CALF_BAR.source})`);

/** The token kinds, and the editor's highlight tag for each (the colours Beluga's uses). */
export const CALF_TOKEN_TAGS = {
  keyword: t.keyword,
  comment: t.lineComment,
  bar: t.punctuation,
  ruleDef: t.definition(t.function(t.variableName)),
  ruleRef: t.function(t.variableName),
  theoremDef: t.definition(t.variableName),
  theoremRef: t.variableName,
  typeDef: t.definition(t.typeName),
  factDef: t.definition(t.local(t.variableName)),
  factRef: t.local(t.variableName),
  meta: t.special(t.variableName),
  punct: t.punctuation,
  defOp: t.definitionOperator,
  op: t.operator,
};

function startState() {
  return { inBlock: false, next: null, prevWord: null, inOn: false, inVars: false };
}

function blockComment(stream, state) {
  if (stream.skipTo('}%')) {
    stream.match('}%');
    state.inBlock = false;
  } else {
    stream.skipToEnd();
  }
  return 'comment';
}

function token(stream, state) {
  if (state.inBlock) return blockComment(stream, state);
  if (stream.sol()) {
    state.next = null;
    state.prevWord = null;
    state.inOn = false;
    state.inVars = false;
  }
  if (stream.eatSpace()) return null;
  if (stream.match('%{')) {
    state.inBlock = true;
    return blockComment(stream, state);
  }
  if (stream.peek() === '%') {
    stream.skipToEnd();
    return 'comment';
  }
  if (stream.match(BAR)) {
    state.next = 'ruleDef';
    return 'bar';
  }
  if (stream.match('::=')) return 'defOp';
  const m = stream.match(WORD);
  if (m) {
    const w = m[0];
    const expected = state.next;
    state.next = null;
    const prev = state.prevWord;
    state.prevWord = w;
    if (expected) return expected;
    // `variables x y z : exp`: each name before the `:` is declared, not only the one beside it
    if (state.inVars) return 'factDef';
    if (w === 'variables' && prev === null) {
      state.inVars = true;
      return 'keyword';
    }
    if (WORDS.has(w)) {
      if (w === 'theorem' || w === 'lemma') state.next = prev === 'by' ? 'theoremRef' : 'theoremDef';
      else if (w === 'notation') state.next = 'typeDef';
      else if (w === 'rule' && prev === 'by') state.next = 'ruleRef';
      else if (w === 'on') state.inOn = true;
      return 'keyword';
    }
    if (state.inOn) return 'factRef';
    if (stream.match(/^\s*::=/, false)) return 'typeDef';
    if (stream.match(/^\s*:(?!:=)/, false)) return 'factDef';
    if (/^[A-Z]/.test(w)) return 'meta';
    return null;
  }
  const ch = stream.next();
  if (ch === '.') {
    state.inOn = false;
    return 'punct';
  }
  if (ch === ':') state.inVars = false;
  if ('()[],:'.includes(ch)) return 'punct';
  if (ch === '|') return 'defOp';
  return 'op';
}

export const calfStreamParser = {
  name: 'calf',
  startState,
  token,
  copyState: (s) => ({ ...s }),
  blankLine: (s) => { s.next = null; s.inOn = false; },
  tokenTable: CALF_TOKEN_TAGS,
  languageData: {
    commentTokens: { line: '%', block: { open: '%{', close: '}%' } },
  },
};

export const calfLanguage = StreamLanguage.define(calfStreamParser);

const lineIndent = (text) => text.length - text.trimStart().length;

/** Does a line open a block, so the line after it goes one step further in? (D14's layout.) */
export function opensBlock(text) {
  const s = text.trim();
  if (/^(syntax|proof)$/.test(s)) return true;
  if (/^notation\b/.test(s) || /^case\b/.test(s)) return true;
  if (/\bby\s+(induction|case\s+analysis)\s+on\b/.test(s)) return true;
  // a statement that has not reached its '.' goes on to the line under it
  if (/^(theorem|lemma)\b/.test(s) && !/\.\s*(%.*)?$/.test(s)) return true;
  return false;
}

/**
 * The indentation for a line, from the lines above it, nearest first: the last written line's,
 * one step further after an opener, none after `qed`.
 */
export function calfIndentAfter(linesAbove, unit) {
  for (const text of linesAbove) {
    if (!text.trim() || /^\s*%/.test(text)) continue;
    if (/^\s*qed\s*$/.test(text)) return 0;
    return lineIndent(text) + (opensBlock(text) ? unit : 0);
  }
  return 0;
}

function* docLinesAbove(doc, lineNumber) {
  for (let n = lineNumber - 1; n >= 1; n--) yield doc.line(n).text;
}

/** The indentation for line `lineNumber` of `doc`. */
export function calfIndentFor(doc, lineNumber, unit) {
  return calfIndentAfter(docLinesAbove(doc, lineNumber), unit);
}

/**
 * The lines above `pos` as an indent context sees them. ⛔ Enter asks before the break exists: it
 * simulates one at `pos`, so the line above the new one is the text before the caret, not the
 * document line `pos` is in (reading that one indented the new line from the line above it).
 */
function* contextLinesAbove(cx, pos) {
  const here = cx.lineAt(pos, 1);
  const before = cx.lineAt(here.from, -1);
  let first = here.from;
  if (before.from < here.from) {
    yield before.text;
    first = before.from;
  }
  yield* docLinesAbove(cx.state.doc, cx.state.doc.lineAt(first).number);
}

const calfIndent = Prec.high(indentService.of((cx, pos) => calfIndentAfter(contextLinesAbove(cx, pos), cx.unit)));

/** Folding by indentation: a line folds over the lines indented further under it. */
export function calfFoldRange(doc, lineNumber) {
  const line = doc.line(lineNumber);
  if (!line.text.trim()) return null;
  const base = lineIndent(line.text);
  let last = null;
  for (let n = lineNumber + 1; n <= doc.lines; n++) {
    const text = doc.line(n).text;
    if (!text.trim()) continue;
    if (lineIndent(text) <= base) break;
    last = n;
  }
  return last ? { from: line.to, to: doc.line(last).to } : null;
}

const calfFold = foldService.of((state, from) => calfFoldRange(state.doc, state.doc.lineAt(from).number));

const DECLARES = new Set(['syntax', 'notation', 'theorem', 'lemma']);

/**
 * Where to go for Go to Next Declaration and Go to Next Case Branch in a .calf text, by layout as
 * the reader reads it (D14): a declaration is `syntax`, `notation`, `theorem` or `lemma` at the
 * left margin; a case is a line that starts with `case`. Comments are not lines of the file.
 * `[{ line, column }]`, 1-based lines and 0-based columns, in order. It works on text that does
 * not parse, which is most text while it is written.
 */
export function calfNavPoints(text, kind) {
  const out = [];
  calfCodeLines(text).forEach((code, i) => {
    const m = /^(\s*)([A-Za-z_][\w'-]*)/.exec(code);
    if (!m) return;
    if (kind === 'decl' ? !m[1] && DECLARES.has(m[2]) : m[2] === 'case') out.push({ line: i + 1, column: m[1].length });
  });
  return out;
}

/** The language, with indentation and folding; `highlight` adds the editor's colours. */
export function calf({ highlight = true } = {}) {
  const support = [calfIndent, calfFold];
  if (highlight) support.push(syntaxHighlighting(defaultBelugaHighlightStyle));
  return new LanguageSupport(calfLanguage, support);
}
