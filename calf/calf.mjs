// Calf: .calf files, closed terms with binders (D13), elaborated to Beluga by the rules in
// calf/contract.md, in the surface D14 decides. Calf writes; Beluga decides (§0): every judgment the
// author states and every case the author draws is written where Beluga type-checks it, and Calf
// checks only what it needs in order to write the output (names resolve, arities match, every
// metavariable has one category). When Beluga refuses, the refusal comes back at the .calf line
// it came from, reworded for its class (D10).
//
//   node calf/calf.mjs calf/examples/sum-fixed.calf           the Beluga it writes, which Beluga checks
//   node calf/calf.mjs calf/examples/sum-fixed.calf --shown   the same with the checks erased (D15)
//   node calf/calf.mjs calf/examples/sum-fixed.calf --map     each Beluga line beside its .calf line
//   node calf/calf.mjs calf/examples/sum-fixed.calf --check   Beluga's verdict, in Calf's words
//   node calf/calf.mjs calf/examples/vsound-fixed.calf        binders (D13)
//
// The elaborator itself is js/editor-src/calf/elaborator.mjs, which the editor bundles; this file is
// its command line and its Node checker, and exports both.
//
// Tests: tests/test-calf.mjs (the elaborator alone), tests/test-calf-beluga.mjs (with Beluga).

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Decline, check, translate } from '../js/editor-src/calf/elaborator.mjs';

export * from '../js/editor-src/calf/elaborator.mjs';

// ───────────────────────── checking ─────────────────────────

/** A checker over one Beluga instance (the stable JS build, the test suite's oracle, by default). */
export async function loadChecker(build = 'stable') {
  const { loadBelugaRuntime } = await import(new URL('../tests/_beluga-runtime.mjs', import.meta.url).href);
  const { Beluga } = await loadBelugaRuntime(build);
  return (belText) => {
    try { return Beluga.checkFromString(belText); } catch (e) { return { ok: false, output: `Beluga stopped: ${e && e.message}` }; }
  };
}

// ───────────────────────── command line ─────────────────────────

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [path, ...flags] = process.argv.slice(2);
  if (!path) {
    console.error('usage: node calf/calf.mjs <file.calf> [--shown] [--map | --check]');
    process.exit(2);
  }
  if (!path.endsWith('.calf')) {
    console.error(`${path}: Calf reads .calf files`);
    process.exit(2);
  }
  const src = readFileSync(path, 'utf8');
  if (flags.includes('--check')) {
    const r = check(src, await loadChecker());
    if (r.ok) console.log(`${path}: Beluga accepts it`);
    else console.error(`${path}:${r.line ?? '?'}: ${r.message}`);
    process.exit(r.ok ? 0 : 1);
  }
  let tr;
  try { tr = translate(src); } catch (e) {
    if (!(e instanceof Decline)) throw e;
    console.error(`${path}:${e.line}: ${e.message}`);
    process.exit(1);
  }
  const form = flags.includes('--shown') ? tr.shown : tr;
  if (flags.includes('--map')) {
    form.lines.forEach((l, n) => { if (l.src) console.log(`${String(n + 1).padStart(4)}  <- ${String(l.src).padStart(4)}   ${l.text}`); });
  } else process.stdout.write(form.bel);
}
