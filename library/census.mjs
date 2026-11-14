#!/usr/bin/env node
/**
 * The verdict on every bundled record (docs/LIBRARY.md §2), reached exactly as
 * the verifier reaches one on a published project (docs/MARKETPLACE.md §2):
 * each record's files go to scripts/verifier/check-one.mjs in a process of its
 * own, with the same memory cap and time limit, on the site's default runtime.
 *
 * Writes library/verdicts.json; `npm run library:refresh` then puts each
 * record's level in records.json. Run after the library's files or the runtime
 * change. It takes a while (the largest records check for minutes).
 *
 *   node library/census.mjs              every record
 *   node library/census.mjs logrel cfg   only these (the others keep their verdict)
 *
 * ⛔ What a bundled record failed is printed, never shown: a bundled record that
 * fails shows no verdict at all (refresh-records.mjs), and the failure is ours
 * to fix.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { recordPaths } from './refresh-records.mjs';

const LIB = dirname(fileURLToPath(import.meta.url));
const ROOT = join(LIB, '..');
const CHECK_ONE = join(ROOT, 'scripts', 'verifier', 'check-one.mjs');
const OUT = join(LIB, 'verdicts.json');
const MEMORY_MB = Number(process.env.VERIFIER_MEMORY_MB) || 2048;
const TIME_MS = Number(process.env.VERIFIER_TIME_MS) || 10 * 60 * 1000;
const JOBS = Math.max(1, Number(process.env.CENSUS_JOBS) || Math.min(4, availableParallelism() - 1));

function runtimeInfo() {
  const client = readFileSync(join(ROOT, 'js', 'beluga', 'beluga-client.js'), 'utf8');
  const stamp = (/var RUNTIME_VERSION = '([^']*)'/.exec(client) || [])[1] || null;
  let commit = null;
  try {
    commit = execFileSync('git', ['-C', join(ROOT, 'Beluga-W'), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch (_) { /* the stamp still says which build */ }
  return { build: 'wasm-cps', stamp, commit };
}

/** A record's files as the verifier gets them: the catalogue's `leaveOut` left out (refresh-records.mjs). */
function filesOf(record) {
  const root = join(LIB, 'data', record.folder);
  return recordPaths(record).map((path) => ({ path, text: readFileSync(join(root, path), 'utf8') }));
}

function failed(words) {
  return { level: 'failed', label: 'Failed', reasons: [{ file: null, line: null, theorem: null, words }] };
}

function checkOne(files, runtime) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--max-old-space-size=' + MEMORY_MB, CHECK_ONE], { stdio: ['pipe', 'pipe', 'pipe'] });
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
      end(failed('It ran past the time limit.'));
    }, TIME_MS);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', () => {});
    child.on('error', () => end(failed('The check could not start.')));
    child.on('close', (code) => {
      try {
        end(JSON.parse(out));
      } catch (_) {
        end(failed(code ? 'The check stopped before it finished.' : 'The check gave no verdict.'));
      }
    });
    child.stdin.end(JSON.stringify({ files, runtime }));
  });
}

const catalog = JSON.parse(readFileSync(join(LIB, 'catalog.json'), 'utf8'));
const only = new Set(process.argv.slice(2).filter((a) => !a.startsWith('-')));
const todo = catalog.records.filter((r) => !only.size || only.has(r.id));
for (const id of only) if (!catalog.records.some((r) => r.id === id)) throw new Error('no record ' + id);

const runtime = runtimeInfo();
const before = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { records: {} };
const results = Object.assign({}, before.records || {});
const started = Date.now();
console.log(`census: ${todo.length} records, ${JOBS} at a time, ${runtime.build} stamp ${runtime.stamp}`);

let next = 0;
async function worker() {
  while (next < todo.length) {
    const r = todo[next++];
    const t0 = Date.now();
    const v = await checkOne(filesOf(r), runtime);
    const reasons = (v.reasons || []).map((x) => ({ file: x.file || null, line: x.line || null, theorem: x.theorem || null, words: x.words }));
    results[r.id] = { level: v.level, label: v.label, reasons, seconds: Math.round((Date.now() - t0) / 1000) };
    const first = reasons[0] ? '  ' + [reasons[0].file, reasons[0].theorem, reasons[0].words].filter(Boolean).join(' · ') : '';
    console.log(`${v.label.padEnd(10)} ${r.id.padEnd(24)} ${String(results[r.id].seconds).padStart(4)}s${v.level === 'checked' ? '' : first.slice(0, 160)}`);
  }
}
await Promise.all(Array.from({ length: JOBS }, worker));

const ordered = {};
for (const r of catalog.records) if (results[r.id]) ordered[r.id] = results[r.id];
writeFileSync(OUT, JSON.stringify({ runtime, at: new Date().toISOString().slice(0, 10), records: ordered }, null, 2) + '\n');
const count = (l) => Object.values(ordered).filter((v) => v.level === l).length;
console.log(`census: Checked ${count('checked')}, Types only ${count('types')}, Failed ${count('failed')} (${Math.round((Date.now() - started) / 1000)}s) → library/verdicts.json`);
