// An icon beside words is centred on the capitals (docs/UI.md §6, §7), measured in
// PAINTED PIXELS as probe-cloud.mjs measures the cloud: where the first capital's ink
// starts and stops, and where the icon's does. The pairs the audit named: the strip's
// dot beside "Checked", the search icon in Settings and in Available Keys beside their
// placeholders, and the count beside "Notifications".
//   node scripts/probes/probe-icon-text.mjs        (SCALES=1,2 by default)
import { openProbe } from '../probe-harness.mjs';

const editorReady = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted() && window.StatusStrip;
const { page, finish, check } = await openProbe({ port: 8881, page: 'edit.html', scale: 1, settle: 1500, waitFor: editorReady });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SCALES = (process.env.SCALES || '1,2').split(',').map(Number);
const TOLERANCE = 0.35; // css px

/** Where ink starts and stops down a band of columns, in device pixels (probe-cloud's reading). */
function edges(png, band) {
  return page.evaluate(async (data, b) => {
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
    const bg = at(b.x0, 0);
    const d = (x, y) => { const p = at(x, y); return Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]); };
    const rows = [];
    for (let y = 0; y < c.height; y++) {
      let m = 0;
      for (let x = b.x0; x < b.x1; x++) m = Math.max(m, d(x, y));
      rows.push(m);
    }
    const full = Math.max(...rows);
    const cover = rows.map((m) => Math.min(1, m / full));
    const first = cover.findIndex((v) => v > 0.08);
    let last = -1;
    for (let i = cover.length - 1; i >= 0; i--) if (cover[i] > 0.08) { last = i; break; }
    return { top: first + 1 - cover[first], bottom: last + cover[last], full };
  }, png, band);
}

/** geo(): { clip: {x,y,width,height}, icon: [x0, x1], letter: [x0, x1] } in css px. */
async function measure(name, geo) {
  for (const s of SCALES) {
    await page.setViewport({ width: 1200, height: 800, deviceScaleFactor: s });
    await wait(350);
    const g = await page.evaluate(geo);
    if (!g) { check(false, `${name}: found on the page`); return; }
    const clip = { x: Math.floor(g.clip.x), y: Math.floor(g.clip.y), width: Math.ceil(g.clip.width), height: Math.ceil(g.clip.height) };
    const png = await page.screenshot({ encoding: 'base64', clip, captureBeyondViewport: false });
    const band = (r) => ({ x0: Math.max(0, Math.round((r[0] - clip.x) * s)), x1: Math.round((r[1] - clip.x) * s) });
    const L = await edges(png, band(g.letter));
    // A filled pill paints its box exactly: its centre is the box's. Anything else, its ink.
    const iconCentre = g.iconBox ? (g.iconBox[0] + g.iconBox[1]) / 2 - clip.y : (await edges(png, band(g.icon)).then((I) => (I.top + I.bottom) / 2 / s));
    const off = iconCentre - (L.top + L.bottom) / 2 / s;
    check(Math.abs(off) <= TOLERANCE, `${name} at ${s}x: the icon's ink is centred on the capital's (centre ${off > 0 ? 'low' : 'high'} by ${Math.abs(off).toFixed(2)} css px)`);
  }
  await page.setViewport({ width: 1200, height: 800, deviceScaleFactor: 1 });
}

// A placeholder's first glyph is read from the input's content box, about a capital wide.
let crash = null;
try {
  await page.evaluate(() => { if (window.Hint && Hint.isVisible()) Hint.dismiss(); });
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => { Settings.set('theme', t); window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } })); }, theme);
    await wait(300);

    // The strip: the checker's dot beside "Checked".
    await measure(`${theme}: the strip's dot beside Checked`, () => {
      const text = [...document.querySelectorAll('.jar-strip__seg--checker .jar-strip__label')].find((n) => n.textContent === 'Checked');
      const dot = text && text.parentElement.querySelector('.jar-strip__statusdot');
      if (!text || !dot) return null;
      const seg = text.parentElement.getBoundingClientRect();
      const range = document.createRange();
      range.setStart(text.firstChild, 0);
      range.setEnd(text.firstChild, 1);
      const c = range.getBoundingClientRect();
      const d = dot.getBoundingClientRect();
      return { clip: { x: d.left - 2, y: seg.top + 1, width: c.right - d.left + 4, height: seg.height - 2 }, icon: [d.left - 1, d.right + 1], letter: [c.left + 0.5, c.right - 0.5] };
    });

    // Settings: the search icon beside "Search…".
    await page.evaluate(() => SettingsUI.open('appearance'));
    await wait(500);
    await measure(`${theme}: Settings' search icon beside its placeholder`, () => {
      const dlg = [...document.querySelectorAll('dialog[open]')].pop();
      const input = dlg && [...dlg.querySelectorAll('input')].find((n) => n.placeholder === 'Search…');
      if (!input) return null;
      const icon = input.parentElement.querySelector('svg');
      const r = input.getBoundingClientRect();
      const cs = getComputedStyle(input);
      const start = r.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
      const em = parseFloat(cs.fontSize);
      const i = icon.getBoundingClientRect();
      const top = Math.min(r.top, i.top) + 2;
      const bottom = Math.max(r.bottom, i.bottom) - 2;
      return { clip: { x: i.left - 2, y: top, width: start + em - i.left + 4, height: bottom - top }, icon: [i.left, i.right], letter: [start, start + em * 0.55] };
    });
    await page.keyboard.press('Escape');
    await wait(400);

    // Available Keys: the filter icon beside "Filter by name or key…".
    await page.evaluate(() => AvailableMacros.open());
    await wait(600);
    await measure(`${theme}: Available Keys' filter icon beside its placeholder`, () => {
      const input = document.querySelector('.jar-macros__filter-input');
      const iconEl = document.querySelector('.jar-macros__filter-icon');
      if (!input || !iconEl) return null;
      const r = input.getBoundingClientRect();
      const cs = getComputedStyle(input);
      const start = r.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
      const em = parseFloat(cs.fontSize);
      const i = (iconEl.querySelector('svg') || iconEl).getBoundingClientRect();
      const top = Math.min(r.top, i.top) + 2;
      const bottom = Math.max(r.bottom, i.bottom) - 2;
      return { clip: { x: i.left - 2, y: top, width: start + em - i.left + 4, height: bottom - top }, icon: [i.left, i.right], letter: [start, start + em * 0.55] };
    });
    await page.evaluate(() => { const w = document.querySelector('.floating-window .floating-window__close, .floating-window [aria-label="Close"]'); if (w) w.click(); });
    await wait(400);

    // Notifications: the count beside the title.
    await page.evaluate(() => {
      Notifications.clear();
      Notifications.emit({ kind: 'info', category: 'ops', source: 'probe', title: 'One', body: 'a' });
      Notifications.emit({ kind: 'info', category: 'ops', source: 'probe', title: 'Two', body: 'b' });
      document.getElementById('btn-notifications').click();
    });
    await wait(500);
    await measure(`${theme}: the count beside Notifications`, () => {
      const title = document.querySelector('.notif-panel-title');
      const count = document.getElementById('notif-panel-count');
      if (!title || !count || count.hidden) return null;
      const range = document.createRange();
      range.setStart(title.firstChild, 0);
      range.setEnd(title.firstChild, 1);
      const c = range.getBoundingClientRect();
      const b = count.getBoundingClientRect();
      const h = title.closest('.notif-panel-header').getBoundingClientRect();
      return { clip: { x: c.left - 2, y: h.top + 1, width: b.right - c.left + 4, height: h.height - 2 }, icon: [b.left, b.right], iconBox: [b.top, b.bottom], letter: [c.left + 0.5, c.right - 0.5] };
    });
    await page.evaluate(() => { document.getElementById('btn-notifications').click(); Notifications.clear(); });
    await wait(300);
  }
} catch (e) {
  crash = e;
}
await finish('probe-icon-text', crash);
