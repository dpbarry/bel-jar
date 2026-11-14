/**
 * The Library's menus (docs/LIBRARY.md): a right-click on a row, and a row's
 * + button, open the app's own menu (js/ui/menu.mjs) with what that row
 * offers. A row says what it offers by a function on its element,
 * `libraryMenu()` → items; a row without one, or with nothing to offer, keeps
 * the browser's menu. Inside the editor's Library window the menu opens in the
 * window's layer, or it would be drawn behind it.
 */
const g = globalThis;

function menu() {
  return g.Menu && typeof g.Menu.open === 'function' ? g.Menu : null;
}

function marked(row) {
  if (!row) return () => {};
  row.classList.add('is-menu-open');
  return () => row.classList.remove('is-menu-open');
}

/** Open `items` below `button` (a row's +, a "more" button). */
export function openMenuFrom(button, items, row) {
  const M = menu();
  if (!M || !items || !items.length) return;
  const done = marked(row || button.closest('.lib-tree__row, .lib-prow, .lib-row, .lib-card'));
  M.open({ anchor: button, side: 'bottom', align: 'start', items, onClose: done });
}

/** The element under `target`, inside `root`, that offers a menu. */
export function menuRowOf(target, root) {
  for (let n = target; n && n !== root && n.nodeType === 1; n = n.parentElement) {
    if (typeof n.libraryMenu === 'function') return n;
  }
  return null;
}

/** Right-clicks inside `root` open the menu of the row under them. Bound once per root. */
export function bindRowMenus(root) {
  if (!root || root.libraryMenusBound) return;
  root.libraryMenusBound = true;
  root.addEventListener('contextmenu', (e) => {
    const M = menu();
    if (!M) return;
    const row = menuRowOf(e.target, root);
    if (!row) return;
    const items = row.libraryMenu();
    if (!items || !items.length) return;
    e.preventDefault();
    let x = e.clientX;
    let y = e.clientY;
    // From the keyboard (the menu key, Shift+F10): under the row, not the window's corner.
    if (!x && !y) {
      const r = row.getBoundingClientRect();
      x = r.left + 16;
      y = r.bottom;
    }
    const done = marked(row);
    M.openContext({ x, y, items, target: row, onClose: done });
  });
}

/** Copy `text` (quietly, as the app copies: docs/UI.md), saying only a failure, through `say` (a toast). */
export function copyWith(text, say) {
  const nav = g.navigator;
  const p = nav && nav.clipboard ? nav.clipboard.writeText(text) : Promise.reject(new Error('clipboard'));
  return p.catch(() => { if (say) say('Couldn’t copy. Your browser didn’t allow it.', 'warn'); });
}
