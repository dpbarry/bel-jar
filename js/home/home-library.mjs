/**
 * The Library as a view of home (docs/LIBRARY.md §3): /library is home's
 * document showing the catalogue instead of the projects, and /library/ID one
 * record. The two views share the header (the name, Projects and Library, the
 * bell, the account); switching between them is a new history entry, never a
 * new page, and Back goes back.
 *
 * Opening a copy of a record makes a project of its files, as Import folder
 * does (workspace/import-project.mjs), and opens it.
 */
import { Routes } from '../frame/routes.mjs';
import {
  loadRecords, loadedRecords, recordEntries, openingFile, whoShort, loadPublished, libraryData, fetchListing, whenServer,
  rebase, dirOf,
} from '../library/records.mjs';
import { copyWith } from '../library/library-menu.mjs';
import { drawCatalogue } from '../library/catalogue-view.mjs';
import { drawRecord } from '../library/record-view.mjs';
import { loadCodeDrawer, drawCode, countFunctions } from '../library/code-loader.mjs';
import { projectEntriesFromRawEntries, activeCfgByDirFor, createImportedProject } from '../workspace/import-project.mjs';

const g = typeof window !== 'undefined' ? window : globalThis;

/** Which view an address is: { view: 'projects' } or { view: 'library', record: id | null }. */
export function viewOf(loc) {
  if (Routes.pageOf(loc) !== 'library') return { view: 'projects' };
  return { view: 'library', record: Routes.recordOf(loc) };
}

/** The tab's title for a view. */
export function titleOf(v, record) {
  if (v.view !== 'library') return 'BelJar';
  if (record) return record.title + ' · BelJar';
  return 'Library · BelJar';
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

let catalogueState = { query: '', tag: null, sort: 'added' };
let catalogueScroll = 0;
let shown = null;
let onProjectsShown = null;
// A record opened from the catalogue: its way back is the browser's Back, so the catalogue returns as it was left.
let fromCatalogue = false;
// The view drawn next takes the keyboard (the first one, and one Back or a link chose).
let focusNext = false;

function toast(message, kind) {
  const T = g.Toasts;
  if (!T) return;
  if (kind === 'warn' && typeof T.warn === 'function') T.warn(message);
  else if (typeof T.show === 'function') T.show(message);
}

/**
 * Make a project of `record`'s files and open it; or of one of its files or
 * folders (`node`, file-tree.mjs's), what is inside a folder at the top.
 */
export async function openCopy(record, button, node) {
  if (button) button.disabled = true;
  try {
    let raw = await recordEntries(record, undefined, node ? node.paths : undefined);
    let name = record.title;
    let first = openingFile(record);
    if (node) {
      const from = node.kind === 'folder' ? node.path : dirOf(node.path);
      raw = raw.map((e) => ({ name: rebase(e.name, from, ''), text: e.text }));
      const base = node.path.slice(node.path.lastIndexOf('/') + 1);
      name = node.kind === 'folder' ? base : base.replace(/\.[^.]+$/, '');
      first = node.kind === 'file' ? raw[0].name : null;
    }
    const { projectEntries } = projectEntriesFromRawEntries(raw);
    const pid = createImportedProject({
      name,
      entries: projectEntries,
      // A published project says which suite each folder runs by; a bundled one is read as an imported folder is.
      activeCfgByDir: (!node && record.suites && Object.keys(record.suites).length ? record.suites : activeCfgByDirFor(projectEntries)) || undefined,
      activePath: first || undefined,
    });
    if (!pid) throw new Error('storage');
    Routes.go(Routes.editUrl(pid));
  } catch (_) {
    if (button) button.disabled = false;
    toast('Couldn’t make a copy of this. Check the connection and try again.', 'warn');
  }
}

/** A record's address, or one of its files' (the page opens on it). */
function linkTo(record, path) {
  return Routes.libraryUrl(record.id, true) + (path ? '#' + encodeURI(path) : '');
}

/** What a record offers to a right-click in the catalogue. */
export function recordMenu(record, open) {
  return [
    { label: 'Open', onSelect: open },
    { label: 'Open in a new tab', onSelect: () => g.open(Routes.libraryUrl(record.id), '_blank', 'noopener') },
    { label: 'Open a copy', onSelect: () => openCopy(record) },
    { type: 'separator' },
    { label: 'Copy link', onSelect: () => copyWith(linkTo(record, null), toast) },
  ];
}

/** What a file or a folder of a record offers to a right-click on its page. */
export function partMenu(record, node) {
  const items = [{ label: 'Open a copy', onSelect: () => openCopy(record, null, node) }];
  if (node.kind === 'file') {
    items.push({
      label: 'Copy contents',
      onSelect: () => recordEntries(record, undefined, [node.path]).then((raw) => copyWith(raw.length ? raw[0].text : '', toast), () => {
        toast('Couldn’t load this file. Check the connection and try again.', 'warn');
      }),
    });
    items.push({ label: 'Copy link', onSelect: () => copyWith(linkTo(record, node.path), toast) });
  }
  return items;
}

/** The header's two links, Projects and Library, the one `here` marked (the kit draws them too). */
export function navNodes(here) {
  return [['projects', 'Projects', () => Routes.homeUrl()], ['library', 'Library', () => Routes.libraryUrl()]].map(([id, label, href]) => {
    const a = el('a', 'home-nav__link' + (id === here ? ' is-here' : ''), label);
    a.dataset.view = id;
    a.href = href();
    if (id === here) a.setAttribute('aria-current', 'page');
    a.addEventListener('click', (e) => {
      if (e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      go(href());
    });
    return a;
  });
}

function drawNav(v) {
  const nav = document.getElementById('home-nav');
  if (!nav) return;
  if (!nav.childElementCount) nav.append(...navNodes(v.view));
  for (const a of nav.querySelectorAll('.home-nav__link')) {
    const on = a.dataset.view === v.view;
    a.classList.toggle('is-here', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

/** Show `url` (one of home's views) as a new history entry. */
export function go(url) {
  fromCatalogue = false;
  Routes.show(url);
  show();
}

function drawLibrary(main, v) {
  const box = el('div', 'home-library__inner');
  main.replaceChildren(box);
  loadRecords().then((bundled) => {
    if (shown !== v) return;
    const data = libraryData(bundled);
    if (!v.record) {
      const cat = drawCatalogue(box, {
        data,
        where: 'page',
        href: (r) => Routes.libraryUrl(r.id),
        onOpen: (r) => {
          catalogueScroll = main.scrollTop;
          go(Routes.libraryUrl(r.id));
          fromCatalogue = true;
        },
        state: catalogueState,
        onState: (s) => { catalogueState = s; },
        menu: (r) => recordMenu(r, () => {
          catalogueScroll = main.scrollTop;
          go(Routes.libraryUrl(r.id));
          fromCatalogue = true;
        }),
      });
      main.scrollTop = catalogueScroll;
      document.title = titleOf(v, null);
      main.libraryFocus = () => cat.focusSearch();
      if (focusNext) { focusNext = false; cat.focusSearch(); }
      whenServer(() => loadPublished().then((list) => {
        if (shown === v && list.length) cat.setData(libraryData(bundled));
      }));
      return;
    }
    const known = data.byId.get(v.record);
    if (known && !known.published) {
      drawRecordPage(main, box, v, known);
      return;
    }
    // A published project, named by its listing's id: read from the server, files and all
    // (the list has only their names), as it stands now.
    if ((known && known.published) || /^[A-Za-z0-9_-]{22}$/.test(v.record)) {
      fetchListing(v.record).then((got) => {
        if (shown !== v) return;
        if (got.record) drawRecordPage(main, box, v, got.record);
        else drawGone(box, v, got.why);
      });
      return;
    }
    drawGone(box, v, 'gone');
  }, () => {
    if (shown !== v) return;
    box.appendChild(el('p', 'lib-gone__text', 'Couldn’t load the library. Check the connection and try again.'));
  });
}

/** What the page says when an address names no record it can show, by why. */
export function goneWords(why) {
  if (why === 'too-large') return 'This project is too big to show here.';
  if (why === 'network') return 'Couldn’t load this. Check the connection and try again.';
  return 'There is nothing in the library at this address.';
}

function drawGone(box, v, why) {
  box.classList.add('lib-gone');
  box.appendChild(el('p', 'lib-gone__text', goneWords(why)));
  const back = el('a', 'lib-gone__link', 'Go to the Library');
  back.href = Routes.libraryUrl();
  back.addEventListener('click', (e) => { e.preventDefault(); go(Routes.libraryUrl()); });
  box.appendChild(back);
  document.title = titleOf(v, null);
}

function drawRecordPage(main, box, v, record) {
  document.title = titleOf(v, record);
  main.scrollTop = 0;
  const view = drawRecord(box, record, {
    where: 'page',
    back: {
      href: Routes.libraryUrl(),
      label: 'Library',
      run: () => {
        focusNext = true;
        if (fromCatalogue) g.history.back();
        else go(Routes.libraryUrl());
      },
    },
    linkUrl: Routes.libraryUrl(record.id, true),
    actions: [{ id: 'copy', label: 'Open a copy', icon: 'copy-plus', primary: true, run: (b) => openCopy(record, b) }],
    ready: loadCodeDrawer(),
    code: drawCode,
    countFunctions,
    file: decodeHash(),
    onFile: (path) => Routes.settle(Routes.libraryUrl(record.id) + '#' + encodeURI(path)),
    partMenu: (node) => partMenu(record, node),
    // A tag or a person on the page: the catalogue narrowed to it, or searching for them.
    onTag: (t) => {
      catalogueState = Object.assign({}, catalogueState, { query: '', tag: t });
      catalogueScroll = 0;
      focusNext = true;
      go(Routes.libraryUrl());
    },
    onPerson: (q) => {
      catalogueState = Object.assign({}, catalogueState, { query: q });
      catalogueScroll = 0;
      focusNext = true;
      go(Routes.libraryUrl());
    },
  });
  main.libraryFocus = () => view.focus();
  if (focusNext) { focusNext = false; view.focus(); }
}

function decodeHash() {
  try {
    return decodeURI(String(g.location.hash || '').replace(/^#/, '')) || null;
  } catch (_) {
    return null;
  }
}

/** Draw the view the address names. */
export function show() {
  const v = viewOf(g.location);
  shown = v;
  const projects = document.getElementById('home');
  const main = document.getElementById('home-library');
  if (!projects || !main) return v;
  drawNav(v);
  document.body.dataset.view = v.view;
  const library = v.view === 'library';
  projects.hidden = library;
  main.hidden = !library;
  if (library) drawLibrary(main, v);
  else {
    main.replaceChildren();
    document.title = titleOf(v, null);
    if (typeof onProjectsShown === 'function') onProjectsShown();
  }
  return v;
}

/** Wire the views: the address decides which shows; Back and Forward move between them. */
export function mountLibrary(opts = {}) {
  onProjectsShown = opts.onProjectsShown || null;
  const main = document.getElementById('home-library');
  // The palette's "/" goes to a record, as it does in the editor (library-panel.mjs).
  const palette = g.CommandPalette;
  if (palette && typeof palette.setProvider === 'function') {
    loadRecords().catch(() => {});
    palette.setProvider('library', () => {
      const b = loadedRecords();
      const d = b ? libraryData(b) : null;
      return d ? d.records.map((r) => ({ title: r.title, detail: whoShort(r) || r.summary, kind: 'library', run: () => go(Routes.libraryUrl(r.id)) })) : [];
    });
  }
  g.addEventListener('popstate', () => {
    fromCatalogue = false;
    show();
  });
  // "/" finds in the Library, as it does on the catalogue's own search box.
  document.addEventListener('keydown', (e) => {
    if (!main || main.hidden || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (typing || document.querySelector('dialog[open]')) return;
    if (e.key === '/') {
      const input = main.querySelector('.lib-search__input');
      if (input) {
        e.preventDefault();
        input.focus();
        input.select();
      } else if (shown && shown.record) {
        e.preventDefault();
        catalogueState = Object.assign({}, catalogueState);
        go(Routes.libraryUrl());
        setTimeout(() => { const i = main.querySelector('.lib-search__input'); if (i) i.focus(); }, 0);
      }
    }
  });
  focusNext = true;
  return show();
}

/** Focus where the Library view starts: its search, or a record's first action. */
export function focusLibrary() {
  const main = document.getElementById('home-library');
  if (main && typeof main.libraryFocus === 'function') main.libraryFocus();
}

export const HomeLibrary = { viewOf, titleOf, show, go, mountLibrary, focusLibrary, openCopy, navNodes };
