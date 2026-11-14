/**
 * A record's files as a tree (docs/LIBRARY.md §4, §5): folders first, then the
 * files in the record's own order, each folder opened and closed by its
 * chevron. Drawn the same on a record's page and under a record in the
 * editor's panel. A row is a file or a folder of the record; what can be done
 * with one is the caller's (`opts.add`, `opts.menu`).
 */
import { iconSvg } from './library-icons.mjs';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/**
 * The tree of `files` ([{ path }]): { dirs: [{ name, path, dirs, files }], files }.
 * Folders by name; files in the order given.
 */
export function treeOf(files) {
  const root = { name: '', path: '', dirs: [], files: [] };
  const byPath = new Map([['', root]]);
  function folder(path) {
    if (byPath.has(path)) return byPath.get(path);
    const slash = path.lastIndexOf('/');
    const parent = folder(slash === -1 ? '' : path.slice(0, slash));
    const made = { name: path.slice(slash + 1), path, dirs: [], files: [] };
    parent.dirs.push(made);
    byPath.set(path, made);
    return made;
  }
  for (const f of files || []) {
    const slash = f.path.lastIndexOf('/');
    folder(slash === -1 ? '' : f.path.slice(0, slash)).files.push(f);
  }
  (function sort(d) {
    d.dirs.sort((a, b) => a.name.localeCompare(b.name));
    d.dirs.forEach(sort);
  })(root);
  return root;
}

/** Every file path under folder `dir` of a tree. */
export function pathsUnder(dir) {
  const out = dir.files.map((f) => f.path);
  for (const d of dir.dirs) out.push(...pathsUnder(d));
  return out;
}

/**
 * Draw `record`'s files into `ul`. `opts`:
 *   current   the path of the file shown, or null
 *   onFile    path → show it
 *   closed    a Set of folder paths that are closed (kept by the caller)
 *   add       (node, button) → the row's + was pressed; no + without it
 *   addLabel  the + button's words
 *   menu      node → menu items for a right-click (node: { kind, path, paths })
 * Returns { setCurrent(path) }.
 */
export function drawFileTree(ul, record, opts = {}) {
  const closed = opts.closed || new Set();
  const tree = treeOf(record.files || []);
  ul.classList.add('lib-tree');
  ul.setAttribute('role', 'tree');

  function row(node, depth, label, iconName, li) {
    const r = el('div', 'lib-tree__row');
    r.style.setProperty('--depth', String(depth));
    const b = el('button', 'lib-tree__item');
    b.type = 'button';
    b.setAttribute('role', 'treeitem');
    b.dataset.kind = node.kind;
    b.dataset.path = node.path;
    const icon = el('span', 'lib-tree__icon');
    icon.innerHTML = iconSvg(iconName);
    b.appendChild(icon);
    b.appendChild(el('span', 'lib-tree__name', label));
    r.appendChild(b);
    if (typeof opts.add === 'function') {
      const add = el('button', 'lib-tree__add');
      add.type = 'button';
      const words = opts.addLabel || 'Add to this project';
      add.setAttribute('aria-label', words);
      add.dataset.tooltip = words;
      add.setAttribute('aria-haspopup', 'menu');
      add.innerHTML = iconSvg('plus');
      add.addEventListener('click', (e) => {
        e.stopPropagation();
        opts.add(node, add);
      });
      r.appendChild(add);
    }
    if (typeof opts.menu === 'function') r.libraryMenu = () => opts.menu(node);
    li.appendChild(r);
    return b;
  }

  function drawDir(dir, depth, into) {
    for (const d of dir.dirs) {
      const li = el('li', 'lib-tree__node');
      const node = { kind: 'folder', path: d.path, paths: pathsUnder(d) };
      const shut = closed.has(d.path);
      const b = row(node, depth, d.name, 'chevron-right', li);
      b.setAttribute('aria-expanded', shut ? 'false' : 'true');
      const kids = el('ul', 'lib-tree__kids');
      kids.setAttribute('role', 'group');
      kids.hidden = shut;
      b.addEventListener('click', () => {
        const open = kids.hidden;
        kids.hidden = !open;
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) closed.delete(d.path);
        else closed.add(d.path);
      });
      drawDir(d, depth + 1, kids);
      li.appendChild(kids);
      into.appendChild(li);
    }
    for (const f of dir.files) {
      const li = el('li', 'lib-tree__node');
      const node = { kind: 'file', path: f.path, paths: [f.path] };
      const b = row(node, depth, f.path.slice(f.path.lastIndexOf('/') + 1), 'file', li);
      b.setAttribute('aria-current', f.path === opts.current ? 'true' : 'false');
      b.addEventListener('click', () => { if (typeof opts.onFile === 'function') opts.onFile(f.path); });
      into.appendChild(li);
    }
  }

  ul.replaceChildren();
  drawDir(tree, 0, ul);

  return {
    setCurrent(path) {
      for (const b of ul.querySelectorAll('.lib-tree__item[data-kind="file"]')) {
        b.setAttribute('aria-current', b.dataset.path === path ? 'true' : 'false');
      }
      // A closed folder holding it opens.
      let li = ul.querySelector('.lib-tree__item[aria-current="true"]');
      li = li && li.closest('.lib-tree__kids');
      while (li && ul.contains(li)) {
        if (li.hidden) {
          li.hidden = false;
          const head = li.parentElement.querySelector(':scope > .lib-tree__row > .lib-tree__item');
          if (head) {
            head.setAttribute('aria-expanded', 'true');
            closed.delete(head.dataset.path);
          }
        }
        li = li.parentElement && li.parentElement.closest('.lib-tree__kids');
      }
    },
  };
}
