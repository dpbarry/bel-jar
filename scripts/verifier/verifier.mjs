// The verifier (plan 06 m2, docs/MARKETPLACE.md §2): the program the Pi runs.
//
//   BELJAR_URL=https://beljar.deanbarry.com VERIFIER_SECRET=… node scripts/verifier/verifier.mjs [--once]
//
// It asks the Worker for work; nothing calls it, and it listens on nothing. For
// each job it starts check-one.mjs as a child with a memory cap and a time
// limit, and posts what comes back. Past the limit the child is killed and the
// verdict is Failed. If this program dies mid-check, the job's lease runs out
// and the next claim, here or anywhere, takes it again. `--once`: stop when
// there is nothing waiting (the tests, and a run by hand).
//
// Optional: VERIFIER_TIME_MS (5 minutes), VERIFIER_MEMORY_MB (1024),
// VERIFIER_POLL_MS (30 s), VERIFIER_BUILD (the site's default, wasm-cps).
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const BASE = String(process.env.BELJAR_URL || '').replace(/\/$/, '');
const SECRET = process.env.VERIFIER_SECRET || '';
const TIME_MS = Number(process.env.VERIFIER_TIME_MS) || 5 * 60 * 1000;
const MEMORY_MB = Number(process.env.VERIFIER_MEMORY_MB) || 1024;
const POLL_MS = Number(process.env.VERIFIER_POLL_MS) || 30 * 1000;
const once = process.argv.includes('--once');

if (!BASE || !SECRET) {
  console.error('verifier: BELJAR_URL and VERIFIER_SECRET are needed');
  process.exit(2);
}

/** Which Beluga checks: the build, the stamp the site serves it under, the Beluga-W commit. */
function runtimeInfo() {
  const client = readFileSync(join(root, 'js', 'beluga', 'beluga-client.js'), 'utf8');
  const stamp = (/var RUNTIME_VERSION = '([^']*)'/.exec(client) || [])[1] || null;
  let commit = null;
  if (existsSync(join(root, 'Beluga-W', '.git'))) {
    try {
      commit = execFileSync('git', ['-C', join(root, 'Beluga-W'), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    } catch (_) { /* no git here: the stamp still says which build */ }
  }
  return { build: process.env.VERIFIER_BUILD || 'wasm-cps', stamp, commit };
}

const RUNTIME = runtimeInfo();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (text) => process.stderr.write(new Date().toISOString() + ' ' + text + '\n');

async function call(which, body) {
  const res = await fetch(BASE + '/api/verifier/' + which, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + SECRET },
    body: JSON.stringify(body),
  });
  if (res.status !== 200) throw new Error(which + ' answered ' + res.status);
  return res.json();
}

function failed(words) {
  return { level: 'failed', label: 'Failed', reasons: [{ file: null, line: null, theorem: null, words }], runtime: RUNTIME, at: Date.now(), log: '' };
}

/** Check one job in a child process: its verdict, or Failed when it ran too long or stopped. */
function checkOne(job) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--max-old-space-size=' + MEMORY_MB, join(here, 'check-one.mjs')], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let done = false;
    const end = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      end(failed('It ran past the time limit of ' + Math.round(TIME_MS / 60000 * 10) / 10 + ' minutes.'));
    }, TIME_MS);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', () => { /* Beluga's chatter: not the verdict */ });
    child.on('error', () => end(failed('The check could not start.')));
    child.on('close', (code) => {
      try {
        end(JSON.parse(out));
      } catch (_) {
        end(failed(code ? 'The check stopped before it finished (it may have run out of memory).' : 'The check gave no verdict.'));
      }
    });
    child.stdin.end(JSON.stringify({ files: job.files, runtime: RUNTIME }));
  });
}

say(`verifier: asking ${BASE} for work (${RUNTIME.build}, stamp ${RUNTIME.stamp}, Beluga-W ${RUNTIME.commit || 'unknown'})`);
for (;;) {
  let job = null;
  try {
    job = (await call('claim', {})).job;
  } catch (err) {
    say('claim: ' + (err && err.message || err));
    if (once) process.exit(1);
    await sleep(POLL_MS);
    continue;
  }
  if (!job) {
    if (once) break;
    await sleep(POLL_MS);
    continue;
  }
  say(`checking ${job.id} (version ${job.version}, ${job.files.length} files)`);
  const verdict = await checkOne(job);
  let posted = false;
  for (let i = 0; i < 3 && !posted; i += 1) {
    try {
      const r = await call('verdict', { id: job.id, lease: job.lease, verdict });
      posted = true;
      say(`${job.id}: ${verdict.label}${r.ok ? '' : ' (not kept: ' + r.error + ')'}`);
    } catch (err) {
      say('verdict: ' + (err && err.message || err));
      await sleep(2000);
    }
  }
}
