// Collaborators (docs/PERSIST.md §5.13), in real Chrome: the Worker with a
// stand-in GitHub, and two people, each in a browser of their own.
//
// The owner (Dean-B) invites new-person by handle before they have ever
// signed in; new-person signs in on another browser and finds the project on
// home, "Shared by @Dean-B". Each edits; each sees the other's edit. They
// leave from Share…, and come back by the invite link. A browser signed out is
// told to sign in. The owner removes them: the project goes from their browser.
import {
  wait, ready, homeReady, check, deviceOpen, until, settled, signIn, openFromHome,
  menuItem, shootBoth, finish, gh, dev,
} from './_account-world.mjs';

/** Replace the open file's text, as a person does, and let it reach the cloud. */
async function draft(page, text) {
  await page.click('.cm-content');
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.type(text);
  await until(page, (t) => Persist.getFileText(Persist.getActiveFileId()) === t, text, 10000);
  await page.evaluate(() => Persist.confirmSynced());
}

async function openShare(page) {
  await wait(300);
  await page.click('#menu-project');
  await page.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  const item = await menuItem(page, 'Share…');
  if (!item) return false;
  await item.click();
  return until(page, () => !!document.querySelector('.share-people .share-person'), null, 15000);
}

// Each row's parts with a space between them; handles as the server keeps them (GitHub's, compared without case).
const people = (page) => page.evaluate(() => [...document.querySelectorAll('.share-person')].map((r) => [...r.querySelectorAll('.share-person__handle, .share-person__role')].map((n) => n.textContent).join(' ').toLowerCase()));
const closeShare = (page) => page.evaluate(() => { const b = document.querySelector('.share-window-wrap .jar-dialog__close'); if (b) b.click(); });
const rowsOnHome = (page) => page.evaluate(() => [...document.querySelectorAll('#home .home-row')].map((r) => r.querySelector('.home-row__open').textContent.replace(/\s+/g, ' ').trim()));

let crash = null;
try {
  // ── the owner's project, and an invitation to someone not yet here ───────
  gh.signIn('dean');
  const laptop = (await deviceOpen('laptop')).page;
  await laptop.evaluate(() => Persist.setProjectName('Pair work'));
  await Promise.all([laptop.waitForNavigation({ waitUntil: 'domcontentloaded' }), laptop.click('#btn-go-home')]);
  await laptop.waitForFunction(homeReady, { timeout: 60000 });
  check(await signIn(laptop), 'the owner signs in');
  check(await openFromHome(laptop, 'Pair work'), 'and opens the project');
  await draft(laptop, 'first line\n');
  check(await settled(laptop), 'it is in the cloud');
  const pid = await laptop.evaluate(() => Persist.getActiveProjectId());

  check(await openShare(laptop), 'Share… shows People');
  let seen = await people(laptop);
  check(seen.length === 1 && /@dean-b owner, you/.test(seen[0]) && !!(await laptop.$('.share-invite__field')),
    `the owner alone, and a field to invite by handle (${seen.join(' | ')})`);
  await laptop.type('.share-invite__field', 'new-person');
  await laptop.click('.share-invite__go');
  check(await until(laptop, () => [...document.querySelectorAll('.share-person')].some((r) => /@new-person\s*Invited/.test(r.textContent)), null, 10000),
    'invited by handle before ever signing in: they wait as Invited');
  await laptop.type('.share-invite__field', 'not a handle!');
  await laptop.click('.share-invite__go');
  check(await until(laptop, () => /isn’t a GitHub handle/.test((document.querySelector('.share-people .share-window__problem') || {}).textContent || ''), null, 10000),
    'a handle GitHub could not have is said so, under the field');
  await shootBoth(laptop, 'collab-owner');
  await closeShare(laptop);

  // ── they sign in, elsewhere, and find it on home ──────────────────────────
  gh.signIn('newcomer');
  const desk = (await deviceOpen('desk', true)).page;
  check(await signIn(desk), 'new-person signs in, in a browser of their own');
  check(await until(desk, () => [...document.querySelectorAll('#home .home-row')].some((r) => /Pair work/.test(r.textContent) && /Shared by @dean-b/i.test(r.textContent)), null, 30000),
    `the project is on their home, saying whose it is (${(await rowsOnHome(desk)).join(' | ')})`);
  check(await openFromHome(desk, 'Pair work') && (await desk.evaluate(() => CurrentEditor.getValue())) === 'first line\n', 'and opens, with the owner\'s text');
  await draft(desk, 'first line\nsecond line, by new-person\n');
  check(await settled(desk), 'their edit goes up');
  await laptop.evaluate(() => Persist.syncNow());
  check(await until(laptop, () => CurrentEditor.getValue() === 'first line\nsecond line, by new-person\n', null, 30000), 'and reaches the owner');
  await draft(laptop, 'first line, by Dean-B\nsecond line, by new-person\n');
  check(await settled(laptop), 'the owner edits back');
  await desk.evaluate(() => Persist.syncNow());
  check(await until(desk, () => CurrentEditor.getValue() === 'first line, by Dean-B\nsecond line, by new-person\n', null, 30000), 'and it reaches them');

  check(await openShare(desk), 'a collaborator opens Share… too');
  seen = await people(desk);
  check(seen.some((s) => /@dean-b owner$/.test(s)) && seen.some((s) => /@new-person you/.test(s)) && !(await desk.$('.share-invite__field')) && !!(await desk.$('.share-person__leave')),
    `they see who is on it, Leave on their own row, and no way to invite (${seen.join(' | ')})`);
  await shootBoth(desk, 'collab-member');

  // ── they leave, and come back by the invite link ───────────────────────────
  await closeShare(desk);
  check(await openShare(laptop), 'the owner opens Share… again');
  await laptop.click('.share-slot--collab');
  check(await until(laptop, () => !!document.querySelector('.share-collab .share-link .share-link__revoke'), null, 10000), 'under Invitation link, Copy link makes the link, shown as the reading link is, with its revoke icon');
  const joinId = await laptop.evaluate(async (p) => (await Persist.projectPeople(p)).link, pid);
  await closeShare(laptop);

  check(await openShare(desk), 'Share… on the collaborator\'s side');
  await Promise.all([desk.waitForNavigation({ waitUntil: 'domcontentloaded' }), desk.click('.share-person__leave')]);
  await desk.waitForFunction(homeReady, { timeout: 60000 });
  check(await until(desk, () => ![...document.querySelectorAll('#home .home-row')].some((r) => /Pair work/.test(r.textContent)), null, 15000),
    'Leave: home, and the project is gone from their list');
  const afterLeave = await laptop.evaluate(async (p) => (await Persist.projectPeople(p)).members.map((m) => m.handle), pid);
  check(!afterLeave.length, `the owner's list no longer has them (${afterLeave.join()})`);

  await desk.goto(dev.url + '/j/' + joinId, { waitUntil: 'domcontentloaded' });
  check(await until(desk, (p) => !!window.Routes && !!window.Persist && Routes.pageOf(location) === 'edit' && Persist.getActiveProjectId() === p, pid, 40000),
    'the invite link, signed in: they are on it again, and the project opens');

  const office = (await deviceOpen('office', true)).page;
  await office.goto(dev.url + '/j/' + joinId, { waitUntil: 'domcontentloaded' });
  await office.waitForFunction(homeReady, { timeout: 60000 });
  check(await until(office, () => /join the project you were invited to/.test(document.body.textContent), null, 15000),
    'the invite link, signed out: it says to sign in to join');

  // ── the owner removes them ────────────────────────────────────────────────
  check(await openShare(laptop), 'Share… on the owner\'s side');
  await laptop.evaluate(() => {
    const row = [...document.querySelectorAll('.share-person')].find((r) => /@new-person/.test(r.textContent));
    row.querySelector('.share-person__remove').click();
  });
  check(await until(laptop, () => ![...document.querySelectorAll('.share-person')].some((r) => /@new-person/.test(r.textContent)), null, 10000), 'the owner removes them');
  await desk.evaluate(() => Persist.syncNow());
  check(await until(desk, (p) => !!window.Persist && !Persist.projects().some((x) => x.id === p), pid, 30000), 'and at their next round the project leaves their browser');
  check(await laptop.evaluate(() => CurrentEditor.getValue()) === 'first line, by Dean-B\nsecond line, by new-person\n', 'what they wrote stays in the project');

  // ── the owner deletes the account, and gives the project away first ───────
  check((await laptop.evaluate((p) => Persist.invitePerson(p, 'new-person'), pid)).ok, 'invited again (they have an account now: on it at once)');
  await desk.evaluate(() => Persist.syncNow());
  check(await until(desk, (p) => !!window.Persist && Persist.projects().some((x) => x.id === p && x.sharedBy), pid, 30000), 'and it is back in their browser');
  await laptop.evaluate(() => SettingsUI.open('account'));
  await until(laptop, () => !!document.querySelector('.jar-settings__action-btn--danger'), null, 10000);
  await (await laptop.$('.jar-settings__action-btn--danger')).click();
  await until(laptop, () => !!document.querySelector('.jar-prompt-dialog__btn.is-danger'), null, 5000);
  await wait(500);
  await laptop.click('.jar-prompt-dialog__btn.is-danger');
  check(await until(laptop, () => [...document.querySelectorAll('dialog[open] .jar-prompt-dialog__btn')].some((b) => b.textContent.trim() === 'Give to @new-person'), null, 15000),
    'Delete account asks, for a project with people on it, whether to give it to one of them');
  const offered = await laptop.evaluate(() => [...[...document.querySelectorAll('dialog[open]')].pop().querySelectorAll('.jar-prompt-dialog__btn')].map((b) => b.textContent.trim()));
  check(offered.join() === 'Give to @new-person,Delete it', `each person, or delete it (${offered.join(' | ')})`);
  await wait(500);
  await shootBoth(laptop, 'collab-hand-over');
  await Promise.all([laptop.waitForNavigation({ waitUntil: 'domcontentloaded' }), laptop.evaluate(() => {
    [...[...document.querySelectorAll('dialog[open]')].pop().querySelectorAll('.jar-prompt-dialog__btn')].find((b) => b.textContent.trim() === 'Give to @new-person').click();
  })]);
  await laptop.waitForFunction(homeReady, { timeout: 60000 });
  check(await until(laptop, () => !Account.user(), null, 15000), 'the account is deleted');
  await desk.evaluate(() => Persist.syncNow());
  check(await until(desk, (p) => !!window.Persist && Persist.projects().some((x) => x.id === p && !x.sharedBy), pid, 30000),
    'and the project is new-person\'s now: still in their browser, no longer someone else\'s');
  check((await desk.evaluate(async (p) => (await Persist.projectPeople(p)).owner, pid)).toLowerCase() === 'new-person', 'the cloud says so too');
  void ready;
} catch (e) {
  crash = e;
}
await finish('probe-collab', crash);
