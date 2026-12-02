// Home and the editor as two pages, in real Chrome (plan v6 phase 01, docs/PERSIST.md §5.11).
//
// A static server, as Live Server is: no account here (probe-account has the
// signed-in half). What this holds: home lists what the browser has and makes
// nothing; New project, rename, download and delete work from a row; the whole
// way from opening the site to typing in the editor needs no pointer; the
// editor's address names its project, so two tabs on two projects each survive
// a reload; an address that names a project this browser lacks goes home and
// touches nothing; and home starts no Beluga worker.
//   node scripts/probes/probe-home.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { openProbe } from '../probe-harness.mjs';

const homeReady = () => window.Persist && window.Home && window.Frame && window.Frame.isMounted();
const editorReady = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
const port = 8877;
const { page, browser, outDir, check, finish, wait } = await openProbe({
  port, page: 'index.html', scale: 1, settle: 600, waitFor: homeReady,
});
const BASE = `http://localhost:${port}`;
const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'beljar-home-'));

const until = (p, fn, arg, ms = 15000) => p.waitForFunction(fn, { timeout: ms, polling: 100 }, arg).then(() => true, () => false);
const rows = (p) => p.evaluate(() => [...document.querySelectorAll('#home .home-row')].map((r) => ({
  pid: r.dataset.pid,
  name: r.querySelector('.home-row__name').textContent,
  when: r.querySelector('.home-row__when').textContent,
  href: r.querySelector('.home-row__open').getAttribute('href'),
})));
const projectKeys = (p) => p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('beljar/p/')).length);
async function shootBoth(name) {
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => {
      Settings.set('theme', t);
      window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } }));
    }, theme);
    await wait(300);
    await page.screenshot({ path: path.join(outDir, `home-${name}-${theme}.png`) });
  }
}
/** Read the stored (uncompressed or deflated) entries of a zip: names and texts. */
function unzip(buf) {
  const out = {};
  for (let i = 0; i + 30 <= buf.length;) {
    if (buf.readUInt32LE(i) !== 0x04034b50) break;
    const method = buf.readUInt16LE(i + 8);
    const size = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extraLen = buf.readUInt16LE(i + 28);
    const name = buf.slice(i + 30, i + 30 + nameLen).toString('utf8');
    const data = buf.slice(i + 30 + nameLen + extraLen, i + 30 + nameLen + extraLen + size);
    out[name] = method === 8 ? zlib.inflateRawSync(data).toString('utf8') : data.toString('utf8');
    i += 30 + nameLen + extraLen + size;
  }
  return out;
}

let crash = null;
try {
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });

  // ── a new browser: nothing listed, and nothing made ───────────────────────
  // (It says it is empty once it knows nobody is signed in: here, no server to ask.)
  await until(page, () => document.getElementById('home').dataset.mode === 'first' && document.activeElement && document.activeElement.dataset.action === 'new');
  const fresh = await page.evaluate(() => ({
    mode: document.getElementById('home').dataset.mode,
    rows: document.querySelectorAll('#home .home-row').length,
    mark: [(document.querySelector('header .home-brand__name') || {}).textContent, !!document.querySelector('header .home-brand svg'), !!document.getElementById('home-mark')].join(),
    strip: document.querySelector('header').textContent.replace(/\s+/g, ''),
    ways: [...document.querySelectorAll('#home-actions .home-tile__label')].map((b) => b.textContent),
    inARow: new Set([...document.querySelectorAll('#home-actions .home-tile')].map((t) => Math.round(t.getBoundingClientRect().top))).size === 1,
    empty: (document.querySelector('#home .home-row--empty .home-row__name') || {}).textContent || '',
    dated: !!document.querySelector('#home .home-row--empty .home-row__when'),
    italic: document.querySelector('#home .home-row--empty .home-row__name') ? getComputedStyle(document.querySelector('#home .home-row--empty .home-row__name')).fontStyle : '',
    section: getComputedStyle(document.getElementById('home-projects-section')).display,
    focus: document.activeElement && document.activeElement.dataset.action,
    ring: (() => {
      const look = (n) => { const c = getComputedStyle(n); return [c.boxShadow, c.outlineStyle, c.backgroundColor].join(' / '); };
      const other = [...document.querySelectorAll('#home-actions .home-tile')].find((t) => t !== document.activeElement);
      return look(document.activeElement) === look(other) ? 'as its neighbours' : look(document.activeElement) + ' vs ' + look(other);
    })(),
    signin: !!(window.Hint && Hint.isVisible('sign-in')),
    account: document.getElementById('btn-account').dataset.state || 'checking',
    links: [...document.querySelectorAll('#home-links .home-link')].map((a) => a.textContent.trim() + ':' + a.target).join(),
  }));
  check(fresh.mode === 'first' && fresh.rows === 1 && fresh.empty === 'No projects' && !fresh.dated && fresh.italic === 'italic' && fresh.section !== 'none' && fresh.mark === 'BelJar,true,false' && fresh.strip === 'BelJarProjectsLibrary',
    `a new browser gets the mark, the name and the two pages (Projects, Library) in the strip, no wordmark in the column, and an empty list that says so (${JSON.stringify(fresh)})`);
  check(fresh.ways.join() === 'New project,Import folder,Browse the library' && fresh.inARow,
    `and the three ways to start, side by side (${fresh.ways.join(', ')})`);
  check(fresh.focus === 'new' && fresh.ring === 'as its neighbours', `New project has the focus, drawn as the other tiles are until a key is pressed (${fresh.ring})`);
  check(fresh.links === 'Beluga:_blank,Email me:,GitHub:_blank,Privacy:',
    `with where to read more, each other site in a tab of its own, and what BelJar keeps in this one (${fresh.links})`);
  // Home looks again as time passes and as storage moves (its timers, a sync
  // round, another tab). What it says has not changed, so nothing is replaced:
  // the button that has the focus is the same node, and Enter still works.
  await page.evaluate(() => { window.__focused = document.activeElement; });
  await until(page, () => performance.now() > 5200, null, 9000);
  check(await page.evaluate(() => document.activeElement === window.__focused && window.__focused.isConnected),
    'looked at again and again, a list that says the same is not drawn again: the focus stays on the same button');
  check((await projectKeys(page)) === 0, 'and home made no project to fill itself');
  check(!fresh.signin && (fresh.account === 'none' || fresh.account === 'checking'),
    `with no server here, nothing offers to sign in: the account button says there are no accounts here (${fresh.account})`);
  const workers = () => browser.targets().filter((t) => /worker/.test(t.type())).length;
  // The editor's scripts may be FETCHED ahead (a prefetch link: js/home/preload-editor.mjs).
  // None of them may be loaded as a script here, and the Beluga runtime not at all.
  const runtime = await page.evaluate(() => ({
    run: [...document.scripts].map((el) => el.src).filter((n) => /beluga_web|editor-cm\.bundle|shell\.js|beluga-client/.test(n)),
    loaded: performance.getEntriesByType('resource').filter((r) => /editor-cm\.bundle|shell\.js|beluga-client/.test(r.name) && r.initiatorType !== 'link').map((r) => r.name + ' by ' + r.initiatorType),
    beluga: performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /beluga_web|beluga-worker/.test(n)),
    globals: ['BelugaClient', 'CurrentEditor', 'BelEditor', 'HarpoonEngine', 'App'].filter((k) => k in window),
  }));
  check(workers() === 0 && runtime.run.length === 0 && runtime.loaded.length === 0 && runtime.beluga.length === 0 && runtime.globals.length === 0,
    `home starts no worker, runs nothing of the editor, and does not touch the Beluga runtime (${JSON.stringify(runtime)})`);
  await shootBoth('empty');

  // ── the first project, by keyboard: Enter, a name, Enter, typing ──────────
  await page.keyboard.press('Enter');
  check(await until(page, () => !!document.querySelector('dialog[open] .jar-name-prompt__input')), 'Enter on New project asks for a name');
  await page.keyboard.type('Thesis');
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.keyboard.press('Enter')]);
  await page.waitForFunction(editorReady, { timeout: 60000 });
  const made = await page.evaluate(() => ({
    path: location.pathname, p: new URLSearchParams(location.search).get('p'),
    pid: Persist.getActiveProjectId(), name: Persist.getProjectName(), header: document.getElementById('header-context-name').textContent,
  }));
  check(/\/edit\.html$/.test(made.path) && made.p === made.pid && made.name === 'Thesis' && made.header === 'Thesis',
    `it opens in the editor, at an address that names it (${JSON.stringify(made)})`);
  await page.waitForSelector('.cm-content');
  await wait(600);
  await page.keyboard.type('rec nat : type.');
  const typed = await until(page, () => Persist.getFileText(Persist.getActiveFileId()).startsWith('rec nat'), null, 8000);
  check(typed, 'and typing lands in it, with no pointer used since the site opened');

  // ── Home goes home (its own button since the header redesign; the brand reloads, UI §0) ──
  const brand = await page.evaluate(() => { const a = document.getElementById('btn-go-home'); return a && { tag: a.tagName, tip: a.getAttribute('data-tooltip'), brandTip: (document.getElementById('btn-brand') || {}).dataset.tooltip }; });
  check(!!brand && brand.tag === 'BUTTON' && brand.tip === 'Home' && brand.brandTip === 'Reload', `the editor's header has Home, and its brand reloads (${JSON.stringify(brand)})`);
  check(!(await page.$('#btn-github')) && (await page.$eval('#btn-account', (b) => !b.hidden && !!b.querySelector('.account-avatar--placeholder'))),
    'its header has no GitHub icon, and the account button with its placeholder (no server here: it says so when opened)');
  // Typed, and gone at once: nothing waits for a save before the page is left.
  await page.keyboard.type(' % last words');
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('#btn-go-home')]);
  await page.waitForFunction(homeReady, { timeout: 30000 });
  let list = await rows(page);
  check(list.length === 1 && list[0].name === 'Thesis' && list[0].when === 'Just now' && list[0].href === 'edit.html?p=' + made.pid,
    `home lists it: its name, when, and a link to its address (${JSON.stringify(list)})`);
  check((await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('home-row__open'))), 'the last project opened has the focus: Enter resumes it');
  check((await page.evaluate(() => Object.keys(localStorage).some((k) => /\/f\//.test(k) && /rec nat : type\. % last words/.test(localStorage.getItem(k))))),
    'what was typed is saved on the way out, to the last character, though the page was left at once');
  // Coming back: one column, every line on the same edges.
  await until(page, () => !document.querySelector('.home-row[data-opening]'), null, 3000); // the transition back has landed
  const col = await page.evaluate(() => {
    const tiles = document.getElementById('home-actions').getBoundingClientRect();
    const row = document.querySelector('#home .home-row');
    const find = document.getElementById('home-find');
    return {
      mode: document.getElementById('home').dataset.mode,
      says: [...row.querySelector('.home-row__open').children].map((c) => c.className).join(' '),
      edges: [Math.round(row.querySelector('.home-row__name').getBoundingClientRect().left - tiles.left), Math.round(tiles.right - row.querySelector('.home-row__when').getBoundingClientRect().right)].join(),
      label: document.getElementById('home-projects-label').textContent,
      find: find.hidden ? null : find.textContent.trim(),
      wash: getComputedStyle(row.querySelector('.home-row__open')).backgroundColor,
    };
  });
  check(col.mode === 'returning' && col.label === 'Projects' && col.says === 'home-row__name home-row__when',
    `with a project, home lists it under the ways to start: its name and when, nothing else (${JSON.stringify(col)})`);
  check(col.edges === '0,0', `one column: the tiles and a row's words start at one edge, and its date ends at the tiles' right (${col.edges})`);
  check(col.find === 'SearchCtrl+K', `beside the heading, Search, with the chord that does the same (${col.find})`);
  check(/rgba\(0, 0, 0, 0\)|transparent/.test(col.wash), `the row with the focus is unmarked until a key is pressed: Enter still opens it (${col.wash})`);
  // ⛔ Home does not run Vim or Emacs. Search stays Ctrl+K when the editor's
  // style would open the palette another way (Emacs: Ctrl+X Ctrl+F).
  const restyled = await page.evaluate(() => {
    const shown = () => (document.querySelector('#home-find kbd') || {}).textContent || '';
    Settings.set('keymapStyle', 'emacs');
    Home.render();
    const out = { live: Commands.liveChord('nav.anywhere') || '', shown: shown() };
    Settings.set('keymapStyle', 'vim');
    Home.render();
    out.vim = shown();
    Settings.set('keymapStyle', 'default');
    Home.render();
    out.back = shown();
    return out;
  });
  check(restyled.live !== 'Ctrl+K' && restyled.shown === 'Ctrl+K' && restyled.vim === 'Ctrl+K' && restyled.back === 'Ctrl+K',
    `Search stays Ctrl+K under Emacs and Vim (${JSON.stringify(restyled)})`);

  // ── more projects: order, the row menu, rename, download, delete ──────────
  const ids = await page.evaluate(() => {
    const notes = Persist.createProject('Notes');
    const scratch = Persist.createProject('Scratch');
    Home.render();
    return { notes, scratch };
  });
  list = await rows(page);
  check(list.length === 3 && list[0].name === 'Thesis', `the last one opened stays first (${list.map((r) => r.name).join(', ')})`);
  await page.focus('#home .home-row__open');
  await page.keyboard.press('ArrowDown');
  const second = await page.evaluate(() => document.activeElement.closest('.home-row').dataset.pid);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const third = await page.evaluate(() => document.activeElement.closest('.home-row').dataset.pid);
  await page.keyboard.press('ArrowUp');
  const back = await page.evaluate(() => document.activeElement.closest('.home-row').dataset.pid);
  check(second === list[1].pid && third === list[2].pid && back === list[1].pid, 'the arrows move through the rows, and stop at the ends');
  const washed = await page.evaluate(() => getComputedStyle(document.activeElement).backgroundColor);
  check(!/rgba\(0, 0, 0, 0\)|transparent/.test(washed), `and once keys are used, the row they are on is marked (${washed})`);
  await page.focus('.home-row[data-pid="' + ids.notes + '"] .home-row__open');
  await page.keyboard.press('F2');
  check(await until(page, () => (document.querySelector('dialog[open] .jar-name-prompt__input') || {}).value === 'Notes'),
    'F2 renames the row in focus, starting from its name');
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  await page.keyboard.type('Lecture notes');
  await page.keyboard.press('Enter');
  check(await until(page, (pid) => (document.querySelector('.home-row[data-pid="' + pid + '"] .home-row__name') || {}).textContent === 'Lecture notes'
    && document.activeElement.closest('.home-row') && document.activeElement.closest('.home-row').dataset.pid === pid, ids.notes),
    'the new name is on the row, and the row keeps the focus');
  // ⛔ A name asked for has the focus the moment its dialog opens, its text selected: a key typed at once is not lost.
  const atOnce = await page.evaluate(() => {
    const focused = [];
    const seen = (e) => focused.push(String(e.target.className || e.target.tagName).split(' ')[0]);
    document.addEventListener('focusin', seen, true);
    NamePrompt.open({ value: 'Draft', ariaLabel: 'Probe' });
    document.removeEventListener('focusin', seen, true);
    const i = document.activeElement;
    const out = { input: !!(i && i.classList.contains('jar-name-prompt__input')), sel: i && i.selectionStart != null ? i.selectionStart + ',' + i.selectionEnd : null, focused: focused.join() };
    document.querySelector('dialog[open] .jar-dialog__close').click();
    return out;
  });
  check(atOnce.input && atOnce.sel === '0,5' && atOnce.focused === 'jar-name-prompt__input',
    `a name asked for has the focus the moment its dialog opens, all of it selected, and nothing else had it on the way: nothing typed at once is lost (${JSON.stringify(atOnce)})`);
  await until(page, () => !document.querySelector('dialog[open]'));

  await page.click('.home-row[data-pid="' + ids.notes + '"] .home-row__name', { button: 'right' });
  const rightClick = await until(page, () => [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.trim()).join() === 'Open,Rename…,Download,Delete…', null, 4000);
  check(rightClick && (await page.evaluate(() => location.pathname.endsWith('index.html') || location.pathname === '/')), 'a right click on a row opens its menu, and opens nothing else');
  await page.keyboard.press('Escape');
  await until(page, () => !document.querySelector('.menu.is-open, .menu[data-open]'), null, 2000);
  await wait(300);
  await page.hover('.home-row[data-pid="' + made.pid + '"]');
  await page.click('.home-row[data-pid="' + made.pid + '"] .home-row__more');
  await page.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  const menu = await page.evaluate(() => [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.trim()));
  check(menu.join() === 'Open,Rename…,Download,Delete…', `a row's menu: Open, Rename, Download, Delete (${menu.join()})`);
  await shootBoth('row-menu');
  for (const it of await page.$$('.menu-item')) {
    if ((await it.evaluate((el) => el.textContent.trim())) === 'Download') { await it.click(); break; }
  }
  let zipPath = null;
  for (let i = 0; i < 50 && !zipPath; i++) {
    await wait(200);
    const f = fs.readdirSync(downloads).find((n) => n.endsWith('.zip'));
    if (f) zipPath = path.join(downloads, f);
  }
  const zip = zipPath ? unzip(fs.readFileSync(zipPath)) : {};
  check(zipPath && path.basename(zipPath) === 'Thesis.zip' && /^rec nat : type\./.test(zip['Thesis/main.bel'] || ''),
    `Download gives the project as a zip, read back: its file with what was typed (${zipPath ? Object.keys(zip).join(', ') : 'no file'})`);

  await page.focus('.home-row[data-pid="' + ids.scratch + '"] .home-row__open');
  await page.keyboard.press('Delete');
  check(await until(page, () => /Delete this project/.test((document.querySelector('dialog[open]') || {}).textContent || '')), 'Delete asks first');
  await shootBoth('delete');
  await page.click('dialog[open] [data-action="yes"]');
  check(await until(page, (pid) => !document.querySelector('.home-row[data-pid="' + pid + '"]') && !Object.keys(localStorage).some((k) => k.includes(pid)), ids.scratch),
    'then the row is gone, and so is every record of the project');
  check(await until(page, () => !document.querySelector('dialog[open]') && !!document.activeElement.closest('.home-row'), null, 4000),
    'and the focus is on a neighbouring row, not lost');

  // ── another tab changes things: home follows without a reload ─────────────
  const other = await browser.newPage();
  await other.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await other.waitForFunction(homeReady, { timeout: 30000 });
  const fromOther = await other.evaluate(() => Persist.createProject('Made elsewhere'));
  check(await until(page, (pid) => !!document.querySelector('.home-row[data-pid="' + pid + '"]'), fromOther, 8000),
    'a project made in another tab appears here, untouched, while this tab is in the background');
  await other.evaluate((pid) => Persist.renameProject(pid, 'Renamed elsewhere'), fromOther);
  check(await until(page, (pid) => (document.querySelector('.home-row[data-pid="' + pid + '"] .home-row__name') || {}).textContent === 'Renamed elsewhere', fromOther, 8000),
    'and so does a rename');
  // ── the address names the project: two tabs, two projects, two reloads ────
  await other.goto(BASE + '/edit.html?p=' + ids.notes, { waitUntil: 'domcontentloaded' });
  await other.waitForFunction(editorReady, { timeout: 60000 });
  await page.bringToFront();
  await page.goto(BASE + '/edit.html?p=' + made.pid, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(editorReady, { timeout: 60000 });
  const two = async () => ({
    a: await page.evaluate(() => ({ pid: Persist.getActiveProjectId(), name: document.getElementById('header-context-name').textContent })),
    b: await other.evaluate(() => ({ pid: Persist.getActiveProjectId(), name: document.getElementById('header-context-name').textContent })),
  });
  let t = await two();
  check(t.a.pid === made.pid && t.b.pid === ids.notes && t.a.name === 'Thesis' && t.b.name === 'Lecture notes', `two tabs, each on the project its address names (${JSON.stringify(t)})`);
  await other.bringToFront();
  await other.reload({ waitUntil: 'domcontentloaded' });
  await other.waitForFunction(editorReady, { timeout: 60000 });
  await page.bringToFront();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(editorReady, { timeout: 60000 });
  t = await two();
  check(t.a.pid === made.pid && t.b.pid === ids.notes, `reloaded in either order, each is still on its own (${JSON.stringify(t)})`);

  // Switching project is a navigation to that project's address: Back returns.
  await page.click('#menu-project');
  await page.waitForSelector('.menu');
  await wait(300);
  const hasSwitch = await page.evaluate(() => [...document.querySelectorAll('.menu-item')].some((b) => b.textContent.trim().startsWith('Switch project')));
  await page.keyboard.press('Escape');
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.evaluate((pid) => { Commands.run('file.save'); Routes.go(Routes.editUrl(pid)); }, ids.notes)]);
  await page.waitForFunction(editorReady, { timeout: 60000 });
  check(hasSwitch && (await page.evaluate(() => new URLSearchParams(location.search).get('p'))) === ids.notes, 'going to another project changes the address');
  await page.evaluate(() => { window.__frozenMark = true; });
  await page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => null);
  // Restored from the browser's page cache, the page starts again from storage.
  check(await until(page, (pid) => !!window.Persist && !!window.CurrentEditor && window.Frame && window.Frame.isMounted()
    && Persist.getActiveProjectId() === pid && Persist.lastProjectId() === pid, made.pid, 30000),
    'and Back returns to the project that was open, which is again the last one opened');

  // A bare /edit settles on the last project and says so in its address.
  await page.goto(BASE + '/edit.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(editorReady, { timeout: 60000 });
  const bare = await page.evaluate(() => ({ p: new URLSearchParams(location.search).get('p'), pid: Persist.getActiveProjectId() }));
  check(bare.p === bare.pid && bare.pid === made.pid, `a bare address opens the last project, and is made to name it (${JSON.stringify(bare)})`);
  // The short form, as the deployed site answers it.
  await page.goto(BASE + '/edit?p=' + ids.notes, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(editorReady, { timeout: 60000 });
  const short = await page.evaluate(() => ({ pid: Persist.getActiveProjectId(), home: Routes.homeUrl() }));
  check(short.pid === ids.notes && short.home === '/', `served at /edit, the page reads the same address and links home as / (${JSON.stringify(short)})`);

  // ── the palette, on home (h14) ─────────────────────────────────────────────
  const ctrlK = async (p) => { await p.keyboard.down('Control'); await p.keyboard.press('k'); await p.keyboard.up('Control'); };
  const paletteSays = (p) => p.evaluate(() => ({
    chip: document.querySelector('.jar-palette-mode').textContent,
    placeholder: document.querySelector('.jar-palette-input').placeholder,
    sections: [...document.querySelectorAll('.jar-palette-section')].map((e) => e.textContent),
    titles: [...document.querySelectorAll('.jar-palette-item-title')].map((e) => e.textContent),
    hint: document.querySelector('.jar-palette-hint').hidden ? '' : document.querySelector('.jar-palette-hint').textContent,
    empty: document.querySelector('.jar-palette-empty').hidden ? '' : document.querySelector('.jar-palette-empty').textContent,
  }));
  const retype = async (p, text) => {
    await p.keyboard.down('Control'); await p.keyboard.press('a'); await p.keyboard.up('Control');
    await p.keyboard.press('Backspace');
    if (text) await p.keyboard.type(text);
    await wait(150);
  };
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(homeReady, { timeout: 30000 });
  await until(page, () => document.querySelectorAll('#home .home-row').length === 3);
  await ctrlK(page);
  check(await until(page, () => !!window.CommandPalette && CommandPalette.isOpen(), null, 5000), 'Ctrl+K opens the palette on home');
  let pal = await paletteSays(page);
  check(pal.chip === 'Projects' && /^Go to a project/.test(pal.placeholder) && pal.sections.join() === 'Projects' && pal.titles.length === 3,
    `with no mode typed it goes to a project: this browser's three, under one heading (${JSON.stringify(pal)})`);
  check(pal.hint === '> for commands · ? to see modes', `and hints only at the modes home has (${pal.hint})`);
  check(await page.evaluate(() => { const r = document.querySelector('.jar-palette').getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 2; }),
    'it opens where it opens in the editor, centred');
  await page.keyboard.press('Escape');
  await wait(300);
  await page.click('#home-find');
  check(await until(page, () => CommandPalette.isOpen(), null, 3000), 'Search, beside the list of projects, opens it too');
  await page.keyboard.press('Escape');
  await wait(250);
  // Typing on a row finds: the palette takes the letter, and the rest.
  await page.focus('#home .home-row__open');
  await page.keyboard.type('lect');
  await wait(250);
  const typedFind = await page.evaluate(() => ({ open: CommandPalette.isOpen(), value: document.querySelector('.jar-palette-input').value, titles: [...document.querySelectorAll('.jar-palette-item-title')].map((e) => e.textContent) }));
  check(typedFind.open && typedFind.value === 'lect' && typedFind.titles.join() === 'Lecture notes', `a letter typed on a row starts finding, and nothing typed is lost (${JSON.stringify(typedFind)})`);
  await page.keyboard.press('Escape');
  await wait(250);
  await ctrlK(page);
  await until(page, () => CommandPalette.isOpen(), null, 5000);
  await retype(page, '?');
  pal = await paletteSays(page);
  check(pal.titles.join(' | ') === 'Projects | >  Commands | /  Library | ?  Help', `the mode list is home's: projects, commands, the library, help (${pal.titles.join(' | ')})`);
  await retype(page, '@nat');
  pal = await paletteSays(page);
  check(pal.chip === 'Projects' && pal.titles.length === 0 && pal.empty === 'No matching results',
    `a prefix nothing answers here is only text: no Symbols mode on home (${JSON.stringify(pal)})`);
  await retype(page, '>');
  pal = await paletteSays(page);
  const projection = await page.evaluate(() => {
    const openers = ['nav.anywhere', 'tools.commands'];
    return {
      declared: Commands.list().filter((c) => c.pages !== 'editor' && openers.indexOf(c.id) < 0).map((c) => c.id).sort().join(' '),
      attached: Commands.list({ runnable: true }).map((c) => c.id).sort().join(' '),
      offered: Commands.list({ palette: true, runnable: true, available: true }).map((c) => c.title),
    };
  });
  check(projection.declared === projection.attached, `in the real bundle, home attaches exactly what the catalogue declares for it (${projection.attached})`);
  check(pal.titles.join('|') === projection.offered.join('|') && pal.titles.includes('New Project…') && pal.titles.includes('Toggle Theme')
    && !pal.titles.some((t) => /Undo|Go to Symbol|Run File|Toggle Explorer|Open Settings|Go Home/.test(t)),
    `the commands it lists are home's, and nothing that needs an editor (${pal.titles.join(', ')})`);
  check(!pal.titles.some((t) => /sync|sign|offline/i.test(t)), 'with no server here, nothing of the account or sync is offered');
  await retype(page, '>New Project');
  await page.keyboard.press('Enter');
  check(await until(page, () => !!document.querySelector('dialog[open] .jar-name-prompt__input'), null, 5000), 'New Project runs from the palette: it asks for a name');
  await page.keyboard.type('From the palette');
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.keyboard.press('Enter')]);
  await page.waitForFunction(editorReady, { timeout: 60000 });
  const paletteMade = await page.evaluate(() => ({ pid: Persist.getActiveProjectId(), name: (Persist.projects().find((p) => p.id === Persist.getActiveProjectId()) || {}).name }));
  check(paletteMade.name === 'From the palette', 'and the project opens in the editor');
  // The editor's own palette is untouched: every mode, files and symbols.
  await page.evaluate(() => CommandPalette.open({ mode: 'help' }));
  await wait(300);
  pal = await paletteSays(page);
  // (Problems and Library were listed there with nothing behind them: no provider
  // was ever registered for either. A mode nothing answers is not listed, on either page.)
  check(pal.titles.join(' | ') === 'Anywhere | >  Commands | @  Symbols | %  Search project | :  Go to line | /  Library | ?  Help',
    `the editor's palette keeps its own modes: files and symbols, commands, search, a line, the library (${pal.titles.join(' | ')})`);
  await page.keyboard.press('Escape');

  // Back on home: go to a project by name.
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(homeReady, { timeout: 30000 });
  await ctrlK(page);
  await until(page, () => CommandPalette.isOpen(), null, 5000);
  await page.keyboard.type('Lect');
  await wait(200);
  pal = await paletteSays(page);
  check(pal.titles.length === 1 && pal.titles[0] === 'Lecture notes', `typing finds a project by name (${pal.titles.join(', ')})`);
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.keyboard.press('Enter')]);
  await page.waitForFunction(editorReady, { timeout: 60000 });
  check((await page.evaluate(() => Persist.getActiveProjectId())) === ids.notes, 'and Enter opens it');

  // ── the start page (h11) ───────────────────────────────────────────────────
  // Set from home's palette: a preference says what it is now, in passing.
  await page.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(homeReady, { timeout: 30000 });
  await ctrlK(page);
  await until(page, () => CommandPalette.isOpen(), null, 5000);
  await page.keyboard.type('>Cycle start page');
  await wait(200);
  await page.keyboard.press('Enter');
  const news = await until(page, () => { const n = document.getElementById('home-news'); return !n.hidden && n.textContent === 'Start page: Last project'; }, null, 3000);
  check(news && (await page.evaluate(() => Settings.get('startPage'))) === 'last', 'Cycle start page, from home: the setting is written, and one line says what it is now');
  check(await until(page, () => document.getElementById('home-news').hidden, null, 8000), 'and the line goes by itself');
  check((await page.evaluate(() => Routes.homeUrl())) === 'index.html?home', 'from now on the way home says home');

  // A plain arrival now goes straight to the last project, in one history entry, and home is never shown.
  const control = await browser.newPage();
  await control.goto(BASE + '/index.html?home', { waitUntil: 'domcontentloaded' });
  await control.waitForFunction(homeReady, { timeout: 30000 });
  const oneEntry = await control.evaluate(() => history.length);
  check((await control.evaluate(() => document.querySelectorAll('#home .home-row').length)) === 4, 'asked for by name (?home), home is shown, whatever the start page');
  await control.close();
  const arrival = await browser.newPage();
  const pageErrors = [];
  arrival.on('pageerror', (e) => pageErrors.push(String(e && e.message || e)));
  // What became of home's document on the way: whether it existed at all, and,
  // if it lived long enough to finish parsing, whether anything of it showed.
  await arrival.evaluateOnNewDocument(() => {
    if (!/index\.html$|\/$/.test(location.pathname)) return;
    try { sessionStorage.setItem('probe-home-made', '1'); } catch (_) { /* the probe's own note */ }
    document.addEventListener('DOMContentLoaded', () => {
      try {
        sessionStorage.setItem('probe-home-parsed', JSON.stringify({
          display: getComputedStyle(document.documentElement).display,
          leaving: window.BELJAR_LEAVING === true,
          mounted: !!(window.Frame && window.Frame.isMounted()),
        }));
      } catch (_) { /* the probe's own note */ }
    });
  });
  await arrival.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  check(await until(arrival, () => !!window.Persist && !!window.CurrentEditor && window.Frame && window.Frame.isMounted(), null, 60000),
    'with Last project, a plain arrival at BelJar lands in the editor');
  const landed = await arrival.evaluate(() => ({
    pid: Persist.getActiveProjectId(), named: Routes.projectOf(location), entries: history.length,
    made: sessionStorage.getItem('probe-home-made'),
    parsed: JSON.parse(sessionStorage.getItem('probe-home-parsed') || 'null'),
    rows: !!document.getElementById('home-list'),
  }));
  check(landed.pid === ids.notes && landed.named === ids.notes, `on the project last opened, named in the address (${JSON.stringify(landed)})`);
  check(landed.entries === oneEntry, `in one history entry: home was replaced, not left behind (${landed.entries} against ${oneEntry})`);
  check(landed.made === '1' && (landed.parsed === null || (landed.parsed.display === 'none' && landed.parsed.leaving && !landed.parsed.mounted)),
    `and home was never shown on the way: its document was left before it finished, or finished hidden with nothing started (${JSON.stringify(landed.parsed)})`);
  // The brand still reaches home, and home stays.
  const brandHref = await arrival.evaluate(() => Routes.homeUrl());
  await Promise.all([arrival.waitForNavigation({ waitUntil: 'domcontentloaded' }), arrival.click('#btn-go-home')]);
  await arrival.waitForFunction(homeReady, { timeout: 30000 });
  await wait(1200);
  check(brandHref === 'index.html?home' && (await arrival.evaluate(() => !!window.Home && document.querySelectorAll('#home .home-row').length === 4 && location.search === '?home')),
    `the brand still reaches home, and home stays (${brandHref})`);
  await arrival.reload({ waitUntil: 'domcontentloaded' });
  await arrival.waitForFunction(homeReady, { timeout: 30000 });
  check(await arrival.evaluate(() => !!window.Home && !window.CurrentEditor), 'a reload of home shows home');
  await arrival.goBack({ waitUntil: 'domcontentloaded' }).catch(() => null);
  check(await until(arrival, () => !!window.CurrentEditor && !!window.Persist, null, 30000), 'and Back from home is the editor it came from, not a loop');
  // Back to Home, in the editor's Settings (Workspace): the brand's link follows at once.
  await until(arrival, () => !!window.SettingsUI && window.Frame && window.Frame.isMounted(), null, 30000);
  await arrival.evaluate(() => SettingsUI.open('workspace'));
  await wait(500);
  const row = await arrival.evaluateHandle(() => [...document.querySelectorAll('.jar-settings__panel:not([hidden]) .jar-dialog__setting')]
    .find((r) => (r.querySelector('.jar-dialog__setting-label') || {}).textContent === 'Start page'));
  check(!!row.asElement(), 'Settings > Workspace has a Start page row');
  await (await row.asElement().$('.jar-dropdown__trigger')).click();
  await wait(250);
  const option = await arrival.evaluateHandle(() => [...document.querySelectorAll('.jar-dropdown__panel .jar-dropdown__option')]
    .find((o) => o.dataset.value === 'home' && o.getBoundingClientRect().height > 0));
  await option.asElement().click();
  await wait(250);
  check(await arrival.evaluate(() => Settings.get('startPage') === 'home' && Routes.homeUrl() === 'index.html'),
    'choosing Home there puts the brand\'s link back to the plain address at once');
  await arrival.keyboard.press('Escape');
  check(pageErrors.length === 0, `no page errors on the way (${pageErrors.slice(0, 2).join(' | ')})`);
  await arrival.close();
  await page.bringToFront();
  await page.evaluate((pid) => { Persist.removeProject(pid); }, paletteMade.pid);

  // ── the editor is fetched ahead, and the navigation is animated (h13, h12) ──
  const tp = await browser.newPage();
  const tpErrors = [];
  tp.on('pageerror', (e) => tpErrors.push(String(e && e.message || e)));
  await tp.evaluateOnNewDocument(() => {
    window.__vt = { reveal: null, pseudos: [], name: null, rows: null, groupProps: [], zoom: null, playedWhenBuilt: null, landingWash: [] };
    addEventListener('pagereveal', (e) => {
      window.__vt.reveal = !!e.viewTransition;
      const name = document.getElementById('header-context-name');
      window.__vt.name = name ? name.textContent : null;
      window.__vt.rows = document.querySelectorAll('#home .home-row').length;
      if (!e.viewTransition) return;
      // After the page's own handler (early boot) has had the transition's "ready".
      e.viewTransition.ready.then(() => Promise.resolve()).then(() => {
        window.__vt.marked = (document.querySelector('.home-row[data-opening] .home-row__name, .home-row[data-landing] .home-row__name') || {}).textContent || null;
        const zoom = document.getAnimations().find((a) => a.effect && a.effect.pseudoElement === '::view-transition-group(proj-surface)'
          && a.effect.getKeyframes().some((k) => k.transform));
        if (zoom) {
          const t = zoom.effect.getKeyframes().map((k) => k.transform);
          window.__vt.zoom = t.join(' -> ');
          // How far the zoom had played when the editor was built (its frame mounted, an editor in it):
          // its time runs while the editor's scripts hold the page, so without the wait it is half way by then.
          if (!document.querySelector('#home')) {
            const look = () => {
              if (window.Frame && Frame.isMounted() && window.CurrentEditor) { window.__vt.playedWhenBuilt = Math.round(zoom.currentTime); return; }
              requestAnimationFrame(look);
            };
            requestAnimationFrame(look);
          }
        }
        // The row come back to, frame by frame until the end: its wash.
        const landing = document.querySelector('.home-row[data-landing] .home-row__open');
        if (landing) {
          const sample = () => {
            const bg = getComputedStyle(landing).backgroundColor;
            if (window.__vt.landingWash.indexOf(bg) < 0) window.__vt.landingWash.push(bg);
            if (!window.__vt.finished) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        }
        for (const a of document.getAnimations()) {
          const p = a.effect && a.effect.pseudoElement;
          if (!p) continue;
          if (window.__vt.pseudos.indexOf(p) < 0) window.__vt.pseudos.push(p);
          if (/group\(proj-/.test(p)) {
            const props = new Set();
            for (const k of a.effect.getKeyframes()) for (const key of Object.keys(k)) if (!/^(offset|computedOffset|easing|composite)$/.test(key)) props.add(key);
            window.__vt.groupProps.push([...props].sort().join('+'));
          }
        }
      }, () => {});
      e.viewTransition.finished.then(() => { window.__vt.finished = true; }, () => { window.__vt.failed = true; });
    });
    document.addEventListener('click', () => {
      try { sessionStorage.setItem('probe-opening', (document.querySelector('.home-row[data-opening] .home-row__name') || {}).textContent || ''); } catch (_) { /* the probe's own note */ }
    });
  });
  await tp.goto(BASE + '/index.html', { waitUntil: 'domcontentloaded' });
  await tp.waitForFunction(homeReady, { timeout: 30000 });
  const firstFrame = await tp.evaluate(() => window.__vt);
  check(firstFrame.rows === 3, `home's first frame already has the list in it (${firstFrame.rows} rows when it was revealed)`);
  const ahead = await until(tp, () => document.querySelectorAll('link[rel="prefetch"]').length > 0, null, 10000);
  const fetched = await tp.evaluate(async () => {
    const html = await (await fetch('edit.html')).text();
    const scripts = [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => new URL(m[1], location.href).href);
    const links = [...document.querySelectorAll('link[rel="prefetch"]')].map((l) => l.href);
    return { scripts, links, as: [...document.querySelectorAll('link[rel="prefetch"]')].every((l) => l.as === 'script') };
  });
  check(ahead && fetched.scripts.length >= 5 && fetched.links.join() === fetched.scripts.join() && fetched.as,
    `idle, home asks for the editor's scripts ahead: exactly the ones its document loads, version queries and all (${fetched.links.length})`);
  check(!(await tp.evaluate(() => !!window.BelugaClient || !!window.CurrentEditor || performance.getEntriesByType('resource').some((r) => /beluga_web|beluga-worker/.test(r.name)))),
    'fetched, not run: home still has no editor, no Beluga, no worker');
  await wait(800);
  const openNotes = async () => {
    const nav = tp.waitForNavigation({ waitUntil: 'domcontentloaded' });
    await tp.click('.home-row[data-pid="' + ids.notes + '"] .home-row__open');
    await nav;
    await tp.waitForFunction(editorReady, { timeout: 60000 });
    await tp.waitForFunction(() => window.__vt.reveal === false || window.__vt.finished || window.__vt.failed, { timeout: 15000 });
  };
  await openNotes();
  const arrived = await tp.evaluate(() => ({
    vt: window.__vt,
    marked: sessionStorage.getItem('probe-opening'),
    kb: Math.round(performance.getEntriesByType('resource').filter((r) => /\/js\/(shell|editor-cm\.bundle)\.js/.test(r.name)).reduce((n, r) => n + (r.transferSize || 0), 0) / 1024),
  }));
  check(arrived.marked === 'Lecture notes', `the row says it is being opened at the click, before the editor has painted (${arrived.marked})`);
  check(arrived.vt.reveal === true && arrived.vt.finished === true, `with motion on, the navigation to the editor is a transition, and it runs to its end (${JSON.stringify({ reveal: arrived.vt.reveal, finished: arrived.vt.finished, failed: arrived.vt.failed })})`);
  check(['group', 'old', 'new'].every((part) => arrived.vt.pseudos.indexOf('::view-transition-' + part + '(proj-title)') >= 0),
    `the project's name is one shared element across it: the row's name and the header's, in one group (${arrived.vt.pseudos.filter((p) => /proj-title/.test(p)).join(' ')})`);
  // ⛔ The working area grows out of the row, scaled evenly (one number: never squeezed to the row's shape), and only once it is built.
  check(/^translate\([-\d.]+px, [-\d.]+px\) scale\(0\.\d+\) -> translate\([-\d.]+px, [-\d.]+px\)$/.test(arrived.vt.zoom || ''),
    `the editor's working area grows out of the row, scaled evenly (${arrived.vt.zoom})`);
  check(arrived.vt.playedWhenBuilt !== null && arrived.vt.playedWhenBuilt < 40,
    `⛔ and it starts to move only once the editor is built: no empty shell grows, nothing arrives half way (it had played ${arrived.vt.playedWhenBuilt} ms when the editor was built)`);
  check(arrived.vt.pseudos.indexOf('::view-transition-new(proj-surface)') < 0, 'its picture has no fade of its own: the zoom carries it (two fades multiplied were a ghost)');
  check(arrived.vt.name === 'Lecture notes', `the header had the project's name in it when the page was first shown, not the placeholder (${arrived.vt.name})`);
  check(arrived.vt.groupProps.length >= 2 && arrived.vt.groupProps.every((p) => p === 'transform' || p === 'opacity') && arrived.vt.groupProps.filter((p) => p === 'transform').length === 2,
    `⛔ what travels is animated by transform and opacity alone, so the editor's start-up cannot stall it (${arrived.vt.groupProps.join(' | ')})`);
  check(arrived.kb < 100, `the editor's two big scripts cost ${arrived.kb} KB of network: they were fetched ahead (3 MB otherwise)`);
  // Back, by the brand: the same in reverse, onto the row.
  await Promise.all([tp.waitForNavigation({ waitUntil: 'domcontentloaded' }), tp.click('#btn-go-home')]);
  await tp.waitForFunction(homeReady, { timeout: 30000 });
  await tp.waitForFunction(() => window.__vt.reveal === false || window.__vt.finished || window.__vt.failed, { timeout: 15000 });
  const backHome = await tp.evaluate(() => ({ vt: window.__vt, still: document.querySelectorAll('.home-row[data-opening], .home-row[data-landing]').length }));
  check(backHome.vt.reveal === true && backHome.vt.marked === 'Lecture notes' && backHome.vt.pseudos.indexOf('::view-transition-old(proj-title)') >= 0,
    `back on home the name lands on its row (${backHome.vt.marked})`);
  check(/^translate\([-\d.]+px, [-\d.]+px\) -> translate\([-\d.]+px, [-\d.]+px\) scale\(0\.\d+\)$/.test(backHome.vt.zoom || ''),
    `the editor shrinks back onto it, scaled evenly (${backHome.vt.zoom})`);
  check(backHome.vt.landingWash.length > 0 && backHome.vt.landingWash.every((bg) => /rgba\(0, 0, 0, 0\)|transparent/.test(bg)),
    `and the row is never washed on the way, so nothing goes in one frame at the end (${backHome.vt.landingWash.join(' | ')})`);
  check(backHome.still === 0, 'and the row gives the names up when the transition is over');
  // ⛔ An editor slow to build (its scripts not here yet: a first visit, a click before they were
  // fetched ahead). It is shown as soon as its header has the name, and builds a moment later: the
  // transition waits on its first frame for it, so no empty shell grows and nothing arrives half way.
  await tp.setCacheEnabled(false);
  await tp.setRequestInterception(true);
  const slow = (req) => {
    if (/\/js\/(shell|editor-cm\.bundle)\.js/.test(req.url())) setTimeout(() => req.continue().catch(() => {}), 400);
    else req.continue().catch(() => {});
  };
  tp.on('request', slow);
  await openNotes();
  const slowed = await tp.evaluate(() => window.__vt);
  tp.off('request', slow);
  await tp.setRequestInterception(false);
  await tp.setCacheEnabled(true);
  check(slowed.reveal === true && slowed.finished === true && slowed.playedWhenBuilt !== null && slowed.playedWhenBuilt < 40,
    `with the editor slow to build, the transition waits for it: it had played ${slowed.playedWhenBuilt} ms when the editor was built`);
  await Promise.all([tp.waitForNavigation({ waitUntil: 'domcontentloaded' }), tp.click('#btn-go-home')]);
  await tp.waitForFunction(homeReady, { timeout: 30000 });
  await tp.waitForFunction(() => window.__vt.reveal === false || window.__vt.finished || window.__vt.failed, { timeout: 15000 });
  // Motion held back in BelJar's own settings: a plain cut, both ways.
  await tp.evaluate(() => { Settings.set('motionPref', 'reduce'); });
  await wait(300);
  await openNotes();
  const cut = async () => {
    await wait(350);
    return tp.evaluate(() => ({ made: window.__vt.reveal, animated: window.__vt.pseudos.length, ran: window.__vt.finished === true && window.__vt.pseudos.length > 0 }));
  };
  let plain = await cut();
  check(plain.animated === 0 && !plain.ran, `Settings > Appearance > Motion: Reduce makes it a plain cut: nothing is animated (${JSON.stringify(plain)})`);
  await Promise.all([tp.waitForNavigation({ waitUntil: 'domcontentloaded' }), tp.click('#btn-go-home')]);
  await tp.waitForFunction(homeReady, { timeout: 30000 });
  plain = await cut();
  check(plain.animated === 0 && !plain.ran, `in both directions (${JSON.stringify(plain)})`);
  await tp.evaluate(() => { Settings.reset('appearance'); });
  check(tpErrors.length === 0, `and nothing is reported as an error on the way, skipped transitions included (${tpErrors.slice(0, 2).join(' | ')})`);
  await tp.close();
  await page.bringToFront();

  // ── ⛔ an address naming a project that is not here ────────────────────────
  const gone = 'p_01m3xq1ph808nx8xjd4jj1zzzz';
  const before = await projectKeys(page);
  await page.goto(BASE + '/edit.html?p=' + gone, { waitUntil: 'domcontentloaded' });
  check(await until(page, () => /index\.html/.test(location.pathname) && !!window.Home, null, 20000), 'it leaves for home');
  check(await until(page, () => (document.getElementById('home-waiting') || {}).textContent === 'That project isn’t in this browser.' && !/open=/.test(location.search), null, 15000),
    'which says, quietly, that the project is not in this browser, and drops it from the address');
  check((await projectKeys(page)) === before, 'and nothing was made or written on the way');
  check((await rows(page)).length === 3, 'the list is what there is');

  // ── Browse the library: the Library, a view of home ───────────────────────
  await page.evaluate(() => { for (const p of Persist.projects()) Persist.removeProject(p.id); Home.render(); });
  check(await until(page, () => document.getElementById('home').dataset.mode === 'first' && !document.getElementById('home-projects-section').hidden && (document.querySelector('#home .home-row--empty .home-row__name') || {}).textContent === 'No projects'), 'with the last project deleted, the list stays and says there is nothing');
  await page.click('#home-actions [data-action="examples"]');
  check(await until(page, () => !!window.Home && document.getElementById('home').hidden && !document.getElementById('home-library').hidden && /library/.test(location.pathname + location.search) && !location.hash, null, 10000),
    'Browse the library shows the Library on home, at its own address, with no editor opened');

  await other.close();
} catch (e) {
  crash = e;
}
try { fs.rmSync(downloads, { recursive: true, force: true }); } catch (_) { /* a download may still be held */ }
await finish(crash);
