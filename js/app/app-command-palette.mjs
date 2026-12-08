/**
 * Command behaviour + palette providers — injected into app.js.
 *
 * Titles, sections, chords and style policy live in `js/commands/command-catalog.mjs`.
 * This file wires the *actions* onto those ids: nothing here should restate a
 * title, and a new command's metadata belongs in the catalogue, not below.
 */
import { Commands } from '../commands/command-registry.mjs';
import { runSetOn } from '../commands/command-settings.mjs';
import { attachSharedCommands } from '../commands/shared-commands.mjs';

  export function create(deps) {
    var getPersist = deps.getPersist;
    var toggleSidePanel = deps.toggleSidePanel;
    var revealActiveFile = deps.revealActiveFile;
    var newProject = deps.newProject;
    var newFile = deps.newFile;
    var fileInputEl = deps.fileInputEl;
    var uploadFolderInputEl = deps.uploadFolderInputEl;
    var folderInputEl = deps.folderInputEl;
    var downloadCurrentFile = deps.downloadCurrentFile;
    var downloadProject = deps.downloadProject;
    var editorExec = deps.editorExec;
    var moduleNameFor = deps.moduleNameFor;
    var signatureFileCount = deps.signatureFileCount;
    var switchToFile = deps.switchToFile;
    var openFileAt = deps.openFileAt;
    var projectFileText = deps.projectFileText;
    var closeFile = deps.closeFile;
    var closeTabsForFiles = deps.closeTabsForFiles;
    var flushEverythingToStorage = deps.flushEverythingToStorage;
    var activeSuiteMembership = deps.activeSuiteMembership;
    var afterSuiteEdit = deps.afterSuiteEdit;

    {
      CommandPalette.init();
      const on = (id, run, when) => Commands.attach(id, when ? { run, when } : { run });

      const say = (text) => {
        if (typeof StatusStrip !== 'undefined' && StatusStrip.setMessage) StatusStrip.setMessage(text);
      };

      /**
       * Re-apply the editor after a preference write, so the change lands now,
       * not on reload. The page-level look (fonts, emphasis) the frame repaints
       * by itself on any settings change.
       */
      const reapplyPrefs = () => {
        if (typeof BelEditor !== 'undefined' && BelEditor.applyEditorPrefs) BelEditor.applyEditorPrefs();
      };

      // What both pages run (the account and sync, the theme, the palette, an
      // issue, and every `set.*` preference): js/commands/shared-commands.mjs.
      // Here a preference lands in the open editor at once, and the strip says it.
      attachSharedCommands({ say, applied: reapplyPrefs });

      /** `:set nu` · `:set nolist` · `:set ts=4`, from the bar or from Vim. */
      const runSet = (argText) => {
        const res = runSetOn(Settings, argText);
        if (res.applied) reapplyPrefs();
        say(res.message);
        return res.ok;
      };
      Commands.runSet = runSet;

      // Editor-scope commands reach the editor across the shell seam, never by
      // import. `when` doubles as the has-a-file gate, so they disappear from
      // the palette instead of failing silently when nothing is open.
      const currentEditor = () => window.CurrentEditor;
      // An editor names the commands it cannot run (`lacks`: the .calf editor, calf/editor-plan.md
      // E5), and they are not offered while it is open: not in the palette, the line or a chord.
      const editorLacks = (id) => {
        const e = currentEditor();
        return !!(e && e.lacks && typeof e.lacks.has === 'function' && e.lacks.has(id));
      };
      const onEditor = (id, fn, ready) => Commands.attach(id, {
        run: () => {
          const e = currentEditor();
          if (!e) return false;
          if (typeof e.focus === 'function') e.focus();
          return fn(e);
        },
        when: () => {
          const e = currentEditor();
          if (!e || editorLacks(id)) return false;
          return ready ? !!ready(e) : true;
        },
      });

      // A hole under the caret is what makes a prover move meaningful.
      const holeAtCaret = (e) => (typeof e.holeAtCursor === 'function' ? e.holeAtCursor() : null);

      const caretHead = (e) => {
        const view = typeof e.getView === 'function' ? e.getView() : null;
        return view ? view.state.selection.main.head : null;
      };

      const openTabIds = () => {
        if (typeof Persist.getOpenFileIds !== 'function') return [];
        return Persist.getOpenFileIds() || [];
      };

      const stepTab = (delta) => {
        const ids = openTabIds();
        if (ids.length < 2) return false;
        const current = getPersist() ? getPersist().getCurrentFileId() : null;
        const at = ids.indexOf(current);
        const next = ids[((at < 0 ? 0 : at + delta) % ids.length + ids.length) % ids.length];
        if (!next || next === current) return false;
        switchToFile(next);
        return true;
      };

      on('project.new', () => newProject());
      on('file.new', () => newFile());
      on('file.upload', () => fileInputEl.click());
      on('file.upload-folder', () => uploadFolderInputEl.click());
      on('file.import-folder', () => folderInputEl.click());
      on('file.download', downloadCurrentFile);
      on('project.download', () => downloadProject(), () => (Persist.listFiles() || []).length > 0);
      on('project.history', () => window.VersionHistory.open(), () => !!window.VersionHistory && window.VersionHistory.available());
      on('project.share', () => window.ShareWindow.open(), () => !!window.ShareWindow && window.ShareWindow.available());
      on('project.publish', () => window.PublishWindow.open(), () => !!window.PublishWindow && window.PublishWindow.available());

      on('tab.next', () => stepTab(1), () => openTabIds().length > 1);
      on('tab.prev', () => stepTab(-1), () => openTabIds().length > 1);
      on(
        'tab.close',
        () => {
          const id = getPersist() ? getPersist().getCurrentFileId() : null;
          if (!id) return false;
          closeFile(id);
          return true;
        },
        () => !!(getPersist() && getPersist().getCurrentFileId())
      );

      // Tabs to the right of the active one, in tab order.
      const tabsRightOf = () => {
        const ids = openTabIds();
        const at = ids.indexOf(getPersist() ? getPersist().getCurrentFileId() : null);
        return at < 0 ? [] : ids.slice(at + 1);
      };
      const otherTabs = () => {
        const current = getPersist() ? getPersist().getCurrentFileId() : null;
        return openTabIds().filter((id) => id !== current);
      };
      on('tab.close-others', () => { closeTabsForFiles(otherTabs()); return true; },
        () => otherTabs().length > 0);
      on('tab.close-right', () => { closeTabsForFiles(tabsRightOf()); return true; },
        () => tabsRightOf().length > 0);

      // `:w`. The autosave debounce is the only thing between an edit and disk,
      // so saving now means flushing it — and `flushCheckpoint` pulls the live
      // text through the same format/trim transforms the debounced save runs.
      on('file.save', () => {
        const p = getPersist();
        if (!p || typeof p.flushCheckpoint !== 'function') return false;
        p.flushCheckpoint();
        // An explicit save is also the moment to sync (when this tab syncs).
        if (typeof Persist.syncNow === 'function') Persist.syncNow();
        const file = Persist.getFileById ? Persist.getFileById(p.getCurrentFileId()) : null;
        say(file && file.name ? 'Saved ' + file.name : 'Saved.');
        return true;
      }, () => !!(getPersist() && getPersist().getCurrentFileId()
        && typeof getPersist().flushCheckpoint === 'function'));

      // `:e name` — by exact name first, then by basename, so `:e util.bel`
      // works without typing the folder.
      on('file.open', (ctx) => {
        const wanted = String((ctx && ctx.argText) || '').trim();
        if (!wanted) { say('Usage: :e <file>'); return false; }
        const files = Persist.listFiles() || [];
        const lower = wanted.toLowerCase();
        const base = (n) => n.slice(n.lastIndexOf('/') + 1).toLowerCase();
        const hit = files.find((f) => f.name.toLowerCase() === lower)
          || files.find((f) => base(f.name) === lower)
          || files.find((f) => f.name.toLowerCase().indexOf(lower) >= 0);
        if (!hit) { say(`No file matching "${wanted}".`); return false; }
        switchToFile(hit.id);
        return true;
      });

      // ── suite membership ──────────────────────────────────────────────────
      // `activeSuiteMembership` answers for the ACTIVE file: which suite owns
      // its directory, and whether the file is already listed.
      const membership = () => {
        const id = getPersist() ? getPersist().getCurrentFileId() : null;
        const file = id && Persist.getFileById ? Persist.getFileById(id) : null;
        if (!file || !file.name || !activeSuiteMembership) return null;
        const m = activeSuiteMembership(file.name);
        return m && m.cfg ? { ...m, file } : null;
      };
      const editSuite = (add) => {
        const m = membership();
        if (!m) return false;
        const dir = ProjectSource.dirOf(m.file.name);
        if (add) Persist.addEntryToCfg(m.cfg, m.file.name);
        else Persist.removeEntryFromCfg(m.cfg, m.file.name);
        afterSuiteEdit(dir, m.cfg);
        const cfgName = m.cfg.slice(m.cfg.lastIndexOf('/') + 1);
        say((add ? 'Added to ' : 'Removed from ') + cfgName);
        return true;
      };
      on('suite.add-file', () => editSuite(true), () => {
        const m = membership();
        return !!m && !m.member;
      });
      on('suite.remove-file', () => editSuite(false), () => {
        const m = membership();
        return !!m && m.member;
      });

      on('edit.undo', () => editorExec('undo'));
      on('edit.redo', () => editorExec('redo'));
      on('edit.find', () => editorExec('openSearch'));
      on('edit.search-project', () => CommandPalette.open({ mode: 'search' }));
      on('edit.toggle-comment', () => editorExec('toggleComment'));
      on('edit.format', () => editorExec('format'), () => !editorLacks('edit.format'));
      onEditor('edit.rename', (e) => e.rename());
      onEditor('edit.select-all', (e) => e.selectAll());

      on('nav.symbol', () => CommandPalette.open({ mode: 'symbols' }), () => !editorLacks('nav.symbol'));
      onEditor('nav.definition', (e) => e.goToDefinition());
      onEditor('nav.references', (e) => e.findReferences());
      onEditor('nav.enclosing-decl', (e) => {
        const head = caretHead(e);
        if (head == null) return false;
        const span = e.getDeclSpan(head);
        if (!span) return false;
        return e.jumpToRange({ from: span.from, to: span.from });
      });
      onEditor('nav.binder', (e) => e.revealBinder());
      onEditor('nav.inspector', (e) => e.revealInInspector());
      onEditor('nav.next-hole', (e) => e.cycleHole(1));
      onEditor('nav.prev-hole', (e) => e.cycleHole(-1));
      onEditor('nav.next-problem', (e) => e.jumpToNextError());
      onEditor('nav.prev-problem', (e) => e.jumpToPrevError());

      onEditor('prover.hole-intro', (e) => e.runHoleIntro(), holeAtCaret);
      onEditor('prover.hole-split', (e) => e.runHoleSplit(), holeAtCaret);
      onEditor('prover.hole-fill', (e) => e.runHoleFill(), holeAtCaret);
      onEditor('prover.open-in-harpoon', (e) => e.openHoleInHarpoon(), holeAtCaret);

      // Case completion: offered only when there is a filled case to act on, or (for
      // filling) a proof with a case under the caret.
      const caseState = (e) => (typeof e.caseCommandState === 'function' ? e.caseCommandState() : null);
      onEditor('prover.case-accept', (e) => e.acceptFilledCase(), (e) => !!caseState(e)?.hasFilled);
      onEditor('prover.case-fill', (e) => e.fillCaseNow(), (e) => !!caseState(e)?.inProof);
      onEditor('prover.case-dismiss', (e) => e.dismissFilledCase(), (e) => !!caseState(e)?.hasFilled);

      // ── driving the Harpoon lab ───────────────────────────────────────────
      // The lab is a shell surface, so these attach here rather than in
      // `editor-commands.mjs`. Every one resolves the session the user is
      // looking at on each run — a lab can be closed and reopened between two
      // presses of the same chord.
      const lab = () => {
        const H = window.Harpoon;
        return H && typeof H.activeSession === 'function' ? H.activeSession() : null;
      };
      /** `when` for a lab command: available only while a lab is actually open. */
      const onLab = (id, fn, ready) => Commands.attach(id, {
        run: () => {
          const s = lab();
          if (!s) return false;
          return fn(s) !== false;
        },
        when: () => {
          const s = lab();
          return !!s && (!ready || ready(s));
        },
      });

      // Focus moves between the OPEN goals of the current proof, wrapping. With
      // one goal there is nothing to move to, so the rows hide.
      const stepGoal = (delta) => (s) => {
        const st = s.manual && s.manual.state;
        if (!st || !st.holes || st.holes.length < 2) return false;
        const n = st.holes.length;
        s.manualFocus(((st.focusIdx < 0 ? 0 : st.focusIdx) + delta + n) % n);
        return true;
      };
      const manyGoals = (s) => {
        const st = s.manual && s.manual.state;
        return !!st && !!st.holes && st.holes.length > 1;
      };
      onLab('harpoon.next-goal', stepGoal(1), manyGoals);
      onLab('harpoon.prev-goal', stepGoal(-1), manyGoals);

      const editorApi = () => window.BelEditor || null;
      const canUndoMove = (s) => {
        const E = editorApi();
        const st = s.manual && s.manual.state;
        return !!(E && st && typeof E.manualCanUndo === 'function' && E.manualCanUndo(st));
      };
      const canRedoMove = (s) => {
        const E = editorApi();
        const st = s.manual && s.manual.state;
        return !!(E && st && typeof E.manualCanRedo === 'function' && E.manualCanRedo(st));
      };
      onLab('harpoon.undo-move', (s) => { s.manualStepBack(); return true; }, canUndoMove);
      onLab('harpoon.redo-move', (s) => { s.manualStepForward(); return true; }, canRedoMove);

      // Orca is a STATE of the lab, not a second screen: start it on the goal
      // in front of you, pause it, or take over from where it got to.
      const searching = (s) => !!s.nativeAuto;
      onLab('harpoon.orca-start', (s) => { s.runOrca(); return true; },
        (s) => !s.nativeAuto && !!(s.manual && s.manual.state));
      onLab('harpoon.orca-pause', (s) => { s.toggleOrcaPause(); return true; }, searching);
      onLab('harpoon.orca-absorb', (s) => { s.backToManual(); return true; }, searching);

      // The one command line verb that reaches every preference by name (each
      // has its own `set.*` command too, attached above with the shared ones).
      on('settings.set', (ctx) => runSet(ctx && ctx.argText));

      on('cmdline.open', () => StatusStrip.openCommandLine(''));
      // ⛔ The command line, not the palette. A line number is a two-keystroke
      // errand; the palette is a window. The line already parses `42` and
      // `42:8` as an address, so this is the prompt in front of a grammar that
      // exists rather than a second implementation of it — and it is the same
      // surface in all three styles, which is the point.
      on('nav.goto-line', () => {
        StatusStrip.openCommandLine('', { prompt: 'Go to line' });
        return true;
      }, () => !!window.CurrentEditor);
      on('keys.full-keyboard', () => { FullKeyboard.toggle(); return true; },
        () => FullKeyboard.isSupported());
      on('keys.macros', () => AvailableMacros.open());
      // `@:` — the command line's own repeat, without reopening it.
      on('cmdline.repeat', () => StatusStrip.repeatLastCommand(),
        () => !!(typeof StatusStrip !== 'undefined' && StatusStrip.lastCommandLine
          && StatusStrip.lastCommandLine()));
      // These three ship a chord that another layer handles — CodeMirror's
      // keymap for Ctrl-Space, the palette's own opener for Mod+K. Without a
      // `run` the chord worked but `M-x`, the palette and the line could not
      // reach the same act.
      on('nav.anywhere', () => CommandPalette.open());
      // ⚠ Through the SAME resolver the global chord uses, so `M-x`, `:tools…`
      // and the palette row cannot open different windows. See `runCommandEntry`.
      on('tools.commands', () => CommandPalette.runCommandEntry());
      onEditor('edit.autocomplete', (e) => e.toggleAutocomplete() !== false);
      on('tools.graph', () => window.CurrentEditor?.openDependencyGraph(), () => !editorLacks('tools.graph'));
      on('tools.inspector', () => window.dispatchEvent(new Event('beljar:open-inspector')),
        () => !editorLacks('tools.inspector'));

      // A .calf file is checked as it is written (calf/editor-plan.md step 4); Run checks it now.
      const activeFile = () => {
        const id = getPersist() ? getPersist().getCurrentFileId() : Persist.getActiveFileId();
        return (Persist.listFiles() || []).filter((f) => f.id === id)[0] || null;
      };
      const calfOpen = () => {
        const file = activeFile();
        return !!(file && ProjectSource.isCalfPath(file.name));
      };
      const checkCalfNow = () => {
        const e = currentEditor();
        return !!(e && typeof e.checkNow === 'function' && e.checkNow());
      };

      // The Run button's resolution, shared so the status segment and the button
      // can never drift into meaning different things.
      const runDefault = () => {
        const file = activeFile();
        if (file && /\.cfg$/i.test(file.name)) { BelugaRun.runModuleCfg(file.name); return true; }
        if (file && ProjectSource.isCalfPath(file.name)) return checkCalfNow();
        if (!file || !moduleNameFor(file.id)) { BelugaRun.runFile(); return true; }
        BelugaRun.runToHere();
        return true;
      };
      on('run.default', runDefault);
      on('run.file', () => {
        if (calfOpen()) return checkCalfNow();
        if (BelugaRun.runFile) BelugaRun.runFile();
      });
      // To the caret: a .calf file is checked whole, so there is no "to here" to offer.
      on('run.here', () => { if (BelugaRun.runToHere) BelugaRun.runToHere(); }, () => !calfOpen());
      on('run.module', () => { if (BelugaRun.runModule) BelugaRun.runModule(); }, () => !!moduleNameFor());
      // While a .calf file is open the output pane shows its Beluga, not the REPL: a run whose
      // answer would land out of sight, and Clear Output, wait for a Beluga file.
      on('run.project', () => { if (BelugaRun.runProject) BelugaRun.runProject(); }, () => signatureFileCount() > 1 && !calfOpen());
      on('run.stop', () => BelugaRun.stop(), () => !!(BelugaRun.isStoppable && BelugaRun.isStoppable()));
      on('run.clear-output', () => { ReplOutput.clearOutput(); }, () => !calfOpen());
      // A .calf file's Beluga as a .bel file: the download button in its reading's header, and the menus'.
      on('calf.download-beluga', () => {
        const e = currentEditor();
        return !!(e && typeof e.downloadBeluga === 'function' && e.downloadBeluga());
      }, () => {
        const e = currentEditor();
        return calfOpen() && !!(e && typeof e.hasBeluga === 'function' && e.hasBeluga());
      });
      // The checks Calf adds, shown or hidden in the reading: the other button in its header.
      on('calf.toggle-checks', () => {
        const e = currentEditor();
        return !!(e && typeof e.toggleChecks === 'function' && e.toggleChecks());
      }, () => {
        const e = currentEditor();
        return calfOpen() && !!(e && typeof e.hasReading === 'function' && e.hasReading());
      });

      // ⛔ Flush first, then reload. `beforeunload` does fire on a
      // `location.reload()`, but relying on it here means the one command whose
      // whole job is to throw the page away trusts a handler to have run — and
      // an exception anywhere in that chain would take the buffers with it.
      // Home, with what is typed saved first (js/account/account.mjs owns the leaving).
      on('app.home', () => Account.goHome());
      on('app.reload', () => {
        try { flushEverythingToStorage(false); } catch (_) { /* reload anyway */ }
        window.location.reload();
      });

      on('view.explorer', () => toggleSidePanel('explorer'));
      on('view.reveal-file', () => revealActiveFile(), () => !!Persist.getActiveFileId());
      on('view.library', () => toggleSidePanel('library'));
      on('view.harpoon', () => toggleSidePanel('harpoon'));
      on('view.edit-history', () => { window.StatusStrip?.openHistory?.(); });
      on('view.settings', () => { SettingsUI.open(); });
      onEditor('fold.all', (e) => e.foldAll());
      onEditor('fold.unfold-all', (e) => e.unfoldAll());

      // Files: switch tabs straight from the palette (active file excluded).
      // Basename as the title (what the tab shows), folder as the detail. Every row
      // used to read the same constant subtitle, "Switch to file", which is
      // decoration; the folder is the thing that tells two same-named files apart.
      // Folder search still works because the palette scores the detail as well as
      // the title, so moving the path off the title costs nothing.
      // `usedAt` is how recently this device opened the file (newest highest, never 0):
      // before anything is typed, the palette lists the latest first.
      CommandPalette.setProvider('files', () => {
        const currentId = getPersist() ? getPersist().getCurrentFileId() : null;
        const recent = Persist.getRecentFileIds ? Persist.getRecentFileIds() : [];
        return Persist.listFiles()
          .filter((f) => f.id !== currentId)
          .map((f) => ({
            title: f.name.slice(f.name.lastIndexOf('/') + 1),
            detail: ProjectSource.dirOf(f.name) || '',
            usedAt: recent.indexOf(f.id) < 0 ? 0 : recent.length - recent.indexOf(f.id),
            run: () => switchToFile(f.id),
          }));
      });

      // Symbols ("@" mode): global declarations in the active file, jump on select.
      CommandPalette.setProvider('symbols', () => {
        const ed = window.CurrentEditor;
        const engine = ed && ed.getSemanticEngine ? ed.getSemanticEngine() : null;
        const snap = engine && engine.getSnapshot ? engine.getSnapshot() : null;
        const symbols = snap && snap.symbols ? snap.symbols.globalSymbols : [];
        function statusPrefix(symbolId) {
          const node = snap && snap.graph && snap.graph.nodeMap
            ? snap.graph.nodeMap.get(symbolId)
            : null;
          const st = node && node.status;
          if (st === 'syntax-fault' || st === 'erroring') return '⚠ ';
          if (st === 'blocked') return '⊘ ';
          return '';
        }
        const items = symbols.map((s) => ({
          title: statusPrefix(s.id) + s.name,
          detail: s.label || '',
          run: () => ed.jumpToRange(s.nameRange || s.range),
        }));
        // Then every definition in the rest of the file's development group —
        // selecting one opens that file and jumps to the definition.
        const cross = ed && typeof ed.listProjectSymbols === 'function' ? ed.listProjectSymbols() : [];
        for (const s of cross) {
          items.push({
            title: s.name,
            detail: s.fileName.split('/').pop(),
            run: () => openFileAt(s.fileId, s.from, s.to),
          });
        }
        return items;
      });

      // Project text search ("#" mode / Ctrl+Shift+F): substring match across every
      // project file (live buffer for the active one), jump on select.
      // ⛔ The corpus is gathered ONCE per palette session, not once per
      // keystroke. `projectFileText` reads each file's stored blob out of
      // localStorage, so a hundred-file project meant several megabytes of
      // string allocation and a full rescan for every letter typed into the
      // search box — the search got slower the more there was to search, which
      // is exactly backwards. Nothing can edit a file while the palette has
      // focus, so one read per session is not a staleness risk.
      let corpus = null;
      let corpusSession = -1;
      const searchCorpus = () => {
        const session = typeof CommandPalette.sessionId === 'function'
          ? CommandPalette.sessionId()
          : -1;
        if (corpus && corpusSession === session) return corpus;
        corpusSession = session;
        corpus = Persist.listFiles().map((f) => ({
          id: f.id,
          name: f.name,
          text: projectFileText(f.id),
        }));
        return corpus;
      };
      CommandPalette.setProvider('search', (query) => {
        if (!query) return [];
        return ProjectSource.scanProjectText(searchCorpus(), query, 60).map((m) => ({
          title: m.lineText,
          mono: true,
          detail: m.name.split('/').pop() + ':' + m.line,
          run: () => openFileAt(m.id, m.from, m.to),
        }));
      });

    }
  }
