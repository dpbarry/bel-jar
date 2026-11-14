/**
 * The Library window (docs/LIBRARY.md §5): the editor's panel opened large.
 * The same catalogue as home's Library page, and a record drawn in place, so
 * the Library looks and works the same from either page. In the editor a
 * record offers to add its files to this project beside opening a copy.
 */
import { createDialog, openDialog, requestDialogClose } from '../ui/dialog.mjs';
import { Routes } from '../frame/routes.mjs';
import { loadRecords, libraryData, loadPublished, whenServer, fetchListing } from './records.mjs';
import { drawCatalogue } from './catalogue-view.mjs';
import { drawRecord } from './record-view.mjs';
import { loadCodeDrawer, drawCode, countFunctions } from './code-loader.mjs';

let open = null;
let catalogueState = { query: '', tag: null, sort: 'added' };

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/**
 * Open the window, on the catalogue or on record `opts.record` (an id).
 *   file        the file of that record to show
 *   query       words to search for at once (the panel's own, when it has some)
 *   onAdd       (record, button) → add its files to this project
 *   onCopy      record → open a copy of it as a project of its own
 *   recordMenu  (record, open) → a right-click's items on a record
 *   partMenu    (record, node) → a right-click's items on one of its files or folders
 *   partAdd     (record, node, button) → a file's or folder's +
 */
export function openLibraryWindow(opts = {}) {
  const body = el('div', 'lib-window__body');
  const inner = el('div', 'lib-window__inner');
  body.appendChild(inner);
  if (open) requestDialogClose(open);
  if (typeof opts.query === 'string' && opts.query.trim()) catalogueState = Object.assign({}, catalogueState, { query: opts.query });
  const dialogEl = createDialog({
    ariaLabel: 'Library',
    title: 'Library',
    content: body,
    className: 'lib-window-wrap',
    cardClass: 'lib-window',
    closeLabel: 'Close',
    removeOnClose: true,
  });
  dialogEl.addEventListener('close', () => { if (open === dialogEl) open = null; });
  open = dialogEl;
  openDialog(dialogEl);

  let scrollWas = 0;
  let catalogue = null;

  function showCatalogue(data, focus) {
    inner.replaceChildren();
    const box = el('div');
    inner.appendChild(box);
    catalogue = drawCatalogue(box, {
      data,
      where: 'window',
      href: null,
      onOpen: (r) => {
        scrollWas = body.scrollTop;
        openRecord(data, r);
      },
      state: catalogueState,
      onState: (s) => { catalogueState = s; },
      menu: typeof opts.recordMenu === 'function' ? (r) => opts.recordMenu(r, () => {
        scrollWas = body.scrollTop;
        openRecord(data, r);
      }) : null,
    });
    body.scrollTop = scrollWas;
    if (focus) catalogue.focusSearch();
  }

  /** A record: a published one is read first, files and all (the list has only their names). */
  function openRecord(data, r, file) {
    if (!r.published) {
      showRecord(data, r, true, file);
      return;
    }
    fetchListing(r.id).then((got) => {
      if (open !== dialogEl) return;
      if (got.record) showRecord(data, got.record, true, file);
      else {
        inner.replaceChildren(el('p', 'lib-cat__none', got.why === 'gone' ? 'This is no longer in the library.' : 'Couldn’t load this. Check the connection and try again.'));
      }
    });
  }

  function showRecord(data, record, focus, file) {
    inner.replaceChildren();
    const box = el('div');
    inner.appendChild(box);
    body.scrollTop = 0;
    const actions = [];
    if (typeof opts.onAdd === 'function') {
      actions.push({ id: 'add', label: 'Add to this project', icon: 'plus', run: (b) => opts.onAdd(record, b) });
    }
    if (typeof opts.onCopy === 'function') {
      actions.push({ id: 'copy', label: 'Open a copy', icon: 'copy-plus', primary: true, run: () => {
        requestDialogClose(dialogEl);
        opts.onCopy(record);
      } });
    }
    const view = drawRecord(box, record, {
      where: 'window',
      back: { label: 'Library', run: () => showCatalogue(data, true) },
      linkUrl: Routes.libraryUrl(record.id, true),
      actions,
      ready: loadCodeDrawer(),
      code: drawCode,
      countFunctions,
      file: file || null,
      partMenu: typeof opts.partMenu === 'function' ? (node) => opts.partMenu(record, node) : null,
      onTag: (t) => {
        catalogueState = Object.assign({}, catalogueState, { query: '', tag: t });
        scrollWas = 0;
        showCatalogue(data, true);
      },
      onPerson: (q) => {
        catalogueState = Object.assign({}, catalogueState, { query: q });
        scrollWas = 0;
        showCatalogue(data, true);
      },
      partAdd: typeof opts.partAdd === 'function' ? (node, b) => opts.partAdd(record, node, b) : null,
    });
    if (focus) view.focus();
  }

  loadRecords().then((bundled) => {
    if (open !== dialogEl) return;
    const data = libraryData(bundled);
    const record = opts.record ? data.byId.get(opts.record) : null;
    if (record) openRecord(data, record, opts.file);
    else showCatalogue(data, true);
    whenServer(() => loadPublished().then((list) => {
      if (open !== dialogEl || !list.length || !catalogue || !inner.contains(catalogue.input)) return;
      catalogue.setData(libraryData(bundled));
    }));
  }, () => {
    inner.appendChild(el('p', 'lib-cat__none', 'Couldn’t load the library. Check the connection and try again.'));
  });

  return dialogEl;
}

/** Close the window, when it is open. */
export function closeLibraryWindow() {
  if (open) requestDialogClose(open);
}
