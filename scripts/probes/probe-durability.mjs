// p3-8 in real Chrome (docs/PERSIST.md §5.9): the Project menu says where the
// work lives and downloads the whole project, which really arrives as a zip
// holding every file; the command palette offers the same; once there is work
// to lose the browser is asked to keep the storage at the next click, once;
// and Safari's 7-day rule is said once (Safari faked: the vendor, and a
// browser that refuses to keep the storage).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openProbe } from '../probe-harness.mjs';

const PORT = Number(process.env.PROBE_PORT || 8889);
const ready = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
const { page, browser, check, finish } = await openProbe({ port: PORT, waitFor: ready });
const URL_ = `http://localhost:${PORT}/edit.html`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const SEVEN_DAYS = 'Safari deletes this site’s data after 7 days without a visit. To keep a copy, download your projects from the Project menu.';

function readZip(buf) {
  const bytes = new Uint8Array(buf);
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  const out = [];
  let at = 0;
  while (at + 4 <= bytes.length && v.getUint32(at, true) === 0x04034b50) {
    const size = v.getUint32(at + 18, true);
    const nameLen = v.getUint16(at + 26, true);
    const extraLen = v.getUint16(at + 28, true);
    const name = dec.decode(bytes.subarray(at + 30, at + 30 + nameLen));
    const start = at + 30 + nameLen + extraLen;
    out.push({ path: name, text: dec.decode(bytes.subarray(start, start + size)) });
    at = start + size;
  }
  return out;
}

async function menuItem(p, label) {
  const items = await p.$$('.menu-item');
  for (const it of items) {
    if ((await it.evaluate((el) => el.textContent.trim())) === label) return it;
  }
  return null;
}

/** A page in its own browser context (its own storage: another device), with `setup` run before BelJar loads. */
async function device(name, setup) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 1200, height: 900 });
  p.on('pageerror', (e) => errors.push(`${name}: ${e && e.message || e}`));
  await p.evaluateOnNewDocument(setup);
  await p.goto(URL_, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(ready, { timeout: 60000 });
  await wait(800);
  return { ctx, p };
}

// A browser that refuses to keep the storage, and counts how often it is asked.
function refusingStorage() {
  window.__persistAsked = 0;
  StorageManager.prototype.persist = function () { window.__persistAsked += 1; return Promise.resolve(false); };
  StorageManager.prototype.persisted = function () { return Promise.resolve(false); };
}
function safari() {
  Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.', configurable: true });
  window.__persistAsked = 0;
  StorageManager.prototype.persist = function () { window.__persistAsked += 1; return Promise.resolve(false); };
  StorageManager.prototype.persisted = function () { return Promise.resolve(false); };
}

const seedWork = (p) => p.evaluate(() => {
  const id = Persist.getActiveFileId();
  Persist.setFileText(id, 'rec nat : type.\n' + '% work worth keeping\n'.repeat(12));
});
const toastText = (p) => p.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent).join(' | '));

let crash = null;
try {
  // ── the Project menu: the whole project in one step, and no status in it ──
  // Where the work lives is state, and state is not a menu's (docs/UI.md §1):
  // the menu once carried "Saved in this browser only" in section type.
  await page.evaluate(() => {
    Persist.setProjectName('Durable: λ');
    Persist.setFileText(Persist.getActiveFileId(), 'rec nat : type.\n');
    const lemma = Persist.createFile('proofs/lemma.bel');
    Persist.setFileText(lemma, 'lemma λ.\n');
    Persist.addEmptyFolder('drafts');
  });
  await wait(300);
  await page.click('#menu-project');
  await page.waitForSelector('.menu-item', { timeout: 5000 });
  const captions = await page.evaluate(() => [...document.querySelectorAll('.menu-section')].map((el) => el.textContent));
  check(!captions.some((c) => /saved|browser|account/i.test(c)), `the Project menu holds actions, no status caption (${captions.join(', ')})`);
  const item = await menuItem(page, 'Download project');
  check(!!item && !(await item.evaluate((el) => el.disabled)), 'and offers Download project');
  await page.screenshot({ path: 'scripts/.shots/durability-menu.png' });

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beljar-download-'));
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  await item.click();
  let zipFile = null;
  for (let i = 0; i < 50 && !zipFile; i++) {
    await wait(100);
    zipFile = fs.readdirSync(dir).find((f) => f.endsWith('.zip'));
  }
  check(zipFile === 'Durable- λ.zip', `a zip arrives, named after the project in a form every filesystem takes (${zipFile})`);
  if (zipFile) {
    const entries = readZip(fs.readFileSync(path.join(dir, zipFile)));
    const want = await page.evaluate(() => Persist.listFiles()
      .map((f) => ({ path: f.name, text: Persist.getFileText(f.id) }))
      .sort((a, b) => (a.path < b.path ? -1 : 1)));
    const got = entries.filter((e) => !e.path.endsWith('/')).map((e) => ({ path: e.path.replace(/^Durable- λ\//, ''), text: e.text }));
    check(JSON.stringify(got) === JSON.stringify(want), `it holds every file with its exact text (${got.map((f) => f.path).join(', ')})`);
    check(entries.some((e) => e.path === 'Durable- λ/drafts/'), 'and the empty folder');
  }
  // The palette's command does the same, by the registry (not just listed: run).
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
  const listed = await page.evaluate(() => Commands.list().some((c) => c.id === 'project.download' && /Download Project/.test(c.title)));
  await page.evaluate(() => Commands.run('project.download'));
  let again = null;
  for (let i = 0; i < 50 && !again; i++) {
    await wait(100);
    again = fs.readdirSync(dir).find((f) => f.endsWith('.zip'));
  }
  check(listed && again === 'Durable- λ.zip', `the command palette offers Download Project, and running it downloads the project (${again})`);
  fs.rmSync(dir, { recursive: true, force: true });

  // ── asked at the next click, once there is work (Chrome: no warning) ─────
  const chrome = await device('chrome', refusingStorage);
  await seedWork(chrome.p);
  await wait(6500);
  check((await chrome.p.evaluate(() => [window.__persistAsked, Device.get('persistAskedAt')])).join() === '0,0',
    'with work to lose, nothing is asked before a click');
  await chrome.p.mouse.click(900, 500);
  await wait(300);
  const asked = await chrome.p.evaluate(() => ({ n: window.__persistAsked, at: Device.get('persistAskedAt'), s: Persist.durabilityStatus() }));
  check(asked.n === 1 && asked.at > 0 && asked.s.asked && asked.s.workToLose, 'the next click asks the browser to keep the storage, and the device remembers');
  await chrome.p.mouse.click(900, 520);
  await wait(300);
  check((await chrome.p.evaluate(() => window.__persistAsked)) === 1, 'once, not on every click');
  check(!(await toastText(chrome.p)).includes('7 days'), 'outside Safari, a refusal says nothing');
  await chrome.ctx.close();

  // ── Safari: the 7 days are said, once ─────────────────────────────────────
  const sf = await device('safari', safari);
  await seedWork(sf.p);
  await wait(6500);
  await sf.p.bringToFront();
  await sf.p.mouse.click(900, 500);
  const said = await sf.p.waitForFunction((t) => [...document.querySelectorAll('.toast')].some((el) => el.textContent.includes(t)), { timeout: 6000 }, SEVEN_DAYS).then(() => true, () => false);
  check(said, 'Safari, and the browser will not keep the storage: the 7 days are said');
  await wait(900); // the toast fades in
  await sf.p.screenshot({ path: 'scripts/.shots/durability-safari.png' });
  const noted = await sf.p.evaluate(() => (Notifications.list() || []).filter((x) => x.dedupeKey === 'persist.durability').map((x) => x.title + ' / ' + (x.body || '')));
  check(noted.length === 1 && /^Safari may delete your projects \/ .*download each project from the Project menu/.test(noted[0]),
    `and kept in the notifications, with what to do (${noted.join(' | ')})`);
  await sf.p.reload({ waitUntil: 'domcontentloaded' });
  await sf.p.waitForFunction(ready, { timeout: 60000 });
  await wait(4000);
  await sf.p.mouse.click(900, 500);
  await wait(1000);
  check(!(await toastText(sf.p)).includes('7 days') && (await sf.p.evaluate(() => window.__persistAsked)) === 0,
    'the next visit: not asked again, not said again');
  await sf.ctx.close();

  check(errors.length === 0, `no page errors in the other contexts (${errors.slice(0, 3).join(' | ')})`);
} catch (e) {
  crash = e;
}
await finish('probe-durability', crash);
