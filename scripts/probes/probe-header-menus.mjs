// The top bar (Dean, 2026-10-06), in real Chrome, both themes:
//   - everything its buttons open drops from the bar's bottom edge by one rule
//     (`--header-menu-gap`): the account menu and the notifications panel start
//     at the same height; the menu bar's items (Project, Edit, Tools) open flush
//     under themselves, as a menu bar's do;
//   - the account button is there from the first paint, a placeholder until the
//     server answers, and its menu says where the account stands (here, a static
//     server: no accounts);
//   - Home is its own button in the editor, between the theme and the account.
//   node scripts/probes/probe-header-menus.mjs   →  scripts/.shots/header-menus-*.png
import path from 'node:path';
import { openProbe } from '../probe-harness.mjs';

const { page, outDir, check, finish, wait } = await openProbe({ port: 8884, page: 'edit.html', scale: 2, settle: 1500 });
let crash = null;
/** Where a menu starts: below the bar's bottom edge, and below its own button's. */
const tops = async (label, open, close, from) => {
  await open();
  await wait(450);
  const r = await page.evaluate((id) => {
    const header = document.querySelector('body > header').getBoundingClientRect();
    const own = id ? document.getElementById(id).getBoundingClientRect() : null;
    const menu = document.querySelector('#menu-root .menu.is-visible') || document.querySelector('.notif-panel.is-open, #notif-panel[aria-hidden="false"]');
    if (!menu) return null;
    const top = menu.getBoundingClientRect().top;
    return { bar: top - header.bottom, own: own ? top - own.bottom : null };
  }, from || null);
  await close();
  await wait(300);
  const round = (v) => (v == null ? null : Math.round(v * 10) / 10);
  return { label, gap: r ? round(r.bar) : null, own: r ? round(r.own) : null };
};
try {
  // From the first paint: the page ships the button, picture and all.
  const shipped = await page.evaluate(async () => {
    const res = await fetch('/edit.html');
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const b = doc.getElementById('btn-account');
    return { hidden: b.hidden, placeholder: !!b.querySelector('.account-avatar--placeholder svg') };
  });
  check(!shipped.hidden && shipped.placeholder, `the page ships the account button with its placeholder, shown (${JSON.stringify(shipped)})`);

  const order = await page.evaluate(() => [...document.querySelectorAll('.header-end > button')].filter((b) => !b.hidden).map((b) => b.id));
  check(order.join() === 'btn-notifications,btn-theme,btn-go-home,btn-account', `the editor's end of the bar: bell, theme, Home, account (${order.join(', ')})`);

  const account = await page.evaluate(() => {
    const b = document.getElementById('btn-account');
    return { state: b.dataset.state, label: b.getAttribute('aria-label'), placeholder: !!b.querySelector('.account-avatar--placeholder'), w: Math.round(b.getBoundingClientRect().width) };
  });
  check(account.state === 'none' && account.placeholder && account.w > 0, `no server here: the button stays, with its placeholder (${JSON.stringify(account)})`);

  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => { Settings.set('theme', t); window.dispatchEvent(new CustomEvent('beljar:settings-changed', { detail: { key: 'theme' } })); }, theme);
    await wait(300);
    const bar = [
      await tops('btn-account', () => page.click('#btn-account'), () => page.keyboard.press('Escape')),
      await tops('notifications', () => page.click('#btn-notifications'), () => page.click('#btn-notifications')),
    ];
    const menubar = [];
    for (const id of ['menu-project', 'menu-edit', 'menu-tools']) {
      menubar.push(await tops(id, () => page.click('#' + id), () => page.keyboard.press('Escape'), id));
    }
    console.log('  ' + theme + ': ' + JSON.stringify({ bar, menubar }));
    const gaps = bar.map((r) => r.gap);
    check(gaps.every((g) => g !== null) && Math.max(...gaps) - Math.min(...gaps) <= 0.5 && gaps[0] > 0,
      `${theme}: what the bar's buttons open starts the same distance below the bar (${gaps.join(', ')} px)`);
    check(menubar.every((r) => r.own !== null && Math.abs(r.own) <= 0.5),
      `${theme}: the menu bar's menus open flush under their items (${menubar.map((r) => r.own).join(', ')} px)`);

    await page.click('#btn-account');
    await wait(450);
    const menu = await page.evaluate(() => [...document.querySelectorAll('#menu-root .menu.is-visible .menu-status-title, #menu-root .menu.is-visible .menu-item')].map((n) => n.textContent.trim()));
    check(menu.join(' | ') === 'No accounts here', `${theme}: its menu says where the account stands, and nothing else (${menu.join(' | ')})`);
    const header = await page.$('body > header');
    const box = await header.boundingBox();
    await page.screenshot({ path: path.join(outDir, `header-menus-${theme}.png`), clip: { x: box.x + box.width - 420, y: 0, width: 420, height: 200 } });
    await page.keyboard.press('Escape');
    await wait(300);
    await page.click('#menu-project');
    await wait(450);
    await page.screenshot({ path: path.join(outDir, `header-menus-${theme}-project.png`), clip: { x: 0, y: 0, width: 420, height: 320 } });
    await page.keyboard.press('Escape');
    await wait(300);
  }

  // Home: its own button, and it goes home.
  await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), page.click('#btn-go-home')]);
  await page.waitForFunction(() => !!window.Home, { timeout: 30000 });
  await wait(800);
  const home = await page.evaluate(() => ({
    here: Routes.pageOf(location) === 'home',
    order: [...document.querySelectorAll('.header-end > button')].filter((b) => !b.hidden).map((b) => b.id),
    state: document.getElementById('btn-account').dataset.state,
  }));
  check(home.here, 'the Home button goes home');
  check(home.order.join() === 'btn-notifications,btn-theme,btn-account' && home.state === 'none',
    `home has no Home button (it is home), and the same account button (${home.order.join(', ')}; ${home.state})`);
} catch (e) { crash = e; }
await finish('probe-header-menus', crash);
