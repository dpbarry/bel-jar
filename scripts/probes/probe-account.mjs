// Seamless sync, in real Chrome (docs/PERSIST.md §5, docs/UI.md): the Worker
// (wrangler dev, serving the site and the API) with a stand-in GitHub, and two
// devices (browser contexts, each its own storage and cookies).
//
// BelJar is two pages (docs/PERSIST.md §5.11): home lists the projects and is
// where a person signs in; the editor is on one project, named by its address.
// Both have the account button, always (Dean, 2026-10-06): signed out it offers
// Sign in, and from the editor (or its palette) signing in comes back to the
// same project. Signing out lands on home.
//
// Signing in asks nothing: every project with work in it joins the account and
// reaches the cloud, and an empty one joins at its first character. The cloud
// beside the project name says how things are; the strip speaks only when
// something needs you. Offline keeps working and catches up. The same lines
// changed on two devices are marked and reviewed, never interrupting. Signing
// out removes the account's projects, and asks only when something has not
// reached the cloud. A failed sign-in says why. Settings > Account says how all
// of it behaves: "Ask me first" holds what was done offline for the
// person, "Keep in this browser" signs out keeping everything.
import fs from 'node:fs';
import path from 'node:path';
import { startWorker, ROOT } from '../../tests/_worker-env.mjs';
import { startFakeGitHub } from '../../tests/_fake-github.mjs';

const puppeteer = (await import('../../node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js')).default;
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = path.join(ROOT, 'scripts', '.shots');
fs.mkdirSync(shots, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ready = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
const homeReady = () => !!window.Persist && !!window.Home && !!window.Account && !!window.Frame && window.Frame.isMounted();

let ran = 0;
const fails = [];
const errors = [];
const check = (ok, msg) => {
  ran += 1;
  console.log((ok ? '  ok   ' : '  FAIL ') + msg);
  if (!ok) fails.push(msg);
  return ok;
};

const gh = await startFakeGitHub();
const dev = await startWorker({ site: true, vars: Object.assign({ DEV_ACCOUNT_HEADER: 'no' }, gh.vars) });
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', protocolTimeout: 120000, args: ['--window-size=1200,900'] });

/** A browser context (its own storage and cookies: a device), with the runtime served from disk. */
async function deviceOpen(name, opts = {}) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1200, height: 900 });
  page.on('pageerror', (e) => errors.push(`${name}: ${e && e.message || e}`));
  // Offline on purpose: a request that cannot go out is the point, not an error.
  // Nor is the picture the stand-in GitHub withholds on purpose (-missing.png).
  page.on('console', (m) => {
    const where = (m.location() || {}).url || '';
    if (m.type() !== 'error' || /favicon|ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(m.text()) || /-missing\.png$/.test(where)) return;
    if (opts.blockMe && /ERR_BLOCKED_BY_CLIENT/.test(m.text())) return; // the block this device stages on purpose
    errors.push(`${name}: ${m.text()} (${where.replace(dev.url, '')})`);
  });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const m = /\/(beluga_web\.bc(?:\.dt)?\.js)(?:\?|$)/.exec(new URL(req.url()).pathname + '?');
    if (page.__blockMe && new URL(req.url()).pathname === '/api/auth/me') {
      req.abort('blockedbyclient'); // as an extension stops a request
    } else if (m && fs.existsSync(path.join(ROOT, m[1]))) {
      req.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, m[1])) });
    } else {
      req.continue();
    }
  });
  // A deployed host (index.html decides by name; this one is 127.0.0.1): the
  // page must treat its server as always there.
  if (opts.deployed) {
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(window, 'BELJAR_DEPLOYED', { get: () => true, set: () => {}, configurable: true });
    });
  }
  page.__blockMe = !!opts.blockMe;
  // Toasts and strip messages live seconds, which can pass before the page counts
  // as ready: record every one from the start.
  await page.evaluateOnNewDocument(() => {
    window.__toastsSeen = [];
    window.__stripSaid = [];
    window.__emptySaid = [];
    new MutationObserver(() => {
      // Home saying there is nothing here (its 'first' mode: the keyboard goes to New project): whether it ever did, and when it should not have.
      const home = document.getElementById('home');
      if (home && home.dataset.mode === 'first' && !window.__emptySaid.length) window.__emptySaid.push('first, at ' + Math.round(performance.now()) + ' ms');
      for (const t of document.querySelectorAll('.toast')) if (!window.__toastsSeen.includes(t.textContent)) window.__toastsSeen.push(t.textContent);
      const m = document.querySelector('.jar-strip__message');
      if (m && m.textContent && !window.__stripSaid.includes(m.textContent)) window.__stripSaid.push(m.textContent);
    }).observe(document, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'data-mode'] });
  });
  // The editor, unless the device starts on home (opts.home).
  await page.goto(dev.url + (opts.home ? '/' : '/edit'), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(opts.home ? homeReady : ready, { timeout: 60000 });
  // Who is signed in is asked as the page comes up: the header follows the answer.
  await page.waitForFunction(() => !!window.Account && (Account.available() || !!Account.unreachable()), { timeout: 15000 }).catch(() => {});
  return { ctx, page };
}

async function afterNavigation(page) {
  await page.waitForFunction(ready, { timeout: 60000 });
  await wait(1200);
}

async function afterHome(page) {
  await page.waitForFunction(homeReady, { timeout: 60000 });
  await wait(800);
}

/** To home as a person goes: the brand in the editor's header. */
async function goHome(page) {
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('#btn-go-home')]);
  await afterHome(page);
}

const homeRows = (page) => page.evaluate(() => [...document.querySelectorAll('#home .home-row .home-row__name')].map((n) => n.textContent));

/** Open a project from home's list, as a person does: click its row. */
async function openFromHome(page, name) {
  const link = await page.evaluateHandle((n) => {
    const row = [...document.querySelectorAll('#home .home-row')].find((r) => r.querySelector('.home-row__name').textContent === n);
    return row ? row.querySelector('.home-row__open') : null;
  }, name);
  if (!link.asElement()) return false;
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), link.asElement().click()]);
  await afterNavigation(page);
  return true;
}

async function menuItem(page, label) {
  for (const it of await page.$$('.menu-item')) {
    if ((await it.evaluate((el) => el.textContent.trim())) === label) return it;
  }
  return null;
}

async function openMenu(page, selector) {
  // A menu closing a moment ago may still be animating out: let it go first.
  await wait(400);
  await page.click(selector);
  await page.waitForSelector('.menu', { timeout: 5000 });
  await wait(300); // the menu animates in before it takes clicks
}

async function closeMenus(page) {
  await page.keyboard.press('Escape');
  await wait(300);
}

const state = (page) => page.evaluate(() => Persist.syncSummary().state);
const cloud = (page) => page.evaluate(() => {
  const b = document.getElementById('btn-sync');
  return b && !b.hidden ? b.dataset.state : 'hidden';
});
async function until(page, fn, arg, ms = 20000) {
  return page.waitForFunction(fn, { timeout: ms, polling: 150 }, arg).then(() => true, () => false);
}
const settled = (page, ms) => until(page, () => Persist.syncSummary().state === 'synced', null, ms);
/** Like until, across reloads: asks again whenever the page is between documents. */
async function eventually(page, fn, arg, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await page.evaluate(fn, arg)) return true;
    } catch (_) { /* the page is reloading */ }
    await wait(300);
  }
  return false;
}

const serverHeads = (page) => page.evaluate(async () => {
  const r = await fetch('/api/sync/heads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"args":[]}' });
  // What the cloud has: a deleted project keeps a head, marked so.
  return r.status === 200 ? (await r.json()).result.filter((h) => !h.deleted).map((h) => h.id) : 'status ' + r.status;
});

/** Type at the very start of the open file, as a person does, and wait for it to be saved. */
async function typeAtStart(page, text) {
  await page.click('.cm-content');
  await page.keyboard.down('Control');
  await page.keyboard.press('Home');
  await page.keyboard.up('Control');
  await page.keyboard.type(text);
  return until(page, (t) => Persist.getFileText(Persist.getActiveFileId()).startsWith(t), text, 10000);
}

/** A screenshot in each theme (docs/UI.md §6): the one showing, then the other, then back. */
async function shootBoth(page, name) {
  await page.screenshot({ path: path.join(shots, name + '.png') });
  const flip = () => page.evaluate(() => {
    const next = Settings.get('theme') === 'light' ? 'dark' : 'light';
    Settings.set('theme', next);
    window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } }));
  });
  await flip();
  await wait(350);
  await page.screenshot({ path: path.join(shots, name + '-other-theme.png') });
  await flip();
  await wait(350);
  await serverSettled();
}

/**
 * The screenshots land inside the repository, which wrangler dev serves and
 * watches: it reloads, and a request in that moment waits a second or more
 * (measured: scripts/probes/watch-hiccup.mjs). Nothing a person does causes that, so
 * the probe lets the server come back before it goes on.
 */
async function serverSettled() {
  await wait(700);
  for (let quick = 0, i = 0; quick < 2 && i < 60; i++) {
    const t0 = Date.now();
    try {
      const r = await fetch(dev.url + '/api/auth/me', { signal: AbortSignal.timeout(5000) });
      quick = r.status === 200 && Date.now() - t0 < 400 ? quick + 1 : 0;
    } catch (_) {
      quick = 0;
    }
    await wait(120);
  }
}

/** Choose `value` in the Settings row labelled `label`, as a person does. */
async function pickSetting(page, label, value) {
  const row = await page.evaluateHandle((l) => [...document.querySelectorAll('.jar-settings__panel:not([hidden]) .jar-dialog__setting')]
    .find((r) => (r.querySelector('.jar-dialog__setting-label') || {}).textContent === l), label);
  await (await row.$('.jar-dropdown__trigger')).click();
  await wait(250);
  // The list is mounted on the dialog when it opens, not in the row.
  const option = await page.evaluateHandle((v) => [...document.querySelectorAll('.jar-dropdown__panel .jar-dropdown__option')]
    .find((o) => o.dataset.value === v && o.getBoundingClientRect().height > 0), value);
  await option.asElement().click();
  await wait(250);
}

/** Sign in on home, from the account button: GitHub and back, to home. */
async function signInFrom(page) {
  await openMenu(page, '#btn-account');
  const item = await menuItem(page, 'Sign in with GitHub');
  if (!item) return false;
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), item.click()]);
  await afterHome(page);
  return true;
}

/** Sign in from the editor by the palette's command (its account menu offers the same). Back to the editor. */
async function signInFromEditor(page) {
  await page.evaluate(() => CommandPalette.open({ mode: 'commands' }));
  await wait(350);
  await page.keyboard.type('Sign In with GitHub');
  await wait(300);
  const first = await page.evaluate(() => (document.querySelector('.jar-palette-item-title') || {}).textContent);
  if (first !== 'Sign In with GitHub') {
    await page.keyboard.press('Escape');
    return false;
  }
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.keyboard.press('Enter')]);
  await afterNavigation(page);
  return true;
}

/** Open another of this device's projects: by its address. */
async function openProject(page, pid) {
  const href = await page.evaluate((id) => new URL(Routes.editUrl(id), location.href).href, pid);
  await page.goto(href, { waitUntil: 'domcontentloaded' });
  await afterNavigation(page);
}

let crash = null;
try {
  // ONLY_REPORT=1: the report and the two tabs alone (the mutation proofs run
  // them one guard at a time; each starts from a fresh device).
  if (!process.env.ONLY_REPORT) {
  // ── signed out, with work of its own ─────────────────────────────────────
  const { page } = await deviceOpen('laptop');
  check(await page.evaluate(() => Account.available() && document.getElementById('btn-account').dataset.state === 'signed-out'
    && !document.getElementById('btn-account').hidden && !!document.querySelector('#btn-account .account-avatar--placeholder')),
    'signed out, the editor’s account button is there, with its placeholder');
  await openMenu(page, '#btn-account');
  const editorOut = await page.evaluate(() => ({
    title: (document.querySelector('.menu-status-title') || {}).textContent,
    items: [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.trim()),
  }));
  check(editorOut.title === 'Not signed in' && editorOut.items.join() === 'Sign in with GitHub',
    `and its menu says so, then offers Sign in (${JSON.stringify(editorOut)})`);
  await closeMenus(page);
  check((await cloud(page)) === 'hidden', 'signed out, there is no cloud');
  const ids = await page.evaluate(() => {
    const main = Persist.getActiveProjectId();
    Persist.setFileText(Persist.getActiveFileId(), 'rec nat : type.\n% the laptop\'s own work\n');
    Persist.setProjectName('Thesis');
    const notes = Persist.createProjectWithFiles('Notes', [{ name: 'notes.bel', text: '% notes\n' }]).projectId;
    const scratch = Persist.createProjectWithFiles('Scratch', [{ name: 'scratch.bel', text: '' }]).projectId;
    return { main, notes, scratch };
  });

  // ── home, signed out: what this browser has, and the way in ──────────────
  await goHome(page);
  await until(page, () => !!(window.Hint && Hint.isVisible('sign-in')), null, 10000);
  const homeOut = await page.evaluate(() => ({
    names: [...document.querySelectorAll('#home .home-row .home-row__name')].map((n) => n.textContent),
    label: document.getElementById('btn-account').hidden ? 'hidden' : document.getElementById('btn-account').getAttribute('aria-label'),
    line: window.Hint && Hint.isVisible('sign-in') ? document.querySelector('#hint-root .hint-body').textContent : null,
    where: document.getElementById('home').dataset.mode,
  }));
  check(homeOut.names.length === 3 && ['Thesis', 'Notes', 'Scratch'].every((n) => homeOut.names.includes(n)), `home lists this browser's projects (${homeOut.names.join(', ')})`);
  check(homeOut.label === 'Sign in' && homeOut.line === 'Sign in with GitHub to keep your projects on every device.' && homeOut.where === 'returning',
    `signed out, home offers Sign in: the account button, and the first time, a box under it (${JSON.stringify(homeOut)})`);
  check((await cloud(page)) === 'hidden', 'and has no cloud');
  await shootBoth(page, 'home-signed-out');

  // ── signing in, on home: everything with work in it joins, nobody is asked ──
  check(await signInFrom(page), 'the account menu offers Sign in with GitHub, and signing in comes back to home');
  check(await settled(page), `signed in, sync settles on its own, on home (${await state(page)})`);
  check((await cloud(page)) === 'synced', 'and the cloud in home’s header says synced');
  const face = await until(page, () => {
    const img = document.querySelector('#btn-account img.account-avatar');
    const r = document.getElementById('btn-account').getBoundingClientRect();
    return !!img && img.complete && img.naturalWidth > 0 && r.width > 0 && r.height > 0;
  }, null, 10000);
  check(face, 'the avatar shows the picture GitHub gave, loaded and visible');
  check(await page.evaluate(() => !Hint.isVisible('sign-in')), 'signed in, the box asking to sign in is gone');
  check(!(await page.$('.jar-prompt-dialog')), 'nobody was asked which projects');
  const toasted = await page.evaluate(() => window.__toastsSeen.filter((t) => /sign|account|added/i.test(t)));
  check(toasted.length === 0, `and no toast said anything went right (${toasted.join(' | ')})`);
  await openMenu(page, '#btn-account');
  const homeMenu = await page.evaluate(() => ({
    who: ((document.querySelector('.menu-status-title') || {}).textContent || '') + ((document.querySelector('.menu-status-detail') || {}).textContent || ''),
    items: [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.trim()),
  }));
  check(/@dean-b/.test(homeMenu.who) && homeMenu.items.join() === 'Sign out', `home's avatar popover: who, then Sign out (${JSON.stringify(homeMenu)})`);
  await closeMenus(page);
  await shootBoth(page, 'home-signed-in');
  const owners = await page.evaluate((x) => {
    const all = Persist.projects();
    const of = (id) => (all.find((p) => p.id === id) || {}).owner;
    return { main: of(x.main), notes: of(x.notes), scratch: of(x.scratch) };
  }, ids);
  check(owners.main && owners.main.startsWith('u_') && owners.notes === owners.main, 'every project with work in it joined the account');
  check(owners.scratch === null, 'an empty one waits for its first character');
  let heads = await serverHeads(page);
  check(Array.isArray(heads) && heads.includes(ids.main) && heads.includes(ids.notes) && !heads.includes(ids.scratch),
    `both reached the cloud, the empty one did not (${JSON.stringify(heads)})`);

  // ── into a project: the editor, signed in ────────────────────────────────
  check(await openFromHome(page, 'Thesis'), 'a row opens its project');
  check((await page.evaluate(() => Persist.getActiveProjectId())) === ids.main && (await page.evaluate((id) => Routes.projectOf(location) === id, ids.main)),
    'and the editor’s address names it');
  check(await settled(page), `the editor is synced too (${await state(page)})`);
  check((await cloud(page)) === 'synced', 'and the cloud beside the project name says synced');
  await until(page, () => {
    const img = document.querySelector('#btn-account img.account-avatar');
    return !!img && img.complete && img.naturalWidth > 0;
  }, null, 10000);
  const photoFace = await page.evaluate(() => {
    const img = document.querySelector('#btn-account img.account-avatar');
    // The ring is a solid border against the face since 2026-10-06 (it was an outline a hair off it).
    return { identicon: img.classList.contains('is-identicon'), ring: getComputedStyle(img).borderTopStyle };
  });
  check(!photoFace.identicon && photoFace.ring === 'solid', `a photo fills its circle, inside its ring (${JSON.stringify(photoFace)})`);
  // The name, measured: descenders inside its box (it clips for the ellipsis).
  // ⛔ Not the cloud's place beside it: layout boxes said "centred" while it was
  // drawn half a pixel high. scripts/probes/probe-cloud.mjs reads painted pixels.
  const fit = await page.evaluate(() => {
    const name = document.getElementById('header-context-name');
    const was = name.textContent;
    name.textContent = 'Testing jgpqy';
    const probe = document.createElement('span');
    probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline;';
    name.appendChild(probe);
    const baseline = probe.getBoundingClientRect().bottom;
    probe.remove();
    const cs = getComputedStyle(name);
    const cx = document.createElement('canvas').getContext('2d');
    cx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const descent = baseline + cx.measureText('Testing jgpqy').actualBoundingBoxDescent;
    const box = name.getBoundingClientRect();
    name.textContent = was;
    return {
      descent: +descent.toFixed(2), boxBottom: +box.bottom.toFixed(2), baseline: +baseline.toFixed(2),
    };
  });
  check(fit.boxBottom >= fit.descent, `the project name shows its descenders whole (${JSON.stringify(fit)})`);
  if (process.env.ONLY_FIT) throw new Error('fit only: stopping here');
  // ── the popovers: state, then what you can do ───────────────────────────
  await openMenu(page, '#btn-sync');
  const cloudMenu = await page.evaluate(() => ({
    title: (document.querySelector('.menu-status-title') || {}).textContent,
    detail: (document.querySelector('.menu-status-detail') || {}).textContent,
    items: [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.trim()),
  }));
  check(cloudMenu.title === 'All changes synced' && /^Synced /.test(cloudMenu.detail || '') && cloudMenu.items.includes('Sync now'),
    `the cloud's popover says how things are, then offers Sync now (${JSON.stringify(cloudMenu)})`);
  await shootBoth(page, 'sync-cloud-popover');
  await closeMenus(page);
  await openMenu(page, '#btn-account');
  const accountMenu = await page.evaluate(() => ({
    title: (document.querySelector('.menu-status-title') || {}).textContent,
    detail: (document.querySelector('.menu-status-detail') || {}).textContent,
    items: [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.trim()),
    shouting: [...document.querySelectorAll('.menu-section')].map((s) => s.textContent),
  }));
  check(/@dean-b/.test((accountMenu.title || '') + (accountMenu.detail || '')) && accountMenu.items.join() === 'Account settings,Sign out' && !accountMenu.shouting.length,
    `the editor's avatar popover: who, then Account settings and Sign out, only the account (Home is its own button) (${JSON.stringify(accountMenu)})`);
  await shootBoth(page, 'account-popover');
  await closeMenus(page);
  await openMenu(page, '#menu-project');
  const projectMenu = await page.evaluate(() => ({
    sections: [...document.querySelectorAll('.menu-section')].map((s) => s.textContent),
    items: [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.trim()),
  }));
  // Signed in, on a synced project: where "Keep in this browser only" once sat.
  check(!projectMenu.sections.some((s) => /saved|browser|account/i.test(s)) && !projectMenu.items.some((s) => /account|browser|sync/i.test(s))
    && projectMenu.items.includes('Download project'),
    `the Project menu holds a person's actions only: no storage caption, nothing about accounts, browsers or sync (${projectMenu.items.join(' | ')})`);
  await closeMenus(page);

  // ── an empty project joins at its first character ───────────────────────
  await openProject(page, ids.scratch);
  await page.evaluate(() => Persist.setFileText(Persist.getActiveFileId(), '% now it has something\n'));
  const joined = await until(page, (pid) => (Persist.listProjects().find((p) => p.id === pid) || {}).owner !== null, ids.scratch, 10000);
  check(joined, 'the empty project joined the account the moment it had something in it');
  await settled(page);
  heads = await serverHeads(page);
  check(Array.isArray(heads) && heads.includes(ids.scratch), 'and reached the cloud');
  await openProject(page, ids.main);

  // ── the cloud: an edit waits out its quiet spell, then its round lands ─────
  await settled(page, 30000);
  await page.evaluate(() => {
    const fid = Persist.getActiveFileId();
    Persist.setFileText(fid, Persist.getFileText(fid) + '% one more line\n');
  });
  const rests = await until(page, () => document.getElementById('btn-sync').dataset.state === 'pending', null, 4000);
  check(rests, 'an edit waits out its quiet spell: the cloud rests, its arrow still');
  check(await settled(page, 30000), 'then its round runs and lands');
  const drew = await page.evaluate(() => {
    const b = document.getElementById('btn-sync');
    return b.classList.contains('is-arriving') && !!b.querySelector('.sync-cloud__check');
  });
  check(drew, 'and the check draws itself in as it lands');

  // ── offline: keep working; back online: it catches up ───────────────────
  await page.setOfflineMode(true);
  const offline = await until(page, () => Persist.syncSummary().state === 'offline', null, 10000);
  check(offline && (await cloud(page)) === 'offline', 'offline: the cloud says so');
  // The strip paints on its own frame, after the cloud.
  await until(page, () => { const s = document.querySelector('.jar-strip__seg--sync'); return !!s && s.textContent.trim() === 'Offline'; }, null, 5000);
  const stripOffline = await page.evaluate(() => {
    const s = document.querySelector('.jar-strip__seg--sync');
    return s ? s.textContent.trim() : null;
  });
  check(stripOffline === 'Offline', `and so does the strip (${stripOffline})`);
  await shootBoth(page, 'sync-offline');
  check(await typeAtStart(page, '% offline edit\n'), 'editing goes on offline, saved here');
  await page.setOfflineMode(false);
  check(await settled(page, 30000), `back online, it catches up by itself (${await state(page)})`);
  const said = await until(page, () => window.__stripSaid.some((t) => /Back online/.test(t)), null, 5000);
  check(said, 'and the strip says so in passing');

  // ── another device: everything comes down, its own empty project stays home ──
  const desk = await deviceOpen('desktop');
  const deskEmpty = await desk.page.evaluate(() => Persist.getActiveProjectId());
  check(await signInFromEditor(desk.page), 'the second device signs in from the editor, by the palette’s command');
  // It comes back to the editor, on its blank placeholder, which gives way to
  // the account's newest project once the account's work is here.
  const landed = await eventually(desk.page, (empty) => !!window.Persist && !!window.CurrentEditor
    && Persist.getActiveProjectId() !== empty && !Persist.listProjects().some((p) => p.id === empty), deskEmpty, 30000);
  await afterNavigation(desk.page);
  // The newest by the rule (account.mjs resumeTarget): Notes and Scratch can be made in one millisecond.
  const deskOn = await desk.page.evaluate(() => {
    const me = Persist.getAccount();
    const mine = Persist.listProjects().filter((p) => p.owner === me);
    const newest = mine.reduce((a, b) => (b.createdAt >= a.createdAt ? b : a));
    const on = mine.find((p) => p.id === Persist.getActiveProjectId());
    return { on: on ? on.name : null, newest: newest.name };
  });
  check(landed && !!deskOn.on && deskOn.on === deskOn.newest,
    `signing in on a new device opens the account's newest project, and the blank placeholder goes (${JSON.stringify(deskOn)})`);
  check(await desk.page.evaluate(() => Routes.projectOf(location) === Persist.getActiveProjectId()), 'and the address names the project it moved to');
  await settled(desk.page, 30000);
  const names = await desk.page.evaluate(() => Persist.listProjects().map((p) => p.name));
  check(['Thesis', 'Notes', 'Scratch'].every((n) => names.includes(n)), `every project comes down (${names.join(', ')})`);
  heads = await serverHeads(desk.page);
  check(Array.isArray(heads) && !heads.includes(deskEmpty), 'and the device’s own empty project never went up');
  await openProject(desk.page, ids.main);
  const deskText = await desk.page.evaluate(() => Persist.getFileText(Persist.getActiveFileId()));
  check(deskText.startsWith('% offline edit'), 'with the edit made offline on the first device');

  // ── home stays true: what another device makes appears, with no reload ───
  await goHome(page);
  await settled(page, 30000);
  const before = (await homeRows(page)).length;
  const fromDesk = await desk.page.evaluate(() => Persist.createProject('From the desk'));
  check((await desk.page.evaluate(() => Persist.confirmSynced())).ok, 'a project made on the second device reaches the cloud');
  await page.evaluate(() => { window.__sameDocument = true; });
  await openMenu(page, '#btn-sync');
  await (await menuItem(page, 'Sync now')).click();
  const appeared = await until(page, (pid) => !!document.querySelector('.home-row[data-pid="' + pid + '"]') && window.__sameDocument === true, fromDesk, 20000);
  check(appeared && (await homeRows(page)).length === before + 1, 'and appears on the first device’s home at its next round, in the same page: nothing was reloaded');

  // ── a link to a project that is in the account but not in this browser yet ──
  const linked = await desk.page.evaluate(() => Persist.createProject('Linked'));
  await desk.page.evaluate(() => Persist.confirmSynced());
  const link = await page.evaluate((id) => new URL(Routes.editUrl(id), location.href).href, linked);
  await page.goto(link, { waitUntil: 'domcontentloaded' });
  const arrived = await eventually(page, (id) => !!window.CurrentEditor && !!window.Persist && !!window.Frame && window.Frame.isMounted()
    && Persist.getActiveProjectId() === id && Routes.projectOf(location) === id, linked, 30000);
  check(arrived, 'its address, opened here before sync has brought it: home waits for the round that does, then opens it');
  await afterNavigation(page);
  const afterLink = await page.evaluate(() => Persist.projects().map((p) => p.name));
  check(afterLink.length === before + 2 && afterLink.filter((nm) => nm === 'Untitled project').length === 0,
    `and no other project was opened or made on the way (${afterLink.join(', ')})`);

  // ── deleting from home: the cloud's copy goes too ────────────────────────
  await goHome(page);
  await page.click('.home-row[data-pid="' + linked + '"] .home-row__more');
  await page.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  await (await menuItem(page, 'Delete…')).click();
  await page.waitForSelector('dialog[open] [data-action="yes"]', { timeout: 5000 });
  await page.click('dialog[open] [data-action="yes"]');
  check(await until(page, (pid) => !document.querySelector('.home-row[data-pid="' + pid + '"]'), linked, 5000), 'Delete in a row’s menu takes the project off home');
  check((await page.evaluate(() => Persist.confirmSynced())).ok, 'the deletion syncs');
  heads = await serverHeads(page);
  check(Array.isArray(heads) && !heads.includes(linked) && heads.includes(fromDesk), `and the cloud's copy is gone (${JSON.stringify(heads)})`);

  // ── its address afterwards: home says so, and opens nothing else ─────────
  await page.goto(link, { waitUntil: 'domcontentloaded' });
  const told = await eventually(page, () => !!window.Home && !document.getElementById('home-waiting').hidden
    && document.getElementById('home-waiting').textContent === 'That project isn’t in this browser.', null, 30000);
  const whereNow = await page.evaluate(() => ({ home: Routes.pageOf(location) === 'home', search: location.search, n: Persist.projects().length }));
  check(told && whereNow.home && whereNow.search === '' && whereNow.n === before + 1,
    `the address of a deleted project leads home, which says it is not here, and nothing is opened or made in its place (${JSON.stringify(whereNow)})`);
  // The second device hears of the deletion at its next round, without a word (it is not on that project).
  await desk.page.evaluate(() => Persist.confirmSynced());
  check(await until(desk.page, (pid) => !Persist.projects().some((p) => p.id === pid), linked, 15000), 'the second device loses it too at its next round');
  await openProject(page, ids.main);

  // ── the same lines on both: marked, reviewed, never interrupting ─────────
  await page.setOfflineMode(true);
  await until(page, () => Persist.syncSummary().state === 'offline', null, 10000);
  await typeAtStart(page, 'L ');
  await typeAtStart(desk.page, 'D ');
  const pushed = await desk.page.evaluate(() => Persist.confirmSynced());
  check(pushed && pushed.ok, 'the second device’s edit reaches the cloud first');
  await page.setOfflineMode(false);
  const differs = await until(page, () => Persist.syncSummary().state === 'differs', null, 30000);
  check(differs && (await cloud(page)) === 'differs', 'the first device comes back to the same lines changed: the cloud turns to review');
  check(!(await page.$('.jar-prompt-dialog')), 'and nothing interrupts');
  const seg = await page.evaluate(() => {
    const s = document.querySelector('.jar-strip__seg--sync');
    return s ? s.textContent.trim() : null;
  });
  check(seg === '1 file to review', `the strip says what needs you (${seg})`);
  const marked = await page.evaluate(() => /explorer-file-item/.test((document.getElementById('sync-differs-marks') || {}).textContent || ''));
  check(marked, 'the explorer marks the file');
  await page.click('.jar-strip__seg--sync');
  const opened = await until(page, () => !!document.querySelector('.review__file'), null, 5000);
  check(opened, 'clicking the strip opens Review differences');
  const review = await page.evaluate(() => ({
    path: (document.querySelector('.review__path') || {}).textContent,
    theirs: [...document.querySelectorAll('.review-diff__line.is-theirs')].map((l) => l.textContent),
    mine: [...document.querySelectorAll('.review-diff__line.is-mine')].map((l) => l.textContent),
  }));
  check(review.path === 'main.bel' && review.theirs.some((t) => /D %/.test(t)) && review.mine.some((t) => /L %/.test(t)),
    `it shows the file with both versions of the line (${JSON.stringify(review)})`);
  await shootBoth(page, 'review-differences');
  await page.click('.review__file [data-action="mine"]');
  const resolved = await until(page, () => Persist.listConflicts().length === 0 && !document.querySelector('.review__file'), null, 5000);
  check(resolved, 'Keep mine settles it, and the window closes with nothing left');
  check((await page.evaluate(() => Persist.getFileText(Persist.getActiveFileId()))).startsWith('L '), 'the open editor keeps mine');
  check(await settled(page, 30000), 'and it syncs');
  await desk.page.evaluate(() => Persist.confirmSynced());
  const deskNow = await until(desk.page, () => Persist.getFileText(Persist.getActiveFileId()).startsWith('L '), null, 15000);
  check(deskNow, 'the other device gets the version that was kept');

  // ── signing out: quiet when everything is in the cloud ───────────────────
  await openMenu(page, '#btn-account');
  const out = await menuItem(page, 'Sign out');
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), out.click()]);
  await afterHome(page);
  await until(page, () => document.getElementById('home').dataset.mode === 'first', null, 10000);
  const after = await page.evaluate(() => ({
    home: Routes.pageOf(location) === 'home',
    account: Persist.getAccount(),
    names: Persist.projects().map((p) => p.name),
    stored: Object.keys(localStorage).filter((k) => k.startsWith('beljar/p/')).length,
    rows: document.querySelectorAll('#home .home-row:not(.home-row--empty)').length,
    empty: (document.querySelector('#home .home-row--empty .home-row__name') || {}).textContent || '',
    says: document.getElementById('home').dataset.mode + (document.getElementById('home-projects-section').hidden ? '' : ' and a list'),
  }));
  check(after.home && after.account === null, `signed out without a question, and on home (${JSON.stringify(after)})`);
  check(after.names.length === 0 && after.stored === 0,
    `the account's projects left this browser, and nothing was made in their place (${JSON.stringify(after)})`);
  check(after.rows === 0 && after.says === 'first and a list' && after.empty === 'No projects', `home has nothing listed again: the ways to start, and a list that says it is empty (${after.says}, ${after.empty})`);
  const meAfter = await page.evaluate(async () => (await (await fetch('/api/auth/me')).json()).user);
  check(meAfter === null, 'the session is over on the server too');
  const signInShown = await until(page, () => {
    const b = document.getElementById('btn-account');
    const svg = b && b.querySelector('svg');
    const r = svg ? svg.getBoundingClientRect() : null;
    return !!b && !b.hidden && b.getAttribute('aria-label') === 'Sign in' && !!r && r.width > 0 && getComputedStyle(b).display !== 'none';
  }, null, 10000);
  check(signInShown, 'signed out, home shows the Sign in button again, its icon drawn');
  await wait(3000);
  check(await page.evaluate(() => !Hint.isVisible('sign-in') && Settings.get('hintSeenSignIn') === true),
    'and the box under it, seen once, does not come back');
  await shootBoth(page, 'home-after-sign-out');

  // ── signing out with work not in the cloud: the one question ─────────────
  await desk.page.setOfflineMode(true);
  await until(desk.page, () => Persist.syncSummary().state === 'offline', null, 10000);
  await typeAtStart(desk.page, 'offline ');
  await openMenu(desk.page, '#btn-account');
  await (await menuItem(desk.page, 'Sign out')).click();
  const asked = await until(desk.page, () => /Not everything is in the cloud yet/.test((document.querySelector('.jar-prompt-dialog') || {}).textContent || ''), null, 15000);
  check(asked, 'offline with changes not in the cloud, signing out asks');
  await shootBoth(desk.page, 'sign-out-unsynced');
  await desk.page.click('.jar-prompt-dialog [data-action="stay"]');
  await wait(500);
  const stayed = await desk.page.evaluate(() => ({ user: !!Account.user(), has: Persist.listProjects().some((p) => p.name === 'Thesis') }));
  check(stayed.user && stayed.has, 'Stay signed in keeps everything as it was');
  await desk.page.setOfflineMode(false);
  check(await settled(desk.page, 30000), 'and once online it syncs');

  // ── Settings > Account: how sync behaves, and a Reset like every panel ────
  await desk.page.evaluate(() => SettingsUI.open('account'));
  await wait(500);
  const acct = await desk.page.evaluate(() => {
    const panel = document.querySelector('.jar-settings__panel[data-category="account"]');
    if (!panel || panel.hidden) return null;
    return {
      reset: !!panel.querySelector('.jar-settings__panel-head .jar-settings__reset-link'),
      heads: [...panel.querySelectorAll('.jar-settings__section-head')].map((h) => h.textContent),
      labels: [...panel.querySelectorAll('.jar-dialog__setting-label')].map((l) => l.textContent),
    };
  });
  check(!!acct && acct.reset, `the Account panel has a Reset in its head, like every other (${JSON.stringify(acct)})`);
  const LABELS = ['Sync settings', 'Changed in two places', 'Where edits overlap', 'Back online', 'Say when you go offline', 'Projects in this browser'];
  check(!!acct && acct.heads.join() === 'Sync,Offline,Signing out,Devices,Your data' && LABELS.every((l) => acct.labels.includes(l)),
    `and says how sync behaves (changed in two places, offline, signing out), then where you are signed in and your data (${acct && acct.heads.join(', ')})`);
  const fits = await desk.page.evaluate(() => [...document.querySelectorAll('.jar-settings__panel[data-category="account"] .jar-dropdown__trigger')]
    .filter((t) => t.scrollWidth > t.clientWidth + 1).map((t) => t.textContent));
  check(fits.length === 0, `every choice fits its control (${fits.join(' | ')})`);
  await shootBoth(desk.page, 'settings-account');
  await desk.page.evaluate(() => { const b = document.querySelector('.jar-settings__panel[data-category="account"] .jar-settings__panel-body'); b.scrollTop = b.scrollHeight; });
  await wait(200);
  await shootBoth(desk.page, 'settings-account-lower');
  await desk.page.evaluate(() => { document.querySelector('.jar-settings__panel[data-category="account"] .jar-settings__panel-body').scrollTop = 0; });
  // "Where edits overlap" belongs to merging: asking about every file, it goes.
  const overlapShown = () => desk.page.evaluate(() => {
    const g = document.querySelector('.jar-settings__panel[data-category="account"] .jar-settings__substyle');
    return !!g && !g.hidden && g.getBoundingClientRect().height > 0;
  });
  check(await overlapShown(), 'merging, "Where edits overlap" is nested under it');
  await pickSetting(desk.page, 'Changed in two places', 'ask');
  check(!(await overlapShown()) && (await desk.page.evaluate(() => Settings.get('syncBothChanged'))) === 'ask', 'Ask me: the overlap row goes, nothing left to choose there');
  await desk.page.evaluate(() => {
    Settings.set('syncOverlap', 'mine');
    Settings.set('syncReconnect', 'ask');
    Settings.set('syncNotices', false);
    Settings.set('signOutKeep', 'keep');
  });
  await desk.page.click('.jar-settings__panel[data-category="account"] .jar-settings__reset-link');
  await wait(300);
  const afterReset = await desk.page.evaluate(() => ['syncBothChanged', 'syncOverlap', 'syncReconnect', 'syncNotices', 'signOutKeep', 'syncSettings'].map((id) => Settings.get(id)));
  check(JSON.stringify(afterReset) === '["merge","ask","upload",true,"remove",true]', `Reset puts every one back (${JSON.stringify(afterReset)})`);
  check(await overlapShown(), 'and the overlap row with them');
  await desk.page.keyboard.press('Escape');
  await wait(400);

  // ── "Say when you go offline" off: the cloud says it, the strip does not ──
  // What is said from now on, not what an earlier message left in the strip.
  await desk.page.evaluate(() => {
    Settings.set('syncNotices', false);
    window.__said = [];
    const strip = window.StatusStrip;
    const said = strip.setMessage;
    strip.setMessage = function (text, ...rest) {
      window.__said.push(String(text));
      return said.call(this, text, ...rest);
    };
  });
  await desk.page.setOfflineMode(true);
  await until(desk.page, () => Persist.syncSummary().state === 'offline', null, 10000);
  await wait(300);
  const quietStrip = await desk.page.evaluate(() => !document.querySelector('.jar-strip__seg--sync'));
  check(quietStrip && (await cloud(desk.page)) === 'offline', 'notices off: offline shows on the cloud, not in the strip');
  await desk.page.setOfflineMode(false);
  check(await settled(desk.page, 30000), 'back online, it syncs');
  await wait(1500);
  check(await desk.page.evaluate(() => !window.__said.some((t) => /Back online/.test(t))), 'and nothing says "Back online" in passing');
  await desk.page.evaluate(() => Settings.set('syncNotices', true));

  // ── "Back online: Ask me first": held, reviewed, the cloud's taken ──
  await desk.page.evaluate(() => Settings.set('syncReconnect', 'ask'));
  const cloudText = await desk.page.evaluate(() => Persist.getFileText(Persist.getActiveFileId()));
  await desk.page.setOfflineMode(true);
  await until(desk.page, () => Persist.syncSummary().state === 'offline', null, 10000);
  check(await typeAtStart(desk.page, 'HELD '), 'an edit made offline');
  await desk.page.setOfflineMode(false);
  const heldNow = await until(desk.page, () => Persist.syncSummary().state === 'held', null, 15000);
  check(heldNow && (await cloud(desk.page)) === 'differs', `back online, it waits: held, and the cloud shows its alert (${await state(desk.page)})`);
  const waiting = await desk.page.evaluate(async () => (await Persist.offlineChanges()).map((p) => p.name + ':' + p.files.map((f) => f.change).join('+')));
  check(waiting.length === 1 && /^Thesis:edited$/.test(waiting[0]), `and nothing went up (${waiting.join(', ')})`);
  // The strip draws on its own beat, after the cloud.
  const stripSays = () => { const s = document.querySelector('.jar-strip__seg--sync'); return s ? s.textContent.trim() : null; };
  await until(desk.page, (f) => (0, eval)(f)() === 'Changes made offline', stripSays.toString(), 5000);
  const heldSeg = await desk.page.evaluate(stripSays);
  check(heldSeg === 'Changes made offline', `the strip says what waits (${heldSeg})`);
  await desk.page.click('.jar-strip__seg--sync');
  const openedOffline = await until(desk.page, () => !!document.querySelector('.review__file .review__project'), null, 10000);
  check(openedOffline, 'clicking it opens Changes made offline');
  const offlineView = await desk.page.evaluate(() => ({
    project: (document.querySelector('.review__project') || {}).textContent,
    changes: (document.querySelector('.review__changes') || {}).textContent,
    mine: [...document.querySelectorAll('.review-diff__line.is-mine')].map((l) => l.textContent),
    buttons: [...document.querySelectorAll('.review button')].map((b) => b.textContent.trim()),
  }));
  check(offlineView.project === 'Thesis' && offlineView.changes === '1 edited' && offlineView.mine.some((t) => /HELD/.test(t))
    && offlineView.buttons.includes('Use the cloud’s') && offlineView.buttons.includes('Upload'),
    `it lists the project and what changed, with the diff, then Use the cloud’s and Upload (${JSON.stringify(offlineView)})`);
  await shootBoth(desk.page, 'review-offline');
  await desk.page.click('.review__file [data-action="cloud"]');
  const reverted = await until(desk.page, (t) => Persist.getFileText(Persist.getActiveFileId()) === t && !document.querySelector('.review__file'), cloudText, 15000);
  check(reverted, 'Use the cloud’s: the open file is the cloud’s again, and the window closes with nothing left');
  check(await settled(desk.page, 30000), `and sync goes on (${await state(desk.page)})`);

  await desk.page.setOfflineMode(true);
  await until(desk.page, () => Persist.syncSummary().state === 'offline', null, 10000);
  check(await typeAtStart(desk.page, 'KEPT '), 'another edit made offline');
  await desk.page.setOfflineMode(false);
  await until(desk.page, () => Persist.syncSummary().state === 'held', null, 15000);
  await desk.page.reload({ waitUntil: 'domcontentloaded' });
  await afterNavigation(desk.page);
  check(await until(desk.page, () => Persist.syncSummary().state === 'held', null, 15000), 'a reload keeps it waiting: nothing goes up behind the person’s back');
  await openMenu(desk.page, '#btn-sync');
  const heldMenu = await desk.page.evaluate(() => ({
    title: (document.querySelector('.menu-status-title') || {}).textContent,
    items: [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.trim()),
  }));
  check(heldMenu.title === 'Changes made offline' && heldMenu.items.join() === 'Review changes made offline',
    `the cloud's popover says so and offers the review, and only that (${JSON.stringify(heldMenu)})`);
  await shootBoth(desk.page, 'sync-held-popover');
  await (await menuItem(desk.page, 'Review changes made offline')).click();
  await until(desk.page, () => !!document.querySelector('.review [data-action="upload"]'), null, 10000);
  await desk.page.click('.review [data-action="upload"]');
  const uploaded = await until(desk.page, () => Persist.syncSummary().state === 'synced' && !document.querySelector('.review__file'), null, 30000);
  check(uploaded, `Upload: the window closes and it syncs (${await state(desk.page)})`);
  const inCloud = await desk.page.evaluate(async () => {
    const fid = Persist.getActiveFileId();
    return ((await Persist.cloudSide(Persist.getActiveProjectId(), [fid])).texts[fid] || '').slice(0, 5);
  });
  check(inCloud === 'KEPT ', `and the cloud has the edit (${inCloud})`);
  await desk.page.evaluate(() => Settings.set('syncReconnect', 'upload'));

  // ── "Signing out: Keep in this browser": nothing leaves, nothing is asked ──
  await desk.page.evaluate(() => Settings.set('signOutKeep', 'keep'));
  await openMenu(desk.page, '#btn-account');
  const outKeep = await menuItem(desk.page, 'Sign out');
  await Promise.all([desk.page.waitForNavigation({ waitUntil: 'domcontentloaded' }), outKeep.click()]);
  await afterHome(desk.page);
  const keptView = await desk.page.evaluate(() => ({ account: Persist.getAccount(), names: Persist.projects().map((p) => p.name) }));
  const keptRows = await homeRows(desk.page);
  check(keptView.account === null && ['Thesis', 'Notes', 'Scratch'].every((nm) => keptView.names.includes(nm) && keptRows.includes(nm)),
    `signed out keeping them: no question, and home lists them still (${keptRows.join(', ')})`);
  check((await cloud(desk.page)) === 'hidden', 'signed out, no cloud');
  check(await openFromHome(desk.page, 'Thesis'), 'a kept project opens');
  check(await typeAtStart(desk.page, 'SIGNED OUT '), 'and can be worked on signed out');
  const keptPid = await desk.page.evaluate(() => Persist.getActiveProjectId());
  check(await signInFromEditor(desk.page), 'signing in again, from the editor');
  check((await desk.page.evaluate(() => Persist.getActiveProjectId())) === keptPid, 'comes back to the project it was on');
  check(await settled(desk.page, 30000), `it settles (${await state(desk.page)})`);
  const reachedCloud = await desk.page.evaluate(async () => {
    const fid = Persist.getActiveFileId();
    return ((await Persist.cloudSide(Persist.getActiveProjectId(), [fid])).texts[fid] || '').slice(0, 11);
  });
  check(reachedCloud === 'SIGNED OUT ', `and what was done signed out reaches the cloud (${reachedCloud})`);
  await desk.page.evaluate(() => Settings.set('signOutKeep', 'remove'));

  // ── declining at GitHub: the callback lands on /?signin=failed&why=denied ──
  const kiosk = await deviceOpen('kiosk', { home: true });
  await kiosk.page.goto(dev.url + '/?keep=1&signin=failed&why=denied', { waitUntil: 'domcontentloaded' });
  await afterHome(kiosk.page);
  const cancelled = await until(kiosk.page, () => window.__toastsSeen.some((t) => /Sign-in was cancelled/.test(t)), null, 10000);
  check(cancelled, 'a declined sign-in says so');
  const search = await kiosk.page.evaluate(() => location.search);
  check(search === '?keep=1', `and leaves the address without its sign-in query, keeping the rest (${search})`);

  // ── a failed sign-in: a toast, and the reason kept in the notifications ────
  await kiosk.page.goto(dev.url + '/?signin=failed&why=exchange&detail=incorrect_client_credentials', { waitUntil: 'domcontentloaded' });
  await afterHome(kiosk.page);
  const toldFail = await until(kiosk.page, () => window.__toastsSeen.some((t) => /Couldn’t sign in with GitHub/.test(t)), null, 10000);
  check(toldFail, 'a failed sign-in says so in a toast');
  const kept = await kiosk.page.evaluate(() => (window.Notifications.list() || [])
    .filter((r) => r.source === 'account.signin').map((r) => ({ title: r.title, body: r.body })));
  check(kept.length === 1 && /Couldn’t sign in/.test(kept[0].title) && /secret is wrong/.test(kept[0].body) && /incorrect_client_credentials/.test(kept[0].body),
    `and the notifications keep why, in words and as GitHub put it (${JSON.stringify(kept).slice(0, 200)})`);
  const clean = await kiosk.page.evaluate(() => location.search);
  check(clean === '', `the address loses the whole sign-in query, detail included (${clean})`);

  // ── a picture that cannot load: the initial, never an empty circle ────────
  gh.signIn('renamed');
  check(await signInFrom(kiosk.page), 'someone whose picture cannot load signs in');
  const initial = await until(kiosk.page, () => {
    const s = document.querySelector('#btn-account .account-initial');
    return !!s && s.textContent === 'S' && s.getBoundingClientRect().width > 0;
  }, null, 10000);
  check(initial, 'their avatar falls back to their initial');
  await shootBoth(kiosk.page, 'account-initial-fallback');
  gh.signIn('dean');

  }

  // ── the report: a blank project, a few words, sign out, sign in ──────────
  // Someone with nothing in the cloud yet, as on a fresh start.
  gh.signIn('newcomer');
  const fresh = await deviceOpen('fresh');
  check(await signInFromEditor(fresh.page), 'someone with nothing in the cloud signs in on a fresh browser, from the editor');
  const inset = await until(fresh.page, () => {
    const img = document.querySelector('#btn-account img.account-avatar');
    return !!img && img.classList.contains('is-identicon') && img.style.getPropertyValue('--avatar-bg') === 'rgb(240, 240, 240)';
  }, null, 10000);
  check(inset, 'their GitHub identicon is inset on its own background, so the circle cuts none of it');
  await settled(fresh.page, 30000);
  const start = await fresh.page.evaluate(() => ({ n: Persist.listProjects().length, blank: Persist.isBlankProject(Persist.getActiveProjectId()) }));
  check(start.n === 1 && start.blank, `the blank project stays: the account has nothing to come back to (${JSON.stringify(start)})`);
  const GIBBERISH = ['afadsfdsadafdafdafsadffsfdadfafdafafdaf', '', 'dfsafdfda', '', 'fadsf'].join(String.fromCharCode(10));
  check(await typeAtStart(fresh.page, GIBBERISH), 'a few lines of nothing typed into main.bel');
  await fresh.page.keyboard.type('f');
  // (What completion offers is held in Node, tests/test-declares-name.mjs:
  // a popup that never opened here would pass any check made on it.)
  const workPid = await fresh.page.evaluate(() => Persist.getActiveProjectId());
  // Two checks, and room for a loaded machine: run straight after the other
  // probes, one window too tight read as a failure of both.
  const joined2 = await until(fresh.page, (pid) => (Persist.listProjects().find((p) => p.id === pid) || {}).owner !== null, workPid, 20000);
  check(joined2, 'it joins the account at its first character');
  check(await settled(fresh.page, 45000), `and syncs (${await state(fresh.page)})`);
  // What signing out saves (it runs file.save first): the text to come back to.
  await fresh.page.evaluate(() => Commands.run('file.save'));
  await settled(fresh.page, 30000);
  const typed = await fresh.page.evaluate(() => Persist.getFileText(Persist.getActiveFileId()));
  // Anything live on the page may read the project list as files change (the
  // adoption listener did, and made a project FOR THE ACCOUNT as its projects
  // left): with such a reader in place, signing out must still make none.
  await fresh.page.evaluate(() => { Persist.onFileChange(() => Persist.listProjects()); });
  await openMenu(fresh.page, '#btn-account');
  const outFresh = await menuItem(fresh.page, 'Sign out');
  await Promise.all([fresh.page.waitForNavigation({ waitUntil: 'domcontentloaded' }), outFresh.click()]);
  await afterHome(fresh.page);
  const afterOut = await fresh.page.evaluate(() => {
    const metas = Object.keys(localStorage).filter((k) => k.startsWith('beljar/p/') && k.endsWith('/meta'))
      .map((k) => { try { return JSON.parse(localStorage.getItem(k)).data || {}; } catch (_) { return {}; } });
    return { listed: Persist.projects().length, stored: metas.length, owned: metas.filter((m) => m.owner).length };
  });
  check(afterOut.listed === 0 && afterOut.stored === 0 && afterOut.owned === 0,
    `signed out: the account's project left, and none was made on the way out, for the account or for this browser (${JSON.stringify(afterOut)})`);
  check(await signInFrom(fresh.page), 'signing in again, on home');
  const listed = await until(fresh.page, () => document.querySelectorAll('#home .home-row').length === 1, null, 30000);
  check(listed, 'home lists the project again once the first round is back');
  const guessed = await fresh.page.evaluate(() => window.__emptySaid);
  check(guessed.length === 0, `and never said there was nothing here while it was on its way (${guessed.join(' | ').slice(0, 80)})`);
  await settled(fresh.page, 30000);
  const names1 = await homeRows(fresh.page);
  check(await openFromHome(fresh.page, names1[0]), 'it opens');
  const back = await eventually(fresh.page, (t) => !!window.Persist && !!window.CurrentEditor && window.CurrentEditor.getValue() === t, typed, 30000);
  const shows = back ? '' : await fresh.page.evaluate(() => JSON.stringify({ editor: window.CurrentEditor && window.CurrentEditor.getValue().slice(0, 60), stored: Persist.getFileText(Persist.getActiveFileId()).slice(0, 60) })).catch((e) => String(e));
  check(back && (await fresh.page.evaluate(() => Persist.getActiveProjectId())) === workPid,
    `with everything typed in it (${shows || 'yes'}; typed ${JSON.stringify(typed.slice(0, 60))})`);
  await settled(fresh.page, 30000);
  const final = await fresh.page.evaluate(() => Persist.listProjects().map((p) => p.name + (p.owner ? '' : ' (here)')));
  check(final.length === 1, `one project, and no blank placeholder left beside it (${final.join(', ')})`);
  const cloudHeads = await serverHeads(fresh.page);
  check(Array.isArray(cloudHeads) && cloudHeads.length === 1, `the account has that one project in the cloud, no ghost (${JSON.stringify(cloudHeads)})`);
  // ── two tabs, and one signs out: the other follows, and nothing is said ──
  // The first tab is on the account's project; a second tab of the same
  // browser is on home. Signing out in the editor takes both home, signed out.
  const second = await fresh.ctx.newPage();
  await second.setViewport({ width: 1200, height: 900 });
  second.on('pageerror', (e) => errors.push(`fresh, second tab: ${e && e.message || e}`));
  await second.goto(fresh.page.url(), { waitUntil: 'domcontentloaded' });
  await afterNavigation(second);
  await settled(second, 30000);
  await fresh.page.bringToFront();
  await goHome(fresh.page);
  await second.bringToFront();
  await openMenu(second, '#btn-account');
  const outSecond = await menuItem(second, 'Sign out');
  await Promise.all([second.waitForNavigation({ waitUntil: 'domcontentloaded' }), outSecond.click()]);
  await afterHome(second);
  const followed = await until(fresh.page, () => {
    const b = document.getElementById('btn-account');
    return !Account.user() && b.getAttribute('aria-label') === 'Sign in' && !document.querySelectorAll('#home .home-row:not(.home-row--empty)').length && document.getElementById('btn-sync').hidden;
  }, null, 20000);
  check(followed, 'signed out in one tab, the tab on home follows: no avatar, no cloud, no projects, the way back in');
  // And an editor left open on the account's project, while another tab signs out.
  gh.signIn('newcomer');
  await second.bringToFront();
  check(await signInFrom(second), 'signed in again, on home');
  await until(second, () => document.querySelectorAll('#home .home-row').length === 1, null, 30000);
  await fresh.page.bringToFront();
  await until(fresh.page, () => !!Account.user() && document.querySelectorAll('#home .home-row').length === 1, null, 30000);
  check(await fresh.page.evaluate(() => !!Account.user()), 'signed in in one tab, the other is signed in too');
  check(await openFromHome(fresh.page, (await homeRows(fresh.page))[0]), 'that tab opens the project');
  // Every dialog this editor opens from here on, told to the probe as it opens
  // (the page is about to leave: nothing kept in it could be read afterwards).
  const dialogs = [];
  await fresh.page.exposeFunction('__probeDialog', (text) => { dialogs.push(text); });
  await fresh.page.evaluate(() => {
    new MutationObserver(() => {
      for (const d of document.querySelectorAll('dialog[open]')) window.__probeDialog(d.textContent);
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  });
  await settled(fresh.page, 30000);
  await second.bringToFront();
  await openMenu(second, '#btn-account');
  const outHome = await menuItem(second, 'Sign out');
  await Promise.all([second.waitForNavigation({ waitUntil: 'domcontentloaded' }), outHome.click()]);
  await afterHome(second);
  const wentHome = await eventually(fresh.page, () => !!window.Home && !window.CurrentEditor && Routes.pageOf(location) === 'home', null, 20000);
  check(wentHome, 'an editor on the account’s project goes home when another tab signs out');
  await afterHome(fresh.page);
  const quiet = await fresh.page.evaluate(() => ({
    stored: Object.keys(localStorage).filter((k) => k.startsWith('beljar/p/')).length,
    note: document.getElementById('home-waiting').hidden ? '' : document.getElementById('home-waiting').textContent,
    toasts: window.__toastsSeen,
  }));
  check(quiet.stored === 0 && !quiet.note && quiet.toasts.length === 0 && dialogs.length === 0,
    `and nothing is said about a deleted or missing project, and nothing is made (${JSON.stringify(quiet)}; dialogs: ${dialogs.join(' | ').slice(0, 160)})`);
  await second.close();
  gh.signIn('dean');

  // ── a deployed site whose server cannot be asked: shown, explained, retried ──
  const lost = await deviceOpen('blocked-editor', { deployed: true, blockMe: true });
  check(await until(lost.page, () => {
    const b = document.getElementById('btn-account');
    return !!b && !b.hidden && b.classList.contains('is-unreachable');
  }, null, 15000), 'a deployed editor that cannot ask its server shows the account button, marked');
  const blocked = await deviceOpen('blocked', { deployed: true, blockMe: true, home: true });
  const flagged = await until(blocked.page, () => {
    const b = document.getElementById('btn-account');
    const svg = b && b.querySelector('svg');
    return !!b && !b.hidden && b.classList.contains('is-unreachable') && !!svg && svg.getBoundingClientRect().width > 0;
  }, null, 15000);
  check(flagged, 'a deployed site that cannot ask its server keeps the account button, marked, never hidden');
  await openMenu(blocked.page, '#btn-account');
  const why = await blocked.page.evaluate(() => ({
    title: (document.querySelector('.menu-status-title') || {}).textContent,
    detail: (document.querySelector('.menu-status-detail') || {}).textContent,
    items: [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.trim()),
  }));
  check(why.title === 'Can’t reach BelJar’s server' && /extension/.test(why.detail || '') && why.items.join() === 'Try again',
    `its popover says why, and offers Try again (${JSON.stringify(why)})`);
  await shootBoth(blocked.page, 'account-unreachable');
  const noted = await blocked.page.evaluate(() => (window.Notifications.list() || []).filter((r) => r.source === 'account.reach').length);
  check(noted === 1, 'and the notifications keep the reason');
  blocked.page.__blockMe = false;
  await (await menuItem(blocked.page, 'Try again')).click();
  const reached = await until(blocked.page, () => {
    const b = document.getElementById('btn-account');
    return !b.classList.contains('is-unreachable') && b.getAttribute('aria-label') === 'Sign in';
  }, null, 10000);
  check(reached, 'Try again, once the server can be asked: the ordinary Sign in');

  check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`);
} catch (e) {
  crash = e;
}
check(!crash, 'the probe ran to completion' + (crash ? ': ' + (crash.stack || crash) : ''));
if (errors.length) console.log('  page errors:\n    ' + errors.slice(0, 8).join('\n    '));
await browser.close();
dev.stop();
gh.close();
if (fails.length) {
  console.log(`\nFAILED (${fails.length}):`);
  for (const f of fails) console.log(' - ' + f);
  process.exit(1);
}
console.log(`\nprobe-account: ALL OK  (${ran} checks)`);
