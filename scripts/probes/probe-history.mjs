// Version history and restore, in real Chrome (plan v6 c6): the Worker with a
// stand-in GitHub, and two devices of one account.
//
// The laptop writes three drafts, each a version in the cloud. Version history
// (from the edit history's head on the laptop, from the Project menu on the
// desk) lists them, newest first, the one before the current open
// and set beside the project as it is now; Restore makes the first draft the
// newest version: the laptop's editor shows it at once, and the desk, with the
// project open, gets it at its next round, as any edit. Every version is still
// in the list. Signed out, the Project menu has no Version history.
import {
  UA, wait, ready, homeReady, check, deviceOpen, until, eventually, settled,
  signIn, openFromHome, shootBoth, finish,
} from './_account-world.mjs';

/** Replace the open file's text, as a person does, and let it reach the cloud as its own version. */
async function draft(page, text) {
  await page.click('.cm-content');
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.type(text);
  await until(page, (t) => Persist.getFileText(Persist.getActiveFileId()) === t, text, 10000);
  await page.evaluate(() => Persist.confirmSynced());
}

const editorText = (page) => page.evaluate(() => CurrentEditor.getValue());

async function openHistory(page) {
  await wait(300);
  await page.click('#menu-project');
  await page.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  const items = await page.$$('.menu-item');
  let item = null;
  for (const it of items) if ((await it.evaluate((e) => e.textContent.trim())) === 'Version history') item = it;
  if (!item) {
    await page.keyboard.press('Escape');
    return false;
  }
  await item.click();
  return until(page, () => document.querySelectorAll('.history__row').length > 0 && !!document.querySelector('.history__head'), null, 15000);
}

/**
 * The other way in: the edit history's head, where a count of steps used to be.
 * Where the link sits, then what a click does: the edit history goes, Version history opens.
 */
async function openFromEdits(page) {
  await page.click('.jar-strip__seg--history');
  const shown = await until(page, () => {
    const v = document.querySelector('.jar-hist__versions');
    return !!v && !v.hidden;
  }, null, 5000);
  if (!shown) return { ok: false, head: null };
  const head = await page.evaluate(() => {
    const h = document.querySelector('.jar-hist__head');
    const hb = h.getBoundingClientRect();
    const t = document.querySelector('.jar-hist__title').getBoundingClientRect();
    const r = document.querySelector('.jar-hist__versions').getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(h).paddingRight);
    return {
      text: h.innerText.replace(/\s+/g, ' ').trim(),
      corner: Math.abs(hb.right - pad - r.right) <= 1.5,
      oneLine: r.left > t.right && Math.abs(t.bottom - r.bottom) <= 2,
    };
  });
  await page.click('.jar-hist__versions');
  const ok = await until(page, () => !document.querySelector('.jar-hist')
    && document.querySelectorAll('.history__row').length > 0 && !!document.querySelector('.history__head'), null, 15000);
  return { ok, head };
}

const listed = (page) => page.evaluate(() => ({
  rows: [...document.querySelectorAll('.history__row')].map((r) => ({
    v: Number(r.dataset.version),
    day: r.closest('.history__day').getAttribute('aria-label'),
    when: r.querySelector('.history__when').textContent,
    tag: (r.querySelector('.history__tag') || {}).textContent || '',
    text: r.textContent,
    on: r.getAttribute('aria-selected') === 'true',
  })),
  diff: [...document.querySelectorAll('.history__view .review-diff__line')].map((l) => l.className.replace('review-diff__line ', '') + ':' + l.textContent),
  restore: !!document.querySelector('.history__head [data-action="restore"]'),
}));

let crash = null;
try {
  // ── a project with three drafts ─────────────────────────────────────────
  const laptop = (await deviceOpen('laptop')).page;
  await laptop.evaluate(() => Persist.setProjectName('Thesis'));
  await Promise.all([laptop.waitForNavigation({ waitUntil: 'domcontentloaded' }), laptop.click('#btn-go-home')]);
  await laptop.waitForFunction(homeReady, { timeout: 60000 });
  check(await signIn(laptop), 'the laptop signs in');
  check(await openFromHome(laptop, 'Thesis'), 'and opens its project');
  await draft(laptop, 'first draft\n');
  await draft(laptop, 'second draft\n');
  await draft(laptop, 'third draft\n');
  check(await settled(laptop), 'three drafts, each in the cloud');
  const pid = await laptop.evaluate(() => Persist.getActiveProjectId());

  const desk = (await deviceOpen('desk', true)).page;
  check(await signIn(desk), 'the desk signs in to the same account');
  await until(desk, () => document.querySelectorAll('#home .home-row').length === 1, null, 30000);
  check(await openFromHome(desk, 'Thesis') && (await editorText(desk)) === 'third draft\n', 'and has the project open, at the third draft');

  // ── Version history ──────────────────────────────────────────────────────
  await laptop.bringToFront();
  const fromEdits = await openFromEdits(laptop);
  check(fromEdits.head && fromEdits.head.text === 'Edit history Version history' && fromEdits.head.corner && fromEdits.head.oneLine,
    `the edit history's head says Edit history, and Version history in its right corner where the count was (${JSON.stringify(fromEdits.head)})`);
  check(fromEdits.ok, 'clicking it closes the edit history and opens Version history');
  let seen = await listed(laptop);
  const versions = seen.rows.map((r) => r.v);
  check(versions.length >= 3 && versions.every((v, i) => i === 0 || v < versions[i - 1]), `the versions, newest first (${versions.join(', ')})`);
  check(seen.rows[0].tag === 'Current' && seen.rows.slice(1).every((r) => r.tag === '' && r.text === r.when)
    && seen.rows.every((r) => r.day === 'Today' && /^\d/.test(r.when)),
    `under Today, each says its time and nothing else, and the newest says it is current (${JSON.stringify(seen.rows.slice(0, 2))})`);
  check(seen.rows[1].on && seen.restore && seen.diff.some((d) => d === 'is-theirs:−third draft') && seen.diff.some((d) => d === 'is-mine:+second draft'),
    `the one before is open, set beside the project now: − now, + that version (${seen.diff.join(' | ')})`);

  // The list is a listbox, in the app with its keymaps: Up opens the newer version, Down comes back.
  await laptop.focus('.history__row[aria-selected="true"]');
  await laptop.keyboard.press('ArrowUp');
  const upOk = await until(laptop, (v) => {
    const r = document.querySelector('.history__row[aria-selected="true"]');
    return !!r && Number(r.dataset.version) === v && document.activeElement === r
      && document.querySelectorAll('.history__row[tabindex="0"]').length === 1
      && /The same as the project is now/.test(document.querySelector('.history__view').textContent);
  }, versions[0], 10000);
  await laptop.keyboard.press('ArrowDown');
  const downOk = await until(laptop, (v) => {
    const r = document.querySelector('.history__row[aria-selected="true"]');
    return !!r && Number(r.dataset.version) === v && document.activeElement === r
      && [...document.querySelectorAll('.history__view .review-diff__line')].some((l) => l.textContent === '+second draft');
  }, versions[1], 10000);
  check(upOk && downOk, 'Up opens the newer version and Down comes back, the focus on the chosen row, the only one Tab reaches');
  await shootBoth(laptop, 'version-history');

  // The first draft: chosen, and restored.
  const first = Math.min(...versions.filter((v) => v > 0));
  const firstRow = await laptop.$(`.history__row[data-version="${first}"]`);
  await firstRow.click();
  await until(laptop, (v) => {
    const row = document.querySelector(`.history__row[data-version="${v}"]`);
    return row && row.getAttribute('aria-selected') === 'true' && [...document.querySelectorAll('.review-diff__line')].some((l) => l.textContent === '+first draft');
  }, first, 10000);
  seen = await listed(laptop);
  check(seen.diff.includes('is-mine:+first draft'), 'choosing another shows it');
  await laptop.click('.history__head [data-action="restore"]');
  check(await until(laptop, () => !document.querySelector('.history'), null, 20000), 'Restore asks nothing, and the window goes');
  check(await until(laptop, () => CurrentEditor.getValue() === 'first draft\n', null, 10000), 'the editor shows the first draft at once');
  const after = await eventually(laptop, async (p) => {
    const h = await Persist.projectHistory(p);
    return !!h && h.length === 4 && h[0].files === 1;
  }, pid, 20000);
  check(after, 'and it is in the cloud as a fourth version: nothing was deleted');

  // The desk: at its next round (returning to the tab asks for one), it has it.
  await desk.bringToFront();
  await desk.evaluate(() => Persist.syncNow());
  check(await until(desk, () => CurrentEditor.getValue() === 'first draft\n', null, 30000), 'the other device, with the project open, gets the restore as any edit');
  check(await openHistory(desk), 'its Version history opens too, from Project > Version history');
  seen = await listed(desk);
  check(seen.rows.length === 4, `listing every version, the restore among them (${seen.rows.map((r) => r.v).join(', ')})`);

  // ── signed out, no history ───────────────────────────────────────────────
  const guest = (await deviceOpen('office')).page;
  await guest.click('#menu-project');
  await guest.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  const labels = await guest.evaluate(() => [...document.querySelectorAll('.menu-item')].map((m) => m.textContent.trim()));
  check(labels.includes('Download project') && !labels.includes('Version history'), 'signed out, the Project menu has no Version history: the versions are the cloud\'s');
  await guest.keyboard.press('Escape');
  const offered = await guest.evaluate(() => Commands.list({ available: true }).some((c) => c.id === 'project.history'));
  const known = await guest.evaluate(() => Commands.list({}).some((c) => c.id === 'project.history'));
  check(known && !offered, 'nor does the palette offer it, though the command is there');
  void ready;
} catch (e) {
  crash = e;
}
await finish('probe-history', crash);
