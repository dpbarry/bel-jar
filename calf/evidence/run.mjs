// The evidence for calf/contract.md §1: what Beluga does with each .bel here, and what a correct
// checker would do. `expect` is the verdict Beluga gave when the contract was written, so a
// Beluga that changes its mind shows up. `correct` is the verdict a correct checker gives, and a
// row where the two differ is a defect in Beluga, marked !!: accepted !! is unsound (a false
// proof gets in); rejected !! or crashed !! refuses a right one.
//
//   node calf/evidence/run.mjs          the stable build (the test suite's oracle)
//   node calf/evidence/run.mjs --all    every build BelJar ships: stable, wasm, wasm-cps
//
// tests/test-calf-beluga.mjs runs it on the stable build.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// verdicts: 'accepted' | 'rejected' | 'crashed'. `line`: where Beluga reports it, when that matters.
export const EVIDENCE = {
  // F1. let x : [ |- J] = … in, a computation variable with a type
  'f1-let-variable-right.bel': { finding: 'F1', expect: 'crashed', correct: 'accepted' },
  'f1-let-variable-merges.bel': { finding: 'F1', expect: 'crashed', correct: 'rejected' },
  'f1-let-variable-computation.bel': { finding: 'F1', expect: 'accepted', correct: 'rejected' },
  'f1-let-variable-closed-wrong.bel': { finding: 'F1', expect: 'rejected', correct: 'rejected' },
  'f1-control-no-annotation.bel': { finding: 'F1', expect: 'rejected', correct: 'rejected' },
  'f1-control-direct.bel': { finding: 'F1', expect: 'rejected', correct: 'rejected' },
  // F2. an annotated variable pattern that merges two indices
  'f2-case-pattern-merges.bel': { finding: 'F2', expect: 'accepted', correct: 'rejected' },
  'f2-let-box-merges.bel': { finding: 'F2', expect: 'accepted', correct: 'rejected' },
  'f2-control-no-inhabitant.bel': { finding: 'F2', expect: 'rejected', correct: 'rejected' },
  // F3. a drawn rule case (an annotated constructor pattern, D6's shape) that merges
  'f3-drawn-case-merges.bel': { finding: 'F3', expect: 'rejected', correct: 'rejected' },
  'f3-control-drawn-right.bel': { finding: 'F3', expect: 'rejected', correct: 'rejected' },
  // F4. a premise-free rule in a let; type ascription
  'f4-let-axiom-not-closed.bel': { finding: 'F4', expect: 'rejected', correct: 'accepted' },
  'f4-let-axiom-no-annotation.bel': { finding: 'F4', expect: 'rejected', correct: 'accepted' },
  'f4-ascription-crash.bel': { finding: 'F4', expect: 'crashed', correct: 'accepted' },
  // F5. a right let of a rule with premises fails coverage; the restate does not
  'f5-let-spurious-coverage.bel': { finding: 'F5', expect: 'rejected', correct: 'accepted' },
  'f5-control-restate.bel': { finding: 'F5', expect: 'accepted', correct: 'accepted' },
  // F6. when Beluga checks coverage at all
  // no totality line: Beluga was not asked for a proof, so accepting a partial program is correct
  'f6-no-total.bel': { finding: 'F6', expect: 'accepted', correct: 'accepted' },
  'f6-total-no-measure.bel': { finding: 'F6', expect: 'accepted', correct: 'rejected' },
  'f6-total-measure.bel': { finding: 'F6', expect: 'rejected', correct: 'rejected' },
  'f6-coverage-pragma.bel': { finding: 'F6', expect: 'rejected', correct: 'rejected' },
  // F7. the restate: checks the stated judgment, refines nothing
  'f7-restate-blocks-false.bel': { finding: 'F7', expect: 'rejected', correct: 'rejected', line: 28 },
  'target-sum.bel': { finding: 'F7', expect: 'accepted', correct: 'accepted' },
  // F8. coverage misses a rule left out whole when a premise substitutes into a metavariable
  'f8-missing-case-false.bel': { finding: 'F8', expect: 'accepted', correct: 'rejected' },
  'f8-upstream-no-let.bel': { finding: 'F8', expect: 'accepted', correct: 'rejected' },
  'f8-control-first-order.bel': { finding: 'F8', expect: 'rejected', correct: 'rejected', line: 20 },
  'f8-control-empty.bel': { finding: 'F8', expect: 'rejected', correct: 'rejected' },
  'f8-upstream-no-s.bel': { finding: 'F8', expect: 'rejected', correct: 'rejected', line: 26 },
  'f8-drawn-narrow.bel': { finding: 'F8', expect: 'rejected', correct: 'rejected', line: 19 },
  'f8-control-drawn-full.bel': { finding: 'F8', expect: 'accepted', correct: 'accepted' },
  'f8-conclusion-side.bel': { finding: 'F8', expect: 'rejected', correct: 'rejected', line: 19 },
  // F8, drawn: every rule has a case, but one is drawn narrower than its rule and keeps the substitution
  'f8-narrow-false.bel': { finding: 'F8', expect: 'accepted', correct: 'rejected' },
  'f8-narrow-control-empty.bel': { finding: 'F8', expect: 'rejected', correct: 'rejected', line: 27 },
  'f8-narrow-control-full.bel': { finding: 'F8', expect: 'rejected', correct: 'rejected', line: 22 },
  'f8-narrow-control-first-order.bel': { finding: 'F8', expect: 'rejected', correct: 'rejected', line: 18 },
  // binders: what vsound-fixed.calf elaborates to under the contract's rules (§3), written by hand before the code
  'target-vsound.bel': { finding: 'D13', expect: 'accepted', correct: 'accepted' },
  // D6. an unnamed premise in a drawing: Beluga's limit, designed around (no `correct`: not a defect claim)
  'd6-premise-underscore.bel': { finding: 'D6', expect: 'rejected', line: 22 },
  'd6-premise-named.bel': { finding: 'D6', expect: 'accepted' },
  // D13. binders in theorems: contextual metavariables, E[t] (no `correct`: Beluga's design, not a defect claim)
  'd13-contextual.bel': { finding: 'D13', expect: 'accepted' },
  'd13-function-type.bel': { finding: 'D13', expect: 'rejected', line: 17 },
  'd13-places.bel': { finding: 'D13', expect: 'accepted' },
  'd13-no-places-bare.bel': { finding: 'D13', expect: 'rejected', line: 17 },
  'd13-no-places-empty.bel': { finding: 'D13', expect: 'accepted' },
  // D3. the argument Beluga fills, for a metavariable with places, carries its context
  'd3-filler-no-context.bel': { finding: 'D3', expect: 'rejected', line: 25 },
  // D15. the shown form: what sum-fixed.calf and vsound-fixed.calf show, written by hand before the
  // code, and each erasure the shown form makes or declines to make
  'shown-sum.bel': { finding: 'D15', expect: 'accepted', correct: 'accepted' },
  'shown-vsound.bel': { finding: 'D15', expect: 'accepted', correct: 'accepted' },
  'd15-split-let.bel': { finding: 'D15', expect: 'crashed', correct: 'rejected' },
  'd15-split-kept.bel': { finding: 'D15', expect: 'accepted' },
  'd15-axiom-arg.bel': { finding: 'D15', expect: 'rejected', line: 32 },
  'd15-axiom-arg-last.bel': { finding: 'D15', expect: 'accepted' },
  'd15-rule-arg.bel': { finding: 'D15', expect: 'accepted' },
  'd15-case-on-rule.bel': { finding: 'D15', expect: 'accepted' },
  'd15-let-fixed-rule.bel': { finding: 'D15', expect: 'accepted', correct: 'accepted' },
  'd15-arm-name.bel': { finding: 'D15', expect: 'rejected', line: 33 },
  'd15-arm-kept.bel': { finding: 'D15', expect: 'accepted' },
  'd15-nested-split.bel': { finding: 'D15', expect: 'accepted' },
  'd15-premise-underscore.bel': { finding: 'D15', expect: 'accepted' },
};

const verdictOf = (r) => {
  if (r.ok) return 'accepted';
  return /reconstruct\.ml|Pattern matching failed|Beluga stopped/.test(String(r.output)) ? 'crashed' : 'rejected';
};

/** Every file on one build: [{ file, verdict, line, output, ok }], `ok` when it is the verdict expected. */
export async function runEvidence(build = 'stable') {
  const { loadBelugaRuntime } = await import(new URL('../../tests/_beluga-runtime.mjs', import.meta.url).href);
  const { Beluga } = await loadBelugaRuntime(build);
  return Object.entries(EVIDENCE).map(([file, e]) => {
    let r;
    try { r = Beluga.checkFromString(readFileSync(join(here, file), 'utf8')); } catch (err) { r = { ok: false, output: `Beluga stopped: ${err.message}` }; }
    const verdict = verdictOf(r);
    const m = /File "input\.bel", line (\d+)/.exec(String(r.output || ''));
    const line = m ? +m[1] : null;
    return { file, verdict, line, output: String(r.output || ''), ok: verdict === e.expect && (!e.line || e.line === line) };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const builds = process.argv.includes('--all') ? ['stable', 'wasm', 'wasm-cps'] : ['stable'];
  const rows = Object.fromEntries(Object.keys(EVIDENCE).map((f) => [f, []]));
  let bad = 0;
  for (const b of builds) {
    for (const r of await runEvidence(b)) {
      const e = EVIDENCE[r.file];
      if (!r.ok) bad++;
      rows[r.file].push(`${r.verdict}${!e.correct || r.verdict === e.correct ? '' : ' !!'}${r.ok ? '' : ' (expected ' + e.expect + (e.line ? ` at line ${e.line}` : '') + ')'}`);
    }
  }
  console.log('!! = a correct checker would not give this verdict (accepted !! is unsound)\n');
  console.log('file'.padEnd(36) + builds.map((b) => b.padEnd(16)).join(''));
  for (const [f, vs] of Object.entries(rows)) console.log(f.padEnd(36) + vs.map((v) => v.padEnd(16)).join(''));
  if (bad) console.log(`\n${bad} verdict(s) differ from the ones the contract records`);
  process.exit(bad ? 1 : 0);
}
