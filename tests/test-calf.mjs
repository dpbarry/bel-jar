// Calf's elaborator on its own, no Beluga (calf/calf.mjs, calf/contract.md).
//
//   1. sum-fixed.calf elaborates to calf/evidence/target-sum.bel, the target written by hand
//      from the contract's table before the code, byte for byte
//   2. the output depends on nothing but the source (R4): twice, and with CRLF line ends
//   3. a line stated wrong elaborates (sum.sbel's typo, seeded at line 49): refusing it is
//      Beluga's job, not Calf's
//   4. every theorem line maps back to the .calf line it came from
//   5. the surface (D14): hypotheses joined by 'and', 'proof by' against 'proof' with one line,
//      a statement continued on the line under it, comments, blank lines
//   6. what Calf itself refuses, each at its line: names, arities, categories, the induction,
//      the layout; and R3, nothing partial: every one-token deletion, cut and duplication of
//      sum-fixed.calf elaborates or declines at a line
//   7. unrecognised Beluga output comes back as "Beluga reports:" at the line it maps to
//   8. binders (D13): vsound-fixed.calf elaborates to calf/evidence/target-vsound.bel, written
//      by hand first; two places, E[] under a binder, the filler [x:exp |- _]; what Calf
//      refuses about binders, each at its line; R3 over vsound-fixed.calf
//  10. the shown form (D15): sum-fixed and vsound-fixed show as calf/evidence/shown-*.bel,
//      written by hand first; nothing of the checks left in them; and where a check stays: a
//      split before the last line, a rule fact Beluga would have to infer, a name a drawing
//      binds, a name rebound before a use; a rule fact written where it is used, and linked there
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Decline, SURFACE_WORDS, explain, translate } from '../calf/calf.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}
const declined = (src) => {
  try { translate(src); } catch (e) { if (e instanceof Decline) return e; throw e; }
  return null;
};

const FIXED = read('calf/examples/sum-fixed.calf');
const TARGET = read('calf/evidence/target-sum.bel');

// 1. the golden target
const fixed = translate(FIXED);
expect(fixed.bel === TARGET, 'sum-fixed.calf elaborates to target-sum.bel exactly');
expect(fixed.lines[0].text === '--coverage', 'the first line is --coverage (D8)');

// 2. determinism
expect(translate(FIXED).bel === fixed.bel, 'a second elaboration is identical');
expect(translate(FIXED.replace(/\n/g, '\r\n')).bel === fixed.bel, 'CRLF line ends change nothing');

// 3. a line stated wrong, seeded: the typo Sasybel's sum.sbel has at its line 52
const LINE49 = '(s N) + (s z) = (s (s N)) by rule sum-s on F.';
expect(FIXED.split(LINE49).length === 2 && FIXED.split('\n')[48].trim() === LINE49, 'the seed is line 49 of sum-fixed.calf, once');
const seeded = translate(FIXED.replace(LINE49, '(s N) + (s N) = (s (s N)) by rule sum-s on F.'));
const at49 = seeded.lines.filter((l) => l.src === 49);
expect(at49.length === 1 && at49[0].text === '  sum! [ |- s N] [ |- s N] [ |- s (s N)] [ |- sum-s F]);',
  `line 49 stated wrong becomes one restate that states what the author wrote (${at49.map((l) => l.text)})`);

// 4. the source map: from the first theorem on, every Beluga line names its .calf line
const firstThm = fixed.lines.findIndex((l) => l.text.startsWith('rec z_less_s_z'));
const unmapped = fixed.lines.slice(firstThm).filter((l) => l.text && !l.src);
expect(firstThm > 0 && !unmapped.length, `every theorem line maps to a .calf line (${unmapped.map((l) => l.text)})`);
expect(fixed.lines.find((l) => l.text.startsWith('/ total d1')).src === 55, "the totality line maps to the induction, 'proof by induction on D1.' (line 55)");
expect(fixed.lines.filter((l) => l.src === 69).length === 1, 'line 69 (J : … by rule sum-s on H) has its own Beluga line (D5)');

// 5. the surface (D14)
const two = (stmt, proof) => translate(`${FIXED}\ntheorem two : ${stmt}\n${proof}\nqed\n`).bel;
const both = two('if D : N1 + N2 = N3 and E : N1 + N2 = N3 then N1 + (s N2) = (s N3).', 'proof\n  N1 + (s N2) = (s N3) by theorem sum-s-rh on D.');
expect(both.includes('rec two : {N1 : [ |- n]} {N2 : [ |- n]} {N3 : [ |- n]} {D : [ |- sum N1 N2 N3]} {E : [ |- sum N1 N2 N3]}'),
  "hypotheses joined by 'and': every argument explicit, each after its own metavariables (D2)");
expect(both.includes('(sum-s-rh [ |- _] [ |- _] [ |- _] [ |- D])'), 'a citation passes what the author quantified, and _ for the rest (D3)');
expect(both === two('if D : N1 + N2 = N3 and E : N1 + N2 = N3 then N1 + (s N2) = (s N3).', 'proof by theorem sum-s-rh on D.'),
  "'proof by …' is the proof whose one line states the theorem's statement");
expect(both === two('\n  if D : N1 + N2 = N3 and E : N1 + N2 = N3\n  then N1 + (s N2) = (s N3).', '%{ a comment }%\n\nproof   % another\n\n  N1 + (s N2) = (s N3) by theorem sum-s-rh on D.\n'),
  'a statement on the lines under its theorem, comments and blank lines change nothing');

// 6. declines. `at` is the line within the appended text (1 = its first line).
const base = FIXED.split('\n').length - 1;
const PROOF = (line) => `proof\n  ${line}\nqed`;
const DECLINES = [
  ['a metavariable only in the conclusion (D2)', `theorem t : if D : N1 + N2 = N3 then N3 + N4 = N5.
${PROOF('N3 + N4 = N5 by rule sum-z.')}`, 1, /'N4' occurs only in what the theorem concludes/],
  ['a hypothesis with no name or category (D14)', `theorem t : if N then N + z = N.
${PROOF('N + z = N by rule sum-z.')}`, 1, /each hypothesis is named: 'D : judgment', or 'N : category' for a term/],
  ['a category the positions contradict (D1)', `theorem t : if N : bool then N + z = N.
${PROOF('N + z = N by rule sum-z.')}`, 1, /'N' is declared a bool, but it stands where a n goes/],
  ['a hypothesis on a name an earlier one already used (D2)', `theorem t : if D : N + z = N and N : n then N + z = N.
${PROOF('N + z = N by rule sum-z.')}`, 1, /'N' already occurs in an earlier hypothesis.*put 'N : n' before that hypothesis/],
  ['a constructor where another category goes (D1)', `theorem t : true + z = z.
${PROOF('true + z = z by rule sum-z.')}`, 1, /'true' is a bool, but a n goes here/],
  ['two names that are one Beluga name (D9)', `theorem t : if D : n1 + N1 = N1 then n1 + N1 = N1.
${PROOF('n1 + N1 = N1 by rule sum-z.')}`, 1, /'N1' and 'n1' would both be 'N1' in Beluga/],
  ['a name not in scope', `theorem t : if N : n then N + (s z) = (s N).
proof
  d : z + M = M by rule sum-z.
  N + (s z) = (s N) by theorem plus1 on N.
qed`, 3, /nothing named 'M' is in scope here/],
  ['an unknown rule', `theorem t : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by rule sum-q.')}`, 3, /there is no rule named 'sum-q'/],
  ['an unknown theorem', `theorem t : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by theorem plus2 on N.')}`, 3, /there is no theorem named 'plus2'/],
  ['a theorem declared below', `theorem t : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by theorem u on N.')}
theorem u : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by theorem plus1 on N.')}`, 3, /theorem u is declared below this one/],
  ['a theorem citing itself', `theorem t : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by theorem t on N.')}`, 3, /a theorem cannot cite itself/],
  ['a rule cited on too few facts', `theorem t : if N : n then (s N) + (s z) = (s (s N)).
${PROOF('(s N) + (s z) = (s (s N)) by rule sum-s.')}`, 3, /rule sum-s has 1 premise, but 0 facts are cited/],
  ['a theorem cited on too few arguments (D3)', `theorem t : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by theorem plus1.')}`, 3, /theorem plus1 takes 1 argument \(one per hypothesis\), but 0 are cited/],
  ['a drawn case with the wrong number of premises', `theorem t : if D : N1 + N2 = N3 then N1 + N2 = N3.
proof by case analysis on D.
  case rule
    ---- sum-s
    (s M1) + M2 = (s M3)
    N1 + N2 = N3 by theorem sum-s-rh on D.
qed`, 3, /rule sum-s has 1 premise, but this case draws 0/],
  ['the induction hypothesis with no induction (D7)', `theorem t : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by induction hypothesis on N.')}`, 3, /no induction is in progress/],
  ['a second induction (D7)', `theorem t : if N : n and M : n then N + (s z) = (s N).
proof by induction on N.
  case z
    y : z + (s z) = (s z) by induction on M.
      case z
        z + (s z) = (s z) by rule sum-z.
  case (s P)
    (s P) + (s z) = (s (s P)) by theorem plus1 on N.
qed`, 4, /a second induction in one theorem \(the first is at line \d+\)/],
  ['an induction on a name bound inside the proof (D7)', `theorem t : if N : n then N + (s z) = (s N).
proof by case analysis on N.
  case z
    z + (s z) = (s z) by rule sum-z.
  case (s N)
    (s N) + (s z) = (s (s N)) by induction on N.
      case z
        (s z) + (s z) = (s (s z)) by theorem plus1 on N.
qed`, 6, /the induction must be on an argument of the theorem/],
  ['an unnamed line that is not the last', `theorem t : if N : n then N + (s z) = (s N).
proof
  N + (s z) = (s N) by theorem plus1 on N.
  N + (s z) = (s N) by theorem plus1 on N.
qed`, 3, /not the last of its proof/],
  ['a rule applied to an object', `theorem t : if N : n then (s N) + (s z) = (s (s N)).
${PROOF('(s N) + (s z) = (s (s N)) by rule sum-s on N.')}`, 3, /'N' is a n, not a derivation/],
  ['a constructor case on a derivation', `theorem t : if D : N1 + N2 = N3 then N1 + N2 = N3.
proof by case analysis on D.
  case z
    N1 + N2 = N3 by theorem sum-s-rh on D.
qed`, 3, /'D' is a derivation, so its cases are rules: write 'case rule', with the rule drawn under it/],
  ['a rule case on an object', `theorem t : if N : n then N + (s z) = (s N).
proof by case analysis on N.
  case rule
    ---- sum-z
    z + M = M
    N + (s z) = (s N) by theorem plus1 on N.
qed`, 3, /'N' is a n, so its cases are its constructors: write 'case <term>'/],
  ['a drawn rule of another judgment', `theorem t : if D : N1 + N2 = N3 then N1 + N2 = N3.
proof by case analysis on D.
  case rule
    ---- less-one
    m < (s m)
    N1 + N2 = N3 by theorem sum-s-rh on D.
qed`, 4, /rule less-one concludes a 'less', but 'D' is a 'sum'/],
  ['a variable as a case', `theorem t : if N : n then N + (s z) = (s N).
proof by case analysis on N.
  case M
    N + (s z) = (s N) by theorem plus1 on N.
qed`, 3, /a case of 'N' is one of the constructors of n/],
  ["a theorem with a judgment's name", `theorem sum : z + z = z.
${PROOF('z + z = z by rule sum-z.')}`, 1, /'sum' is already declared, as a judgment/],
  ['a word Beluga reserves', `theorem case : z + z = z.
${PROOF('z + z = z by rule sum-z.')}`, 1, /'case' is a word Beluga reserves/],
  // the layout (D14)
  ["a line of a proof without its '.'", `theorem t : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by theorem plus1 on N')}`, 3, /a line of a proof ends with '\.'/],
  ["a statement without its '.'", `theorem t : if N : n then N + (s z) = (s N)
${PROOF('N + (s z) = (s N) by theorem plus1 on N.')}`, 1, /the statement of theorem t ends with '\.'/],
  ['cases not indented under their split', `theorem t : if N : n then N + (s z) = (s N).
proof by case analysis on N.
case z`, 2, /a split needs its cases, each a 'case' indented under it/],
  ["a proof with no 'qed'", `theorem t : if N : n then N + (s z) = (s N).
proof
  N + (s z) = (s N) by theorem plus1 on N.
theorem u : z < (s z).
${PROOF('z < (s z) by rule less-one.')}`, 4, /expected 'qed'/],
  ["'case rule' with no rule drawn under it", `theorem t : if D : N1 + N2 = N3 then N1 + N2 = N3.
proof by case analysis on D.
  case rule
    N1 + N2 = N3 by theorem sum-s-rh on D.
qed`, 4, /'case rule' is followed by the rule, drawn/],
  ['a line indented further than the line above it', `theorem t : if N : n then N + (s z) = (s N).
proof
  a : N + (s z) = (s N) by theorem plus1 on N.
    N + (s z) = (s N) by theorem plus1 on N.
qed`, 4, /indented further than the line above it, which has no cases/],
  ['a line under a proof that has none', `theorem t : if N : n then N + (s z) = (s N).
proof by theorem plus1 on N.
  N + (s z) = (s N) by theorem plus1 on N.
qed`, 3, /indented under 'proof by', which has no cases/],
  ['a case that is not under its split', `theorem t : if N : n then N + (s z) = (s N).
proof
  case z
    z + (s z) = (s z) by rule sum-z.
qed`, 3, /a 'case' goes under a line that splits/],
  ['cases indented unalike', `theorem t : if N : n then N + (s z) = (s N).
proof by case analysis on N.
    case z
      z + (s z) = (s z) by rule sum-z.
  case (s M)
    (s M) + (s z) = (s (s M)) by theorem plus1 on N.
qed`, 5, /the cases of a split are all indented alike/],
  ['a tab in the indentation', `theorem t : if N : n then N + (s z) = (s N).
proof
\tN + (s z) = (s N) by theorem plus1 on N.
qed`, 3, /indented with a tab; Calf reads indentation, so indent with spaces/],
  ["a line indented after 'qed'", `theorem t : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by theorem plus1 on N.')}
  N + (s z) = (s N) by theorem plus1 on N.`, 5, /this line is indented, but the line above it has nothing indented under it/],
  ['an unknown justification', `theorem t : if N : n then N + (s z) = (s N).
${PROOF('N + (s z) = (s N) by magic.')}`, 3, /unknown justification 'by magic'/],
];
for (const [what, text, at, re] of DECLINES) {
  const e = declined(`${FIXED}${text}\n`);
  expect(e, `${what}: declined (elaborated)`);
  expect(e.line === base + at && re.test(e.message), `${what}: at line ${base + at}, ${re} (got ${e.line}: ${e.message})`);
}
const SMALL = 'syntax\n  n ::= z | s n\n  bool ::= true | false\n';
const SIGNATURE_DECLINES = [
  ['two notations with one shape', `${SMALL}notation sum: n + n = n\n  ---- sum-z\n  z + N = N\nnotation plus: n + n = n\n  ---- plus-z\n  z + N = N\n`, 7, /notation 'plus' has the same shape as 'sum'/],
  ['a rule under the wrong notation', `${SMALL}notation sum: n + n = n\n  ---- sum-z\n  z + N = N\nnotation less: n < n\n  ---- less-bad\n  z + N = N\n`, 8, /rule 'less-bad' concludes 'sum', but it is declared under 'less'/],
  ['one metavariable in two categories (D1)', `${SMALL}notation tag: n ~ bool\n  ---- tag-r\n  X ~ X\n`, 6, /'X' stands where a n goes \(line 6\) and where a bool goes/],
  ['a production that starts with a category', 'syntax\n  n ::= z | n n\n', 2, /a production of 'n' must start with a terminal/],
  ['a production that is a variable (D14)', 'syntax\n  exp ::= z | x\n  variables x : exp\n', 2, /'x' is a variable \(line 3\), and a production starts with a terminal; variables are declared with 'variables'/],
  ['a variable of no declared category', 'syntax\n  exp ::= z\n  variables x : tm\n', 3, /'tm' is not a category declared under 'syntax'/],
  ['an empty production', 'syntax\n  n ::= z | | s n\n', 2, /an empty production/],
  ['a judgment with no rules', `${SMALL}notation sum: n + n = n\n`, 4, /judgment 'sum' has no rules/],
  ['a rule at the left margin', `${SMALL}notation sum: n + n = n\n---- sum-z\nz + N = N\n`, 5, /the lines under a declaration are indented/],
  ['a rule with no conclusion', `${SMALL}notation sum: n + n = n\n  ---- sum-z\n`, 5, /rule 'sum-z' has no conclusion/],
  ['a notation that uses a word Calf reads', `${SMALL}notation both: n and n\n  ---- both-z\n  z and z\n`, 4, /'and' is read by Calf in statements and proofs, so a notation cannot use it/],
  ['a file that does not start with syntax', `notation sum: n + n = n\n${SMALL}`, 1, /a Calf file starts with 'syntax'/],
];
for (const [what, src, line, re] of SIGNATURE_DECLINES) {
  const e = declined(src);
  expect(e && e.line === line && re.test(e.message), `${what}: declined at line ${line}, ${re} (got ${e && e.line}: ${e && e.message})`);
}

// R3 (docs/calf.md §14): no input produces partial output. Every one-token deletion, truncation
// and duplication of a file either elaborates or declines at a line of the file.
function sweep(name, SRC, minTokens, minDeclines) {
  const tokens = [...SRC.matchAll(/-{3,}|::=|[A-Za-z_][A-Za-z0-9_']*(?:-[A-Za-z0-9_']+)*|[^\s]/g)].map((m) => [m.index, m.index + m[0].length]);
  const lines = SRC.split('\n').length;
  const odd = [];
  let count = 0;
  const run = (s, what) => {
    try { translate(s); } catch (e) {
      if (e instanceof Decline && Number.isInteger(e.line) && e.line >= 1 && e.line <= lines && e.message) count++;
      else odd.push(`${what}: ${e && e.message} (line ${e && e.line})`);
    }
  };
  tokens.forEach(([a, b], k) => {
    run(SRC.slice(0, a) + SRC.slice(b), `without token ${k}`);
    run(SRC.slice(0, a), `cut before token ${k}`);
    run(SRC.slice(0, b) + ' ' + SRC.slice(a, b) + SRC.slice(b), `token ${k} twice`);
  });
  expect(tokens.length > minTokens && count > minDeclines, `${name}: the sweep ran (${tokens.length} tokens, ${count} declines)`);
  expect(!odd.length, `${name}, R3: every variant elaborates or declines at a line (${odd.slice(0, 3).join('; ')})`);
}
sweep('sum-fixed.calf', FIXED, 340, 900);

// 7. output Calf does not recognise
const unknown = explain('File "input.bel", line 44, column 1\nError: Something new.', fixed);
expect(unknown.line === fixed.lines[43].src && unknown.message === 'Beluga reports: Something new.', `unrecognised output is passed on at its line (${JSON.stringify(unknown)})`);
const nowhere = explain('Error: no location at all', fixed);
expect(nowhere.line === null && /^Beluga reports: /.test(nowhere.message), 'output with no location has no line');

// 8. binders (D13)
const VFIXED = read('calf/examples/vsound-fixed.calf');
const vfixed = translate(VFIXED);
expect(vfixed.bel === read('calf/evidence/target-vsound.bel'), 'vsound-fixed.calf elaborates to target-vsound.bel exactly');
expect(translate(VFIXED.replace(/\n/g, '\r\n')).bel === vfixed.bel, 'vsound-fixed.calf: CRLF line ends change nothing');
{
  const vFirst = vfixed.lines.findIndex((l) => l.text.startsWith('rec val-sound'));
  const vUnmapped = vfixed.lines.slice(vFirst).filter((l) => l.text && !l.src);
  expect(vFirst > 0 && !vUnmapped.length, `vsound-fixed.calf: every theorem line maps to a .calf line (${vUnmapped.map((l) => l.text)})`);
}
// the rules for printing, in one small file: two places, E[] under a binder, the filler
const TWO = read('calf/examples/two-places.calf');
{
  let out = null;
  try { out = translate(TWO).bel; } catch (err) { out = `DECLINED ${err.line}: ${err.message}`; }
  const has = (s, what) => expect(out.includes(s), `${what}: ${s} (in ${out.slice(0, 120)}…)`);
  has('| double : (exp -> exp) -> (exp -> exp -> exp) -> exp', 'a category with two variables bound in it is a function of both');
  has('| val-double : value (double (\\x. E1 x) (\\x. \\y. E2 x y))', 'in a rule, two places are two applications');
  has('rec dbl : {E1 : [a:exp |- exp]} {E2 : [a:exp, b:exp |- exp]} {D : [ |- value (double (\\a. E1[a]) \\a. \\b. E2[a, b])]}',
    'in a theorem, the context names come from where each is first written, and an abstraction followed by another argument has parentheses');
  has('(dbl [a:exp |- _] [a:exp, b:exp |- _] [ |- D])', 'what Beluga fills carries the context (D3)');
  has('rec const : {E : [ |- exp]} [ |- eq (lambda \\x. E[]) (lambda \\y. E[])] =', 'under a binder, a metavariable with no places is E[]');
  has('let [ |- F] = eq! [ |- E[z, z]] [ |- E[z, z]] [ |- refl] in', 'outside a binder, E[z, z] substitutes');
  has('{E : [x:exp, y:exp |- exp]}', 'a two-place metavariable first written under its binders takes their names');
  has('rec eq! : {Exp1 : [ |- exp]} {Exp2 : [ |- exp]}', 'the restate is unchanged: judgments are over closed terms');
}
const VBASE = VFIXED.split('\n').length - 1;
const VPROOF = (line) => `proof\n  ${line}\nqed`;
const BINDER_DECLINES = [
  ['a variable with nothing binding it (D13)', `theorem t : (lambda y. x) value.
${VPROOF('(lambda y. x) value by rule val-lam.')}`, 1, /'x' is a variable, and nothing binds it here: an open term needs a context/],
  ['a metavariable written with and without places (D1)', `theorem t : if D : (lambda x. E[x]) eval E then E value.
${VPROOF('E value by theorem val-sound on D.')}`, 1, /'E' is written with no places here and with 1 place at line \d+; a metavariable has the same places everywhere/],
  ['a metavariable in scope written without its place', `theorem t : if D : (lambda x. E[x]) eval V then V value.
proof by case analysis on D.
  case rule
    -------- ev-lam
    (lambda x. E1[x]) eval (lambda x. E1[x])
    (lambda x. E1) value by rule val-lam.
qed`, 6, /'E1' has 1 place, but it is written here with none/],
  ['a constructor with places', `theorem t : z[z] value.
${VPROOF('z value by rule val-z.')}`, 1, /'z' is a constructor; only a metavariable has places/],
  ['a bound variable with places', `theorem t : (lambda x. x[z]) value.
${VPROOF('z value by rule val-z.')}`, 1, /'x' is a bound variable here; only a metavariable has places/],
  ["a bound name that is a metavariable's Beluga name (D9)", `theorem t : if D : (lambda E1. e1[E1]) eval V then V value.
${VPROOF('V value by theorem val-sound on D.')}`, 1, /the bound name 'E1' is also 'e1' in Beluga; rename one/],
  ['a constructor as a bound name', `theorem t : if D : (lambda z. E[z]) eval V then V value.
${VPROOF('V value by theorem val-sound on D.')}`, 1, /'z' is the constructor declared at line \d+, so it cannot be a bound name/],
  ['a word of the production left out', `theorem t : if D : (let E1 x in E2[x]) eval V then V value.
${VPROOF('V value by theorem val-sound on D.')}`, 1, /'let' is written let exp = x in exp\[x\]: expected '=' here/],
  ['a place nothing gives a category', `theorem t : if D : E[V] eval z then z value.
${VPROOF('z value by rule val-z.')}`, 1, /nothing here says what the places of 'E' are for: write 'E' under its binder somewhere/],
  ['a citation on a metavariable with other places (D3)', `theorem lv : if E : exp and D : (lambda x. E[x]) eval V then V value.
${VPROOF('V value by theorem val-sound on D.')}
theorem lv2 : if E : exp and D : (lambda x. E) eval V then V value.
${VPROOF('V value by theorem lv on E, D.')}`, 7, /'E' has no places, but theorem lv takes a exp with 1 place \(exp\) here/],
];
for (const [what, text, at, re] of BINDER_DECLINES) {
  const e = declined(`${VFIXED}${text}\n`);
  expect(e, `${what}: declined (elaborated)`);
  expect(e.line === VBASE + at && re.test(e.message), `${what}: at line ${VBASE + at}, ${re} (got ${e.line}: ${e.message})`);
}
const VSIG = 'syntax\n  tm ::= z | lambda x. tm[x]\n  ty ::= tz | all a. ty[a]\n  variables x : tm\n  variables a : ty\n';
const BINDER_SIGNATURE_DECLINES = [
  ['a variable listed but not bound in its production', 'syntax\n  exp ::= z | lambda exp[x]\n  variables x : exp\n', 2, /'x' is listed in 'exp\[…\]', but it is not bound earlier in this production/],
  ['a variable bound twice in a production', 'syntax\n  exp ::= z | lambda x x. exp[x]\n  variables x : exp\n', 2, /'x' is bound twice in this production/],
  ['a misspelt category is a terminal, and shows where it is used (D14)', 'syntax\n  exp ::= z | suc epx\nnotation value : exp value\n  ---- val-s\n  (suc E) value\n', 5, /'suc' is written suc epx: expected 'epx' here/],
  ['parentheses in a production', 'syntax\n  exp ::= z | pair ( exp )\n', 2, /'\(' cannot be written in a production/],
  ['one place in two categories (D1)', `${VSIG}notation r : tm ~ ty\n  E[tz] ~ tz\n  ---- r-1\n  (lambda x. E[x]) ~ tz\n`, 9, /place 1 of 'E' holds a tm here, and a ty elsewhere; a place has one category/],
];
for (const [what, src, line, re] of BINDER_SIGNATURE_DECLINES) {
  const e = declined(src);
  expect(e && e.line === line && re.test(e.message), `${what}: declined at line ${line}, ${re} (got ${e && e.line}: ${e && e.message})`);
}
sweep('vsound-fixed.calf', VFIXED, 390, 1050);
// reading Beluga's types back (D10), on output written here: a name Beluga made up that
// occurs only in a place, and an abstraction printed with no space after its dot
{
  const src = `${VFIXED}theorem sb : if D : e3[e2] eval v and D2 : e2 value then e3[e2] eval v.
proof
  e3[e2] eval v by theorem val-sound on D.
qed
`;
  const tr = translate(src);
  const at = tr.lines.findIndex((l) => l.src === VBASE + 3);
  const just = tr.lines[at].spans.find((s) => s.role === 'just');
  const out = (expected, actual) => `File "input.bel", line ${at + 1}, column ${just.from + 2}\nError: Ill-typed expression.\n  Expected type:\n    ${expected}\n  Actual type:\n    ${actual}`;
  const said = explain(out('[ |- eval E3["i] V]', '[ |- value "i]'), tr);
  expect(said.line === VBASE + 3 && said.message === 'this line states e3[e2] eval v, but theorem val-sound on D gives e2 value',
    `a made-up name in a place is learnt from the line the author wrote (${JSON.stringify(said)})`);
  const tight = explain(out('[ |- eval E3[E2] V]', '[ |- value (lambda (\\x.E3[x]))]'), tr);
  expect(tight.message === 'this line states e3[e2] eval v, but theorem val-sound on D gives (lambda x. e3[x]) value',
    `an abstraction read back with no space after its dot, in the author's notation (${JSON.stringify(tight)})`);
}

// 9. the editor bundles the elaborator (calf/editor-plan.md step 1): nothing under
//    js/editor-src/calf/ may reach for Node, or for a module loaded at run time
{
  const dir = join(root, 'js', 'editor-src', 'calf');
  const files = readdirSync(dir).filter((f) => f.endsWith('.mjs'));
  expect(files.includes('elaborator.mjs'), `the elaborator is in js/editor-src/calf/ (${files})`);
  for (const f of files) {
    const text = readFileSync(join(dir, f), 'utf8');
    const bad = text.split('\n').map((l, i) => [l, i + 1])
      .filter(([l]) => /\bfrom\s+['"]node:|\bimport\(|\brequire\(|\bprocess\./.test(l));
    expect(!bad.length, `js/editor-src/calf/${f} runs in a browser: ${bad.map(([l, i]) => `${i}: ${l.trim()}`).join('; ')}`);
  }
  // the highlighter's keywords are SURFACE_WORDS: exactly the words the reader matches
  const reader = readFileSync(join(dir, 'elaborator.mjs'), 'utf8');
  const matched = [...new Set([...reader.matchAll(/isWord\([^,()]+(?:\([^()]*\))?[^,()]*,\s*'([a-z]+)'\)/g)].map((m) => m[1]))].sort();
  expect(JSON.stringify(matched) === JSON.stringify([...SURFACE_WORDS].sort()),
    `SURFACE_WORDS is the reader's words (reader: ${matched}; listed: ${[...SURFACE_WORDS].sort()})`);
}

// 10. the shown form (D15). Beluga accepts each of these in tests/test-calf-beluga.mjs §9.
{
  const { readingForm, readingLinks } = await import('../js/editor-src/calf/reading-model.mjs');
  const C = await import('./_calf-shown-cases.mjs');
  expect(fixed.shown.bel === read('calf/evidence/shown-sum.bel'), 'sum-fixed.calf shows as shown-sum.bel exactly');
  expect(vfixed.shown.bel === read('calf/evidence/shown-vsound.bel'), 'vsound-fixed.calf shows as shown-vsound.bel exactly');
  expect(translate(FIXED).shown.bel === fixed.shown.bel, 'the shown form depends on nothing but the source');
  // what the checks are: a restate, a restate's definition, a case's declarations, a drawing's annotation
  const checks = (bel) => [/[\w'-]! \[/, /^rec [\w'-]+! :/m, /^\s*\| \{/m, /\] : \[/].filter((re) => re.test(bel));
  for (const [f, tr] of [['sum-fixed', fixed], ['vsound-fixed', vfixed], ['two-places', translate(TWO)]]) {
    expect(checks(tr.bel).length === 4 || f === 'two-places', `${f}: the checked form has every kind of check (${checks(tr.bel)})`);
    expect(!checks(tr.shown.bel).length, `${f}: the shown form has none of them (${checks(tr.shown.bel)})`);
    const first = tr.shown.lines.findIndex((l) => l.thm);
    expect(tr.shown.lines.slice(first).every((l) => !l.text || l.src), `${f}: every line of a theorem in the shown form names its .calf line`);
    expect(tr.shown.lines.slice(0, first).every((l) => tr.lines.includes(l)) && tr.lines.slice(0, first).filter((l) => !l.restateOf).every((l) => tr.shown.lines.includes(l)),
      `${f}: before the theorems, the two forms share their lines, less the restates`);
  }
  const shown = (text) => translate(`${FIXED}${text}\n`);
  const tail = (tr) => tr.shown.bel.slice(tr.shown.bel.indexOf('rec t :'));
  const lineIn = (start, text) => FIXED.split('\n').length - 1 + text.split('\n').findIndex((l) => l.trim().startsWith(start)) + 1;

  // a split before the last line keeps its restate, and the shown form keeps that restate's definition
  const sp = shown(C.SPLIT);
  expect(tail(sp).includes('let [ |- Y] = sum! [ |- N] [ |- s z] [ |- s N] (case [ |- N] of') && tail(sp).includes('  plus1 [ |- N]) in\n[ |- sum-s Y];')
    && /^rec sum! :/m.test(sp.shown.bel) && !/^rec less! :/m.test(sp.shown.bel), `a split before the last line keeps its restate (${tail(sp)})`);
  const ne = tail(shown(C.NESTED));
  expect(ne.includes('  (case [ |- M] of\n') && ne.includes('    [ |- sum-z])\n| [ |- s P] =>'), `a split inside a case is in parentheses (${ne})`);

  // rule facts whose premises fix their type: one term where they are used; that line answers to each
  const ip = shown(C.INPLACE);
  expect(tail(ip).endsWith('mlam N1 => mlam N2 => mlam N3 => mlam D =>\nsum-s-rh [ |- _] [ |- _] [ |- _] [ |- sum-s (sum-s D)];\n'),
    `rule facts in a chain are one term where they are used (${tail(ip)})`);
  const links = readingLinks(readingForm(ip, 'shown'), `${FIXED}${C.INPLACE}\n`);
  const at = ip.shown.lines.findIndex((l) => l.text.startsWith('sum-s-rh [ |- _]')) + 1;
  const [la, lb, last] = ['a :', 'b :', '(s (s N1)) + (s N2)'].map((w) => lineIn(w, C.INPLACE));
  expect(links.lines[at - 1].anchor === last && links.lines[at - 1].also.join() === [la, lb].join(),
    `the line answers to its own .calf line and to each fact written in it (${JSON.stringify(links.lines[at - 1])})`);
  expect([la, lb, last].every((k) => (links.byCalf.get(k) || []).includes(at)), 'and the caret on any of them finds it');
  expect(ip.shown.lines[at - 1].spans.some((x) => x.role === 'arg' && x.also && x.also.includes(la)), 'the term written in place is a part of the line, for a mark');
  const un = shown(C.UNUSED);
  expect(tail(un) === 'rec t : [ |- less z (s z)] =\n[ |- less-one];\n', `a rule fact nothing uses is not written (${tail(un)})`);
  expect(!readingLinks(readingForm(un, 'shown'), '').byCalf.has(lineIn('q :', C.UNUSED)), 'and its line answers to nothing in the shown form');

  // a rule fact Beluga would have to infer the type of keeps its line, restated
  const ax = tail(shown(C.AXIOM));
  expect(ax.includes('let [ |- Q] = sum! [ |- z] [ |- s N] [ |- s N] [ |- sum-z] in\nlet [ |- H] = sum-s-rh [ |- _] [ |- _] [ |- _] [ |- Q] in'),
    `a rule with no premises cited before the last line keeps its line, restated (${ax})`);
  const axl = tail(shown(C.AXIOM_LAST));
  expect(axl.includes('mlam N =>\nsum-s-rh [ |- _] [ |- _] [ |- _] [ |- sum-z];'), `cited by the last line, where the goal fixes its type, it is in place (${axl})`);
  const sj = tail(shown(C.SUBJECT));
  expect(sj.includes('mlam D =>\ncase [ |- sum-s D] of\n| [ |- sum-s I] =>'), `split on, its premises fixing its type, in place (${sj})`);
  const zs = tail(shown(C.AXIOM_SUBJECT));
  expect(zs.includes('let [ |- Z0] = sum! [ |- z] [ |- N2] [ |- N2] [ |- sum-z] in\ncase [ |- Z0] of'), `split on, with no premises, restated (${zs})`);

  // a theorem whose derivations do not fix an argument Beluga fills (E2, only under a substitution):
  // cited before the last line, the line keeps its restate. Beluga refuses such a citation in
  // either form (outside its pattern fragment); the shown form leaves it the same program.
  const FILLS = `theorem lem : if D : E2[E1] eval V then (lambda x. E2[x]) value.
proof by rule val-lam.
qed
theorem use : if D : (app (lambda x. E[x]) E2) eval V then V value.
proof by case analysis on D.
  case rule
    D1 : (lambda x. E[x]) eval (lambda x. E3[x])
    D3 : E2 eval E2'
    D4 : E3[E2'] eval V
    -------- ev-app
    (app (lambda x. E[x]) E2) eval V

    h : (lambda x. E3[x]) value by theorem lem on D4.
    V value by theorem val-sound on D4.
qed`;
  const fl = translate(`${VFIXED}${FILLS}\n`).shown.bel;
  expect(fl.includes('  let [ |- H] = value! [ |- lambda \\x. E3[x]] (lem [x:exp |- _] [ |- _] [ |- _] [ |- D4]) in\n  val-sound [ |- _] [ |- _] [ |- D4];'),
    `a citation whose filled arguments nothing fixes keeps its restate (${fl.slice(fl.indexOf('rec use'))})`);

  // a name rebound between a rule fact and its use: the fact keeps its line
  const rb = tail(shown(C.REBOUND));
  expect(rb.includes('let [ |- X] = sum! [ |- s N1] [ |- N2] [ |- s N3] [ |- sum-s D] in') && rb.includes('| [ |- sum-s D] =>\n  sum-s-rh [ |- _] [ |- _] [ |- _] [ |- X]'),
    `a fact whose premise is rebound before its use keeps its line (${rb})`);
  const apart = tail(shown(C.REBOUND_APART));
  expect(!apart.includes('let [ |- X]') && apart.includes('| [ |- sum-s F] =>\n  sum-s-rh [ |- _] [ |- _] [ |- _] [ |- sum-s D];'),
    `the premise named apart, the fact is written in place again (${apart})`);

  // a line under a drawn case that names a metavariable only the drawing binds: that case keeps them
  const nm = tail(shown(C.NAMED));
  expect(nm.includes('| [ |- sum-z] =>\n') && nm.includes('| {M1 : [ |- n]} {N2 : [ |- n]} {M3 : [ |- n]} {I : [ |- sum M1 N2 M3]} ([ |- sum-s I] : [ |- sum (s M1) N2 (s M3)]) =>'),
    `only the case whose line names its metavariable keeps its drawing (${nm})`);
  const DRAWN = '| {M1 : [ |- n]} {N2 : [ |- n]} {M3 : [ |- n]} {I : [ |- sum M1 N2 M3]} ([ |- sum-s I] : [ |- sum (s M1) N2 (s M3)]) =>';
  const kc = tail(shown(C.KEPT_IN_CASE));
  expect(kc.includes(`${DRAWN}\n  let [ |- Q] = sum! [ |- z] [ |- s M3] [ |- s M3] [ |- sum-z] in`), `a restate kept in a case names its metavariables, so the case keeps them (${kc})`);
  const nn = tail(shown(C.NESTED_NAMED));
  expect(nn.includes(`${DRAWN}\n  (case [ |- K] of\n  | [ |- z] =>`) && nn.includes('  | [ |- s J] =>'),
    `a case inside it naming its metavariable: the drawn case keeps them; the cases inside need none (${nn})`);
  const ud = tail(shown(C.UNNAMED));
  expect(ud.includes('| [ |- less-transitive P _] =>') && ud.includes('  [ |- less-transitive less-one less-one]') && ud.includes('  [ |- less-transitive D less-one];'),
    `an unnamed premise is _, and rules with no premises are in place in a last line (${ud})`);
}

console.log(`test-calf: ${n} checks passed`);
