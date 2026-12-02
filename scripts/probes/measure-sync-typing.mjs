// Typing with a sync round in flight, measured (plan v5 p1-10, docs/PERSIST.md §5.5).
//
// Sync never runs on a keystroke, but a round can land while someone types (the
// longest wait is 30 s). What does it cost the main thread, and does a key
// pressed during one take longer to reach the screen?
//
// Real Chrome, the real Worker (wrangler dev) and a signed-in account holding a
// realistic amount of work. Two measures:
//   1. a round by itself: how long the main thread is blocked while it runs
//      (a 1 ms heartbeat's longest gap, and the sum of gaps over 4 ms);
//   2. typing: every key's event timing (input to next paint), with rounds
//      forced continuously against the same typing with sync stopped,
//      interleaved A B A B so drift cancels.
// ⛔ Run it on a quiet machine, never beside the probes or `npm test`.
//   node scripts/probes/measure-sync-typing.mjs
import fs from 'node:fs';
import path from 'node:path';
import { startWorker, ROOT } from '../../tests/_worker-env.mjs';
import { startFakeGitHub } from '../../tests/_fake-github.mjs';

const puppeteer = (await import('../../node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js')).default;
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ready = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();

const PROJECTS = Number(process.env.PROJECTS || 6); // the account's projects
const FILES = Number(process.env.FILES || 30); // files in each
const FILE_CHARS = Number(process.env.FILE_CHARS || 6000);
const TYPE_SECONDS = Number(process.env.TYPE_SECONDS || 20);
const PASSES = Number(process.env.PASSES || 3);

const gh = await startFakeGitHub();
const dev = await startWorker({ site: true, vars: Object.assign({ DEV_ACCOUNT_HEADER: 'no' }, gh.vars) });
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', protocolTimeout: 240000, args: ['--window-size=1200,900'] });

function pct(sorted, p) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}
function stats(list) {
  const s = list.slice().sort((a, b) => a - b);
  return { n: s.length, p50: pct(s, 50), p95: pct(s, 95), p99: pct(s, 99), max: s.length ? s[s.length - 1] : 0 };
}

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 900 });
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const m = /\/(beluga_web\.bc(?:\.dt)?\.js)(?:\?|$)/.exec(new URL(req.url()).pathname + '?');
    if (m && fs.existsSync(path.join(ROOT, m[1]))) req.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(ROOT, m[1])) });
    else req.continue();
  });
  await page.goto(dev.url + '/edit.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(ready, { timeout: 60000 });
  await page.waitForFunction(() => { const b = document.getElementById('btn-account'); return b && !b.hidden; }, { timeout: 15000 });

  // The account's work: realistic Beluga-shaped text, every file different.
  const made = await page.evaluate((o) => {
    const line = (i, j) => `rec lemma_${i}_${j} : {g : ctx} [g |- oft M T] -> [g |- step M N] -> [g |- oft N T] =\n  / total d (lemma_${i}_${j} g m t n d) /\n  mlam M, N => fn d => fn s => case s of\n  | [g |- s_app S1 S2] => ?\n;\n`;
    const text = (i) => {
      let s = `% file ${i}\nLF tm : type =\n  | app : tm -> tm -> tm\n  | lam : (tm -> tm) -> tm;\n`;
      for (let j = 0; s.length < o.chars; j++) s += line(i, j);
      return s;
    };
    let chars = 0;
    Persist.setFileText(Persist.getActiveFileId(), text(0));
    for (let i = 1; i < o.files; i++) { const t = text(i); chars += t.length; Persist.createFile('proofs/part' + i + '.bel', t); }
    for (let p = 1; p < o.projects; p++) {
      const files = [];
      for (let i = 0; i < o.files; i++) { const t = text(p * 1000 + i); chars += t.length; files.push({ name: 'f' + i + '.bel', text: t }); }
      Persist.createProjectWithFiles('Project ' + p, files);
    }
    return { projects: Persist.listProjects().length, chars };
  }, { projects: PROJECTS, files: FILES, chars: FILE_CHARS });

  // Sign in: everything joins the account and goes up.
  await page.click('#btn-account');
  await page.waitForSelector('.menu', { timeout: 5000 });
  await wait(300);
  let item = null;
  for (const it of await page.$$('.menu-item')) if ((await it.evaluate((el) => el.textContent.trim())) === 'Sign in with GitHub') item = it;
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), item.click()]);
  await page.waitForFunction(ready, { timeout: 60000 });
  await page.waitForFunction(() => Persist.syncSummary().state === 'synced', { timeout: 120000, polling: 250 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(ready, { timeout: 60000 });
  await page.waitForFunction(() => Persist.syncSummary().state === 'synced', { timeout: 120000, polling: 250 });
  await wait(4000);
  console.log(`account: ${made.projects} projects, ${FILES} files each, ${(made.chars / 1e6).toFixed(2)} M characters in all`);

  // ── 1. a round by itself ────────────────────────────────────────────────
  const rounds = await page.evaluate(async () => {
    const out = [];
    for (let kind = 0; kind < 2; kind++) {
      for (let i = 0; i < 12; i++) {
        if (kind === 1) {
          const fid = Persist.getActiveFileId();
          Persist.setFileText(fid, Persist.getFileText(fid) + '% ' + i + '\n');
        }
        const gaps = [];
        let last = performance.now();
        let on = true;
        const ch = new MessageChannel();
        ch.port1.onmessage = () => {
          const t = performance.now();
          gaps.push(t - last);
          last = t;
          if (on) setTimeout(() => ch.port2.postMessage(0), 1);
        };
        ch.port2.postMessage(0);
        const t0 = performance.now();
        await Persist.confirmSynced();
        const took = performance.now() - t0;
        on = false;
        out.push({ kind: kind ? 'one file edited' : 'nothing changed', took, longest: Math.max(0, ...gaps), blocked: gaps.filter((g) => g > 5).reduce((a, g) => a + g - 1, 0) });
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    return out;
  });
  for (const kind of ['nothing changed', 'one file edited']) {
    const of = rounds.filter((r) => r.kind === kind).slice(2); // the first two warm caches
    const f = (k) => stats(of.map((r) => r[k]));
    const t = f('took'); const l = f('longest'); const b = f('blocked');
    console.log(`round, ${kind}: ${of.length} rounds; wall p50 ${t.p50.toFixed(0)} ms, max ${t.max.toFixed(0)} ms; longest main-thread block p50 ${l.p50.toFixed(1)} ms, max ${l.max.toFixed(1)} ms; blocked in all p50 ${b.p50.toFixed(1)} ms, max ${b.max.toFixed(1)} ms`);
  }

  // ── 2. typing, with rounds in flight and without ────────────────────────
  // ⛔ What is compared is the main thread: handler time, timer gaps, frame
  // gaps, long tasks. Event Timing's "duration" (to the next presented frame)
  // is NOT: headless Chrome presents on its own schedule, and that number
  // follows whether anything on the page is animating (measured 2026-10-01:
  // hiding the cloud's animation made it ten times worse, with the main
  // thread unchanged). The control keeps sync on and simply forces no round,
  // so both sides show the same page.
  await page.evaluate(() => {
    window.__ev = [];
    window.__long = [];
    window.__loaf = [];
    window.__syncing = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'keydown' || e.name === 'input') window.__ev.push({ at: e.startTime, p: e.processingEnd - e.processingStart, wait: e.processingStart - e.startTime }); })
      .observe({ type: 'event', durationThreshold: 16, buffered: false });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push({ at: e.startTime, d: e.duration }); }).observe({ type: 'longtask' });
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__loaf.push({ at: e.startTime, d: e.duration, block: e.blockingDuration, render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0, scripts: (e.scripts || []).map((x) => Math.round(x.duration) + ' ms ' + (x.sourceURL || '').split('/').pop().split('?')[0] + ' ' + (x.sourceFunctionName || '') + ' [' + x.invoker + ']') }); }).observe({ type: 'long-animation-frame' }); } catch (_) { /* older Chrome */ }
    let since = null;
    Persist.onSyncSummary((s) => {
      const t = performance.now();
      if (s.state === 'syncing' && since == null) since = t;
      else if (s.state !== 'syncing' && since != null) { window.__syncing.push([since, t]); since = null; }
    });
  });
  const LINE = 'rec extra : [|- oft M T] -> [|- step M N] -> [|- oft N T] = fn d => fn s => ?;\n';
  async function typeFor(seconds, rounds) {
    await page.click('.cm-content');
    await page.keyboard.down('Control');
    await page.keyboard.press('End');
    await page.keyboard.up('Control');
    const from = await page.evaluate((pump) => {
      window.__ev.length = 0; window.__long.length = 0; window.__loaf.length = 0; window.__syncing.length = 0;
      window.__gaps = { beat: [], frame: [] };
      let last = performance.now();
      window.__beat = setInterval(() => { const t = performance.now(); window.__gaps.beat.push(t - last); last = t; }, 4);
      let lf = performance.now();
      window.__rafOn = true;
      const tick = (t) => { window.__gaps.frame.push(t - lf); lf = t; if (window.__rafOn) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      // Rounds asked for from inside the page, as an explicit save asks for one.
      window.__pump = pump ? setInterval(() => { Persist.confirmSynced(); }, 700) : null;
      return performance.now();
    }, rounds);
    const end = Date.now() + seconds * 1000;
    let keys = 0;
    while (Date.now() < end) {
      for (const ch of LINE) { await page.keyboard.type(ch, { delay: 0 }); keys += 1; await wait(55); if (Date.now() >= end) break; }
    }
    const got = await page.evaluate((t0) => {
      clearInterval(window.__pump); clearInterval(window.__beat); window.__rafOn = false;
      return {
        ev: window.__ev.filter((e) => e.at >= t0), long: window.__long.filter((e) => e.at >= t0), loaf: window.__loaf.filter((e) => e.at >= t0),
        syncing: window.__syncing.slice(), gaps: window.__gaps,
      };
    }, from);
    await wait(6500); // the last edit's own round, so the next run starts in step
    return {
      keys,
      handlers: stats(got.ev.map((e) => e.p)),
      waited: stats(got.ev.map((e) => e.wait)),
      beat: stats(got.gaps.beat),
      frame: stats(got.gaps.frame),
      long: got.long.length,
      loaf: got.loaf.filter((f) => f.d >= 50).length,
      loafWhat: got.loaf.filter((f) => f.d >= 50).map((f) => `${f.d.toFixed(0)} ms frame at ${((f.at - from) / 1000).toFixed(1)} s${got.syncing.some(([a, b]) => f.at + f.d >= a && f.at <= b) ? ' (a round was in flight)' : ''}: rendering ${f.render.toFixed(0)} ms, scripts ${f.scripts.join('; ') || 'none'}`),
      rounds: got.syncing.length,
      roundMs: got.syncing.reduce((a, [x, y]) => a + (y - x), 0),
    };
  }
  await typeFor(4, false); // warm
  const totals = { true: [], false: [] };
  for (let pass = 0; pass < PASSES; pass++) {
    for (const rounds of [true, false]) {
      const r = await typeFor(TYPE_SECONDS, rounds);
      totals[rounds].push(r);
      console.log(`typing ${rounds ? 'WITH rounds' : 'no round   '}: ${r.keys} keys, ${r.rounds} rounds (${(r.roundMs / 1000).toFixed(1)} s); `
        + `timer gaps p95 ${r.beat.p95.toFixed(0)} p99 ${r.beat.p99.toFixed(0)} max ${r.beat.max.toFixed(0)} ms; `
        + `frame gaps p95 ${r.frame.p95.toFixed(0)} p99 ${r.frame.p99.toFixed(0)} max ${r.frame.max.toFixed(0)} ms; `
        + `key handlers at most ${r.handlers.max.toFixed(0)} ms, longest wait for the main thread ${r.waited.max.toFixed(0)} ms; `
        + `long tasks ${r.long}, long frames ${r.loaf}`);
      for (const w of r.loafWhat) console.log('    ' + w);
    }
  }
  const worst = (list, f) => Math.max(...list.map(f));
  for (const rounds of [true, false]) {
    const l = totals[rounds];
    console.log(`${rounds ? 'WITH rounds' : 'no round   '}, worst of ${l.length} runs: timer gap ${worst(l, (r) => r.beat.max).toFixed(0)} ms, frame gap ${worst(l, (r) => r.frame.max).toFixed(0)} ms, `
      + `p99 frame gap ${worst(l, (r) => r.frame.p99).toFixed(0)} ms, long tasks ${l.reduce((a, r) => a + r.long, 0)}, long frames ${l.reduce((a, r) => a + r.loaf, 0)}, rounds ${l.reduce((a, r) => a + r.rounds, 0)}`);
  }
} catch (e) {
  console.log('measure failed:', e && e.stack || e);
  process.exitCode = 1;
} finally {
  await browser.close();
  dev.stop();
  gh.close();
}
