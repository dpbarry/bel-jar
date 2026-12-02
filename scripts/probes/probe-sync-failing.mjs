// Sync needs you, kept findable, in real Chrome (plan v6 phase 04, n4;
// js/account/sync-watch.mjs, sync-ui.mjs): rounds that keep failing leave one
// card with the reason, and the round that goes through takes it away. The
// server is the Worker (wrangler dev) with a stand-in GitHub; its answers are
// turned into 503s in the page, and the ten minutes lowered to three seconds,
// which the runner's 5 s retry crosses at the second failed round.
import { wait, ready, check, dev, deviceOpen, until, settled, signIn, typeAtEnd, finish } from './_account-world.mjs';

let crash = null;
// Every page the tab went to, in order: a check that met a detached frame says
// which navigation took it (2026-10-06, once, under a long chain's load).
const went = [];
try {
  const page = (await deviceOpen('laptop', true)).page;
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) went.push(f.url().replace(dev.url, '')); });
  check(await signIn(page), 'signs in');
  await page.evaluateOnNewDocument(() => {
    window.BELJAR_SYNC_FAILING_MS = 3000;
    const real = window.fetch.bind(window);
    window.__syncDown = false;
    window.fetch = (u, init) => (window.__syncDown && /\/api\/sync\//.test(String(u && u.url || u))
      ? Promise.resolve(new Response('busy', { status: 503 }))
      : real(u, init));
  });
  await page.goto(dev.url + '/edit', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(ready, { timeout: 60000 });
  check(await settled(page), 'the editor is synced');
  await page.evaluate(() => Notifications.clear());

  await page.evaluate(() => { window.__syncDown = true; });
  await typeAtEnd(page, '% while the server is down\n');
  const open = () => page.evaluate(() => Notifications.list().filter((r) => r.source === 'sync.failing' && !r.dismissedAt));
  check(await until(page, () => Notifications.list().some((r) => r.source === 'sync.failing' && !r.dismissedAt), null, 30000),
    'rounds that keep failing leave a notice');
  await wait(6000);
  const cards = await open();
  check(cards.length === 1 && cards[0].kind === 'error' && /\(503\)/.test(cards[0].body),
    `one card, with the reason, however many rounds fail (${JSON.stringify(cards.map((c) => [c.title, c.body]))})`);
  const state = await page.evaluate(() => Persist.syncSummary().state);
  check(state === 'error', `the cloud says it too (${state})`);

  await page.evaluate(() => { window.__syncDown = false; });
  check(await until(page, () => Persist.syncSummary().state === 'synced', null, 40000), 'the server is back, and a round goes through');
  const after = await open();
  check(after.length === 0, `and it takes the card away (${after.length} left)`);
} catch (e) {
  crash = e;
  console.log('  the tab went to: ' + went.join(' → '));
}
await finish('probe-sync-failing', crash);
