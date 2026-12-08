// The Beluga reading of a .calf file, its model (js/editor-src/calf/reading-model.mjs): its two
// forms (D15), which Calf lines each Beluga line answers to, the Beluga spelled with glyphs and its columns mapped, where
// Beluga refused, the pane's words, the download's name; and the editor's points for Go to Next
// Declaration and Case Branch (calf-language.mjs). Beluga itself: tests/test-calf-beluga.mjs §8.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translate } from '../js/editor-src/calf/elaborator.mjs';
import {
  readingLinks, readingGlyphs, spellBeluga, refusalIn, refusalSpan, refusalAt, readingNote, readingFileName,
  isBlankCalf, calfCodeLines, readingForm, READING_FORMS, READING_GLYPH_KEYS,
} from '../js/editor-src/calf/reading-model.mjs';
import { calfNavPoints } from '../js/editor-src/calf/calf-language.mjs';
import { checkCalfText } from '../js/editor-src/calf/calf-check.mjs';
import { ALIAS_PAIRS } from '../js/editor-src/alias-map.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}

const VSOUND = read('calf/examples/vsound-fixed.calf');
const SUM = read('calf/examples/sum-fixed.calf');
const lineOf = (src, text) => src.split('\n').findIndex((l) => l === text) + 1;
const belLineOf = (tr, prefix) => tr.bel.split('\n').findIndex((l) => l.startsWith(prefix)) + 1;
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// 1. links: each Beluga line answers to its anchor, and to the whole construct the anchor is in
{
  const tr = translate(VSOUND);
  const { lines, byCalf } = readingLinks(tr, VSOUND);
  expect(lines.length === tr.lines.length, 'one entry per Beluga line');
  expect(tr.lines.every((l, i) => (l.src ? lines[i] && lines[i].anchor === l.src && lines[i].from <= l.src && l.src <= lines[i].to : lines[i] === null)),
    'each Beluga line\'s anchor is the line translate names; a line Calf adds of its own answers to none');
  let inverse = true;
  for (const [calfLine, bels] of byCalf) {
    inverse = inverse && bels.every((b) => lines[b - 1].from <= calfLine && calfLine <= lines[b - 1].to);
    inverse = inverse && bels.every((b, k) => k === 0 || bels[k - 1] < b);
  }
  expect(inverse && byCalf.size > 0, 'byCalf is the inverse, in order');

  // a rule: premise, dashes and conclusion all answer to its constructor
  const valS = belLineOf(tr, '| val-s :');
  for (const t of ['  E1 value', '  --------------- val-s', '  (suc E1) value']) {
    const at = lineOf(VSOUND, t);
    expect(at > 0 && same(byCalf.get(at) || [], [valS]), `rule val-s, "${t.trim()}" (line ${at}): its constructor, Beluga line ${valS} (${byCalf.get(at)})`);
  }
  // a case: `case rule` and the rule drawn under it answer to the pattern; the case's own lines to theirs
  const caseLine = lineOf(VSOUND, '  case rule') && VSOUND.split('\n').findIndex((l, i) => l === '  case rule' && VSOUND.split('\n')[i + 1] === '    I : E1 eval E2') + 1;
  const pattern = tr.lines.findIndex((l) => l.src === caseLine) + 1;
  expect(caseLine > 0 && pattern > 0 && tr.bel.split('\n')[pattern - 1].includes('ev-s I'), `the ev-s case starts at line ${caseLine}, its pattern is Beluga line ${pattern}`);
  for (let k = 0; k <= 3; k++) {
    expect(same(byCalf.get(caseLine + k) || [], [pattern]), `case ev-s, line ${caseLine + k}: its pattern (${byCalf.get(caseLine + k)})`);
  }
  expect(!byCalf.has(caseLine + 4), 'the blank line after the drawing: nothing');
  const ih = lineOf(VSOUND, '    H : E2 value by induction hypothesis on I.');
  expect(same(byCalf.get(ih) || [], [belLineOf(tr, '  let [ |- H]')]), 'a line of the case: the Beluga line it made');
  // a theorem, and comments
  const thm = lineOf(VSOUND, "theorem val-sound : if D : E eval E' then E' value.");
  expect(same(byCalf.get(thm) || [], [belLineOf(tr, 'rec val-sound'), belLineOf(tr, 'mlam E =>')]), `the theorem: its rec line and its mlam line (${byCalf.get(thm)})`);
  expect(!byCalf.has(1) && !byCalf.has(2), 'a comment answers to nothing');

  // a statement over two lines answers as a whole, from either of its lines
  const split = SUM.replace('theorem plus1 : if N : n then N + (s z) = (s N).', 'theorem plus1 : if N : n\n    then N + (s z) = (s N).');
  const tr2 = translate(split);
  const l2 = readingLinks(tr2, split).byCalf;
  const t1 = lineOf(split, 'theorem plus1 : if N : n');
  const rec = belLineOf(tr2, 'rec plus1');
  expect(t1 > 0 && (l2.get(t1) || []).includes(rec) && (l2.get(t1 + 1) || []).includes(rec), `a statement on two lines: both answer to rec plus1 (${l2.get(t1)} / ${l2.get(t1 + 1)})`);
  expect(readingLinks(null).lines.length === 0 && readingLinks(null).byCalf.size === 0, 'no elaboration, no links');
}

// 2. spelling: the notation as glyphs, each line's columns mapped, nothing else touched
{
  const glyphs = readingGlyphs(ALIAS_PAIRS);
  expect(same(glyphs.map((p) => p[0]).sort(), [...READING_GLYPH_KEYS].sort()) && glyphs.find((p) => p[0] === '|-')[1] === '⊢',
    `from the editor's pairs, only the notation: ${JSON.stringify(glyphs)}`);
  expect(!readingGlyphs([['\\tau', 'τ'], ['->', '→']]).some((p) => p[0] === '\\tau'), 'a name alias is never taken: Calf writes \\x. for a binder named x');
  expect(readingGlyphs([['|-', '⊢']]).length === 1, 'a pair the user removed is left in ASCII');

  const tr = translate(VSOUND);
  const sp = spellBeluga(tr.bel, glyphs);
  expect(sp.text.split('\n').length === tr.bel.split('\n').length, 'lines stay lines, so the links hold');
  const back = sp.text.split('→').join('->').split('⊢').join('|-').split('⇒').join('=>');
  expect(back === tr.bel, 'nothing but the notation changes: spelled back, it is the text Beluga read');
  const line = '| suc : exp -> exp';
  const one = spellBeluga(line, glyphs);
  expect(one.text === '| suc : exp → exp' && one.columns[0][15] === 14 && one.columns[0][12] === 12 && one.columns[0][13] === 12,
    `columns read through a glyph (${JSON.stringify(one.columns[0])})`);
  expect(spellBeluga('a\\tau. b', glyphs).text === 'a\\tau. b', 'a binder is left as written');
  expect(spellBeluga(tr.bel, []).text === tr.bel, 'no glyphs, the text as it is');
}

// 3. where Beluga refused
{
  const out = 'File "input.bel", line 35, column 34\nError: Type-checking error.\n       Ill-typed expression.\n       Expected type:\n         [ |- value E1]\n';
  const r = refusalIn(out);
  expect(r && r.line === 35 && r.column === 34 && r.message === 'Type-checking error.\nIll-typed expression.\nExpected type:\n[ |- value E1]',
    `line, column and Beluga's words (${JSON.stringify(r)})`);
  expect(refusalIn('Beluga stopped: out of memory') === null && refusalIn(null) === null, 'no place named: no mark');
  const text = '  let [ ⊢ H] = value! [ ⊢ E1] (val-sound [ ⊢ _] [ ⊢ I]) in';
  const word = refusalSpan(text, text.indexOf('val-sound'));
  expect(text.slice(word.from, word.to) === 'val-sound', 'a column on a word: the word');
  const group = refusalSpan(text, text.indexOf('(val-sound'));
  expect(text.slice(group.from, group.to) === '(val-sound [ ⊢ _] [ ⊢ I])', 'a column on a bracket: the group it opens');
  const box = refusalSpan(text, text.indexOf('[ ⊢ E1]'));
  expect(text.slice(box.from, box.to) === '[ ⊢ E1]', 'a box');
  const past = refusalSpan(text, 400);
  expect(text.slice(past.from, past.to) === text.trim(), 'past the end: the line\'s text');
  const space = refusalSpan(text, text.indexOf(' (val'));
  expect(text.slice(space.from, space.to).startsWith('(val-sound'), 'on a space: what follows it');
}

// 4. the pane's words, and the download's name
{
  const tr = translate(SUM);
  expect(readingNote({ tr, declined: null }).text === '', 'current: no note');
  const st = readingNote({ tr, declined: { line: 46 } });
  expect(st.text === 'Stale: line 46 does not elaborate' && st.line === 46, 'stale: says which line, and offers it');
  expect(readingNote({ tr, declined: { line: null } }).text === 'Stale: Calf stopped', 'stale because Calf stopped');
  expect(readingNote({ tr: null, declined: { line: 3 } }).text === '', 'nothing yet: the body says it, not the header');
  expect(readingFileName('proofs/vsound.calf') === 'vsound.bel' && readingFileName('A.CALF') === 'A.bel' && readingFileName('') === 'calf.bel',
    'a download is named after its file');
}

// 5. an empty file is not an error; the points Go to Next Declaration and Case Branch stop at
{
  expect(isBlankCalf('') && isBlankCalf('  \n\n') && isBlankCalf('% a note\n%{ a\n block }%\n') && !isBlankCalf('syntax') && !isBlankCalf('% x\nsyntax'),
    'blank: nothing but comments and space');
  expect(calfCodeLines('a % b\n%{ x\ny }% z').join('|') === 'a    |    |     z', 'comments blanked, columns kept');
  let asked = 0;
  const r = await checkCalfText('% a new file\n', async () => { asked++; return { ok: true }; });
  expect(r.status === 'empty' && !r.problems.length && asked === 0, `an empty file: no problem, nothing asked (${r.status})`);

  const decls = calfNavPoints(VSOUND, 'decl').map((p) => VSOUND.split('\n')[p.line - 1].split(' ')[0] + '@' + p.column);
  expect(decls.join(' ') === 'syntax@0 notation@0 notation@0 theorem@0', `declarations, at the margin (${decls.join(' ')})`);
  const cases = calfNavPoints(VSOUND, 'case');
  expect(cases.length === 5 && cases.every((p) => p.column === 2 && VSOUND.split('\n')[p.line - 1].trim().startsWith('case')),
    `cases, at their word (${JSON.stringify(cases)})`);
  const commented = 'syntax\n%{\ntheorem x\n}%\n  notation y\n% theorem z\ntheorem t : a.';
  expect(calfNavPoints(commented, 'decl').map((p) => p.line).join() === '1,7', 'not in a comment, not indented');
}

// 6. the two forms (D15): shown first, checked on request; the links and Beluga's mark in each
{
  const tr = translate(SUM);
  expect(READING_FORMS.join() === 'shown,checked', 'two forms, the shown one first');
  expect(readingForm(null, 'shown') === null, 'no elaboration, no form');
  const shown = readingForm(tr, 'shown');
  const checked = readingForm(tr, 'checked');
  expect(shown.bel === tr.shown.bel && shown.lines === tr.shown.lines && shown.file === tr.file, 'shown: the checks erased');
  expect(checked.bel === tr.bel && checked.lines === tr.lines, 'checked: what Beluga checked');
  expect(!shown.bel.includes('sum! [') && checked.bel.includes('sum! ['), 'the restates are in one form only');
  const links = readingLinks(shown, SUM);
  expect(links.lines.length === shown.lines.length && shown.lines.every((l, i) => (l.src ? links.lines[i].anchor === l.src : links.lines[i] === null)),
    "the shown form's lines answer to their .calf lines as the checked form's do");
  const line = lineOf(SUM, "    H : N1' + (s N2) = (s N3') by induction hypothesis on I.");
  const inShown = links.byCalf.get(line) || [];
  expect(inShown.length === 1 && shown.lines[inShown[0] - 1].text.trim().startsWith('let [ |- H] = sum-s-rh'), `a Calf line finds its line in the shown form (${inShown})`);

  // Beluga's mark: a line the forms share is the same text, so the same place
  const lf = belLineOf(tr, '| sum-s : ');
  const at = refusalAt(tr, { line: lf, column: 11 }, 'shown');
  const sharedAt = shown.lines.findIndex((l) => l.text.startsWith('| sum-s : ')) + 1;
  expect(at && at.line === sharedAt && shown.lines[at.line - 1].text.slice(at.from, at.to) === 'sum',
    `a line both forms share: the same part (${JSON.stringify(at)})`);
  const ck = refusalAt(tr, { line: lf, column: 11 }, 'checked');
  expect(ck && ck.line === lf && tr.lines[lf - 1].text.slice(ck.from, ck.to) === 'sum', 'in the checked form, the part Beluga named');
  // a theorem's line: the line written for the same construct, and in it the same word of the
  // justification, which the checked form only wraps in parentheses
  const ih = belLineOf(tr, '  let [ |- H] = sum!');
  const col = tr.lines[ih - 1].text.indexOf('(sum-s-rh') + 2;
  const mapped = refusalAt(tr, { line: ih, column: col }, 'shown');
  expect(mapped && shown.lines[mapped.line - 1].text.slice(mapped.from, mapped.to) === 'sum-s-rh'
    && shown.lines[mapped.line - 1].text.trim().startsWith('let [ |- H] = sum-s-rh'),
  `a theorem's line: the same word of its justification in the shown line (${JSON.stringify(mapped)})`);
  // Beluga at the parenthesis the shown form has not: the justification whole
  const paren = refusalAt(tr, { line: ih, column: col - 1 }, 'shown');
  expect(paren && shown.lines[paren.line - 1].text.slice(paren.from, paren.to) === 'sum-s-rh [ |- _] [ |- _] [ |- _] [ |- I]',
    `the checked form's parenthesis: the justification whole (${JSON.stringify(paren)})`);
  expect(refusalAt(tr, null, 'shown') === null && refusalAt(null, { line: 1, column: 1 }, 'shown') === null && refusalAt(tr, { line: 9999, column: 1 }, 'shown') === null,
    'no refusal, no elaboration, or a line Beluga was not given: no mark');
}

console.log(`test-calf-reading: ${n} checks passed (forms, links, spelling, refusal, words, empty files, navigation)`);
