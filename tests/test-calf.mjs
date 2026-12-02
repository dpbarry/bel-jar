// Pre-Calf's elaborator on its own, no Beluga (calf/pre-calf.mjs, calf/contract.md).
//
//   1. sum-fixed.sbel elaborates to calf/evidence/target-sum.bel, the target written by hand
//      from the contract's table before the code, byte for byte
//   2. the output depends on nothing but the source (R4): twice, and with CRLF line ends
//   3. the original sum.sbel elaborates: its line 52 is Beluga's to refuse, not Calf's
//   4. every theorem line maps back to the .sbel line it came from
//   5. 'forall A ; B' (Sasybel) and 'forall A forall B' (SASyLF) are one statement (D11)
//   6. what Calf itself refuses, each at its line: names, arities, categories, the induction;
//      and R3, nothing partial: every one-token deletion, cut and duplication of sum-fixed.sbel
//      elaborates or declines at a line
//   7. unrecognised Beluga output comes back as "Beluga reports:" at the line it maps to
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Decline, explain, translate } from '../calf/pre-calf.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}

const FIXED = read('calf/examples/sum-fixed.sbel');
const ORIGINAL = read('calf/examples/sum.sbel');
const TARGET = read('calf/evidence/target-sum.bel');

// 1. the golden target
const fixed = translate(FIXED);
expect(fixed.bel === TARGET, 'sum-fixed.sbel elaborates to target-sum.bel exactly');
expect(fixed.lines[0].text === '--coverage', 'the first line is --coverage (D8)');

// 2. determinism
expect(translate(FIXED).bel === fixed.bel, 'a second elaboration is identical');
expect(translate(FIXED.replace(/\n/g, '\r\n')).bel === fixed.bel, 'CRLF line ends change nothing');

// 3. the original, typo and all
const original = translate(ORIGINAL);
const at52 = original.lines.filter((l) => l.src === 52);
expect(at52.length === 1 && at52[0].text === '  sum! [ |- s N] [ |- s N] [ |- s (s N)] [ |- sum-s F]);',
  `sum.sbel line 52 becomes one restate that states what the author wrote (${at52.map((l) => l.text)})`);

// 4. the source map: from the first theorem on, every Beluga line names its .sbel line
const firstThm = fixed.lines.findIndex((l) => l.text.startsWith('rec z_less_s_z'));
const unmapped = fixed.lines.slice(firstThm).filter((l) => l.text && !l.src);
expect(firstThm > 0 && !unmapped.length, `every theorem line maps to a .sbel line (${unmapped.map((l) => l.text)})`);
expect(fixed.lines.find((l) => l.text.startsWith('/ total d1')).src === 60, 'the totality line maps to the induction (line 60)');
expect(fixed.lines.filter((l) => l.src === 83).length === 1, 'line 83 (J : … by rule sum-s on H) has its own Beluga line (D5)');

// 5. D11
const cite = (head) => `${FIXED}
theorem two : ${head} exists N1 + (s N2) = (s N3);
N1 + (s N2) = (s N3) by theorem sum-s-rh on D;
end theorem
`;
const sasy = translate(cite('forall D : N1 + N2 = N3 ; E : N1 + N2 = N3')).bel;
expect(sasy === translate(cite('forall D : N1 + N2 = N3 forall E : N1 + N2 = N3')).bel, "'forall A ; B' reads as 'forall A forall B'");
expect(sasy === translate(cite('forall D : N1 + N2 = N3 ; forall E : N1 + N2 = N3')).bel, "and so does 'forall A ; forall B'");
expect(sasy.includes('rec two : {N1 : [ |- n]} {N2 : [ |- n]} {N3 : [ |- n]} {D : [ |- sum N1 N2 N3]} {E : [ |- sum N1 N2 N3]}'),
  'every argument explicit, each premise after its own metavariables (D2)');
expect(sasy.includes('(sum-s-rh [ |- _] [ |- _] [ |- _] [ |- D])'), 'a citation passes what the author quantified, and _ for the rest (D3)');

// 6. declines. `at` is the line within the appended text (1 = its first line).
const base = FIXED.split('\n').length - 1;
const SMALL = 'terminals z s true false\nsyntax\nn ::= z | s n;\nbool ::= true | false;\n';
const DECLINES = [
  ['a metavariable only in the conclusion (D2)', `theorem t : forall D : N1 + N2 = N3 exists N3 + N4 = N5;
N3 + N4 = N5 by rule sum-z;
end theorem`, 1, /'N4' occurs only in what the theorem concludes/],
  ['a forall no position gives a category (D1)', `theorem t : forall N forall M exists N + z = N;
N + z = N by rule sum-z;
end theorem`, 1, /'M' occurs nowhere else in the statement.*forall M : <category>/],
  ['an annotation the positions contradict (D1)', `theorem t : forall N : bool exists N + z = N;
N + z = N by rule sum-z;
end theorem`, 1, /'N' is declared a bool, but it stands where a n goes/],
  ['a forall after a premise that already used the name (D2)', `theorem t : forall D : N + z = N forall N exists N + z = N;
N + z = N by rule sum-z;
end theorem`, 1, /'N' already occurs in an earlier premise/],
  ['a constructor where another category goes (D1)', `theorem t : exists true + z = z;
true + z = z by rule sum-z;
end theorem`, 1, /'true' is a bool, but a n goes here/],
  ['two names that are one Beluga name (D9)', `theorem t : forall D : n1 + N1 = N1 exists n1 + N1 = N1;
n1 + N1 = N1 by rule sum-z;
end theorem`, 1, /'N1' and 'n1' would both be 'N1' in Beluga/],
  ['a name not in scope', `theorem t : forall N exists N + (s z) = (s N);
d : z + M = M by rule sum-z;
N + (s z) = (s N) by theorem plus1 on N;
end theorem`, 2, /nothing named 'M' is in scope here/],
  ['an unknown rule', `theorem t : forall N exists N + (s z) = (s N);
N + (s z) = (s N) by rule sum-q;
end theorem`, 2, /there is no rule named 'sum-q'/],
  ['an unknown theorem', `theorem t : forall N exists N + (s z) = (s N);
N + (s z) = (s N) by theorem plus2 on N;
end theorem`, 2, /there is no theorem named 'plus2'/],
  ['a theorem declared below', `theorem t : forall N exists N + (s z) = (s N);
N + (s z) = (s N) by theorem u on N;
end theorem
theorem u : forall N exists N + (s z) = (s N);
N + (s z) = (s N) by theorem plus1 on N;
end theorem`, 2, /theorem u is declared below this one/],
  ['a theorem citing itself', `theorem t : forall N exists N + (s z) = (s N);
N + (s z) = (s N) by theorem t on N;
end theorem`, 2, /a theorem cannot cite itself/],
  ['a rule cited on too few facts', `theorem t : forall N exists (s N) + (s z) = (s (s N));
(s N) + (s z) = (s (s N)) by rule sum-s;
end theorem`, 2, /rule sum-s has 1 premise, but 0 facts are cited/],
  ['a theorem cited on too few arguments (D3)', `theorem t : forall N exists N + (s z) = (s N);
N + (s z) = (s N) by theorem plus1;
end theorem`, 2, /theorem plus1 takes 1 argument \(one per 'forall'\), but 0 are cited/],
  ['a drawn case with the wrong number of premises', `theorem t : forall D : N1 + N2 = N3 exists N1 + N2 = N3;
x : N1 + N2 = N3 by case analysis on D;
case rule
---- sum-s
(s M1) + M2 = (s M3);
is
N1 + N2 = N3 by theorem sum-s-rh on D;
end case
end case analysis
end theorem`, 3, /rule sum-s has 1 premise, but this case draws 0/],
  ['the induction hypothesis with no induction (D7)', `theorem t : forall N exists N + (s z) = (s N);
N + (s z) = (s N) by induction hypothesis on N;
end theorem`, 2, /no induction is in progress/],
  ['a second induction (D7)', `theorem t : forall N forall M : n exists N + (s z) = (s N);
x : N + (s z) = (s N) by induction on N;
case z is
  y : z + (s z) = (s z) by induction on M;
  case z is
    z + (s z) = (s z) by rule sum-z;
  end case
  end induction
end case
case (s P) is
  (s P) + (s z) = (s (s P)) by theorem plus1 on N;
end case
end induction
end theorem`, 4, /a second induction in one theorem \(the first is at line \d+\)/],
  ['an induction on a name bound inside the proof (D7)', `theorem t : forall N exists N + (s z) = (s N);
x : N + (s z) = (s N) by case analysis on N;
case z is
  z + (s z) = (s z) by rule sum-z;
end case
case (s N) is
  (s N) + (s z) = (s (s N)) by induction on N;
  case z is
    (s z) + (s z) = (s (s z)) by theorem plus1 on N;
  end case
  end induction
end case
end case analysis
end theorem`, 7, /the induction must be on an argument of the theorem/],
  ['an unnamed line that is not the last', `theorem t : forall N exists N + (s z) = (s N);
N + (s z) = (s N) by theorem plus1 on N;
N + (s z) = (s N) by theorem plus1 on N;
end theorem`, 2, /not the last of its proof/],
  ['a rule applied to an object', `theorem t : forall N exists (s N) + (s z) = (s (s N));
(s N) + (s z) = (s (s N)) by rule sum-s on N;
end theorem`, 2, /'N' is a n, not a derivation/],
  ['a constructor case on a derivation', `theorem t : forall D : N1 + N2 = N3 exists N1 + N2 = N3;
x : N1 + N2 = N3 by case analysis on D;
case z is
N1 + N2 = N3 by theorem sum-s-rh on D;
end case
end case analysis
end theorem`, 3, /'D' is a derivation, so its cases are rules/],
  ['a rule case on an object', `theorem t : forall N exists N + (s z) = (s N);
x : N + (s z) = (s N) by case analysis on N;
case rule
---- sum-z
z + M = M;
is
N + (s z) = (s N) by theorem plus1 on N;
end case
end case analysis
end theorem`, 3, /'N' is a n, so its cases are its constructors/],
  ["a drawn rule of another judgment", `theorem t : forall D : N1 + N2 = N3 exists N1 + N2 = N3;
x : N1 + N2 = N3 by case analysis on D;
case rule
---- less-one
m < (s m);
is
N1 + N2 = N3 by theorem sum-s-rh on D;
end case
end case analysis
end theorem`, 4, /rule less-one concludes a 'less', but 'D' is a 'sum'/],
  ['a variable as a case', `theorem t : forall N exists N + (s z) = (s N);
x : N + (s z) = (s N) by case analysis on N;
case M is
N + (s z) = (s N) by theorem plus1 on N;
end case
end case analysis
end theorem`, 3, /a case of 'N' is one of the constructors of n/],
  ['a theorem with a judgment\'s name', `theorem sum : exists z + z = z;
z + z = z by rule sum-z;
end theorem`, 1, /'sum' is already declared, as a judgment/],
  ['a word Beluga reserves', `theorem case : exists z + z = z;
z + z = z by rule sum-z;
end theorem`, 1, /'case' is a word Beluga reserves/],
];
for (const [what, text, at, re] of DECLINES) {
  let e = null;
  try { translate(`${FIXED}${text}\n`); } catch (err) { e = err; }
  expect(e instanceof Decline, `${what}: declined (${e ? e.message : 'elaborated'})`);
  expect(e.line === base + at && re.test(e.message), `${what}: at line ${base + at}, ${re} (got ${e.line}: ${e.message})`);
}
const SIGNATURE_DECLINES = [
  ['two notations with one shape', `${SMALL}notation sum: n + n = n;\n---- sum-z\nz + N = N;\nnotation plus: n + n = n;\n---- plus-z\nz + N = N;\n`, 8, /notation 'plus' has the same shape as 'sum'/],
  ['a rule under the wrong notation', `${SMALL}notation sum: n + n = n;\n---- sum-z\nz + N = N;\nnotation less: n < n;\n---- less-bad\nz + N = N;\n`, 9, /rule 'less-bad' concludes 'sum', but it is declared under 'less'/],
  ['one metavariable in two categories (D1)', `${SMALL}notation tag: n ~ bool;\n---- tag-r\nX ~ X;\n`, 7, /'X' stands where a n goes \(line 7\) and where a bool goes/],
  ['a production that starts with a category', 'terminals z\nsyntax\nn ::= z | n n;\n', 3, /a production of 'n' must start with a terminal/],
  ['a judgment with no rules', `${SMALL}notation sum: n + n = n;\n`, 5, /judgment 'sum' has no rules/],
];
for (const [what, src, line, re] of SIGNATURE_DECLINES) {
  let e = null;
  try { translate(src); } catch (err) { e = err; }
  expect(e instanceof Decline && e.line === line && re.test(e.message), `${what}: declined at line ${line}, ${re} (got ${e && e.line}: ${e && e.message})`);
}

// R3 (docs/calf.md §14): no input produces partial output. Every one-token deletion, truncation
// and duplication of sum-fixed.sbel either elaborates or declines at a line of the file.
{
  const tokens = [...FIXED.matchAll(/-{3,}|::=|[A-Za-z_][A-Za-z0-9_']*(?:-[A-Za-z0-9_']+)*|[^\s]/g)].map((m) => [m.index, m.index + m[0].length]);
  const lines = FIXED.split('\n').length;
  const odd = [];
  let declined = 0;
  const run = (s, what) => {
    try { translate(s); } catch (e) {
      if (e instanceof Decline && Number.isInteger(e.line) && e.line >= 1 && e.line <= lines && e.message) declined++;
      else odd.push(`${what}: ${e && e.message} (line ${e && e.line})`);
    }
  };
  tokens.forEach(([a, b], k) => {
    run(FIXED.slice(0, a) + FIXED.slice(b), `without token ${k}`);
    run(FIXED.slice(0, a), `cut before token ${k}`);
    run(FIXED.slice(0, b) + ' ' + FIXED.slice(a, b) + FIXED.slice(b), `token ${k} twice`);
  });
  expect(tokens.length > 300 && declined > 900, `the sweep ran (${tokens.length} tokens, ${declined} declines)`);
  expect(!odd.length, `R3: every variant elaborates or declines at a line (${odd.slice(0, 3).join('; ')})`);
}

// 7. output Calf does not recognise
const unknown = explain('File "input.bel", line 44, column 1\nError: Something new.', fixed);
expect(unknown.line === fixed.lines[43].src && unknown.message === 'Beluga reports: Something new.', `unrecognised output is passed on at its line (${JSON.stringify(unknown)})`);
const nowhere = explain('Error: no location at all', fixed);
expect(nowhere.line === null && /^Beluga reports: /.test(nowhere.message), 'output with no location has no line');

console.log(`test-calf: ${n} checks passed`);
