// Can the SHIPPED engine (Orca) fill a single missing case, once the author's case
// split is there? For each case of one proof: replace its body with `?`, run
// proveProgram on that one hole, then re-check the result independently.
//
//   node scripts/probes/orca-cases.mjs [cfg-or-file] [rec] [maxSteps]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { TextDecoder, TextEncoder } from 'node:util';
import { recsWithArms, replaceArm } from '../case-read-arms.mjs';
import { slicesFor } from '../case-harness-lib.mjs';
import { assembleCfgProgram, enumerateDecls } from '../../js/editor-src/prover/prover-corpus-decls.mjs';
import { splitArm } from '../../js/editor-src/prover/case-pieces.mjs';
import { proveProgram } from '../../js/editor-src/prover/prover-orchestrator.mjs';
import { theoremUnderProof } from '../../js/editor-src/prover/prover-hyp.mjs';

const target = process.argv[2] || 'Beluga-W/examples/tapl/ch3+arith+leq/sources.cfg';
const recName = process.argv[3] || 'tps';
const maxSteps = Number(process.argv[4] || 15);

let code;
if (target.endsWith('.cfg')) {
  const dir = path.dirname(target);
  code = assembleCfgProgram(fs.readFileSync(target, 'utf8'), (e) => { try { return fs.readFileSync(path.join(dir, e), 'utf8'); } catch { return null; } }).code;
} else code = fs.readFileSync(target, 'utf8').split('\r').join('');

const src = fs.readFileSync('beluga_web.bc.js', 'utf8');
const ctx = { console, TextDecoder, TextEncoder, setTimeout, clearTimeout };
ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(src, ctx);
let checks = 0;
const check = (prog) => { checks += 1; const r = ctx.Beluga.checkFromString(prog); return { ok: !!r.ok, output: String(r.output || '') }; };

const rec = recsWithArms(code).find((r) => r.name === recName);
const decls = enumerateDecls(code);
let prog = code; let shift = 0;
for (const sl of slicesFor(code, decls, rec)) { if (sl.how === 'full' || check(sl.prog).ok) { prog = sl.prog; shift = sl.shift; break; } }
const arms = rec.arms.map((a) => ({ ...a, from: a.from + shift, to: a.to + shift }));
const declStart = arms[0].from - (rec.arms[0].from - rec.from);

console.log(`${recName}: ${arms.length} cases, Orca on one hole at a time, maxSteps ${maxSteps}\n`);
const results = [];
for (const arm of arms) {
  const sp = splitArm(arm.text);
  const masked = replaceArm(prog, arm, `${sp.pattern} =>\n?`);
  const declText = masked.slice(declStart, masked.indexOf('\n;', declStart) + 2);
  // The tree's span for a rec starts at its NAME; the reader wants the keyword too.
  const thm = theoremUnderProof(/^\s*(rec|proof|and)\b/.test(declText) ? declText : `rec ${declText}`);
  const head = (sp.pattern.match(/\|-\s*([^\s\]]+)/) || [])[1] || sp.pattern;
  if (!thm) { console.log(`  ?  ${head.padEnd(18)} could not read the theorem`); continue; }
  const before = checks; const t0 = Date.now();
  let r;
  try {
    r = await proveProgram(masked, thm, async (s) => check(s), { maxSteps, certifyTrim: false });
  } catch (e) { r = { complete: false, stuck: { reason: 'threw: ' + e.message } }; }
  const secs = (Date.now() - t0) / 1000; const used = checks - before;
  // Independent re-check: the whole program, holes counted, totality as the author wrote it.
  let verified = false; let filledText = '';
  if (r && r.complete && typeof r.code === 'string') {
    const v = check(r.code);
    verified = v.ok && !/## Holes/.test(v.output);
    const after = recsWithArms(r.code).find((x) => x.name === recName);
    if (after) filledText = after.arms[arm.index != null ? arm.index : arms.indexOf(arm)]?.text || '';
  }
  results.push({ head, complete: !!(r && r.complete), verified, secs, used, reason: r && r.stuck && r.stuck.reason, filledText, authored: arm.text });
  console.log(`  ${verified ? '✓' : (r && r.complete ? '!' : '✗')}  ${head.padEnd(18)} ${verified ? 'filled' : 'not filled'}   ${String(used).padStart(4)} checks  ${secs.toFixed(1).padStart(6)} s${verified ? '' : `   (${(r && r.stuck && r.stuck.reason) || (r && r.complete ? 'claimed complete, failed re-check' : 'no result')})`}`);
}
const ok = results.filter((x) => x.verified);
const tot = (f) => results.reduce((n, x) => n + f(x), 0);
console.log(`\nOrca fills ${ok.length} of ${results.length}; ${tot((x) => x.used)} checks, ${tot((x) => x.secs).toFixed(0)} s in all; per filled case median ${ok.length ? ok.map((x) => x.secs).sort((a, b) => a - b)[Math.floor(ok.length / 2)].toFixed(1) : '-'} s`);
if (process.argv.includes('--show')) for (const x of ok.slice(0, 3)) console.log(`\n--- ${x.head}: Orca ---\n${x.filledText}\n--- ${x.head}: author ---\n${x.authored}`);
