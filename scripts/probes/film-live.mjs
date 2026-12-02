// The page transition as it PLAYS: the compositor's own frames (Chrome's
// screencast), not a paused animation stepped by hand. Stepping lets Chrome draw
// each frame sharp; playing, a box moved by transform is drawn from what was
// rasterised for it, and that is what a person sees. Laid out on one sheet:
// scripts/.shots/live-<tag>-<way>-<theme>.png
//   node scripts/probes/film-live.mjs [tag] [theme]
import fs from 'node:fs';
import path from 'node:path';
import { openProbe } from '../probe-harness.mjs';

const tag = process.argv[2] || 'now';
const theme = process.argv[3] || 'dark';
const homeReady = () => window.Persist && window.Home && window.Frame && window.Frame.isMounted();
const editorReady = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
const { page, browser, outDir, finish } = await openProbe({ port: 8873, page: 'index.html', scale: 1, settle: 500, waitFor: homeReady });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const W = 1200;
const H = 640;

async function record(label, go) {
  const cdp = await page.createCDPSession();
  const frames = [];
  let t0 = 0;
  cdp.on('Page.screencastFrame', async (f) => {
    const at = f.metadata.timestamp * 1000;
    if (!t0) t0 = at;
    frames.push({ t: Math.round(at - t0), data: f.data });
    try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch (_) { /* gone with the page */ }
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1, maxWidth: W, maxHeight: H });
  await wait(300);
  frames.length = 0;
  t0 = 0;
  await go();
  await wait(1200);
  try { await cdp.send('Page.stopScreencast'); } catch (_) { /* the session went with the old document */ }
  // FRAMES=a,b: also each frame from the a-th to the b-th, full size.
  if (process.env.FRAMES) {
    const [a, b] = process.env.FRAMES.split(',').map(Number);
    for (let i = a; i <= b && i < frames.length; i++) fs.writeFileSync(path.join(outDir, `live-${tag}-${label}-${theme}-f${i}.png`), Buffer.from(frames[i].data, 'base64'));
  }
  // The frames of the transition: from the first that differs to the first that settles.
  const first = Math.max(0, frames.findIndex((f, i) => i > 0 && f.data !== frames[0].data) - 1);
  const skip = Number(process.env.SKIP || 0);
  const keep = frames.slice(first + skip, first + skip + 24);
  const sheet = await browser.newPage();
  await sheet.setViewport({ width: W, height: Math.ceil(Math.ceil(keep.length / 3) * (H / 3 + 22)), deviceScaleFactor: 1 });
  await sheet.setContent(`<body style="margin:0;background:#888;display:grid;grid-template-columns:1fr 1fr 1fr;font:12px sans-serif">${keep.map((s) =>
    `<figure style="margin:0"><img src="data:image/png;base64,${s.data}" style="width:${W / 3}px;height:${H / 3}px;display:block"><figcaption style="height:22px;line-height:22px;padding-left:6px;background:#222;color:#eee">${label}, frame at ${s.t} ms</figcaption></figure>`).join('')}</body>`);
  await wait(300);
  const file = path.join(outDir, `live-${tag}-${label}-${theme}.png`);
  await sheet.screenshot({ path: file, fullPage: true });
  await sheet.close();
  console.log(file, frames.length + ' frames');
}

try {
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  await page.evaluate((t) => {
    Settings.set('theme', t);
    for (const [name, files] of [['Testing', ['main.bel']], ['Assignment 3', ['a3.bel', 'lemmas.bel']], ['Lecture notes', ['week-07.bel', 'nat.bel']]]) {
      Persist.createProjectWithFiles(name, files.map((f) => ({ name: f, text: 'LF nat : type =\n| z : nat\n| s : nat -> nat;\n% ' + 'a comment that runs across the editor to give it lines '.repeat(3) + '\n' })));
    }
  }, theme);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(homeReady, { timeout: 30000 });
  await wait(800);
  await page.click('#home .home-row:nth-child(1) .home-row__open');
  await page.waitForFunction(editorReady, { timeout: 60000 });
  await wait(1500);
  // The way that was reported: the editor closing back into its row.
  await record('to-home', () => page.click('#btn-go-home'));
  await page.waitForFunction(homeReady, { timeout: 30000 });
  await wait(1000);
  await record('to-editor', () => page.click('#home .home-row:nth-child(1) .home-row__open'));
} catch (e) {
  console.error('FILM FAILED', e && e.stack || e);
} finally {
  await finish();
}
