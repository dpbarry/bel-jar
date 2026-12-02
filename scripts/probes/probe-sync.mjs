// Stage 6 of docs/PERSIST.md in real Chrome: two devices (two browser
// contexts, each with its own storage) and a reference server in Node between
// them. Device A has two tabs. Checks: one tab per device syncs, and another
// takes over when it closes (Web Locks); an edit saved on one device appears
// live in the other's editor; the same line changed on both is marked in the
// strip and reviewed, never interrupting, and Keep mine travels back; a new file reaches the other
// explorer; settings follow the account; a project deleted on one device is
// not left taking edits on the other. And (plan v6 c2) a device that types and
// closes its tab within a second has that text in the cloud: the page going
// out of sight sends it in one request the browser finishes after the tab has
// gone (engine.mjs `flush`, http-transport.mjs `commitOnHide`). That device
// speaks real HTTP, to this probe's own server on the pages' origin.
import { createHash } from 'node:crypto';
import { openProbe, isNoServer404 } from '../probe-harness.mjs';
import { createMemoryServer } from '../../js/persist/sync/memory-server.mjs';

const PORT = Number(process.env.PROBE_PORT || 8885);
const ACCOUNT = 'u_probe';
const ready = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
const server = createMemoryServer({ hash: (t) => Promise.resolve(createHash('sha256').update(String(t), 'utf8').digest('hex')) });
// The sync API over HTTP, as the Worker answers it (server/worker.mjs), for the device that speaks it.
// `slowCommits`: a commit is answered only after a while, and dropped if the
// client has gone by then, as a Worker is cancelled when its client hangs up.
// An ordinary request is cut off with its tab; only one sent with keepalive is
// finished by the browser after the tab is gone.
const httpCalls = [];
const slowCommits = { ms: 0 };
function api(req, res) {
  const m = /^\/api\/sync\/([A-Za-z]+)$/.exec(req.url.split('?')[0]);
  if (!m || req.method !== 'POST') return false;
  let body = '';
  let gone = false;
  res.on('close', () => { if (!res.writableEnded) gone = true; });
  req.on('data', (c) => { body += c; });
  req.on('end', async () => {
    try {
      if (m[1] === 'commit' && slowCommits.ms) {
        await new Promise((r) => setTimeout(r, slowCommits.ms));
        if (gone) { httpCalls.push({ method: 'commit-dropped', at: Date.now() }); return; }
      }
      const { args } = JSON.parse(body);
      const result = await server.transport(String(req.headers['x-beljar-account']))[m[1]](...args);
      httpCalls.push({ method: m[1], at: Date.now(), keepalive: req.headers['sec-fetch-mode'] || '' });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ result: result === undefined ? null : result }));
    } catch (e) {
      res.writeHead(500);
      res.end('{}');
    }
  });
  return true;
}
const { page: A1, browser, check, finish } = await openProbe({ port: PORT, waitFor: ready, api });
const URL_ = `http://localhost:${PORT}/edit.html`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

/** The page's transport calls land on the Node server: the wire is JSON, as it will be. */
async function wire(page, name) {
  page.on('pageerror', (e) => errors.push(`${name}: ${e && e.message || e}`));
  page.on('console', (m) => { if (m.type() === 'error' && !isNoServer404(m)) errors.push(`${name}: ${m.text()}`); });
  await page.exposeFunction('__beljarSync', async (method, args) => {
    const res = await server.transport(ACCOUNT)[method](...JSON.parse(args));
    return JSON.stringify(res === undefined ? null : res);
  });
}

/** Sign in (once per device), and start syncing in this tab. */
async function startSync(page) {
  await page.evaluate((account) => {
    const methods = ['heads', 'head', 'blobs', 'missing', 'putBlobs', 'commit', 'remove', 'settings', 'commitSettings'];
    const transport = {};
    for (const m of methods) transport[m] = async (...a) => JSON.parse(await window.__beljarSync(m, JSON.stringify(a)));
    if (Persist.getAccount() !== account) Persist.setAccount(account);
    window.__sync = Persist.startSync({ transport });
  }, ACCOUNT);
}

async function open(page, name) {
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(ready, { timeout: 60000 });
  await wait(800);
  await startSync(page);
  await page.waitForFunction(() => window.__sync && window.__sync.status().state !== 'syncing', { timeout: 10000 }).catch(() => {});
  return page;
}

const syncNow = (p) => p.evaluate(() => window.__sync.syncNow().then((r) => r && JSON.stringify(r)));
const status = (p) => p.evaluate(() => window.__sync.status());
const text = (p) => p.evaluate(() => CurrentEditor.getView().state.doc.toString());
const save = (p) => p.evaluate(() => Commands.run('file.save'));
const editAt = (p, find, insert) => p.evaluate(([f, ins]) => {
  const view = CurrentEditor.getView();
  const doc = view.state.doc.toString();
  const at = f === null ? doc.length : doc.indexOf(f);
  if (at < 0) throw new Error('not found: ' + f);
  view.dispatch({ changes: { from: at, to: f === null ? at : at + f.length, insert: ins } });
}, [find, insert]);
const until = async (p, fn, arg, what) => {
  try {
    await p.waitForFunction(fn, { timeout: 8000 }, arg);
    return true;
  } catch (_) {
    console.log('  timed out waiting for: ' + what);
    return false;
  }
};

let crash = null;
try {
  await wire(A1, 'A1');
  await A1.reload({ waitUntil: 'domcontentloaded' });
  await A1.waitForFunction(ready, { timeout: 60000 });
  await wait(800);

  // ── device A: sign in, claim the project, sync ───────────────────────────
  const pid = await A1.evaluate(() => Persist.getActiveProjectId());
  await A1.evaluate(() => Persist.setFileText(Persist.getActiveFileId(), 'line 1\nline 2\n'));
  await startSync(A1);
  await A1.evaluate((id) => Persist.claimProject(id), pid);
  await until(A1, () => window.__sync.status().leader, null, 'A1 to lead');
  check((await status(A1)).leader, 'device A: its tab takes the sync lock');
  await syncNow(A1);
  check(server.history(pid) && server.history(pid).owner === ACCOUNT, 'the claimed project reaches the server');

  // ── a second tab on device A waits ────────────────────────────────────────
  const A2 = await browser.newPage();
  await wire(A2, 'A2');
  await open(A2, 'A2');
  check(!(await status(A2)).leader && (await status(A2)).state === 'waiting', 'a second tab on the same device waits: one tab syncs');

  // ── device B: another browser, another storage ───────────────────────────
  const ctxB = await browser.createBrowserContext();
  const B = await ctxB.newPage();
  await B.setViewport({ width: 1200, height: 900 });
  await wire(B, 'B');
  await open(B, 'B');
  check((await status(B)).leader, 'device B syncs in its own tab');
  await syncNow(B);
  const bHas = await B.evaluate((id) => Persist.listProjects().some((p) => p.id === id), pid);
  check(bHas, 'device B receives the project');
  await B.evaluate((id) => Persist.setActiveProjectId(id), pid);
  await open(B, 'B');
  check((await text(B)) === 'line 1\nline 2\n', 'and opens it with the same text');

  // ── an edit on A appears live in B's editor ──────────────────────────────
  await editAt(A1, null, 'from A\n');
  await save(A1);
  await wait(300);
  await syncNow(A1);
  await syncNow(B);
  const live = await until(B, () => CurrentEditor.getView().state.doc.toString().includes('from A'), null, "A's line in B");
  check(live, "an edit saved on device A appears in device B's editor, without a reload");

  // ── the same line on both devices: marked, reviewed, never interrupting ──
  await editAt(A1, 'line 1', 'line 1 as A has it');
  await save(A1);
  await wait(300);
  await syncNow(A1);
  await editAt(B, 'line 1', 'line 1 as B has it');
  await B.bringToFront();
  await syncNow(B);
  const marked = await until(B, () => ((document.querySelector('.jar-strip__seg--sync') || {}).textContent || '').trim() === '1 file to review',
    null, 'the strip on B');
  check(marked, 'device B marks it in the strip: 1 file to review');
  check(!(await B.$('.jar-prompt-dialog')), 'and nothing interrupts');
  check((await text(B)).includes('line 1 as B has it'), "B's editor keeps B's line while it waits");
  await B.click('.jar-strip__seg--sync');
  const opened = await until(B, () => !!document.querySelector('.review__file'), null, 'the review window on B');
  const words = await B.evaluate(() => (document.querySelector('.review__intro') || {}).textContent || '');
  check(opened && /here and in the cloud/.test(words), `Review differences says where the other version came from (${words.slice(0, 70)})`);
  await B.screenshot({ path: 'scripts/.shots/sync-conflict.png' });
  await B.click('.review__file [data-action="mine"]');
  await wait(400);
  await syncNow(B);
  await syncNow(A1);
  const back = await until(A1, () => CurrentEditor.getView().state.doc.toString().includes('line 1 as B has it'), null, "B's choice in A");
  check(back, "Keep mine on B travels back to A's editor");

  // ── a new file reaches the other explorer ────────────────────────────────
  const inTree = () => /lemma\.bel/.test((document.querySelector('.explorer-tree') || {}).textContent || '');
  const rows = await A1.evaluate(() => (document.querySelector('.explorer-tree') || {}).textContent || '');
  check(/main\.bel/.test(rows) && !/lemma\.bel/.test(rows), `A's explorer lists main.bel, and not yet lemma.bel (${rows.slice(0, 60)})`);
  await B.evaluate(() => { const id = Persist.createFile('lemma.bel'); Persist.setFileText(id, 'lemma\n'); });
  await syncNow(B);
  await syncNow(A1);
  await A1.bringToFront();
  const shown = await until(A1, inTree, null, 'lemma.bel in A');
  check(shown && (await A1.evaluate(() => Persist.listFiles().some((f) => f.name === 'lemma.bel'))), "a file made on B appears in A's explorer");

  // ── settings follow the account ──────────────────────────────────────────
  const themeB = await B.evaluate(() => Settings.get('theme'));
  const next = themeB === 'dark' ? 'light' : 'dark';
  await A1.evaluate((v) => Settings.set('theme', v), next);
  await syncNow(A1);
  await syncNow(B);
  check((await B.evaluate(() => Settings.get('theme'))) === next, 'a setting changed on A arrives on B');

  // ── the tab holding the lock closes: the other takes over ────────────────
  await A1.close();
  const took = await until(A2, () => window.__sync.status().leader, null, 'A2 to take over');
  check(took, "when device A's syncing tab closes, its other tab takes over");

  // ── a project deleted on A is not left open on B ─────────────────────────
  await A2.evaluate(() => Persist.createProject('Spare'));
  await A2.evaluate((id) => Persist.deleteProject(id), pid);
  await syncNow(A2);
  check(server.history(pid).versions.at(-1).deleted, 'the delete reaches the server');
  await B.bringToFront();
  await syncNow(B);
  const told = await until(B, () => /deleted in another tab or on another device/.test(document.body.textContent || ''), null, 'the deleted-project notice on B');
  check(told, "device B, which had it open, says it was deleted and can't take edits");
  await wait(300);
  await B.screenshot({ path: 'scripts/.shots/sync-project-gone.png' });

  // ── ⛔ typed, and the tab closed within a second: the text is in the cloud ──
  const ctxC = await browser.createBrowserContext();
  const C = await ctxC.newPage();
  await C.setViewport({ width: 1200, height: 900 });
  C.on('pageerror', (e) => errors.push(`C: ${e && e.message || e}`));
  await C.goto(URL_, { waitUntil: 'domcontentloaded' });
  await C.waitForFunction(ready, { timeout: 60000 });
  await wait(800);
  const pidC = await C.evaluate(async (account) => {
    const { createHttpTransport } = await import('/js/persist/sync/http-transport.mjs');
    Persist.setAccount(account);
    const id = Persist.getActiveProjectId();
    Persist.claimProject(id);
    window.__sync = Persist.startSync({ transport: createHttpTransport({ headers: { 'x-beljar-account': account } }) });
    return id;
  }, ACCOUNT);
  await until(C, () => window.__sync.status().leader && window.__sync.status().state === 'idle' && !window.__sync.status().pending, null, 'C to sync');
  const onServer = () => {
    const h = server.history(pidC);
    const top = h && h.versions.at(-1);
    return top && top.manifest ? top.manifest.files.map((f) => server.text(ACCOUNT, f.hash)).join('\n') : '';
  };
  check(!onServer().includes('closed within a second'), 'device C syncs over HTTP; what it is about to type is not in the cloud yet');
  await C.click('.cm-content');
  await C.keyboard.press('End');
  slowCommits.ms = 700;
  await C.keyboard.type(' closed within a second', { delay: 8 });
  const typedAt = Date.now();
  // Closed at once: what was typed is still in the editor's own save timer, not yet in storage.
  await wait(50);
  await C.close();
  const closedAfter = Date.now() - typedAt;
  let arrived = false;
  for (let i = 0; i < 50 && !arrived; i++) { await wait(100); arrived = onServer().includes('closed within a second'); }
  check(closedAfter < 1000 && arrived, `typed, and the tab closed ${closedAfter} ms later: the text reached the cloud anyway, by a request that outlived the tab`);
  check(httpCalls.some((c) => c.method === 'commit' && c.at >= typedAt) && !httpCalls.some((c) => c.method === 'commit-dropped'),
    'in one commit carrying it, which the browser finished for the tab that had gone (a request cut off with it is dropped here, as a Worker would be)');
  slowCommits.ms = 0;
  await B.bringToFront();
  await syncNow(B);
  const bGot = await B.evaluate((id) => {
    const files = Persist.projectFiles ? Persist.projectFiles(id) : null;
    return files ? files.files.map((f) => f.text).join('\n') : '';
  }, pidC);
  check(bGot.includes('closed within a second'), 'and the other device has it');
  await ctxC.close();

  check(errors.length === 0, `no page errors on any device (${errors.slice(0, 3).join(' | ')})`);
  await ctxB.close();
} catch (e) {
  crash = e;
}
await finish('sync', crash);
