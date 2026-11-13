// The verdict (docs/MARKETPLACE.md §1, m1): a fixture for each level and each
// reason, and the two false proofs Beluga never checked held at Types only.
//
// ⛔ Beluga is the arbiter (Dean, 2026-11-12). The verdict makes sure Beluga was
// asked everything (a totality declaration on every theorem, none trusted, no
// hole, coverage everywhere) and takes its answer. It does not judge a declared
// measure itself, even where Beluga's check is known to be weak (MARKETPLACE §1).
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBeluga } from './_beluga-check.mjs';
import { verdict, checkUnits, strictCode, LEVELS } from '../js/verify/verdict.mjs';
import { readTotality } from '../js/verify/declarations.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function expect(cond, msg, detail) {
  if (cond) return;
  failures += 1;
  console.error('FAIL:', msg, detail !== undefined ? '\n   ' + JSON.stringify(detail).slice(0, 600) : '');
}

const beluga = loadBeluga();
const run = (text, path = 'a.bel') => verdict([{ path, text }], { beluga, runtime: { build: 'stable' }, now: () => 1 });
const words = (v) => v.reasons.map((r) => r.words).join(' | ');

// ── reading what Beluga reads ────────────────────────────────────────────────
expect(readTotality('/ total 1 /').kind === 'measured' && readTotality('/ total s (f a _ s) /').kind === 'measured'
  && readTotality('/ total {a b} (f a b) /').kind === 'measured', 'a measure, numeric, named or lexicographic');
expect(readTotality('/ total /').kind === 'bare' && readTotality('/ total (f) /').kind === 'bare', 'no order is a function that does not recurse');
expect(readTotality('/ trust /').kind === 'trust', 'trust');
expect(readTotality('% / total 1 /') === null, 'a declaration in a comment is nothing');

// ── the units ────────────────────────────────────────────────────────────────
{
  const units = checkUnits([
    { path: 'p/a.bel', text: '' }, { path: 'p/b.bel', text: '' }, { path: 'p/all.cfg', text: 'a.bel\nb.bel\n' },
    { path: 'q/c.bel', text: '' },
  ]);
  expect(units.map((u) => u.name + '=' + u.files.map((f) => f.name).join('+')).join(' ') === 'p/all.cfg=p/a.bel+p/b.bel q/c.bel=q/c.bel',
    'a suite is one unit, a file no suite names is another', units.map((u) => u.name));
}
expect(strictCode('--warncoverage\nrec f') === '--coverage\n\nrec f', 'coverage everywhere: --coverage first, --warncoverage gone, lines kept');

// ── the levels ───────────────────────────────────────────────────────────────
const NAT = `LF nat : type = | z : nat | s : nat → nat;
LF plus : nat → nat → nat → type =
| p/z : plus z N N
| p/s : plus N M K → plus (s N) M (s K);
`;
const PLUS_S = `rec plus_s : [⊢ plus N M K]   % d
   → [⊢ plus N (s M) (s K)] =
/ total d (plus_s n m k d) /
fn d ⇒ case d of
| [⊢ p/z] ⇒ [⊢ p/z]
| [⊢ p/s D] ⇒ let [⊢ E] = plus_s [⊢ D] in [⊢ p/s E];
`;
const plusZ = (decl, last = `let [⊢ D] = plus_z [⊢ N'] in [⊢ p/s D]`) => `rec plus_z : {N : [⊢ nat]} [⊢ plus N z N] =
${decl}
mlam N ⇒ case [⊢ N] of
| [⊢ z] ⇒ [⊢ p/z]
| [⊢ s N'] ⇒ ${last};
`;

{
  const v = await run(NAT + PLUS_S + plusZ('/ total 1 /'));
  expect(v.level === 'checked' && v.label === 'Checked' && v.reasons.length === 0, 'Checked: every theorem declares a measure Beluga checks', words(v));
  expect(v.runtime.build === 'stable' && v.at === 1 && /as written/.test(v.log) && /coverage checked everywhere/.test(v.log),
    'the verdict names its runtime and time and carries both logs');
}
{
  const v = await run(NAT + PLUS_S + plusZ(''));
  expect(v.level === 'types' && /plus_z has no totality declaration/.test(words(v)), 'Types only: a theorem with no totality declaration', words(v));
}
{
  const v = await run(NAT + PLUS_S + plusZ('/ trust /'));
  expect(v.level === 'types' && /plus_z is trusted/.test(words(v)), 'Types only: a trusted theorem', words(v));
}
{
  const v = await run(NAT + PLUS_S + plusZ('/ total 1 /', '?'));
  expect(v.level === 'types' && /plus_z has 1 hole open/.test(words(v)), 'Types only: an open hole', words(v));
}
{
  const v = await run(NAT + PLUS_S + plusZ('/ total 1 /') + 'let loose : [⊢ nat] = ?;\n');
  expect(v.level === 'types' && /a\.bel has 1 hole open/.test(words(v)), 'a hole outside any theorem is still open', words(v));
}
{
  // Coverage a file only warns about: fine as written, refused when checked everywhere.
  const partial = `rec pred : [⊢ nat] → [⊢ nat] =
/ total /
fn n ⇒ case n of
| [⊢ s N] ⇒ [⊢ N];
`;
  const v = await run('--warncoverage\n' + NAT + partial);
  expect(v.level === 'types' && /With coverage checked everywhere, Beluga refuses it/.test(words(v)),
    'Types only: a missing case that --warncoverage let through', words(v));
}
{
  const v = await run(NAT + 'rec bad : [⊢ nat] = [⊢ s];\n');
  expect(v.level === 'failed' && v.label === 'Failed' && /Beluga refused it/.test(words(v)), 'Failed: Beluga refuses it as written', words(v));
}
{
  const v = await run(NAT + PLUS_S + plusZ('/ total 1 /') + '--not\nrec bad : [⊢ nat] = [⊢ s];\n');
  expect(v.level === 'checked', 'a declaration under --not is expected to fail, and is no theorem', words(v));
}

// ── the false proofs of the 273 baseline Beluga never checked ────────────────
// `exTRel` and `exTRel'` called themselves on the same arguments with no
// totality declaration: Beluga never checked their termination.
const lib = (p) => readFileSync(join(root, 'library/data/examples', p), 'utf8');
const swap = (text, start, end, decl) => {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a) + end.length;
  if (a < 0 || b < end.length) throw new Error('fixture anchor missing: ' + start);
  return text.slice(0, a) + decl + text.slice(b);
};
{
  const eq = lib('equal/alg-equal-ctxrel.bel');
  for (const [name, type, cr, ctx] of [
    ['exTRel', '{M : [l |- term]} Crel [l] [h] -> ExWk [h] [l |- M]', 'Crel [l] [h]', 'l'],
    ["exTRel'", "{M : [h |- term]} TdCxt [l] [h] -> ExWk' [l] [h |- M]", 'TdCxt [l] [h]', 'h'],
  ]) {
    const text = swap(eq, `rec ${name} :`, '\n;', `rec ${name} : ${type} =
mlam M => fn cr => let (cr : ${cr}) = cr in ${name} [${ctx} |- M] cr
;`);
    expect((await beluga.checkFromString(text)).ok, `Beluga accepts ${name} calling itself on the same arguments`);
    const v = await run(text);
    expect(v.level === 'types' && new RegExp(`${name.replace("'", "\\'")} has no totality declaration`).test(words(v)),
      `${name} calling itself unchanged is not Checked: Beluga never checked its termination`, words(v));
  }
}

expect(Object.values(LEVELS).map((l) => l.label).join('|') === 'Failed|Types only|Checked', 'three levels, never one badge');

if (failures) process.exit(1);
console.log('OK verdict (levels, units, what Beluga was asked, and the false proofs Beluga never checked held at Types only)');
