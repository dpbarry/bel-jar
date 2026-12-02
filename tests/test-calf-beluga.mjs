// Pre-Calf with Beluga deciding (calf/pre-calf.mjs, calf/contract.md), on the stable build.
//
//   1. sum-fixed.sbel is accepted
//   2. the original sum.sbel is refused at line 52, in the author's notation: the typo Sasybel
//      let through for fifteen years, because it never wrote the stated judgment down
//   3. seeded faults in sum-fixed.sbel, each refused at its line, in Calf's words (D10):
//      a stated line its justification does not give, a case that does not prove its goal,
//      a missing case, a drawing that is not an instance of its rule, an induction
//      hypothesis on something not smaller
//   4. the forms sum-fixed does not use are accepted: citations, 'forall A ; B', a split
//      that is not the last line, a split inside a case, an unnamed premise in a drawing
//   5. calf/evidence: every file gets the verdict the contract records (§1)
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, loadChecker } from '../calf/pre-calf.mjs';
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
const FIXED = read('calf/examples/sum-fixed.sbel');
const said = (r) => (r.ok ? 'accepted' : `${r.by}:${r.line}: ${r.message}${r.raw ? ` [${r.raw.replace(/\s+/g, ' ').slice(0, 200)}]` : ''}`);

// 1, 2
expect(check(FIXED, checkBel).ok, 'sum-fixed.sbel is accepted');
const original = check(read('calf/examples/sum.sbel'), checkBel);
expect(!original.ok && original.by === 'beluga' && original.line === 52
  && original.message === 'this line states (s N) + (s N) = (s (s N)), but rule sum-s on F gives (s N) + (s z) = (s (s N))',
`sum.sbel is refused at line 52, in its own notation (${said(original)})`);

// 3. seeded faults: [what, from, to, line, message]
const FAULTS = [
  ['a split whose statement is wrong', 'x : N + (s z) = (s N) by induction on N', 'x : N + (s z) = (s (s N)) by induction on N',
    47, 'this line states z + (s z) = (s z), but this case has to prove z + (s z) = (s (s z)) (line 44, in this case)'],
  ['a last line that is not the goal', 'd2: (z) + (s z) = (s z) \tby rule sum-z;', 'd2: z + z = z by rule sum-z;',
    47, 'this line states z + z = z, but this case has to prove z + (s z) = (s z) (line 44, in this case)'],
  ["a theorem's last line that is not its statement", 'theorem z_less_s_z: exists z < (s z) ;', 'theorem z_less_s_z: exists z < (s (s z)) ;',
    38, 'this line states z < (s z), but the theorem (line 36) concludes z < (s (s z))'],
  ['a rule fact stated wrong', 'dsolve : z < (s z) by rule less-one;', 'dsolve : z < (s (s z)) by rule less-one;',
    38, 'this line states z < (s (s z)), but rule less-one gives z < (s z)'],
  ['an induction hypothesis stated wrong', "H : N1' + (s N2) = (s N3')  by induction hypothesis on I;", "H : N1' + N2 = (s N3')  by induction hypothesis on I;",
    82, "this line states N1' + N2 = (s N3'), but the induction hypothesis on I gives N1' + (s N2) = (s N3')"],
  ['a missing constructor case', 'case z is\n\t   d2: (z) + (s z) = (s z) \tby rule sum-z;\nend case\n', '',
    44, 'missing case: constructor z'],
  ['a missing rule case', 'case rule\n\n--------------------- sum-z\nz + N = N;\n\nis\n\ndz1 : z + (s N) = (s N) by rule sum-z;\n\nend case\n', '',
    60, 'missing case: rule sum-z'],
  ['a drawn conclusion that is not the rule\'s', 'z + N = N;', 'z + N = (s N);',
    62, 'this case is not an instance of rule sum-z: it draws z + N = (s N), but sum-z concludes z + N = N'],
  ['a drawn premise that is not the rule\'s', "I : N1' + N2 = N3';", "I : N1' + N2 = N1';",
    74, "this case is not an instance of rule sum-s: it draws (s N1') + N2 = (s N3'), but from the premise drawn, sum-s concludes (s N1') + N2 = (s N1')"],
  ['a drawing narrower than its rule', 'z + N = N;\n\nis\n\ndz1 : z + (s N) = (s N) by rule sum-z;',
    'z + (s N) = (s N);\n\nis\n\ndz1 : z + (s (s N)) = (s (s N)) by rule sum-z;',
    60, 'missing case: rule sum-z, beyond the instance drawn at line 62'],
  ['the induction hypothesis on the induction variable itself',
    'case (s N) is\n\t               F : N + (s z) = (s N) by induction hypothesis on N;\n                       (s N) + (s z) = (s (s N))  by rule sum-s on F;',
    'case (s M) is\nN + (s z) = (s N) by induction hypothesis on N;',
    51, "the induction hypothesis is used on 'N' itself; it applies only to something smaller (the induction on 'N' is at line 44)"],
];
for (const [what, from, to, line, message] of FAULTS) {
  expect(FIXED.split(from).length === 2, `${what}: the seed text occurs once in sum-fixed.sbel`);
  const r = check(FIXED.replace(from, to), checkBel);
  expect(!r.ok && r.by === 'beluga' && r.line === line && r.message === message, `${what}: line ${line}, "${message}" (${said(r)})`);
}

// 4. forms sum-fixed does not use, appended to it: [what, text, null | [line within text, message]]
const base = FIXED.split('\n').length - 1;
const EXTRAS = [
  ['a theorem with no arguments, cited', `theorem uses : exists z < (s z) ;
d : z < (s z) by theorem z_less_s_z;
end theorem`, null],
  ["'forall A ; B', and lemma", `theorem twice : forall D : N1 + N2 = N3 ; E : N1 + N2 = N3 exists N1 + (s (s N2)) = (s (s N3));
a : N1 + (s N2) = (s N3) by theorem sum-s-rh on D;
N1 + (s (s N2)) = (s (s N3)) by lemma sum-s-rh on a;
end theorem`, null],
  ['a split that is not the last line', `theorem t : forall N exists N + (s z) = (s N);
y : N + (s z) = (s N) by case analysis on N:
case z is
  z + (s z) = (s z) by rule sum-z;
end case
case (s M) is
  (s M) + (s z) = (s (s M)) by theorem plus1 on N;
end case
end case analysis
N + (s z) = (s N) by rule sum-z on y;
end theorem`, [10, 'rule sum-z has 0 premises, but 1 fact is cited']],
  ['a split inside a case', `theorem t : forall N forall M : n exists N + (s z) = (s N);
y : N + (s z) = (s N) by case analysis on N
case z is
  w : z + (s z) = (s z) by case analysis on M
  case z is
    z + (s z) = (s z) by rule sum-z;
  end case
  case (s K) is
    z + (s z) = (s z) by rule sum-z;
  end case
  end case analysis
end case
case (s P) is
  (s P) + (s z) = (s (s P)) by theorem plus1 on N;
end case
end case analysis
end theorem`, null],
  ['a drawing with an unnamed premise', `theorem t : forall D : N1 < N2 exists N1 < (s N2);
y : N1 < (s N2) by case analysis on D:
case rule
------ less-one
m < (s m);
is
  a : m < (s m) by rule less-one;
  b : (s m) < (s (s m)) by rule less-one;
  m < (s (s m)) by rule less-transitive on a, b;
end case
case rule
p : a1 < a3;
a3 < a2;
---- less-transitive
a1 < a2;
is
  q : a2 < (s a2) by rule less-one;
  a1 < (s a2) by rule less-transitive on D, q;
end case
end case analysis
end theorem`, null],
  ['a citation stated wrong', `theorem twice : forall D : N1 + N2 = N3 exists N1 + (s (s N2)) = (s (s N3));
a : N1 + (s N2) = (s N3) by theorem sum-s-rh on D;
N1 + (s (s N2)) = (s N3) by lemma sum-s-rh on a;
end theorem`, [3, 'this line states N1 + (s (s N2)) = (s N3), but theorem sum-s-rh on a gives N1 + (s (s N2)) = (s (s N3))']],
  ['a fact of the wrong judgment as a premise', `theorem t : forall D : N1 + N2 = N3 forall L : N1 < N2 exists N1 < (s N2);
q : N2 < (s N2) by rule less-one;
N1 < (s N2) by rule less-transitive on D, q;
end theorem`, [3, "'D' does not fit rule less-transitive here: 'D' is N1 + N2 = N3, and rule less-transitive needs n1 < n3 there"]],
];
for (const [what, text, refused] of EXTRAS) {
  const r = check(`${FIXED}${text}\n`, checkBel);
  if (!refused) expect(r.ok, `${what}: accepted (${said(r)})`);
  else {
    const [at, message] = refused;
    expect(!r.ok && r.line === base + at && r.message === message, `${what}: line ${base + at}, "${message}" (${said(r)})`);
  }
}
// the non-last split again, used rightly: the fact it names is cited
const used = check(`${FIXED}theorem t : forall N exists (s N) + (s z) = (s (s N));
y : N + (s z) = (s N) by case analysis on N:
case z is
  z + (s z) = (s z) by rule sum-z;
end case
case (s M) is
  (s M) + (s z) = (s (s M)) by theorem plus1 on N;
end case
end case analysis
(s N) + (s z) = (s (s N)) by rule sum-s on y;
end theorem
`, checkBel);
expect(used.ok, `a split that is not the last line, then cited: accepted (${said(used)})`);

// 5. the evidence
for (const r of await runEvidence('stable')) {
  const e = EVIDENCE[r.file];
  expect(r.ok, `calf/evidence/${r.file}: ${e.expect}${e.line ? ` at line ${e.line}` : ''} (got ${r.verdict}${r.line ? ` at line ${r.line}` : ''})`);
}

console.log(`test-calf-beluga: ${n} checks passed`);
