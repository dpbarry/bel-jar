// Publishing (docs/MARKETPLACE.md §3) and the verifier (§2), in real Chrome:
// the Worker with a stand-in GitHub, and the verifier's own program run
// against it, as the Pi will run it, with the site's runtime.
//
// The owner writes a proof, opens Publish… from the Project menu, gives it a
// title, a summary and tags, and publishes: a Draft, waiting for the verifier.
// The verifier runs once; reopened, the window says Checked, with the
// version and when. A proof with a theorem that declares no totality is listed
// as Types only and says why. Unpublished, it is not published, and the window
// opens on the form again with nothing above it.
//
// And the Library (docs/LIBRARY.md §6): someone signed out, on another device,
// finds the listed project among the records, reads its page at its own
// address, and finds it gone once it is unpublished.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  wait, ready, homeReady, check, deviceOpen, until, settled, signIn, openFromHome,
  menuItem, shootBoth, finish, dev, VERIFIER_SECRET,
} from './_account-world.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const CHECKED = 'LF nat : type = | z : nat | s : nat → nat;\n\nrec pred : [⊢ nat] → [⊢ nat] =\n/ total /\nfn n ⇒ case n of\n| [⊢ z] ⇒ [⊢ z]\n| [⊢ s N] ⇒ [⊢ N];\n';
const TYPES_ONLY = CHECKED + '\nrec id : [⊢ nat] → [⊢ nat] = fn n ⇒ n;\n';

async function setText(page, text) {
  await page.evaluate((t) => Persist.setFileText(Persist.getActiveFileId(), t), text);
  await page.evaluate(() => Persist.confirmSynced());
}

async function openPublish(page) {
  await wait(300);
  await page.click('#menu-project');
  await page.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  const item = await menuItem(page, 'Publish…');
  if (!item) return false;
  await item.click();
  return until(page, () => {
    const w = document.querySelector('.publish-window-wrap[open] .publish-window');
    return !!w && !!w.dataset.state && w.dataset.state !== 'looking';
  }, null, 15000);
}

const standing = (page) => page.evaluate(() => {
  const w = document.querySelector('.publish-window-wrap[open] .publish-window');
  if (!w) return null;
  const s = w.querySelector('.publish-standing');
  return { state: w.dataset.state, label: s ? s.querySelector('.publish-standing__label').textContent : '', words: s ? s.querySelector('.publish-standing__words').textContent : '' };
});
const closePublish = (page) => page.evaluate(() => { const b = document.querySelector('.publish-window-wrap .jar-dialog__close'); if (b) b.click(); });

function runVerifier() {
  return spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'verifier', 'verifier.mjs'), '--once'], {
    env: Object.assign({}, process.env, { BELJAR_URL: dev.url, VERIFIER_SECRET, VERIFIER_POLL_MS: '200' }),
    encoding: 'utf8',
    timeout: 240000,
  });
}

let crash = null;
try {
  const laptop = (await deviceOpen('laptop')).page;
  await laptop.evaluate(() => Persist.setProjectName('Predecessor'));
  await Promise.all([laptop.waitForNavigation({ waitUntil: 'domcontentloaded' }), laptop.click('#btn-go-home')]);
  await laptop.waitForFunction(homeReady, { timeout: 60000 });
  check(await signIn(laptop), 'the owner signs in');
  check(await openFromHome(laptop, 'Predecessor'), 'and opens the project');
  await setText(laptop, CHECKED);
  check(await settled(laptop), 'a proof, in the cloud');

  check(await openPublish(laptop), 'Project > Publish… opens');
  let s = await standing(laptop);
  check(s && s.state === 'none' && s.label === '' && s.words === '', `not published yet, and nothing above the form (${JSON.stringify(s)})`);
  check((await laptop.$eval('.publish-window__title', (n) => n.value)) === 'Predecessor', 'the title starts as the project\'s name');
  await laptop.type('.publish-window__summary', 'The predecessor of a natural number, total.');
  await laptop.type('.publish-window__tags', 'Arithmetic, examples');
  await laptop.click('.publish-window__publish');
  check(await until(laptop, () => (document.querySelector('.publish-window-wrap[open] .publish-window') || {}).dataset?.state === 'wait', null, 15000),
    'published: a Draft, waiting for the verifier');
  s = await standing(laptop);
  check(s.label === 'Draft' && /Only the people on this project can see it/.test(s.words), `it says who sees it until there is a verdict (${s.words})`);
  check((await laptop.$eval('.publish-window__publish', (n) => n.textContent.trim())) === 'Publish again' && !!(await laptop.$('.publish-window__unpublish')),
    'Publish again, and Unpublish');
  await shootBoth(laptop, 'publish-draft');
  await closePublish(laptop);

  // ── the verifier, once ─────────────────────────────────────────────────────
  let ran = runVerifier();
  check(ran.status === 0, `the verifier ran through the queue (${(ran.stderr || '').split('\n').filter(Boolean).slice(-3).join(' | ')})`);
  check(await openPublish(laptop), 'Publish… again');
  s = await standing(laptop);
  check(s && s.state === 'checked' && s.label === 'Checked' && /^Version 1 is in the Library. It was checked today/.test(s.words),
    `listed at its level, the version and when (${JSON.stringify(s)})`);
  await shootBoth(laptop, 'publish-listed');

  // ── the verdict reaches the bell (m5, docs/MARKETPLACE.md §5) ─────────────
  // The page asks when it comes back into view: focus, as a person returning does.
  const remoteTitles = (p) => p.evaluate(() => Notifications.list().filter((r) => r.origin === 'remote').map((r) => r.title + (r.readAt ? '' : '*')));
  async function pulled(p, test) {
    for (let i = 0; i < 24; i += 1) {
      await p.evaluate(() => window.dispatchEvent(new Event('focus')));
      if (test(await remoteTitles(p))) return true;
      await wait(700);
    }
    return false;
  }
  check(await pulled(laptop, (t) => t.join() === 'Predecessor is Checked*'), 'the verdict is in the owner’s bell, unread', JSON.stringify(await remoteTitles(laptop)));
  await closePublish(laptop);
  await until(laptop, () => !document.querySelector('dialog[open]'));
  await wait(400);
  await laptop.click('#btn-notifications');
  check(await until(laptop, () => document.getElementById('notif-panel').classList.contains('is-open')
    && /Predecessor is Checked/.test(document.getElementById('notif-panel-list').textContent)), 'the bell shows it, open');
  await wait(300);
  await shootBoth(laptop, 'publish-notice');
  await laptop.click('#btn-notifications');
  // Another device of the same account, signed in only now: the verdict came while it was away.
  const office = (await deviceOpen('office', true)).page;
  await office.goto(dev.url + '/?home', { waitUntil: 'domcontentloaded' });
  await office.waitForFunction(homeReady, { timeout: 60000 });
  check(await signIn(office), 'another device signs in to the same account');
  check(await pulled(office, (t) => t.join() === 'Predecessor is Checked'), 'and finds the verdict in its bell, read already (it was read on the laptop)', JSON.stringify(await remoteTitles(office)));
  await office.evaluate(() => Notifications.dismiss(Notifications.list().find((r) => r.origin === 'remote').id));
  check(await pulled(laptop, (t) => t.length === 0), 'dismissed there, it is gone from the laptop’s bell too', JSON.stringify(await remoteTitles(laptop)));
  check(await openPublish(laptop), 'Publish… once more');

  // ── the Library, read by someone signed out ──────────────────────────────
  const reader = (await deviceOpen('desk', true)).page;
  await reader.goto(dev.url + '/library', { waitUntil: 'domcontentloaded' });
  await reader.waitForFunction(homeReady, { timeout: 60000 });
  check(await until(reader, () => {
    const row = [...document.querySelectorAll('.lib-rows .lib-row')].find((r) => /Predecessor/.test(r.textContent));
    return row && /^@/.test((row.querySelector('.lib-row__who') || {}).textContent || '') && !row.querySelector('.lib-checked');
  }, null, 20000), 'signed out, the Library lists it among the records: by its owner’s handle, no verdict mark in the list (its page has it)');
  const pubId = await reader.evaluate(() => [...document.querySelectorAll('.lib-rows .lib-row')].find((r) => /Predecessor/.test(r.textContent)).dataset.record);
  check(/^[A-Za-z0-9_-]{22}$/.test(pubId || '') && await reader.evaluate(() => [...document.querySelectorAll('.lib-rows .lib-row')].findIndex((r) => /Predecessor/.test(r.textContent))) === 0,
    `named by its listing, first in Recently added (${pubId})`);
  // Found by tag and by author (m6).
  const handle = await reader.evaluate((id) => document.querySelector('.lib-row[data-record="' + id + '"] .lib-row__who').textContent, pubId);
  await reader.click('[data-tool="tags"]');
  await until(reader, () => document.querySelectorAll('.lib-choices__item').length > 3);
  await reader.evaluate(() => [...document.querySelectorAll('.lib-choices__item')].find((b) => b.querySelector('.lib-choices__label').textContent === 'examples').click());
  check(await until(reader, (id) => [...document.querySelectorAll('.lib-rows .lib-row')].some((r) => r.dataset.record === id), pubId),
    'its tag is in the Library’s Tags, and narrows Everything to it');
  await reader.click('[data-tool="tags"]');
  await reader.evaluate(() => [...document.querySelectorAll('.lib-choices__item')].find((b) => b.textContent === 'All').click());
  await reader.focus('.lib-search__input');
  await reader.keyboard.type(handle);
  check(await until(reader, (id) => { const rows = [...document.querySelectorAll('.lib-rows .lib-row')]; return rows.length === 1 && rows[0].dataset.record === id; }, pubId),
    `searching its owner’s handle finds it, and only it (${handle})`);
  await reader.click('.lib-search__clear');
  await reader.evaluate((id) => document.querySelector('.lib-row[data-record="' + id + '"]').click(), pubId);
  check(await until(reader, () => document.querySelectorAll('.lib-rec .lib-line').length > 3 && /pred/.test(document.querySelector('.lib-code__box').textContent)),
    'its page shows the listed version’s code');
  const page1 = await reader.evaluate(() => ({ url: location.pathname, verdict: (document.querySelector('.lib-verdict') || {}).textContent,
    files: [...document.querySelectorAll('.lib-toc .lib-tree__item[data-kind="file"]')].map((b) => b.dataset.path).join(), by: document.querySelector('.lib-rec__by').textContent }));
  check(page1.url === '/library/' + pubId && page1.verdict === 'Checked' && /\.bel/.test(page1.files) && /^@/.test(page1.by),
    `at /library/ID, Checked, its files listed, by handle (${JSON.stringify(page1)})`);
  check(await until(reader, () => /^Beluga checked termination and coverage for its one function\.$/.test((document.querySelector('.lib-checks__line') || {}).textContent || '')),
    'and says what Beluga checked, its functions counted from the listing’s texts', await reader.evaluate(() => (document.querySelector('.lib-checks__line') || {}).textContent || 'nothing said'));
  await reader.reload({ waitUntil: 'domcontentloaded' });
  await reader.waitForFunction(homeReady, { timeout: 60000 });
  check(await until(reader, () => document.querySelectorAll('.lib-rec .lib-line').length > 3), 'the address alone opens it (the Worker answers /library/ID with home)');
  await shootBoth(reader, 'publish-library-record');

  // ── a newer version, Types only ──────────────────────────────────────────
  await closePublish(laptop);
  await setText(laptop, TYPES_ONLY);
  check(await settled(laptop), 'a newer version, with a theorem that declares no totality');
  check(await openPublish(laptop), 'Publish… with it');
  await laptop.click('.publish-window__publish');
  check(await until(laptop, () => !!document.querySelector('.publish-window-wrap[open] .publish-window__newer'), null, 15000),
    'published again: the newer version waits, and the window says the old one shows until it has a verdict');
  await closePublish(laptop);
  ran = runVerifier();
  check(ran.status === 0, 'the verifier runs again');
  check(await openPublish(laptop), 'and Publish… once more');
  s = await standing(laptop);
  const why = await laptop.evaluate(() => [...document.querySelectorAll('.publish-reasons__words')].map((n) => n.textContent));
  check(s.state === 'types' && /^Version 2/.test(s.words) && why.some((w) => /id has no totality declaration/.test(w)),
    `version 2 is listed as Types only, and says why (${s.label}; ${why.join(' | ')})`);

  // ── unpublished ──────────────────────────────────────────────────────────
  await laptop.click('.publish-window__unpublish');
  check(await until(laptop, () => (document.querySelector('.publish-window-wrap[open] .publish-window') || {}).dataset?.state === 'none', null, 15000),
    'Unpublish: not published');
  await reader.goto(dev.url + '/library', { waitUntil: 'domcontentloaded' });
  await reader.waitForFunction(homeReady, { timeout: 60000 });
  await until(reader, () => document.querySelectorAll('.lib-rows .lib-row').length >= 12);
  await wait(1500);
  check(!(await reader.evaluate(() => [...document.querySelectorAll('.lib-rows .lib-row')].some((r) => /Predecessor/.test(r.textContent)))),
    'unpublished, the Library lists it no more');
  await reader.goto(dev.url + '/library/' + pubId, { waitUntil: 'domcontentloaded' });
  await reader.waitForFunction(homeReady, { timeout: 60000 });
  check(await until(reader, () => /nothing in the library at this address/i.test((document.querySelector('.lib-gone__text') || {}).textContent || '')),
    'and its address says there is nothing there');
  void ready;
} catch (e) {
  crash = e;
}
await finish('probe-publish', crash);
