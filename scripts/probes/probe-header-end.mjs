// The header's end, signed out (docs/UI.md §7, "Header, signed out"): a hidden icon
// button (the cloud) takes no room, so the last icon, the account's, stands at the
// same inset on both pages. A hidden button once kept its slot, empty: `.icon-btn`'s
// display outranked the `hidden` attribute.
//   node scripts/probes/probe-header-end.mjs
import { openProbe } from '../probe-harness.mjs';

const { page, check, finish } = await openProbe({ port: 8876, page: 'edit.html', scale: 1, settle: 1500 });
let crash = null;
const measure = () => page.evaluate(() => {
  const header = document.querySelector('header').getBoundingClientRect();
  const buttons = [...document.querySelectorAll('header .icon-btn')];
  const hidden = buttons.filter((b) => b.hidden).map((b) => ({ id: b.id, w: Math.round(b.getBoundingClientRect().width) }));
  const shown = buttons.filter((b) => !b.hidden && b.closest('.header-end'));
  const last = shown[shown.length - 1].getBoundingClientRect();
  return { inset: Math.round(header.right - last.right), hidden };
});
try {
  const editor = await measure();
  await page.goto(page.url().replace(/edit\.html.*$/, 'index.html?home'), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.Home, { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1000));
  const home = await measure();
  console.log('  editor ' + JSON.stringify(editor) + '\n  home   ' + JSON.stringify(home));
  check(editor.hidden.some((b) => b.id === 'btn-sync') && home.hidden.some((b) => b.id === 'btn-sync')
    && ![...editor.hidden, ...home.hidden].some((b) => b.id === 'btn-account'), 'signed out, the cloud is hidden on both pages, and the account button is not');
  check([...editor.hidden, ...home.hidden].every((b) => b.w === 0), `and a hidden icon button takes no room (${JSON.stringify([...editor.hidden, ...home.hidden])})`);
  check(editor.inset === home.inset, `the last icon stands at the same inset on both pages (editor ${editor.inset}px, home ${home.inset}px)`);
} catch (e) { crash = e; }
await finish('probe-header-end', crash);
