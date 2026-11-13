// The verifier (plan 06 m2, docs/MARKETPLACE.md §2): its queue on a real local
// D1 and R2, its two routes on the Worker behind the secret, and its program
// (scripts/verifier/verifier.mjs) run against the Worker as the Pi will run it,
// with the site's own runtime: one project checked, and one whose check never
// ends, stopped at the time limit as Failed.
//
// The Plan's Done-when: kill the verifier mid-check and the job is handed out
// again (a lease that runs out); an input that never terminates ends at the
// limit as Failed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { getPlatformProxy } from 'wrangler';
import { createSyncStore } from '../server/sync-store.mjs';
import { createVerifierQueue, handleVerifier } from '../server/verifier.mjs';
import { createHttpTransport } from '../js/persist/sync/http-transport.mjs';
import { sha256Now } from './_sync-env.mjs';
import { startWorker, testConfig, ROOT as root } from './_worker-env.mjs';

let n = 0;
let dev = null;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  if (dev) dev.stop();
  process.exit(1);
}

const h = (t) => sha256Now(t);
const manifest = (files, name = 'Checked') => ({ v: 1, name, createdAt: 1, files, folders: [], suites: {} });
const NAT = 'LF nat : type = | z : nat | s : nat → nat;\n';
const GOOD = NAT + 'rec pred : [⊢ nat] → [⊢ nat] =\n/ total /\nfn n ⇒ case n of\n| [⊢ z] ⇒ [⊢ z]\n| [⊢ s N] ⇒ [⊢ N];\n';
const FOREVER = NAT + 'rec loop : [⊢ nat] → [⊢ nat] = fn x ⇒ loop x;\nlet y = loop [⊢ z];\n';
const verdict = (level, words) => ({ level, label: level === 'checked' ? 'Checked' : 'Failed', reasons: words ? [{ words }] : [], runtime: { build: 'test' }, at: 1, log: '' });

// ── the queue, on D1 ─────────────────────────────────────────────────────────
{
  const persist = fs.mkdtempSync(path.join(os.tmpdir(), 'beljar-verifier-'));
  const proxy = await getPlatformProxy({ configPath: testConfig(persist), persist: { path: persist } });
  try {
    const db = proxy.env.DB;
    for (const f of fs.readdirSync(path.join(root, 'server', 'migrations')).filter((x) => x.endsWith('.sql')).sort()) {
      const sql = fs.readFileSync(path.join(root, 'server', 'migrations', f), 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
      for (const stmt of sql.split(';')) if (stmt.trim()) await db.prepare(stmt).run();
    }
    let clock = 1000;
    const now = () => clock;
    const store = createSyncStore({ db, texts: proxy.env.TEXTS, now });
    const queue = createVerifierQueue({ db, texts: proxy.env.TEXTS, now, leaseMs: 100, maxAttempts: 3 });
    const dean = store.transport('u_dean');
    await dean.commit('q1', { id: 'q1-1', base: 0, manifest: manifest([{ id: 'f', path: 'a.bel', hash: h(GOOD) }]), texts: { [h(GOOD)]: GOOD } });
    const s1 = await dean.submit('q1', {});
    expect(s1.ok && s1.state === 'waiting', 'a version sent to be checked waits');
    expect((await queue.claim()) && true, 'the verifier claims it');
    clock += 10;
    expect((await queue.claim()) === null, 'and while it holds the lease, nobody else gets it');
    clock = 1000;
    // Again from the start, to look at the job itself.
    await db.prepare("UPDATE submissions SET state = 'waiting', lease = NULL, lease_until = 0, attempts = 0").run();
    const job = await queue.claim();
    expect(job && job.id === s1.id && job.version === 1 && job.files.length === 1 && job.files[0].path === 'a.bel' && job.files[0].text === GOOD && job.lease,
      `the job is the version's files, with their texts, under a lease (${JSON.stringify(job && { ...job, files: job.files.length })})`);
    expect((await queue.post(job.id, 'not-the-lease', verdict('checked'))).error === 'lease', 'a verdict without the lease is refused');
    expect((await queue.post(job.id, job.lease, { level: 'proved' })).error === 'bad-verdict', 'a verdict of no known shape is refused');
    expect((await queue.post(job.id, job.lease, verdict('checked'))).ok, 'the verdict under the lease is kept');
    const done = (await dean.submissions('q1'))[0];
    expect(done.state === 'done' && done.level === 'checked' && done.checkedAt === 1000, `the submission is done, with its level (${JSON.stringify(done)})`);
    expect((await queue.post(job.id, job.lease, verdict('failed', 'again'))).error === 'lease', 'and a second verdict is not taken');

    // Killed mid-check: the lease runs out and the job is handed out again.
    await dean.commit('q1', { id: 'q1-2', base: 1, manifest: manifest([{ id: 'f', path: 'a.bel', hash: h(GOOD) }], 'Again') });
    const s2 = await dean.submit('q1', {});
    const a = await queue.claim();
    clock += 101;
    const b = await queue.claim();
    expect(a && b && a.id === s2.id && b.id === s2.id && a.lease !== b.lease, 'a verifier that stops mid-check: past its lease, the next claim takes the job again');
    expect((await queue.post(a.id, a.lease, verdict('checked'))).error === 'lease', 'and the first lease no longer counts');
    clock += 101;
    expect((await queue.claim()).id === s2.id, 'a third time');
    clock += 101;
    expect((await queue.claim()) === null, 'after three leases that ran out, it is not handed out again');
    const stopped = (await dean.submissions('q1')).find((x) => x.id === s2.id);
    expect(stopped.state === 'done' && stopped.level === 'failed' && /stopped three times/.test(stopped.reasons[0].words),
      `it is done, Failed, and says why (${JSON.stringify(stopped)})`);
  } finally {
    await proxy.dispose();
    try { fs.rmSync(persist, { recursive: true, force: true }); } catch (_) { /* a file may be held briefly */ }
  }
}

// ── the routes, without a secret: not there ──────────────────────────────────
{
  const r = await handleVerifier(new Request('https://beljar.example/api/verifier/claim', { method: 'POST', body: '{}' }), { DB: null, TEXTS: null }, 'claim');
  expect(r.status === 404, 'a Worker with no VERIFIER_SECRET has no verifier routes');
}

// ── the Worker, and the verifier's program against it ──────────────────────────
dev = await startWorker({ vars: { VERIFIER_SECRET: 'test-secret' } });
const ask = (which, auth) => fetch(`${dev.url}/api/verifier/${which}`, {
  method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, auth ? { authorization: auth } : {}), body: '{}',
});
expect((await ask('claim')).status === 401 && (await ask('claim', 'Bearer wrong')).status === 401, 'without the secret, or with another: 401');
const empty = await ask('claim', 'Bearer test-secret');
expect(empty.status === 200 && (await empty.json()).job === null, 'with it, and nothing waiting: no job');

const t = createHttpTransport({ base: `${dev.url}/api/sync`, headers: { 'x-beljar-account': 'u_dean' } });
await t.commit('good', { id: 'g1', base: 0, manifest: manifest([{ id: 'f', path: 'pred.bel', hash: h(GOOD) }], 'Good'), texts: { [h(GOOD)]: GOOD } });
await t.commit('forever', { id: 'l1', base: 0, manifest: manifest([{ id: 'f', path: 'loop.bel', hash: h(FOREVER) }], 'Forever'), texts: { [h(FOREVER)]: FOREVER } });
expect((await t.submit('good', {})).ok && (await t.submit('forever', {})).ok, 'two projects sent to be checked');

const ran = spawnSync(process.execPath, [path.join(root, 'scripts', 'verifier', 'verifier.mjs'), '--once'], {
  env: Object.assign({}, process.env, { BELJAR_URL: dev.url, VERIFIER_SECRET: 'test-secret', VERIFIER_TIME_MS: '15000', VERIFIER_POLL_MS: '200' }),
  encoding: 'utf8',
  timeout: 240000,
});
expect(ran.status === 0, `the verifier ran through the queue and stopped (${ran.status}: ${(ran.stderr || '').split('\n').slice(-6).join(' | ')})`);
const good = (await t.submissions('good'))[0];
const forever = (await t.submissions('forever'))[0];
expect(good.state === 'done' && good.level === 'checked', `the project that checks is Checked, by the site's own runtime (${JSON.stringify(good)})`);
expect(forever.state === 'done' && forever.level === 'failed' && /time limit/.test(forever.reasons[0].words),
  `the one that never ends is stopped at the time limit, Failed, and says so (${JSON.stringify(forever)})`);
dev.stop();
console.log(`OK verifier (${n} checks: the queue and its leases on D1, the secret, and the program checking with the site's runtime and stopping one that never ends)`);
