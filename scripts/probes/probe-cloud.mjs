// The cloud beside the project name, measured in PAINTED PIXELS at the display
// scales people use (1x to 3x), in both themes: where the T's ink starts and
// stops (the cap line and the baseline) and where the cloud's does. ⛔ Measured
// from layout boxes the cloud was "centred" while it was drawn half a pixel
// high, its base on the baseline; this reads the screenshot.
//   node scripts/probes/probe-cloud.mjs           (SHIFT=-0.2px to try an offset)
import fs from 'node:fs';
import path from 'node:path';
import { openProbe } from '../probe-harness.mjs';

const editorReady = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
const { page, outDir, finish, check } = await openProbe({ port: 8872, page: 'edit.html', scale: 1, settle: 500, waitFor: editorReady });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SCALES = (process.env.SCALES || '1,1.25,1.5,1.75,2,3').split(',').map(Number);

/**
 * Where ink starts and stops down a band of columns, in device pixels, to a
 * fraction of a pixel: a row's coverage is its strongest pixel against `full`
 * (the ink colour at full strength), and a first row half covered starts half
 * way down it.
 */
function edges(png, r) {
  return page.evaluate(async (data, band) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const cx = c.getContext('2d');
    cx.drawImage(img, 0, 0);
    const px = cx.getImageData(0, 0, c.width, c.height).data;
    const at = (x, y) => { const i = (y * c.width + x) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    const bg = at(band.x0, 0);
    const d = (x, y) => { const p = at(x, y); return Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]); };
    const rows = [];
    for (let y = 0; y < c.height; y++) {
      let m = 0;
      for (let x = band.x0; x < band.x1; x++) m = Math.max(m, d(x, y));
      rows.push(m);
    }
    const full = band.full || Math.max(...rows);
    const cover = rows.map((m) => Math.min(1, m / full));
    const first = cover.findIndex((v) => v > 0.08);
    let last = -1;
    for (let i = cover.length - 1; i >= 0; i--) if (cover[i] > 0.08) { last = i; break; }
    return { top: first + 1 - cover[first], bottom: last + cover[last], full };
  }, png, r);
}

try {
  await page.evaluate(() => Persist.renameProject(Persist.getActiveProjectId(), 'Testing'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(editorReady, { timeout: 60000 });
  for (const theme of ['dark', 'light']) {
    for (const s of SCALES) {
      await page.setViewport({ width: 1200, height: 700, deviceScaleFactor: s });
      await page.evaluate(async (t, shift) => {
        Settings.set('theme', t);
        const { cloudSvg } = await import('/js/account/cloud-glyphs.mjs');
        const b = document.getElementById('btn-sync');
        b.hidden = false;
        b.dataset.state = 'synced';
        b.innerHTML = cloudSvg('synced');
        document.querySelector('.sync-cloud__check').style.animation = 'none';
        // Read in the name's own colour, so one full-strength ink serves both.
        b.style.color = getComputedStyle(document.getElementById('header-context-name')).color;
        if (shift) b.querySelector('svg').style.transform = 'translateY(' + shift + ')';
      }, theme, process.env.SHIFT || '');
      await wait(400);
      const geo = await page.evaluate(() => {
        const name = document.getElementById('header-context-name');
        const range = document.createRange();
        range.setStart(name.firstChild, 0);
        range.setEnd(name.firstChild, 1);
        const t = range.getBoundingClientRect();
        const svg = document.querySelector('#btn-sync svg').getBoundingClientRect();
        const box = name.getBoundingClientRect();
        return { t: [t.left, t.right], svg: [svg.left, svg.right], top: Math.min(box.top, svg.top) - 4, bottom: Math.max(box.bottom, svg.bottom) + 4 };
      });
      const clip = { x: Math.floor(geo.t[0]) - 2, y: Math.floor(geo.top), width: Math.ceil(geo.svg[1] - geo.t[0]) + 6, height: Math.ceil(geo.bottom - geo.top) };
      const png = await page.screenshot({ encoding: 'base64', clip, captureBeyondViewport: false });
      if (process.env.SAVE && s === 3) fs.writeFileSync(path.join(outDir, `cloud-${theme}-3x.png`), Buffer.from(png, 'base64'));
      // The T's own columns (its bar and stem, no neighbour), and the cloud's.
      const T = await edges(png, { x0: Math.round((geo.t[0] - clip.x) * s) + 1, x1: Math.round((geo.t[1] - clip.x) * s) - 1 });
      const C = await edges(png, { x0: Math.round((geo.svg[0] - clip.x) * s), x1: Math.round((geo.svg[1] - clip.x) * s), full: T.full });
      const off = ((C.top + C.bottom) / 2 - (T.top + T.bottom) / 2) / s;
      const up = (T.top - C.top) / s;
      const down = (C.bottom - T.bottom) / s;
      check(Math.abs(off) <= 0.2 && Math.abs(up - down) <= 0.4 && up > 0 && down > 0,
        `${theme} at ${s}x: the cloud's ink is centred on the T's, as far above the cap line as below the baseline (centre ${off > 0 ? 'low' : 'high'} by ${Math.abs(off).toFixed(2)} css px; up ${up.toFixed(2)}, down ${down.toFixed(2)})`);
    }
  }
} finally {
  await finish();
}
