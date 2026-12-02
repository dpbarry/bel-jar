// Every side panel's header is one component (docs/UI.md §7, "Panel headers"): the label
// starts at the same inset, the headers are the same height, the last control ends at the
// same inset. Shots of each at 2x in both themes, and the inspector's with its search open.
//   node scripts/probes/probe-panel-headers.mjs   →  scripts/.shots/audit/header-*.png
import path from 'node:path';
import fs from 'node:fs';
import { openProbe } from '../probe-harness.mjs';

const out = path.join(process.cwd(), 'scripts', '.shots', 'audit');
fs.mkdirSync(out, { recursive: true });
const { page, check, finish, wait } = await openProbe({ port: 8878, page: 'edit.html', scale: 2, settle: 1500 });
let crash = null;
try {
  await page.evaluate(() => { if (window.Hint && Hint.isVisible()) Hint.dismiss(); });
  const rows = {};
  for (const id of ['files', 'inspector', 'library', 'harpoon']) {
    await page.click('#btn-' + id);
    await wait(500);
    rows[id] = await page.evaluate(() => {
      const panel = [...document.querySelectorAll('.panel')].find((p) => p.getBoundingClientRect().width > 50 && p.querySelector('.panel-header'));
      const header = panel.querySelector('.panel-header');
      const label = header.querySelector('.panel-label');
      const h = header.getBoundingClientRect();
      // The label's text as drawn: its box may stretch across the header.
      const range = document.createRange();
      range.selectNodeContents(label);
      const l = range.getBoundingClientRect();
      const controls = [...header.querySelectorAll('.icon-btn, .hsearch')].filter((n) => { const r = n.getBoundingClientRect(); return r.width > 0 && !n.hidden; });
      const lastRight = Math.max(...controls.map((n) => n.getBoundingClientRect().right), -Infinity);
      // A closed search is its icon; its box is wider than what is drawn.
      const drawn = (n) => (n.classList.contains('hsearch') ? n.querySelector('.hsearch__icon') || n : n).getBoundingClientRect();
      const overlap = controls.some((n) => { const r = drawn(n); return r.left < l.right - 0.5 && r.right > l.left + 0.5; });
      return { labelInset: Math.round(l.left - h.left), height: Math.round(h.height), endInset: controls.length ? Math.round(h.right - lastRight) : null, controls: controls.length, overlap };
    });
    for (const theme of ['dark', 'light']) {
      await page.evaluate((t) => { Settings.set('theme', t); window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } })); }, theme);
      await wait(300);
      const header = await page.evaluateHandle(() => [...document.querySelectorAll('.panel .panel-header')].find((n) => n.getBoundingClientRect().width > 50));
      await header.asElement().screenshot({ path: path.join(out, `header-${id}-${theme}.png`) });
    }
    if (id === 'inspector') {
      await page.click('#inspector-search');
      await wait(400);
      const open = await page.evaluate(() => {
        const header = document.querySelector('.inspector-header-bar');
        const search = document.getElementById('inspector-search').getBoundingClientRect();
        const follow = document.getElementById('inspector-sync-toggle').getBoundingClientRect();
        const h = header.getBoundingClientRect();
        return { open: header.classList.contains('is-search-open'), searchLeft: Math.round(search.left - h.left), gapToFollow: Math.round(follow.left - search.right), labelOpacity: getComputedStyle(header.querySelector('.inspector-panel-label')).opacity };
      });
      console.log('  inspector search open:', JSON.stringify(open));
      check(open.open && open.searchLeft <= 12 && open.gapToFollow >= -1 && open.gapToFollow <= 6, `the open search spans from the label's inset to the follow button (${JSON.stringify(open)})`);
      await (await page.$('.inspector-header-bar')).screenshot({ path: path.join(out, 'header-inspector-search-open.png') });
      await page.keyboard.press('Escape');
      await wait(300);
    }
    await page.click('#btn-' + id);
    await wait(300);
  }
  console.log('  ' + JSON.stringify(rows));
  const insets = Object.values(rows).map((r) => r.labelInset);
  const heights = Object.values(rows).map((r) => r.height);
  const ends = Object.values(rows).filter((r) => r.endInset != null).map((r) => r.endInset);
  check(new Set(insets).size === 1, `every label starts at the same inset (${insets.join(', ')})`);
  check(new Set(heights).size === 1, `every header is the same height (${heights.join(', ')})`);
  check(Math.max(...ends) - Math.min(...ends) <= 1, `the last control ends at the same inset in each (${ends.join(', ')})`);
  check(Object.values(rows).every((r) => !r.overlap), 'no control sits over a label');
} catch (e) { crash = e; }
await finish('probe-panel-headers', crash);
