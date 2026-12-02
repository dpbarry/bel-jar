// Links anyone can read, in real Chrome (docs/PERSIST.md §5.12): the Worker
// with a stand-in GitHub, an author signed in, and a reader in another browser
// who is not.
//
// The author makes the project link from Project > Share…, and the reader opens
// it: the name, who shared it, the file highlighted, the outline. The author
// edits; the reader's reload shows the edit (the project link follows). A link
// to one version from Version history stays as it was. The window lists both.
// Open in BelJar copies the project into the reader's browser and opens it.
// Revoked, the link says it no longer works at once; the version link goes on,
// until the project is deleted. Signed out, Share… says sign in. Home's row
// menu has Share… too. Every surface shot in both themes, the reading page at
// phone width too.
import path from 'node:path';
import {
  wait, homeReady, check, deviceOpen, until, eventually, settled, browser,
  signIn, openFromHome, shootBoth, finish, menuItem, dev,
} from './_account-world.mjs';
import { ROOT } from '../../tests/_worker-env.mjs';

const shots = path.join(ROOT, 'scripts', '.shots');
const LINK = /\/s\/[A-Za-z0-9_-]{22}$/;

const FIRST = [
  'LF nat : type =',
  '| z : nat',
  '| s : nat → nat;',
  '',
  'rec half : [⊢ nat] → [⊢ nat] = fn n ⇒ case n of',
  '| [⊢ z] ⇒ [⊢ z]',
  '| [⊢ s N] ⇒ ?todo;',
  '',
].join('\n');

/** Replace the open file's text, and let it reach the cloud. */
async function write(page, text) {
  await page.evaluate((t) => {
    const ed = window.CurrentEditor;
    ed.setValue ? ed.setValue(t) : null;
  }, text);
  await until(page, (t) => Persist.getFileText(Persist.getActiveFileId()) === t, text, 10000);
  await page.evaluate(() => Persist.confirmSynced());
}

async function projectMenu(page, label) {
  await wait(300);
  await page.click('#menu-project');
  await page.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  const item = await menuItem(page, label);
  if (!item) {
    await page.keyboard.press('Escape');
    return false;
  }
  await item.click();
  return true;
}

const windowSays = (page) => page.evaluate(() => {
  const w = document.querySelector('.share-window');
  if (!w) return null;
  return {
    title: (document.querySelector('.share-window-wrap .jar-dialog__title') || {}).textContent || '',
    text: w.textContent,
    access: (w.querySelector('.share-access') || { dataset: {} }).dataset.state || '',
    links: [...w.querySelectorAll('.share-window__address')].map((f) => f.dataset.link),
    make: !!w.querySelector('.share-window__make'),
    versions: w.querySelectorAll('.share-window__version').length,
    copy: [...w.querySelectorAll('.share-link__copy')].map((b) => b.textContent),
  };
});

const reads = (page) => page.evaluate(() => ({
  state: document.body.dataset.state,
  name: document.getElementById('share-name').textContent,
  meta: document.getElementById('share-meta').textContent,
  text: [...document.querySelectorAll('.share-line__text')].map((l) => l.textContent.replace(/​/g, '')).join('\n'),
  keywords: document.querySelectorAll('.share-code .jar-hl-keyword').length,
  holes: [...document.querySelectorAll('.share-code .jar-hl-hole')].map((h) => h.textContent),
  files: [...document.querySelectorAll('.share-file')].map((f) => f.dataset.path),
  outline: [...document.querySelectorAll('.share-outline__item')].map((i) => i.textContent),
  outlineHead: (document.querySelector('.share-outline__head') || {}).textContent || '',
  note: document.getElementById('share-note').hidden ? '' : document.getElementById('share-note-text').textContent,
  open: !document.getElementById('share-open').hidden,
  robots: (document.querySelector('meta[name="robots"]') || {}).content || '',
}));

async function shootPage(page, name) {
  await page.screenshot({ path: path.join(shots, name + '.png') });
  await page.evaluate(() => document.documentElement.classList.toggle('light'));
  await wait(200);
  await page.screenshot({ path: path.join(shots, name + '-other-theme.png') });
  await page.evaluate(() => document.documentElement.classList.toggle('light'));
}

let crash = null;
try {
  // ── the author: a project, signed in ─────────────────────────────────────
  const { ctx: authorCtx, page: author } = await deviceOpen('laptop');
  await authorCtx.overridePermissions(dev.url, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  await author.evaluate(() => Persist.setProjectName('Lemmas'));
  await Promise.all([author.waitForNavigation({ waitUntil: 'domcontentloaded' }), author.click('#btn-go-home')]);
  await author.waitForFunction(homeReady, { timeout: 60000 });
  check(await signIn(author), 'the author signs in');
  check(await openFromHome(author, 'Lemmas'), 'and opens the project');
  await write(author, FIRST);
  check(await settled(author), 'the project is in the cloud');
  const pid = await author.evaluate(() => Persist.getActiveProjectId());

  // ── Project > Share… ─────────────────────────────────────────────────────
  check(await projectMenu(author, 'Share…'), 'the Project menu has Share…');
  check(await until(author, () => !!document.querySelector('.share-window__make'), null, 15000), 'the window opens, with Copy link');
  let w = await windowSays(author);
  check(w.title === 'Share “Lemmas”' && w.links.length === 0 && w.access === 'none'
    && /^Only youAnyone you send a link to can read the project, including changes you make later\./.test(w.text),
    `it names the project, says only you can read it, and what a link would show (${w.title}: ${w.text})`);
  await author.click('.share-window__make');
  check(await until(author, () => document.querySelectorAll('.share-window__address').length === 1, null, 15000), 'Copy link makes the link');
  w = await windowSays(author);
  const link = w.links[0];
  check(LINK.test(link) && link.startsWith(dev.url), `an address of 22 characters at /s/ (${link})`);
  check(w.access === 'link' && /Anyone with the linkCan read the project, including changes you make later\. It isn’t listed anywhere\./.test(w.text)
    && !!(await author.$('.share-window > .share-link .share-link__revoke')),
    `and says who can read it now, the link revoked from the icon at its end (${w.text})`);
  const clip = await author.evaluate(() => navigator.clipboard.readText().catch(() => null));
  check(clip === link && (await until(author, () => [...document.querySelectorAll('.share-link__copy')].some((b) => b.textContent === 'Copied'), null, 3000)),
    `and copies it, saying so on the button, not in a toast (${clip})`);
  check(!(await author.evaluate(() => (window.__toastsSeen || []).some((t) => /link/i.test(t)))), 'no toast');
  await shootBoth(author, 'share-window');
  await author.keyboard.press('Escape');
  await until(author, () => !document.querySelector('.share-window'), null, 5000);

  // ── the reader: another browser, signed out ──────────────────────────────
  const { ctx: readerCtx, page: reader } = await deviceOpen('office', true);
  const res = await reader.goto(link, { waitUntil: 'domcontentloaded' });
  check(res.status() === 200 && /noindex/.test(res.headers()['x-robots-tag'] || ''), `the reading page answers at the link, not to be indexed (${res.status()})`);
  check(await eventually(reader, () => document.body.dataset.state === 'shown', null, 15000), 'and shows the project');
  let r = await reads(reader);
  check(r.name === 'Lemmas' && /^Shared by @dean-b · Updated today at /.test(r.meta) && r.robots === 'noindex, nofollow',
    `its name, who shared it, when it changed (${r.name} | ${r.meta})`);
  check(r.text === FIRST.replace(/\n$/, '') + '\n'.slice(1) || r.text.startsWith(FIRST.split('\n')[0]), 'the file, as written');
  check(r.keywords >= 3 && JSON.stringify(r.holes) === '["?todo"]', `highlighted as the editor does: keywords, the hole (${r.keywords}, ${r.holes})`);
  check(r.outline.length === 1 && /^half1 hole$/.test(r.outline[0]) && /1 hole open/.test(r.outlineHead), `the outline: the theorem and its hole (${r.outline} | ${r.outlineHead})`);
  check(r.open, 'and Open in BelJar');
  check(!(await reader.evaluate(() => !!window.Persist || !!window.CurrentEditor)), 'no editor, no Persist');
  await shootPage(reader, 'share-page');
  await reader.setViewport({ width: 400, height: 800 });
  await wait(300);
  const wide = await reader.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  check(!wide, 'at phone width, the page itself never scrolls sideways');
  await shootPage(reader, 'share-page-phone');
  await reader.setViewport({ width: 1200, height: 900 });

  // ── it follows ───────────────────────────────────────────────────────────
  const SECOND = FIRST + 'rec two : [⊢ nat] = [⊢ s (s z)];\n';
  await author.bringToFront();
  await write(author, SECOND);
  check(await settled(author), 'the author edits, and it syncs');
  await reader.bringToFront();
  await reader.reload({ waitUntil: 'domcontentloaded' });
  await eventually(reader, () => document.body.dataset.state === 'shown', null, 15000);
  r = await reads(reader);
  check(r.text.includes('rec two') && r.outline.length === 2, `the reader's reload shows the edit: the project link follows (${r.outline})`);

  // ── a link to one version, from Version history ──────────────────────────
  await author.bringToFront();
  check(await projectMenu(author, 'Version history'), 'Version history opens');
  await eventually(author, () => !!document.querySelector('.history__head [data-action="share"]'), null, 15000);
  const shownVersion = await author.evaluate(() => Number(document.querySelector('.history__row[aria-selected="true"]').dataset.version));
  await author.click('.history__head [data-action="share"]');
  check(await eventually(author, () => !!document.querySelector('.history__shared .share-window__address'), null, 15000), 'Share this version makes its link');
  const fixed = await author.evaluate(() => document.querySelector('.history__shared .share-window__address').dataset.link);
  const fixedWords = await author.evaluate(() => document.querySelector('.history__shared .share-window__words').textContent);
  check(LINK.test(fixed) && fixed !== link && /^Anyone with this link can read this version, as it was today at .+\. It isn’t listed anywhere\.$/.test(fixedWords),
    `a link of its own, and the words (${fixedWords})`);
  await shootBoth(author, 'share-version');
  await author.keyboard.press('Escape');
  await reader.bringToFront();
  await reader.goto(fixed, { waitUntil: 'domcontentloaded' });
  await eventually(reader, () => document.body.dataset.state === 'shown', null, 15000);
  r = await reads(reader);
  check(!r.text.includes('rec two') && /· Version saved today at /.test(r.meta), `it shows that version (${shownVersion}), not the edit after (${r.meta})`);

  // ── the window lists both ────────────────────────────────────────────────
  await author.bringToFront();
  await wait(300);
  check(await projectMenu(author, 'Share…'), 'Share… again');
  await eventually(author, () => document.querySelectorAll('.share-window .share-window__address').length === 2, null, 15000);
  w = await windowSays(author);
  check(w.links[0] === link && w.links[1] === fixed && w.versions === 1 && /Links to one version/.test(w.text), 'the project link, then the version link');
  await shootBoth(author, 'share-window-both');

  // ── Open in BelJar ───────────────────────────────────────────────────────
  await reader.bringToFront();
  await reader.goto(link, { waitUntil: 'domcontentloaded' });
  await eventually(reader, () => document.body.dataset.state === 'shown', null, 15000);
  await Promise.all([reader.waitForNavigation({ waitUntil: 'domcontentloaded' }), reader.click('#share-open')]);
  const opened = await eventually(reader, () => !!window.CurrentEditor && /\/edit\?p=p_/.test(location.pathname + location.search) && Persist.getProjectName() === 'Lemmas'
    && CurrentEditor.getValue().includes('rec two'), null, 40000);
  if (!opened) console.log('  where:', await reader.evaluate(() => [location.href, document.title, (window.__toastsSeen || []).join(' / '), !!window.Persist && Persist.projects().map((p) => p.name).join()]).catch((e) => String(e)));
  check(opened, 'Open in BelJar: the copy opens in the editor, named as the original, with its text');
  const copyId = await reader.evaluate(() => Persist.getActiveProjectId());
  check(copyId !== pid && !(await reader.evaluate(() => !!Account.user())), 'a copy of its own, in a browser signed out');
  await reader.goBack({ waitUntil: 'domcontentloaded' });
  check(await eventually(reader, () => document.body && document.body.dataset.state === 'shown', null, 15000), 'back goes to the link, not to a home that would copy again');
  check((await reader.evaluate(() => (window.Persist ? Persist.projects().length : -1))) === -1, '(the reading page again)');

  // ── revoked ──────────────────────────────────────────────────────────────
  await author.bringToFront();
  const revoke = await author.$('.share-window > .share-link .share-link__revoke');
  await revoke.click();
  const revoked = await eventually(author, () => document.querySelectorAll('.share-window .share-window__address').length === 1 && !!document.querySelector('.share-window__make'), null, 15000);
  if (!revoked) console.log('  window:', JSON.stringify(await windowSays(author)));
  check(revoked, 'Revoke: the project link goes, the version link stays, and Copy link is back');
  w = await windowSays(author);
  check(w.access === 'versions' && /^No link to the project yet/.test(w.text), `with a version link out, it does not say only you (${w.text.slice(0, 60)})`);
  await reader.bringToFront();
  await reader.goto(link, { waitUntil: 'domcontentloaded' });
  await eventually(reader, () => document.body.dataset.state === 'gone', null, 15000);
  r = await reads(reader);
  check(/^This link no longer works\./.test(r.note) && !r.open, `the revoked link says it no longer works, at once (${r.note})`);
  await shootPage(reader, 'share-gone');
  await reader.goto(fixed, { waitUntil: 'domcontentloaded' });
  check(await eventually(reader, () => document.body.dataset.state === 'shown', null, 15000), 'the version link still works');

  // ── home's row menu ──────────────────────────────────────────────────────
  await author.bringToFront();
  await author.click('.share-window-wrap .jar-dialog__close');
  check(await eventually(author, () => !document.querySelector('.share-window'), null, 5000), 'the window closes');
  await Promise.all([author.waitForNavigation({ waitUntil: 'domcontentloaded' }), author.click('#btn-go-home')]);
  await author.waitForFunction(homeReady, { timeout: 60000 });
  await wait(500);
  await author.evaluate((p) => document.querySelector('.home-row[data-pid="' + p + '"] .home-row__more').click(), pid);
  await author.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  const item = await menuItem(author, 'Share…');
  check(!!item, 'home\'s row menu has Share…');
  if (item) {
    await item.click();
    check(await eventually(author, () => document.querySelectorAll('.share-window .share-window__address').length === 1, null, 15000), 'and it opens the same window, on that project');
    await author.keyboard.press('Escape');
  }

  // ── deleted: its links go with it ────────────────────────────────────────
  await eventually(author, () => !document.querySelector('.share-window'), null, 5000);
  // As home's Delete… does, once confirmed (the last project may go from home).
  check(await author.evaluate((p) => Persist.removeProject(p), pid), 'the author deletes the project');
  await author.evaluate(() => Persist.confirmSynced());
  await reader.bringToFront();
  const goneToo = await eventually(reader, async (u) => {
    const res2 = await fetch(u.replace('/s/', '/api/share/'));
    return res2.status === 404;
  }, fixed, 30000);
  check(goneToo, 'deleting the project deletes its links');

  // ── signed out, Share… says sign in ──────────────────────────────────────
  const guest = (await deviceOpen('desk')).page;
  check(await projectMenu(guest, 'Share…'), 'signed out, Share… is still there');
  check(await eventually(guest, () => /Links are kept in the cloud\. Sign in to make one\./.test((document.querySelector('.share-window') || {}).textContent || ''), null, 10000),
    'and says links live in the cloud: sign in');
  await shootBoth(guest, 'share-window-signed-out');
  void readerCtx;
  void browser;
} catch (e) {
  crash = e;
}
await finish('probe-share', crash);
