import { create as createEmptyState } from './app-empty-state.mjs';
import { create as createSidePanels } from './app-side-panels.mjs';
import { create as createFileTabs } from './app-file-tabs.mjs';
import { create as createSuiteCfg } from './app-suite-cfg.mjs';
import { create as createUploadImport } from './app-upload-import.mjs';
import { create as createFileLifecycle } from './app-file-lifecycle.mjs';
import { create as createExplorerBootstrap } from './app-explorer-bootstrap.mjs';
import { create as createMenus } from './app-menus.mjs';
import { create as createManuscriptExport } from './app-manuscript-export.mjs';
import { create as createCommandPalette } from './app-command-palette.mjs';
import { Routes } from '../frame/routes.mjs';
import { createSuiteWatch } from './suite-notice.mjs';

// ── Lifecycle ─────────────────────────────────────────────────────────────────
// The shell used to boot purely by being loaded, which left nowhere to hand
// control back to. mount() is that same body, now callable; unmount() undoes
// what it can. Boot is unchanged: mount() still runs on load, at the bottom.
//
// The body is deliberately NOT re-indented. Wrapping 1300 lines would bury the
// real change in whitespace, and nothing here depends on indentation.
//
// ⛔ Window listeners registered during mount go through onWin so unmount can
// take them off again. Adding a bare window.addEventListener here leaks it.
const teardown = [];
let mounted = false;
let editor = null;
// The open document's side of a file changed in two places, for the review
// window (App.openConflictSides / App.resolveOpenConflict): set by mount().
const NO_OPEN_DOCUMENT = { sides: () => null, resolve: () => null };
let openDocument = NO_OPEN_DOCUMENT;
// Signing in, back to the account's work (App.resumeProject): set by mount().
let resumeDoor = () => false;

function onWin(type, fn, opts) {
  window.addEventListener(type, fn, opts);
  teardown.push(() => window.removeEventListener(type, fn, opts));
}

function onDoc(type, fn, opts) {
  document.addEventListener(type, fn, opts);
  teardown.push(() => document.removeEventListener(type, fn, opts));
}

function mount() {
if (mounted) return;
mounted = true;

const editorMount = document.getElementById('editor');
const editorEmptyEl = document.getElementById('editor-empty');
const inspectorProjectEmptyEl = document.getElementById('inspector-project-empty');
const cmdInput = (typeof ReplStream !== 'undefined' && ReplStream.getCommandInput)
  ? ReplStream.getCommandInput()
  : document.getElementById('command-input');
const btnRun = (typeof ReplStream !== 'undefined' && ReplStream.getRunButton)
  ? ReplStream.getRunButton()
  : document.getElementById('btn-run');

// ── Project init ──────────────────────────────────────────────────────────────

// The address names this page's project (js/frame/routes.mjs). Opened on a bare
// /edit, the page has settled on the last project: say so in the address, so a
// reload, or another tab switching project, cannot land this one elsewhere.
if (!Persist.leaving()) Routes.nameProject(Persist.getActiveProjectId());
// "The last project opened" (what home lists first) is the one last looked at:
// this tab coming to the front counts, though nothing loaded.
onDoc('visibilitychange', () => { if (document.visibilityState === 'visible' && !Persist.leaving()) Persist.projectInUse(); });

ensureProjectActiveCfgs();

if (typeof EditHistoryInstall !== 'undefined') {
  EditHistoryInstall.init();
}

const openFileIds = Persist.getOpenFileIds();
const activeFileId = openFileIds.length
  ? (openFileIds.includes(Persist.getActiveFileId())
    ? Persist.getActiveFileId()
    : openFileIds[0])
  : null;

let persist = activeFileId
  ? Persist.createPersist({ documentId: activeFileId })
  : null;

const initialCheckpoint = persist ? persist.getInitialCheckpoint() : null;

// Mount an editor for a persisted snapshot. Used at startup and on every file
// switch — each document gets a fresh editor + semantic engine so symbol
// identity, checkpoints, and providers are always keyed to the right file.
function mountEditorFor(snapshot, openOpts) {
  if (typeof BelEditor === 'undefined' || !BelEditor.mount) return null;
  const initialLocal = openOpts && openOpts.initialLocal != null
    ? openOpts.initialLocal
    : (snapshot ? snapshot.editor.local : null);
  const docId = (persist && persist.getCurrentFileId())
    || (snapshot && snapshot.meta && snapshot.meta.documentId)
    || undefined;
  const file = docId
    ? Persist.getFileById(docId)
    : null;
  const ed = BelEditor.mount(editorMount, {
    doc: snapshot ? snapshot.editor.text : (persist ? persist.getEditorText() : ''),
    initialLocal,
    semanticCheckpoint: snapshot ? snapshot.semantic : null,
    documentId: docId,
    filePath: file ? file.name : undefined,
    jumpAt: openOpts && openOpts.jumpAt,
    persist,
    // A .calf file's output is its Beluga: the pane shows it in place of the REPL while the file
    // is open (calf/editor-plan.md E2), and the REPL is back when the editor goes.
    readingHost: document.querySelector('.output-panel'),
    onDocChange: function (text) {
      // text === null on the main editor's input path: persist materializes the
      // live doc lazily at save time (getText provider), so we only mark dirty.
      if (persist) {
        if (text == null && typeof persist.markEditorDirty === 'function') {
          persist.markEditorDirty();
        } else {
          persist.scheduleEditorPersist(text);
        }
      }
      if (file && /\.cfg$/i.test(file.name)) scheduleCfgExplorerRefresh(file.name);
    },
  });
  if (ed && typeof EditHistory !== 'undefined') {
    queueMicrotask(() => {
      const id = ed.getCurrentFileId?.();
      const text = ed.getValue?.();
      if (id != null && text != null) EditHistory.reconcileActiveFile(id, text);
    });
  }
  return ed;
}

// ── A file changed on both sides in the same lines (docs/PERSIST.md §4.4) ─────
// The document keeps both versions and writes neither over the other until a
// person chooses. Nothing interrupts: the strip and the explorer mark the file,
// and the review window (js/ui/review-differences.mjs) asks when opened. For
// the file this page has open it goes through here, so the editor moves too.

function holdsOpenFile(pid, fid) {
  return !!persist && Persist.getActiveProjectId() === pid && persist.getCurrentFileId() === fid
    && typeof persist.getConflict === 'function' && !!persist.getConflict();
}

/** Both sides of the open file: yours as the editor holds it, and what storage holds. Null when not open here. */
function openConflictSides(pid, fid) {
  if (!holdsOpenFile(pid, fid)) return null;
  const c = persist.getConflict();
  return { mine: persist.getEditorText(), theirs: Persist.getFileText(fid), source: c.source };
}

/** Keep one side of the open file: true when it took, null when the file is not open here. */
function resolveOpenConflict(pid, fid, choice) {
  if (!holdsOpenFile(pid, fid)) return null;
  const res = persist.resolveConflict(choice);
  return !!(res && res.ok);
}

openDocument = { sides: openConflictSides, resolve: resolveOpenConflict };
teardown.push(() => { openDocument = NO_OPEN_DOCUMENT; });

// ── Workspace state restore ───────────────────────────────────────────────────

function getActiveEditorView() {
  return editor && editor.getView ? editor.getView() : null;
}

function getSemanticEngine() {
  return editor && editor.getSemanticEngine ? editor.getSemanticEngine() : null;
}

function collectWorkspaceFloating(fileId, out) {
  if (!fileId || !out) return;
  if (typeof BelEditor !== 'undefined') {
    if (BelEditor.collectFloatingInspectorWindows) {
      BelEditor.collectFloatingInspectorWindows(fileId, out);
    }
    if (BelEditor.collectFloatingGraphWindows) {
      BelEditor.collectFloatingGraphWindows(fileId, out);
    }
  }
  if (typeof Harpoon !== 'undefined' && Harpoon.collectFloatingHarpoonWindows) {
    Harpoon.collectFloatingHarpoonWindows(fileId, out);
  }
}

function restoreWorkspaceFloating(floats, deps) {
  const view = deps && deps.view;
  const engine = deps && deps.engine;
  if (!view || !Array.isArray(floats)) return;
  const sorted = floats.slice().sort((a, b) => (a.zOrder || 0) - (b.zOrder || 0));
  let skipped = 0;
  for (const entry of sorted) {
    let ok = false;
    if (entry.kind === 'inspector' && typeof BelEditor !== 'undefined'
      && BelEditor.restoreFloatingInspectorWindow) {
      ok = BelEditor.restoreFloatingInspectorWindow(entry, view);
    } else if (entry.kind === 'graph' && typeof BelEditor !== 'undefined'
      && BelEditor.restoreFloatingGraphWindow) {
      ok = BelEditor.restoreFloatingGraphWindow(entry, view);
    } else if (entry.kind === 'harpoon' && typeof Harpoon !== 'undefined'
      && Harpoon.restoreFloatingHarpoonWindow) {
      ok = Harpoon.restoreFloatingHarpoonWindow(entry, view, engine);
    }
    if (!ok) skipped += 1;
  }
  if (skipped > 0 && Toasts.error) {
    Toasts.error(
      skipped === 1
        ? 'Could not restore a floating window after reload.'
        : `Could not restore ${skipped} floating windows after reload.`,
      { duration: 'long' },
    );
  }
}

function registerWorkspaceProviders() {
  WorkspaceState.registerProvider('inspector', {
    collect(out) {
      if (typeof BelEditor !== 'undefined' && BelEditor.collectWorkspaceInspector) {
        BelEditor.collectWorkspaceInspector(out);
      }
    },
    restoreSidebar(sidebar, deps) {
      if (typeof BelEditor !== 'undefined' && BelEditor.restoreWorkspaceInspector) {
        BelEditor.restoreWorkspaceInspector(sidebar, deps);
      }
    },
  });
  WorkspaceState.registerProvider('explorer', {
    collect(out) {
      if (getExplorerController() && getExplorerController().collectWorkspaceExplorer) {
        getExplorerController().collectWorkspaceExplorer(out);
      }
    },
    restoreSidebar(sidebar) {
      if (!workspaceEl?.classList.contains('is-explorer-open')) return;
      if (getExplorerController() && getExplorerController().restoreWorkspaceExplorer) {
        getExplorerController().restoreWorkspaceExplorer(sidebar);
      }
    },
  });
  WorkspaceState.registerProvider('harpoon-panel', {
    collect(out) {
      if (typeof HarpoonPanel !== 'undefined' && HarpoonPanel.collectWorkspaceHarpoon) {
        HarpoonPanel.collectWorkspaceHarpoon(out);
      }
    },
    restoreSidebar(sidebar, deps) {
      if (!workspaceEl?.classList.contains('is-harpoon-open')) return;
      if (typeof HarpoonPanel !== 'undefined' && HarpoonPanel.restoreWorkspaceHarpoon) {
        HarpoonPanel.restoreWorkspaceHarpoon(sidebar, deps);
      }
    },
  });
  WorkspaceState.registerProvider('floating', {
    collect(out) {
      const fileId = persist
        ? persist.getCurrentFileId()
        : Persist.getActiveFileId();
      collectWorkspaceFloating(fileId, out);
    },
  });
}

// Opens the explorer if it is shut — never toggles it closed — with the active
// file's folders expanded and its row scrolled into view.
function revealActiveFile() {
  if (!workspaceEl || !workspaceEl.classList.contains('is-explorer-open')) {
    closeOtherSidePanels('explorer');
    setSidePanelOpen('explorer', true);
    notifySidePanelLayout();
  }
  getExplorerController()?.restoreWorkspaceExplorer?.({
    explorer: { revealActiveFile: true, scrollActiveIntoView: true },
  });
  return true;
}

function applyStoredSidePanel(id) {
  if (!id) return;
  if (!Settings.get('restorePanels')) return;
  closeOtherSidePanels(id);
  setSidePanelOpen(id, true);
  notifySidePanelLayout();
}

let workspaceBootPending = true;
const restoredFloatIds = new Set();

function restoreWorkspaceForFile(fileId) {
  if (!fileId) return;
  const ws = WorkspaceState.readWorkspace();
  const openIds = Persist.getOpenFileIds();
  const floats = WorkspaceState.filterFloatingForFile(ws.floating, fileId, openIds)
    .filter((entry) => !restoredFloatIds.has(entry.id));
  if (!floats.length) return;
  restoreWorkspaceFloating(floats, {
    view: getActiveEditorView(),
    engine: getSemanticEngine(),
    activeFileId: fileId,
  });
  floats.forEach((entry) => restoredFloatIds.add(entry.id));
}

function restoreWorkspaceState() {
  const ws = WorkspaceState.readWorkspace();
  WorkspaceState.applyWorkspace(ws, {
    projectId: Persist.getActiveProjectId(),
    openFileIds: Persist.getOpenFileIds(),
    activeFileId: persist ? persist.getCurrentFileId() : Persist.getActiveFileId(),
    view: getActiveEditorView(),
    engine: getSemanticEngine(),
    applySidePanel: applyStoredSidePanel,
    restoreFloating: (floats, deps) => {
      const pending = (floats || []).filter((entry) => !restoredFloatIds.has(entry.id));
      if (!pending.length) return;
      restoreWorkspaceFloating(pending, deps);
      pending.forEach((entry) => restoredFloatIds.add(entry.id));
    },
  });
}

function isCfgFileName(name) {
  return /\.cfg$/i.test(String(name || ''));
}

function isCalfFileName(name) {
  return /.calf$/i.test(String(name || ''));
}

// Which editor a file is opened in: the suite file's, Calf's (calf/editor-plan.md), or Beluga's.
function fileEditorKind(name) {
  if (isCfgFileName(name)) return 'cfg';
  if (isCalfFileName(name)) return 'calf';
  return 'bel';
}

function editorViewKind(ed) {
  if (!ed || typeof ed.getView !== 'function') return null;
  const view = ed.getView();
  const cls = view && view.dom && view.dom.classList;
  if (!cls) return null;
  if (cls.contains('jar-editor--cfg')) return 'cfg';
  if (cls.contains('jar-editor--calf')) return 'calf';
  return 'bel';
}

function remountActiveEditor(openOpts) {
  if (!persist || !editor) return;
  const id = persist.getCurrentFileId();
  if (!id) return;
  // Flush while the live-text provider still points at the current editor, so
  // the snapshot below carries the up-to-date doc (text is now pulled lazily).
  persist.flushCheckpoint();
  const snapshot = persist.getInitialCheckpoint();
  editor.destroy();
  editor = mountEditorFor(snapshot, openOpts || {});
  window.CurrentEditor = editor;
  window.BelJarCurrentEditor = window.CurrentEditor
  syncEditorCmTheme();
  if (typeof BelugaClient !== 'undefined' && BelugaClient.noteEditorChange) {
    BelugaClient.noteEditorChange(editor ? editor.getValue() : '');
  }
  notifyActiveEditorView();
  refreshInspector();
  updateRunButtonTooltip();
}

function ensureEditorMatchesFileKind() {
  if (!persist || !editor) return;
  const id = persist.getCurrentFileId();
  if (!id) return;
  const file = Persist.getFileById(id);
  if (!file) return;
  if (fileEditorKind(file.name) !== editorViewKind(editor)) remountActiveEditor();
}

editor = activeFileId ? mountEditorFor(initialCheckpoint) : null;
ensureEditorMatchesFileKind();

window.CurrentEditor = editor;
window.BelJarCurrentEditor = window.CurrentEditor

let cfgExplorerRefreshTimer = null;

// Authoritative project text: the open editor buffer for the active file,
// otherwise the persisted checkpoint (backend may lag autosave).
function projectFileText(fileId) {
  if (!fileId) return '';
  const activeId = Persist.getActiveFileId();
  const ed = typeof window !== 'undefined' ? window.CurrentEditor : null;
  if (fileId === activeId && ed && typeof ed.getValue === 'function') {
    return ed.getValue();
  }
  return Persist.getFileText(fileId) ?? '';
}

function scheduleCfgExplorerRefresh(cfgName) {
  clearTimeout(cfgExplorerRefreshTimer);
  cfgExplorerRefreshTimer = setTimeout(() => onCfgContentChange(cfgName), 80);
}

// Live cfg edits change suite membership and dangling-entry state — refresh
// without reloadActiveEditorFromPersist (would fight the in-flight buffer).
function onCfgContentChange(cfgName) {
  const dir = ProjectSource.dirOf(cfgName);
  reconcileActiveCfgsInDir(dir, cfgName);
  const activeFile = activeFileRecord();
  if (editor?.remoduleContext && activeFile && ProjectSource.dirOf(activeFile.name) === dir) {
    editor.remoduleContext();
  }
  renderExplorerTree();
  updateHeaderContext();
  updateRunButtonTooltip();
}

function projectIsEmpty() {
  return Persist.listFiles().length === 0;
}

function projectTreeEmpty() {
  return Persist.listFiles().length === 0
    && Persist.listEmptyFolders().length === 0;
}

function editorCanvasIdle() {
  if (projectIsEmpty()) return true;
  return Persist.getOpenFileIds().length === 0;
}

function enterCanvasIdleView() {
  if (persist) persist.flushCheckpoint();
  WorkspaceState.flushWorkspace();
  if (editor && typeof editor.destroy === 'function') editor.destroy();
  editor = null;
  window.CurrentEditor = null;
  window.BelJarCurrentEditor = window.CurrentEditor
  // Drop the live persist handle so a later reopen binds to the clicked file,
  // not the previously closed document.
  persist = null;
  if (typeof FloatingWindow !== 'undefined' && FloatingWindow.closeAll) FloatingWindow.closeAll();
  if (typeof BelugaClient !== 'undefined' && BelugaClient.noteEditorChange) {
    BelugaClient.noteEditorChange('');
  }
  const ex = getExplorerController();
  if (ex && typeof ex.clearSelection === 'function') ex.clearSelection();
  updateEditorEmptyState();
  updateInspectorProjectEmpty();
  renderTabs();
  renderExplorerTree();
  updateHeaderContext();
}

function enterEmptyProjectView() {
  if (Persist.clearEmptyFolders) {
    Persist.clearEmptyFolders();
  }
  enterCanvasIdleView();
}

function ensurePersistForFile(id) {
  if (!id) return null;
  if (!persist) persist = Persist.createPersist({ documentId: id });
  return persist;
}

function syncEditorCmTheme() {
  if (!editor || typeof editor.setDarkTheme !== 'function') return;
  editor.setDarkTheme(!document.documentElement.classList.contains('light'));
}
window.syncEditorCmTheme = syncEditorCmTheme;
if (editor) syncEditorCmTheme();

function onWorkspaceLayoutResize() {
  if (editor && editor.getView) editor.getView().requestMeasure();
}
WorkspaceSplit.init({ onResize: onWorkspaceLayoutResize });
SidePanelResize.init({ onResize: onWorkspaceLayoutResize });

var restoredTranscript = typeof ReplPersist !== 'undefined'
  && ReplPersist.restore
  && ReplPersist.restore();
if (!restoredTranscript) ReplOutput.insertWelcomeBanner();
BelugaRun.init();
// Theme, toasts, the inbox and the header buttons that mean the same thing on
// every route. The frame owns them; this page just asks for them.
Frame.mount();

function shouldApplyEditorPrefs(key) {
  if (!key || key === 'layout-reset') return false;
  if (key === 'theme') return false;
  if (/^repl-/.test(key) || key === 'repl-reset') return false;
  if (/^beluga-/.test(key) || key === 'beluga-reset') return false;
  if (key === 'check-aggressiveness' || key === 'suite-check') return false;
  if (/^autosolve-/.test(key) || /^harpoon-/.test(key) || key === 'harpoon-reset') return false;
  if (key === 'workspace-reset' || key === 'restore-panels' || key === 'library-expand-default' || key === 'inspector-follow') return false;
  if (key === 'motion-pref' || key === 'toast-duration') return false;
  if (/^alias/.test(key) || key === 'aliases-reset') return false;
  return true;
}

function applyLiveSettings(key) {
  if (!key || key === 'layout-reset') return;
  if (key === 'theme' || key === 'appearance-reset' || key === 'settings-import') syncEditorCmTheme();
  if (shouldApplyEditorPrefs(key) || key === 'editor-reset' || key === 'settings-import') {
    if (typeof BelEditor !== 'undefined' && typeof BelEditor.applyEditorPrefs === 'function') {
      BelEditor.applyEditorPrefs();
    }
  }
  if (key === 'keymap-style' || key === 'status-strip' || key === 'keybindings-reset'
    || key === 'settings-import' || key === 'settings-reset-all') {
    if (typeof StatusStrip !== 'undefined' && typeof StatusStrip.apply === 'function') StatusStrip.apply();
  }
  if ((key === 'library-expand-default' || key === 'workspace-reset')
    && getLibraryController() && typeof getLibraryController().refresh === 'function') {
    getLibraryController().refresh();
  }
  if (key === 'repl-history-persist' || key === 'repl-reset') {
    if (typeof ReplPersist !== 'undefined' && ReplPersist.saveNow) {
      ReplPersist.saveNow();
    }
  }
}

window.beljarApplyLiveSettings = applyLiveSettings;
onWin('beljar:settings-changed', function (e) {
  applyLiveSettings(e && e.detail ? e.detail.key : '');
});

function showToast(message, opts) {
  return Toasts.show(message, opts);
}

if (!editor && (typeof BelEditor === 'undefined' || !BelEditor.mount)) {
  {
    Toasts.error('CodeMirror editor bundle failed to load.', { duration: 0, closable: true });
  }
}

function setTip(el, text, opts) {
  if (!el || typeof Tooltips === 'undefined' || !Tooltips.set) return;
  Tooltips.set(el, text, opts);
}


window.Repl = {
  appendBuffered: function (text, kind) {
    ReplOutput.appendOutput(text, kind || 'auto');
  },
};
window.BelJarRepl = window.Repl;

// ── Sidebar: Explorer / Inspector (shared slot) ───────────────────────────────

const filesBtn = document.getElementById('btn-files');
const inspectorBtn = document.getElementById('btn-inspector');
const libraryBtn = document.getElementById('btn-library');
const harpoonBtn = document.getElementById('btn-harpoon');
const workspaceEl = document.querySelector('.workspace');
const explorerPanelEl = document.getElementById('explorer-panel');
const inspectorPanelEl = document.getElementById('inspector-panel');
const libraryPanelEl = document.getElementById('library-panel');
const harpoonPanelEl = document.getElementById('harpoon-panel');

// First visit to the inspector: the same coachmark as the library tip, on the
// cursor button, until it times out or that button is clicked.
const INSPECTOR_FOLLOW_HINT = 'inspector-cursor';
let inspectorFollowHintGen = 0;
let inspectorFollowHintWait = 0;

function cancelInspectorFollowHintWait() {
  inspectorFollowHintGen += 1;
  if (inspectorFollowHintWait) {
    clearTimeout(inspectorFollowHintWait);
    inspectorFollowHintWait = 0;
  }
}

function hideInspectorFollowHint() {
  cancelInspectorFollowHintWait();
  if (typeof Hint === 'undefined' || !Hint.isVisible || !Hint.dismiss) return;
  if (Hint.isVisible(INSPECTOR_FOLLOW_HINT)) Hint.dismiss(INSPECTOR_FOLLOW_HINT);
}

function acknowledgeInspectorFollowHint() {
  cancelInspectorFollowHintWait();
  if (typeof Hint !== 'undefined' && Hint.dismiss) Hint.dismiss(INSPECTOR_FOLLOW_HINT);
}

function pumpInspectorFollowHint(gen, tries) {
  if (gen !== inspectorFollowHintGen) return;
  inspectorFollowHintWait = 0;
  if (!workspaceEl || !workspaceEl.classList.contains('is-inspector-open')) return;
  if (typeof Hint === 'undefined' || !Hint.show) return;
  if (Hint.wasDismissed && Hint.wasDismissed(INSPECTOR_FOLLOW_HINT)) return;
  if (Hint.isVisible && Hint.isVisible(INSPECTOR_FOLLOW_HINT)) return;
  if (Hint.isVisible && Hint.isVisible()) {
    inspectorFollowHintWait = setTimeout(() => pumpInspectorFollowHint(gen, tries || 0), 200);
    return;
  }
  const anchor = document.getElementById('inspector-sync-toggle');
  const box = anchor && anchor.getBoundingClientRect();
  if (!anchor || !box || box.width < 1 || box.height < 1) {
    if ((tries || 0) > 20) return;
    inspectorFollowHintWait = setTimeout(() => pumpInspectorFollowHint(gen, (tries || 0) + 1), 50);
    return;
  }
  Hint.show({
    id: INSPECTOR_FOLLOW_HINT,
    anchor,
    text: 'Click to make the inspector follow your cursor and vice versa',
  });
}

function scheduleInspectorFollowHint() {
  if (typeof Hint === 'undefined' || !Hint.show) return;
  if (Hint.wasDismissed && Hint.wasDismissed(INSPECTOR_FOLLOW_HINT)) return;
  if (Hint.isVisible && Hint.isVisible(INSPECTOR_FOLLOW_HINT)) return;
  cancelInspectorFollowHintWait();
  const gen = inspectorFollowHintGen;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (gen !== inspectorFollowHintGen) return;
      // The library tip arms on these same two frames. Give it the balloon
      // first; this one shows once that one is gone.
      if (Hint.wasDismissed && !Hint.wasDismissed('library') && !(Hint.isVisible && Hint.isVisible())) {
        inspectorFollowHintWait = setTimeout(() => pumpInspectorFollowHint(gen, 0), 50);
        return;
      }
      pumpInspectorFollowHint(gen, 0);
    });
  });
}

teardown.push(cancelInspectorFollowHintWait);

const SIDE_PANELS = {
  explorer: {
    btn: filesBtn,
    panel: explorerPanelEl,
    openClass: 'is-explorer-open',
  },
  inspector: {
    btn: inspectorBtn,
    panel: inspectorPanelEl,
    openClass: 'is-inspector-open',
    onOpenChange: (open) => {
      if (open) scheduleInspectorFollowHint();
      else hideInspectorFollowHint();
    },
  },
  library: {
    btn: libraryBtn,
    panel: libraryPanelEl,
    openClass: 'is-library-open',
    onOpenChange: (open) => {
      if (!open) {
        const lib = getLibraryController();
        if (lib && typeof lib.reset === 'function') lib.reset();
      }
    },
  },
  harpoon: {
    btn: harpoonBtn,
    panel: harpoonPanelEl,
    openClass: 'is-harpoon-open',
  },
};

// ── File tabs ─────────────────────────────────────────────────────────────────

const editorTabsEl = document.getElementById('editor-tabs');
// What a suite file's or a Calf file's editor last said, per file, for the tabs and the explorer once it
// is closed: neither is in the observation store the Beluga files' health comes from.
const cfgTabLint = new Map();

function lintKeptByTab(name) {
  return /\.cfg$/i.test(String(name || '')) || ProjectSource.isCalfPath(String(name || ''));
}

function liveFileLint() {
  const ed = window.CurrentEditor;
  if (!ed || typeof ed.getIdeStatus !== 'function') return null;
  const st = ed.getIdeStatus();
  return { errors: st.errors, warnings: st.warnings };
}

function belFileHealth(fileId) {
  if (typeof BelEditor === 'undefined' || typeof BelEditor.fileHealthFor !== 'function') {
    return { errors: 0, warnings: 0, items: [] };
  }
  const activeId = Persist.getActiveFileId();
  let live = null;
  if (fileId === activeId && window.CurrentEditor?.getValue) {
    live = window.CurrentEditor.getValue();
  }
  return BelEditor.fileHealthFor(fileId, live);
}

function fileLintCounts(fileId, activeId) {
  const file = Persist.getFileById(fileId)
  const name = file?.name || '';
  if (lintKeptByTab(name)) {
    return fileId === activeId ? liveFileLint() : cfgTabLint.get(fileId);
  }
  if (ProjectSource.isSignaturePath(name)) {
    return belFileHealth(fileId);
  }
  return null;
}

function fileTabHasErrors(fileId, activeId) {
  const lint = fileLintCounts(fileId, activeId);
  return !!(lint && lint.errors > 0);
}

function rememberCfgLint(fileId, lint) {
  if (!fileId || !lint) return;
  cfgTabLint.set(fileId, {
    errors: lint.errors || 0,
    warnings: lint.warnings || 0,
    items: Array.isArray(lint.items) ? lint.items : cfgTabLint.get(fileId)?.items,
  });
}

function lintTooltipHead(items) {
  if (!items || !items.length) return '';
  const errs = items.filter((d) => d.kind === 'error').length;
  const warns = items.length - errs;
  const parts = [];
  if (errs) parts.push(errs === 1 ? '1 error' : `${errs} errors`);
  if (warns) parts.push(warns === 1 ? '1 warning' : `${warns} warnings`);
  return parts.join(' · ');
}

function explorerFileDiagItems(fileId, fileName) {
  if (lintKeptByTab(fileName)) {
    const activeId = Persist.getActiveFileId();
    const ed = window.CurrentEditor;
    if (fileId === activeId && ed && typeof ed.getLintTooltipItems === 'function') {
      return ed.getLintTooltipItems();
    }
    const cached = cfgTabLint.get(fileId);
    return cached && Array.isArray(cached.items) ? cached.items : null;
  }
  if (ProjectSource.isSignaturePath(fileName)) {
    const health = belFileHealth(fileId);
    return health?.items?.length ? health.items : null;
  }
  return null;
}

function bindExplorerDiagTip(el, fileId, fileName, diag) {
  if (!el || !diag) return;
  el.removeAttribute('title');
  const items = explorerFileDiagItems(fileId, fileName);
  if (items && items.length) {
    el.setAttribute('data-tooltip', lintTooltipHead(items));
    el.setAttribute('data-tooltip-head', '');
    el.setAttribute('data-tooltip-errors', JSON.stringify(items));
    if (typeof Tooltips !== 'undefined' && Tooltips.bind) Tooltips.bind(el);
    return;
  }
  setTip(el, diag === 'error' ? 'Has errors' : 'Has warnings', { ariaLabel: false });
}

function updateTabLintStyles() {
  if (!editorTabsEl) return;
  const activeId = persist ? persist.getCurrentFileId() : Persist.getActiveFileId();
  editorTabsEl.querySelectorAll('.editor-tab[data-file-id]').forEach((tab) => {
    const id = tab.getAttribute('data-file-id');
    tab.classList.toggle('has-errors', fileTabHasErrors(id, activeId));
  });
  // Mirror the error state into the explorer rows (in place, no re-render).
  if (getExplorerController() && typeof getExplorerController().refreshDiags === 'function') {
    getExplorerController().refreshDiags();
  }
}

let tabLintStyleRaf = 0;
function scheduleTabLintStyles() {
  if (tabLintStyleRaf) return;
  tabLintStyleRaf = requestAnimationFrame(() => {
    tabLintStyleRaf = 0;
    updateTabLintStyles();
  });
}

// Explorer tree (rendering, fold state, DnD) — see js/explorer/explorer.mjs

// ── Wave B peels ──────────────────────────────────────────────────────────────
// var (not let): ensureProjectActiveCfgs runs at top-of-file boot before this
// line would execute; let would TDZ on the early `if (suiteCfgApi)` check.
var suiteCfgApi = null;
var explorerBootstrapApi = null;
var fileLifecycleApi = null;
var uploadImportApi = null;
var manuscriptExportApi = null;
var menusApi = null;
var emptyStateApi = null;
var sidePanelsApi = null;
var fileTabsApi = null;

function getExplorerController() {
  return explorerBootstrapApi && explorerBootstrapApi.getExplorerController
    ? explorerBootstrapApi.getExplorerController() : null;
}
function getLibraryController() {
  return explorerBootstrapApi && explorerBootstrapApi.getLibraryController
    ? explorerBootstrapApi.getLibraryController() : null;
}

function ensureProjectActiveCfgs() {
  if (suiteCfgApi) return suiteCfgApi.ensureProjectActiveCfgs.apply(suiteCfgApi, arguments);
  // Early boot (before __initAppPeels): backfill only — same bytes as peel.
  if (typeof ProjectSource.inferActiveCfgByDir !== 'function') return;
  if (typeof Persist.backfillActiveCfgByDir !== 'function') return;
  const files = Persist.listFiles();
  const getText = (id) => projectFileText(id);
  Persist.backfillActiveCfgByDir(ProjectSource.inferActiveCfgByDir(files, getText));
}
function ensureActiveCfgForDir() { return suiteCfgApi.ensureActiveCfgForDir.apply(suiteCfgApi, arguments); }
function activeCfgForDir() { return suiteCfgApi.activeCfgForDir.apply(suiteCfgApi, arguments); }
function activeCfgsForDir() { return suiteCfgApi.activeCfgsForDir.apply(suiteCfgApi, arguments); }
function suiteLayoutForDir() { return suiteCfgApi.suiteLayoutForDir.apply(suiteCfgApi, arguments); }
function reconcileActiveCfgsInDir() { return suiteCfgApi.reconcileActiveCfgsInDir.apply(suiteCfgApi, arguments); }
function makeActiveCfgForFile() { return suiteCfgApi.makeActiveCfgForFile.apply(suiteCfgApi, arguments); }
function moduleNameFor() { return suiteCfgApi.moduleNameFor.apply(suiteCfgApi, arguments); }
function activeSuiteMembership() { return suiteCfgApi.activeSuiteMembership.apply(suiteCfgApi, arguments); }
function explorerFileDiag() { return suiteCfgApi.explorerFileDiag.apply(suiteCfgApi, arguments); }
function afterSuiteEdit() { return suiteCfgApi.afterSuiteEdit.apply(suiteCfgApi, arguments); }
function activeFileRecord() { return suiteCfgApi.activeFileRecord.apply(suiteCfgApi, arguments); }
function updateRunButtonTooltip() { return suiteCfgApi.updateRunButtonTooltip.apply(suiteCfgApi, arguments); }

function explorerCreateMenuItems() { return explorerBootstrapApi.explorerCreateMenuItems.apply(explorerBootstrapApi, arguments); }
function renameFolderInteractive() { return explorerBootstrapApi.renameFolderInteractive.apply(explorerBootstrapApi, arguments); }
function ensureExplorer() { return explorerBootstrapApi.ensureExplorer.apply(explorerBootstrapApi, arguments); }
function ensureLibrary() { return explorerBootstrapApi.ensureLibrary.apply(explorerBootstrapApi, arguments); }
function renderExplorerTree() { return explorerBootstrapApi.renderExplorerTree.apply(explorerBootstrapApi, arguments); }
function refreshExplorerActiveAndDiags() { return explorerBootstrapApi.refreshExplorerActiveAndDiags.apply(explorerBootstrapApi, arguments); }
function refreshInspector() { return explorerBootstrapApi.refreshInspector.apply(explorerBootstrapApi, arguments); }
function notifyActiveEditorView() { return explorerBootstrapApi.notifyActiveEditorView.apply(explorerBootstrapApi, arguments); }

function switchToFile() { return fileLifecycleApi.switchToFile.apply(fileLifecycleApi, arguments); }
function openFileAt() { return fileLifecycleApi.openFileAt.apply(fileLifecycleApi, arguments); }
function newFile() { return fileLifecycleApi.newFile.apply(fileLifecycleApi, arguments); }
function closeFile() { return fileLifecycleApi.closeFile.apply(fileLifecycleApi, arguments); }
function deleteFileInteractive() { return fileLifecycleApi.deleteFileInteractive.apply(fileLifecycleApi, arguments); }
function closeTabsForFiles() { return fileLifecycleApi.closeTabsForFiles.apply(fileLifecycleApi, arguments); }
function selectionDeleteFileIds() { return fileLifecycleApi.selectionDeleteFileIds.apply(fileLifecycleApi, arguments); }
function selectionDeleteDisabled() { return fileLifecycleApi.selectionDeleteDisabled.apply(fileLifecycleApi, arguments); }
function deleteSelectionInteractive() { return fileLifecycleApi.deleteSelectionInteractive.apply(fileLifecycleApi, arguments); }
function deleteFolderInteractive() { return fileLifecycleApi.deleteFolderInteractive.apply(fileLifecycleApi, arguments); }

function exportLibraryAsNewProject() { return uploadImportApi.exportLibraryAsNewProject.apply(uploadImportApi, arguments); }
function applyFileReplacement() { return uploadImportApi.applyFileReplacement.apply(uploadImportApi, arguments); }
function deleteProjectFilesById() { return uploadImportApi.deleteProjectFilesById.apply(uploadImportApi, arguments); }
function executeUploadPlan() { return uploadImportApi.executeUploadPlan.apply(uploadImportApi, arguments); }
function reloadActiveEditorFromPersist() { return uploadImportApi.reloadActiveEditorFromPersist.apply(uploadImportApi, arguments); }
function resolveAndApplyMove() { return uploadImportApi.resolveAndApplyMove.apply(uploadImportApi, arguments); }
function downloadCurrentFile() { return uploadImportApi.downloadCurrentFile.apply(uploadImportApi, arguments); }
function downloadProject() { return uploadImportApi.downloadProject.apply(uploadImportApi, arguments); }
function downloadFileById() { return uploadImportApi.downloadFileById.apply(uploadImportApi, arguments); }
function downloadFolder() { return uploadImportApi.downloadFolder.apply(uploadImportApi, arguments); }
function downloadSuite() { return uploadImportApi.downloadSuite.apply(uploadImportApi, arguments); }
function suiteDownloadState() { return uploadImportApi.suiteDownloadState.apply(uploadImportApi, arguments); }
function exportCurrentManuscript() { return manuscriptExportApi.exportCurrentManuscript.apply(manuscriptExportApi, arguments); }

function signatureFileCount() { return menusApi.signatureFileCount.apply(menusApi, arguments); }
function explorerSelectionContextItems() { return menusApi.explorerSelectionContextItems.apply(menusApi, arguments); }
function fileContextItems() { return menusApi.fileContextItems.apply(menusApi, arguments); }
function explorerFolderContextItems() { return menusApi.explorerFolderContextItems.apply(menusApi, arguments); }
function backgroundRunItems() { return menusApi.backgroundRunItems.apply(menusApi, arguments); }
function editorExec() { return menusApi.editorExec.apply(menusApi, arguments); }

function updateInspectorProjectEmpty() { return emptyStateApi.updateInspectorProjectEmpty.apply(emptyStateApi, arguments); }
function updateEditorEmptyState() { return emptyStateApi.updateEditorEmptyState.apply(emptyStateApi, arguments); }

function setSidePanelOpen() { return sidePanelsApi.setSidePanelOpen.apply(sidePanelsApi, arguments); }
function closeOtherSidePanels() { return sidePanelsApi.closeOtherSidePanels.apply(sidePanelsApi, arguments); }
function notifySidePanelLayout() { return sidePanelsApi.notifySidePanelLayout.apply(sidePanelsApi, arguments); }
function toggleSidePanel() { return sidePanelsApi.toggleSidePanel.apply(sidePanelsApi, arguments); }
function wireSidebarOpenTooltip() { return sidePanelsApi.wireSidebarOpenTooltip.apply(sidePanelsApi, arguments); }

function renderTabs() { return fileTabsApi.renderTabs.apply(fileTabsApi, arguments); }

const peelHub = {
  getEditor: () => editor,
  setEditor: (ed) => {
    editor = ed;
    window.CurrentEditor = ed;
    window.BelJarCurrentEditor = ed;
  },
  getPersist: () => persist,
  setPersist: (p) => { persist = p; },
};

function __initAppPeels() {
  emptyStateApi = createEmptyState({
    getInspectorPanelEl: () => inspectorPanelEl,
    getInspectorProjectEmptyEl: () => inspectorProjectEmptyEl,
    getEditorEmptyEl: () => editorEmptyEl,
    getEditorMount: () => editorMount,
    projectTreeEmpty,
    editorCanvasIdle,
  });

  sidePanelsApi = createSidePanels({
    workspaceEl,
    panels: SIDE_PANELS,
    onLayout: () => {
      if (editor && editor.getView) editor.getView().requestMeasure();
    },
    scheduleWorkspaceSave: () => {
      WorkspaceState.scheduleSave();
    },
  });

  fileTabsApi = createFileTabs({
    editorTabsEl,
    listOpenFiles: () => {
      return Persist.getOpenFileIds()
        .map((id) => Persist.getFileById(id))
        .filter(Boolean);
    },
    getActiveId: () => (persist ? persist.getCurrentFileId() : Persist.getActiveFileId()),
    fileHasErrors: (fileId) => {
      const activeId = persist ? persist.getCurrentFileId() : Persist.getActiveFileId();
      return fileTabHasErrors(fileId, activeId);
    },
    setTip: setTip,
    onSwitch: (id) => switchToFile(id),
    onClose: (id) => closeFile(id),
    onNew: () => newFile(),
  });

  suiteCfgApi = createSuiteCfg(Object.assign({}, peelHub, {
    projectFileText, showToast, belFileHealth, liveFileLint, cfgTabLint, setTip,
    renderExplorerTree, updateHeaderContext, reloadActiveEditorFromPersist,
    renderTabs, getLibraryController,
  }));

  uploadImportApi = createUploadImport(Object.assign({}, peelHub, {
    showToast, projectFileText, switchToFile, switchProjectAndReload,
    ensureEditorMatchesFileKind, updateEditorEmptyState, renderTabs,
    renderExplorerTree, updateHeaderContext, updateRunButtonTooltip,
    enterEmptyProjectView, enterCanvasIdleView, projectIsEmpty, onCfgContentChange,
    cfgTabLint,
  }));

  manuscriptExportApi = createManuscriptExport(Object.assign({}, peelHub, {
    projectFileText, showToast,
  }));

  fileLifecycleApi = createFileLifecycle(Object.assign({}, peelHub, {
    mountEditorFor, ensurePersistForFile, syncEditorCmTheme, updateEditorEmptyState,
    renderTabs, renderExplorerTree, updateHeaderContext, updateRunButtonTooltip,
    notifyActiveEditorView, refreshInspector, refreshExplorerActiveAndDiags,
    scheduleTabLintStyles, liveFileLint, rememberCfgLint, cfgTabLint, lintKeptByTab,
    ensureActiveCfgForDir, ensureEditorMatchesFileKind,
    showToast, projectIsEmpty, enterCanvasIdleView, enterEmptyProjectView,
    deleteProjectFilesById, getExplorerController,
    syncCfgEditorsAfterRewrite: uploadImportApi.syncCfgEditorsAfterRewrite,
  }));

  explorerBootstrapApi = createExplorerBootstrap(Object.assign({}, peelHub, {
    projectFileText, showToast, setTip,
    explorerPanelEl, libraryPanelEl, inspectorPanelEl, inspectorProjectEmptyEl,
    renderTabs, updateHeaderContext, updateRunButtonTooltip, reloadActiveEditorFromPersist,
    switchToFile, ensureEditorMatchesFileKind, activeCfgForDir, activeCfgsForDir,
    suiteLayoutForDir, explorerFileDiag, bindExplorerDiagTip, makeActiveCfgForFile,
    fileContextItems, explorerSelectionContextItems, explorerFolderContextItems,
    backgroundRunItems, resolveAndApplyMove, afterSuiteEdit, applyFileReplacement,
    executeUploadPlan, exportLibraryAsNewProject, projectIsEmpty, projectTreeEmpty,
    updateInspectorProjectEmpty,
    getWorkspaceBootPending: () => workspaceBootPending,
    restoreWorkspaceForFile,
  }));

  menusApi = createMenus(Object.assign({}, peelHub, {
    newProject, newFile, buildSwitchProjectSubmenu, buildDeleteProjectSubmenu,
    normalizeProjectRenameName, validateProjectRenameName, applyProjectRename,
    fileInputEl: uploadImportApi.fileInputEl,
    uploadFolderInputEl: uploadImportApi.uploadFolderInputEl,
    folderInputEl: uploadImportApi.folderInputEl,
    downloadCurrentFile, downloadProject, downloadFileById, downloadFolder, downloadSuite, suiteDownloadState,
    exportCurrentManuscript,
    deleteFileInteractive, closeFile, closeTabsForFiles,
    selectionDeleteFileIds, selectionDeleteDisabled, deleteSelectionInteractive,
    deleteFolderInteractive, renameFolderInteractive, explorerCreateMenuItems,
    makeActiveCfgForFile, moduleNameFor, activeSuiteMembership, activeCfgsForDir,
    afterSuiteEdit, renderTabs, renderExplorerTree, updateHeaderContext,
    ensureEditorMatchesFileKind, showToast, ensureExplorer, getExplorerController,
    editorTabsEl, projectFileText,
  }));

  createCommandPalette(Object.assign({}, peelHub, {
    toggleSidePanel, revealActiveFile, newProject, newFile,
    fileInputEl: uploadImportApi.fileInputEl,
    uploadFolderInputEl: uploadImportApi.uploadFolderInputEl,
    folderInputEl: uploadImportApi.folderInputEl,
    downloadCurrentFile, downloadProject, editorExec, moduleNameFor,
    closeFile, closeTabsForFiles, activeSuiteMembership, afterSuiteEdit,
    signatureFileCount, switchToFile, openFileAt, projectFileText,
    flushEverythingToStorage,
  }));
}

__initAppPeels();

if (filesBtn && workspaceEl) {
  const hideExplorerTooltipUntilLeave = wireSidebarOpenTooltip(filesBtn);
  filesBtn.addEventListener('click', () => {
    const wasOpen = workspaceEl.classList.contains('is-explorer-open');
    if (!wasOpen) hideExplorerTooltipUntilLeave();
    toggleSidePanel('explorer');
  });
}

// Switching projects swaps the entire hot-memory container (editor, engine,
// Beluga session). A new document is the clean boundary: the page leaves for
// the other project's address (js/frame/routes.mjs), which boots fresh while
// this one rests in storage. Order matters: flush the editor and the REPL
// while the OLD project is still active (each project keeps its own), THEN
// run `mutate` (which switches the active project), then stop the unload
// hooks from filing this buffer under the NEW project. `replace`: this
// address names a project that is gone (deleted, or a blank placeholder
// dropped), so Back must not return to it.
let suppressUnloadFlush = false;
function switchProjectAndReload(mutate, opts) {
  if (persist) persist.flushCheckpoint();
  WorkspaceState.flushWorkspace();
  if (typeof ReplPersist !== 'undefined' && ReplPersist.saveNow) ReplPersist.saveNow();
  if (typeof ReplPersist !== 'undefined' && ReplPersist.hold) ReplPersist.hold();
  suppressUnloadFlush = true;
  try {
    mutate();
  } catch (e) {
    suppressUnloadFlush = false;
    throw e;
  }
  Routes.go(Routes.editUrl(Persist.getActiveProjectId()), { replace: !!(opts && opts.replace) });
}

async function newProject(name) {
  var projName = name;
  if (projName == null) {
    projName = await NamePrompt.open({
      ariaLabel: 'New project',
      message: 'New project',
      value: Persist.DEFAULT_PROJECT_NAME,
      selection: { start: 0, end: Persist.DEFAULT_PROJECT_NAME.length },
      normalize: NamePrompt.defaultNormalize,
      validate: function (n) { return n ? null : 'Name is required.'; },
      confirmLabel: 'Create',
    });
  }
  if (projName === null) return;
  switchProjectAndReload(() =>
    Persist.newBlankProject((projName && projName.trim()) || Persist.DEFAULT_PROJECT_NAME));
}

// Signing in (js/account/account.mjs): open the account's project in place of
// a blank placeholder, and drop the placeholder. Checked again once the editor
// has flushed: a keystroke that was still in flight makes it real work, and
// then the page stays where it is.
function resumeProject(target, blank) {
  if (persist) persist.flushCheckpoint();
  if (!Persist.isBlankProject(blank) || !Persist.listProjects().some((p) => p.id === target)) return false;
  switchProjectAndReload(() => {
    Persist.setActiveProjectId(target);
    Persist.deleteProject(blank);
  }, { replace: true });
  return true;
}
resumeDoor = resumeProject;
teardown.push(() => { resumeDoor = () => false; });

// Switch to another project (full reload boundary). No-op when already active.
function switchToProject(id) {
  if (id === Persist.getActiveProjectId()) return;
  switchProjectAndReload(() => Persist.setActiveProjectId(id));
}

// Delete a project and its entire silo (destructive, confirmed). Refuses the
// last project. When the active project is deleted, deleteProject hands back the
// next id to activate, so we reload into it.
async function deleteProjectInteractive(id) {
  const projects = Persist.listProjects();
  if (projects.length <= 1) return;
  const target = projects.find((p) => p.id === id);
  if (!target) return;
  if (!(await ConfirmDialog.confirm({
    subject: target.name,
    message: 'Delete this project and all of its files?',
    ariaLabel: 'Delete project',
  }))) return;
  const wasActive = id === Persist.getActiveProjectId();
  if (wasActive) {
    switchProjectAndReload(() => Persist.deleteProject(id), { replace: true });
    return;
  }
  Persist.deleteProject(id);
  showToast('Deleted project "' + target.name + '".');
}

// "Switch project" submenu: every project, active one checked. Null when there
// is only one project (nothing to switch between).
function buildSwitchProjectSubmenu() {
  const projects = Persist.listProjects();
  if (projects.length <= 1) return null;
  const activeId = Persist.getActiveProjectId();
  return projects
    .slice()
    .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    .map((p) => ({
      label: p.name,
      checked: p.id === activeId,
      onSelect: () => switchToProject(p.id),
    }));
}

// "Delete project" submenu: pick any project to delete (not necessarily active).
// Someone else's project, shared with you, is left (Share…, home), never deleted.
function buildDeleteProjectSubmenu() {
  const all = Persist.listProjects();
  if (all.length <= 1) return null;
  const projects = all.filter((p) => !p.sharedBy);
  if (!projects.length) return null;
  const activeId = Persist.getActiveProjectId();
  return projects
    .slice()
    .sort((a, b) => String(a.name).localeCompare(String(b.name)))
    .map((p) => ({
      label: p.name,
      checked: p.id === activeId,
      onSelect: () => deleteProjectInteractive(p.id),
    }));
}

// ── Header project title ──────────────────────────────────────────────────────

function headerContextFileHint() {
  const n = Persist.listFiles().length
  if (n === 0) return 'No files';
  return n === 1 ? '1 file' : n + ' files';
}

function normalizeProjectRenameName(raw) {
  if (NamePrompt.defaultNormalize) {
    return NamePrompt.defaultNormalize(raw);
  }
  return String(raw || '').trim();
}

function validateProjectRenameName(name) {
  return name ? null : 'Name is required.';
}

function applyProjectRename(name) {
  Persist.setProjectName(name);
  updateHeaderContext();
}

let headerProjectRenameInput = null;

function endHeaderProjectRename() {
  const el = document.getElementById('header-context');
  if (!el || !headerProjectRenameInput) return;
  const nameEl = document.createElement('span');
  nameEl.className = 'header-context-name';
  nameEl.id = 'header-context-name';
  headerProjectRenameInput.replaceWith(nameEl);
  headerProjectRenameInput = null;
  el.classList.remove('is-renaming');
}

function startHeaderProjectRename() {
  if (headerProjectRenameInput) return;
  const el = document.getElementById('header-context');
  const nameEl = document.getElementById('header-context-name');
  if (!el || !nameEl) return;

  const initial = Persist.getProjectName();
  el.classList.add('is-renaming');
  setTip(el, '');

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'header-context-inline-name';
  input.value = initial;
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Project name');
  input.size = Math.max(initial.length, 6);
  nameEl.replaceWith(input);
  headerProjectRenameInput = input;

  let settled = false;
  let suppressBlurDismiss = false;

  function dismiss() {
    if (settled) return;
    settled = true;
    endHeaderProjectRename();
    updateHeaderContext();
  }

  function commit() {
    const next = normalizeProjectRenameName(input.value);
    const err = validateProjectRenameName(next);
    if (err) {
      showToast(err, { kind: 'warn' });
      input.classList.add('is-invalid');
      input.focus();
      input.select();
      setTimeout(() => input.classList.remove('is-invalid'), 400);
      return false;
    }
    if (next === Persist.getProjectName()) {
      dismiss();
      return true;
    }
    settled = true;
    endHeaderProjectRename();
    applyProjectRename(next);
    return true;
  }

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      suppressBlurDismiss = true;
      if (commit()) {
        settled = true;
      } else {
        setTimeout(() => { suppressBlurDismiss = false; }, 0);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      dismiss();
    }
  });
  input.addEventListener('input', () => {
    input.size = Math.max(input.value.length, 6);
  });
  input.addEventListener('click', (e) => { e.stopPropagation(); });
  input.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
  input.addEventListener('blur', () => {
    if (settled) return;
    setTimeout(() => {
      if (!settled && !suppressBlurDismiss) dismiss();
    }, 0);
  });

  requestAnimationFrame(() => {
    input.focus();
    input.select();
  });
}

function updateHeaderContext() {
  const el = document.getElementById('header-context');
  const nameEl = document.getElementById('header-context-name');
  if (!el || !nameEl) return;
  if (headerProjectRenameInput) return;
  nameEl.textContent = Persist.getProjectName();
  const tip = headerContextFileHint();
  el.setAttribute('aria-label', tip);
  setTip(el, tip);
}

const headerContextEl = document.getElementById('header-context');
if (headerContextEl) {
  headerContextEl.addEventListener('click', (e) => {
    if (headerProjectRenameInput) return;
    const nameEl = e.target.closest('#header-context-name');
    if (!nameEl) return;
    e.stopPropagation();
    startHeaderProjectRename();
  });
}

// Cheaply reflect the ACTIVE file's own error state on its tab, straight from
// the live status detail — NO fileHealthFor()/whole-development read. Typing the
// active file can only change the active file's own dot; every other tab/row
// reflects CHECKED results and refreshes on beljar:development-checked. The old
// code called scheduleTabLintStyles() here, which recomputed whole-development
// health (developmentMembersForFile does view.doc.toString() + reads every
// member, twice) on EVERY keystroke — ~57 ms on a late suite file, the dominant
// typing lag.
function setActiveTabErrorDot(id, hasErrors) {
  if (!editorTabsEl) return;
  const tab = editorTabsEl.querySelector('.editor-tab[data-file-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
  if (tab) tab.classList.toggle('has-errors', !!hasErrors);
}

onWin('beljar:file-lint', (ev) => {
  const id = persist ? persist.getCurrentFileId() : null;
  if (!id || !ev.detail) return;
  const file = Persist.getFileById(id)
  if (!file) return;
  if (lintKeptByTab(file.name)) {
    rememberCfgLint(id, ev.detail);
    scheduleTabLintStyles();
    return;
  }
  if (ProjectSource.isSignaturePath(file.name)) {
    // Same source as explorer: observation store via belFileHealth / forFile.
    const health = belFileHealth(id);
    const errs = health.errors || 0;
    const warns = health.warnings || 0;
    setActiveTabErrorDot(id, errs > 0);
    if (getExplorerController() && typeof getExplorerController().setFileDiag === 'function') {
      getExplorerController().setFileDiag(id, errs > 0 ? 'error' : (warns > 0 ? 'warning' : null));
    }
  }
});

onWin('beljar:explorer-health-changed', () => scheduleTabLintStyles());
onWin('beljar:development-checked', () => scheduleTabLintStyles());

// ── A suite changes colour (plan v6 phase 04, n2; suite-notice.mjs) ──────────
// Each suite's files, as the checks left them, once they settle: green to red
// or back is one notice, naming the file that turned it, unless that file is
// the one open (you saw it). Health is read from the observation store, cheap.
const suiteWatch = createSuiteWatch();
let suiteWatchTimer = 0;
function watchSuites() {
  suiteWatchTimer = 0;
  const N = window.Notifications;
  if (!N || typeof N.emit !== 'function') return;
  const files = Persist.listFiles() || [];
  const open = Persist.getFileById(Persist.getActiveFileId());
  for (const cfg of files.filter((f) => /\.cfg$/i.test(f.name))) {
    const members = ProjectSource.developmentFilesForCfg(files, cfg.name, projectFileText).map((f) => {
      const health = belFileHealth(f.id);
      const first = (health.items || []).find((it) => it.kind === 'error');
      return { path: f.name, fileId: f.id, errors: health.errors || 0, line: first ? first.line : undefined };
    });
    const notice = suiteWatch.observe(cfg.name, members, open ? open.name : null);
    if (notice) N.emit(notice);
  }
}
onWin('beljar:explorer-health-changed', () => {
  if (!suiteWatchTimer) suiteWatchTimer = setTimeout(watchSuites, 600);
});

// Initial render.
if (activeFileId) Persist.openFile(activeFileId);
registerWorkspaceProviders();
renderTabs();
renderExplorerTree();
updateHeaderContext();
updateEditorEmptyState();
updateInspectorProjectEmpty();
if (editor) notifyActiveEditorView();
requestAnimationFrame(() => {
  requestAnimationFrame(() => {
    restoreWorkspaceState();
    workspaceBootPending = false;
  });
});

function openInspector() {
  if (!workspaceEl) return;
  if (!workspaceEl.classList.contains('is-inspector-open')) {
    closeOtherSidePanels('inspector');
    setSidePanelOpen('inspector', true);
    notifySidePanelLayout();
  }
  requestAnimationFrame(() => refreshInspector({ live: true }));
}
if (inspectorBtn && workspaceEl) {
  const hideInspectorTooltipUntilLeave = wireSidebarOpenTooltip(inspectorBtn);
  inspectorBtn.addEventListener('click', () => {
    const wasOpen = workspaceEl.classList.contains('is-inspector-open');
    if (!wasOpen) hideInspectorTooltipUntilLeave();
    const open = toggleSidePanel('inspector');
    if (open) refreshInspector({ live: true });
  });
  onWin('beljar:open-inspector', openInspector);
}
const inspectorFollowBtn = document.getElementById('inspector-sync-toggle');
if (inspectorFollowBtn) {
  inspectorFollowBtn.addEventListener('click', acknowledgeInspectorFollowHint);
}

function openLibrary() {
  if (!workspaceEl) return;
  if (!workspaceEl.classList.contains('is-library-open')) {
    closeOtherSidePanels('library');
    setSidePanelOpen('library', true);
    notifySidePanelLayout();
  }
  ensureLibrary();
  if (getLibraryController() && typeof getLibraryController().refresh === 'function') {
    getLibraryController().refresh();
  }
}
if (libraryBtn && workspaceEl) {
  const hideLibraryTooltipUntilLeave = wireSidebarOpenTooltip(libraryBtn);
  libraryBtn.addEventListener('click', () => {
    if (Hint.dismiss) {
      Hint.dismiss('library');
    }
    const wasOpen = workspaceEl.classList.contains('is-library-open');
    if (!wasOpen) hideLibraryTooltipUntilLeave();
    const open = toggleSidePanel('library');
    if (open) {
      ensureLibrary();
      if (getLibraryController() && typeof getLibraryController().refresh === 'function') {
        getLibraryController().refresh();
      }
    }
  });
  if (Hint.show) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        Hint.show({
          id: 'library',
          anchor: libraryBtn,
          text: 'Check the library to view or insert Beluga examples',
          onClick: openLibrary,
        });
      });
    });
  }
}
ensureLibrary();

if (workspaceEl && workspaceEl.classList.contains('is-inspector-open')) {
  scheduleInspectorFollowHint();
}

// Home's "Browse examples" arrives as /edit#library: open the library, once,
// and take the mark off the address so a reload does not open it again.
if (libraryBtn && workspaceEl && window.location.hash === '#library') {
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  if (!workspaceEl.classList.contains('is-library-open')) libraryBtn.click();
}

// ── Harpoon sidebar panel ────────────────────────────────────────────────
let harpoonPanelInited = false;
function ensureHarpoonPanel() {
  if (harpoonPanelInited || typeof HarpoonPanel === 'undefined') return;
  const bodyEl = harpoonPanelEl && harpoonPanelEl.querySelector('#harpoon-panel-body');
  if (!bodyEl) return;
  HarpoonPanel.init(bodyEl, { panelEl: harpoonPanelEl });
  harpoonPanelInited = true;
}
function refreshHarpoonPanelIfOpen() {
  if (workspaceEl && workspaceEl.classList.contains('is-harpoon-open') &&
      typeof HarpoonPanel !== 'undefined' && HarpoonPanel.refresh) {
    HarpoonPanel.refresh();
  }
}
if (harpoonBtn && workspaceEl) {
  const hideProofTooltipUntilLeave = wireSidebarOpenTooltip(harpoonBtn);
  harpoonBtn.addEventListener('click', () => {
    const wasOpen = workspaceEl.classList.contains('is-harpoon-open');
    if (!wasOpen) hideProofTooltipUntilLeave();
    const open = toggleSidePanel('harpoon');
    if (open) { ensureHarpoonPanel(); refreshHarpoonPanelIfOpen(); }
  });
  // Keep the goal list fresh as the editor changes (holes are syntactic, so they
  // appear immediately on edit — no wait for the Beluga checker), settles (goals
  // fill in), or the active file changes.
  let harpoonRefreshTimer = null;
  const debouncedHarpoonRefresh = () => {
    if (harpoonRefreshTimer) clearTimeout(harpoonRefreshTimer);
    harpoonRefreshTimer = setTimeout(refreshHarpoonPanelIfOpen, 120);
  };
  onWin('beljar:doc-changed', debouncedHarpoonRefresh);
  onWin('beljar:file-lint', debouncedHarpoonRefresh);
  onWin('beljar:active-editor-view', debouncedHarpoonRefresh);
  onWin('beljar:development-checked', debouncedHarpoonRefresh);
  onWin('beljar:hole-goals-updated', debouncedHarpoonRefresh);

  // Restored-open on page load: the inline boot script adds `is-harpoon-open`
  // but never inits the body, so initialize it here (mirrors ensureLibrary()'s
  // unconditional startup call) — otherwise a refresh with Harpoon open leaves a
  // blank panel until the user toggles it.
  if (workspaceEl.classList.contains('is-harpoon-open')) {
    ensureHarpoonPanel();
    refreshHarpoonPanelIfOpen();
  }
}


// ── Settings ──────────────────────────────────────────────────────────────────

// ── Toolbar buttons ───────────────────────────────────────────────────────────
// Settings, reload and theme are frame chrome — wired in js/frame/frame.mjs,
// not here. Everything below is editor-page specific.

document.getElementById('btn-load').addEventListener('click', (e) => {
  const file = activeFileRecord();
  if (file && /\.cfg$/i.test(file.name)) {
    BelugaRun.runModuleCfg(file.name);
    return;
  }
  // Isolated files: Run File. Suite members: click = to here, Ctrl/Cmd = whole suite.
  if ((e.ctrlKey || e.metaKey) && file && moduleNameFor(file.id)) {
    BelugaRun.runModule();
    return;
  }
  // Shared with the status strip's status segment via `run.default`, so the two
  // cannot drift into meaning different things.
  Commands.run('run.default');
});
document.getElementById('btn-clear').addEventListener('click', () => {
  ReplOutput.clearOutput();
  ReplCommands.resetHistoryIndex();
});
if (btnRun) {
  btnRun.addEventListener('click', () => {
    ReplCommands.runCmd();
  });
}

if (cmdInput) {
  if (typeof ReplAutocomplete !== 'undefined' && ReplAutocomplete.bind) {
    ReplAutocomplete.bind(cmdInput);
  }
  cmdInput.addEventListener('input', () => {
    ReplCommands.resetHistoryIndex();
    if (typeof ReplAutocomplete !== 'undefined' && ReplAutocomplete.onInput) {
      ReplAutocomplete.onInput();
    } else if (typeof ReplAutocomplete !== 'undefined' && ReplAutocomplete.refresh) {
      ReplAutocomplete.refresh();
    }
  });
  cmdInput.addEventListener('keydown', (e) => {
    if (typeof ReplAutocomplete !== 'undefined' && ReplAutocomplete.onKeyDown) {
      if (ReplAutocomplete.onKeyDown(e)) {
        e.preventDefault();
        return;
      }
    }
    if (e.key === 'Enter') {
      if (typeof ReplAutocomplete !== 'undefined' && ReplAutocomplete.hide) {
        ReplAutocomplete.hide();
      }
      ReplCommands.runCmd();
      return;
    }
    if (e.key === 'ArrowUp') {
      if (ReplCommands.historyUp()) e.preventDefault();
      return;
    }
    if (e.key === 'ArrowDown') {
      if (ReplCommands.historyDown()) e.preventDefault();
    }
  });
  cmdInput.addEventListener('blur', () => {
    // Delay so mousedown on a suggestion can accept first.
    setTimeout(() => {
      if (typeof ReplAutocomplete !== 'undefined' && ReplAutocomplete.hide) {
        ReplAutocomplete.hide();
      }
    }, 120);
  });
}
/**
 * Get everything in the buffer onto disk.
 *
 * ⛔ `beforeunload` is not a save hook. A phone switching apps, a background
 * tab Chrome decides to discard, a crashed renderer — none of them fire it,
 * and `pagehide` is only marginally better. The one transition that is
 * guaranteed before a page can be torn down is visibility going `hidden`, so
 * that is where the flush has to live; the other two stay as belt and braces
 * for the ordinary close.
 *
 * ⛔ But visibility-hidden fires every time the user alt-tabs, and the ordinary
 * flush writes UNCONDITIONALLY — it re-serialises the whole checkpoint and the
 * whole REPL transcript whether or not anything moved. Done on every tab
 * switch that is wasted work, and with a second BelJar tab open on the same
 * project it is the idle tab overwriting the working one. So the repeating hook
 * flushes only what is actually waiting; the once-per-session hooks still take
 * everything, including the viewport and fold state that no edit marks dirty.
 */
function flushEverythingToStorage(pendingOnly) {
  // Read before flushing — the flush is what clears the flag.
  const wasDirty = !!(persist && persist.hasPendingSave && persist.hasPendingSave());
  if (typeof ReplPersist !== 'undefined') {
    if (pendingOnly && ReplPersist.saveIfPending) ReplPersist.saveIfPending();
    else if (ReplPersist.saveNow) ReplPersist.saveNow();
  }
  if (persist && !suppressUnloadFlush) {
    if (pendingOnly && persist.flushCheckpointIfDirty) persist.flushCheckpointIfDirty();
    else persist.flushCheckpoint();
  }
  if (!pendingOnly || wasDirty) WorkspaceState.flushWorkspace();
}
onWin('beforeunload', () => flushEverythingToStorage(false));
onWin('pagehide', () => flushEverythingToStorage(false));
onDoc('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushEverythingToStorage(true);
});

{
  RunProgress.bind({
    header: document.getElementById('output-panel-header'),
    fill: document.getElementById('output-header-progress'),
    status: document.getElementById('output-header-status'),
    output: document.getElementById('output'),
  });
}
}

// Undo what mount() set up: the listeners it registered, the editor it built,
// the globals it published, and any peer that owns DOM and can dispose it.
// Peers are reached softly — this crosses the same seam the rest of the shell
// crosses with typeof, and a peer without dispose() is simply not torn down.
function unmount() {
  if (!mounted) return;
  mounted = false;
  while (teardown.length) {
    const off = teardown.pop();
    try { off(); } catch (_) {}
  }
  const peers = [
    globalThis.Notifications, globalThis.Toasts, globalThis.WorkspaceSplit,
    globalThis.SidePanelResize, globalThis.CommandPalette, globalThis.HarpoonPanel,
    globalThis.Explorer, globalThis.Library,
  ];
  for (const peer of peers) {
    if (peer && typeof peer.dispose === 'function') {
      try { peer.dispose(); } catch (_) {}
    }
  }
  if (editor && typeof editor.destroy === 'function') {
    try { editor.destroy(); } catch (_) {}
  }
  editor = null;
  window.CurrentEditor = null;
  window.BelJarCurrentEditor = null;
}

window.App = {
  mount,
  unmount,
  isMounted: () => mounted,
  // The review window's door to the file this page has open (docs/PERSIST.md §4.4).
  openConflictSides: (pid, fid) => openDocument.sides(pid, fid),
  resolveOpenConflict: (pid, fid, choice) => openDocument.resolve(pid, fid, choice),
  resumeProject: (target, blank) => resumeDoor(target, blank),
  // Test seam: how many registrations unmount still has to undo.
  pendingTeardown: () => teardown.length,
};
window.BelJarApp = window.App;

mount();
