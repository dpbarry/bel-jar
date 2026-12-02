// What the signature lookup would actually do on one real proof.
//
// The generator sees only the cases already written and the NAME of the rule to fill.
// It never sees the author's text for that rule; that is used afterwards, only to compare.
//
// Scenario: go through the proof in order. A case the lookup can produce from a case
// already written, and that Beluga accepts, is FILLED. Anything else the author writes.
//
//   node scripts/probes/lookup-demo.mjs [cfg-or-file] [rec]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { TextDecoder, TextEncoder } from 'node:util';
import { recsWithArms, replaceArm } from '../case-read-arms.mjs';
import { slicesFor } from '../case-harness-lib.mjs';
import { assembleCfgProgram, enumerateDecls } from '../../js/editor-src/prover/prover-corpus-decls.mjs';
import { declaredFamilies, splitArm } from '../../js/editor-src/prover/case-pieces.mjs';
import { enumerateConstructorsTyped } from '../../js/editor-src/prover/hole-split.mjs';
import { stripLfComments } from '../../js/editor-src/prover/prover-certify.mjs';
import { DECL_IDENT } from '../../js/editor-src/prover/ident.mjs';

const target = process.argv[2] || 'Beluga-W/examples/tapl/ch3+arith+leq/sources.cfg';
const recName = process.argv[3] || 'tps';
const quiet = process.argv.includes('--quiet');

let code;
if (target.endsWith('.cfg')) {
  const dir = path.dirname(target);
  code = assembleCfgProgram(fs.readFileSync(target, 'utf8'), (e) => { try { return fs.readFileSync(path.join(dir, e), 'utf8'); } catch { return null; } }).code;
} else code = fs.readFileSync(target, 'utf8').split('\r').join('');

// ── the signature, as data ───────────────────────────────────────────────────
const TOKEN = new RegExp(String.raw`${DECL_IDENT}|[0-9]+|[^\s]`, 'gu');
const ctors = new Map();
for (const fam of declaredFamilies(code)) {
  for (const c of enumerateConstructorsTyped(code, fam)) {
    if (!ctors.has(c.name)) ctors.set(c.name, { fam, arity: c.argTypes.length, indices: (c.result && c.result.indices) || [] });
  }
}
const objSeq = (name) => (ctors.get(name).indices.join(' ').match(TOKEN) || []).filter((t) => ctors.has(t));

// ── the lookup ───────────────────────────────────────────────────────────────
// From a written case for rule `from`, produce the case for rule `to`, or say why not.
function transport(armText, from, to) {
  const a = ctors.get(from); const b = ctors.get(to);
  if (!a || !b) return { why: 'not a rule of the signature' };
  if (a.fam !== b.fam) return { why: 'a different judgment' };
  if (a.arity !== b.arity) return { why: `${to} has ${b.arity} premises, ${from} has ${a.arity}` };
  const sa = objSeq(from); const sb = objSeq(to);
  const theta = new Map([[from, to]]);
  if (sa.length === sb.length) {
    for (let i = 0; i < sa.length; i += 1) {
      if (theta.has(sa[i]) && theta.get(sa[i]) !== sb[i]) return { why: 'the two rules do not line up' };
      theta.set(sa[i], sb[i]);
    }
  }
  const changed = new Set([...theta].filter(([x, y]) => x !== y && x !== from).map(([x]) => x));
  const range = new Set([...theta].filter(([x]) => x !== from).map(([, y]) => y));
  const renames = new Map();
  let out = '';
  let last = 0;
  const clean = stripLfComments(armText) === armText ? armText : armText; // comments kept verbatim
  for (const m of clean.matchAll(TOKEN)) {
    const k = m[0];
    if (!ctors.has(k)) continue;
    let repl = k;
    if (theta.has(k)) repl = theta.get(k);
    else if (objSeq(k).some((t) => changed.has(t))) {
      const info = ctors.get(k);
      const goal = objSeq(k).filter((t) => theta.has(t)).map((t) => theta.get(t)).join(' ');
      const cands = [...ctors].filter(([, c]) => c.fam === info.fam && c.arity === info.arity).map(([n]) => n)
        .filter((n) => objSeq(n).filter((t) => range.has(t)).join(' ') === goal);
      if (cands.length !== 1) return { why: `no single rule of ${info.fam} plays the part of ${k} (${cands.length} candidates)` };
      repl = cands[0];
    }
    if (repl !== k) renames.set(k, repl);
    out += clean.slice(last, m.index) + repl;
    last = m.index + k.length;
  }
  out += clean.slice(last);
  return { text: out, renames };
}

// ── the oracle, once per filled case ─────────────────────────────────────────
const src = fs.readFileSync('beluga_web.bc.js', 'utf8');
const ctx = { console, TextDecoder, TextEncoder, setTimeout, clearTimeout };
ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
let checks = 0; let checkMs = 0;
const check = (prog) => {
  checks += 1; const t0 = Date.now();
  const r = ctx.Beluga.checkFromString(prog); checkMs += Date.now() - t0;
  return { ok: !!r.ok, out: String(r.output || '') };
};

const rec = recsWithArms(code).find((r) => r.name === recName);
const decls = enumerateDecls(code);
let prog = code; let shift = 0;
for (const sl of slicesFor(code, decls, rec)) { if (sl.how === 'full' || check(sl.prog).ok) { prog = sl.prog; shift = sl.shift; break; } }
const arms = rec.arms.map((a) => ({ ...a, from: a.from + shift, to: a.to + shift, head: (a.text.match(TOKEN) || []).find((t) => ctors.has(t)) }));

const written = [];
const lines = [];
let filled = 0; const fillMs = [];
for (const arm of arms) {
  const t0 = Date.now();
  let result = null; const reasons = [];
  for (const w of written) {
    const g = transport(w.text, w.head, arm.head);
    if (!g.text) { reasons.push(`${w.head}: ${g.why}`); continue; }
    // A produced case must be NEW work: a donor that maps onto itself teaches nothing.
    const r = check(replaceArm(prog, arm, g.text));
    if (r.ok) { result = { from: w.head, text: g.text, renames: g.renames }; break; }
    reasons.push(`${w.head}: Beluga refused it`);
  }
  if (result) {
    filled += 1; fillMs.push(Date.now() - t0);
    const sameAsAuthor = (result.text.match(TOKEN) || []).join(' ') === (arm.text.match(TOKEN) || []).join(' ');
    lines.push({ head: arm.head, verdict: 'FILLED', detail: `from ${result.from}${result.renames.size ? ', renaming ' + [...result.renames].map(([k, v]) => `${k}→${v}`).join(', ') : ''}${sameAsAuthor ? '' : '  (differs from what the author wrote, still accepted)'}`, text: result.text });
  } else {
    written.push(arm);
    const near = reasons.find((r) => /Beluga refused/.test(r)) || reasons.find((r) => !/premises|different judgment/.test(r)) || reasons[0];
    lines.push({ head: arm.head, verdict: 'you write', detail: written.length === 1 ? 'first case, nothing to copy from' : (near ? `closest: ${near}` : '') });
  }
}

console.log(`${recName} in ${target.replace('Beluga-W/examples/', '')}: ${arms.length} cases\n`);
for (const l of lines) console.log(`  ${l.verdict === 'FILLED' ? '✓ filled  ' : '✎ you write'}  ${l.head.padEnd(18)} ${l.detail}`);
console.log(`\nyou write ${written.length} of ${arms.length}; the lookup fills ${filled}.`);
console.log(`Beluga calls: ${checks - 1} (${(checkMs / Math.max(1, checks)).toFixed(0)} ms each on the sliced proof); per filled case ${fillMs.length ? Math.round(fillMs.reduce((a, b) => a + b, 0) / fillMs.length) : 0} ms including the check`);
if (!quiet) {
  const show = lines.filter((l) => l.verdict === 'FILLED').slice(0, 2);
  for (const l of show) console.log(`\n--- produced for ${l.head} ---\n${l.text}`);
}
