/**
 * The editor's Library panel (docs/LIBRARY.md §5): records (panel-view.mjs
 * draws them), the panel's search, and the window a record opens in, its
 * files and folders there (library-window.mjs). What it does to the project lives here:
 * adding a record, or one of its files or folders, to this project or to a
 * suite; putting a file's text into the open file; and making a project of a
 * copy of one.
 *
 * Global: Library.init(opts), as app-explorer-bootstrap.mjs wires it.
 */
import {
  loadRecords, loadedRecords, recordEntries, openingFile, whoShort, loadPublished, libraryData, whenServer,
  rebase, dirOf,
} from './records.mjs';
import { drawPanel } from './panel-view.mjs';
import { openLibraryWindow, closeLibraryWindow } from './library-window.mjs';
import { openMenuFrom, copyWith } from './library-menu.mjs';
import { Routes } from '../frame/routes.mjs';

const global = globalThis;

/**
 * Where a record's files go in a project: one file at the top level, more in a
 * folder named after the record (its suites name their files relative to it).
 */
export function addedPaths(record, paths) {
  if (paths.length <= 1) return paths.slice();
  return paths.map((p) => record.id + '/' + p);
}

/** The suites a file can be added to: each folder's active suites, by name ([{ dir, cfgPath, label }]). */
export function activeSuites(files, activeCfgsForDir) {
  const names = new Set(files.map((f) => f.name));
  const dirs = new Set(files.filter((f) => /\.cfg$/i.test(f.name)).map((f) => dirOf(f.name)));
  const out = [];
  for (const dir of dirs) {
    for (const cfgPath of activeCfgsForDir(dir) || []) {
      if (!cfgPath || !names.has(cfgPath)) continue;
      const base = cfgPath.slice(cfgPath.lastIndexOf('/') + 1);
      out.push({ dir, cfgPath, label: dir ? dir + '/' + base : base });
    }
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

/** The paths an upload plan put in the project (created, replaced, or in a folder replaced). */
export function madeBy(plan) {
  return (plan.create || []).map((c) => c.name).concat((plan.replace || []).map((r) => r.name))
    .concat(...(plan.replaceFolder || []).map((r) => r.entries.map((e) => e.name)));
}

/**
 * What the toast says once something is added (Dean, 13 November: the panel no
 * longer goes to what was added, so this is how you know). `made` is what went
 * in; `what` is the record's title, for a record of several files; `into` is the
 * folder it was put in ('' the top level), or a suite's name.
 */
export function addedWords(made, { what, kind, into, suite } = {}) {
  if (!made.length) return '';
  const base = (p) => p.slice(p.lastIndexOf('/') + 1);
  const at = suite ? suite : into ? into + '/' : 'this project';
  if (kind === 'folder') {
    const rest = into && made[0].startsWith(into + '/') ? made[0].slice(into.length + 1) : made[0];
    return 'Added ' + rest.split('/')[0] + '/ to ' + at + '.';
  }
  if (made.length === 1) return 'Added ' + base(made[0]) + ' to ' + at + '.';
  return 'Added ' + (what || made.length + ' files') + ' to this project, in ' + made[0].split('/')[0] + '/.';
}

/** A file Beluga reads as source (not a suite). */
function isSource(path) {
  return /\.(bel|elf|lf)$/i.test(path);
}

function init(opts) {
  opts = opts || {};
  const container = opts.container;
  const searchEl = opts.searchEl;
  if (!container) return null;
  const searchWrap = document.getElementById('library-search-wrap');
  const expandBtn = document.getElementById('library-expand');

  let data = null;
  let query = '';
  let tag = null;
  let failed = false;

  function toast(msg, kind) {
    if (msg && typeof opts.showToast === 'function') opts.showToast(msg, { kind: kind || 'info' });
  }

  /** The text a project gets: spelled as the editor spells it, and laid out as it would be. */
  function prepare(code, path) {
    if (!/\.(bel|elf)$/i.test(path) || typeof global.BelEditor === 'undefined') return code;
    const BE = global.BelEditor;
    const expanded = typeof BE.maybeExpandBelAliases === 'function' ? BE.maybeExpandBelAliases(code) : code;
    if (typeof BE.formatSource !== 'function') return expanded;
    return BE.formatSource(expanded, { quiet: true }) ?? expanded;
  }

  async function entriesOf(record, at) {
    const raw = await recordEntries(record);
    const names = at(record, raw.map((e) => e.name));
    return raw.map((e, i) => ({ name: names[i], text: prepare(e.text, e.name) }));
  }

  function resolvePlan(incoming, existing) {
    const NC = global.NameConflicts;
    const CD = global.ConflictDialog;
    if (!NC) return Promise.resolve({ create: incoming.slice(), replace: [], replaceFolder: [] });
    const roots = typeof NC.uploadFolderBatchRoots === 'function' ? NC.uploadFolderBatchRoots(incoming) : [];
    const conflicts = NC.detectUploadConflicts(existing, incoming, { folderBatchRoots: roots });
    if (!conflicts.length) return Promise.resolve(NC.applyResolutions(existing, incoming, [], []));
    if (!CD) {
      const names = existing.map((f) => f.name);
      const renamed = incoming.map((entry) => {
        const name = NC.nameConflict(existing, entry.name) ? NC.suggestNewPath(entry.name, names) : entry.name;
        names.push(name);
        return { name, text: entry.text };
      });
      return Promise.resolve(NC.applyResolutions(existing, renamed, [], []));
    }
    return CD.resolveConflicts(conflicts, { context: 'library' }).then((resolutions) => {
      if (resolutions === null) return null;
      return NC.applyResolutions(existing, incoming, conflicts, resolutions);
    });
  }

  function syncActiveCfgs() {
    const P = global.Persist;
    const PS = global.ProjectSource;
    if (!P || !PS || typeof PS.inferActiveCfgByDir !== 'function' || typeof P.backfillActiveCfgByDir !== 'function') return;
    P.backfillActiveCfgByDir(PS.inferActiveCfgByDir(P.listFiles(), (id) => P.getFileText(id)));
  }

  /**
   * Add `record`'s files to this project, and say so. It stays where it is: the
   * file being worked on stays open (Dean, 13 November).
   */
  async function addToProject(record, button) {
    const P = global.Persist;
    if (!P || typeof opts.applyUploadPlan !== 'function') return;
    if (button) button.disabled = true;
    try {
      const incoming = await entriesOf(record, addedPaths);
      const plan = await resolvePlan(incoming, P.listFiles());
      if (!plan) return;
      const was = activeFile();
      opts.applyUploadPlan(plan);
      syncActiveCfgs();
      if (typeof opts.onProjectChanged === 'function') {
        opts.onProjectChanged({ modifiedActive: !!(was && (plan.replace || []).some((r) => r.id === was.id)) });
      }
      if (typeof opts.afterSuiteEdit === 'function') opts.afterSuiteEdit(incoming.length > 1 ? record.id : '');
      toast(addedWords(madeBy(plan), { what: record.title }), 'success');
    } catch (_) {
      toast('Couldn’t add it. Check the connection and try again.', 'warn');
    } finally {
      if (button) button.disabled = false;
    }
  }

  /** A project of its own, from a copy of `record`, or of one of its files or folders (`node`). */
  async function openCopy(record, node) {
    if (typeof opts.onExportAsNewProject !== 'function') return;
    try {
      if (!node) {
        const entries = await entriesOf(record, (r, paths) => paths);
        opts.onExportAsNewProject({ defaultName: record.title, entries, activeRelPath: openingFile(record) });
        return;
      }
      const from = node.kind === 'folder' ? node.path : dirOf(node.path);
      const raw = await recordEntries(record, undefined, node.paths);
      const entries = raw.map((e) => ({ name: rebase(e.name, from, ''), text: prepare(e.text, e.name) }));
      const name = node.path.slice(node.path.lastIndexOf('/') + 1);
      opts.onExportAsNewProject({
        defaultName: node.kind === 'folder' ? name : name.replace(/\.[^.]+$/, ''),
        entries,
        activeRelPath: node.kind === 'file' ? entries[0].name : null,
      });
    } catch (_) {
      toast('Couldn’t make a copy of this. Check the connection and try again.', 'warn');
    }
  }

  // ── A file or a folder of a record, on its own ─────────────────────────

  function files() {
    const P = global.Persist;
    return P && typeof P.listFiles === 'function' ? P.listFiles() : [];
  }

  function activeFile() {
    const id = typeof opts.getActiveFileId === 'function' ? opts.getActiveFileId() : null;
    return id ? files().find((f) => f.id === id) || null : null;
  }

  /** The folder the open file is in, when it is in one. */
  function openFolder() {
    const f = activeFile();
    const dir = f ? dirOf(f.name) : '';
    return dir || null;
  }

  function suites() {
    if (typeof opts.activeCfgsForDir !== 'function') return [];
    return activeSuites(files(), opts.activeCfgsForDir);
  }

  /**
   * The open editor, when Beluga from the Library can go into its file: a Beluga file, not a
   * suite's .cfg or a .calf file, where Beluga's text means something else or nothing.
   */
  function editor() {
    const ed = typeof opts.getEditor === 'function' ? opts.getEditor() : null;
    const f = activeFile();
    return ed && f && isSource(f.name) && typeof ed.insertTop === 'function' ? ed : null;
  }

  /**
   * Add `node` (a file or a folder of `record`) to this project, in folder
   * `into` ('' the top level): a file by its name, a folder by its name with
   * what is inside. With `suite`, the file goes in the suite's folder and at
   * the head of its list. Said by a toast; nothing is opened.
   */
  async function addPart(record, node, into, suite) {
    const P = global.Persist;
    if (!P || typeof opts.applyUploadPlan !== 'function') return;
    try {
      const raw = await recordEntries(record, undefined, node.paths);
      const from = dirOf(node.path);
      const incoming = raw.map((e) => ({ name: rebase(e.name, from, suite ? suite.dir : into), text: prepare(e.text, e.name) }));
      const plan = await resolvePlan(incoming, P.listFiles());
      if (!plan) return;
      const was = activeFile();
      opts.applyUploadPlan(plan);
      syncActiveCfgs();
      const made = madeBy(plan);
      let inSuite = !!suite;
      if (suite && made.length === 1 && typeof P.prependEntryToCfg === 'function') {
        if (!P.prependEntryToCfg(suite.cfgPath, made[0])) {
          inSuite = false;
          toast('It’s already in ' + suite.label + '.', 'warn');
        }
      }
      const dir = suite ? suite.dir : (made.length > 1 ? dirOf(made[0]) : into);
      if (typeof opts.afterSuiteEdit === 'function') opts.afterSuiteEdit(dir || '');
      if (typeof opts.onProjectChanged === 'function') {
        opts.onProjectChanged({ modifiedActive: !!(was && (plan.replace || []).some((r) => r.id === was.id)) });
      }
      // Said, not shown: the file being worked on stays open (Dean, 13 November).
      if (!suite || inSuite) {
        toast(addedWords(made, { kind: node.kind, into: suite ? '' : into, suite: suite ? suite.label : null }), 'success');
      }
    } catch (_) {
      toast('Couldn’t add it. Check the connection and try again.', 'warn');
    }
  }

  /** Put a file's text into the open file: at the cursor, the top or the bottom. */
  async function insertPart(record, node, where) {
    try {
      const raw = await recordEntries(record, undefined, [node.path]);
      const ed = editor();
      if (!ed || !raw.length) return;
      const code = prepare(raw[0].text, node.path);
      closeLibraryWindow();
      if (where === 'top') ed.insertTop(code);
      else if (where === 'bottom') ed.insertBottom(code);
      else if (typeof ed.insertAtSelection === 'function') ed.insertAtSelection(code);
      if (typeof ed.focus === 'function') ed.focus();
    } catch (_) {
      toast('Couldn’t load this file. Check the connection and try again.', 'warn');
    }
  }

  function copyPart(record, node) {
    recordEntries(record, undefined, [node.path]).then((raw) => copyWith(raw.length ? raw[0].text : '', toast), () => {
      toast('Couldn’t load this file. Check the connection and try again.', 'warn');
    });
  }

  function fileLink(record, path) {
    return Routes.libraryUrl(record.id, true) + (path ? '#' + encodeURI(path) : '');
  }

  /** What a file or a folder of a record offers: its + and a right-click. */
  function partMenu(record, node) {
    const folderOpen = openFolder();
    const items = [
      { label: 'Add to this project', onSelect: () => addPart(record, node, '') },
      {
        label: folderOpen ? 'Add to ' + folderOpen + '/' : 'Add to the open file’s folder',
        disabled: !folderOpen,
        onSelect: () => addPart(record, node, folderOpen),
      },
    ];
    if (node.kind === 'file') {
      const list = isSource(node.path) ? suites() : [];
      items.push(list.length
        ? { label: 'Add to a suite', submenu: list.map((sv) => ({ label: sv.label, onSelect: () => addPart(record, node, '', sv) })) }
        : { label: 'Add to a suite', disabled: true });
      const ed = isSource(node.path) ? editor() : null;
      items.push({ type: 'separator' });
      items.push({ label: 'Insert at cursor', disabled: !ed, onSelect: () => insertPart(record, node, 'cursor') });
      items.push({ label: 'Insert at top', disabled: !ed, onSelect: () => insertPart(record, node, 'top') });
      items.push({ label: 'Insert at bottom', disabled: !ed, onSelect: () => insertPart(record, node, 'bottom') });
    }
    items.push({ type: 'separator' });
    items.push({ label: 'Open a copy', onSelect: () => { closeLibraryWindow(); openCopy(record, node); } });
    if (node.kind === 'file') {
      items.push({ label: 'Copy contents', onSelect: () => copyPart(record, node) });
      items.push({ label: 'Copy link', onSelect: () => copyWith(fileLink(record, node.path), toast) });
    }
    return items;
  }

  function partAdd(record, node, button) {
    openMenuFrom(button, partMenu(record, node));
  }

  /** What a record offers to a right-click, in the panel and the window's catalogue. */
  function recordMenu(record, open) {
    return [
      { label: 'Open', onSelect: open },
      { label: 'Add to this project', onSelect: () => addToProject(record) },
      { label: 'Open a copy', onSelect: () => { closeLibraryWindow(); openCopy(record); } },
      { type: 'separator' },
      { label: 'Copy link', onSelect: () => copyWith(fileLink(record, null), toast) },
    ];
  }

  function openWindow(id, file) {
    openLibraryWindow({
      record: id || null,
      file: file || null,
      query: id ? '' : query,
      onAdd: addToProject,
      onCopy: openCopy,
      recordMenu,
      partMenu,
      partAdd,
    });
  }

  function render() {
    if (!data) {
      const p = document.createElement('p');
      p.className = 'lib-panel__none';
      p.textContent = failed ? 'Couldn’t load the library.' : '';
      container.replaceChildren(p);
      return;
    }
    const keep = container.scrollTop;
    drawPanel(container, {
      data,
      query,
      tag,
      onTag: (t) => {
        tag = t;
        render();
        const again = container.querySelector('.lib-panel__tool');
        if (again) again.focus();
      },
      onOpen: (r) => openWindow(r.id),
      rowMenu: (r) => recordMenu(r, () => openWindow(r.id)),
    });
    container.scrollTop = keep;
  }

  let timer = null;
  function onInput() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      query = searchEl ? searchEl.value : '';
      container.scrollTop = 0;
      render();
    }, 80);
  }
  if (searchEl && searchWrap && global.HeaderSearch) {
    global.HeaderSearch.init({ host: searchWrap, input: searchEl, onInput });
  } else if (searchEl) {
    searchEl.addEventListener('input', onInput);
  }
  if (expandBtn) expandBtn.addEventListener('click', () => openWindow(null));

  // Up and down move through the rows.
  container.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...container.querySelectorAll('.lib-prow__main')];
    const i = all.indexOf(document.activeElement);
    if (i === -1) return;
    e.preventDefault();
    const next = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (next) next.focus();
  });

  // The palette's "/" goes to a record, as the panel does.
  if (global.CommandPalette && typeof global.CommandPalette.setProvider === 'function') {
    global.CommandPalette.setProvider('library', () => {
      const b = loadedRecords();
      const d = b ? libraryData(b) : null;
      return d ? d.records.map((r) => ({ title: r.title, detail: whoShort(r) || r.summary, kind: 'library', run: () => openWindow(r.id) })) : [];
    });
  }

  loadRecords().then((bundled) => {
    data = libraryData(bundled);
    render();
    // The published projects, once a server has sent them (none where no server answers).
    whenServer(() => loadPublished().then((list) => {
      if (!list.length) return;
      data = libraryData(bundled);
      render();
    }));
  }, () => {
    failed = true;
    render();
  });
  render();

  return {
    refresh: render,
    /** The panel closed: its search starts empty next time. */
    reset() {
      if (searchEl && searchEl.value) {
        searchEl.value = '';
        query = '';
        render();
      }
    },
    reload: render,
    openWindow,
    addToProject,
    openCopy,
  };
}

export const Library = { init };
global.Library = Library;
