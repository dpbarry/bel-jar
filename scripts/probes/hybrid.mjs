// The product question: lookup first (no search, one check), Orca for the rest.
// Joins three measurements on the same theorem cases, arm by arm.
//   node scripts/probes/hybrid.mjs <lookup-dump.json> <orca-ledger.jsonl> [class]
import { readFileSync } from 'node:fs';

const [dumpPath, orcaPath, cls = 'indexed'] = process.argv.slice(2);
const lookup = new Map(JSON.parse(readFileSync(dumpPath, 'utf8')).map((x) => [x.key, x.best]));
const rows = readFileSync(orcaPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const arms = rows.filter((r) => r.kind === 'arm' && r.scorable && r.result === cls && typeof r.reachable === 'boolean');
const key = (a) => `${a.unit}|${a.file}|${a.rec}|${a.arm}`;
const LOOKUP_FILLS = new Set(['identical', 'vars', 'predicted']);

function tally(set) {
  let inJoin = 0; let lk = 0; let orca = 0; let either = 0; let orcaOnly = 0; let lookupOnly = 0;
  const orcaSecsForRest = [];
  for (const a of set) {
    const best = lookup.get(key(a));
    if (best === undefined) continue;
    inJoin += 1;
    const l = LOOKUP_FILLS.has(best);
    const o = a.reachable;
    if (l) lk += 1;
    if (o) orca += 1;
    if (l || o) either += 1;
    if (o && !l) { orcaOnly += 1; orcaSecsForRest.push(a.fillSecs); }
    if (l && !o) lookupOnly += 1;
  }
  return { inJoin, lk, orca, either, orcaOnly, lookupOnly, orcaSecsForRest };
}
const pct = (x, d) => (d ? `${(100 * x / d).toFixed(1)}%` : '-');
const median = (xs) => (xs.length ? xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);
for (const [label, set] of [['all theorem cases', arms], ['proofs with >=6 cases', arms.filter((a) => a.nArms >= 6)]]) {
  const t = tally(set);
  console.log(`${label}: ${t.inJoin} cases in both measurements`);
  console.log(`  lookup alone (instant, one check)  ${pct(t.lk, t.inJoin)}`);
  console.log(`  Orca alone                         ${pct(t.orca, t.inJoin)}`);
  console.log(`  lookup, then Orca on the rest      ${pct(t.either, t.inJoin)}   (Orca adds ${t.orcaOnly}, median ${median(t.orcaSecsForRest).toFixed(1)} s each; the lookup alone has ${t.lookupOnly} Orca misses)`);
}
