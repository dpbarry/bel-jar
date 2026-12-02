// A world for probes of the signed-in site, in real Chrome: the Worker (wrangler
// dev, the site and the API), a stand-in GitHub, and devices (browser contexts,
// each its own storage and cookies, each named by its browser). Shared by
// probe-devices.mjs and probe-history.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { startWorker, ROOT } from '../../tests/_worker-env.mjs';
import { startFakeGitHub } from '../../tests/_fake-github.mjs';

const puppeteer = (await import('../../node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js')).default;
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const shots = path.join(ROOT, 'scripts', '.shots');
fs.mkdirSync(shots, { recursive: true });
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const ready = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
export const homeReady = () => !!window.Persist && !!window.Home && !!window.Account && !!window.Frame && window.Frame.isMounted();

let ran = 0;
export const fails = [];
export const errors = [];
export const check = (ok, msg) => {
  ran += 1;
  console.log((ok ? '  ok   ' : '  FAIL ') + msg);
  if (!ok) fails.push(msg);
  return ok;
};

export const UA = {
  laptop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  desk: 'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0',
  office: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36 Edg/129.0.0.0',
};

export const gh = await startFakeGitHub();
// VERIFIER_SECRET: the verifier's routes are there, for a probe that runs it (probe-publish).
export const VERIFIER_SECRET = 'probe-verifier-secret';
export const dev = await startWorker({ site: true, vars: Object.assign({ DEV_ACCOUNT_HEADER: 'no', VERIFIER_SECRET }, gh.vars) });
export const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', protocolTimeout: 120000, args: ['--window-size=1200,900'] });

/** A device: its own context, named by its browser, the runtime served from disk, every toast recorded. */
export async function deviceOpen(name, home) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1200, height: 900 });
  await page.setUserAgent(UA[name]);
  page.on('pageerror', (e) => errors.push(`${name}: ${e && e.message || e}`));
  page.on('console', (m) => {
    const where = (m.location() || {}).url || '';
    // A 401 from a session ended elsewhere is the point of this probe, not an error.
    if (m.type() !== 'error' || /favicon|401 \(Unauthorized\)/.test(m.text())) return;
    errors.push(`${name}: ${m.text()} (${where.replace(dev.url, '')})`);
  });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const m = /\/(beluga_web\.bc(?:\.dt)?\.js)(?:\?|$)/.exec(new URL(req.url()).pathname + '?');
    if (m && fs.existsSync(path.join(ROOT, m[1]))) {
      req.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, m[1])) });
    } else {
      req.continue();
    }
  });
  await page.evaluateOnNewDocument(() => {
    window.__toastsSeen = [];
    new MutationObserver(() => {
      for (const t of document.querySelectorAll('.toast')) if (!window.__toastsSeen.includes(t.textContent)) window.__toastsSeen.push(t.textContent);
    }).observe(document, { childList: true, subtree: true, characterData: true });
  });
  await page.goto(dev.url + (home ? '/' : '/edit'), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(home ? homeReady : ready, { timeout: 60000 });
  await page.waitForFunction(() => !!window.Account && Account.available(), { timeout: 15000 }).catch(() => {});
  return { ctx, page };
}

export async function until(page, fn, arg, ms = 20000) {
  return page.waitForFunction(fn, { timeout: ms, polling: 150 }, arg).then(() => true, () => false);
}
/** Like until, across navigations: asks again whenever the page is between documents. */
export async function eventually(page, fn, arg, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if (await page.evaluate(fn, arg)) return true;
    } catch (_) { /* the page is between documents */ }
    await wait(300);
  }
  return false;
}
export const settled = (page, ms = 30000) => until(page, () => Persist.syncSummary().state === 'synced', null, ms);
export const homeRows = (page) => page.evaluate(() => [...document.querySelectorAll('#home .home-row .home-row__name')].map((n) => n.textContent).sort());

export async function menuItem(page, label) {
  for (const it of await page.$$('.menu-item')) {
    if ((await it.evaluate((el) => el.textContent.trim())) === label) return it;
  }
  return null;
}

/** Sign in from home's account button: GitHub and back, to home. */
export async function signIn(page) {
  await wait(400);
  await page.click('#btn-account');
  await page.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  const item = await menuItem(page, 'Sign in with GitHub');
  if (!item) return false;
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), item.click()]);
  await page.waitForFunction(homeReady, { timeout: 60000 });
  return until(page, () => !!Account.user(), null, 15000);
}

export async function openFromHome(page, name) {
  const link = await page.evaluateHandle((n) => {
    const row = [...document.querySelectorAll('#home .home-row')].find((r) => r.querySelector('.home-row__name').textContent === n);
    return row ? row.querySelector('.home-row__open') : null;
  }, name);
  if (!link.asElement()) return false;
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), link.asElement().click()]);
  await page.waitForFunction(ready, { timeout: 60000 });
  await wait(1000);
  return true;
}

/** Type at the end of the open file, as a person does. */
export async function typeAtEnd(page, text) {
  await page.click('.cm-content');
  await page.keyboard.down('Control');
  await page.keyboard.press('End');
  await page.keyboard.up('Control');
  await page.keyboard.type(text);
}

/** What Settings > Account lists under Devices: [{ label, detail, button, session }]. */
export const devicesListed = (page) => page.evaluate(() => [...document.querySelectorAll('.jar-settings__devices .jar-settings__action-row')].map((r) => ({
  label: (r.querySelector('.jar-dialog__setting-label') || {}).textContent || '',
  detail: (r.querySelector('.jar-dialog__setting-desc') || {}).textContent || '',
  button: (r.querySelector('.jar-settings__action-btn') || {}).textContent || null,
  session: r.dataset.session || '',
})));

/** A screenshot in each theme (docs/UI.md §6). */
export async function shootBoth(page, name) {
  await page.screenshot({ path: path.join(shots, name + '.png') });
  const flip = () => page.evaluate(() => {
    Settings.set('theme', Settings.get('theme') === 'light' ? 'dark' : 'light');
    window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } }));
  });
  await flip();
  await wait(350);
  await page.screenshot({ path: path.join(shots, name + '-other-theme.png') });
  await flip();
  await wait(350);
}


/** The probe's last word: its own outcome, then everything stopped. */
export async function finish(name, crash) {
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
  console.log(`\n${name}: ALL OK  (${ran} checks)`);
}
