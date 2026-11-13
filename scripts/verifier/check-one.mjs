// One check, in a process of its own (docs/MARKETPLACE.md §2). The verifier
// (verifier.mjs) starts it with a memory cap, gives it a job on stdin, and kills
// it past the time limit; it answers with the verdict on stdout and nothing else.
//
//   stdin:  { files: [{ path, text }], runtime: { build, stamp, commit } }
//   stdout: the verdict (js/verify/verdict.mjs)
//
// The runtime is the site's own build, loaded as the tests load it.
import { loadBelugaRuntime } from '../../tests/_beluga-runtime.mjs';
import { verdict } from '../../js/verify/verdict.mjs';

// Beluga talks on the console (coverage warnings and the like): to stderr, so
// stdout carries the verdict alone.
for (const k of ['log', 'info', 'warn', 'debug']) console[k] = (...a) => process.stderr.write(a.join(' ') + '\n');

let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
const job = JSON.parse(input);
const runtime = job.runtime || {};
const { Beluga } = await loadBelugaRuntime(runtime.build || 'wasm-cps');
const v = await verdict(job.files || [], { beluga: Beluga, runtime });
process.stdout.write(JSON.stringify(v));
