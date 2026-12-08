// Calf with Beluga deciding (calf/calf.mjs, calf/contract.md), on the stable build.
//
//   1. sum-fixed.calf is accepted
//   2. (gone: sum.calf, the original in Calf with its typo, was a fabrication; the typo is the
//      first seeded fault below)
//   3. seeded faults in sum-fixed.calf, each refused at its line, in Calf's words (D10):
//      the typo Sasybel's sum.sbel let through for fifteen years at its line 52, because it
//      never wrote the stated judgment down; a stated line its justification does not give, a case that does not prove its goal,
//      a missing case, a drawing that is not an instance of its rule, an induction
//      hypothesis on something not smaller
//   4. the forms sum-fixed does not use are accepted: citations, two hypotheses, a split
//      that is not the last line, a split inside a case, an unnamed premise in a drawing,
//      'proof by' a rule
//   5. calf/evidence: every file gets the verdict the contract records (§1)
//   6. binders (D13): vsound-fixed.calf and two-places.calf are accepted; seeded faults in
//      vsound-fixed.calf, each at its line in the author's notation; the two F8 holes, accepted
//      as the contract records; the binder forms vsound-fixed does not use
//   9. the shown form (D15): for every program this file has Beluga accept, Beluga accepts its
//      shown form too, the checks erased (`shownToo`, called beside each); each place the shown
//      form keeps a check or writes a fact in place, in both forms; and Beluga's mark, carried
//      into the shown form, on the term it named
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, checkAsync, loadChecker, translate } from '../calf/calf.mjs';
import { EVIDENCE, runEvidence } from '../calf/evidence/run.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}

const checkBel = await loadChecker('stable');
const FIXED = read('calf/examples/sum-fixed.calf');
const said = (r) => (r.ok ? 'accepted' : `${r.by}:${r.line}: ${r.message}${r.raw ? ` [${r.raw.replace(/\s+/g, ' ').slice(0, 200)}]` : ''}`);
// D15: what Beluga accepts with the checks Calf adds, it accepts with them erased
let shownChecked = 0;
function shownToo(src, what) {
  const r = checkBel(translate(src).shown.bel);
  shownChecked += 1;
  expect(r.ok, `${what}: its shown form is accepted too (${r.ok ? '' : String(r.output).replace(/\s+/g, ' ').slice(0, 300)})`);
}

// 1
expect(check(FIXED, checkBel).ok, 'sum-fixed.calf is accepted');
shownToo(FIXED, 'sum-fixed.calf');

// 3. seeded faults: [what, from, to, line, message]
const FAULTS = [
  ["sum.sbel's typo (its line 52): a rule on a fact, stated wrong", '(s N) + (s z) = (s (s N)) by rule sum-s on F.', '(s N) + (s N) = (s (s N)) by rule sum-s on F.',
    49, 'this line states (s N) + (s N) = (s (s N)), but rule sum-s on F gives (s N) + (s z) = (s (s N))'],
  ['a last line that is not the goal', 'd2: (z) + (s z) = (s z) by rule sum-z.', 'd2: z + z = z by rule sum-z.',
    45, 'this line states z + z = z, but this case has to prove z + (s z) = (s z) (line 42, in this case)'],
  ["a theorem's last line that is not its statement", 'theorem z_less_s_z: z < (s z).', 'theorem z_less_s_z: z < (s (s z)).',
    37, 'this line states z < (s z), but the theorem (line 34) concludes z < (s (s z))'],
  ['a rule fact stated wrong', 'dsolve : z < (s z) by rule less-one.', 'dsolve : z < (s (s z)) by rule less-one.',
    37, 'this line states z < (s (s z)), but rule less-one gives z < (s z)'],
  ['an induction hypothesis stated wrong', "H : N1' + (s N2) = (s N3') by induction hypothesis on I.", "H : N1' + N2 = (s N3') by induction hypothesis on I.",
    68, "this line states N1' + N2 = (s N3'), but the induction hypothesis on I gives N1' + (s N2) = (s N3')"],
  ['a missing constructor case', '  case z\n    d2: (z) + (s z) = (s z) by rule sum-z.\n\n', '',
    42, 'missing case: constructor z'],
  ['a missing rule case', '  case rule\n    --------------------- sum-z\n    z + N = N\n\n    dz1 : z + (s N) = (s N) by rule sum-z.\n\n', '',
    55, 'missing case: rule sum-z'],
  ["a drawn conclusion that is not the rule's", '    z + N = N\n', '    z + N = (s N)\n',
    57, 'this case is not an instance of rule sum-z: it draws z + N = (s N), but sum-z concludes z + N = N'],
  ["a drawn premise that is not the rule's", "    I : N1' + N2 = N3'", "    I : N1' + N2 = N1'",
    63, "this case is not an instance of rule sum-s: it draws (s N1') + N2 = (s N3'), but from the premise drawn, sum-s concludes (s N1') + N2 = (s N1')"],
  ['a drawing narrower than its rule', '    z + N = N\n\n    dz1 : z + (s N) = (s N) by rule sum-z.',
    '    z + (s N) = (s N)\n\n    dz1 : z + (s (s N)) = (s (s N)) by rule sum-z.',
    55, 'missing case: rule sum-z, beyond the instance drawn at line 57'],
  ['the induction hypothesis on the induction variable itself',
    '  case (s N)\n    F : N + (s z) = (s N) by induction hypothesis on N.\n    (s N) + (s z) = (s (s N)) by rule sum-s on F.',
    '  case (s M)\n    N + (s z) = (s N) by induction hypothesis on N.',
    48, "the induction hypothesis is used on 'N' itself; it applies only to something smaller (the induction on 'N' is at line 42)"],
];
for (const [what, from, to, line, message] of FAULTS) {
  expect(FIXED.split(from).length === 2, `${what}: the seed text occurs once in sum-fixed.calf`);
  const r = check(FIXED.replace(from, to), checkBel);
  expect(!r.ok && r.by === 'beluga' && r.line === line && r.message === message, `${what}: line ${line}, "${message}" (${said(r)})`);
}

// 4. forms sum-fixed does not use, appended to it: [what, text, null | [line within text, message]]
const base = FIXED.split('\n').length - 1;
const EXTRAS = [
  ['a theorem with no arguments, cited', `theorem uses : z < (s z).
proof
  d : z < (s z) by theorem z_less_s_z.
qed`, null],
  ["'proof by' a rule", `theorem uses : z < (s z).
proof by rule less-one.
qed`, null],
  ['two hypotheses, and lemma', `theorem twice : if D : N1 + N2 = N3 and E : N1 + N2 = N3 then N1 + (s (s N2)) = (s (s N3)).
proof
  a : N1 + (s N2) = (s N3) by theorem sum-s-rh on D.
  N1 + (s (s N2)) = (s (s N3)) by lemma sum-s-rh on a.
qed`, null],
  ['a split whose statement is wrong', `theorem t : if N : n then N + (s z) = (s N).
proof
  x : N + (s z) = (s (s N)) by induction on N.
    case z
      z + (s z) = (s z) by rule sum-z.
    case (s M)
      (s M) + (s z) = (s (s M)) by theorem plus1 on M.
qed`, [5, `this line states z + (s z) = (s z), but this case has to prove z + (s z) = (s (s z)) (line ${base + 3}, in this case)`]],
  ['a split that is not the last line', `theorem t : if N : n then N + (s z) = (s N).
proof
  y : N + (s z) = (s N) by case analysis on N.
    case z
      z + (s z) = (s z) by rule sum-z.
    case (s M)
      (s M) + (s z) = (s (s M)) by theorem plus1 on N.
  N + (s z) = (s N) by rule sum-z on y.
qed`, [8, 'rule sum-z has 0 premises, but 1 fact is cited']],
  ['a split inside a case', `theorem t : if N : n and M : n then N + (s z) = (s N).
proof by case analysis on N.
  case z
    w : z + (s z) = (s z) by case analysis on M.
      case z
        z + (s z) = (s z) by rule sum-z.
      case (s K)
        z + (s z) = (s z) by rule sum-z.
  case (s P)
    (s P) + (s z) = (s (s P)) by theorem plus1 on N.
qed`, null],
  ['a drawing with an unnamed premise', `theorem t : if D : N1 < N2 then N1 < (s N2).
proof by case analysis on D.
  case rule
    ------ less-one
    m < (s m)

    a : m < (s m) by rule less-one.
    b : (s m) < (s (s m)) by rule less-one.
    m < (s (s m)) by rule less-transitive on a, b.
  case rule
    p : a1 < a3
    a3 < a2
    ---- less-transitive
    a1 < a2

    q : a2 < (s a2) by rule less-one.
    a1 < (s a2) by rule less-transitive on D, q.
qed`, null],
  ['a citation stated wrong', `theorem twice : if D : N1 + N2 = N3 then N1 + (s (s N2)) = (s (s N3)).
proof
  a : N1 + (s N2) = (s N3) by theorem sum-s-rh on D.
  N1 + (s (s N2)) = (s N3) by lemma sum-s-rh on a.
qed`, [4, 'this line states N1 + (s (s N2)) = (s N3), but theorem sum-s-rh on a gives N1 + (s (s N2)) = (s (s N3))']],
  ['a fact of the wrong judgment as a premise', `theorem t : if D : N1 + N2 = N3 and L : N1 < N2 then N1 < (s N2).
proof
  q : N2 < (s N2) by rule less-one.
  N1 < (s N2) by rule less-transitive on D, q.
qed`, [4, "'D' does not fit rule less-transitive here: 'D' is N1 + N2 = N3, and rule less-transitive needs n1 < n3 there"]],
];
for (const [what, text, refused] of EXTRAS) {
  const r = check(`${FIXED}${text}\n`, checkBel);
  if (!refused) {
    expect(r.ok, `${what}: accepted (${said(r)})`);
    shownToo(`${FIXED}${text}\n`, what);
  } else {
    const [at, message] = refused;
    expect(!r.ok && r.line === base + at && r.message === message, `${what}: line ${base + at}, "${message}" (${said(r)})`);
  }
}
// the non-last split again, used rightly: the fact it names is cited
const used = check(`${FIXED}theorem t : if N : n then (s N) + (s z) = (s (s N)).
proof
  y : N + (s z) = (s N) by case analysis on N.
    case z
      z + (s z) = (s z) by rule sum-z.
    case (s M)
      (s M) + (s z) = (s (s M)) by theorem plus1 on N.
  (s N) + (s z) = (s (s N)) by rule sum-s on y.
qed
`, checkBel);
expect(used.ok, `a split that is not the last line, then cited: accepted (${said(used)})`);

// 5. the evidence
for (const r of await runEvidence('stable')) {
  const e = EVIDENCE[r.file];
  expect(r.ok, `calf/evidence/${r.file}: ${e.expect}${e.line ? ` at line ${e.line}` : ''} (got ${r.verdict}${r.line ? ` at line ${r.line}` : ''})`);
}

// 6. binders (D13)
const VFIXED = read('calf/examples/vsound-fixed.calf');
expect(check(VFIXED, checkBel).ok, `vsound-fixed.calf is accepted (${said(check(VFIXED, checkBel))})`);
expect(check(read('calf/examples/two-places.calf'), checkBel).ok, 'two-places.calf is accepted');
shownToo(VFIXED, 'vsound-fixed.calf');
shownToo(read('calf/examples/two-places.calf'), 'two-places.calf');

const EV_Z_CASE = '  case rule\n    ---------- ev-z\n    z eval z\n\n    z value by rule val-z.\n\n';
const EV_APP_CASE = "  case rule\n    D1 : E1 eval (lambda x. E3[x])\n    D2 : E2 eval E2'\n    D3 : E3[E2'] eval E1'\n    -------------------------------- ev-app\n    (app E1 E2) eval E1'\n\n    E1' value by induction hypothesis on D3.\n\n";
const VFAULTS = [
  // `_`: a name Beluga made up for the let-bound H's index, which no line the author wrote lets Calf learn (D10)
  ['a stated line its rule does not give', '(suc E2) value by rule val-s on H.', '(suc E1) value by rule val-s on H.',
    60, 'this line states (suc E1) value, but rule val-s on H gives (suc _) value'],
  ['an induction hypothesis stated wrong', 'H : E2 value by induction hypothesis on I.', 'H : E1 value by induction hypothesis on I.',
    59, 'this line states E1 value, but the induction hypothesis on I gives E2 value'],
  ['an induction hypothesis stated wrong, under a binder', "E1' value by induction hypothesis on D3.", '(lambda x. E3[x]) value by induction hypothesis on D3.',
    75, "this line states (lambda x. E3[x]) value, but the induction hypothesis on D3 gives E1' value"],
  ['the induction hypothesis on a derivation of something else', "E1' value by induction hypothesis on D3.", "E1' value by induction hypothesis on D1.",
    75, "this line states E1' value, but the induction hypothesis on D1 gives (lambda x. E3[x]) value"],
  ['a last line that is not the goal, under a binder', '(lambda x. E1[x]) value by rule val-lam.', '(lambda x. E1[z]) value by rule val-lam.',
    66, 'this line states (lambda x. E1[z]) value, but this case has to prove (lambda x. E1[x]) value (line 46, in this case)'],
  ['a drawn premise with the wrong substitution', "D3 : E3[E2'] eval E1'", "D3 : E3[E2] eval E1'",
    68, "this case is not an instance of rule ev-app: it draws premise 3 as E3[E2] eval E1', and ev-app's premise 3 is E[E2'] eval E1'"],
  ["a drawn conclusion that is not the rule's", '    (lambda x. E1[x]) eval (lambda x. E1[x])\n\n    (lambda x. E1[x]) value', '    (lambda x. E1[x]) eval z\n\n    (lambda x. E1[x]) value',
    62, 'this case is not an instance of rule ev-lam: it draws (lambda x. E1[x]) eval z, but ev-lam concludes (lambda x. E1[x]) eval (lambda x. E1[x])'],
  ['ev-lam drawn narrower than its rule (the constant functions)',
    '    (lambda x. E1[x]) eval (lambda x. E1[x])\n\n    (lambda x. E1[x]) value by rule val-lam.',
    '    (lambda x. E1) eval (lambda x. E1)\n\n    (lambda x. E1) value by rule val-lam.',
    46, 'missing case: rule ev-lam, beyond the instance drawn at line 62'],
  ['the induction hypothesis on the induction variable itself', "E1' value by induction hypothesis on D3.", "E1' value by induction hypothesis on D.",
    75, "the induction hypothesis is used on 'D' itself; it applies only to something smaller (the induction on 'D' is at line 46)"],
  ['a missing case for a first-order rule', EV_Z_CASE, '', 46, 'missing case: rule ev-z'],
];
for (const [what, from, to, line, message] of VFAULTS) {
  expect(VFIXED.split(from).length === 2, `vsound, ${what}: the seed text occurs once in vsound-fixed.calf`);
  const r = check(VFIXED.replace(from, to), checkBel);
  expect(!r.ok && r.by === 'beluga' && r.line === line && r.message === message, `vsound, ${what}: line ${line}, "${message}" (${said(r)})`);
}
// F8 (contract §1): Beluga does not check coverage for a rule whose premise substitutes into a
// metavariable, so these false proofs are accepted. A row that fails here means Beluga changed:
// revisit F8 and these rows together.
const F8_HOLES = [
  ['a missing ev-app case', EV_APP_CASE, ''],
  ["vsound.sbel's ev-let drawing (its line 106), seeded: narrower than its rule", 'H : E1 eval V1', "H : E1 eval E1'"],
];
for (const [what, from, to] of F8_HOLES) {
  expect(VFIXED.split(from).length === 2, `F8, ${what}: the seed text occurs once in vsound-fixed.calf`);
  const r = check(VFIXED.replace(from, to), checkBel);
  expect(r.ok, `F8, ${what}: accepted, as contract F8 records (${said(r)})`);
  shownToo(VFIXED.replace(from, to), `F8, ${what}`);
}

// forms vsound-fixed does not use, appended to it: [what, text, null | [line within text, message]]
const VBASE = VFIXED.split('\n').length - 1;
const EXP_CASES = (lam) => `theorem any : if E : exp then z value.
proof by case analysis on E.
  case z
    z value by rule val-z.
  case (suc E1)
    z value by rule val-z.
  case ${lam}
    z value by rule val-z.
  case (app E1 E2)
    z value by rule val-z.
  case (let E1 = y in E2[y])
    z value by rule val-z.
qed`;
const VEXTRAS = [
  ['an inversion with a binder in its statement, and a citation of it', `theorem lam-value : if D : (lambda x. E[x]) eval V then V value.
proof by case analysis on D.
  case rule
    -------- ev-lam
    (lambda x. E1[x]) eval (lambda x. E1[x])

    (lambda x. E1[x]) value by rule val-lam.
qed
theorem lam-value2 : if D : (lambda y. E[y]) eval V then V value.
proof by theorem lam-value on D.
qed`, null],
  ['a split on an expression, with a case for each constructor', EXP_CASES('(lambda y. E1[y])'), null],
  ['a case for lambda drawn as the constant functions only', EXP_CASES('(lambda y. E1)'), [2, `missing case: constructor lambda, beyond the instance drawn at line ${VBASE + 7}`]],
  ["a missing case for let, named as the author writes it, not as Beluga's let!",
    EXP_CASES('(lambda y. E1[y])').replace('  case (let E1 = y in E2[y])\n    z value by rule val-z.\n', ''), [2, 'missing case: constructor let']],
  ['a metavariable with no places under a binder', `theorem const : if E : exp then (lambda x. E) value.
proof
  (lambda x. E) value by rule val-lam.
qed`, null],
  ['the same, stated wrong', `theorem const : if E : exp then (lambda x. E) value.
proof
  (lambda x. (suc E)) value by rule val-lam.
qed`, [3, `this line states (lambda x. (suc E)) value, but the theorem (line ${VBASE + 1}) concludes (lambda x. E) value`]],
  ["Beluga's E[] read back as the author's E", `theorem c1 : if E : exp then (lambda x. E) value.
proof
  (lambda x. E) value by rule val-lam.
qed
theorem c2 : if E : exp then (lambda x. (suc E)) value.
proof
  (lambda x. (suc E)) value by theorem c1 on E.
qed`, [7, 'this line states (lambda x. (suc E)) value, but theorem c1 on E gives (lambda x. E) value']],
  ['a hypothesis metavariable with a place, cited', `theorem lv : if E : exp and D : (lambda x. E[x]) eval V then V value.
proof by case analysis on D.
  case rule
    -------- ev-lam
    (lambda x. E1[x]) eval (lambda x. E1[x])

    (lambda x. E1[x]) value by rule val-lam.
qed
theorem lv2 : if E : exp and D : (lambda y. E[y]) eval V then V value.
proof by theorem lv on E, D.
qed`, null],
  ['a substitution the author writes in a drawing', `theorem sub : if D : (app (lambda x. E[x]) E2) eval V then V value.
proof by case analysis on D.
  case rule
    D1 : (lambda x. E[x]) eval (lambda x. E3[x])
    D3 : E2 eval E2'
    D4 : E3[E2'] eval V
    -------- ev-app
    (app (lambda x. E[x]) E2) eval V

    V value by theorem val-sound on D4.
qed`, null],
];
for (const [what, text, refused] of VEXTRAS) {
  const r = check(`${VFIXED}${text}\n`, checkBel);
  if (!refused) {
    expect(r.ok, `vsound, ${what}: accepted (${said(r)})`);
    shownToo(`${VFIXED}${text}\n`, `vsound, ${what}`);
  } else {
    const [at, message] = refused;
    expect(!r.ok && r.line === VBASE + at && r.message === message, `vsound, ${what}: line ${VBASE + at}, "${message}" (${said(r)})`);
  }
}

// 7. checkAsync, the editor's path (its checker answers on a worker): the same verdict as check,
//    for a file accepted, a fault Beluga refuses and one Calf declines; and the translation it checked
{
  const later = (r) => new Promise((done) => setTimeout(() => done(r), 1));
  const asyncBel = (bel) => later(checkBel(bel));
  const same = (a, b) => a.ok === b.ok && a.by === b.by && a.line === b.line && a.message === b.message && a.bel === b.bel;
  const fault = FIXED.replace('(s N) + (s z) = (s (s N)) by rule sum-s on F.', '(s N) + (s N) = (s (s N)) by rule sum-s on F.');
  const declined = FIXED.replace('proof by induction on D1.', 'proof by induction on Q.');
  for (const [what, src] of [['accepted', FIXED], ['refused by Beluga', fault], ['declined by Calf', declined], ['vsound, accepted', VFIXED]]) {
    const a = check(src, checkBel);
    const b = await checkAsync(src, asyncBel);
    expect(same(a, b), `checkAsync, ${what}: as check (${said(a)} / ${said(b)})`);
    expect(a.by === 'calf' || (b.tr && b.tr.bel === b.bel && b.tr.lines.length > 0), `checkAsync, ${what}: carries the translation it checked`);
  }
}

// 8. the reading (js/editor-src/calf/reading-model.mjs): the Beluga it draws and Download saves is
//    spelled with glyphs, and is still Beluga that Beluga accepts; where Beluga refuses, the place
//    it names is found in the spelled text, on what Beluga was looking at
{
  const { ALIAS_PAIRS } = await import('../js/editor-src/alias-map.mjs');
  const { readingGlyphs, spellBeluga, refusalIn, refusalSpan } = await import('../js/editor-src/calf/reading-model.mjs');
  const glyphs = readingGlyphs(ALIAS_PAIRS);
  const { translate } = await import('../calf/calf.mjs');
  for (const f of ['sum-fixed', 'vsound-fixed', 'two-places']) {
    const tr = translate(read(`calf/examples/${f}.calf`));
    const shown = spellBeluga(tr.bel, glyphs).text;
    expect(/[⊢→⇒]/.test(shown) && !/->|\|-|=>/.test(shown), `${f}: the reading is spelled with glyphs, none left in ASCII`);
    const r = checkBel(shown);
    expect(r.ok, `${f}: the glyph-spelled Beluga, as downloaded, is accepted (${r.ok ? '' : r.output.slice(0, 300)})`);
  }
  // A fault Beluga refuses: its column, read through the spelling, starts the very term it named.
  const src = VFIXED.replace('H : E2 value by induction hypothesis on I.', 'H : E1 value by induction hypothesis on I.');
  const tr = translate(src);
  const r = checkBel(tr.bel);
  const said = refusalIn(r.output);
  expect(!r.ok && said && said.line > 0 && /Expected type/.test(said.message) && !/^File|^Error/m.test(said.message),
    `Beluga's refusal is read: its line, column and words (${JSON.stringify(said)})`);
  const ascii = tr.bel.split('\n')[said.line - 1];
  const spelled = spellBeluga(tr.bel, glyphs);
  const shownLine = spelled.text.split('\n')[said.line - 1];
  const span = refusalSpan(shownLine, spelled.columns[said.line - 1][said.column - 1]);
  const asciiSpan = refusalSpan(ascii, said.column - 1);
  expect(shownLine.slice(span.from, span.to) === spellBeluga(ascii.slice(asciiSpan.from, asciiSpan.to), glyphs).text
    && shownLine.slice(span.from, span.to) === 'val-sound',
    `the mark is the term Beluga named, glyphs or not (${JSON.stringify(shownLine.slice(span.from, span.to))})`);
}

// 9. the shown form (D15)
{
  const C = await import('./_calf-shown-cases.mjs');
  for (const [what, text] of Object.entries(C.SHOWN_CASES)) {
    const src = `${FIXED}${text}\n`;
    const r = check(src, checkBel);
    expect(r.ok, `D15 ${what}: accepted (${said(r)})`);
    shownToo(src, `D15 ${what}`);
  }
  shownToo(`${FIXED}theorem t : if N : n then (s N) + (s z) = (s (s N)).
proof
  y : N + (s z) = (s N) by case analysis on N.
    case z
      z + (s z) = (s z) by rule sum-z.
    case (s M)
      (s M) + (s z) = (s (s M)) by theorem plus1 on N.
  (s N) + (s z) = (s (s N)) by rule sum-s on y.
qed
`, 'a split that is not the last line, then cited');
  // sum-fixed, 5 extras, the split cited, vsound-fixed, two-places, 2 F8 holes, 5 vsound extras, 14 D15 cases
  expect(shownChecked === 30, `the shown form of every program accepted above is accepted (${shownChecked} of 30)`);

  // Beluga refuses the checked form; the shown form carries the mark to the same term
  const { refusalIn, refusalAt } = await import('../js/editor-src/calf/reading-model.mjs');
  const markIn = (src, form) => {
    const tr = translate(src);
    const out = checkBel(tr.bel);
    const at = refusalAt(tr, refusalIn(out.output), form);
    const f = form === 'shown' ? tr.shown : tr;
    return at && f.lines[at.line - 1].text.slice(at.from, at.to);
  };
  // an induction hypothesis stated wrong: the same word in both forms
  const ih = VFIXED.replace('H : E2 value by induction hypothesis on I.', 'H : E1 value by induction hypothesis on I.');
  expect(markIn(ih, 'checked') === 'val-sound' && markIn(ih, 'shown') === 'val-sound',
    `a line stated wrong: both forms mark the same word (${markIn(ih, 'checked')}; ${markIn(ih, 'shown')})`);
  // a last line that is not its case's goal: the statement Beluga named is erased, so the justification
  const goal = VFIXED.replace('(lambda x. E1[x]) value by rule val-lam.', '(lambda x. E1[z]) value by rule val-lam.');
  expect(markIn(goal, 'shown') === '[ |- val-lam]', `a last line that is not the goal: its justification (${markIn(goal, 'shown')})`);
  // a drawing that is not its rule's: the case's pattern
  const drawn = VFIXED.replace("D3 : E3[E2'] eval E1'", "D3 : E3[E2] eval E1'");
  expect(markIn(drawn, 'shown') === '[ |- ev-app D1 D2 D3]', `a drawing not of its rule: the shown pattern (${markIn(drawn, 'shown')})`);
  // a rule fact stated wrong, written in place in the shown form: the term where it is written
  const placed = `${FIXED}${C.INPLACE.replace('a : (s N1) + N2 = (s N3) by rule sum-s on D.', 'a : (s N1) + N2 = (s (s N3)) by rule sum-s on D.')}\n`;
  expect(markIn(placed, 'shown') === '(sum-s D)', `a fact written in place: its term (${markIn(placed, 'shown')})`);
}

console.log(`test-calf-beluga: ${n} checks passed`);
