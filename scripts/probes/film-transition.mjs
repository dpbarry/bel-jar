// The page transition, frame by frame: the transition's animations are paused
// the moment they exist, stepped through by time, and each step photographed;
// the frames are laid out on one sheet (scripts/.shots/film-<tag>-<way>.png).
//   node scripts/probes/film-transition.mjs [tag] [theme]
import fs from 'node:fs';
import path from 'node:path';
import { openProbe } from '../probe-harness.mjs';

const tag = process.argv[2] || 'now';
const theme = process.argv[3] || 'dark';
const homeReady = () => window.Persist && window.Home && window.Frame && window.Frame.isMounted();
const editorReady = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
const port = 8871;
const { page, browser, outDir, finish } = await openProbe({ port, page: 'index.html', scale: 1, settle: 500, waitFor: homeReady });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const W = 1200;
const H = 640;
const STEPS = (process.env.STEPS || '0,20,40,60,90,120,160,220,300,400').split(',').map(Number);

// In every document: at the transition's start, pause everything it animates.
await page.evaluateOnNewDocument(() => {
  window.addEventListener('pagereveal', (e) => {
    const vt = e.viewTransition;
    if (!vt) return;
    vt.ready.then(() => {
      const all = document.documentElement.getAnimations({ subtree: true });
      for (const a of all) a.pause();
      window.__film = { n: all.length, names: all.map((a) => String(a.effect && a.effect.pseudoElement || '') + ' ' + (a.animationName || '')) };
    }, () => { window.__film = { skipped: true }; });
  });
});

async function frames(label) {
  await page.waitForFunction(() => window.__film, { timeout: 15000, polling: 20 });
  const info = await page.evaluate(() => window.__film);
  const shots = [];
  for (const t of STEPS) {
    await page.evaluate((ms) => {
      for (const a of document.documentElement.getAnimations({ subtree: true })) a.currentTime = ms;
    }, t);
    await wait(60);
    shots.push({ t, data: (await page.screenshot({ encoding: 'base64', captureBeyondViewport: false })) });
  }
  await page.evaluate(() => { for (const a of document.documentElement.getAnimations({ subtree: true })) a.play(); });
  await wait(600);
  // The sheet: two columns of frames at half size.
  const sheet = await browser.newPage();
  await sheet.setViewport({ width: W, height: Math.ceil(shots.length / 2) * (H / 2 + 22), deviceScaleFactor: 1 });
  await sheet.setContent(`<body style="margin:0;background:#888;display:grid;grid-template-columns:1fr 1fr;font:12px sans-serif">${shots.map((s) =>
    `<figure style="margin:0;position:relative"><img src="data:image/png;base64,${s.data}" style="width:${W / 2}px;height:${H / 2}px;display:block"><figcaption style="height:22px;line-height:22px;padding-left:6px;background:#222;color:#eee">${label} at ${s.t} ms</figcaption></figure>`).join('')}</body>`);
  await wait(200);
  const file = path.join(outDir, `film-${tag}-${label}-${theme}.png`);
  await sheet.screenshot({ path: file, fullPage: true });
  await sheet.close();
  console.log(file, JSON.stringify(info));
}

try {
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  await page.evaluate((t) => {
    Settings.set('theme', t);
    for (const [name, files] of [['Testing', ['main.bel']], ['Assignment 3', ['a3.bel', 'lemmas.bel']], ['Lecture notes', ['week-07.bel', 'nat.bel']]]) {
      Persist.createProjectWithFiles(name, files.map((f) => ({ name: f, text: 'LF nat : type =\n| z : nat\n| s : nat -> nat;\n' })));
    }
  }, theme);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(homeReady, { timeout: 30000 });
  await wait(800);
  // Home to the editor: a row is clicked.
  await page.evaluate(() => { window.__film = null; });
  await page.click('#home .home-row:nth-child(1) .home-row__open');
  await frames('to-editor');
  await page.waitForFunction(editorReady, { timeout: 60000 });
  await wait(1200);
  // And back: the house button goes home.
  await page.click('#btn-go-home');
  await frames('to-home');
} catch (e) {
  console.error('FILM FAILED', e && e.stack || e);
} finally {
  await finish();
}
