// The component audit's instrument (plan v6 phase 02, u1; docs/UI.md §7): every
// kit section, and the editor's own surfaces the kit does not hold yet (the strip,
// explorer rows, side panels, a floating window, the palette, Settings, the
// notifications), shot in both themes.
//   node scripts/probes/shot-audit.mjs   →  scripts/.shots/audit/*.png
import fs from 'node:fs';
import path from 'node:path';
import { openProbe } from '../probe-harness.mjs';

const out = path.join(process.cwd(), 'scripts', '.shots', 'audit');
fs.mkdirSync(out, { recursive: true });
const shot = (name) => path.join(out, name + '.png');

// ── the kit, section by section ──────────────────────────────────────────────
{
  const { page, finish, wait } = await openProbe({ port: 8874, page: 'dev/kit.html', scale: 2, settle: 400, waitFor: () => window.KitReady === true });
  let crash = null;
  try {
    for (const theme of ['dark', 'light']) {
      await page.evaluate((t) => window.Kit.setTheme(t), theme);
      await wait(400);
      const sections = await page.$$('.kit-section');
      for (let i = 0; i < sections.length; i += 1) {
        const title = await sections[i].evaluate((s) => (s.querySelector('h2') || {}).textContent || 'section');
        await sections[i].screenshot({ path: shot(`kit-${i}-${title.toLowerCase().replace(/\W+/g, '-')}-${theme}`) });
      }
    }
  } catch (e) { crash = e; }
  await finish('shot-audit (kit)', crash);
}

// ── the editor's surfaces ───────────────────────────────────────────────────
{
  const { page, finish, wait } = await openProbe({ port: 8875, page: 'edit.html', scale: 1, settle: 2000 });
  let crash = null;
  const theme = (t) => page.evaluate((x) => {
    Settings.set('theme', x);
    window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } }));
  }, t);
  const close = () => page.keyboard.press('Escape').then(() => wait(300));
  try {
    await page.evaluate(() => {
      Notifications.emit({ kind: 'error', category: 'ops', source: 'run.finished', title: 'Errors in main.bel', body: 'The first is in main.bel, line 4.' });
      Notifications.emit({ kind: 'success', category: 'ops', source: 'orca.finished', title: 'Orca proved plus_zero', body: 'The proof waits in Harpoon for you to place it.' });
    });
    for (const t of ['dark', 'light']) {
      await theme(t);
      await wait(500);
      await page.screenshot({ path: shot(`editor-${t}`) });
      await page.evaluate(() => Commands.run('tools.palette'));
      await wait(500);
      await page.screenshot({ path: shot(`palette-${t}`) });
      await close();
      await page.evaluate(() => SettingsUI.open('appearance'));
      await wait(600);
      await page.screenshot({ path: shot(`settings-${t}`) });
      await close();
      await page.evaluate(() => { const b = document.getElementById('btn-notifications'); if (b) b.click(); });
      await wait(500);
      await page.screenshot({ path: shot(`notifications-${t}`) });
      await close();
      await page.evaluate(() => { if (window.AvailableMacros) AvailableMacros.open(); });
      await wait(700);
      await page.screenshot({ path: shot(`floating-${t}`) });
      await close();
      for (const id of ['btn-files', 'btn-harpoon', 'btn-inspector', 'btn-library']) {
        const opened = await page.evaluate((b) => { const n = document.getElementById(b); if (!n) return false; n.click(); return true; }, id);
        if (!opened) continue;
        await wait(700);
        await page.screenshot({ path: shot(`panel-${id.replace('btn-', '')}-${t}`) });
        await page.evaluate((b) => document.getElementById(b).click(), id);
        await wait(300);
      }
    }
  } catch (e) { crash = e; }
  await finish('shot-audit (editor)', crash);
}
console.log('  wrote scripts/.shots/audit/');
