// Is a hidden case a RENAMING of a sibling, and is that renaming PREDICTABLE from the
// signature alone? Text only: no Beluga, no engine.
//
//  identical   the sibling's arm is the same text
//  vars        same up to renaming variables
//  ctors       same up to renaming variables AND constructors (e_succ->e_pred, t_succ->t_pred)
//  predicted   ...and the constructor renaming is what a signature lookup gives:
//              the two rules differ by an object constructor (succ->pred); every other
//              constructor in the body is replaced by the one constructor of its own
//              family that differs from it in exactly that way.
// A predicted arm equals the author's arm up to variable names, so it certainly checks.
import fs, { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { recsWithArms } from '../case-read-arms.mjs';
import { assembleCfgProgram } from '../../js/editor-src/prover/prover-corpus-decls.mjs';
import { declaredFamilies } from '../../js/editor-src/prover/case-pieces.mjs';
import { enumerateConstructorsTyped } from '../../js/editor-src/prover/hole-split.mjs';
import { stripLfComments } from '../../js/editor-src/prover/prover-certify.mjs';
import { DECL_IDENT } from '../../js/editor-src/prover/ident.mjs';

const ledger = 'results/corpus/case-loo-verbatim-20261001b.jsonl';
const rows = readFileSync(ledger, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const unitKind = new Map(rows.filter((r) => r.kind === 'unit').map((r) => [r.unit, r.unitKind]));
const TOKEN = new RegExp(String.raw`${DECL_IDENT}|[0-9]+|[^\s]`, 'gu');
const IDENT = new RegExp(`^${DECL_IDENT}$`, 'u');
const KEYWORDS = new Set(['let', 'in', 'case', 'of', 'fn', 'mlam', 'impossible', '=>', '=', '->', '-', 'block', 'if', 'then', 'else', '_']);

const progCache = new Map();
function programOf(unit) {
  if (progCache.has(unit)) return progCache.get(unit);
  let code;
  if (unitKind.get(unit) === 'cfg') {
    const dir = dirname(unit);
    code = assembleCfgProgram(readFileSync(unit, 'utf8'), (e) => { try { return readFileSync(join(dir, e), 'utf8'); } catch { return null; } }).code;
  } else code = readFileSync(unit, 'utf8').split('\r').join('');
  const ctors = new Map();
  for (const fam of declaredFamilies(code)) {
    for (const c of enumerateConstructorsTyped(code, fam)) {
      if (!ctors.has(c.name)) ctors.set(c.name, { fam, arity: c.argTypes.length, indices: (c.result && c.result.indices) || [] });
    }
  }
  const recs = recsWithArms(code);
  const v = { code, ctors, recs, recNames: new Set(recs.map((r) => r.name)) };
  progCache.set(unit, v);
  return v;
}
const tokens = (text) => stripLfComments(text).split('⇒').join('=>').match(TOKEN) || [];

// Align two arms token by token. Returns the constructor map, or null if they differ in
// anything but variable and constructor names.
function align(donor, target, P) {
  const a = tokens(donor); const b = tokens(target);
  if (a.length !== b.length) return null;
  const sigma = new Map(); const rho = new Map(); const rhoInv = new Map();
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]; const y = b[i];
    const cx = P.ctors.has(x); const cy = P.ctors.has(y);
    if (cx || cy) {
      if (!(cx && cy)) return null;
      if (sigma.has(x) && sigma.get(x) !== y) return null;
      sigma.set(x, y);
      continue;
    }
    const fixed = (t) => !IDENT.test(t) || KEYWORDS.has(t) || P.recNames.has(t);
    if (fixed(x) || fixed(y)) { if (x !== y) return null; continue; }
    if (rho.has(x) && rho.get(x) !== y) return null;
    if (rhoInv.has(y) && rhoInv.get(y) !== x) return null;
    rho.set(x, y); rhoInv.set(y, x);
  }
  const varsRenamed = [...rho].some(([x, y]) => x !== y);
  const ctorsRenamed = [...sigma].some(([x, y]) => x !== y);
  return { sigma, kind: ctorsRenamed ? 'ctors' : (varsRenamed ? 'vars' : 'identical') };
}

// The object constructors a rule's conclusion mentions, in order.
const objSeq = (P, name) => (P.ctors.get(name).indices.join(' ').match(TOKEN) || []).filter((t) => P.ctors.has(t));
// THE LOOKUP. The donor rule and the target rule differ in the object constructors
// their conclusions mention (e_succ talks about `succ`, e_pred about `pred`): theta.
// Every other constructor in the body is then renamed by ONE rule:
//   - it does not mention a changed object constructor  -> leave it alone
//   - it does -> the unique constructor of the same family and arity that mentions
//     the new one in its place (t_succ -> the `oft` rule about `pred`)
// Returns true when that reproduces the author's renaming exactly, with no choice left.
function predicted(sigma, headD, headT, P) {
  const theta = new Map();
  if (P.ctors.has(headD) && P.ctors.has(headT)) {
    const sd = objSeq(P, headD); const st = objSeq(P, headT);
    if (sd.length === st.length) {
      let ok = true;
      for (let i = 0; i < sd.length && ok; i += 1) {
        if (theta.has(sd[i]) && theta.get(sd[i]) !== st[i]) ok = false;
        else theta.set(sd[i], st[i]);
      }
      if (!ok) theta.clear();
    }
  }
  const changed = new Set([...theta].filter(([x, y]) => x !== y).map(([x]) => x));
  const range = new Set(theta.values());
  for (const [k, want] of sigma) {
    if (k === headD) continue;
    if (theta.has(k)) { if (theta.get(k) !== want) return false; continue; }
    const seq = objSeq(P, k);
    if (!seq.some((t) => changed.has(t))) { if (want !== k) return false; continue; }
    const info = P.ctors.get(k);
    const goal = seq.filter((t) => theta.has(t)).map((t) => theta.get(t)).join(' ');
    const cands = [...P.ctors]
      .filter(([, c]) => c.fam === info.fam && c.arity === info.arity)
      .map(([n]) => n)
      .filter((n) => objSeq(P, n).filter((t) => range.has(t)).join(' ') === goal);
    if (cands.length !== 1 || cands[0] !== want) return false;
  }
  return true;
}

const want = process.argv[2] || 'indexed';
const arms = rows.filter((r) => r.kind === 'arm' && r.scorable && r.result === want);
const byRec = new Map();
for (const a of arms) {
  const k = `${a.unit}#${a.rec}#${a.nArms}`;
  if (!byRec.has(k)) byRec.set(k, []);
  byRec.get(k).push(a);
}

const RANK = { none: 0, ctors: 1, predicted: 2, vars: 3, identical: 4 };
const blank = () => ({ identical: 0, vars: 0, predicted: 0, ctors: 0, none: 0 });
const tally = blank(); const big = blank();
let n = 0; let nBig = 0; let classesTotal = 0; let armsInRecs = 0;
const famSizes = []; const examples = []; const missed = []; const perArm = [];
for (const [, list] of byRec) {
  const a0 = list[0];
  const P = programOf(a0.unit);
  const rec = P.recs.filter((r) => r.name === a0.rec).find((r) => r.arms.length === a0.nArms);
  if (!rec) continue;
  const texts = rec.arms.map((x) => x.text);
  const heads = texts.map((t) => (tokens(t).find((tok) => P.ctors.has(tok)) || null));
  // classes under free + predicted renaming = the cases the author must still write
  const parent = texts.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i]; return i; };
  for (const a of list) {
    const t = a.arm; let best = 'none';
    for (let d = 0; d < texts.length; d += 1) {
      if (d === t) continue;
      const al = align(texts[d], texts[t], P);
      if (!al) continue;
      let kind = al.kind;
      const others = [...al.sigma].filter(([k, v]) => k !== v && k !== heads[d]);
      // Only the pattern head differs: the body is the sibling's, word for word or up
      // to variable names. Nothing about constructors needs to be known.
      if (kind === 'ctors' && !others.length) kind = 'vars';
      else if (kind === 'ctors' && predicted(al.sigma, heads[d], heads[t], P)) kind = 'predicted';
      if (kind !== 'ctors') parent[find(t)] = find(d);
      if (RANK[kind] > RANK[best]) best = kind;
      if (kind === 'ctors') {
        for (const [k] of others) famSizes.push([...P.ctors].filter(([, c]) => c.fam === P.ctors.get(k).fam).length);
        if (missed.length < 4) missed.push(`${a.file.replace('Beluga-W/examples/', '')}#${a.rec}: ${heads[d]} -> ${heads[t]}   also ${others.map(([k, v]) => `${k}->${v}`).join(', ') || '(head only)'}`);
      }
      if (kind === 'predicted' && examples.length < 4) {
        examples.push(`${a.file.replace('Beluga-W/examples/', '')}#${a.rec}: ${heads[d]} -> ${heads[t]}   also ${others.map(([k, v]) => `${k}->${v}`).join(', ') || '(head only)'}`);
      }
    }
    tally[best] += 1; n += 1;
    perArm.push({ key: `${a.unit}|${a.file}|${a.rec}|${a.arm}`, best });
    if (a.nArms >= 6) { big[best] += 1; nBig += 1; }
  }
  classesTotal += new Set(texts.map((_, i) => find(i))).size;
  armsInRecs += texts.length;
}
const pct = (x, d) => (d ? `${x}/${d} = ${(100 * x / d).toFixed(1)}%` : `${x}/0`);
const show = (label, t, d) => {
  const free = t.identical + t.vars; const smart = free + t.predicted; const ceil = smart + t.ctors;
  console.log(label);
  console.log(`  a sibling is the same text, or the same up to variable names : ${pct(free, d)}`);
  console.log(`  + constructor renaming PREDICTED from the signature          : ${pct(smart, d)}   (+${t.predicted})`);
  console.log(`  + constructor renaming the lookup does NOT predict           : ${pct(ceil, d)}   (+${t.ctors})`);
  console.log(`  no sibling is a renaming at all (a genuinely different case) : ${pct(t.none, d)}`);
};
console.log(`class: ${want}   proofs: ${byRec.size}`);
show('ALL ARMS', tally, n);
show('PROOFS WITH >=6 CASES', big, nBig);
console.log(`\ncases the author would still write (free + predicted renaming): ${classesTotal} of ${armsInRecs} = ${(100 * classesTotal / armsInRecs).toFixed(1)}%`);
if (famSizes.length) console.log(`unpredicted renamings: brute force would try ${(famSizes.reduce((x, y) => x + y, 0) / famSizes.length).toFixed(1)} constructors per renamed name on average`);
console.log('predicted, e.g.:'); for (const e of examples) console.log('  ' + e);
console.log('renamed but NOT predicted, e.g.:'); for (const e of missed) console.log('  ' + e);
const dumpAt = process.argv.indexOf('--dump');
if (dumpAt > 0) fs.writeFileSync(process.argv[dumpAt + 1], JSON.stringify(perArm));
