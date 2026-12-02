// What colour the Library's counts are drawn in, against the names beside them and the accent
// (docs/UI.md §7, "Library rows": a count in the accent reads as a link). Both counts: a
// section's beside its heading, and a choice's in the Tags / Authors menus.
//   node scripts/probes/measure-library-count.mjs
import { openProbe } from '../probe-harness.mjs';

const { page, check, finish, wait } = await openProbe({ port: 8879, page: 'index.html?library', scale: 1, settle: 1500, waitFor: () => !!window.Home });
const until = (fn, ms = 10000) => page.waitForFunction(fn, { timeout: ms, polling: 50 }).then(() => true, () => false);
let crash = null;
try {
  check(await until(() => !document.getElementById('home-library').hidden && !!document.querySelector('.lib-cat__count')),
    'the Library is open, with a count beside a heading');
  await page.click('[data-tool="tags"]');
  check(await until(() => !!document.querySelector('.lib-choices__count')), 'and the Tags menu is open, with a count beside a tag');
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => { Settings.set('theme', t); window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } })); }, theme);
    await wait(300);
    const c = await page.evaluate(() => {
      const colour = (n) => (n ? getComputedStyle(n).color : null);
      const probe = document.createElement('span');
      document.body.appendChild(probe);
      const token = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
      const out = { accent: token('--accent-high'), mutedMid: token('--muted-mid') };
      probe.remove();
      out.heading = colour(document.querySelector('.lib-cat__h'));
      out.headingCount = colour(document.querySelector('.lib-cat__count'));
      out.choice = colour(document.querySelector('.lib-choices__label'));
      out.choiceCount = colour(document.querySelector('.lib-choices__count'));
      return out;
    });
    console.log('  ' + theme + ' ' + JSON.stringify(c));
    for (const k of ['headingCount', 'choiceCount']) {
      check(c[k] && c[k] !== c.accent, `${theme}: the ${k === 'headingCount' ? 'section' : 'menu'} count is not drawn in the accent (${c[k]} vs ${c.accent})`);
      check(c[k] === c.mutedMid, `${theme}: it is --muted-mid (${c[k]} vs ${c.mutedMid})`);
    }
  }
} catch (e) { crash = e; }
await finish('measure-library-count', crash);
