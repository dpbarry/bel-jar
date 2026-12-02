// The Worker's sync API, held to the reference server's rules (server/,
// docs/PERSIST.md §5.7). It runs as it will run: `wrangler dev` with
// server/wrangler.jsonc, a fresh local D1 (the real migrations) and R2, over
// HTTP. Then: the Worker's own gate (accounts, same-site, content type),
// commits racing over one base, and two devices' engines syncing through it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { createHttpTransport } from '../js/persist/sync/http-transport.mjs';
import { createSyncStore, noticeVerdict } from '../server/sync-store.mjs';
import worker from '../server/worker.mjs';
import { createVerifierQueue } from '../server/verifier.mjs';
import { serverRules, quotaRules, shareRules, shareLimitRules, memberRules, submitRules, publishRules } from './_sync-protocol-suite.mjs';
import { isShareId } from '../js/persist/sync/protocol.mjs';
import { makeDevice, sha256Now, projectState, addFile, fileId } from './_sync-env.mjs';
import { startWorker, testConfig, ROOT as root } from './_worker-env.mjs';

let n = 0;
let dev = null;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  finish(1);
}

function finish(code) {
  if (dev) {
    if (code) console.error(dev.logs().split('\n').slice(-20).join('\n'));
    dev.stop();
  }
  process.exit(code);
}

// ── start it ─────────────────────────────────────────────────────────────────
try {
  dev = await startWorker();
} catch (err) {
  console.error(String(err && err.message || err));
}
expect(!!dev, 'wrangler dev serves the Worker');
const URL_ = dev.url;
const logs = { match: (re) => dev.logs().match(re) };

const post = (method, body, headers = {}) => fetch(`${URL_}/api/sync/${method}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

const transport = (account) => createHttpTransport({ base: `${URL_}/api/sync`, headers: { 'x-beljar-account': account } });

// ── the reference server's rules, over HTTP, on D1 and R2 ────────────────────
await serverRules({ dean: transport('u_dean'), other: transport('u_other') }, expect);

// ── links anyone can read (docs/PERSIST.md §5.12): the rules, and the read over HTTP ──
const readOverHttp = async (id) => {
  const res = await fetch(`${URL_}/api/share/${encodeURIComponent(id)}`);
  if (res.status === 404) return null;
  const body = await res.json();
  if (res.status === 413) return body;
  if (res.status !== 200) throw new Error('share read answered ' + res.status);
  return body;
};
await shareRules({ dean: transport('u_dean'), other: transport('u_other'), read: readOverHttp }, expect, isShareId);
await submitRules({ dean: transport('u_dean'), other: transport('u_other') }, expect);
{
  const t = transport('u_dean');
  const link = await t.share('s1', { version: 2 });
  const res = await fetch(`${URL_}/api/share/${link.id}`);
  expect(res.status === 200 && res.headers.get('cache-control') === 'no-store' && /noindex/.test(res.headers.get('x-robots-tag') || ''),
    `the read is never cached, never indexed (${res.headers.get('cache-control')}, ${res.headers.get('x-robots-tag')})`);
  const body = await res.json();
  expect(body.by === null && body.files.length === 2, 'it needs no account, and an account with no handle says no one');
  const none = await fetch(`${URL_}/api/share/${'x'.repeat(22)}`);
  expect(none.status === 404 && /noindex/.test(none.headers.get('x-robots-tag') || ''), 'a link that is not there: 404');
  expect((await fetch(`${URL_}/api/share/%E0%A4%A`)).status === 404 && (await fetch(`${URL_}/api/share/`)).status === 404,
    'and an address that is no id at all, the same');
  expect((await fetch(`${URL_}/api/share/${link.id}`, { method: 'POST' })).status === 405, 'it is only read');
  // /s/<id> is the reading page: the Worker asks the site's files for it (this
  // Worker serves none; scripts/probes/probe-share.mjs loads the real one).
  const asked = [];
  const site = { fetch: async (req) => { asked.push(new URL(req.url).pathname); return new Response('<title>BelJar</title>', { status: 200, headers: { 'content-type': 'text/html' } }); } };
  const page = await worker.fetch(new Request(`https://beljar.example/s/${link.id}`), { ASSETS: site }, {});
  expect(page.status === 200 && asked.join() === '/share' && /noindex/.test(page.headers.get('x-robots-tag') || '') && page.headers.get('cache-control') === 'no-store',
    `/s/<id> is the reading page, never cached, never indexed (${page.status}, asked ${asked.join()})`);
  const odd = await worker.fetch(new Request('https://beljar.example/s/nothing-here'), { ASSETS: site }, {});
  expect(odd.status === 200 && asked.length === 2, 'whatever the id: the page says when a link is no link');
  const deeper = await worker.fetch(new Request('https://beljar.example/s/a/b'), { ASSETS: site }, {});
  expect(asked.length === 3 && asked[2] === '/s/a/b' && deeper.status === 200, 'and nothing deeper is the page: it goes to the files as it is');
}

// ── the Worker's own gate ────────────────────────────────────────────────────
expect((await post('heads', { args: [] })).status === 401, 'no account: 401, nothing answered');
expect((await post('heads', { args: [] }, { 'x-beljar-account': 'u dean' })).status === 401, 'a malformed account is no account');
const refused = await transport('u dean').heads().then(() => null, (err) => err);
expect(refused && refused.status === 401, 'the transport turns a refusal into no answer (the engine waits), never into a result');
expect((await post('heads', { args: [] }, { 'x-beljar-account': 'u_dean', origin: 'https://evil.example' })).status === 403,
  'a request from another site is refused');
expect((await post('heads', { args: [] }, { 'x-beljar-account': 'u_dean', origin: URL_ })).status === 200, 'its own origin is fine');
const plain = await fetch(`${URL_}/api/sync/heads`, { method: 'POST', headers: { 'content-type': 'text/plain', 'x-beljar-account': 'u_dean' }, body: '{"args":[]}' });
expect(plain.status === 415, 'only JSON (a form post from elsewhere cannot even be sent without a preflight)');
expect((await fetch(`${URL_}/api/sync/heads`)).status === 405, 'only POST');
expect((await post('dropTables', { args: [] }, { 'x-beljar-account': 'u_dean' })).status === 404, 'only the protocol\'s methods');
expect((await post('heads', 'not json', { 'x-beljar-account': 'u_dean' })).status === 400, 'a body that is not JSON is refused');

// ── commits racing over one base ─────────────────────────────────────────────
{
  const t = transport('u_race');
  const text = 'rec nat : type.\n';
  await t.putBlobs('p_race', { [sha256Now(text)]: text });
  const manifest = (name) => ({ v: 1, name, createdAt: 1, files: [{ id: 'f1', path: 'main.bel', hash: sha256Now(text) }], folders: [], suites: {} });
  const first = await t.commit('p_race', { id: 'c0', base: 0, manifest: manifest('start') });
  expect(first.ok && first.version === 1, 'a project starts');
  const racers = await Promise.all(Array.from({ length: 8 }, (_, i) => t.commit('p_race', { id: 'c' + (i + 1), base: 1, manifest: manifest('racer ' + i) })));
  const won = racers.filter((r) => r.ok);
  expect(won.length === 1 && won[0].version === 2, `eight commits over one base: exactly one lands (${won.length})`);
  expect(racers.filter((r) => !r.ok).every((r) => r.head && r.head.version === 2), 'the rest are refused with the new head');
  const same = await Promise.all(Array.from({ length: 6 }, () => t.commit('p_race', { id: 'c-retry', base: 2, manifest: manifest('retried') })));
  expect(same.every((r) => r.ok && r.version === 3), 'one commit sent six times at once makes one version, and every answer names it');
  const head = await t.head('p_race');
  expect(head.version === 3 && head.manifest.name === 'retried' && head.commit === 'c-retry', 'the head is that version');
  const settings = await Promise.all(Array.from({ length: 5 }, (_, i) => t.commitSettings({ id: 's' + i, base: 0, values: { theme: 'light' } })));
  expect(settings.filter((r) => r.ok).length === 1, 'settings race the same way');
}

// ── two devices, their engines, through the Worker ───────────────────────────
{
  const a = makeDevice(null, { name: 'A', account: 'u_sync', transport: transport('u_sync') });
  const b = makeDevice(null, { name: 'B', account: 'u_sync', transport: transport('u_sync') });
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  a.work.setText(main, 'one\ntwo\nthree\n', pid);
  addFile(a.work, pid, 'proofs/λ.bel', 'λ proof\n');
  let res = await a.engine.syncAll();
  expect(res.projects[pid].status === 'pushed', 'a project goes up through the Worker');
  res = await b.engine.syncAll();
  expect(res.projects[pid].status === 'downloaded' && JSON.stringify(projectState(b.work, pid)) === JSON.stringify(projectState(a.work, pid)),
    'and comes down on another device, whole, Unicode included');

  a.work.setText(main, 'ONE\ntwo\nthree\n', pid);
  b.work.setText(main, 'one\ntwo\nTHREE\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  await a.engine.syncAll();
  expect(a.work.getText(main, pid) === 'ONE\ntwo\nTHREE\n' && b.work.getText(main, pid) === 'ONE\ntwo\nTHREE\n', 'edits on both devices merge');

  a.work.setText(main, 'ONE by A\ntwo\nTHREE\n', pid);
  b.work.setText(main, 'ONE by B\ntwo\nTHREE\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  const rec = b.work.readConflict(main, pid);
  expect(rec && rec.source === 'device' && rec.mine === 'ONE by B\ntwo\nTHREE\n', 'the same line on both: a conflict, both sides kept');

  a.settings.set('keymapStyle', 'vim');
  await a.engine.syncAll();
  await b.engine.syncAll();
  expect(b.settings.get('keymapStyle') === 'vim', 'settings follow the account');

  a.work.createProject('Spare');
  await a.engine.syncAll();
  await b.engine.syncAll();
  const spare = a.work.allProjects().find((p) => p.name === 'Spare');
  a.work.deleteProject(spare.id);
  res = await a.engine.syncAll();
  expect(res.projects[spare.id].status === 'deleted', 'a delete reaches the Worker');
  res = await b.engine.syncAll();
  expect(res.projects[spare.id].status === 'forgot' && !b.work.getProject(spare.id), 'and the other device lets the project go');

  // The answer to a commit is lost: the next round settles it by replay, from D1.
  let lose = 1;
  const real = transport('u_sync');
  const lossy = Object.assign({}, real, {
    commit: async (...args) => {
      const r = await real.commit(...args);
      if (lose > 0) { lose -= 1; throw new Error('the answer was lost'); }
      return r;
    },
  });
  const c = makeDevice(null, { name: 'C', account: 'u_sync', transport: lossy });
  await c.engine.syncAll().catch(() => null);
  const cpid = c.work.allProjects().find((p) => p.id === pid) ? pid : null;
  expect(cpid, 'a third device joins');
  c.work.setText(main, c.work.getText(main, pid) + 'from C\n', pid);
  let failed = null;
  try { await c.engine.syncAll(); } catch (err) { failed = err; }
  expect(failed && failed.offline, 'its commit lands, and the answer is lost on the way back');
  res = await c.engine.syncAll();
  expect(!c.work.readConflict(main, pid) && (await real.head(pid)).manifest.files.length === 2,
    'the next round settles it from the Worker\'s own record: no conflict with itself');
}

const served = (logs.match(/POST \/api\/sync\//g) || []).length;
console.log(`  (the Worker logged ${served} sync requests)`);

// ── the transaction itself, raced for certain ────────────────────────────────
// wrangler dev happened to run each request's check and write without another
// request between them, so the racing above never reached the guard inside the
// transaction; on Cloudflare, requests can truly run at once against D1. Here
// the store runs against a real local D1, and every racer is held at the door
// of its transaction until all of them have passed the check before it.
{
  const persist2 = fs.mkdtempSync(path.join(os.tmpdir(), 'beljar-race-'));
  const proxy = await getPlatformProxy({ configPath: testConfig(persist2), persist: { path: persist2 } });
  try {
    const db = proxy.env.DB;
    // Every migration, as the real database has them.
    for (const f of fs.readdirSync(path.join(root, 'server', 'migrations')).filter((x) => x.endsWith('.sql')).sort()) {
      const sql = fs.readFileSync(path.join(root, 'server', 'migrations', f), 'utf8')
        .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
      for (const stmt of sql.split(';')) if (stmt.trim()) await db.prepare(stmt).run();
    }
    const texts = proxy.env.TEXTS;
    // Every batch waits until \`count\` batches are waiting, then they all go.
    const held = (count) => {
      const waiting = [];
      return new Proxy(db, {
        get(target, key) {
          if (key === 'batch') {
            return async (stmts) => {
              await new Promise((go) => { waiting.push(go); if (waiting.length === count) waiting.forEach((g) => g()); });
              return target.batch(stmts);
            };
          }
          const v = target[key];
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
    };
    const plain = createSyncStore({ db, texts }).transport('u_race2');
    // No files: the race is over the head, and each query through the proxy costs ~50ms.
    const manifest = (name) => ({ v: 1, name, createdAt: 1, files: [], folders: [], suites: {} });
    expect((await plain.commit('p_r', { id: 'r0', base: 0, manifest: manifest('start') })).version === 1, 'a project starts on the proxied D1');

    const racing = createSyncStore({ db: held(3), texts }).transport('u_race2');
    const results = await Promise.all(Array.from({ length: 3 }, (_, i) => racing.commit('p_r', { id: 'r' + (i + 1), base: 1, manifest: manifest('racer ' + i) })));
    expect(results.filter((r) => r.ok).length === 1, `three commits past the check at once: exactly one transaction moves the head (${results.filter((r) => r.ok).length})`);
    const versions = await db.prepare('SELECT version, base FROM versions WHERE project = ? ORDER BY version').bind('p_r').all();
    expect(JSON.stringify(versions.results.map((v) => [v.version, v.base])) === '[[1,0],[2,1]]', 'and history is still a line: one version over each base');
    const head = await plain.head('p_r');
    expect(head.version === 2 && results.find((r) => r.ok) && head.commit === 'r' + (results.findIndex((r) => r.ok) + 1),
      'the head is the one that moved');

    // Three devices making the same new project at once: one lands, and the
    // account's count (0005) moves once, with the head that moved.
    const used = async () => (await db.prepare('SELECT projects FROM usage WHERE account = ?').bind('u_race2').first()).projects;
    expect((await used()) === 1, 'one project, counted once');
    const makers = createSyncStore({ db: held(3), texts }).transport('u_race2');
    const made = await Promise.all(Array.from({ length: 3 }, (_, i) => makers.commit('p_new', { id: 'n' + i, base: 0, manifest: manifest('maker ' + i) })));
    expect(made.filter((r) => r.ok).length === 1, `three first commits of one new project at once: one lands (${made.filter((r) => r.ok).length})`);
    expect((await used()) === 2, `and it is counted once, not three times (${await used()})`);

    const deletes = createSyncStore({ db: held(2), texts }).transport('u_race2');
    const removed = await Promise.all(Array.from({ length: 2 }, (_, i) => deletes.remove('p_r', { id: 'd' + i, base: 2 })));
    expect(removed.filter((r) => r.ok).length === 1 && (await plain.head('p_r')).deleted, 'deletes race the same way: one deletion');
    expect((await used()) === 1, `and the count goes down once (${await used()})`);

    await plain.commitSettings({ id: 'st0', base: 0, values: { theme: 'light' } });
    const sets = createSyncStore({ db: held(2), texts }).transport('u_race2');
    const settled = await Promise.all(Array.from({ length: 2 }, (_, i) => sets.commitSettings({ id: 'st' + (i + 1), base: 1, values: { theme: 'dark', n: i } })));
    expect(settled.filter((r) => r.ok).length === 1, 'and settings: one version over each base');
  } finally {
    await proxy.dispose();
    try { fs.rmSync(persist2, { recursive: true, force: true }); } catch (_) { /* a file may be held briefly */ }
  }
}

// ── what an account may hold, on D1 (plan v6 c10) ───────────────────────────
// The store with small limits on a real local D1, every migration applied: the
// same rules the reference server keeps, and the count in its one row.
{
  const persist3 = fs.mkdtempSync(path.join(os.tmpdir(), 'beljar-quota-'));
  const proxy3 = await getPlatformProxy({ configPath: testConfig(persist3), persist: { path: persist3 } });
  try {
    const db = proxy3.env.DB;
    for (const f of fs.readdirSync(path.join(root, 'server', 'migrations')).filter((x) => x.endsWith('.sql')).sort()) {
      const sql = fs.readFileSync(path.join(root, 'server', 'migrations', f), 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
      for (const stmt of sql.split(';')) if (stmt.trim()) await db.prepare(stmt).run();
    }
    const small = createSyncStore({ db, texts: proxy3.env.TEXTS, quota: { projects: 2, textBytes: 20 } });
    await quotaRules({ dean: small.transport('u_dean'), other: small.transport('u_other') }, expect);
    const u = await db.prepare('SELECT projects, text_bytes FROM usage WHERE account = ?').bind('u_dean').first();
    expect(u && u.projects === 2 && u.text_bytes === 10, `and D1 counts it in one row: two projects, ten bytes (${JSON.stringify(u)})`);
    // The limits on links, and who a link says shared it.
    const linked = createSyncStore({ db, texts: proxy3.env.TEXTS, shareLimit: 3, shareBytes: 10 });
    await shareLimitRules({ dean: linked.transport('u_links'), read: linked.readShare }, expect);
    await db.prepare("INSERT INTO users (id, handle, created_at) VALUES ('u_links', 'linker', 1)").run();
    const one = await linked.transport('u_links').share('l1', { version: 1 });
    expect((await linked.readShare(one.id)).by === 'linker', 'a link says who shared it, by handle');
  } finally {
    await proxy3.dispose();
    try { fs.rmSync(persist3, { recursive: true, force: true }); } catch (_) { /* a file may be held briefly */ }
  }
}

// ── collaborators, on D1 (docs/PERSIST.md §5.13) ─────────────────────────────
// The reference server's member rules on a real local D1 and R2, with real
// account rows for the handles; then the people limit, and the tables a
// deletion leaves behind.
{
  const persist4 = fs.mkdtempSync(path.join(os.tmpdir(), 'beljar-members-'));
  const proxy4 = await getPlatformProxy({ configPath: testConfig(persist4), persist: { path: persist4 } });
  try {
    const db = proxy4.env.DB;
    for (const f of fs.readdirSync(path.join(root, 'server', 'migrations')).filter((x) => x.endsWith('.sql')).sort()) {
      const sql = fs.readFileSync(path.join(root, 'server', 'migrations', f), 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
      for (const stmt of sql.split(';')) if (stmt.trim()) await db.prepare(stmt).run();
    }
    const user = (id, handle) => db.prepare('INSERT INTO users (id, handle, created_at) VALUES (?, ?, 1)').bind(id, handle).run();
    await user('u_dean', 'Dean');
    await user('u_other', 'other');
    const store = createSyncStore({ db, texts: proxy4.env.TEXTS });
    await memberRules({
      dean: store.transport('u_dean'), other: store.transport('u_other'), newbie: store.transport('u_newbie'),
      signUp: (id, handle) => user(id, handle),
    }, expect, isShareId);
    // Publishing, its verdicts posted through the verifier's own queue.
    const queue = createVerifierQueue({ db, texts: proxy4.env.TEXTS });
    await publishRules({
      dean: store.transport('u_dean'), other: store.transport('u_other'), library: store,
      postVerdict: async (id, v) => {
        const job = await queue.claim();
        if (!job || job.id !== id) throw new Error('the queue handed out ' + (job && job.id) + ', not ' + id);
        const r = await queue.post(job.id, job.lease, v);
        if (!r.ok) throw new Error('the verdict was not kept: ' + r.error);
      },
    }, expect);
    const owner = await db.prepare("SELECT owner FROM projects WHERE id = 'm1'").first();
    expect(owner && owner.owner === 'u_other', 'handed over, D1 records the new owner');
    const left = await db.prepare("SELECT (SELECT COUNT(*) FROM members WHERE project = 'm1') + (SELECT COUNT(*) FROM invites WHERE project = 'm1') "
      + "+ (SELECT COUNT(*) FROM join_links WHERE project = 'm1') AS n").first();
    expect(left.n === 0, `deleting the project left no row about its people (${left.n})`);

    // A verdict reaches the members too (docs/MARKETPLACE.md §5), through the queue; each keeps NOTICE_LIMIT;
    // deleting the project deletes the notices about it.
    await user('u_mia', 'mia');
    const dn = store.transport('u_dean');
    await dn.commit('nt', { id: 'nt1', base: 0, manifest: { v: 1, name: 'N', createdAt: 1, files: [], folders: [], suites: {} } });
    await dn.invite('nt', 'mia');
    await store.transport('u_mia').heads();
    const sub = await dn.submit('nt', {});
    const job = await queue.claim();
    expect(job && job.id === sub.id && (await queue.post(job.id, job.lease, { level: 'checked', label: 'Checked', reasons: [], runtime: null, at: 1, log: '' })).ok,
      'a verdict through the queue');
    const hers = await store.transport('u_mia').notices();
    expect(hers.length === 1 && hers[0].project === 'nt' && hers[0].level === 'checked', `the member has it as well as the owner (${JSON.stringify(hers)})`);
    for (let i = 0; i < 3; i += 1) await noticeVerdict(db, { submission: sub.id, verdict: { level: 'checked', label: 'Checked', reasons: [] }, at: 10 + i });
    const capped = createSyncStore({ db, texts: proxy4.env.TEXTS });
    expect((await capped.transport('u_mia').notices()).length === 4, 'one row each, and the newest NOTICE_LIMIT kept (here, all four)');
    expect((await dn.remove('nt', { id: 'nt2', base: 1 })).ok, 'the project deleted');
    const about = await db.prepare("SELECT COUNT(*) AS n FROM notices WHERE project = 'nt'").first();
    expect(about.n === 0, `deleting the project deleted the notices about it (${about.n})`);

    const small = createSyncStore({ db, texts: proxy4.env.TEXTS, memberLimit: 3 });
    const d = small.transport('u_dean');
    await d.commit('q', { id: 'q1', base: 0, manifest: { v: 1, name: 'Q', createdAt: 1, files: [], folders: [], suites: {} } });
    const asked = [await d.invite('q', 'other'), await d.invite('q', 'someone'), await d.invite('q', 'anyone')];
    expect(asked[0].ok && asked[1].ok && asked[2].error === 'too-many', `the owner and two more, then too many (${JSON.stringify(asked)})`);
    expect((await small.transport('u_late').join((await d.inviteLink('q')).id)).error === 'too-many', 'an invite link counts against the limit too');
  } finally {
    await proxy4.dispose();
    try { fs.rmSync(persist4, { recursive: true, force: true }); } catch (_) { /* a file may be held briefly */ }
  }
}
{
  // The methods a device may call, over HTTP: the Worker answers every one the protocol lists.
  const r = await post('members', { args: ['nothing'] }, { 'x-beljar-account': 'u_dean' });
  expect(r.status === 200 && (await r.json()).result === null, 'the Worker answers the new methods (members of a project that is not there: null)');
}

// ── deployed without the local dev flag: nobody is anybody ───────────────────
// The Worker's own code with an environment as a deploy would have it (no
// DEV_ACCOUNT_HEADER), called directly: the store is never reached.
{
  const untouchable = { prepare() { throw new Error('the store was reached'); }, batch() { throw new Error('the store was reached'); } };
  const deployed = { DB: untouchable, TEXTS: untouchable };
  const ask = (method, args) => worker.fetch(new Request(`https://beljar.example/api/sync/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-beljar-account': 'u_dean' },
    body: JSON.stringify({ args }),
  }), deployed);
  expect((await ask('heads', [])).status === 401,
    'without the dev flag an account header is ignored: until sign-in exists, a deployed Worker answers nobody');
  expect((await ask('commit', ['p1', { id: 'x', base: 4, manifest: null }])).status === 401, 'and writes nothing for anybody');
  expect((await worker.fetch(new Request('https://beljar.example/api/other'), deployed)).status === 404, 'other /api paths are not the site');
}
console.log(`OK sync worker (${n} checks: the reference server's rules on D1 and R2 over HTTP, the gate, racing commits, three devices' engines)`);
finish(0);
