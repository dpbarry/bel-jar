// Where you are signed in, Sign out there, and Delete account, in real Chrome
// (plan v6 c3, docs/PERSIST.md §5): the Worker (wrangler dev, the site and the
// API) with a stand-in GitHub, and three devices of one account (browser
// contexts, each its own storage and cookies), each named by its browser.
//
// Settings > Account lists the devices, this browser first. Sign out there
// ends another device's session: that device, with an editor open, hears it at
// its next round and goes home signed out; what the cloud has leaves it, what
// it lacks stays. Delete account asks once, then everything goes from the
// cloud and every device is signed out; projects stay in each browser as its
// own, and an editor open on another device stays where it is.
import {
  UA, wait, ready, homeReady, check, errors, dev, deviceOpen, until, eventually, settled,
  signIn, openFromHome, typeAtEnd, devicesListed, shootBoth, finish,
} from './_account-world.mjs';

let crash = null;
try {
  // ── three devices of one account ─────────────────────────────────────────
  const laptop = (await deviceOpen('laptop')).page;
  await laptop.evaluate(() => {
    Persist.setFileText(Persist.getActiveFileId(), '% kept work\n');
    Persist.setProjectName('Kept work');
    Persist.createProjectWithFiles('Synced away', [{ name: 'away.bel', text: '% synced away\n' }]);
  });
  await Promise.all([laptop.waitForNavigation({ waitUntil: 'domcontentloaded' }), laptop.click('#btn-go-home')]);
  await laptop.waitForFunction(homeReady, { timeout: 60000 });
  check(await signIn(laptop), 'the laptop signs in');
  check(await until(laptop, () => Persist.syncSummary().state === 'synced', null, 30000), 'and its two projects reach the cloud');

  const desk = (await deviceOpen('desk', true)).page;
  check(await signIn(desk), 'a second device signs in to the same account');
  check(await until(desk, () => document.querySelectorAll('#home .home-row').length === 2, null, 30000), 'and has both projects');
  check(await openFromHome(desk, 'Kept work'), 'it opens one');
  await settled(desk);

  const office = (await deviceOpen('office', true)).page;
  check(await signIn(office), 'a third signs in too');
  check(await until(office, () => document.querySelectorAll('#home .home-row').length === 2, null, 30000), 'with both projects');
  check(await openFromHome(office, 'Synced away'), 'and opens one');
  await settled(office);

  // ── Settings > Account: Devices ──────────────────────────────────────────
  await laptop.bringToFront();
  await laptop.goto(dev.url + '/edit', { waitUntil: 'domcontentloaded' });
  await laptop.waitForFunction(ready, { timeout: 60000 });
  // From the avatar, as a person does: it is there once the account is known.
  await until(laptop, () => !!Account.user(), null, 15000);
  await laptop.evaluate(() => SettingsUI.open('account'));
  check(await until(laptop, () => document.querySelectorAll('.jar-settings__devices .jar-settings__action-row').length === 3, null, 10000),
    'Settings > Account lists the three devices');
  if (!(await devicesListed(laptop)).length) console.log('    panel:', await laptop.evaluate(() => (document.querySelector('.jar-settings__panel[data-category="account"]') || {}).textContent));
  let listed = await devicesListed(laptop);
  check(listed[0].session === 'current' && listed[0].label === 'Chrome on Windows' && listed[0].detail === 'This browser' && listed[0].button === null,
    `this browser first, named, with no button of its own (${JSON.stringify(listed[0])})`);
  check(listed.slice(1).every((d) => d.session === 'other' && d.button === 'Sign out' && d.detail === 'Used in the last hour')
    && listed.some((d) => d.label === 'Firefox on Linux') && listed.some((d) => d.label === 'Edge on Windows'),
  `the others named by their browsers, each with Sign out (${JSON.stringify(listed.slice(1))})`);
  const panel = await laptop.evaluate(() => {
    const heads = [...document.querySelectorAll('.jar-settings__panel[data-category="account"] .jar-settings__section-head')].map((h) => h.textContent);
    const del = document.querySelector('.jar-settings__action-btn--danger');
    return { heads, del: del && del.textContent, red: del && getComputedStyle(del).color };
  });
  check(panel.heads.join(',').endsWith('Devices,Your data') && panel.del === 'Delete account' && ((c) => !!c && c[0] > c[1] + 60 && c[0] > c[2] + 60)((/rgb\((\d+), (\d+), (\d+)\)/.exec(panel.red || '') || []).slice(1).map(Number)),
    `then Your data, with Delete account in red words (${JSON.stringify(panel)})`);
  await laptop.evaluate(() => {
    const box = document.querySelector('.jar-settings__devices');
    box.previousElementSibling.scrollIntoView({ block: 'start' });
  });
  await wait(300);
  await shootBoth(laptop, 'settings-devices');

  // ── Sign out there ───────────────────────────────────────────────────────
  const deskRow = await laptop.evaluateHandle(() => [...document.querySelectorAll('.jar-settings__devices .jar-settings__action-row')]
    .find((r) => r.querySelector('.jar-dialog__setting-label').textContent === 'Firefox on Linux'));
  await (await deskRow.asElement().$('.jar-settings__action-btn')).click();
  check(await until(laptop, () => document.querySelectorAll('.jar-settings__devices .jar-settings__action-row').length === 2, null, 10000),
    'Sign out there: its row goes');
  // The desk, still open on a project, types: its next round is refused, and it follows.
  await desk.bringToFront();
  await typeAtEnd(desk, '\n% typed after it was signed out\n');
  const followed = await eventually(desk, () => !!window.Home && !Account.user() && document.getElementById('btn-account').getAttribute('aria-label') === 'Sign in', null, 40000);
  check(followed, 'the device signed out there hears it at its next round, and goes home signed out');
  await desk.waitForFunction(homeReady, { timeout: 60000 }).catch(() => {});
  await wait(1200);
  const deskHome = await desk.evaluate(() => ({
    names: [...document.querySelectorAll('#home .home-row .home-row__name')].map((n) => n.textContent),
    toasts: window.__toastsSeen,
  }));
  check(deskHome.names.join() === 'Kept work', `what the cloud has left it; the project typed in since stayed (${deskHome.names.join(', ')})`);
  check(deskHome.toasts.includes('This browser was signed out from another device. Sign in to bring your projects back.'),
    `and it says why, once (${deskHome.toasts.join(' | ')})`);
  check(await openFromHome(desk, 'Kept work') && (await desk.evaluate(() => CurrentEditor.getValue())).includes('% typed after it was signed out'),
    'with what was typed in it');

  // ── Delete account ───────────────────────────────────────────────────────
  await laptop.bringToFront();
  await (await laptop.$('.jar-settings__action-btn--danger')).click();
  check(await until(laptop, () => !!document.querySelector('.jar-prompt-dialog__btn.is-danger'), null, 5000), 'Delete account asks first');
  const asked = await laptop.evaluate(() => {
    const d = [...document.querySelectorAll('dialog[open]')].pop();
    return {
      text: d ? d.textContent : '',
      buttons: [...(d ? d.querySelectorAll('.jar-prompt-dialog__btn') : [])].map((b) => b.textContent.trim()),
    };
  });
  check(/@dean-b/.test(asked.text) && /Delete your account\?/.test(asked.text) && /Projects in this browser stay here\./.test(asked.text)
    && asked.buttons.join() === 'Cancel,Delete account', `naming the account, what goes, and what stays (${JSON.stringify(asked)})`);
  await wait(500); // the dialog fades in
  await shootBoth(laptop, 'delete-account-dialog');
  await Promise.all([laptop.waitForNavigation({ waitUntil: 'domcontentloaded' }), laptop.click('.jar-prompt-dialog__btn.is-danger')]);
  await laptop.waitForFunction(homeReady, { timeout: 60000 });
  await wait(1500);
  const after = await laptop.evaluate(async () => ({
    user: Account.user(),
    button: document.getElementById('btn-account').getAttribute('aria-label'),
    names: [...document.querySelectorAll('#home .home-row .home-row__name')].map((n) => n.textContent).sort(),
    owners: Persist.projects().map((p) => p.owner),
    me: await (await fetch('/api/auth/me')).json(),
    heads: (await fetch('/api/sync/heads', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"args":[]}' })).status,
  }));
  check(!after.user && after.button === 'Sign in', 'deleted: this browser is signed out, on home');
  check(after.names.join() === 'Kept work,Synced away' && after.owners.every((o) => o === null),
    `its projects stay, as this browser's own (${after.names.join(', ')})`);
  check(after.me.user === null && after.me.ended === 'deleted' && after.heads === 401, 'the server has nothing for it: the session is refused, and says why');

  // The office, an editor open on a project of the account: it follows at its next round, and stays.
  await office.bringToFront();
  await typeAtEnd(office, '\n% typed as the account went\n');
  const stayed = await eventually(office, () => !!window.CurrentEditor && !Account.user()
    && Persist.projects().length === 2 && Persist.projects().every((p) => p.owner === null), null, 40000);
  check(stayed, 'another device with an editor open hears it at its next round: signed out, its projects its own');
  const officeNow = await office.evaluate(() => ({
    page: Routes.pageOf(location),
    text: CurrentEditor.getValue(),
    toasts: window.__toastsSeen,
  }));
  check(officeNow.page === 'edit' && officeNow.text.includes('% typed as the account went'), 'it stays where it is, with what was typed');
  check(officeNow.toasts.includes('Your account was deleted. Its projects stay in this browser.'), `and says what happened (${officeNow.toasts.join(' | ')})`);

  check(errors.length === 0, `no page errors (${errors.slice(0, 3).join(' | ')})`);
} catch (e) {
  crash = e;
}
await finish('probe-devices', crash);
