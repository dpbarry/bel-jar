// The Settings dialog at 2x in both themes (docs/UI.md §6, §7): the selected category is
// a wash that fills the list from edge to edge with the open file's strip, and Reset all
// shares one bar along the bottom with the panel's own actions.
//   node scripts/probes/probe-settings.mjs  →  scripts/.shots/settings-*.png
import path from 'node:path';
import { openProbe } from '../probe-harness.mjs';

const { page, outDir, finish, wait, check } = await openProbe({ port: 8883, page: 'edit.html', scale: 2, settle: 1500 });
let crash = null;
try {
  await page.evaluate(() => { if (window.Hint && Hint.isVisible()) Hint.dismiss(); });
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => { Settings.set('theme', t); window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } })); }, theme);
    await page.evaluate(() => SettingsUI.open('appearance'));
    await wait(600);
    // As a pointer opens it: no keyboard ring (headless Chrome counts as keyboard).
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    const row = await page.evaluate(() => {
      const nav = document.querySelector('dialog[open] .jar-settings__nav');
      const item = nav.querySelector('.jar-settings__nav-item[aria-selected="true"]');
      const n = nav.getBoundingClientRect();
      const r = item.getBoundingClientRect();
      const strip = getComputedStyle(item, '::before');
      return { left: Math.round(r.left - n.left), right: Math.round(n.right - parseFloat(getComputedStyle(nav).borderRightWidth) - r.right), radius: getComputedStyle(item).borderTopLeftRadius, strip: strip.content !== 'none' ? strip.width : null };
    });
    check(row.left === 0 && row.right === 0 && row.radius === '0px' && row.strip, `${theme}: the selected category fills the list from edge to edge, with its strip (${JSON.stringify(row)})`);
    const card = await page.$('dialog[open] .jar-dialog__card--settings');
    await card.screenshot({ path: path.join(outDir, `settings-${theme}.png`) });
    const editor = await page.$('dialog[open] .jar-settings__nav-item[data-category="editor"]');
    await editor.hover();
    await wait(300);
    await card.screenshot({ path: path.join(outDir, `settings-${theme}-hover.png`) });
    // The bottom bar: Reset all under the list, the panel's actions beside it, level.
    await page.evaluate(() => document.querySelector('dialog[open] .jar-settings__nav-item[data-category="keybindings"]').click());
    await wait(400);
    await card.screenshot({ path: path.join(outDir, `settings-${theme}-keys.png`) });
    const bar = await page.evaluate(() => {
      const foot = document.querySelector('dialog[open] .jar-settings__nav-foot').getBoundingClientRect();
      const head = [...document.querySelectorAll('dialog[open] .jar-settings__panel')].find((p) => !p.hidden).querySelector('.jar-settings__panel-head').getBoundingClientRect();
      const card = document.querySelector('dialog[open] .jar-dialog__card--settings').getBoundingClientRect();
      return { footTop: foot.top, headTop: head.top, footBottom: foot.bottom, headBottom: head.bottom, cardBottom: card.bottom };
    });
    console.log('  bar ' + theme + ': ' + JSON.stringify(bar));
    check(Math.abs(bar.footTop - bar.headTop) < 0.5 && Math.abs(bar.footBottom - bar.headBottom) < 0.5, `${theme}: Reset all and the panel's actions share one bar (${bar.footTop} / ${bar.headTop})`);
    await page.keyboard.press('Escape');
    await wait(400);
  }
  console.log('  wrote scripts/.shots/settings-{dark,light}{,-hover,-keys}.png');
} catch (e) { crash = e; }
await finish('probe-settings', crash);
