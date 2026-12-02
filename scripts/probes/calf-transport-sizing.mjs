// Transport sizing — how much of a Beluga proof is "the same case again"?
//
// QUESTION. If an author writes one case per distinct argument SHAPE, what
// fraction of the remaining case arms could in principle be transported from a
// sibling arm by renaming constructors?
//
// METHOD. Parse every proof with BelJar's own Beluga grammar. For each `rec`,
// take its case arms and reduce each to a structural signature that keeps the
// argument's shape and discards every constructor and variable name -- names are
// exactly what the constructor index would rewrite. Arms in a group of size >= 2
// are transportable except for the one the author must write.
//
// Two signatures, deliberately, to bracket the answer:
//   COARSE - counts only (IH uses, lets, nested cases, return kind). Upper bound.
//   STRICT - the ordered sequence of operations plus the counts. Lower bound.
//
// CONTROL. A permutation test: shuffle arm signatures across all proofs while
// preserving each proof's arm count, and recompute. If real proofs are no more
// self-similar than the shuffled ones, the signature is too coarse to mean
// anything and the number is noise.
//
// CAVEAT, stated in the output. Same shape is NECESSARY, not SUFFICIENT. Two
// arms can share a shape and still need different lemmas. This measures a
// CEILING on transport, not transport.
//
// Run: node scripts/probes/calf-transport-sizing.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parser } from '../../js/editor-src/beluga-parser.js';

const root = fileURLToPath(new URL('../../', import.meta.url));

function walk(dir, out = []) {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (e.endsWith('.bel')) out.push(p);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Extract, per `rec`, the case arms of its outermost case expression.
// ---------------------------------------------------------------------------
function recsWithArms(src) {
  const tree = parser.parse(src);
  const text = (n) => src.slice(n.from, n.to);
  const recs = [];

  tree.iterate({
    enter(node) {
      if (node.name !== 'RecBody') return;
      const body = node.node;
      // the rec's own name: first LowerIdentifier child
      let recName = null;
      const nameNode = body.getChild('LowerIdentifier');
      if (nameNode) recName = text(nameNode);
      if (!recName) return;

      // outermost CaseExpression inside this rec
      let outer = null;
      body.cursor().iterate((n) => {
        if (outer) return false;
        if (n.name === 'CaseExpression') { outer = n.node; return false; }
        return true;
      });
      if (!outer) return;

      const caseBody = outer.getChild('CaseBody');
      if (!caseBody) return;
      const arms = [];
      for (let c = caseBody.firstChild; c; c = c.nextSibling) {
        if (c.name === 'CaseBranch') arms.push(c.node);
      }
      if (arms.length >= 2) recs.push({ recName, arms, text });
    },
  });
  return recs;
}

// ---------------------------------------------------------------------------
// Signature of one arm's BODY (everything right of `=>`).
// Constructor and variable names are deliberately discarded.
// ---------------------------------------------------------------------------
function armSignature(arm, recName, text) {
  // body = the last Expression child of the branch
  let body = null;
  for (let c = arm.firstChild; c; c = c.nextSibling) {
    if (c.name === 'Expression' || c.name.endsWith('Expression')) body = c.node;
  }
  if (!body) return null;

  const ops = [];
  let lets = 0;
  let nestedCase = 0;
  let ihCalls = 0;
  let otherCalls = 0;

  body.cursor().iterate((n) => {
    switch (n.name) {
      case 'LetExpression': lets += 1; ops.push('L'); break;
      case 'CaseExpression': nestedCase += 1; ops.push('C'); break;
      case 'LowerIdentifier': {
        const t = text(n.node);
        if (t === recName) { ihCalls += 1; ops.push('I'); }
        break;
      }
      default: break;
    }
    return true;
  });

  // return kind: what the arm finally produces
  const tail = text(body).trim();
  let ret = 'other';
  if (/^\[[^\]]*\]\s*$/.test(tail.split('\n').pop().trim())) ret = 'box';
  if (new RegExp(`\\b${recName}\\b[^;]*$`).test(tail)) ret = 'tailcall';

  return {
    coarse: `ih=${ihCalls};let=${lets};case=${nestedCase};ret=${ret}`,
    strict: `ih=${ihCalls};let=${lets};case=${nestedCase};ret=${ret};seq=${ops.join('')}`,
  };
}

// ---------------------------------------------------------------------------
// Transportable fraction for one grouping of signatures.
// One arm per distinct signature must be authored; the rest are transportable.
// ---------------------------------------------------------------------------
function transportable(sigs) {
  const groups = new Map();
  for (const s of sigs) groups.set(s, (groups.get(s) || 0) + 1);
  return sigs.length - groups.size; // arms beyond the first of each shape
}

// ---------------------------------------------------------------------------
// Collect
// ---------------------------------------------------------------------------
const files = walk(join(root, 'Beluga-W', 'examples'));
const proofs = [];
let parsedFiles = 0;
let skipped = 0;

for (const f of files) {
  let src;
  try { src = readFileSync(f, 'utf8'); } catch { skipped += 1; continue; }
  let rs;
  try { rs = recsWithArms(src); } catch { skipped += 1; continue; }
  if (!rs.length) continue;
  parsedFiles += 1;
  for (const r of rs) {
    const sigs = r.arms.map((a) => armSignature(a, r.recName, r.text)).filter(Boolean);
    if (sigs.length >= 2) {
      proofs.push({
        file: relative(root, f).replace(/\\/g, '/'),
        rec: r.recName,
        n: sigs.length,
        coarse: sigs.map((s) => s.coarse),
        strict: sigs.map((s) => s.strict),
      });
    }
  }
}

function report(kind) {
  const totalArms = proofs.reduce((a, p) => a + p.n, 0);
  const t = proofs.reduce((a, p) => a + transportable(p[kind]), 0);
  return { totalArms, t, pct: (100 * t) / totalArms };
}

// permutation control: shuffle signatures across proofs, keep proof sizes
function shuffled(kind, rounds = 200) {
  const pool = proofs.flatMap((p) => p[kind]);
  let acc = 0;
  for (let r = 0; r < rounds; r += 1) {
    const bag = pool.slice();
    for (let i = bag.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    let k = 0;
    let t = 0;
    for (const p of proofs) { t += transportable(bag.slice(k, k + p.n)); k += p.n; }
    acc += t;
  }
  const totalArms = proofs.reduce((a, p) => a + p.n, 0);
  return { t: acc / rounds, pct: (100 * acc) / rounds / totalArms };
}

console.log(`files parsed with >=1 multi-arm rec: ${parsedFiles}   skipped: ${skipped}`);
console.log(`proofs (recs with >=2 arms): ${proofs.length}`);
console.log(`case arms total: ${proofs.reduce((a, p) => a + p.n, 0)}`);
console.log();

for (const kind of ['coarse', 'strict']) {
  const o = report(kind);
  const c = shuffled(kind);
  console.log(`--- ${kind.toUpperCase()} signature ---`);
  console.log(`  observed transportable : ${o.t} / ${o.totalArms}  = ${o.pct.toFixed(1)}%`);
  console.log(`  shuffled control       : ${c.t.toFixed(1)} / ${o.totalArms}  = ${c.pct.toFixed(1)}%`);
  console.log(`  lift over control      : ${(o.pct - c.pct).toFixed(1)} points`);
  console.log();
}

// How big is the signature space? If it is tiny, large proofs collide by chance
// and the size trend below is an artifact rather than a finding.
for (const kind of ['coarse', 'strict']) {
  const distinct = new Set(proofs.flatMap((p) => p[kind])).size;
  console.log(`distinct ${kind} signatures corpus-wide: ${distinct}`);
}
console.log();

// Distribution by proof size, EACH BUCKET WITH ITS OWN CONTROL. Larger proofs
// have more chances to collide, so a raw size trend proves nothing on its own.
function shuffledFor(sel, kind, rounds = 400) {
  const pool = proofs.flatMap((p) => p[kind]); // draw from the whole corpus
  const arms = sel.reduce((a, p) => a + p.n, 0);
  let acc = 0;
  for (let r = 0; r < rounds; r += 1) {
    let t = 0;
    for (const p of sel) {
      const bag = [];
      for (let i = 0; i < p.n; i += 1) bag.push(pool[Math.floor(Math.random() * pool.length)]);
      t += transportable(bag);
    }
    acc += t;
  }
  return (100 * acc) / rounds / arms;
}

console.log('--- by proof size, each with its own chance-collision control (COARSE) ---');
console.log('  size    proofs  arms   observed   control    lift');
const buckets = [[2, 3], [4, 5], [6, 9], [10, 999]];
for (const [lo, hi] of buckets) {
  const sel = proofs.filter((p) => p.n >= lo && p.n <= hi);
  if (!sel.length) continue;
  const arms = sel.reduce((a, p) => a + p.n, 0);
  const obs = (100 * sel.reduce((a, p) => a + transportable(p.coarse), 0)) / arms;
  const ctl = shuffledFor(sel, 'coarse');
  const label = `${lo}-${hi === 999 ? '+' : hi}`;
  console.log(`  ${label.padEnd(7)} ${String(sel.length).padStart(5)} ${String(arms).padStart(6)}   ${obs.toFixed(1).padStart(6)}%   ${ctl.toFixed(1).padStart(6)}%   ${(obs - ctl).toFixed(1).padStart(5)}`);
}

// The population that actually matters: proofs big enough to be worth automating.
const big = proofs.filter((p) => p.n >= 6);
const bigArms = big.reduce((a, p) => a + p.n, 0);
const bigT = big.reduce((a, p) => a + transportable(p.coarse), 0);
const bigCtl = shuffledFor(big, 'coarse');
console.log();
console.log(`--- proofs with >=6 arms (the population worth automating) ---`);
console.log(`  ${big.length} proofs, ${bigArms} arms`);
console.log(`  observed transportable: ${bigT}/${bigArms} = ${((100 * bigT) / bigArms).toFixed(1)}%`);
console.log(`  chance control        : ${bigCtl.toFixed(1)}%`);
console.log(`  lift                  : ${(((100 * bigT) / bigArms) - bigCtl).toFixed(1)} points`);

console.log();
console.log('--- most self-similar proofs (COARSE, >=4 arms) ---');
proofs
  .filter((p) => p.n >= 4)
  .map((p) => ({ ...p, pct: (100 * transportable(p.coarse)) / p.n }))
  .sort((a, b) => b.pct - a.pct || b.n - a.n)
  .slice(0, 12)
  .forEach((p) => console.log(`  ${p.pct.toFixed(0).padStart(3)}%  ${String(p.n).padStart(2)} arms  ${p.rec}  (${p.file})`));

console.log();
console.log('CEILING, not transport: same shape is necessary, not sufficient.');
