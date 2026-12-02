// A tip seen on one computer is not shown on another (js/ui/hint-seen.mjs; Dean,
// 2026-10-06), in real Chrome: the Worker (wrangler dev) with a stand-in GitHub,
// two computers of one account.
//
// The laptop saw the inspector tip before tips followed the account (its old
// device list) and closes the library tip by hand; both reach the cloud. The
// desk signs in with its sync held down, so its editor opens before its first
// round lands, which is when a tip would otherwise show. Neither tip shows,
// before or after the round.
import { wait, ready, check, dev, deviceOpen, until, settled, signIn, finish } from './_account-world.mjs';

/** Every tip shown on the page, in order (recorded from the page's first script). */
const RECORD = () => {
  window.__hintsShown = [];
  new MutationObserver((list) => {
    for (const m of list) {
      const t = m.target;
      if (t.id === 'hint-root' && t.classList.contains('is-visible')) {
        const text = (t.querySelector('.hint-body') || {}).textContent || '';
        if (window.__hintsShown[window.__hintsShown.length - 1] !== text) window.__hintsShown.push(text);
      }
    }
  }).observe(document, { attributes: true, attributeFilter: ['class'], subtree: true });
  // The probe holds this computer's sync down with a cookie.
  const real = window.fetch.bind(window);
  window.fetch = (u, init) => (/(?:^|; )probe_sync=down/.test(document.cookie) && /\/api\/sync\//.test(String((u && u.url) || u))
    ? Promise.resolve(new Response('held by the probe', { status: 503 }))
    : real(u, init));
};

let crash = null;
try {
  // ── the laptop ──────────────────────────────────────────────────────────
  const { ctx: laptopCtx, page: laptop } = await deviceOpen('laptop', true);
  await laptop.evaluateOnNewDocument(RECORD);
  check(await signIn(laptop), 'the laptop signs in');
  // Seen before tips followed the account: only this device's list knows.
  await laptop.evaluate(() => Device.set('dismissedHints', ['inspector-cursor']));
  await laptop.goto(dev.url + '/edit', { waitUntil: 'domcontentloaded' });
  await laptop.waitForFunction(ready, { timeout: 60000 });
  check(await laptop.evaluate(() => Settings.get('hintSeenInspectorCursor') === true), "the laptop's old list is carried into the account's settings");
  check(await until(laptop, () => Hint.isVisible('library'), null, 30000), 'the laptop shows the library tip, once its first round has landed');
  // A tip counts as seen the moment it appears (js/ui/hint.mjs): a second tab on the
  // laptop does not show it again.
  const tab2 = await laptopCtx.newPage();
  await tab2.setViewport({ width: 1200, height: 900 });
  await tab2.goto(dev.url + '/edit', { waitUntil: 'domcontentloaded' });
  await tab2.waitForFunction(ready, { timeout: 60000 });
  await wait(3000);
  check(await tab2.evaluate(() => !Hint.isVisible('library') && Settings.get('hintSeenLibrary') === true),
    'a second tab on the laptop does not show it again: it was seen when the first tab showed it');
  await tab2.close();
  await wait(7000);
  check(await settled(laptop), 'and the laptop syncs that');

  // ── the desk: a new computer, its first round held back ─────────────────
  const desk = (await deviceOpen('desk', true)).page;
  await desk.evaluateOnNewDocument(RECORD);
  await desk.setCookie({ name: 'probe_sync', value: 'down', url: dev.url });
  check(await signIn(desk), 'the desk signs in');
  await desk.goto(dev.url + '/edit', { waitUntil: 'domcontentloaded' });
  await desk.waitForFunction(ready, { timeout: 60000 });
  // Held longer than any "show it anyway" would wait: a tip shown on a slow
  // first round is a tip shown twice.
  await wait(25000);
  const early = await desk.evaluate(() => ({ shown: window.__hintsShown.slice(), last: Persist.syncSummary().lastSync, seen: Settings.get('hintSeenLibrary') }));
  check(early.last === 0 && early.seen === false, `the desk's first round has not landed after 25 s (lastSync ${early.last}, seen ${early.seen})`);
  check(early.shown.length === 0, `so the tip waits for it instead of showing (${JSON.stringify(early.shown)})`);

  await desk.deleteCookie({ name: 'probe_sync', url: dev.url });
  await desk.evaluate(() => Persist.syncNow()); // as the network coming back does, not at the next backoff
  check(await until(desk, () => Persist.syncSummary().lastSync > 0, null, 40000), 'the desk is let through, and its first round lands');
  await wait(1500);
  const after = await desk.evaluate(() => ({ shown: window.__hintsShown.slice(), library: Settings.get('hintSeenLibrary'), inspector: Settings.get('hintSeenInspectorCursor') }));
  check(after.library === true && after.inspector === true, `the account's answer arrived: both tips seen (${JSON.stringify(after)})`);
  check(after.shown.length === 0, `and the library tip never showed on the desk (${JSON.stringify(after.shown)})`);
  await desk.click('#btn-inspector');
  await wait(2500);
  const inspector = await desk.evaluate(() => window.__hintsShown.slice());
  check(inspector.length === 0, `opening the inspector on the desk shows no tip either (${JSON.stringify(inspector)})`);
} catch (e) {
  crash = e;
}
await finish('probe-hints', crash);
