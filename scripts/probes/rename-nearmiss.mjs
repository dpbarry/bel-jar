// For theorem cases that are NOT a renaming of any sibling: how far off is the closest
// sibling? Compares SKELETONS (every constructor -> C, every variable -> V), so naming
// plays no part: what is left is the structure of the argument.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { recsWithArms } from '../case-read-arms.mjs';
import { assembleCfgProgram } from '../../js/editor-src/prover/prover-corpus-decls.mjs';
import { declaredFamilies } from '../../js/editor-src/prover/case-pieces.mjs';
import { enumerateConstructorsTyped } from '../../js/editor-src/prover/hole-split.mjs';
import { stripLfComments } from '../../js/editor-src/prover/prover-certify.mjs';
import { DECL_IDENT } from '../../js/editor-src/prover/ident.mjs';

const rows = readFileSync('results/corpus/case-loo-verbatim-20261001b.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const unitKind = new Map(rows.filter((r) => r.kind === 'unit').map((r) => [r.unit, r.unitKind]));
const TOKEN = new RegExp(String.raw`${DECL_IDENT}|[0-9]+|[^\s]`, 'gu');
const IDENT = new RegExp(`^${DECL_IDENT}$`, 'u');
const KEYWORDS = new Set(['let', 'in', 'case', 'of', 'fn', 'mlam', 'impossible', '=>', '=', '->', '-', 'block', '_']);
const cache = new Map();
function programOf(unit) {
  if (cache.has(unit)) return cache.get(unit);
  let code;
  if (unitKind.get(unit) === 'cfg') {
    const dir = dirname(unit);
    code = assembleCfgProgram(readFileSync(unit, 'utf8'), (e) => { try { return readFileSync(join(dir, e), 'utf8'); } catch { return null; } }).code;
  } else code = readFileSync(unit, 'utf8').split('\r').join('');
  const ctors = new Set();
  for (const fam of declaredFamilies(code)) for (const c of enumerateConstructorsTyped(code, fam)) ctors.add(c.name);
  const recs = recsWithArms(code);
  const v = { ctors, recs, recNames: new Set(recs.map((r) => r.name)) };
  cache.set(unit, v);
  return v;
}
const skeleton = (text, P) => (stripLfComments(text).split('⇒').join('=>').match(TOKEN) || []).map((t) => {
  if (P.ctors.has(t)) return 'C';
  if (!IDENT.test(t) || KEYWORDS.has(t) || P.recNames.has(t)) return t;
  return 'V';
});
function dist(a, b) {
  const m = a.length; const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

const want = process.argv[2] || 'indexed';
const minArms = Number(process.argv[3] || 2);
const arms = rows.filter((r) => r.kind === 'arm' && r.scorable && r.result === want && r.nArms >= minArms);
const byRec = new Map();
for (const a of arms) { const k = `${a.unit}#${a.rec}#${a.nArms}`; if (!byRec.has(k)) byRec.set(k, []); byRec.get(k).push(a); }

const buckets = { 'same skeleton (0)': 0, 'within 10%': 0, '10-25%': 0, '25-50%': 0, 'over 50%': 0 };
let n = 0; const sizes = [];
const show = process.argv[4];
for (const [key, list] of byRec) {
  const a0 = list[0];
  const P = programOf(a0.unit);
  const rec = P.recs.filter((r) => r.name === a0.rec).find((r) => r.arms.length === a0.nArms);
  if (!rec) continue;
  const sk = rec.arms.map((x) => skeleton(x.text, P));
  const per = [];
  for (const a of list) {
    let best = Infinity;
    for (let d = 0; d < sk.length; d += 1) {
      if (d === a.arm) continue;
      const rel = dist(sk[d], sk[a.arm]) / Math.max(sk[d].length, sk[a.arm].length);
      if (rel < best) best = rel;
    }
    n += 1; sizes.push(sk[a.arm].length);
    const b = best === 0 ? 'same skeleton (0)' : best <= 0.10 ? 'within 10%' : best <= 0.25 ? '10-25%' : best <= 0.50 ? '25-50%' : 'over 50%';
    buckets[b] += 1;
    per.push(`${a.head}:${(best * 100).toFixed(0)}%`);
  }
  if (show && key.includes(show)) console.log(`${key.replace('Beluga-W/examples/', '')}\n   ${per.join('  ')}`);
}
console.log(`class ${want}, proofs with >=${minArms} cases: ${n} arms; closest sibling by STRUCTURE (names ignored):`);
let cum = 0;
for (const [b, c] of Object.entries(buckets)) { cum += c; console.log(`  ${b.padEnd(18)} ${String(c).padStart(4)}  ${(100 * c / n).toFixed(1).padStart(5)}%   cumulative ${(100 * cum / n).toFixed(1)}%`); }
sizes.sort((x, y) => x - y);
console.log(`median case length: ${sizes[Math.floor(sizes.length / 2)]} tokens`);
