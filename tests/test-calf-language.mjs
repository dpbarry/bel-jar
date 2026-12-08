// Calf in the editor: the highlighter, indentation and folding (js/editor-src/calf/calf-language.mjs,
// calf/editor-plan.md E1 and E5). The highlighter reads the reader's tokens by position on the
// line; these pin what each kind of token is, on lines from the examples, and that every line of
// the examples is read without a token left over.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StringStream } from '@codemirror/language';
import { EditorState, Text } from '@codemirror/state';
import { insertNewlineAndIndent } from '@codemirror/commands';
import { foldable, getIndentation } from '@codemirror/language';
import { calf, calfStreamParser, calfFoldRange, calfIndentFor, CALF_TOKEN_TAGS, opensBlock } from '../js/editor-src/calf/calf-language.mjs';
import { SURFACE_WORDS, translate } from '../js/editor-src/calf/elaborator.mjs';
import { checkCalfText, diagnosticAt, wasCancelled } from '../js/editor-src/calf/calf-check.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}

/** Each line's tokens, [text, kind], with the parser's state carried from line to line. */
function tokens(src) {
  const state = calfStreamParser.startState();
  return src.split('\n').map((line) => {
    const out = [];
    if (!line.trim()) { calfStreamParser.blankLine(state); return out; }
    const stream = new StringStream(line, 2, 2);
    while (!stream.eol()) {
      const kind = calfStreamParser.token(stream, state);
      const text = stream.current();
      if (!text) throw new Error(`no progress at ${stream.pos} in: ${line}`);
      if (text.trim()) out.push([text.trim(), kind]);
      stream.start = stream.pos;
    }
    return out;
  });
}
const kindsOf = (line) => tokens(line)[0];
const show = (ts) => ts.map(([x, k]) => `${x}:${k}`).join(' ');
const expectKinds = (line, want) => {
  const got = show(kindsOf(line));
  expect(got === want, `${line.trim()}\n   want ${want}\n   got  ${got}`);
};

// 1. what each token is
expectKinds("theorem val-sound : if D : E eval E' then E' value.",
  "theorem:keyword val-sound:theoremDef ::punct if:keyword D:factDef ::punct E:meta eval:null E':meta then:keyword E':meta value:null .:punct");
expectKinds('    H : E2 value by induction hypothesis on I.',
  'H:factDef ::punct E2:meta value:null by:keyword induction:keyword hypothesis:keyword on:keyword I:factRef .:punct');
expectKinds('    (suc E2) value by rule val-s on H.',
  '(:punct suc:null E2:meta ):punct value:null by:keyword rule:keyword val-s:ruleRef on:keyword H:factRef .:punct');
expectKinds('  ---------- ev-z', '----------:bar ev-z:ruleDef');
expectKinds('  exp ::= z | suc exp | lambda x. exp[x]',
  'exp:typeDef ::=:defOp z:null |:defOp suc:null exp:null |:defOp lambda:null x:null .:punct exp:null [:punct x:null ]:punct');
expectKinds('notation eval : exp eval exp', 'notation:keyword eval:typeDef ::punct exp:null eval:null exp:null');
expectKinds('  variables x : exp', 'variables:keyword x:factDef ::punct exp:null');
// every name the line declares, not only the one beside the ':' (it alone was, until 2026-12-08)
expectKinds("  variables x y z': exp", "variables:keyword x:factDef y:factDef z':factDef ::punct exp:null");
expectKinds('  variables x y : exp', 'variables:keyword x:factDef y:factDef ::punct exp:null');
expectKinds('    N1 + (s N2) = (s N3) by theorem sum-s-rh on D1, D2.',
  'N1:meta +:op (:punct s:null N2:meta ):punct =:op (:punct s:null N3:meta ):punct by:keyword theorem:keyword sum-s-rh:theoremRef on:keyword D1:factRef ,:punct D2:factRef .:punct');
expectKinds('proof by induction on D.', 'proof:keyword by:keyword induction:keyword on:keyword D:factRef .:punct');
expectKinds('  case rule', 'case:keyword rule:keyword');
expectKinds('% a comment: theorem x', '% a comment: theorem x:comment');
expectKinds('z value by rule val-z. % trailing', 'z:null value:null by:keyword rule:keyword val-z:ruleRef .:punct % trailing:comment');
{
  const ts = tokens('%{ one\n   two by rule\n}% notation n : n');
  expect(show(ts[0]) === '%{ one:comment' && show(ts[1]) === 'two by rule:comment' && show(ts[2]) === '}%:comment notation:keyword n:typeDef ::punct n:null',
    `a block comment over three lines, and code after it (${ts.map(show).join(' / ')})`);
}

// 2. every token kind is a tag, and every word Calf reads is a keyword wherever it stands
{
  const kinds = new Set(Object.keys(CALF_TOKEN_TAGS));
  for (const file of ['sum-fixed.calf', 'vsound-fixed.calf', 'two-places.calf']) {
    const ts = tokens(read(`calf/examples/${file}`)).flat();
    const stray = ts.filter(([, k]) => k !== null && !kinds.has(k));
    expect(!stray.length, `${file}: every kind is in CALF_TOKEN_TAGS (${show(stray)})`);
    const mis = ts.filter(([x, k]) => k !== 'comment' && SURFACE_WORDS.includes(x) && k !== 'keyword');
    expect(!mis.length, `${file}: Calf's words are keywords (${show(mis)})`);
  }
}

// 3. indentation: the line after an opener goes one step in; after qed, none; else as above
{
  for (const [line, opens] of [['syntax', true], ['proof', true], ['notation eval : exp eval exp', true], ['  case rule', true],
    ['  case (s N)', true], ['proof by induction on D.', true], ['    D2 by case analysis on N.', true],
    ['theorem t : if D : J', true], ['theorem t : J.', false], ['  z value by rule val-z.', false], ['  ---- ev-z', false], ['qed', false]]) {
    expect(opensBlock(line) === opens, `opensBlock(${JSON.stringify(line)}) is ${opens}`);
  }
  const doc = Text.of(read('calf/examples/vsound-fixed.calf').split('\n'));
  const at = (k) => calfIndentFor(doc, k, 2);
  const lineOf = (s) => { for (let k = 1; k <= doc.lines; k++) if (doc.line(k).text === s) return k; throw new Error(`no line ${s}`); };
  expect(at(lineOf('syntax') + 1) === 2, 'under syntax, two spaces');
  expect(at(lineOf('proof by induction on D.') + 1) === 2, "under 'proof by induction', two spaces");
  expect(at(lineOf('    I : E1 eval E2') ) === 4, "under 'case rule', four spaces");
  expect(at(lineOf('    H : E2 value by induction hypothesis on I.') + 1) === 4, 'after a fact, the same');
  const state = EditorState.create({ doc: 'proof by induction on D.\n', extensions: [calf()] });
  expect(getIndentation(state, state.doc.line(2).from) === 2, `the editor asks the Calf rule (${getIndentation(state, state.doc.line(2).from)})`);
  const afterQed = EditorState.create({ doc: 'proof\n  x by rule r.\nqed\n', extensions: [calf()] });
  expect(getIndentation(afterQed, afterQed.doc.line(4).from) === 0, 'after qed, the margin');

  // Enter, as the editor runs it: the break does not exist yet when the rule is asked (found in
  // Chrome by probe:calf; the line that existed already, above, did not show it).
  const enterAtEndOf = (src, lineText) => {
    const at = src.split('\n').indexOf(lineText);
    if (at < 0) throw new Error(`no line ${lineText}`);
    const pos = src.split('\n').slice(0, at + 1).join('\n').length;
    let st = EditorState.create({ doc: src, selection: { anchor: pos }, extensions: [calf()] });
    insertNewlineAndIndent({ state: st, dispatch: (tr) => { st = tr.state; } });
    return st.doc.line(at + 2).text;
  };
  const VS = read('calf/examples/vsound-fixed.calf');
  for (const [lineText, want] of [['proof by induction on D.', '  '], ['syntax', '  '],
    ['    H : E2 value by induction hypothesis on I.', '    '], ['qed', ''], ['  case rule', '    ']]) {
    const got = enterAtEndOf(VS, lineText);
    expect(got === want, `Enter after ${JSON.stringify(lineText.trim())}: ${JSON.stringify(want)} (${JSON.stringify(got)})`);
  }
}

// 4. folding: a line folds over the lines indented under it
{
  const src = read('calf/examples/vsound-fixed.calf');
  const doc = Text.of(src.split('\n'));
  const k = (s) => { for (let j = 1; j <= doc.lines; j++) if (doc.line(j).text === s) return j; throw new Error(s); };
  const r = calfFoldRange(doc, k('proof by induction on D.'));
  expect(r && doc.lineAt(r.to).number === k('qed') - 2, `the proof folds to its last line before qed (${r && doc.lineAt(r.to).number})`);
  const s = calfFoldRange(doc, k('syntax'));
  expect(s && doc.lineAt(s.to).number === k('syntax') + 2, 'syntax folds its two lines');
  expect(calfFoldRange(doc, k('qed')) === null, 'qed folds nothing');
  const state = EditorState.create({ doc: src, extensions: [calf()] });
  const line = state.doc.line(k('syntax'));
  expect(!!foldable(state, line.from, line.to), 'the editor asks the Calf fold');
}

// 5. the check (js/editor-src/calf/calf-check.mjs): each verdict, at its line, in whose words
{
  const SRC = read('calf/examples/sum-fixed.calf');
  const doc = Text.of(SRC.split('\n'));
  let asked = 0;
  const ok = async () => { asked++; return { ok: true, output: 'ok' }; };

  const accepted = await checkCalfText(SRC, ok);
  expect(accepted.status === 'accepted' && !accepted.problems.length && asked === 1 && accepted.tr && accepted.tr.bel,
    `accepted: no problem, Beluga asked once, the elaboration kept (${accepted.status})`);

  asked = 0;
  const broken = SRC.replace('proof by induction on D1.', 'proof by induction on.');
  const lineOfBroken = broken.split('\n').findIndex((l) => l.includes('proof by induction on.')) + 1;
  const declined = await checkCalfText(broken, ok);
  expect(declined.status === 'declined' && asked === 0, `declined: Beluga never asked (${declined.status}, asked ${asked})`);
  expect(declined.problems.length === 1 && declined.problems[0].by === 'calf' && declined.problems[0].line === lineOfBroken,
    `declined: one problem, Calf's, at the line (${JSON.stringify(declined.problems)} vs ${lineOfBroken})`);

  const tr = accepted.tr;
  const refusal = async () => ({ ok: false, output: 'File "input.bel", line 44, column 1\nError: Something new.' });
  const refused = await checkCalfText(SRC, refusal);
  expect(refused.status === 'refused' && refused.problems[0].line === tr.lines[43].src && refused.problems[0].by === 'beluga'
    && refused.problems[0].message === 'Beluga reports: Something new.',
    `refused: at the .calf line that Beluga line came from, in explain's words (${JSON.stringify(refused.problems)})`);

  const failed = await checkCalfText(SRC, async () => { throw new Error('worker gone'); });
  expect(failed.status === 'unchecked' && failed.problems.length === 1 && failed.problems[0].severity === 'warning'
    && /Not checked/.test(failed.problems[0].message) && /worker gone/.test(failed.problems[0].message),
    `unchecked: a warning says so, never silence that reads as checked (${JSON.stringify(failed.problems)})`);
  expect(!wasCancelled(failed), 'a failure is not a cancellation');
  const cancelled = await checkCalfText(SRC, async () => { const e = new Error('Beluga check cancelled'); e.isBelugaCancelled = true; throw e; });
  expect(wasCancelled(cancelled), 'a cancellation is known as one');

  const d = diagnosticAt(doc, { line: 2, message: 'm', by: 'calf' });
  expect(d.from === doc.line(2).from + (doc.line(2).text.length - doc.line(2).text.trimStart().length) && d.to === doc.line(2).to
    && d.severity === 'error' && d.source === 'Calf', `a diagnostic covers its line's text, after the indent (${JSON.stringify(d)})`);
  expect(diagnosticAt(doc, { line: 1, message: 'm', by: 'beluga', severity: 'warning' }).severity === 'warning'
    && diagnosticAt(doc, { line: 1, message: 'm', by: 'beluga' }).source === 'Beluga', 'severity and source carry through');
  expect(diagnosticAt(doc, { line: doc.lines + 40, message: 'm' }).to === doc.length && diagnosticAt(doc, { line: null, message: 'm' }).from === 0,
    'a line past the end is the last line; no line is the first');
}

// 6. the Beluga reading's links, spelling and words: tests/test-calf-reading.mjs

console.log(`test-calf-language: ${n} checks passed (token kinds, keywords, indentation, folding, the check)`);
