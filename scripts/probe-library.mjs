// The Library in real Chrome (docs/LIBRARY.md): home's second view and a
// record's page, its files as a tree, its search, Back between them, a copy
// opened as a project; right-clicks on its rows; and in the editor, the panel's
// records opened to their files, adding a record or one file of it to the
// project, the window it opens into, putting a file into the open one, and the
// palette's "/" on both pages.
//   npm run probe:library
import path from 'node:path';
import { openProbe } from './probe-harness.mjs';

const homeReady = () => window.Persist && window.Home && window.Frame && window.Frame.isMounted();
const editorReady = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
const port = 8879;
const BASE = `http://localhost:${port}`;
const { page, check, finish, wait, outDir } = await openProbe({ port, page: 'index.html', scale: 1, settle: 500, waitFor: homeReady });
await page.setViewport({ width: 1300, height: 900, deviceScaleFactor: 1 });

const until = (fn, arg, ms = 10000) => page.waitForFunction(fn, { timeout: ms, polling: 50 }, arg).then(() => true, () => false);
const shot = (name) => page.screenshot({ path: path.join(outDir, 'probe-library-' + name + '.png') });
/** The labels of the open menu (js/ui/menu.mjs), in order; '' when none is open. */
const menuLabels = () => page.evaluate(() => [...document.querySelectorAll('.menu-root .menu:last-child .menu-item')].map((b) => b.textContent.trim() + (b.disabled ? '(off)' : '')).join());
/** The newest toast's words ('' when none). */
const toastSays = () => page.evaluate(() => { const t = [...document.querySelectorAll('.toast')].pop(); return t ? t.textContent.trim() : ''; });
const pickMenu = (label) => page.evaluate((l) => [...document.querySelectorAll('.menu-root .menu .menu-item')].find((b) => b.querySelector('.menu-item-label').textContent === l).click(), label);

let crash = null;
try {
  // ── home: Projects, then the Library, as a view of the same page ─────────
  const projectsBefore = await page.evaluate(() => Persist.projects().length);
  check(await page.evaluate(() => [...document.querySelectorAll('#home-nav .home-nav__link')].map((a) => a.textContent + (a.classList.contains('is-here') ? '*' : '')).join()) === 'Projects*,Library',
    'home\'s header names its two views, Projects here');
  await page.click('#home-nav .home-nav__link[data-view="library"]');
  check(await until(() => document.querySelectorAll('.lib-fund__item').length === 8), 'Library opens the catalogue: the eight Fundamentals');
  const where = await page.evaluate(() => ({ url: location.pathname + location.search, home: document.getElementById('home').hidden, title: document.title, focus: document.activeElement && document.activeElement.className }));
  check(/library/.test(where.url) && where.home && where.title === 'Library · BelJar', `in place, at its own address, titled (${where.url}, ${where.title})`);
  check(/lib-search__input/.test(where.focus), 'and the keyboard is in its search');
  const everything = await page.evaluate(() => ({ rows: document.querySelectorAll('.lib-rows .lib-row').length, more: !!document.querySelector('.lib-more') }));
  check(everything.rows === 36 && !everything.more, `Everything shows every record, with no Show more (Dean, 13 November) (${everything.rows})`);
  check(await page.evaluate(() => !document.querySelector('.lib-cat .lib-checked, .lib-cat .lib-verdict, .lib-cat [aria-label="Checked"]')),
    'no row in a list carries a verdict mark (Dean, 13 November: punitive in a list; the record’s page has it)');
  await shot('catalogue');
  // A right-click on a record offers what can be done with it (not the browser's menu).
  await page.click('.lib-row[data-record="arith"]', { button: 'right' });
  check(await until(() => document.querySelector('.menu-root .menu')), 'a right-click on a record opens its menu');
  const rowMenu = await menuLabels();
  check(rowMenu === 'Open,Open in a new tab,Open a copy,Copy link', `which offers Open, a new tab, a copy and the link (${rowMenu})`);
  await page.keyboard.press('Escape');
  await until(() => !document.querySelector('.menu-root .menu'));

  // Tags narrow Everything.
  await page.click('[data-tool="tags"]');
  check(await until(() => document.querySelectorAll('.lib-choices__item').length > 5), 'Tags lists the tags in use');
  await page.evaluate(() => [...document.querySelectorAll('.lib-choices__item')].find((b) => b.textContent.startsWith('logic')).click());
  check(await until(() => document.querySelector('[data-tool="tags"]').textContent.trim() === 'logic'
    && [...document.querySelectorAll('.lib-rows .lib-row')].length >= 3), 'choosing one narrows Everything to it, and the button says which');
  await page.click('[data-tool="tags"]');
  await page.evaluate(() => [...document.querySelectorAll('.lib-choices__item')].find((b) => b.textContent === 'All').click());

  // Search finds a theorem inside a record.
  await page.focus('.lib-search__input');
  await page.keyboard.type('normal2exp');
  check(await until(() => {
    const r = document.querySelector('.lib-rows .lib-row');
    return r && r.dataset.record === 'polylam' && /normal\.bel · normal2exp/.test((r.querySelector('.lib-row__hit') || {}).textContent || '');
  }), 'a theorem\'s name finds its record, and the row says the file and the theorem');
  await page.keyboard.press('Enter');
  check(await until(() => document.querySelector('.lib-rec[data-record="polylam"]')), 'Enter opens the first result');
  await page.goBack();
  check(await until(() => (document.querySelector('.lib-search__input') || {}).value === 'normal2exp'), 'Back returns to the search as it was');
  await page.click('.lib-search__clear');

  // A record's page.
  await page.click('.lib-fund__item[data-record="logrel"]');
  check(await until(() => document.querySelectorAll('.lib-rec .lib-line').length > 100), 'a Fundamental opens its page, its code drawn');
  const rec = await page.evaluate(() => ({
    url: location.pathname + location.search,
    title: document.title,
    by: document.querySelector('.lib-rec__by').textContent,
    verdict: (document.querySelector('.lib-verdict') || {}).textContent,
    open: document.querySelector('.lib-tree__item[aria-current="true"]').dataset.path,
    files: document.querySelectorAll('.lib-toc .lib-tree__item[data-kind="file"]').length,
    outline: document.querySelectorAll('.lib-toc__thm, .lib-toc__thms').length,
    glyphs: /⊢|→/.test(document.querySelector('.lib-code__box').textContent),
    colour: document.querySelectorAll('.lib-code__box [class^="jar-hl-"]').length,
    mono: getComputedStyle(document.querySelector('.lib-line__text')).fontFamily,
    size: parseFloat(getComputedStyle(document.querySelector('.lib-line__text')).fontSize),
  }));
  check(/logrel/.test(rec.url) && rec.title === 'Weak head normalization · BelJar', `at its own address (${rec.url})`);
  check(rec.by === 'Andrew Cave' && rec.verdict === 'Types only', `who, and the verdict the census gave (${rec.by}, ${rec.verdict})`);
  check(rec.open === 'weak-norm.bel' && rec.files > 1 && rec.outline === 0, `it opens on its file, its files a tree with no outline under them (${rec.open}, ${rec.files} files)`);
  check(rec.glyphs && rec.colour > 50 && /JetBrains Mono/.test(rec.mono), `the code as the editor shows it: glyphs, colour, the editor's face (${rec.colour} spans)`);
  check(rec.size === 11.5, `a step under the editor's size, 11.5px (Dean, 13 November: the record's text was too large) (${rec.size}px)`);
  await page.click('.lib-tree__item[data-path="weak-norm.bel"]', { button: 'right' });
  check(await until(() => document.querySelector('.menu-root .menu')), 'a right-click on a file opens its menu');
  const homeFileMenu = await menuLabels();
  check(homeFileMenu === 'Open a copy,Copy contents,Copy link', `on home: a copy of it alone, its text, its link (${homeFileMenu})`);
  await page.keyboard.press('Escape');
  await until(() => !document.querySelector('.menu-root .menu'));
  check(await page.evaluate(() => !document.querySelector('.lib-rec .lib-tree__add')), 'home has no project to add to: no + on its files');

  // What Beluga checked: a sentence, and on request each function it did not, going to its line.
  const said = await page.evaluate(() => ({
    line: (document.querySelector('.lib-checks__line') || {}).textContent || '',
    listHidden: document.querySelector('.lib-checks__list') ? document.querySelector('.lib-checks__list').hidden : null,
  }));
  check(/^Beluga checked termination for \d+ of \d+ functions\./.test(said.line) && said.listHidden === true,
    `the page says how many functions Beluga checked, the rest on request (${said.line})`);
  await page.click('.lib-checks__toggle');
  const firstMiss = await page.evaluate(() => {
    const b = document.querySelector('.lib-checks__item[data-line]');
    return b && { file: b.dataset.file, line: b.dataset.line, text: b.textContent };
  });
  check(!!firstMiss && await page.evaluate(() => !document.querySelector('.lib-checks__list').hidden), `What wasn’t checked lists them (${firstMiss && firstMiss.text})`);
  await page.click('.lib-checks__item[data-line]');
  check(await until((m) => {
    const line = document.querySelector('.lib-line.is-target');
    const box = document.querySelector('.lib-code__box');
    if (!line || line.dataset.line !== m.line || document.querySelector('.lib-code__name').textContent !== m.file) return false;
    const a = line.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    return a.top >= b.top && a.bottom <= b.bottom;
  }, firstMiss), 'a row opens its file at its line, in view');
  await page.click('.lib-tree__item[data-path="algeq-typing.bel"]');
  check(await until(() => document.querySelector('.lib-code__name').textContent === 'algeq-typing.bel' && /#algeq-typing\.bel$/.test(location.hash)),
    'another file opens, and the address says which');
  await shot('record');
  await page.reload({ waitUntil: 'domcontentloaded' });
  check(await until(() => document.querySelector('.lib-code__name') && document.querySelector('.lib-code__name').textContent === 'algeq-typing.bel'),
    'reloaded, the address opens the same record on the same file');
  check(await page.evaluate(() => location.href.split('#').length === 2), 'and the address has one #, after choosing two files in a row');

  // Found by tag and by author (m6): a record's tags and people lead back into the catalogue.
  const tag = await page.evaluate(() => { const c = document.querySelector('.lib-rec__facts button.lib-chip'); return c ? c.textContent : null; });
  await page.click('.lib-rec__facts button.lib-chip');
  check(await until((t) => !document.querySelector('.lib-rec') && (document.querySelector('[data-tool="tags"]') || {}).textContent === t
    && [...document.querySelectorAll('.lib-rows .lib-row')].some((r) => r.dataset.record === 'logrel'), tag),
    `a tag on a record's page opens the catalogue narrowed to it, the record among them (${tag})`);
  await page.goBack();
  await until(() => !!document.querySelector('.lib-rec[data-record="logrel"]'));
  await page.click('.lib-rec__by button.lib-rec__who');
  check(await until(() => (document.querySelector('.lib-search__input') || {}).value === 'Andrew Cave'
    && [...document.querySelectorAll('.lib-rows .lib-row')].length >= 2
    && [...document.querySelectorAll('.lib-rows .lib-row')].every((r) => /Cave/.test(r.textContent))),
    'a person on it searches for their work, every row theirs');
  await page.click('.lib-search__clear');
  await page.click('[data-tool="tags"]');
  await page.evaluate(() => [...document.querySelectorAll('.lib-choices__item')].find((b) => b.textContent === 'All').click());
  await page.click('#home-nav .home-nav__link[data-view="projects"]');
  check(await until(() => !document.getElementById('home').hidden && document.getElementById('home-library').hidden && document.title === 'BelJar'),
    'Projects goes back to the projects, in place');
  check(await page.evaluate(() => Persist.projects().length) === projectsBefore, 'reading the Library made no project');

  // The palette's "/" goes to a record.
  await page.evaluate(() => CommandPalette.open({ query: '/church' }));
  check(await until(() => [...document.querySelectorAll('.jar-palette-item')].some((r) => /Church–Rosser/.test(r.textContent))), 'the palette\'s "/" lists the records on home');
  await page.keyboard.press('Enter');
  check(await until(() => document.querySelector('.lib-rec[data-record="church-rosser"]')), 'and goes to one');
  await until(() => !document.querySelector('.jar-palette.is-open'));
  await wait(300);

  // Open a copy: a project of its files, open in the editor.
  await page.click('.lib-rec [data-action="copy"]');
  check(await until(() => location.pathname.endsWith('edit.html') || location.pathname.endsWith('/edit'), null, 20000), 'Open a copy goes to the editor');
  await page.waitForFunction(editorReady, { timeout: 60000 });
  const copy = await page.evaluate(() => ({ name: Persist.getProjectName(), files: Persist.listFiles().length, active: (Persist.getFileById(Persist.getActiveFileId()) || {}).name }));
  check(copy.name === 'Church–Rosser' && copy.files === 18 && copy.active === 'par-cr.bel', `on a project of its own, named for it, every file, open on its file (${JSON.stringify(copy)})`);

  // ── the editor: the panel's records ──────────────────────────────────────
  const fresh = await page.evaluate(() => {
    const made = Persist.createProjectWithFiles('Library probe', [{ name: 'main.bel', text: 'LF nat : type =\n| z : nat;\n' }]);
    return new URL(Routes.editUrl(made.projectId), location.href).href;
  });
  await page.goto(fresh, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(editorReady, { timeout: 60000 });
  await page.evaluate(() => { if (!document.querySelector('.workspace').classList.contains('is-library-open')) document.getElementById('btn-library').click(); });
  check(await until(() => document.querySelectorAll('.library-tree .lib-prow').length === 8 + 36), 'the panel lists records: the Fundamentals, then Everything');
  await page.hover('.lib-prow[data-record="arith"] .lib-prow__main');
  check(await page.evaluate(() => !document.querySelector('.library-tree .lib-prow button:not(.lib-prow__main)')
    && getComputedStyle(document.querySelector('.lib-prow[data-record="arith"] .lib-prow__main')).backgroundColor !== 'rgba(0, 0, 0, 0)'),
    'a row pointed at lights up, and has no buttons over it (Dean, 13 November: "too clashy")');
  const panelSec = await page.evaluate(() => {
    const sec = [...document.querySelectorAll('.library-tree .lib-panel__sec')].find((s) => s.querySelector('.lib-panel__tool'));
    const label = sec.querySelector('.lib-panel__label').getBoundingClientRect();
    const icon = sec.querySelector('.lib-panel__tool svg').getBoundingClientRect();
    return { text: sec.textContent.trim(), off: Math.abs((label.top + label.bottom) / 2 - (icon.top + icon.bottom) / 2) };
  });
  check(panelSec.text === 'Everything' && panelSec.off <= 1, `Everything has no count in the panel, and its tag icon is centred on the label (${panelSec.text}, ${panelSec.off.toFixed(1)}px off)`);
  await page.click('.lib-prow[data-record="arith"] .lib-prow__main', { button: 'right' });
  await until(() => document.querySelector('.menu-root .menu'));
  await pickMenu('Add to this project');
  check(await until(() => Persist.listFiles().some((f) => f.name === 'arith.bel')), 'Add to this project: a record of one file goes in at the top level');
  check(await until(() => [...document.querySelectorAll('.toast')].some((t) => /Added arith\.bel to this project\./.test(t.textContent))),
    'a toast says so', await toastSays());
  check(await page.evaluate(() => (Persist.getFileById(Persist.getActiveFileId()) || {}).name === 'main.bel'),
    'and the file being worked on stays open: adding never jumps (Dean, 13 November)');
  await page.click('.lib-prow[data-record="fol"] .lib-prow__main', { button: 'right' });
  await until(() => document.querySelector('.menu-root .menu'));
  await pickMenu('Add to this project');
  check(await until(() => Persist.listFiles().filter((f) => f.name.startsWith('fol/')).length === 5), 'more files go in a folder named after the record');
  check(await until(() => [...document.querySelectorAll('.toast')].some((t) => /Added Hilbert and natural deduction to this project, in fol\//.test(t.textContent))),
    'and the toast says the record, and where it went', await toastSays());

  // A record's right-click in the panel; a click opens it in the window (no dropdown in the panel: Dean, 13 November).
  const lpPanel = '.library-tree .lib-prow[data-record="lp-horn"]';
  await page.click(lpPanel + ' .lib-prow__main', { button: 'right' });
  check(await until(() => document.querySelector('.menu-root .menu')), 'a right-click on a record in the panel opens its menu');
  const recMenu = await menuLabels();
  check(recMenu === 'Open,Add to this project,Open a copy,Copy link', `which offers Open, Add, a copy, the link (${recMenu})`);
  await page.keyboard.press('Escape');
  await until(() => !document.querySelector('.menu-root .menu'));
  await shot('panel');
  const before = await page.evaluate(() => CurrentEditor.getValue().length);
  await page.click(lpPanel + ' .lib-prow__main');
  check(await until(() => document.querySelector('dialog.lib-window-wrap[open] .lib-rec[data-record="lp-horn"] .lib-tree')), 'a click on a record opens it in the window, its files a tree');
  check(await page.evaluate(() => !document.querySelector('.library-tree .lib-tree')), 'and nothing drops down in the panel');
  check(await page.evaluate(() => document.querySelectorAll('dialog.lib-window-wrap .lib-toc .lib-tree__add').length > 3), 'each file and folder has its +');

  // One file of it added on its own.
  const W = 'dialog.lib-window-wrap ';
  const ndRow = W + '.lib-tree__item[data-path="nd.elf"]';
  await page.hover(ndRow);
  check(await until((sel) => getComputedStyle(document.querySelector(sel).parentElement.querySelector('.lib-tree__add')).display !== 'none', ndRow), 'a file pointed at offers its +');
  await page.evaluate((sel) => document.querySelector(sel).parentElement.querySelector('.lib-tree__add').click(), ndRow);
  check(await until(() => document.querySelector('dialog.lib-window-wrap .menu-root .menu')), 'its + opens what can be done with it, in the window\'s layer');
  const partMenu = await menuLabels();
  check(/^Add to this project,Add to [^,]+,Add to a suite(\(off\))?,Insert at cursor,Insert at top,Insert at bottom,Open a copy,Copy contents,Copy link$/.test(partMenu),
    `to this project, beside the open file, to a suite, into the open file, a copy, its text, its link (${partMenu})`);
  await pickMenu('Add to this project');
  check(await until(() => Persist.listFiles().some((f) => f.name === 'nd.elf') && !Persist.listFiles().some((f) => f.name === 'lp-horn/can.elf')),
    'Add to this project: that file alone, at the top level by its name');
  check(await until(() => [...document.querySelectorAll('.toast')].some((t) => /Added nd\.elf to this project\./.test(t.textContent))), 'a toast says so', await toastSays());
  check(await page.evaluate(() => (Persist.getFileById(Persist.getActiveFileId()) || {}).name === 'main.bel' && !!document.querySelector('dialog.lib-window-wrap[open]')),
    'and nothing else moves: main.bel stays open, the window stays');
  await page.click(W + '.lib-tree__item[data-path="can.elf"]', { button: 'right' });
  check(await until(() => /^Add to this project/.test((document.querySelector('dialog.lib-window-wrap .menu-root .menu') || {}).textContent || '')), 'a right-click on a file offers the same');

  // Added to a suite: in the suite's folder, at the head of its list.
  await page.click(W + '.lib-tree__item[data-path="iscan.bel"]', { button: 'right' });
  await until(() => /^Add to this project/.test((document.querySelector('dialog.lib-window-wrap .menu-root .menu') || {}).textContent || ''));
  await pickMenu('Add to a suite');
  check(await until(() => document.querySelectorAll('dialog.lib-window-wrap .menu-root .menu').length === 2), 'Add to a suite lists the project\'s suites');
  const suite = await page.evaluate(() => document.querySelector('dialog.lib-window-wrap .menu-root .menu:last-child .menu-item-label').textContent);
  await pickMenu(suite);
  check(await until((cfg) => {
    const dir = cfg.includes('/') ? cfg.slice(0, cfg.lastIndexOf('/') + 1) : '';
    const file = Persist.listFiles().find((f) => f.name === dir + 'iscan.bel');
    const list = Persist.listFiles().find((f) => f.name === cfg);
    return file && list && Persist.getFileText(list.id).trim().split(/\s+/)[0] === 'iscan.bel';
  }, suite), `the file goes in that suite's folder, first in its list (${suite})`);
  check(await until((cfg) => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('Added iscan.bel to ' + cfg + '.')), suite), 'and the toast names the suite', await toastSays());

  // A file put into the open one.
  await page.click(W + '.lib-tree__item[data-path="can.elf"]', { button: 'right' });
  await until(() => /^Add to this project/.test((document.querySelector('dialog.lib-window-wrap .menu-root .menu') || {}).textContent || ''));
  await pickMenu('Insert at bottom');
  check(await until(() => !document.querySelector('dialog.lib-window-wrap[open]')), 'Insert closes the window');
  check(await until((n) => CurrentEditor.getValue().length > n + 20, before), 'and the file\'s text is at the bottom of the open one');

  // The panel's search, then the window with the same words.
  await page.evaluate(() => { const b = document.querySelector('#library-search-wrap .hsearch__icon'); if (b) b.click(); });
  await page.focus('#library-search');
  await page.keyboard.type('reloaded');
  check(await until(() => /2 results/i.test((document.querySelector('.library-tree .lib-panel__label') || {}).textContent || '')), 'the panel searches the records');
  await page.click('#library-expand');
  check(await until(() => document.querySelector('dialog.lib-window-wrap[open] .lib-search__input') && document.querySelector('dialog.lib-window-wrap .lib-search__input').value === 'reloaded'
    && document.querySelectorAll('dialog.lib-window-wrap .lib-row').length === 2), 'the expand icon opens the window, on the same search');
  await page.click('dialog.lib-window-wrap .lib-row[data-record="poplmark-reloaded"]');
  check(await until(() => document.querySelector('dialog.lib-window-wrap .lib-rec[data-record="poplmark-reloaded"] .lib-line')), 'a record opens in the window');
  const acts = await page.evaluate(() => [...document.querySelectorAll('dialog.lib-window-wrap .lib-rec__acts [data-action]')].map((b) => b.dataset.action).join());
  check(acts === 'link,add,copy', `in the editor it offers the link, Add to this project, and Open a copy (${acts})`);
  await page.click('dialog.lib-window-wrap .lib-back');
  check(await until(() => document.querySelectorAll('dialog.lib-window-wrap .lib-row').length === 2), 'back to the window\'s catalogue, as it was');
  await shot('window');
  await page.keyboard.press('Escape');
  check(await until(() => document.querySelector('dialog.lib-window-wrap[open] .lib-search__input').value === ''
    && document.querySelectorAll('dialog.lib-window-wrap .lib-fund__item').length === 8), 'Escape in the search clears it first');
  await page.keyboard.press('Escape');
  check(await until(() => !document.querySelector('dialog.lib-window-wrap[open]')), 'then closes the window');

  // The palette in the editor.
  await page.evaluate(() => CommandPalette.open({ query: '/cut elim' }));
  check(await until(() => [...document.querySelectorAll('.jar-palette-item')].some((r) => /Cut elimination/.test(r.textContent))), 'the palette\'s "/" lists the records in the editor');
  await page.keyboard.press('Enter');
  check(await until(() => document.querySelector('dialog.lib-window-wrap[open] .lib-rec[data-record="cut-elim"]')), 'and opens one in the window');
  await page.keyboard.press('Escape');

  // An address that names no record says so, and offers the way back.
  await page.goto(`${BASE}/index.html?library=no-such-record`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(homeReady, { timeout: 30000 });
  check(await until(() => /nothing in the library at this address/i.test((document.querySelector('.lib-gone__text') || {}).textContent || '')),
    'an address naming no record says there is nothing there');
} catch (err) {
  crash = err;
}
if (crash) check(false, 'the probe ran to completion', String(crash && crash.stack || crash));
await finish();
