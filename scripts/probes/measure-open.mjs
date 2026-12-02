// From the click on home to an editor that takes a keystroke (plan v6, h13;
// the numbers are in docs/PERSIST.md §5.11).
//
// A static server on this machine, so the network is free and what is measured
// is the editor's own start: parsing and running its scripts, mounting, opening
// the file. Milestones are stamped inside the page, on the page's own clock,
// from the click:
//   paint     the editor document's first contentful paint
//   editable  the editor's text is in the page and focusable
//   typed     a key pressed by the probe has landed in the document
//
//   node scripts/probes/measure-open.mjs            the median of RUNS (default 7)
//   BELJAR_URL=https://beljar.deanbarry.com/ node scripts/probes/measure-open.mjs   the live site
import { openProbe } from '../probe-harness.mjs';

const RUNS = Number(process.env.RUNS || 7);
// Controls, for attributing a number: MOTION=reduce (no transition), NOPRELOAD=1 (home fetches nothing ahead).
const MOTION = process.env.MOTION || '';
const NOPRELOAD = !!process.env.NOPRELOAD;
const LIVE = process.env.BELJAR_URL || '';
const port = 8879;
const homeReady = () => window.Persist && window.Home && window.Frame && window.Frame.isMounted();
const { page, browser, finish, wait } = await openProbe({ port, page: 'index.html', scale: 1, settle: 300, waitFor: homeReady });
const BASE = LIVE ? LIVE.replace(/\/$/, '') : `http://localhost:${port}`;
const HOME = LIVE ? BASE + '/' : BASE + '/index.html';

const median = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
let crash = null;
try {
  if (LIVE) {
    await page.goto(HOME, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(homeReady, { timeout: 60000 });
  }
  // A project with a real file in it: opening an empty one would flatter the number.
  const lines = [];
  lines.push('LF nat : type =', '| z : nat', '| s : nat -> nat;', '');
  for (let i = 0; i < 60; i++) lines.push(`rec f${i} : [ |- nat] -> [ |- nat] =`, 'fn n => n;', '');
  const pid = await page.evaluate((text) => {
    const had = Persist.projects().find((p) => p.name === 'Measure open');
    if (had) return had.id;
    const id = Persist.createProject('Measure open');
    const files = Persist.projectFiles(id).files;
    return { id, path: files[0] && files[0].path, text };
  }, lines.join('\n')).then(async (r) => {
    if (typeof r === 'string') return r;
    // Fill its first file through the editor once, so the text is stored as the app stores it.
    await page.goto(BASE + (LIVE ? '/edit?p=' : '/edit.html?p=') + r.id, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted(), { timeout: 120000 });
    await page.evaluate((text) => { Persist.setFileText(Persist.getActiveFileId(), text); }, r.text);
    return r.id;
  });

  await page.evaluateOnNewDocument(() => {
    const mark = (name) => {
      try {
        const marks = JSON.parse(sessionStorage.getItem('measure-open') || '{}');
        if (marks[name] == null) marks[name] = performance.timeOrigin + performance.now();
        sessionStorage.setItem('measure-open', JSON.stringify(marks));
      } catch (_) { /* the probe's own note */ }
    };
    if (/(?:^|\/)edit(?:\.html)?$/.test(location.pathname)) {
      mark('start');
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) if (e.name === 'first-contentful-paint') {
            const marks = JSON.parse(sessionStorage.getItem('measure-open') || '{}');
            marks.paint = performance.timeOrigin + e.startTime;
            sessionStorage.setItem('measure-open', JSON.stringify(marks));
          }
        }).observe({ type: 'paint', buffered: true });
      } catch (_) { /* no paint timing */ }
      const look = () => {
        const cm = document.querySelector('.cm-content');
        if (cm && window.CurrentEditor && window.Frame && window.Frame.isMounted()) mark('editable');
        if (cm && cm.contains(document.activeElement)) { mark('focused'); return; }
        setTimeout(look, 4);
      };
      look();
      addEventListener('keydown', () => mark('key'), true);
    } else {
      addEventListener('click', (e) => {
        if (e.target.closest && e.target.closest('.home-row__open')) {
          sessionStorage.setItem('measure-open', JSON.stringify({ click: performance.timeOrigin + performance.now() }));
        }
      }, true);
    }
  });

  if (MOTION) await page.evaluate((m) => { Settings.set('motionPref', m); }, MOTION);
  if (NOPRELOAD) {
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const h = req.headers();
      if (/prefetch/.test(h['sec-purpose'] || h.purpose || '')) req.abort('aborted');
      else req.continue();
    });
  }
  console.log('  ' + (MOTION ? 'motion: ' + MOTION : 'motion: as set') + (NOPRELOAD ? ', no preload' : ', preload on'));
  const rows = [];
  for (let i = 0; i < RUNS + 1; i++) {
    await page.goto(HOME, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(homeReady, { timeout: 60000 });
    await page.waitForSelector('.home-row[data-pid="' + pid + '"] .home-row__open', { timeout: 20000 });
    await wait(LIVE ? 2500 : 600); // home is idle: whatever it preloads has had its chance
    await page.click('.home-row[data-pid="' + pid + '"] .home-row__open');
    await page.waitForFunction(() => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted() && document.querySelector('.cm-content'), { timeout: 120000 });
    const focused = await page.waitForFunction(() => { const cm = document.querySelector('.cm-content'); return cm && cm.contains(document.activeElement); }, { timeout: 4000 }).then(() => true, () => false);
    if (!focused) await page.click('.cm-content');
    await page.keyboard.press('End');
    const before = await page.evaluate(() => window.CurrentEditor.getValue().length);
    await page.keyboard.type('x');
    await page.waitForFunction((n) => window.CurrentEditor.getValue().length > n, { timeout: 20000 }, before);
    const m = await page.evaluate(() => {
      const marks = JSON.parse(sessionStorage.getItem('measure-open') || '{}');
      const nav = performance.getEntriesByType('navigation')[0];
      const res = performance.getEntriesByType('resource').filter((r) => /\.js(\?|$)/.test(r.name));
      return {
        marks,
        response: performance.timeOrigin + nav.responseEnd,
        dcl: performance.timeOrigin + nav.domContentLoadedEventEnd,
        scripts: res.length,
        fromCache: res.filter((r) => r.transferSize === 0).length,
        bytes: res.reduce((n, r) => n + (r.transferSize || 0), 0),
      };
    });
    // Put the typed character back out, so every run opens the same file.
    await page.keyboard.press('Backspace');
    await wait(300);
    const t0 = m.marks.click;
    const row = {
      nav: Math.round(m.marks.start - t0), paint: Math.round(m.marks.paint - t0), dcl: Math.round(m.dcl - t0),
      editable: Math.round(m.marks.editable - t0), focused: m.marks.focused ? Math.round(m.marks.focused - t0) : null, scripts: m.scripts, fromCache: m.fromCache, kb: Math.round(m.bytes / 1024),
    };
    if (i === 0) { console.log('  first (cold for this browser):', JSON.stringify(row)); continue; }
    rows.push(row);
    console.log('  run ' + i + ':', JSON.stringify(row));
  }
  console.log('\n  click → editor document starts: ' + median(rows.map((r) => r.nav)) + ' ms');
  console.log('  click → first paint:            ' + median(rows.map((r) => r.paint)) + ' ms');
  console.log('  click → editor mounted:         ' + median(rows.map((r) => r.editable)) + ' ms');
  console.log('  click → editor takes a key:     ' + median(rows.map((r) => r.focused)) + ' ms   (median of ' + rows.length + ', warm)');
  console.log('  script bytes over the network:  ' + median(rows.map((r) => r.kb)) + ' KB (' + rows[0].scripts + ' scripts)');
} catch (e) {
  crash = e;
}
await finish(crash);
