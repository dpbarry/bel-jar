(() => {
  // js/app/app-empty-state.mjs
  function create(opts) {
    var getInspectorPanelEl = opts.getInspectorPanelEl;
    var getInspectorProjectEmptyEl = opts.getInspectorProjectEmptyEl;
    var getEditorEmptyEl = opts.getEditorEmptyEl;
    var getEditorMount = opts.getEditorMount;
    var projectTreeEmpty = opts.projectTreeEmpty;
    var editorCanvasIdle = opts.editorCanvasIdle;
    function setEmptyOverlayVisible(el, visible) {
      if (!el) return;
      el.hidden = !visible;
      el.setAttribute("aria-hidden", visible ? "false" : "true");
      if ("inert" in el) el.inert = !visible;
    }
    function updateInspectorProjectEmpty() {
      var inspectorPanelEl = getInspectorPanelEl && getInspectorPanelEl();
      if (!inspectorPanelEl) return;
      var body = inspectorPanelEl.querySelector(".inspector-body");
      var empty = projectTreeEmpty();
      setEmptyOverlayVisible(getInspectorProjectEmptyEl && getInspectorProjectEmptyEl(), empty);
      if (body) {
        body.hidden = empty;
        body.setAttribute("aria-hidden", empty ? "true" : "false");
      }
    }
    function updateEditorEmptyState() {
      var idle = editorCanvasIdle();
      setEmptyOverlayVisible(getEditorEmptyEl && getEditorEmptyEl(), idle);
      var mount2 = getEditorMount && getEditorMount();
      if (mount2) mount2.classList.toggle("is-inactive", idle);
      var runBtn = document.getElementById("btn-load");
      if (runBtn) runBtn.disabled = idle;
    }
    return {
      updateInspectorProjectEmpty,
      updateEditorEmptyState
    };
  }

  // js/app/app-side-panels.mjs
  function create2(opts) {
    var workspaceEl = opts.workspaceEl;
    var panels = opts.panels || {};
    var onLayout = opts.onLayout || function() {
    };
    var scheduleWorkspaceSave = opts.scheduleWorkspaceSave || function() {
    };
    function getOpenSidePanelId() {
      if (!workspaceEl) return null;
      var order2 = ["harpoon", "library", "inspector", "explorer"];
      for (var i = 0; i < order2.length; i++) {
        var id = order2[i];
        var cfg = panels[id];
        if (cfg && workspaceEl.classList.contains(cfg.openClass)) return id;
      }
      return null;
    }
    function setSidePanelOpen(id, open) {
      var cfg = panels[id];
      if (!workspaceEl || !cfg) return;
      workspaceEl.classList.toggle(cfg.openClass, open);
      if (cfg.btn) {
        cfg.btn.classList.toggle("is-active", open);
        cfg.btn.setAttribute("aria-pressed", open ? "true" : "false");
      }
      if (cfg.panel) cfg.panel.setAttribute("aria-hidden", open ? "false" : "true");
      if (typeof cfg.onOpenChange === "function") cfg.onOpenChange(open);
      if (typeof Persist !== "undefined" && Persist.writeSidePanel) {
        if (open) Persist.writeSidePanel(id);
        else if (!getOpenSidePanelId()) Persist.writeSidePanel(null);
      }
      scheduleWorkspaceSave();
    }
    function closeOtherSidePanels(id) {
      Object.keys(panels).forEach(function(otherId) {
        if (otherId !== id) setSidePanelOpen(otherId, false);
      });
    }
    function notifySidePanelLayout() {
      onLayout();
      window.dispatchEvent(new Event("resize"));
    }
    function toggleSidePanel(id) {
      var cfg = panels[id];
      if (!workspaceEl || !cfg) return false;
      var open = !workspaceEl.classList.contains(cfg.openClass);
      if (open) closeOtherSidePanels(id);
      if (open && typeof Hint !== "undefined" && Hint.isVisible && Hint.isVisible("library")) Hint.dismiss("library");
      setSidePanelOpen(id, open);
      notifySidePanelLayout();
      return open;
    }
    function wireSidebarOpenTooltip(btn) {
      if (!btn || typeof Tooltips === "undefined") return function() {
      };
      btn.addEventListener("mouseleave", function() {
        Tooltips.releaseAnchor(btn);
      });
      return function() {
        Tooltips.suppressAnchor(btn);
        Tooltips.hideImmediate();
      };
    }
    return {
      setSidePanelOpen,
      getOpenSidePanelId,
      closeOtherSidePanels,
      notifySidePanelLayout,
      toggleSidePanel,
      wireSidebarOpenTooltip
    };
  }

  // js/app/app-file-tabs.mjs
  function create3(opts) {
    var editorTabsEl = opts.editorTabsEl;
    var listOpenFiles = opts.listOpenFiles;
    var getActiveId = opts.getActiveId;
    var fileHasErrors = opts.fileHasErrors;
    var setTip = opts.setTip;
    var onSwitch = opts.onSwitch;
    var onClose = opts.onClose;
    var onNew = opts.onNew;
    function renderTabs() {
      if (!editorTabsEl) return;
      var files = listOpenFiles() || [];
      var activeId = getActiveId();
      editorTabsEl.innerHTML = "";
      files.forEach(function(file) {
        var tab = document.createElement("button");
        tab.type = "button";
        tab.role = "tab";
        tab.className = "editor-tab" + (file.id === activeId ? " is-active" : "") + (fileHasErrors(file.id) ? " has-errors" : "");
        tab.setAttribute("aria-selected", file.id === activeId ? "true" : "false");
        tab.setAttribute("data-file-id", file.id);
        var baseName = file.name.split("/").pop();
        tab.setAttribute("aria-label", baseName);
        var nameSpan = document.createElement("span");
        nameSpan.className = "editor-tab-name";
        nameSpan.textContent = baseName;
        if (typeof Tooltips !== "undefined") Tooltips.bindOverflow(nameSpan, function() {
          return baseName;
        });
        var closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "editor-tab-close";
        if (setTip) setTip(closeBtn, "Close");
        closeBtn.setAttribute("tabindex", "-1");
        closeBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
        closeBtn.addEventListener("click", function(e) {
          e.stopPropagation();
          onClose(file.id);
        });
        tab.appendChild(nameSpan);
        tab.appendChild(closeBtn);
        tab.addEventListener("click", function() {
          onSwitch(file.id);
        });
        tab.addEventListener("mousedown", function(e) {
          if (e.button === 1) e.preventDefault();
        });
        tab.addEventListener("auxclick", function(e) {
          if (e.button !== 1) return;
          e.preventDefault();
          e.stopPropagation();
          onClose(file.id);
        });
        editorTabsEl.appendChild(tab);
      });
      var newBtn = document.createElement("button");
      newBtn.type = "button";
      newBtn.className = "editor-tab-new";
      if (setTip) setTip(newBtn, "New file");
      newBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
      newBtn.addEventListener("click", function() {
        onNew();
      });
      editorTabsEl.appendChild(newBtn);
      var activeTab = editorTabsEl.querySelector(".editor-tab.is-active");
      if (activeTab) activeTab.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    return { renderTabs };
  }

  // js/app/app-suite-cfg.mjs
  function create4(deps) {
    var getEditor = deps.getEditor;
    var getPersist = deps.getPersist;
    var projectFileText = deps.projectFileText;
    var showToast = deps.showToast;
    var belFileHealth = deps.belFileHealth;
    var liveFileLint = deps.liveFileLint;
    var cfgTabLint = deps.cfgTabLint;
    var setTip = deps.setTip;
    var renderExplorerTree = deps.renderExplorerTree;
    var updateHeaderContext = deps.updateHeaderContext;
    var reloadActiveEditorFromPersist = deps.reloadActiveEditorFromPersist;
    var renderTabs = deps.renderTabs;
    var getLibraryController = deps.getLibraryController;
    function ensureProjectActiveCfgs() {
      if (typeof ProjectSource.inferActiveCfgByDir !== "function") return;
      if (typeof Persist.backfillActiveCfgByDir !== "function") return;
      const files = Persist.listFiles();
      const getText = (id) => projectFileText(id);
      Persist.backfillActiveCfgByDir(ProjectSource.inferActiveCfgByDir(files, getText));
    }
    function ensureActiveCfgForDir(dir) {
      if (Persist.getActiveCfgForDir(dir)) return;
      if (typeof ProjectSource.inferActiveCfgForDir !== "function") return;
      const files = Persist.listFiles();
      const path = ProjectSource.inferActiveCfgForDir(files, projectFileText, dir);
      if (path) Persist.setActiveCfgForDir(dir, path);
    }
    function activeCfgForDir(dir) {
      const path = Persist.getActiveCfgForDir(dir);
      if (!path) return null;
      return Persist.listFiles().some((f) => f.name === path) ? path : null;
    }
    function activeCfgsForDir(dir) {
      const names = new Set(Persist.listFiles().map((f) => f.name));
      return Persist.getActiveCfgsForDir(dir).filter((p) => names.has(p));
    }
    function suiteMembersResolver(all, cfgPath, gt) {
      return ProjectSource.orderedPathsForCfg(all, cfgPath, gt);
    }
    function suiteLayoutForDir(dir, filesInDir) {
      const SL = ExplorerSuiteLayout;
      if (!SL || typeof SL.computeDirLayout !== "function") {
        return { orderedFiles: filesInDir, suiteByFile: {} };
      }
      const active = activeCfgsForDir(dir);
      const allFiles = Persist.listFiles();
      const getText = projectFileText;
      return SL.computeDirLayout(filesInDir, active, suiteMembersResolver, allFiles, getText);
    }
    function owningActiveCfgForFile(fileName) {
      const dir = ProjectSource.dirOf(fileName);
      const activeCfgs = activeCfgsForDir(dir);
      if (!activeCfgs.length) return null;
      const files = Persist.listFiles();
      const getText = projectFileText;
      return ProjectSource.resolveOwningActiveCfg(files, fileName, getText, activeCfgs);
    }
    function reconcileActiveCfgsInDir(dir, editedCfg) {
      const active = activeCfgsForDir(dir);
      if (active.length < 2) return;
      const SL = ExplorerSuiteLayout;
      const files = Persist.listFiles();
      const getText = projectFileText;
      if (editedCfg && active.includes(editedCfg)) {
        const others = active.filter((c) => c !== editedCfg);
        if (SL.findCfgIntersection(editedCfg, others, files, getText, suiteMembersResolver).length) {
          Persist.removeActiveCfgForDir(dir, editedCfg);
          return;
        }
      }
      for (let i = 1; i < active.length; i++) {
        const cfg = active[i];
        const earlier = active.slice(0, i);
        if (SL.findCfgIntersection(cfg, earlier, files, getText, suiteMembersResolver).length) {
          Persist.removeActiveCfgForDir(dir, cfg);
        }
      }
    }
    function makeActiveCfgForFile(fileName) {
      const dir = ProjectSource.dirOf(fileName);
      const active = activeCfgsForDir(dir);
      const files = Persist.listFiles();
      const getText = projectFileText;
      const SL = ExplorerSuiteLayout;
      if (active.includes(fileName)) {
        Persist.removeActiveCfgForDir(dir, fileName);
      } else if (SL) {
        const check = SL.canActivateCfg(fileName, active, files, getText, suiteMembersResolver);
        if (!check.ok) {
          showToast(check.reason || "Cannot activate suite", { kind: "warn" });
          return;
        }
        Persist.addActiveCfgForDir(dir, fileName);
      } else {
        Persist.setActiveCfgForDir(dir, fileName);
      }
      const activeId = Persist.getActiveFileId();
      const activeFile = Persist.getFileById(activeId);
      if (getEditor()?.remoduleContext && activeFile && ProjectSource.dirOf(activeFile.name) === dir) {
        getEditor().remoduleContext();
      }
      renderExplorerTree();
      updateHeaderContext();
      updateRunButtonTooltip();
    }
    function moduleNameFor(fileId) {
      const files = Persist.listFiles();
      const getText = projectFileText;
      const id = fileId || Persist.getActiveFileId();
      const dev = ProjectSource.developmentForFile(files, id, getText);
      if (dev.kind !== "module" || !dev.cfg) return null;
      return dev.cfg.slice(dev.cfg.lastIndexOf("/") + 1).replace(/\.cfg$/i, "");
    }
    function activeSuiteMembership(fileName) {
      const cfg = owningActiveCfgForFile(fileName);
      if (!cfg) return { cfg: null, member: false, index: -1, count: 0 };
      const files = Persist.listFiles();
      const getText = projectFileText;
      const paths = ProjectSource.developmentFilesForCfg(files, cfg, getText).map((f) => f.name);
      const index = paths.indexOf(fileName);
      return { cfg, member: index !== -1, index, count: paths.length };
    }
    function cfgHasDanglingEntry(cfgName) {
      const files = Persist.listFiles();
      const cfgFile = files.find((f) => f.name === cfgName);
      if (!cfgFile) return false;
      const names = new Set(files.map((f) => f.name));
      const dir = ProjectSource.dirOf(cfgName);
      for (const entry of ProjectSource.parseCfg(projectFileText(cfgFile.id))) {
        if (!ProjectSource.isCfgEntryToken(entry)) continue;
        if (!names.has(dir ? dir + "/" + entry : entry)) return true;
      }
      return false;
    }
    function explorerFileDiag(fileId, fileName) {
      const low = String(fileName || "").toLowerCase();
      const isCfg = low.endsWith(".cfg");
      if (isCfg || ProjectSource.isCalfPath(fileName)) {
        if (isCfg && cfgHasDanglingEntry(fileName)) return "warning";
        const activeId = getPersist() ? getPersist().getCurrentFileId() : Persist.getActiveFileId();
        const lint = fileId === activeId ? liveFileLint() : cfgTabLint.get(fileId);
        if (lint && lint.errors > 0) return "error";
        if (lint && lint.warnings > 0) return "warning";
        return null;
      }
      if (ProjectSource.isSignaturePath(fileName)) {
        const health = belFileHealth(fileId);
        if (health.errors > 0) return "error";
        if (health.warnings > 0) return "warning";
        return null;
      }
      return null;
    }
    function afterSuiteEdit(dir, editedCfg) {
      if (!editedCfg) {
        const activeFile2 = Persist.getFileById(Persist.getActiveFileId());
        if (activeFile2 && /\.cfg$/i.test(activeFile2.name) && ProjectSource.dirOf(activeFile2.name) === dir) {
          editedCfg = activeFile2.name;
        }
      }
      reconcileActiveCfgsInDir(dir, editedCfg);
      if (editedCfg && typeof BelEditor !== "undefined" && typeof BelEditor.invalidateFileHealthAfterChange === "function") {
        const cfgFile = Persist.listFiles().find((f) => f.name === editedCfg);
        if (cfgFile) BelEditor.invalidateFileHealthAfterChange(cfgFile.id);
      }
      const activeId = Persist.getActiveFileId();
      const activeFile = Persist.getFileById(activeId);
      if (getEditor()?.remoduleContext && activeFile && ProjectSource.dirOf(activeFile.name) === dir) {
        getEditor().remoduleContext();
      }
      reloadActiveEditorFromPersist();
      renderExplorerTree();
      renderTabs();
      updateHeaderContext();
      updateRunButtonTooltip();
      if (getLibraryController() && typeof getLibraryController().refresh === "function") {
        getLibraryController().refresh();
      }
    }
    function activeFileRecord() {
      const id = getPersist() ? getPersist().getCurrentFileId() : Persist.getActiveFileId();
      return id ? Persist.getFileById(id) : null;
    }
    const baseOf = (p) => p.slice(p.lastIndexOf("/") + 1);
    const holeCounts = /* @__PURE__ */ new Map();
    function holesInFile(f) {
      const text = projectFileText(f.id) || "";
      const hit = holeCounts.get(f.id);
      if (hit && hit.text === text) return hit.n;
      const ed = typeof BelEditor !== "undefined" ? BelEditor : null;
      const n = ed && ed.scanFileHoles ? ed.scanFileHoles(text).length : 0;
      holeCounts.set(f.id, { text, n });
      return n;
    }
    function publishSuite(file) {
      const strip = typeof StatusStrip !== "undefined" ? StatusStrip : null;
      if (!strip || !strip.setSuite) return;
      const m = file && !/\.cfg$/i.test(file.name) ? activeSuiteMembership(file.name) : null;
      if (!m || !m.member) {
        strip.setSuite(null);
        return;
      }
      const { cfg, index, count } = m;
      const elsewhere = ProjectSource.developmentFilesForCfg(Persist.listFiles(), cfg, projectFileText).filter((f) => f.id !== file.id).map((f) => ({ name: baseOf(f.name), holes: holesInFile(f) })).filter((x) => x.holes);
      strip.setSuite({ name: baseOf(cfg).replace(/\.cfg$/i, ""), index, count, elsewhere });
    }
    function updateRunButtonTooltip() {
      const file = activeFileRecord();
      publishSuite(file);
      const btn = document.getElementById("btn-load");
      if (!btn) return;
      if (file && /\.cfg$/i.test(file.name)) {
        setTip(btn, "Run suite");
      } else if (file && ProjectSource.isCalfPath(file.name)) {
        setTip(btn, "Check");
      } else if (file && moduleNameFor(file.id)) {
        const hasPrelude = !!(ProjectSource.buildPrelude && ProjectSource.buildPrelude(Persist.listFiles(), file.id, projectFileText));
        setTip(btn, hasPrelude ? "Run suite to here\nCtrl+click: run suite" : "Run\nCtrl+click: run suite");
      } else {
        setTip(btn, "Run");
      }
    }
    return {
      ensureProjectActiveCfgs,
      ensureActiveCfgForDir,
      activeCfgForDir,
      activeCfgsForDir,
      suiteMembersResolver,
      suiteLayoutForDir,
      owningActiveCfgForFile,
      reconcileActiveCfgsInDir,
      makeActiveCfgForFile,
      moduleNameFor,
      activeSuiteMembership,
      cfgHasDanglingEntry,
      explorerFileDiag,
      afterSuiteEdit,
      activeFileRecord,
      updateRunButtonTooltip
    };
  }

  // js/editor-src/project-paths.mjs
  function fileBase(name) {
    const s = String(name || "");
    return s.slice(s.lastIndexOf("/") + 1);
  }
  function isExtensionless(name) {
    return !fileBase(name).includes(".");
  }
  function isCfgPath(name) {
    return String(name || "").toLowerCase().endsWith(".cfg");
  }
  function isElfPath(name) {
    return String(name || "").toLowerCase().endsWith(".elf");
  }
  function isCalfPath(name) {
    return String(name || "").toLowerCase().endsWith(".calf");
  }
  function isBelPath(name) {
    const low = String(name || "").toLowerCase();
    if (isCfgPath(name) || isElfPath(name)) return false;
    if (low.endsWith(".bel")) return true;
    return isExtensionless(name);
  }
  function isSignaturePath(name) {
    return isBelPath(name) || isElfPath(name);
  }
  function isProjectSourcePath(name) {
    return isSignaturePath(name) || isCfgPath(name);
  }
  function isCfgEntryToken(text) {
    const t = String(text || "").trim();
    if (!t || t.charAt(0) === "%") return false;
    const low = t.toLowerCase();
    if (low.endsWith(".cfg") || low.endsWith(".elf") || low.endsWith(".bel")) return true;
    const base = t.includes("/") ? t.slice(t.lastIndexOf("/") + 1) : t;
    return !base.includes(".");
  }
  function isCfgSourceEntry(text) {
    return isCfgEntryToken(text) && !String(text || "").trim().toLowerCase().endsWith(".cfg");
  }

  // js/editor-src/semantic/development.mjs
  function dirOf(name) {
    const i = String(name || "").lastIndexOf("/");
    return i === -1 ? "" : name.slice(0, i);
  }
  function baseNoExt(name) {
    const s = String(name || "");
    const base = s.slice(s.lastIndexOf("/") + 1);
    const dot = base.lastIndexOf(".");
    return dot === -1 ? base : base.slice(0, dot);
  }
  function joinPath(dir, entry) {
    if (!dir) return entry;
    if (!entry) return dir;
    return `${dir}/${entry}`;
  }
  function parseCfg(text) {
    const out = [];
    for (const line of String(text || "").split("\n")) {
      const t = line.trim();
      if (!t || t.charAt(0) === "%") continue;
      out.push(t);
    }
    return out;
  }
  function cfgByDirFromFiles(files, getText) {
    const cfgByDir = {};
    for (const f of files) {
      const n = String(f.name || "");
      if (!n.toLowerCase().endsWith(".cfg")) continue;
      const dir = dirOf(n);
      const base = n.slice(n.lastIndexOf("/") + 1);
      if (!cfgByDir[dir]) cfgByDir[dir] = {};
      cfgByDir[dir][base] = String(getText(f.id) ?? "");
    }
    return cfgByDir;
  }
  function allSignaturePaths(files) {
    const out = [];
    for (const f of files) {
      const fn = String(f.name || "");
      if (isSignaturePath(fn)) out.push(fn);
    }
    return out;
  }
  function pathSetFrom(paths) {
    return Object.fromEntries(paths.map((p) => [p, true]));
  }
  function cfgHash(text) {
    let hash = 2166136261;
    const s = String(text || "");
    for (let i = 0; i < s.length; i += 1) {
      hash ^= s.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash.toString(16);
  }
  function resolveCfgOrder(cfgDir, cfgText, cfgByDir, pathSet, seenCfg) {
    seenCfg = seenCfg || /* @__PURE__ */ new Set();
    const key = `${cfgDir}\0${cfgHash(cfgText)}`;
    if (seenCfg.has(key)) return [];
    seenCfg.add(key);
    const ordered = [];
    const seen = /* @__PURE__ */ new Set();
    for (const entry of parseCfg(cfgText)) {
      const low = entry.toLowerCase();
      if (low.endsWith(".cfg")) {
        const slash = entry.lastIndexOf("/");
        const subDir = slash === -1 ? cfgDir : joinPath(cfgDir, entry.slice(0, slash));
        const subName = slash === -1 ? entry : entry.slice(slash + 1);
        const subMap = cfgByDir[subDir];
        if (subMap?.[subName]) {
          for (const p of resolveCfgOrder(subDir, subMap[subName], cfgByDir, pathSet, seenCfg)) {
            if (!seen.has(p)) {
              seen.add(p);
              ordered.push(p);
            }
          }
        }
      } else if (isCfgSourceEntry(entry)) {
        const full = joinPath(cfgDir, entry);
        if (pathSet[full] && !seen.has(full)) {
          seen.add(full);
          ordered.push(full);
        }
      }
    }
    return ordered;
  }
  function topLevelCfgPaths(files, getText) {
    const referenced = {};
    const cfgPaths = [];
    for (const f of files) {
      const n = String(f.name || "");
      if (!n.toLowerCase().endsWith(".cfg")) continue;
      cfgPaths.push(n);
      const cdir = dirOf(n);
      for (const entry of parseCfg(getText(f.id))) {
        if (entry.toLowerCase().endsWith(".cfg")) {
          referenced[joinPath(cdir, entry)] = true;
        }
      }
    }
    cfgPaths.sort();
    return cfgPaths.filter((p) => !referenced[p]);
  }
  function resolveActiveChain(files, cfgPath, getText) {
    if (!cfgPath) return [];
    const allSet = pathSetFrom(allSignaturePaths(files));
    const cfgByDir = cfgByDirFromFiles(files, getText);
    const dir = dirOf(cfgPath);
    const base = cfgPath.slice(cfgPath.lastIndexOf("/") + 1);
    const map = cfgByDir[dir];
    if (!map?.[base]) return [];
    return resolveCfgOrder(dir, map[base], cfgByDir, allSet, /* @__PURE__ */ new Set());
  }
  function owningCfgForFile(files, fileName, getText, preferredCfg = null) {
    const dir = dirOf(fileName);
    const cfgs = files.filter((f) => /\.cfg$/i.test(String(f.name || "")) && dirOf(f.name) === dir).map((f) => f.name);
    if (!cfgs.length) return null;
    const owning = cfgs.filter((cfg) => resolveActiveChain(files, cfg, getText).includes(fileName));
    if (!owning.length) return null;
    if (preferredCfg && owning.includes(preferredCfg)) return preferredCfg;
    return owning[0];
  }
  function bestCfgInDir(files, getText, dir) {
    const cfgByDir = cfgByDirFromFiles(files, getText);
    const map = cfgByDir[dir != null ? String(dir) : ""];
    if (!map) return null;
    const pathSet = pathSetFrom(allSignaturePaths(files).filter((p) => dirOf(p) === dir));
    let best = null;
    let bestCount = -1;
    for (const cfgName of Object.keys(map)) {
      const cfgPath = joinPath(dir, cfgName);
      const ord = resolveCfgOrder(dir, map[cfgName], cfgByDir, pathSet, /* @__PURE__ */ new Set());
      if (ord.length > bestCount || ord.length === bestCount && cfgPath < (best || "")) {
        bestCount = ord.length;
        best = cfgPath;
      }
    }
    return best;
  }
  function inferActiveCfgForDir(files, getText, dir) {
    return bestCfgInDir(files, getText, dir);
  }
  function inferActiveCfgByDir(files, getText) {
    const cfgByDir = cfgByDirFromFiles(files, getText);
    const out = {};
    for (const dir of Object.keys(cfgByDir)) {
      const best = bestCfgInDir(files, getText, dir);
      if (best) out[dir] = best;
    }
    return out;
  }
  function defaultActiveCfgForDir(dir) {
    const d = dir != null ? String(dir) : "";
    const g6 = typeof globalThis !== "undefined" ? globalThis : {};
    const P = g6.Persist;
    if (P && typeof P.getActiveCfgForDir === "function") {
      const path = P.getActiveCfgForDir(d);
      if (path) {
        if (typeof P.listFiles === "function") {
          const files = P.listFiles();
          if (files.some((f) => f.name === path)) return path;
        } else return path;
      }
    }
    if (P && typeof P.listFiles === "function" && typeof P.getFileText === "function") {
      return inferActiveCfgForDir(P.listFiles(), (id) => P.getFileText(id), d);
    }
    return null;
  }
  function activeCfgResolver(map) {
    const byDir = map || {};
    return (dir) => byDir[dir != null ? String(dir) : ""] || null;
  }
  function resolveActiveCfgForDir(options) {
    if (typeof options?.activeCfgForDir === "function") return options.activeCfgForDir;
    return defaultActiveCfgForDir;
  }
  function defaultActiveCfgsForDir(dir) {
    const d = dir != null ? String(dir) : "";
    const g6 = typeof globalThis !== "undefined" ? globalThis : {};
    const P = g6.Persist;
    if (P && typeof P.getActiveCfgsForDir === "function") {
      const list2 = P.getActiveCfgsForDir(d);
      if (list2?.length) {
        if (typeof P.listFiles === "function") {
          const names = new Set(P.listFiles().map((f) => f.name));
          const out = list2.filter((p) => names.has(p));
          if (out.length) return out;
        } else return list2.slice();
      }
    }
    const one = defaultActiveCfgForDir(d);
    return one ? [one] : [];
  }
  function resolveActiveCfgsForDir(options) {
    if (typeof options?.activeCfgsForDir === "function") return options.activeCfgsForDir;
    return defaultActiveCfgsForDir;
  }
  function resolveOwningActiveCfg(files, filePath, getText, activeCfgs) {
    if (!activeCfgs?.length) return null;
    const owning = activeCfgs.filter((cfg) => resolveActiveChain(files, cfg, getText).includes(filePath));
    return owning.length === 1 ? owning[0] : null;
  }
  function standaloneResult(active) {
    return {
      kind: "standalone",
      cfg: null,
      paths: active ? [active.name] : [],
      activeIndex: active ? 0 : -1,
      preludePaths: [],
      scopeKey: active ? `standalone:${active.name}` : "standalone:"
    };
  }
  function developmentForFile(files, activeId, getText, options = {}) {
    const activeCfgsForDir = resolveActiveCfgsForDir(options);
    const activeCfgForDir = resolveActiveCfgForDir(options);
    const active = files.find((f) => f.id === activeId);
    if (!active) {
      return {
        kind: "standalone",
        cfg: null,
        paths: [],
        activeIndex: -1,
        preludePaths: [],
        scopeKey: "standalone:"
      };
    }
    if (/\.cfg$/i.test(String(active.name))) {
      const paths2 = resolveActiveChain(files, active.name, getText);
      return {
        kind: "module",
        cfg: active.name,
        paths: paths2,
        activeIndex: -1,
        preludePaths: [],
        scopeKey: `module:${active.name}`
      };
    }
    if (!isSignaturePath(active.name)) {
      return {
        kind: "standalone",
        cfg: null,
        paths: [],
        activeIndex: -1,
        preludePaths: [],
        scopeKey: "standalone:"
      };
    }
    let cfgPath = resolveOwningActiveCfg(files, active.name, getText, activeCfgsForDir(dirOf(active.name)));
    if (!cfgPath) cfgPath = activeCfgForDir(dirOf(active.name));
    let paths = cfgPath ? resolveActiveChain(files, cfgPath, getText) : [];
    let activeIndex = paths.indexOf(active.name);
    if (activeIndex < 0) {
      cfgPath = owningCfgForFile(files, active.name, getText, cfgPath);
      if (!cfgPath) return standaloneResult(active);
      paths = resolveActiveChain(files, cfgPath, getText);
      activeIndex = paths.indexOf(active.name);
      if (activeIndex < 0) return standaloneResult(active);
    }
    return {
      kind: "module",
      cfg: cfgPath,
      paths,
      activeIndex,
      preludePaths: activeIndex > 0 ? paths.slice(0, activeIndex) : [],
      scopeKey: `module:${cfgPath}`
    };
  }
  function cfgPathForActive(files, activeId, getText, options = {}) {
    const dev = developmentForFile(files, activeId, getText, options);
    return dev.kind === "module" && dev.cfg ? dev.cfg : null;
  }
  function visibilityPaths(dev) {
    if (!dev || !dev.paths.length) return [];
    const active = dev.paths[dev.activeIndex >= 0 ? dev.activeIndex : dev.paths.length - 1];
    const out = [...dev.preludePaths];
    if (active && out.indexOf(active) === -1) out.push(active);
    return out;
  }
  function workspaceDevelopments(files, getText) {
    const sigPaths = allSignaturePaths(files);
    const cfgByDir = cfgByDirFromFiles(files, getText);
    const allSet = pathSetFrom(sigPaths);
    const developments = [];
    const covered = {};
    for (const cfgPath of topLevelCfgPaths(files, getText)) {
      const dir = dirOf(cfgPath);
      const base = cfgPath.slice(cfgPath.lastIndexOf("/") + 1);
      const map = cfgByDir[dir];
      if (!map?.[base]) continue;
      const ordered = resolveCfgOrder(dir, map[base], cfgByDir, allSet, /* @__PURE__ */ new Set());
      if (!ordered.length) continue;
      for (const p of ordered) covered[p] = true;
      developments.push({
        kind: "config",
        name: baseNoExt(cfgPath),
        cfg: cfgPath,
        paths: ordered
      });
    }
    for (const p of sigPaths) {
      if (covered[p]) continue;
      developments.push({ kind: "orphan", name: p, cfg: null, paths: [p] });
    }
    return developments;
  }
  function orderedDevelopmentPaths(files, activeId, getText, options = {}) {
    return developmentForFile(files, activeId, getText, options).paths;
  }
  function preludePathsFor(files, activeId, getText, options = {}) {
    return developmentForFile(files, activeId, getText, options).preludePaths;
  }
  function listDevelopmentMembers(files, activeId, getText, options = {}, liveActiveText = null) {
    const dev = developmentForFile(files, activeId, getText, options);
    const byName = new Map(files.map((f) => [f.name, f]));
    const members = [];
    for (const path of dev.paths) {
      const f = byName.get(path);
      if (!f) continue;
      const text = f.id === activeId && liveActiveText != null ? liveActiveText : String(getText(f.id) ?? "");
      members.push({ id: f.id, name: f.name, text });
    }
    if (!members.length) {
      const f = files.find((x) => x.id === activeId);
      if (f) {
        members.push({
          id: f.id,
          name: f.name,
          text: String(liveActiveText != null && f.id === activeId ? liveActiveText : getText(f.id) ?? "")
        });
      }
    }
    return { members, paths: dev.paths };
  }

  // js/workspace/project-source.mjs
  function concat(files) {
    const parts = [];
    const spans = [];
    let cursor = 1;
    for (const f of files) {
      const text = String(f.text != null ? f.text : "");
      const lineCount = text.split("\n").length;
      spans.push({
        id: f.id,
        name: f.name,
        startLine: cursor,
        endLine: cursor + lineCount - 1
      });
      parts.push(text);
      cursor += lineCount + 1;
    }
    return { code: parts.join("\n\n"), spans };
  }
  function mapLine(spans, line) {
    if (!spans || !isFinite(line)) return null;
    for (const s of spans) {
      if (line >= s.startLine && line <= s.endLine) {
        return { id: s.id, name: s.name, line: line - s.startLine + 1 };
      }
    }
    return null;
  }
  function remapLocations(text, spans) {
    if (!text || !spans || !spans.length) return text;
    let out = String(text);
    out = out.replace(
      /File\s+"([^"]*)"\s*,\s*line\s+(\d+)/g,
      (whole, _fname, line) => {
        const hit = mapLine(spans, +line);
        if (!hit) return whole;
        return `File "${hit.name}", line ${hit.line}`;
      }
    );
    out = out.replace(
      /([^\s:"]+)\.bel:(\d+)\.(\d+)(?:-(\d+)\.(\d+))?:/g,
      (whole, _fname, sl, sc, el, ec) => {
        const start = mapLine(spans, +sl);
        if (!start) return whole;
        let token = `${start.name}:${start.line}.${sc}`;
        if (el != null) {
          const end = mapLine(spans, +el);
          if (!end || end.id !== start.id) return whole;
          token += `-${end.line}.${ec}`;
        }
        return `${token}:`;
      }
    );
    out = out.replace(
      /(^|\n)(\s*)at line\s+(\d+),(\s*characters?\s+\d+(?:-\d+)?)/g,
      (whole, lead, ws, line, rest) => {
        const hit = mapLine(spans, +line);
        if (!hit) return whole;
        return `${lead}${ws}in ${hit.name}, at line ${hit.line},${rest}`;
      }
    );
    return out;
  }
  function pickCfgForDir(cfgByDir, dir, paths, activeName) {
    const map = cfgByDir[dir];
    if (!map) return null;
    const names = Object.keys(map);
    if (!names.length) return null;
    const pathSet = {};
    for (const p of paths) {
      if (dirOf(p) === dir) pathSet[p] = true;
    }
    if (activeName) {
      for (const name of names) {
        const ord = resolveCfgOrder(dir, map[name], cfgByDir, pathSet, /* @__PURE__ */ new Set());
        if (ord.indexOf(activeName) !== -1) return map[name];
      }
    }
    if (names.length === 1) return map[names[0]];
    let best = null;
    let bestCount = -1;
    for (const name of names) {
      const resolved = resolveCfgOrder(dir, map[name], cfgByDir, pathSet, /* @__PURE__ */ new Set());
      if (resolved.length > bestCount) {
        bestCount = resolved.length;
        best = map[name];
      }
    }
    return best;
  }
  function orderSignaturePaths(paths, cfgByDir) {
    cfgByDir = cfgByDir || {};
    const byDir = {};
    for (const p of paths) {
      const d = dirOf(p);
      if (!byDir[d]) byDir[d] = [];
      byDir[d].push(p);
    }
    const out = [];
    for (const dir of Object.keys(byDir).sort()) {
      const inDir = byDir[dir].slice().sort();
      const cfgText = pickCfgForDir(cfgByDir, dir, paths, null);
      if (cfgText) {
        const pathSet = Object.fromEntries(inDir.map((p) => [p, true]));
        const ordered = resolveCfgOrder(dir, cfgText, cfgByDir, pathSet, /* @__PURE__ */ new Set());
        const seen = {};
        for (const p of ordered) {
          if (!seen[p]) {
            seen[p] = true;
            out.push(p);
          }
        }
        for (const p of inDir) {
          if (!seen[p]) out.push(p);
        }
      } else {
        out.push(...inDir);
      }
    }
    return out;
  }
  function orderBelPaths(belPaths, cfgByDir) {
    cfgByDir = cfgByDir || {};
    const byDir = {};
    for (const p of belPaths) {
      const d = dirOf(p);
      if (!byDir[d]) byDir[d] = [];
      byDir[d].push(p);
    }
    const out = [];
    for (const dir of Object.keys(byDir).sort()) {
      const files = byDir[dir].slice().sort();
      const cfgText = pickCfgForDir(cfgByDir, dir, belPaths, null);
      if (cfgText) {
        const belSet = Object.fromEntries(files.map((p) => [p, true]));
        const ordered = resolveCfgOrder(dir, cfgText, cfgByDir, belSet, /* @__PURE__ */ new Set());
        const seen = Object.fromEntries(ordered.map((p) => [p, true]));
        out.push(...ordered);
        for (const p of files) {
          if (!seen[p]) out.push(p);
        }
      } else {
        out.push(...files);
      }
    }
    return out;
  }
  function developmentFilesFor(files, activeId, getText, options) {
    const ordered = orderedDevelopmentPaths(files, activeId, getText, options);
    const out = [];
    for (const name of ordered) {
      for (const f of files) {
        if (f.name === name) {
          out.push(f);
          break;
        }
      }
    }
    return out;
  }
  function orderedPathsForCfg(files, cfgPath, getText) {
    if (!cfgPath) return [];
    const dir = dirOf(cfgPath);
    const base = cfgPath.slice(cfgPath.lastIndexOf("/") + 1);
    const paths = [];
    for (const f of files) {
      const fn = String(f.name || "");
      if (dirOf(fn) === dir && isSignaturePath(fn)) paths.push(fn);
    }
    const cfgByDir = cfgByDirFromFiles(files, getText);
    const map = cfgByDir[dir];
    if (!map || !map[base]) return [];
    const pathSet = Object.fromEntries(paths.map((p) => [p, true]));
    return resolveCfgOrder(dir, map[base], cfgByDir, pathSet, /* @__PURE__ */ new Set());
  }
  function developmentFilesForCfg(files, cfgPath, getText) {
    const ordered = orderedPathsForCfg(files, cfgPath, getText);
    const out = [];
    for (const name of ordered) {
      for (const f of files) {
        if (f.name === name) {
          out.push(f);
          break;
        }
      }
    }
    return out;
  }
  function inferDefaultCfgPath(files, getText) {
    const cfgFiles = files.filter((f) => String(f.name || "").toLowerCase().endsWith(".cfg"));
    if (!cfgFiles.length) return null;
    const cfgByDir = cfgByDirFromFiles(files, getText);
    const sigPaths = allSignaturePaths(files);
    let best = null;
    let bestCount = -1;
    for (const cfg of cfgFiles) {
      const cfgPath = cfg.name;
      const dir = dirOf(cfgPath);
      const base = cfgPath.slice(cfgPath.lastIndexOf("/") + 1);
      const map = cfgByDir[dir];
      if (!map || !map[base]) continue;
      const pathSet = {};
      for (const p of sigPaths) {
        if (dirOf(p) === dir) pathSet[p] = true;
      }
      const ord = resolveCfgOrder(dir, map[base], cfgByDir, pathSet, /* @__PURE__ */ new Set());
      if (!best || ord.length > bestCount || ord.length === bestCount && cfgPath < best) {
        bestCount = ord.length;
        best = cfgPath;
      }
    }
    return best;
  }
  function preludeFilesFor(files, activeId, getText, options) {
    const paths = preludePathsFor(files, activeId, getText, options || {});
    if (!paths.length) return [];
    const out = [];
    for (const name of paths) {
      for (const f of files) {
        if (f.name === name) {
          out.push(f);
          break;
        }
      }
    }
    return out;
  }
  var GLOBAL_FILE_PRAGMA_LINE = /^\s*--(?:nostrengthen|coverage|warncoverage)\s*\.?\s*(?:%.*)?$/i;
  function peelGlobalFilePragmas(fileCode) {
    const text = String(fileCode != null ? fileCode : "");
    const lines = text.split("\n");
    let start = -1;
    if (lines[0] && GLOBAL_FILE_PRAGMA_LINE.test(lines[0])) start = 0;
    else if (lines[0] && lines[0].trim() === "" && lines[1] && GLOBAL_FILE_PRAGMA_LINE.test(lines[1])) start = 1;
    if (start < 0) {
      return { hoisted: "", rest: text, hoistLineCount: 0 };
    }
    const hoisted = [];
    let i = start;
    while (i < lines.length && GLOBAL_FILE_PRAGMA_LINE.test(lines[i])) {
      hoisted.push(lines[i]);
      i += 1;
    }
    while (i < lines.length && lines[i].trim() === "") i += 1;
    const hoistedText = hoisted.join("\n");
    return {
      hoisted: hoistedText,
      rest: lines.slice(i).join("\n"),
      hoistLineCount: hoistedText ? hoistedText.split("\n").length : 0
    };
  }
  function peelGlobalFilePragmasInPlace(fileCode) {
    const text = String(fileCode != null ? fileCode : "");
    const peeled = peelGlobalFilePragmas(text);
    if (!peeled.hoisted) return { hoisted: "", body: text };
    const lines = text.split("\n");
    let blanked = 0;
    for (let i = 0; i < lines.length && blanked < peeled.hoistLineCount; i += 1) {
      if (GLOBAL_FILE_PRAGMA_LINE.test(lines[i])) {
        lines[i] = "";
        blanked += 1;
      }
    }
    return { hoisted: peeled.hoisted, body: lines.join("\n") };
  }
  function joinCheckerParts(parts) {
    return parts.filter((p) => p != null && p !== "").join("\n\n");
  }
  function assembleCheckerCode(fileCode, prelude) {
    if (!prelude) {
      return { code: String(fileCode != null ? fileCode : ""), prelude: null };
    }
    const peeled = peelGlobalFilePragmasInPlace(fileCode);
    if (!peeled.hoisted) {
      return { code: joinCheckerParts([prelude.code, peeled.body]), prelude };
    }
    const hoistOffset = peeled.hoisted.split("\n").length + 1;
    const adjustedPrelude = {
      code: prelude.code,
      spans: prelude.spans.map((s) => ({
        id: s.id,
        name: s.name,
        startLine: s.startLine + hoistOffset,
        endLine: s.endLine + hoistOffset
      })),
      offsetLines: prelude.offsetLines + hoistOffset,
      names: prelude.names
    };
    return {
      code: joinCheckerParts([peeled.hoisted, prelude.code, peeled.body]),
      prelude: adjustedPrelude
    };
  }
  function assembleProjectCode(files) {
    const hoistedLines = [];
    const stripped = [];
    for (const f of files) {
      const peeled = peelGlobalFilePragmas(String(f.text != null ? f.text : ""));
      if (peeled.hoisted) {
        for (const line of peeled.hoisted.split("\n")) {
          if (line && hoistedLines.indexOf(line) === -1) hoistedLines.push(line);
        }
      }
      stripped.push({ id: f.id, name: f.name, text: peeled.rest });
    }
    const hoisted = hoistedLines.join("\n");
    const parts = [];
    const spans = [];
    let cursor = hoisted ? hoistedLines.length + 2 : 1;
    for (const s of stripped) {
      const text = String(s.text != null ? s.text : "");
      const lineCount = text.split("\n").length;
      spans.push({
        id: s.id,
        name: s.name,
        startLine: cursor,
        endLine: cursor + lineCount - 1
      });
      parts.push(text);
      cursor += lineCount + 1;
    }
    const body = parts.join("\n\n");
    return {
      code: hoisted ? joinCheckerParts([hoisted, body]) : body,
      spans
    };
  }
  function buildPrelude(files, activeId, getText, options) {
    const pre = preludeFilesFor(files, activeId, getText, options);
    if (!pre.length) return null;
    const parts = [];
    const spans = [];
    let cursor = 1;
    for (const f of pre) {
      const text = String(getText(f.id) != null ? getText(f.id) : "");
      const lineCount = text.split("\n").length;
      spans.push({ id: f.id, name: f.name, startLine: cursor, endLine: cursor + lineCount - 1 });
      parts.push(text);
      cursor += lineCount + 1;
    }
    const last = spans[spans.length - 1];
    return {
      code: parts.join("\n\n"),
      spans,
      offsetLines: last.endLine + 1
    };
  }
  function preludeFileAt(spans, line) {
    for (const s of spans) {
      if (line >= s.startLine && line <= s.endLine) {
        return { name: s.name, line: line - s.startLine + 1 };
      }
    }
    return null;
  }
  function messageAfter(text, index) {
    const lines = String(text).slice(index, index + 400).split("\n");
    for (const line of lines) {
      const t = line.trim().replace(/^(Error|Warning):\s*/i, "");
      if (t && !/^[-^~\s]+$/.test(t)) return t.slice(0, 160);
    }
    return "";
  }
  function shiftCheckerOutput(text, prelude) {
    if (!text || !prelude) return { text: text || "", preludeIssues: [] };
    const offset = prelude.offsetLines;
    const issues = [];
    const seen = /* @__PURE__ */ new Set();
    function noteIssue(hit, src, index) {
      const k = `${hit.name}:${hit.line}`;
      if (seen.has(k)) return;
      seen.add(k);
      issues.push({ name: hit.name, line: hit.line, message: messageAfter(src, index) });
    }
    let out = String(text);
    out = out.replace(/File\s+"([^"]*)"\s*,\s*line\s+(\d+)/g, (whole, fname, line, idx, src) => {
      const L = +line;
      if (L > offset) return `File "${fname}", line ${L - offset}`;
      const hit = preludeFileAt(prelude.spans, L);
      if (hit) noteIssue(hit, src, idx + whole.length);
      return `(project prelude ${hit ? hit.name : "?"} line ${hit ? hit.line : L})`;
    });
    out = out.replace(
      /([^\s:"]+)\.bel:(\d+)\.(\d+)(?:-(\d+)\.(\d+))?:/g,
      (whole, fname, sl, sc, el, ec, idx, src) => {
        const SL = +sl;
        if (SL > offset) {
          const EL = el != null ? +el - offset : null;
          if (el != null && EL < 1) return whole;
          return `${fname}.bel:${SL - offset}.${sc}${el != null ? `-${EL}.${ec}` : ""}:`;
        }
        const hit = preludeFileAt(prelude.spans, SL);
        if (hit) noteIssue(hit, src, idx + whole.length);
        return `(project prelude ${hit ? hit.name : "?"} line ${hit ? hit.line : SL})`;
      }
    );
    out = out.replace(
      /(^|\n)(\s*)at line\s+(\d+),(\s*characters?\s+\d+(?:-\d+)?)/g,
      (whole, lead, ws, line, rest, idx, src) => {
        const L = +line;
        if (L > offset) return `${lead}${ws}at line ${L - offset},${rest}`;
        const hit = preludeFileAt(prelude.spans, L);
        if (hit) noteIssue(hit, src, idx + whole.length);
        return `${lead}${ws}(project prelude ${hit ? hit.name : "?"} line ${hit ? hit.line : L})${rest.replace(/^\s*/, " ")}`;
      }
    );
    return { text: out, preludeIssues: issues };
  }
  function scanProjectText(files, query2, limit) {
    const cap = limit || 60;
    const q = String(query2 || "").toLowerCase();
    if (!q) return [];
    const out = [];
    for (const f of files) {
      const text = String(f.text != null ? f.text : "");
      const lines = text.split("\n");
      let offset = 0;
      for (let li = 0; li < lines.length; li += 1) {
        const lower = lines[li].toLowerCase();
        let k = lower.indexOf(q);
        while (k !== -1) {
          out.push({
            id: f.id,
            name: f.name,
            line: li + 1,
            col: k + 1,
            lineText: lines[li].trim(),
            from: offset + k,
            to: offset + k + q.length
          });
          if (out.length >= cap) return out;
          k = lower.indexOf(q, k + Math.max(1, q.length));
        }
        offset += lines[li].length + 1;
      }
    }
    return out;
  }
  function reorder(files, id, delta) {
    const idx = files.findIndex((f) => f.id === id);
    if (idx === -1) return files;
    const to = Math.max(0, Math.min(files.length - 1, idx + (delta || 0)));
    if (to === idx) return files;
    const next = files.slice();
    const entry = next.splice(idx, 1)[0];
    next.splice(to, 0, entry);
    return next;
  }
  var ProjectSource2 = {
    concat,
    mapLine,
    remapLocations,
    reorder,
    dirOf,
    joinPath,
    baseNoExt,
    fileBase,
    isExtensionless,
    isCfgPath,
    isElfPath,
    isBelPath,
    isCalfPath,
    isSignaturePath,
    isProjectSourcePath,
    isCfgEntryToken,
    isCfgSourceEntry,
    parseCfg,
    resolveCfgOrder,
    allSignaturePaths,
    orderBelPaths,
    orderSignaturePaths,
    pickCfgForDir,
    cfgByDirFromFiles,
    developmentForFile,
    resolveOwningActiveCfg,
    activeCfgResolver,
    defaultActiveCfgForDir,
    defaultActiveCfgsForDir,
    orderedDevelopmentPaths,
    visibilityPaths,
    listDevelopmentMembers,
    developmentFilesFor,
    orderedPathsForCfg,
    developmentFilesForCfg,
    cfgPathForActive,
    workspaceDevelopments,
    inferDefaultCfgPath,
    inferActiveCfgForDir,
    inferActiveCfgByDir,
    preludePathsFor,
    preludeFilesFor,
    buildPrelude,
    assembleCheckerCode,
    assembleProjectCode,
    peelGlobalFilePragmas,
    shiftCheckerOutput,
    scanProjectText
  };
  var g = typeof window !== "undefined" ? window : globalThis;
  g.ProjectSource = ProjectSource2;
  g.BelJarProjectSource = g.ProjectSource;

  // js/workspace/import-project.mjs
  var g2 = typeof window !== "undefined" ? window : globalThis;
  function relPathFromPickerFile(file, opts) {
    const rel = file.webkitRelativePath || file.name;
    const parts = rel.split("/");
    if (opts && opts.stripRoot && parts.length > 1) return parts.slice(1).join("/");
    return rel;
  }
  function projectEntriesFromRawEntries(rawEntries) {
    const belEntries = [];
    const elfEntries = [];
    const cfgEntries = [];
    const calfEntries = [];
    for (const entry of rawEntries) {
      if (ProjectSource2.isCfgPath(entry.name)) cfgEntries.push(entry);
      else if (ProjectSource2.isElfPath(entry.name)) elfEntries.push(entry);
      else if (ProjectSource2.isBelPath(entry.name)) belEntries.push(entry);
      else if (ProjectSource2.isCalfPath(entry.name)) calfEntries.push(entry);
    }
    const belPaths = belEntries.map((e) => e.name);
    const sigPaths = belPaths.concat(elfEntries.map((e) => e.name));
    const cfgByDir = {};
    for (const entry of cfgEntries) {
      const dir = ProjectSource2.dirOf(entry.name);
      const base = entry.name.slice(entry.name.lastIndexOf("/") + 1);
      if (!cfgByDir[dir]) cfgByDir[dir] = {};
      cfgByDir[dir][base] = entry.text;
    }
    const byPath = new Map([...belEntries, ...elfEntries, ...cfgEntries].map((e) => [e.name, e]));
    const orderedSig = typeof ProjectSource2.orderSignaturePaths === "function" ? ProjectSource2.orderSignaturePaths(sigPaths, cfgByDir) : sigPaths.slice().sort();
    const projectEntries = orderedSig.map((p) => byPath.get(p)).filter(Boolean);
    for (const cfg of cfgEntries) projectEntries.push(cfg);
    calfEntries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const calf of calfEntries) projectEntries.push(calf);
    return { projectEntries, belCount: belPaths.length, sigCount: sigPaths.length, calfCount: calfEntries.length };
  }
  async function projectEntriesFromPickerFiles(all, opts) {
    const rawEntries = [];
    for (const file of all) {
      if (!ProjectSource2.isProjectSourcePath(file.name) && !ProjectSource2.isCalfPath(file.name)) continue;
      rawEntries.push({ name: relPathFromPickerFile(file, opts), text: await file.text() });
    }
    return projectEntriesFromRawEntries(rawEntries);
  }
  function activeCfgByDirFor(projectEntries) {
    if (typeof ProjectSource2.inferActiveCfgByDir !== "function") return null;
    const tmpFiles = projectEntries.map((e, i) => ({ id: "tmp-" + i, name: e.name }));
    const tmpText = (id) => (projectEntries[Number(id.slice(4))] || {}).text || "";
    return ProjectSource2.inferActiveCfgByDir(tmpFiles, tmpText);
  }
  async function folderAsProject(all) {
    const { projectEntries, belCount, calfCount } = await projectEntriesFromPickerFiles(all, { stripRoot: true });
    if (!belCount && !calfCount) return null;
    const first = all[0];
    const name = first && first.webkitRelativePath ? first.webkitRelativePath.split("/")[0] : "Imported";
    const bel = projectEntries.filter((e) => ProjectSource2.isBelPath(e.name));
    const calf = projectEntries.filter((e) => ProjectSource2.isCalfPath(e.name));
    return {
      name,
      entries: projectEntries,
      activeCfgByDir: activeCfgByDirFor(projectEntries),
      firstBel: bel.length ? bel[0].name : calf.length ? calf[0].name : null
    };
  }
  function createImportedProject(plan) {
    const P = g2.Persist;
    const made = P.createProjectWithFiles(plan.name, plan.entries, {
      projectName: plan.name,
      activeCfgByDir: plan.activeCfgByDir || void 0
    });
    if (!made || !made.projectId) return null;
    const open = plan.activePath || plan.firstBel;
    if (open) {
      const created = P.listFiles().find((f) => f.name === open);
      if (created) P.setActiveFileId(created.id);
    }
    return made.projectId;
  }
  var ImportProject = {
    relPathFromPickerFile,
    projectEntriesFromRawEntries,
    projectEntriesFromPickerFiles,
    activeCfgByDirFor,
    folderAsProject,
    createImportedProject
  };
  g2.ImportProject = ImportProject;

  // js/app/app-upload-import.mjs
  function create5(deps) {
    var getEditor = deps.getEditor;
    var getPersist = deps.getPersist;
    var showToast = deps.showToast;
    var projectFileText = deps.projectFileText;
    var switchToFile = deps.switchToFile;
    var switchProjectAndReload = deps.switchProjectAndReload;
    var ensureEditorMatchesFileKind = deps.ensureEditorMatchesFileKind;
    var updateEditorEmptyState = deps.updateEditorEmptyState;
    var renderTabs = deps.renderTabs;
    var renderExplorerTree = deps.renderExplorerTree;
    var updateHeaderContext = deps.updateHeaderContext;
    var updateRunButtonTooltip = deps.updateRunButtonTooltip;
    var enterEmptyProjectView = deps.enterEmptyProjectView;
    var enterCanvasIdleView = deps.enterCanvasIdleView;
    var projectIsEmpty = deps.projectIsEmpty;
    var onCfgContentChange = deps.onCfgContentChange;
    var cfgTabLint = deps.cfgTabLint;
    const fileInputEl = document.createElement("input");
    fileInputEl.type = "file";
    fileInputEl.accept = ".bel,.calf";
    fileInputEl.style.display = "none";
    fileInputEl.multiple = true;
    document.body.appendChild(fileInputEl);
    fileInputEl.addEventListener("change", async () => {
      const files = Array.from(fileInputEl.files || []);
      fileInputEl.value = "";
      if (!getPersist()) return;
      const entries = [];
      for (const file of files) {
        entries.push({ name: file.name, text: await file.text() });
      }
      const result = await resolveAndApplyUpload(entries, { openTabs: true });
      if (result === null) return;
      if (result.replaced > 0 && result.added === 0) {
        showToast("Replaced existing file.", { kind: "success" });
      } else if (result.added > 0) {
        showToast(
          "Added " + result.added + " file" + (result.added === 1 ? "" : "s") + " to the project.",
          { kind: "success" }
        );
      }
    });
    async function exportLibraryAsNewProject(payload) {
      if (!getPersist() || !payload) return;
      const { projectEntries } = projectEntriesFromRawEntries(payload.entries || []);
      if (!projectEntries.length) {
        showToast("No files to export.", { kind: "warn" });
        return;
      }
      let projName = payload.defaultName || Persist.DEFAULT_PROJECT_NAME;
      projName = await NamePrompt.open({
        ariaLabel: "Export as new project",
        message: "New project",
        value: projName,
        normalize: NamePrompt.defaultNormalize,
        validate: (n) => n ? null : "Name is required.",
        confirmLabel: "Create"
      });
      if (projName === null) return;
      const activeCfgByDir = activeCfgByDirFor(projectEntries);
      let activePath = payload.activeRelPath || null;
      if (!activePath) {
        const orderedBel = projectEntries.filter((e) => ProjectSource.isBelPath(e.name)).map((e) => e.name);
        activePath = orderedBel[0] || projectEntries.find((e) => ProjectSource.isSignaturePath(e.name))?.name || projectEntries.find((e) => ProjectSource.isCfgPath(e.name))?.name || null;
      }
      switchProjectAndReload(() => {
        createImportedProject({ name: projName, entries: projectEntries, activeCfgByDir, activePath });
      });
    }
    function applyFileReplacement(id, text) {
      if (!id || text == null) return;
      const activeId = getPersist() ? getPersist().getCurrentFileId() : null;
      const registryActiveId = Persist.getActiveFileId();
      const isActive = !!(getEditor() && getPersist() && (id === activeId || id === registryActiveId));
      if (isActive && getPersist().cancelPendingSave) getPersist().cancelPendingSave();
      Persist.setFileText(id, text);
      if (!isActive) return;
      const stored = Persist.getFileText(id);
      if (stored == null) return;
      if (getPersist().replaceEditorText) getPersist().replaceEditorText(stored);
      if (getEditor().setValueNonUndoable) getEditor().setValueNonUndoable(stored);
      else getEditor().setValue(stored);
      ensureEditorMatchesFileKind();
      const file = Persist.getFileById(id);
      if (file && /\.cfg$/i.test(file.name) && typeof getEditor().refreshLint === "function") {
        getEditor().refreshLint();
      }
    }
    function deleteProjectFilesById(ids) {
      const unique = [...new Set(ids)];
      if (!unique.length) return;
      const currentId = getPersist() ? getPersist().getCurrentFileId() : Persist.getActiveFileId();
      if (currentId && unique.includes(currentId)) {
        const openIds = Persist.getOpenFileIds().filter((x) => !unique.includes(x));
        const files = Persist.listFiles();
        const fallback = openIds[0] || (files.find((f) => !unique.includes(f.id)) || {}).id;
        if (fallback) switchToFile(fallback);
      }
      for (const id of unique) {
        Persist.deleteFile(id);
        cfgTabLint.delete(id);
      }
      if (getPersist()) {
        const cur = getPersist().getCurrentFileId();
        if (cur && unique.includes(cur) && !Persist.getFileById(cur)) {
          const open = Persist.getOpenFileIds().find((openId) => Persist.getFileById(openId));
          if (open) switchToFile(open);
          else if (projectIsEmpty()) enterEmptyProjectView();
          else enterCanvasIdleView();
        }
      }
      if (projectIsEmpty()) enterEmptyProjectView();
    }
    function executeUploadPlan(plan, options) {
      if (!plan) return { added: 0, replaced: 0 };
      const H = typeof EditHistory !== "undefined" ? EditHistory : null;
      const run2 = () => executeUploadPlanInner(plan, options || {});
      if (H && typeof H.transact === "function") {
        const r = H.transact("file-batch", run2);
        return r.ok ? r.result || { added: 0, replaced: 0 } : { added: 0, replaced: 0 };
      }
      return run2();
    }
    function executeUploadPlanInner(plan, options) {
      let added = 0;
      let replaced = 0;
      let lastCreatedId = null;
      let switchedActiveId = null;
      for (const folder of plan.replaceFolder || []) {
        const deleteSet = new Set(folder.deleteIds || []);
        const reopenPaths = [];
        const activeId = getPersist() ? getPersist().getCurrentFileId() : Persist.getActiveFileId();
        const activePath = activeId ? (Persist.getFileById(activeId) || {}).name : null;
        for (const openId of Persist.getOpenFileIds()) {
          if (!deleteSet.has(openId)) continue;
          const f = Persist.getFileById(openId);
          if (f) reopenPaths.push(f.name);
        }
        deleteProjectFilesById(folder.deleteIds || []);
        for (const entry of folder.entries || []) {
          const id = Persist.createFile(entry.name);
          Persist.setFileText(id, entry.text);
          added += 1;
          lastCreatedId = id;
          if (options.openTabs) Persist.openFile(id);
          if (activePath && entry.name === activePath) switchedActiveId = id;
        }
        for (const path of reopenPaths) {
          const f = Persist.listFiles().find((x) => x.name === path);
          if (f) Persist.openFile(f.id);
        }
        replaced += 1;
      }
      for (const item of plan.replace || []) {
        applyFileReplacement(item.id, item.text);
        replaced += 1;
      }
      for (const entry of plan.create || []) {
        const id = Persist.createFile(entry.name);
        Persist.setFileText(id, entry.text);
        added += 1;
        lastCreatedId = id;
        if (options.openTabs) Persist.openFile(id);
      }
      if (switchedActiveId) switchToFile(switchedActiveId);
      else if (options.openTabs && lastCreatedId) switchToFile(lastCreatedId);
      else reloadActiveEditorFromPersist();
      updateEditorEmptyState();
      renderTabs();
      renderExplorerTree();
      updateHeaderContext();
      return { added, replaced };
    }
    async function resolveAndApplyUpload(entries, options) {
      if (!entries.length) return null;
      const existing = Persist.listFiles();
      const conflicts = NameConflicts.detectUploadConflicts(existing, entries, {
        folderBatchRoots: options.folderBatchRoots != null ? options.folderBatchRoots : []
      });
      let resolutions = [];
      if (conflicts.length) {
        resolutions = await ConflictDialog.resolveConflicts(conflicts);
        if (resolutions === null) return null;
      }
      const plan = NameConflicts.applyResolutions(existing, entries, conflicts, resolutions);
      if (!plan) return null;
      return executeUploadPlan(plan, options);
    }
    function reloadActiveEditorFromPersist() {
      if (!getPersist() || !getEditor()) return;
      const id = getPersist().getCurrentFileId();
      if (!id) return;
      const file = Persist.getFileById(id);
      if (!file) {
        const fallback = Persist.getOpenFileIds().find((openId) => Persist.getFileById(openId));
        if (fallback) switchToFile(fallback);
        else if (!projectIsEmpty()) enterCanvasIdleView();
        return;
      }
      const stored = Persist.getFileText(id);
      if (stored == null) return;
      const live = getEditor().getValue();
      if (live === stored) return;
      if (getPersist().cancelPendingSave) getPersist().cancelPendingSave();
      if (getPersist().replaceEditorText) getPersist().replaceEditorText(stored);
      if (getEditor().setValueNonUndoable) getEditor().setValueNonUndoable(stored);
      else getEditor().setValue(stored);
      ensureEditorMatchesFileKind();
      if (file && /\.cfg$/i.test(file.name) && typeof getEditor().refreshLint === "function") {
        getEditor().refreshLint();
      }
    }
    function syncCfgEditorsAfterRewrite(fileIds) {
      if (!fileIds || !fileIds.length) return;
      const activeId = getPersist() ? getPersist().getCurrentFileId() : Persist.getActiveFileId();
      let touchedActiveCfg = false;
      for (let i = 0; i < fileIds.length; i++) {
        const id = fileIds[i];
        const stored = Persist.getFileText(id);
        if (stored == null) continue;
        if (id === activeId && getEditor()) {
          const live = getEditor().getValue();
          if (live !== stored) {
            getEditor().setValue(stored);
            if (getPersist()) getPersist().scheduleEditorPersist(stored);
            touchedActiveCfg = true;
          }
        }
      }
      if (touchedActiveCfg) {
        ensureEditorMatchesFileKind();
        if (getEditor() && typeof getEditor().refreshLint === "function") getEditor().refreshLint();
        const activeFile = Persist.getFileById(activeId);
        if (activeFile && /\.cfg$/i.test(activeFile.name)) {
          onCfgContentChange(activeFile.name);
          return;
        }
      }
      renderExplorerTree();
      updateHeaderContext();
      updateRunButtonTooltip();
    }
    function applyMovePlan(plan) {
      if (!plan || !getPersist()) return;
      const H = typeof EditHistory !== "undefined" ? EditHistory : null;
      if (H && typeof H.transact === "function") {
        H.transact("file-move", () => applyMovePlanNow(plan), "Move files");
        return;
      }
      applyMovePlanNow(plan);
    }
    function applyMovePlanNow(plan) {
      const moves = [];
      const recordMove = (id, to) => {
        const f = Persist.getFileById(id);
        if (f) moves.push({ from: f.name, to });
        Persist.renameFile(id, to);
      };
      for (const folder of plan.replaceFolder || []) {
        deleteProjectFilesById(folder.deleteIds || []);
        for (const r of folder.renames || []) recordMove(r.id, r.to);
      }
      for (const rep of plan.replaces || []) {
        applyFileReplacement(rep.targetId, rep.text);
        deleteProjectFilesById([rep.deleteId]);
      }
      for (const r of plan.renames || []) recordMove(r.id, r.to);
      Persist.preserveEmptyFoldersAfterMoves(moves);
      reloadActiveEditorFromPersist();
      renderTabs();
      renderExplorerTree();
      updateHeaderContext();
    }
    async function resolveAndApplyMove(payload, dropTarget) {
      if (!getPersist()) return;
      const existing = Persist.listFiles();
      const empty = Persist.listEmptyFolders();
      const getText = projectFileText;
      const moves = NameConflicts.computeMoveTargets(existing, payload, dropTarget, getText);
      const emptyMoves = NameConflicts.computeEmptyFolderMoves(existing, payload, dropTarget, empty);
      if (!moves.length) {
        if (!emptyMoves.length) return;
        for (const m of emptyMoves) Persist.renameEmptyFolderPrefix(m.from, m.to);
        renderExplorerTree();
        updateHeaderContext();
        return;
      }
      let plan;
      {
        const conflicts = NameConflicts.detectMoveConflicts(existing, moves, {
          moveKind: payload.kind,
          folderPaths: payload.folderPaths
        });
        let resolutions = [];
        if (conflicts.length) {
          resolutions = await ConflictDialog.resolveConflicts(conflicts, { context: "move" });
          if (resolutions === null) return;
        }
        plan = NameConflicts.applyMoveResolutions(existing, moves, conflicts, resolutions);
      }
      if (!plan) return;
      applyMovePlan(plan);
      for (const m of emptyMoves) Persist.renameEmptyFolderPrefix(m.from, m.to);
      if (emptyMoves.length) renderExplorerTree();
    }
    const uploadFolderInputEl = document.createElement("input");
    uploadFolderInputEl.type = "file";
    uploadFolderInputEl.webkitdirectory = true;
    uploadFolderInputEl.style.display = "none";
    document.body.appendChild(uploadFolderInputEl);
    uploadFolderInputEl.addEventListener("change", async () => {
      const all = Array.from(uploadFolderInputEl.files || []);
      uploadFolderInputEl.value = "";
      if (!getPersist()) return;
      const { projectEntries, belCount, calfCount } = await projectEntriesFromPickerFiles(all);
      if (!belCount && !calfCount) {
        showToast("No .bel or .calf files in that folder.", { kind: "warn" });
        return;
      }
      const result = await resolveAndApplyUpload(projectEntries, {
        openTabs: false,
        folderBatchRoots: typeof NameConflicts.uploadFolderBatchRoots === "function" ? NameConflicts.uploadFolderBatchRoots(projectEntries) : []
      });
      if (result === null) return;
      const nAdded = result.added;
      if (nAdded > 0) {
        showToast(
          "Added " + nAdded + " file" + (nAdded === 1 ? "" : "s") + " to the project.",
          { kind: "success" }
        );
      } else if (result.replaced > 0) {
        showToast("Updated existing project files.", { kind: "success" });
      }
    });
    const folderInputEl = document.createElement("input");
    folderInputEl.type = "file";
    folderInputEl.webkitdirectory = true;
    folderInputEl.style.display = "none";
    document.body.appendChild(folderInputEl);
    folderInputEl.addEventListener("change", async () => {
      const all = Array.from(folderInputEl.files || []);
      folderInputEl.value = "";
      if (!getPersist()) return;
      const plan = await folderAsProject(all);
      if (!plan) {
        showToast("No .bel or .calf files in that folder.", { kind: "warn" });
        return;
      }
      switchProjectAndReload(() => {
        createImportedProject(plan);
      });
    });
    function baseName(path) {
      const s = String(path || "");
      const i = s.lastIndexOf("/");
      return i === -1 ? s : s.slice(i + 1);
    }
    function relativeUnderPrefix(fullPath, prefix) {
      const path = String(fullPath || "");
      const root = String(prefix || "");
      if (!root) return path;
      if (path === root) return "";
      if (path.indexOf(root + "/") === 0) return path.slice(root.length + 1);
      return path;
    }
    function downloadFileById(fileId) {
      if (!fileId) return;
      const file = Persist.getFileById(fileId);
      if (!file) return;
      const text = typeof projectFileText === "function" ? projectFileText(fileId) : Persist.getFileText(fileId) || "";
      DownloadZip.downloadTextFile(text, baseName(file.name) || "download.bel");
    }
    function downloadCurrentFile() {
      const id = Persist.getActiveFileId && Persist.getActiveFileId();
      if (id) downloadFileById(id);
    }
    function downloadProject() {
      const files = Persist.listFiles() || [];
      if (!files.length) return false;
      const text = (id) => typeof projectFileText === "function" ? projectFileText(id) : Persist.getFileText(id) || "";
      const archive = DownloadZip.projectArchive(
        Persist.getProjectName(),
        files.map((f) => ({ path: f.name, text: text(f.id) })),
        Persist.listEmptyFolders ? Persist.listEmptyFolders() : []
      );
      DownloadZip.downloadZip(archive.entries, archive.fileName);
      return true;
    }
    function downloadFolder(folderPath) {
      if (!folderPath) return;
      const allFiles = Persist.listFiles() || [];
      const under = NameConflicts.filesUnderPrefix(allFiles, folderPath);
      const emptyFolders = Persist.listEmptyFolders ? Persist.listEmptyFolders() : [];
      const emptyUnder = NameConflicts.emptyFoldersUnderPrefix(emptyFolders, folderPath);
      const dirSet = /* @__PURE__ */ new Set();
      const entries = [];
      const enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
      for (let i = 0; i < under.length; i++) {
        const file = under[i];
        const rel = relativeUnderPrefix(file.name, folderPath);
        if (!rel) continue;
        const text = typeof projectFileText === "function" ? projectFileText(file.id) : Persist.getFileText(file.id) || "";
        entries.push({
          path: rel,
          data: enc ? enc.encode(text) : text
        });
        const parts = rel.split("/");
        for (let d = 1; d < parts.length; d++) {
          dirSet.add(parts.slice(0, d).join("/"));
        }
      }
      for (let j = 0; j < emptyUnder.length; j++) {
        const relDir = relativeUnderPrefix(emptyUnder[j], folderPath);
        if (relDir) dirSet.add(relDir);
      }
      dirSet.forEach((dirPath) => {
        const coveredByFile = entries.some((e) => e.path.indexOf(dirPath + "/") === 0);
        if (!coveredByFile) entries.push({ path: dirPath + "/", directory: true });
      });
      entries.sort((a, b) => String(a.path).localeCompare(String(b.path)));
      DownloadZip.downloadZip(entries, (baseName(folderPath) || "folder") + ".zip");
    }
    function suiteStem(cfgPath) {
      return String(baseName(cfgPath) || "suite").replace(/\.cfg$/i, "") || "suite";
    }
    function suiteMemberPaths(cfgPath, cfgText) {
      const PS = ProjectSource;
      if (!PS || typeof PS.parseCfg !== "function") return [];
      const dir = PS.dirOf(cfgPath);
      const out = [];
      const seen = /* @__PURE__ */ new Set();
      const entries = PS.parseCfg(cfgText);
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (typeof PS.isCfgEntryToken === "function" && !PS.isCfgEntryToken(entry)) continue;
        const full = dir ? dir + "/" + entry : entry;
        if (seen.has(full)) continue;
        seen.add(full);
        out.push({ entry, full });
      }
      return out;
    }
    function suiteDownloadState(cfgFileId) {
      if (!cfgFileId) {
        return { ok: false, reason: "Suite unavailable." };
      }
      const cfgFile = Persist.getFileById(cfgFileId);
      if (!cfgFile || !/\.cfg$/i.test(String(cfgFile.name))) {
        return { ok: false, reason: "Not a suite .cfg file." };
      }
      const allFiles = Persist.listFiles() || [];
      const byName = new Map(allFiles.map((f) => [f.name, f]));
      const cfgText = typeof projectFileText === "function" ? projectFileText(cfgFileId) : Persist.getFileText(cfgFileId) || "";
      if (typeof ExplorerSuiteLayout.cfgHasDanglingEntry === "function") {
        if (ExplorerSuiteLayout.cfgHasDanglingEntry(allFiles, cfgFile.name, projectFileText)) {
          return { ok: false, reason: "A listed suite file is missing from the project." };
        }
      } else {
        const members2 = suiteMemberPaths(cfgFile.name, cfgText);
        for (let i = 0; i < members2.length; i++) {
          if (!byName.has(members2[i].full)) {
            return { ok: false, reason: "A listed suite file is missing from the project." };
          }
        }
      }
      const stem = suiteStem(cfgFile.name);
      const members = suiteMemberPaths(cfgFile.name, cfgText);
      const pack = [];
      const enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
      pack.push({
        path: stem + "/" + baseName(cfgFile.name),
        data: enc ? enc.encode(cfgText) : cfgText
      });
      for (let j = 0; j < members.length; j++) {
        const mem = members[j];
        const file = byName.get(mem.full);
        if (!file) continue;
        const text = typeof projectFileText === "function" ? projectFileText(file.id) : Persist.getFileText(file.id) || "";
        pack.push({
          path: stem + "/" + mem.entry.replace(/\\/g, "/"),
          data: enc ? enc.encode(text) : text
        });
      }
      return { ok: true, zipName: stem + ".zip", entries: pack };
    }
    function downloadSuite(cfgFileId) {
      const state = suiteDownloadState(cfgFileId);
      if (!state.ok) return;
      DownloadZip.downloadZip(state.entries, state.zipName);
    }
    return {
      fileInputEl,
      relPathFromPickerFile,
      projectEntriesFromRawEntries,
      projectEntriesFromPickerFiles,
      exportLibraryAsNewProject,
      applyFileReplacement,
      deleteProjectFilesById,
      executeUploadPlan,
      resolveAndApplyUpload,
      reloadActiveEditorFromPersist,
      syncCfgEditorsAfterRewrite,
      applyMovePlan,
      resolveAndApplyMove,
      uploadFolderInputEl,
      folderInputEl,
      downloadCurrentFile,
      downloadProject,
      downloadFileById,
      downloadFolder,
      downloadSuite,
      suiteDownloadState
    };
  }

  // js/app/app-file-lifecycle.mjs
  function create6(deps) {
    var getEditor = deps.getEditor;
    var setEditor = deps.setEditor;
    var getPersist = deps.getPersist;
    var mountEditorFor = deps.mountEditorFor;
    var ensurePersistForFile = deps.ensurePersistForFile;
    var syncEditorCmTheme = deps.syncEditorCmTheme;
    var updateEditorEmptyState = deps.updateEditorEmptyState;
    var renderTabs = deps.renderTabs;
    var renderExplorerTree = deps.renderExplorerTree;
    var updateHeaderContext = deps.updateHeaderContext;
    var updateRunButtonTooltip = deps.updateRunButtonTooltip;
    var notifyActiveEditorView = deps.notifyActiveEditorView;
    var refreshInspector = deps.refreshInspector;
    var refreshExplorerActiveAndDiags = deps.refreshExplorerActiveAndDiags;
    var scheduleTabLintStyles = deps.scheduleTabLintStyles;
    var liveFileLint = deps.liveFileLint;
    var rememberCfgLint = deps.rememberCfgLint;
    var cfgTabLint = deps.cfgTabLint;
    var lintKeptByTab = deps.lintKeptByTab;
    var ensureActiveCfgForDir = deps.ensureActiveCfgForDir;
    var showToast = deps.showToast;
    var projectIsEmpty = deps.projectIsEmpty;
    var enterCanvasIdleView = deps.enterCanvasIdleView;
    var enterEmptyProjectView = deps.enterEmptyProjectView;
    var deleteProjectFilesById = deps.deleteProjectFilesById;
    var getExplorerController = deps.getExplorerController;
    var syncCfgEditorsAfterRewrite = deps.syncCfgEditorsAfterRewrite;
    var refPeekRestore = null;
    function resolveLineOffset(line) {
      var ed = getEditor();
      var view = ed && typeof ed.getView === "function" ? ed.getView() : null;
      var doc = view && view.state ? view.state.doc : null;
      if (!doc || !doc.lines || !Number.isFinite(line)) return null;
      var n = Math.min(Math.max(1, Math.floor(line)), doc.lines);
      return doc.line(n).from;
    }
    function withResolvedOffset(jumpAt) {
      if (!jumpAt || jumpAt.from != null) return jumpAt;
      var at = resolveLineOffset(jumpAt.line);
      if (at == null) return jumpAt;
      return Object.assign({}, jumpAt, { from: at, to: at });
    }
    function applyEditorJump(jumpAt) {
      if (!getEditor() || !jumpAt) return false;
      jumpAt = withResolvedOffset(jumpAt);
      if (jumpAt.from == null) return false;
      if (typeof getEditor().jumpToReference === "function" && jumpAt.name) {
        return getEditor().jumpToReference(jumpAt, jumpAt.name);
      }
      if (typeof getEditor().jumpToRange === "function") {
        return getEditor().jumpToRange(jumpAt);
      }
      return false;
    }
    function switchToFile(id, openOpts) {
      if (!id) return;
      ensurePersistForFile(id);
      if (!getPersist()) return;
      if (!getEditor()) {
        Persist.openFile(id);
        Persist.setActiveFileId(id);
        const curId = getPersist().getCurrentFileId();
        const snapshot2 = curId === id ? getPersist().getInitialCheckpoint() : getPersist().switchFile(id);
        setEditor(mountEditorFor(snapshot2, openOpts));
        syncEditorCmTheme();
        if (typeof BelugaClient !== "undefined" && BelugaClient.noteEditorChange) {
          BelugaClient.noteEditorChange(getEditor() ? getEditor().getValue() : "");
        }
        updateEditorEmptyState();
        if (getEditor()) getEditor().focus();
        renderTabs();
        renderExplorerTree();
        updateHeaderContext();
        updateRunButtonTooltip();
        notifyActiveEditorView();
        refreshInspector();
        return;
      }
      const keepSelection = openOpts && openOpts.keepSelection;
      const shouldClearSelection = !keepSelection && !(getExplorerController() && getExplorerController().shouldKeepSelectionOnOpen && getExplorerController().shouldKeepSelectionOnOpen());
      const peekAt = openOpts && openOpts.peekAt;
      const jumpAt = openOpts && openOpts.jumpAt;
      const initialLocal = openOpts && openOpts.initialLocal;
      Persist.openFile(id);
      const editorDocId = typeof getEditor().getDocumentId === "function" ? getEditor().getDocumentId() : null;
      const persistId = getPersist().getCurrentFileId();
      if (id === persistId && editorDocId === id) {
        Persist.setActiveFileId(id);
        renderTabs();
        if (peekAt && getEditor() && typeof getEditor().peekRange === "function") getEditor().peekRange(peekAt);
        else if (jumpAt) applyEditorJump(jumpAt);
        else if (initialLocal != null && getEditor() && typeof getEditor().applyViewport === "function") {
          getEditor().applyViewport(initialLocal);
        } else if (shouldClearSelection && getExplorerController() && getExplorerController().clearSelection) {
          getExplorerController().clearSelection();
        }
        refreshExplorerActiveAndDiags();
        notifyActiveEditorView();
        return;
      }
      {
        const file = Persist.getFileById(id);
        if (file) ensureActiveCfgForDir(ProjectSource.dirOf(file.name));
      }
      const leavingId = getPersist().getCurrentFileId();
      const leavingFile = Persist.getFileById(leavingId);
      const snap = liveFileLint();
      const lintItems = getEditor() && typeof getEditor().getLintTooltipItems === "function" ? getEditor().getLintTooltipItems() : null;
      if (snap && leavingFile && lintKeptByTab(leavingFile.name)) {
        rememberCfgLint(leavingId, { ...snap, items: lintItems });
      }
      WorkspaceState.flushWorkspace();
      if (getEditor() && typeof getEditor().cancelRename === "function") getEditor().cancelRename();
      const snapshot = getPersist().switchFile(id);
      Persist.setActiveFileId(id);
      getEditor().destroy();
      setEditor(mountEditorFor(snapshot, {
        jumpAt,
        initialLocal: initialLocal != null ? initialLocal : snapshot ? snapshot.editor.local : null
      }));
      syncEditorCmTheme();
      if (typeof BelugaClient !== "undefined" && BelugaClient.noteEditorChange) {
        BelugaClient.noteEditorChange(getEditor() ? getEditor().getValue() : "");
      }
      if (getEditor()) getEditor().focus();
      renderTabs();
      if (shouldClearSelection && getExplorerController() && getExplorerController().clearSelection) {
        getExplorerController().clearSelection();
      }
      refreshExplorerActiveAndDiags();
      updateHeaderContext();
      updateRunButtonTooltip();
      scheduleTabLintStyles();
      notifyActiveEditorView();
      refreshInspector();
      requestAnimationFrame(() => {
        if (peekAt) {
          if (getEditor() && typeof getEditor().peekRange === "function") getEditor().peekRange(peekAt);
        } else if (jumpAt) {
          if (!applyEditorJump(jumpAt) && getEditor() && typeof getEditor().restoreViewport === "function") {
            getEditor().restoreViewport();
          }
        }
      });
    }
    window.belJarSwitchToFileForHistory = function(id) {
      switchToFile(id);
    };
    function resyncEditorAfterHistory() {
      if (!getPersist()) return false;
      const mounted2 = getEditor() && typeof getEditor().getDocumentId === "function" ? getEditor().getDocumentId() : null;
      const mountedIsGone = !!mounted2 && !Persist.getFileById(mounted2);
      if (projectIsEmpty()) {
        if (mounted2 || getEditor()) enterEmptyProjectView();
        return true;
      }
      let target = Persist.getActiveFileId();
      if (!target || !Persist.getFileById(target)) {
        target = Persist.getOpenFileIds().find((id) => Persist.getFileById(id)) || (Persist.listFiles()[0] || {}).id || null;
      }
      if (!target) {
        enterCanvasIdleView();
        return true;
      }
      if (!mountedIsGone && mounted2 === target && getPersist().getCurrentFileId() === target) {
        return false;
      }
      switchToFile(target);
      return true;
    }
    window.addEventListener("beljar:edit-history-applied", function() {
      resyncEditorAfterHistory();
      renderTabs();
      if (typeof renderExplorerTree === "function") renderExplorerTree();
      refreshExplorerActiveAndDiags();
      updateHeaderContext();
    });
    window.addEventListener("beljar:project-tree-changed", function() {
      if (!getPersist() || !getEditor()) return;
      const mounted2 = typeof getEditor().getDocumentId === "function" ? getEditor().getDocumentId() : null;
      if (!mounted2 || Persist.getFileById(mounted2)) return;
      resyncEditorAfterHistory();
    });
    window.addEventListener("beljar:project-tree-changed", function(ev) {
      if (!ev || !ev.detail || ev.detail.kind !== "external") return;
      renderTabs();
      updateHeaderContext();
    });
    function captureRefPeekRestore() {
      if (!getEditor() || !getPersist()) return null;
      const local = typeof getEditor().getViewport === "function" ? getEditor().getViewport() : getPersist().getEditorLocal();
      return { fileId: getPersist().getCurrentFileId(), local };
    }
    function beginRefPeekSession() {
      if (!refPeekRestore) refPeekRestore = captureRefPeekRestore();
    }
    function endRefPeekSession() {
      const snap = refPeekRestore;
      refPeekRestore = null;
      if (!snap || !getPersist()) return;
      const currentId = getPersist().getCurrentFileId();
      if (currentId === snap.fileId) {
        if (getEditor() && typeof getEditor().applyViewport === "function") {
          getEditor().applyViewport(snap.local);
        }
        return;
      }
      switchToFile(snap.fileId, { initialLocal: snap.local, keepSelection: true });
    }
    function peekFileAt(fileId, opts) {
      if (!getPersist() || !fileId || opts.from == null) return;
      opts = opts || {};
      beginRefPeekSession();
      const peekAt = {
        from: opts.from,
        to: opts.to,
        line: opts.line,
        col: opts.col,
        name: opts.name
      };
      const currentId = getPersist().getCurrentFileId();
      if (currentId === fileId) {
        if (getEditor() && typeof getEditor().peekRange === "function") getEditor().peekRange(peekAt);
        return;
      }
      switchToFile(fileId, { peekAt, keepSelection: true });
    }
    function openFileAt(fileId, from, to, opts) {
      opts = opts || {};
      if (from == null && !Number.isFinite(opts.line)) return;
      if (typeof BelEditor !== "undefined" && typeof BelEditor.logJumpRequest === "function") {
        BelEditor.logJumpRequest({
          fileId,
          from,
          to,
          line: opts.line,
          col: opts.col,
          phase: "openFileAt"
        });
      } else {
        console.warn("[bel-jar:jump] openFileAt (BelEditor.logJumpRequest missing)", { fileId, from, to });
      }
      const jumpAt = {
        from,
        to: to != null ? to : from,
        line: opts.line,
        col: opts.col,
        name: opts.name
      };
      const editorDocId = getEditor() && typeof getEditor().getDocumentId === "function" ? getEditor().getDocumentId() : getPersist() ? getPersist().getCurrentFileId() : null;
      const needSwitch = editorDocId !== fileId;
      if (needSwitch) {
        switchToFile(fileId, { jumpAt });
        return;
      }
      if (!getEditor()) return;
      const at = withResolvedOffset(jumpAt);
      if (at.from == null) return;
      if (typeof getEditor().jumpToReference === "function" && opts.name) {
        getEditor().jumpToReference(at, opts.name);
      } else if (typeof getEditor().jumpToRange === "function") {
        getEditor().jumpToRange(at);
        if (typeof BelEditor !== "undefined" && typeof BelEditor.logJumpResult === "function" && typeof getEditor().getView === "function") {
          const v = getEditor().getView();
          if (v) requestAnimationFrame(() => BelEditor.logJumpResult(v, at));
        }
      } else if (typeof getEditor().scheduleJumpToRange === "function") {
        getEditor().scheduleJumpToRange(at);
      }
      notifyActiveEditorView();
    }
    window.addEventListener("beljar:open-file-at", (ev) => {
      const d = ev.detail || {};
      if (d.fileId) {
        refPeekRestore = null;
        openFileAt(d.fileId, d.from, d.to, d);
      }
    });
    window.addEventListener("beljar:peek-file-at", (ev) => {
      const d = ev.detail || {};
      if (d.fileId) peekFileAt(d.fileId, d);
    });
    window.addEventListener("beljar:end-ref-peek", () => {
      endRefPeekSession();
    });
    window.addEventListener("beljar:cfg-rewritten", (ev) => {
      const ids = ev && ev.detail && ev.detail.fileIds;
      syncCfgEditorsAfterRewrite(ids);
    });
    async function newFile(name) {
      var baseName = name;
      if (!baseName) {
        var def = "untitled.bel";
        var stemEnd = 8;
        {
          def = ExplorerInlineName.suggestDefaultFileName("", Persist.listFiles());
          var dot = def.lastIndexOf(".");
          stemEnd = dot > 0 ? dot : def.length;
        }
        baseName = await NamePrompt.open({
          ariaLabel: "New file",
          message: "New file",
          value: def,
          selection: { start: 0, end: stemEnd },
          mono: true,
          normalize: NamePrompt.normalizeBelFileName,
          validate: function(n) {
            if (!n) return "Name is required.";
            if (NameConflicts.nameConflict(Persist.listFiles(), n)) {
              return "A file with that name already exists in this folder.";
            }
            return null;
          },
          confirmLabel: "Create"
        });
      }
      if (!baseName) return;
      if (NameConflicts.nameConflict(Persist.listFiles(), baseName)) {
        showToast("A file with that name already exists in this folder.", { kind: "warn" });
        return;
      }
      const id = Persist.createFile(baseName);
      switchToFile(id);
    }
    function closeFile(id) {
      const openIds = Persist.getOpenFileIds();
      if (!openIds.includes(id)) return;
      if (openIds.length <= 1) {
        Persist.closeOpenFile(id);
        enterCanvasIdleView();
        return;
      }
      if (getPersist() && getPersist().getCurrentFileId() === id) {
        const idx = openIds.indexOf(id);
        const neighborId = openIds[idx - 1] || openIds[idx + 1];
        if (neighborId) switchToFile(neighborId);
      }
      Persist.closeOpenFile(id);
      renderTabs();
    }
    function deleteFileInteractive(id) {
      deleteFilesInteractive([id]);
    }
    async function deleteFilesInteractive(ids) {
      const unique = [...new Set((ids || []).filter(Boolean))];
      if (!unique.length) return;
      const files = Persist.listFiles();
      const names = unique.map((id) => Persist.getFileById(id)).filter(Boolean).map((f) => f.name);
      if (!names.length) return;
      const deletingAll = unique.length >= files.length;
      const confirmOpts = unique.length === 1 ? {
        subject: names[0],
        message: "Remove this file from the project?",
        ariaLabel: "Delete file"
      } : deletingAll ? {
        message: "Remove every file from the project?",
        ariaLabel: "Delete all files"
      } : {
        message: "Remove " + unique.length + " files from the project?",
        ariaLabel: "Delete files"
      };
      if (!await ConfirmDialog.confirm(confirmOpts)) return;
      const H = typeof EditHistory !== "undefined" ? EditHistory : null;
      const performDelete = function() {
        if (getPersist() && unique.includes(getPersist().getCurrentFileId())) {
          const fallback = Persist.getOpenFileIds().find((x) => !unique.includes(x)) || (files.find((f) => !unique.includes(f.id)) || {}).id;
          if (fallback) switchToFile(fallback);
        }
        for (const id of unique) {
          Persist.deleteFile(id);
          cfgTabLint.delete(id);
        }
        if (getExplorerController() && getExplorerController().clearSelection) getExplorerController().clearSelection();
        if (projectIsEmpty()) {
          enterEmptyProjectView();
          return;
        }
        renderTabs();
        renderExplorerTree();
        updateHeaderContext();
      };
      if (H && typeof H.transact === "function") H.transact("file-delete", performDelete);
      else performDelete();
    }
    function closeTabsForFiles(ids) {
      const unique = [...new Set((ids || []).filter(Boolean))];
      const openIds = Persist.getOpenFileIds();
      const targets = unique.filter((id) => openIds.includes(id));
      if (!targets.length) return;
      if (targets.length >= openIds.length) {
        for (const id of targets) Persist.closeOpenFile(id);
        enterCanvasIdleView();
        return;
      }
      for (const id of targets) closeFile(id);
    }
    function selectionDeleteFileIds(fileIds, folderPaths) {
      const ids = new Set(fileIds || []);
      for (const folderPath of folderPaths || []) {
        for (const file of filesUnderFolder(folderPath)) ids.add(file.id);
      }
      return [...ids];
    }
    function selectionDeleteDisabled(fileIds, folderPaths) {
      return !selectionDeleteFileIds(fileIds, folderPaths).length;
    }
    function deleteSelectionInteractive(fileIds, folderPaths) {
      deleteFilesInteractive(selectionDeleteFileIds(fileIds, folderPaths));
      if (folderPaths && folderPaths.length) {
        for (const folderPath of folderPaths) {
          Persist.pruneEmptyFoldersUnder(folderPath);
        }
        renderExplorerTree();
      }
    }
    function filesUnderFolder(folderPath) {
      const allFiles = Persist.listFiles();
      {
        return NameConflicts.filesUnderPrefix(allFiles, folderPath);
      }
      return allFiles.filter(
        (f) => f.name === folderPath || f.name.startsWith(folderPath + "/")
      );
    }
    async function deleteFolderInteractive(folderPath) {
      const IL = ExplorerInlineName;
      const label = IL ? IL.lastSegment(folderPath) : folderPath;
      const allFiles = Persist.listFiles();
      const under = filesUnderFolder(folderPath);
      const emptyUnder = Persist.listEmptyFolders().filter(
        (p) => p === folderPath || p.startsWith(folderPath + "/")
      );
      if (!under.length && !emptyUnder.length) return;
      const deletingAll = under.length >= allFiles.length && allFiles.length > 0;
      const confirmOpts = under.length ? {
        subject: label,
        message: deletingAll ? "Remove this folder and all " + under.length + " file" + (under.length === 1 ? "" : "s") + "?" : "Remove this folder and " + under.length + " file" + (under.length === 1 ? "" : "s") + " inside it?",
        ariaLabel: "Delete folder"
      } : {
        subject: label,
        message: "Remove this empty folder?",
        ariaLabel: "Delete folder"
      };
      if (!await ConfirmDialog.confirm(confirmOpts)) return;
      deleteProjectFilesById(under.map((f) => f.id));
      Persist.pruneEmptyFoldersUnder(folderPath);
      if (projectIsEmpty()) {
        enterEmptyProjectView();
        return;
      }
      renderTabs();
      renderExplorerTree();
      updateHeaderContext();
    }
    return {
      applyEditorJump,
      switchToFile,
      captureRefPeekRestore,
      beginRefPeekSession,
      endRefPeekSession,
      peekFileAt,
      openFileAt,
      newFile,
      closeFile,
      deleteFileInteractive,
      deleteFilesInteractive,
      closeTabsForFiles,
      selectionDeleteFileIds,
      selectionDeleteDisabled,
      deleteSelectionInteractive,
      filesUnderFolder,
      deleteFolderInteractive
    };
  }

  // js/app/app-explorer-bootstrap.mjs
  var projectTreeListenerBound = false;
  function create7(deps) {
    var getEditor = deps.getEditor;
    var getPersist = deps.getPersist;
    var projectFileText = deps.projectFileText;
    var showToast = deps.showToast;
    var setTip = deps.setTip;
    var explorerPanelEl = deps.explorerPanelEl;
    var libraryPanelEl = deps.libraryPanelEl;
    var inspectorPanelEl = deps.inspectorPanelEl;
    var inspectorProjectEmptyEl = deps.inspectorProjectEmptyEl;
    var renderTabs = deps.renderTabs;
    var updateHeaderContext = deps.updateHeaderContext;
    var updateRunButtonTooltip = deps.updateRunButtonTooltip;
    var reloadActiveEditorFromPersist = deps.reloadActiveEditorFromPersist;
    var switchToFile = deps.switchToFile;
    var ensureEditorMatchesFileKind = deps.ensureEditorMatchesFileKind;
    var activeCfgForDir = deps.activeCfgForDir;
    var activeCfgsForDir = deps.activeCfgsForDir;
    var suiteLayoutForDir = deps.suiteLayoutForDir;
    var explorerFileDiag = deps.explorerFileDiag;
    var bindExplorerDiagTip = deps.bindExplorerDiagTip;
    var makeActiveCfgForFile = deps.makeActiveCfgForFile;
    var fileContextItems = deps.fileContextItems;
    var explorerSelectionContextItems = deps.explorerSelectionContextItems;
    var explorerFolderContextItems = deps.explorerFolderContextItems;
    var backgroundRunItems = deps.backgroundRunItems;
    var resolveAndApplyMove = deps.resolveAndApplyMove;
    var afterSuiteEdit = deps.afterSuiteEdit;
    var executeUploadPlan = deps.executeUploadPlan;
    var exportLibraryAsNewProject = deps.exportLibraryAsNewProject;
    var projectTreeEmpty = deps.projectTreeEmpty;
    var updateInspectorProjectEmpty = deps.updateInspectorProjectEmpty;
    var getWorkspaceBootPending = deps.getWorkspaceBootPending;
    var restoreWorkspaceForFile = deps.restoreWorkspaceForFile;
    var explorerController = null;
    var explorerSearchController = null;
    var libraryController = null;
    function renameFolderPrefix(from, to) {
      if (!from || from === to) return;
      const H = typeof EditHistory !== "undefined" ? EditHistory : null;
      const run2 = () => {
        const files = Persist.listFiles();
        const moves = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          if (f.name !== from && !f.name.startsWith(from + "/")) continue;
          const rel = f.name === from ? "" : f.name.slice(from.length + 1);
          const newPath = to ? rel ? to + "/" + rel : to : rel;
          if (newPath !== f.name) {
            moves.push({ from: f.name, to: newPath });
            Persist.renameFile(f.id, newPath);
          }
        }
        Persist.preserveEmptyFoldersAfterMoves(moves);
        Persist.renameEmptyFolderPrefix(from, to);
      };
      if (H && typeof H.transact === "function") H.transact("file-rename", run2, "Rename " + from);
      else run2();
      reloadActiveEditorFromPersist();
      renderTabs();
      updateHeaderContext();
    }
    function handleExplorerInlineCancel(session) {
      if (!session || session.mode !== "create") return;
      if (session.kind === "file") {
        Persist.deleteFile(session.fileId);
        renderTabs();
        updateHeaderContext();
      } else if (session.kind === "folder") {
        Persist.removeEmptyFolder(session.folderPath);
      }
    }
    function handleExplorerInlineCommit(session, rawName) {
      const IL = ExplorerInlineName;
      if (!IL) return false;
      const files = Persist.listFiles();
      const empty = Persist.listEmptyFolders();
      if (session.kind === "file") {
        const file = Persist.getFileById(session.fileId);
        if (!file) return false;
        const parentDir = session.mode === "rename" ? ProjectSource.dirOf(file.name) : session.parentDir;
        const result = IL.validateFileCommit(
          rawName,
          parentDir,
          files,
          session.fileId
        );
        if (!result.ok) {
          showToast(result.error, { kind: "warn" });
          return false;
        }
        if (result.fullPath !== file.name) {
          const H = typeof EditHistory !== "undefined" ? EditHistory : null;
          const doRename = () => Persist.renameFile(session.fileId, result.fullPath);
          if (H && typeof H.transact === "function") {
            H.transact("file-rename", doRename, "Rename to " + IL.lastSegment(result.fullPath));
          } else {
            doRename();
          }
          if (session.fileId === Persist.getActiveFileId()) {
            ensureEditorMatchesFileKind();
          }
        }
        if (session.mode === "create") switchToFile(session.fileId);
        else {
          renderTabs();
          updateHeaderContext();
        }
        return true;
      }
      if (session.kind === "folder") {
        const parentDir = session.mode === "rename" ? IL.parentDir(session.folderPath) : session.parentDir;
        const result = IL.validateFolderCommit(
          rawName,
          parentDir,
          files,
          empty,
          session.folderPath
        );
        if (!result.ok) {
          showToast(result.error, { kind: "warn" });
          return false;
        }
        if (session.mode === "create") {
          if (result.fullPath !== session.folderPath) {
            Persist.removeEmptyFolder(session.folderPath);
            Persist.addEmptyFolder(result.fullPath);
          }
        } else if (result.fullPath !== session.folderPath) {
          renameFolderPrefix(session.folderPath, result.fullPath);
        }
        return true;
      }
      return false;
    }
    function startExplorerCreateFile(parentDir) {
      ensureExplorer();
      if (!explorerController) return;
      const IL = ExplorerInlineName;
      const files = Persist.listFiles();
      const fullPath = IL.suggestDefaultFileName(parentDir, files);
      const id = Persist.createFile(fullPath);
      explorerController.beginInlineName({
        kind: "file",
        mode: "create",
        parentDir,
        fileId: id,
        folderPath: null,
        displayName: IL.lastSegment(fullPath),
        originalPath: fullPath
      });
    }
    function startExplorerCreateFolder(parentDir) {
      ensureExplorer();
      if (!explorerController) return;
      const IL = ExplorerInlineName;
      const files = Persist.listFiles();
      const empty = Persist.listEmptyFolders();
      const fullPath = IL.suggestDefaultFolderName(parentDir, files, empty);
      Persist.addEmptyFolder(fullPath);
      explorerController.beginInlineName({
        kind: "folder",
        mode: "create",
        parentDir,
        folderPath: fullPath,
        displayName: IL.lastSegment(fullPath),
        originalPath: fullPath
      });
    }
    function explorerCreateMenuItems(parentDir) {
      return [
        { label: "New file", onSelect: () => startExplorerCreateFile(parentDir) },
        { label: "New folder", onSelect: () => startExplorerCreateFolder(parentDir) },
        { type: "separator" }
      ];
    }
    function renameFolderInteractive(folderPath) {
      ensureExplorer();
      if (!explorerController) return;
      const IL = ExplorerInlineName;
      explorerController.beginInlineName({
        kind: "folder",
        mode: "rename",
        parentDir: IL.parentDir(folderPath),
        folderPath,
        displayName: IL.lastSegment(folderPath),
        originalPath: folderPath
      });
    }
    function ensureExplorer() {
      if (explorerController) return;
      const treeEl = explorerPanelEl && explorerPanelEl.querySelector(".explorer-tree");
      if (!treeEl) return;
      explorerController = Explorer.init({
        container: treeEl,
        listFiles: () => Persist.listFiles(),
        listEmptyFolders: () => Persist.listEmptyFolders(),
        getActiveId: () => {
          const open = Persist.getOpenFileIds();
          if (!open.length) return null;
          const cur = getPersist() ? getPersist().getCurrentFileId() : null;
          if (cur && open.includes(cur)) return cur;
          const active = Persist.getActiveFileId();
          if (active && open.includes(active)) return active;
          return open[open.length - 1] || null;
        },
        getActiveCfgForDir: activeCfgForDir,
        getActiveCfgsForDir: activeCfgsForDir,
        getSuiteLayoutForDir: suiteLayoutForDir,
        getFileDiag: explorerFileDiag,
        bindFileDiagTip: bindExplorerDiagTip,
        getProjectName: () => Persist.getProjectName(),
        applyTip: (el, tip) => setTip(el, tip, { ariaLabel: false }),
        getFileContextItems: (fileId) => fileContextItems(fileId),
        getSelectionContextItems: (selection) => explorerSelectionContextItems(selection),
        getFolderContextItems: (folderPath) => explorerFolderContextItems(folderPath),
        getBackgroundContextItems: () => backgroundRunItems(),
        onOpenFile: (id, openOpts) => switchToFile(id, openOpts),
        onMakeActiveCfg: makeActiveCfgForFile,
        onRefresh: updateRunButtonTooltip,
        onInlineCommit: handleExplorerInlineCommit,
        onInlineCancel: handleExplorerInlineCancel,
        canDrop: (payload, target) => {
          return NameConflicts.canDropMove(
            payload,
            target,
            Persist.listFiles(),
            Persist.listEmptyFolders()
          );
        },
        onDrop: (payload, target) => {
          resolveAndApplyMove(payload, target);
        }
      });
      ensureExplorerSearch();
    }
    function ensureExplorerSearch() {
      if (explorerSearchController) return;
      if (!explorerPanelEl) return;
      const wrap = explorerPanelEl.querySelector("#explorer-search-wrap");
      const input = explorerPanelEl.querySelector("#explorer-search-input");
      const ac = explorerPanelEl.querySelector("#explorer-search-ac");
      if (!wrap || !input || !ac) return;
      explorerSearchController = ExplorerSearch.init({
        wrap,
        input,
        ac,
        header: wrap.closest(".panel-header"),
        listFiles: () => Persist.listFiles(),
        getFileText: projectFileText,
        onOpenFile: (id) => switchToFile(id)
      });
    }
    function ensureLibrary() {
      if (libraryController) return;
      const treeEl = libraryPanelEl && libraryPanelEl.querySelector(".library-tree");
      const searchEl = document.getElementById("library-search");
      if (!treeEl) return;
      libraryController = Library.init({
        container: treeEl,
        searchEl,
        showToast,
        afterSuiteEdit,
        applyUploadPlan: (plan) => executeUploadPlan(plan, { openTabs: false }),
        // A file or folder of a record on its own (docs/LIBRARY.md §5): beside the open file, into a suite, into the open file.
        getActiveFileId: () => getPersist() ? getPersist().getCurrentFileId() : Persist.getActiveFileId(),
        getEditor: () => getEditor(),
        activeCfgsForDir: (dir) => activeCfgsForDir(dir),
        onProjectChanged: ({ modifiedActive } = {}) => {
          renderTabs();
          renderExplorerTree();
          updateHeaderContext();
          if (modifiedActive) reloadActiveEditorFromPersist();
        },
        onExportAsNewProject: (payload) => {
          exportLibraryAsNewProject(payload);
        }
      });
    }
    function renderExplorerTree() {
      ensureExplorer();
      if (explorerController) explorerController.refresh();
      else updateRunButtonTooltip();
    }
    if (!projectTreeListenerBound && typeof window !== "undefined") {
      projectTreeListenerBound = true;
      window.addEventListener("beljar:project-tree-changed", function() {
        renderExplorerTree();
      });
    }
    function refreshExplorerActiveAndDiags() {
      ensureExplorer();
      if (explorerController?.refreshActiveAndDiags) explorerController.refreshActiveAndDiags();
      else if (explorerController?.refreshDiags) explorerController.refreshDiags();
    }
    function refreshInspector(detail) {
      if (projectTreeEmpty()) {
        updateInspectorProjectEmpty();
        return;
      }
      if (inspectorProjectEmptyEl) inspectorProjectEmptyEl.hidden = true;
      const body = inspectorPanelEl?.querySelector(".inspector-body");
      if (body) body.hidden = false;
      requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("beljar:inspector-refresh", { detail: detail || {} })));
    }
    function notifyActiveEditorView() {
      if (!getEditor() || typeof getEditor().getView !== "function") return;
      const view = getEditor().getView();
      if (!view?.dom?.isConnected) return;
      window.dispatchEvent(new CustomEvent("beljar:active-editor-view", { detail: { view } }));
      const fileId = getPersist() ? getPersist().getCurrentFileId() : Persist.getActiveFileId();
      if (!getWorkspaceBootPending()) {
        requestAnimationFrame(() => restoreWorkspaceForFile(fileId));
      }
    }
    return {
      renameFolderPrefix,
      handleExplorerInlineCancel,
      handleExplorerInlineCommit,
      startExplorerCreateFile,
      startExplorerCreateFolder,
      explorerCreateMenuItems,
      renameFolderInteractive,
      ensureExplorer,
      ensureExplorerSearch,
      ensureLibrary,
      renderExplorerTree,
      refreshExplorerActiveAndDiags,
      refreshInspector,
      notifyActiveEditorView,
      getExplorerController: function() {
        return explorerController;
      },
      getLibraryController: function() {
        return libraryController;
      }
    };
  }

  // js/ui/menu-trigger.mjs
  var g3 = typeof window !== "undefined" ? window : globalThis;
  function wireMenuTrigger(btn, menuOpts) {
    if (!btn) return;
    let suppressNextClick = false;
    function setOpen(open) {
      btn.classList.toggle("is-active", open);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    }
    function quietTooltip() {
      if (!g3.Tooltips) return;
      g3.Tooltips.suppressAnchor(btn);
      g3.Tooltips.hide();
    }
    function runMenuInteraction() {
      const Menu2 = g3.Menu;
      if (!Menu2) return;
      if (Menu2.isOpen() && Menu2.rootAnchor() === btn) {
        Menu2.closeAll();
        return;
      }
      const items = typeof menuOpts.items === "function" ? menuOpts.items() : menuOpts.items;
      Menu2.open({
        anchor: btn,
        side: menuOpts.side,
        align: menuOpts.align,
        // ⛔ A button in the top bar drops its menu from the bar's bottom edge, the
        // same for every one of them (`--header-menu-gap`, css/tokens.css). The
        // menu bar's own items (Project, Edit, Tools) open flush under themselves,
        // as a menu bar's do (Dean tried both, 2026-10-06).
        dropFrom: btn.closest(".header-menu") ? null : btn.closest("body > header") || null,
        items,
        onClose: () => setOpen(false)
      });
      setOpen(true);
    }
    btn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      suppressNextClick = true;
      quietTooltip();
      runMenuInteraction();
    });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      quietTooltip();
      runMenuInteraction();
    });
  }
  g3.MenuTrigger = { wire: wireMenuTrigger };

  // js/app/app-menus.mjs
  function create8(deps) {
    var getEditor = deps.getEditor;
    var getPersist = deps.getPersist;
    var newProject = deps.newProject;
    var newFile = deps.newFile;
    var buildSwitchProjectSubmenu = deps.buildSwitchProjectSubmenu;
    var buildDeleteProjectSubmenu = deps.buildDeleteProjectSubmenu;
    var normalizeProjectRenameName = deps.normalizeProjectRenameName;
    var validateProjectRenameName = deps.validateProjectRenameName;
    var applyProjectRename = deps.applyProjectRename;
    var fileInputEl = deps.fileInputEl;
    var uploadFolderInputEl = deps.uploadFolderInputEl;
    var folderInputEl = deps.folderInputEl;
    var downloadCurrentFile = deps.downloadCurrentFile;
    var downloadProject = deps.downloadProject;
    var downloadFileById = deps.downloadFileById;
    var downloadFolder = deps.downloadFolder;
    var downloadSuite = deps.downloadSuite;
    var suiteDownloadState = deps.suiteDownloadState;
    var exportCurrentManuscript = deps.exportCurrentManuscript;
    var deleteFileInteractive = deps.deleteFileInteractive;
    var closeFile = deps.closeFile;
    var closeTabsForFiles = deps.closeTabsForFiles;
    var selectionDeleteFileIds = deps.selectionDeleteFileIds;
    var selectionDeleteDisabled = deps.selectionDeleteDisabled;
    var deleteSelectionInteractive = deps.deleteSelectionInteractive;
    var deleteFolderInteractive = deps.deleteFolderInteractive;
    var renameFolderInteractive = deps.renameFolderInteractive;
    var explorerCreateMenuItems = deps.explorerCreateMenuItems;
    var makeActiveCfgForFile = deps.makeActiveCfgForFile;
    var moduleNameFor = deps.moduleNameFor;
    var activeSuiteMembership = deps.activeSuiteMembership;
    var activeCfgsForDir = deps.activeCfgsForDir;
    var afterSuiteEdit = deps.afterSuiteEdit;
    var renderTabs = deps.renderTabs;
    var showToast = deps.showToast;
    var ensureExplorer = deps.ensureExplorer;
    var getExplorerController = deps.getExplorerController;
    var editorTabsEl = deps.editorTabsEl;
    var projectFileText = deps.projectFileText;
    function signatureFileCount() {
      const files = Persist.listFiles() || [];
      return files.filter((f) => ProjectSource.isSignaturePath(String(f.name || ""))).length;
    }
    function buildProjectMenuItems() {
      const currentId = getPersist() ? getPersist().getCurrentFileId() : null;
      const currentFile = currentId ? Persist.getFileById(currentId) : null;
      const switchSubmenu = buildSwitchProjectSubmenu();
      const deleteSubmenu = buildDeleteProjectSubmenu();
      return [
        {
          label: "New project",
          onSelect: () => newProject()
        },
        ...switchSubmenu ? [{ label: "Switch project", submenu: switchSubmenu }] : [],
        {
          label: "Rename project\u2026",
          onSelect: async () => {
            const cur = Persist.getProjectName();
            const next = await NamePrompt.open({
              ariaLabel: "Rename project",
              message: "Rename project",
              value: cur,
              normalize: normalizeProjectRenameName,
              validate: validateProjectRenameName,
              confirmLabel: "Save"
            });
            if (!next) return;
            applyProjectRename(next);
          }
        },
        ...deleteSubmenu ? [{ label: "Delete project", submenu: deleteSubmenu }] : [],
        { type: "separator" },
        {
          label: "New file",
          onSelect: () => newFile()
        },
        {
          label: "Upload file",
          onSelect: () => fileInputEl.click()
        },
        {
          label: "Upload folder",
          onSelect: () => uploadFolderInputEl.click()
        },
        {
          label: "Import folder as new project",
          onSelect: () => folderInputEl.click()
        },
        { type: "separator" },
        {
          label: "Download project",
          disabled: !(Persist.listFiles() || []).length,
          onSelect: downloadProject
        },
        // Signed in only: the versions are the cloud's.
        ...window.VersionHistory && window.VersionHistory.available() ? [{ label: "Version history", onSelect: () => window.VersionHistory.open() }] : [],
        // Wherever there is a server to keep links; signed out, the window says sign in.
        ...window.ShareWindow && window.ShareWindow.available() ? [{ label: "Share\u2026", onSelect: () => window.ShareWindow.open() }] : [],
        // Publishing (docs/MARKETPLACE.md §3), beside it.
        ...window.PublishWindow && window.PublishWindow.available() ? [{ label: "Publish\u2026", onSelect: () => window.PublishWindow.open() }] : [],
        {
          label: 'Download "' + (currentFile ? currentFile.name : "file") + '"',
          onSelect: downloadCurrentFile
        },
        { type: "separator" },
        {
          label: "Rename file\u2026",
          disabled: !currentFile,
          onSelect: () => {
            if (currentId) renameFileInteractive(currentId);
          }
        },
        {
          label: "Delete file\u2026",
          disabled: !currentFile,
          onSelect: () => {
            if (currentId) deleteFileInteractive(currentId);
          }
        },
        { type: "separator" },
        {
          label: "Run project",
          disabled: signatureFileCount() <= 1,
          onSelect: () => {
            if (BelugaRun.runProject) {
              BelugaRun.runProject();
            }
          }
        }
      ];
    }
    function renameFileInteractive(id) {
      const file = Persist.getFileById(id);
      if (!file) return;
      ensureExplorer();
      if (!getExplorerController()) return;
      const IL = ExplorerInlineName;
      getExplorerController().beginInlineName({
        kind: "file",
        mode: "rename",
        parentDir: ProjectSource.dirOf(file.name),
        fileId: id,
        displayName: IL.lastSegment(file.name),
        originalPath: file.name
      });
    }
    function explorerSelectionContextItems(selection) {
      const fileIds = selection && selection.fileIds ? selection.fileIds : [];
      const folderPaths = selection && selection.folderPaths ? selection.folderPaths : [];
      const total = fileIds.length + folderPaths.length;
      if (total <= 1) {
        if (fileIds.length === 1) return fileContextItems(fileIds[0]);
        if (folderPaths.length === 1) return explorerFolderContextItems(folderPaths[0]);
        return null;
      }
      const items = [];
      const deleteCount = selectionDeleteFileIds(fileIds, folderPaths).length;
      if (deleteCount > 0) {
        items.push({
          label: deleteCount === 1 ? "Delete file\u2026" : `Delete ${deleteCount} files\u2026`,
          disabled: selectionDeleteDisabled(fileIds, folderPaths),
          onSelect: () => deleteSelectionInteractive(fileIds, folderPaths)
        });
      }
      const openIds = Persist.getOpenFileIds();
      const openSelected = fileIds.filter((id) => openIds.includes(id));
      if (openSelected.length) {
        items.push({
          label: openSelected.length === 1 ? "Close tab" : `Close ${openSelected.length} tabs`,
          onSelect: () => closeTabsForFiles(openSelected)
        });
      }
      return items;
    }
    function fileContextItems(fileId, opts) {
      const fromTab = !!(opts && opts.fromTab);
      const files = Persist.listFiles();
      const file = files.find((f) => f.id === fileId);
      if (!file) return [];
      const parentDir = ProjectSource.dirOf(file.name);
      const manage = [
        { label: "Rename\u2026", onSelect: () => renameFileInteractive(fileId) },
        {
          label: "Download",
          onSelect: () => downloadFileById(fileId)
        }
      ];
      if (file.name.toLowerCase().endsWith(".cfg")) {
        const suiteState = typeof suiteDownloadState === "function" ? suiteDownloadState(fileId) : { ok: false, reason: "Suite download unavailable." };
        manage.push({
          label: "Download suite",
          disabled: !suiteState.ok,
          tooltip: suiteState.ok ? void 0 : suiteState.reason || "A listed suite file is missing from the project.",
          onSelect: () => downloadSuite(fileId)
        });
      }
      const run2 = [];
      const suiteEdit = [];
      const low = file.name.toLowerCase();
      const Run = BelugaRun;
      if (low.endsWith(".cfg")) {
        if (Persist.getActiveCfgsForDir(ProjectSource.dirOf(file.name)).includes(file.name)) {
          run2.push({
            label: "Deactivate suite",
            onSelect: () => {
              makeActiveCfgForFile(file.name);
              renderTabs();
            }
          });
        } else {
          run2.push({
            label: "Make active suite",
            onSelect: () => {
              makeActiveCfgForFile(file.name);
              renderTabs();
            }
          });
        }
        if (Run && Run.runModuleCfg) {
          run2.push({ label: "Run suite", onSelect: () => Run.runModuleCfg(file.name) });
        }
      } else if (Run && ProjectSource.isSignaturePath(file.name)) {
        run2.push({ label: "Run file", onSelect: () => Run.runFile(fileId) });
        const moduleName = moduleNameFor(fileId);
        const { cfg, member, index, count } = activeSuiteMembership(file.name);
        if (moduleName) {
          if (member && index > 0) {
            run2.push({ label: "Run suite to here", onSelect: () => Run.runToHere(fileId) });
          }
          run2.push({ label: "Run suite", onSelect: () => Run.runModule(fileId) });
        }
        const dir = ProjectSource.dirOf(file.name);
        if (cfg && member) {
          if (index > 0) {
            suiteEdit.push({ label: "Move up in suite", onSelect: () => {
              Persist.moveEntryInCfg(cfg, file.name, -1);
              afterSuiteEdit(dir, cfg);
            } });
          }
          if (index < count - 1) {
            suiteEdit.push({ label: "Move down in suite", onSelect: () => {
              Persist.moveEntryInCfg(cfg, file.name, 1);
              afterSuiteEdit(dir, cfg);
            } });
          }
          suiteEdit.push({ label: "Remove from suite", onSelect: () => {
            Persist.removeEntryFromCfg(cfg, file.name);
            afterSuiteEdit(dir, cfg);
          } });
        } else {
          const activeCfgs = activeCfgsForDir(dir);
          if (activeCfgs.length === 1) {
            suiteEdit.push({ label: "Add to active suite", onSelect: () => {
              Persist.addEntryToCfg(activeCfgs[0], file.name);
              afterSuiteEdit(dir, activeCfgs[0]);
            } });
          } else {
            for (const c of activeCfgs) {
              const base = c.slice(c.lastIndexOf("/") + 1);
              suiteEdit.push({ label: "Add to " + base, onSelect: () => {
                Persist.addEntryToCfg(c, file.name);
                afterSuiteEdit(dir, c);
              } });
            }
          }
        }
      }
      const openIds = Persist.getOpenFileIds();
      const tabIdx = openIds.indexOf(fileId);
      const tabsToRight = tabIdx >= 0 ? openIds.slice(tabIdx + 1) : [];
      const destroy = [
        {
          label: "Close tab",
          disabled: tabIdx === -1,
          onSelect: () => closeFile(fileId)
        }
      ];
      if (fromTab) {
        const otherTabs = openIds.filter((id) => id !== fileId);
        destroy.push({
          label: "Close other tabs",
          disabled: otherTabs.length === 0,
          onSelect: () => closeTabsForFiles(otherTabs)
        });
        destroy.push({
          label: "Close all to the right",
          disabled: tabsToRight.length === 0,
          onSelect: () => closeTabsForFiles(tabsToRight)
        });
      }
      destroy.push({
        label: "Delete file\u2026",
        onSelect: () => deleteFileInteractive(fileId)
      });
      const blocks = fromTab ? [manage] : [explorerCreateMenuItems(parentDir), manage];
      if (run2.length) blocks.push(run2);
      if (suiteEdit.length) blocks.push(suiteEdit);
      blocks.push(destroy);
      const out = [];
      for (let i = 0; i < blocks.length; i++) {
        const body = [];
        for (let j = 0; j < blocks[i].length; j++) {
          const item = blocks[i][j];
          if (item.type === "separator") continue;
          body.push(item);
        }
        if (!body.length) continue;
        if (out.length) out.push({ type: "separator" });
        for (let k = 0; k < body.length; k++) out.push(body[k]);
      }
      return out;
    }
    function explorerFolderContextItems(folderPath) {
      const create11 = explorerCreateMenuItems(folderPath);
      const rename = [
        { label: "Rename\u2026", onSelect: () => renameFolderInteractive(folderPath) },
        {
          label: "Download folder",
          onSelect: () => downloadFolder(folderPath)
        },
        { type: "separator" }
      ];
      const destroy = [
        {
          label: "Delete folder\u2026",
          onSelect: () => deleteFolderInteractive(folderPath)
        },
        { type: "separator" }
      ];
      const run2 = folderRunItems(folderPath);
      const runBlock = run2.length ? run2.concat([{ type: "separator" }]) : [];
      return create11.concat(rename).concat(destroy).concat(runBlock);
    }
    function folderRunItems(folderPath) {
      const files = Persist.listFiles() || [];
      const dirOf2 = ProjectSource.dirOf;
      const hasRunnable = files.some(
        (f) => dirOf2(f.name) === folderPath && ProjectSource.isSignaturePath(String(f.name))
      );
      if (!hasRunnable) return [];
      const cfg = files.find((f) => /\.cfg$/i.test(String(f.name)) && dirOf2(f.name) === folderPath);
      return [{
        label: cfg ? "Run suite" : "Run folder",
        onSelect: () => BelugaRun.runFolder(folderPath)
      }];
    }
    function backgroundRunItems() {
      const create11 = explorerCreateMenuItems("");
      if (signatureFileCount() < 1) return create11;
      return create11.concat([
        { label: "Run project", onSelect: () => BelugaRun.runProject() },
        { type: "separator" }
      ]);
    }
    if (typeof Menu !== "undefined") {
      const contextItemsFromEvent = (e) => {
        const el = e.target.closest("[data-file-id]");
        return el ? fileContextItems(el.getAttribute("data-file-id"), { fromTab: true }) : [];
      };
      if (editorTabsEl) Menu.bindContextMenu(editorTabsEl, contextItemsFromEvent);
    }
    function editorExec(cmd) {
      if (!getEditor() || typeof getEditor()[cmd] !== "function") return;
      getEditor().focus();
      getEditor()[cmd]();
    }
    function editorClipboard(action) {
      const editor2 = getEditor();
      if (!editor2) return;
      const ran = window.Commands?.run?.("edit." + action);
      if (action === "paste" && !ran) editor2.pasteFromSystemClipboard?.();
    }
    function chordFor(id) {
      const C = window.Commands;
      if (!C || typeof C.liveChord !== "function") return "";
      try {
        return C.liveChord(id) || "";
      } catch (_) {
        return "";
      }
    }
    function formatCurrentFile() {
      const ed = getEditor();
      if (!ed || typeof ed.format !== "function") return;
      ed.focus();
      ed.format();
    }
    function formatProjectFiles() {
      const files = (Persist.listFiles() || []).filter(
        (f) => ProjectSource.isSignaturePath(String(f.name || ""))
      );
      if (!files.length) {
        showToast("No Beluga source files to format.", { kind: "warn" });
        return;
      }
      const formatOffline = typeof BelEditor !== "undefined" && typeof BelEditor.formatSource === "function" ? BelEditor.formatSource : null;
      if (!formatOffline) {
        showToast("Formatter is not available.", { kind: "error" });
        return;
      }
      const ed = getEditor();
      const persist = getPersist();
      if (persist && typeof persist.flushCheckpoint === "function") persist.flushCheckpoint();
      else if (ed && typeof ed.flushCheckpoint === "function") ed.flushCheckpoint();
      const liveId = ed && typeof ed.getCurrentFileId === "function" ? ed.getCurrentFileId() : null;
      const applyFormatted = (id, next) => {
        if (ed && id === liveId) {
          const view = typeof ed.getView === "function" ? ed.getView() : null;
          const sel = view && view.state ? view.state.selection.main : null;
          const head = sel ? Math.min(sel.head, next.length) : next.length;
          if (typeof ed.replaceDocumentNonUndoable === "function") {
            ed.replaceDocumentNonUndoable(next, {
              selection: { anchor: head, head },
              userEvent: "format"
            });
          } else if (typeof ed.setValueNonUndoable === "function") {
            ed.setValueNonUndoable(next);
          } else if (typeof ed.setValue === "function") {
            ed.setValue(next);
          }
          const applied = typeof ed.getValue === "function" ? ed.getValue() : next;
          if (persist && typeof persist.replaceEditorText === "function") persist.replaceEditorText(applied);
          if (persist && typeof persist.flushCheckpoint === "function") persist.flushCheckpoint();
          else Persist.setFileText(id, applied);
          return;
        }
        Persist.setFileText(id, next);
      };
      const run2 = () => {
        let changed2 = 0;
        let refused2 = 0;
        for (const f of files) {
          const src = projectFileText(f.id);
          const next = formatOffline(src, { quiet: true });
          if (next == null) {
            refused2 += 1;
            continue;
          }
          if (next === src) continue;
          applyFormatted(f.id, next);
          changed2 += 1;
        }
        return { changed: changed2, refused: refused2, total: files.length };
      };
      let stats;
      if (typeof EditHistory !== "undefined" && typeof EditHistory.transact === "function") {
        stats = EditHistory.transact("format", run2, "Format project").result || { changed: 0, refused: 0, total: files.length };
      } else {
        stats = run2();
      }
      const { changed, refused, total } = stats;
      if (changed === 0 && refused === 0) {
        showToast("All files already formatted.", { kind: "success" });
      } else if (refused === 0) {
        showToast(changed === 1 ? "Formatted 1 file." : "Formatted " + changed + " files.", { kind: "success" });
      } else if (changed === 0) {
        showToast(
          refused === total ? "Format refused for every file." : "Format refused for " + refused + " file" + (refused === 1 ? "" : "s") + ".",
          { kind: "warn" }
        );
      } else {
        showToast(
          "Formatted " + changed + " of " + total + " files (" + refused + " refused).",
          { kind: "warn" }
        );
      }
    }
    function buildEditMenuItems() {
      const currentId = getPersist() ? getPersist().getCurrentFileId() : null;
      const currentFile = currentId ? Persist.getFileById(currentId) : null;
      const canFormatFile = !!(currentFile && ProjectSource.isSignaturePath(String(currentFile.name || "")) && getEditor() && typeof getEditor().format === "function");
      return [
        { label: "Undo", shortcut: chordFor("edit.undo"), onSelect: () => editorExec("undo") },
        { label: "Redo", shortcut: chordFor("edit.redo"), onSelect: () => editorExec("redo") },
        { type: "separator" },
        { label: "Cut", shortcut: chordFor("edit.cut"), onSelect: () => editorClipboard("cut") },
        { label: "Copy", shortcut: chordFor("edit.copy"), onSelect: () => editorClipboard("copy") },
        { label: "Paste", shortcut: chordFor("edit.paste"), onSelect: () => editorClipboard("paste") },
        { label: "Select All", shortcut: chordFor("edit.select-all"), onSelect: () => editorExec("selectAll") },
        { type: "separator" },
        { label: "Find\u2026", shortcut: chordFor("edit.find"), onSelect: () => editorExec("openSearch") },
        {
          label: "Search in project\u2026",
          shortcut: chordFor("edit.search-project"),
          onSelect: () => {
            CommandPalette.open({ mode: "search" });
          }
        },
        { type: "separator" },
        {
          label: "Format file",
          shortcut: chordFor("edit.format"),
          disabled: !canFormatFile,
          onSelect: formatCurrentFile
        },
        {
          label: "Format project",
          disabled: signatureFileCount() === 0,
          onSelect: formatProjectFiles
        }
      ];
    }
    function buildToolsMenuItems() {
      return [
        {
          label: "Open command palette\u2026",
          shortcut: chordFor("tools.palette"),
          onSelect: () => {
            CommandPalette.open();
          }
        },
        { type: "separator" },
        {
          label: "Export manuscript",
          disabled: !getEditor() || !getEditor().getValue,
          onSelect: exportCurrentManuscript
        },
        { type: "separator" },
        {
          label: "Dependency graph\u2026",
          shortcut: chordFor("tools.graph"),
          // Not for an editor that has none (a .calf file's: calf/editor-plan.md E5).
          disabled: !!getEditor()?.lacks?.has?.("tools.graph"),
          onSelect: () => window.CurrentEditor?.openDependencyGraph()
        }
      ];
    }
    const headerMenuDefs = [
      {
        id: "btn-account",
        side: "bottom",
        align: "end",
        items: () => typeof Account !== "undefined" ? Account.menuItems() : []
      },
      {
        id: "btn-sync",
        side: "bottom",
        align: "start",
        items: () => typeof SyncUI !== "undefined" ? SyncUI.menuItems() : []
      },
      {
        id: "menu-project",
        side: "bottom",
        align: "start",
        items: buildProjectMenuItems
        // function — rebuilt on each open
      },
      {
        id: "menu-edit",
        side: "bottom",
        align: "start",
        items: buildEditMenuItems
      },
      {
        id: "menu-tools",
        side: "bottom",
        align: "start",
        items: buildToolsMenuItems
      }
    ];
    headerMenuDefs.forEach((def) => {
      wireMenuTrigger(document.getElementById(def.id), def);
    });
    const explorerNewBtn = document.getElementById("btn-explorer-new");
    if (explorerNewBtn) {
      wireMenuTrigger(explorerNewBtn, {
        side: "bottom",
        align: "end",
        items: () => explorerCreateMenuItems("").filter((item) => item.type !== "separator")
      });
    }
    return {
      wireMenuTrigger,
      signatureFileCount,
      buildProjectMenuItems,
      renameFileInteractive,
      explorerSelectionContextItems,
      fileContextItems,
      explorerFolderContextItems,
      folderRunItems,
      backgroundRunItems,
      editorExec,
      editorClipboard,
      buildToolsMenuItems
    };
  }

  // js/app/app-manuscript-export.mjs
  var MANUSCRIPT_CSS = `
:root {
  color-scheme: light;
  --paper: #f8f7f3;
  --ink: #252831;
  --muted: #69707d;
  --rule: #d9d9d3;
  --code-bg: #1d2027;
  --code-ink: #e8ebf0;
}
* { box-sizing: border-box; }
html { background: var(--paper); }
body {
  margin: 0;
  background: var(--paper);
  color: var(--ink);
  font-family: Georgia, "Iowan Old Style", "Palatino Linotype", Palatino, serif;
  font-size: 1.08rem;
  line-height: 1.72;
  text-rendering: optimizeLegibility;
}
.manuscript {
  width: min(100% - 3rem, 46rem);
  margin: 0 auto;
  padding: 5rem 0 6rem;
}
.manuscript-header {
  margin-bottom: 3.25rem;
  padding-bottom: 1.3rem;
  border-bottom: 1px solid var(--rule);
}
.manuscript-kicker {
  margin: 0 0 .7rem;
  color: var(--muted);
  font: 600 .7rem/1.2 Inter, system-ui, sans-serif;
  letter-spacing: .15em;
  text-transform: uppercase;
}
.manuscript-title {
  margin: 0;
  color: #17191f;
  font-size: clamp(2rem, 5vw, 3.1rem);
  font-weight: 500;
  letter-spacing: -.025em;
  line-height: 1.08;
  overflow-wrap: anywhere;
}
.manuscript-prose {
  margin: 0 0 1.25rem;
}
.manuscript-code {
  margin: 1.8rem 0 2rem;
  padding: 1.15rem 1.3rem;
  overflow-x: auto;
  border: 1px solid #303641;
  border-radius: .45rem;
  background: var(--code-bg);
  color: var(--code-ink);
  box-shadow: 0 .45rem 1.5rem rgb(22 26 33 / 10%);
  font: 400 .86rem/1.65 "JetBrains Mono", "SFMono-Regular", Consolas, monospace;
  tab-size: 2;
  white-space: pre;
}
.manuscript-code code { font: inherit; }
.jar-hl-keyword { color: #9bbcff; font-weight: 700; }
.jar-hl-control, .jar-hl-arrow { color: #f4c27b; font-weight: 600; }
.jar-hl-op { color: #8bd7e5; }
.jar-hl-type, .jar-hl-type-def { color: #d4b7ff; }
.jar-hl-type-def, .jar-hl-var-def, .jar-hl-local-def { font-weight: 700; }
.jar-hl-metatype, .jar-hl-meta, .jar-hl-meta-pragma { color: #8ed9df; }
.jar-hl-var { color: #e8ebf0; }
.jar-hl-var-def { color: #a9c9ff; }
.jar-hl-local { color: #d5b6f7; }
.jar-hl-ctor { color: #a9c9ff; }
.jar-hl-number, .jar-hl-atom { color: #f2b184; }
.jar-hl-hole { color: #ff9ca5; font-weight: 700; }
.jar-hl-prop { color: #9bc8ff; }
.jar-hl-punct { color: #aeb6c3; }
.jar-hl-comment { color: #aeb6c3; font-style: italic; }
@media (max-width: 44rem) {
  .manuscript { width: min(100% - 1.5rem, 46rem); padding-top: 2.5rem; }
}
`;
  var escapeRegExp = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function normalizeLineComment(text, line) {
    const raw = String(text);
    if (!line) return raw.trim();
    return raw.replace(new RegExp(`^(?:${escapeRegExp(line)})+ ?`), "").trimEnd();
  }
  function normalizeBlockComment(text, block) {
    let inner = String(text);
    if (block?.open && inner.startsWith(block.open)) inner = inner.slice(block.open.length);
    if (block?.close && inner.trimEnd().endsWith(block.close)) {
      inner = inner.trimEnd().slice(0, -block.close.length);
    }
    inner = inner.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
    const lines = inner.split(/\r?\n/);
    const indents = lines.filter((line) => line.trim()).map((line) => (line.match(/^\s*/) || [""])[0].length);
    const indent = indents.length ? Math.min(...indents) : 0;
    return lines.map((line) => line.slice(indent).replace(/^\s*\* ?/, "")).join("\n").trim();
  }
  function commentText(comment, tokens = null) {
    return comment.kind === "line" ? normalizeLineComment(comment.text, tokens?.line) : normalizeBlockComment(comment.text, tokens?.block);
  }
  function isOnlyWhitespace(text) {
    return !String(text).trim();
  }
  function extractManuscriptParts(source, comments, tokens = null) {
    const text = String(source ?? "");
    const ordered = (comments || []).slice().sort((a, b) => a.from - b.from);
    const parts = [];
    let cursor = 0;
    let lastComment = null;
    const pushCode = (from, to) => {
      let lo = from;
      let hi = to;
      while (lo < hi && /\s/.test(text[lo])) lo += 1;
      while (hi > lo && /\s/.test(text[hi - 1])) hi -= 1;
      if (hi <= lo) return;
      parts.push({ type: "code", from: lo, to: hi });
    };
    for (const comment of ordered) {
      if (comment.from < cursor || comment.to <= comment.from) continue;
      const between = text.slice(cursor, comment.from);
      if (!isOnlyWhitespace(between)) pushCode(cursor, comment.from);
      const prose = commentText(comment, tokens);
      const canJoin = lastComment && lastComment.kind === "line" && comment.kind === "line" && isOnlyWhitespace(between) && !/\r?\n\s*\r?\n/.test(between);
      if (prose) {
        if (canJoin && parts.at(-1)?.type === "prose") parts.at(-1).text += ` ${prose}`;
        else parts.push({ type: "prose", text: prose });
      }
      lastComment = comment;
      cursor = comment.to;
    }
    pushCode(cursor, text.length);
    return parts;
  }
  function safeFileStem(fileName) {
    const base = String(fileName || "manuscript").split(/[\\/]/).pop() || "manuscript";
    return base.replace(/\.[^.]*$/, "") || "manuscript";
  }
  function appendProse(article, text) {
    for (const paragraph of String(text).split(/\r?\n\s*\r?\n/)) {
      const value = paragraph.replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
      if (!value) continue;
      const p = document.createElement("p");
      p.className = "manuscript-prose";
      p.textContent = value;
      article.appendChild(p);
    }
  }
  function buildManuscriptHtml({ source, comments = [], tokens = null, highlight = null, fileName }) {
    const text = String(source ?? "");
    const parts = extractManuscriptParts(text, comments, tokens);
    const title = String(fileName || "Manuscript");
    const doc = document.implementation.createHTMLDocument(title);
    doc.documentElement.lang = "en";
    const style = doc.createElement("style");
    style.textContent = MANUSCRIPT_CSS;
    doc.head.appendChild(style);
    const article = doc.createElement("article");
    article.className = "manuscript";
    const header = doc.createElement("header");
    header.className = "manuscript-header";
    const kicker = doc.createElement("p");
    kicker.className = "manuscript-kicker";
    kicker.textContent = "Manuscript";
    const heading = doc.createElement("h1");
    heading.className = "manuscript-title";
    heading.textContent = title;
    header.append(kicker, heading);
    article.appendChild(header);
    if (!parts.length && text) parts.push({ type: "code", from: 0, to: text.length });
    for (const part of parts) {
      if (part.type === "prose") {
        appendProse(article, part.text);
        continue;
      }
      const pre = doc.createElement("pre");
      pre.className = "manuscript-code";
      const code = doc.createElement("code");
      if (typeof highlight === "function") {
        try {
          code.appendChild(highlight(part.from, part.to));
        } catch (_) {
          code.textContent = text.slice(part.from, part.to);
        }
      } else {
        code.textContent = text.slice(part.from, part.to);
      }
      pre.appendChild(code);
      article.appendChild(pre);
    }
    doc.body.appendChild(article);
    return `<!doctype html>
${doc.documentElement.outerHTML}`;
  }
  function create9(deps) {
    const getEditor = deps.getEditor;
    const getPersist = deps.getPersist;
    const projectFileText = deps.projectFileText;
    const showToast = deps.showToast;
    function exportCurrentManuscript() {
      const editor2 = getEditor();
      const persist = getPersist();
      const fileId = editor2?.getCurrentFileId?.() || persist?.getCurrentFileId?.() || Persist.getActiveFileId?.();
      const file = fileId ? Persist.getFileById(fileId) : null;
      if (!editor2 || !file) {
        showToast("No file is open to export.", { kind: "warn" });
        return;
      }
      try {
        const reading = isSignaturePath(file.name) ? editor2.getReadingView?.() || null : null;
        const source = reading?.text ?? editor2.getValue?.() ?? projectFileText(fileId) ?? "";
        const html = buildManuscriptHtml({
          source,
          comments: reading?.comments || [],
          tokens: reading?.commentTokens || null,
          highlight: reading?.highlight || null,
          fileName: file.name
        });
        const name = `${safeFileStem(file.name)}-manuscript.html`;
        DownloadZip.triggerDownload(new Blob([html], { type: "text/html;charset=utf-8" }), name);
      } catch (_) {
        showToast("Could not export manuscript.", { kind: "error" });
      }
    }
    return { exportCurrentManuscript };
  }

  // js/persist/table.mjs
  function typeOf(row) {
    if (row.values) return "enum";
    if (row.type) return row.type;
    if (typeof row.default === "boolean") return "bool";
    if (typeof row.default === "number") return "number";
    return "string";
  }

  // js/persist/settings-schema.mjs
  function cleanKeybindings(map) {
    if (!map || typeof map !== "object" || Array.isArray(map)) return void 0;
    const out = {};
    for (const [id, v] of Object.entries(map)) {
      if (v === "" || v === null) out[id] = "";
      else if (typeof v === "string") out[id] = v;
    }
    return out;
  }
  function cleanAliasPairs(v) {
    if (v === null) return null;
    return Array.isArray(v) ? v : void 0;
  }
  function cleanDismissed(raw) {
    if (!Array.isArray(raw)) return void 0;
    const out = [];
    for (const id of raw) {
      if (typeof id === "string" && id && !out.includes(id)) out.push(id);
    }
    return out;
  }
  var ON = true;
  var OFF = false;
  var SETTINGS = [
    // ── Appearance ──────────────────────────────────────────────────────────
    { id: "theme", section: "appearance", default: "dark", values: ["dark", "light"], boot: true },
    { id: "uiFontSize", section: "appearance", default: "md", values: ["sm", "md", "lg", "xl"], boot: true },
    { id: "uiTextContrast", section: "appearance", default: "medium", values: ["low", "medium", "high", "maximum"], boot: true },
    { id: "motionPref", section: "appearance", default: "system", values: ["system", "reduce", "full"], boot: true },
    { id: "toastDuration", section: "appearance", default: "normal", values: ["short", "normal", "long"] },
    // ── Editor: typography ──────────────────────────────────────────────────
    { id: "editorFontSize", section: "editor", default: "md", values: ["sm", "md", "lg", "xl"] },
    { id: "editorLineHeight", section: "editor", default: "normal", values: ["compact", "normal", "relaxed"] },
    { id: "editorWordWrap", section: "editor", default: OFF },
    { id: "editorFontFamily", section: "editor", default: "jetbrains", values: ["jetbrains", "system"], boot: true },
    { id: "editorCursorBlink", section: "editor", default: "blink", values: ["off", "blink", "fast"] },
    { id: "editorScrollPastEnd", section: "editor", default: ON },
    { id: "editorWhitespace", section: "editor", default: "none", values: ["none", "trailing", "selection", "all"] },
    { id: "editorRulers", section: "editor", default: OFF },
    // ── Editor: indentation and saving ──────────────────────────────────────
    { id: "editorTabSize", section: "editor", default: 2, values: [2, 4] },
    { id: "autosaveDelay", section: "editor", default: 320, values: [320, 1e3, 2e3] },
    { id: "editorFormatWidth", section: "editor", default: 80, values: [80, 100, 120] },
    { id: "editorReindentPaste", section: "editor", default: ON },
    { id: "cfgAutoSync", section: "editor", default: ON },
    { id: "formatOnSave", section: "editor", default: OFF },
    { id: "trimTrailingWs", section: "editor", default: OFF },
    // ── Editor: code insight ────────────────────────────────────────────────
    { id: "editorSyntaxHighlight", section: "editor", default: ON },
    { id: "editorSemanticHighlight", section: "editor", default: ON },
    { id: "editorParseHighlight", section: "editor", default: ON },
    { id: "editorOccurrenceHighlight", section: "editor", default: ON },
    { id: "editorBracketMatch", section: "editor", default: ON },
    { id: "editorAutoCloseBrackets", section: "editor", default: ON },
    { id: "editorPadBrackets", section: "editor", default: ON },
    { id: "editorSelectionMatches", section: "editor", default: ON },
    { id: "hoverScope", section: "editor", default: "all", values: ["all", "user-only", "none"] },
    { id: "hoverSticky", section: "editor", default: OFF },
    { id: "editorAutocompleteTrigger", section: "editor", default: "typing", values: ["typing", "none", "always"] },
    { id: "editorAutocompleteContinue", section: "editor", default: OFF },
    { id: "quietWhileTyping", section: "editor", default: OFF },
    // ── Editor: gutters and diagnostics ─────────────────────────────────────
    { id: "editorLineNumbers", section: "editor", default: ON },
    { id: "editorLineNumberMode", section: "editor", default: "absolute", values: ["absolute", "relative", "hybrid"] },
    { id: "editorFoldGutter", section: "editor", default: ON },
    { id: "editorFoldPersist", section: "editor", default: "session", values: ["session", "none", "local"], sync: false },
    { id: "editorActiveLine", section: "editor", default: ON },
    { id: "diagPresentation", section: "editor", default: "both", values: ["both", "underlines", "gutter", "none"] },
    { id: "diagSeverity", section: "editor", default: "all", values: ["all", "errors"] },
    { id: "editorHoleGutter", section: "editor", default: ON },
    { id: "editorHoleEmphasis", section: "editor", default: "normal", values: ["subtle", "normal", "loud"], boot: true },
    { id: "stickyDeclHeader", section: "editor", default: OFF },
    // ── Keybindings and the keyboard ────────────────────────────────────────
    { id: "keybindings", section: "keybindings", default: {}, type: "json", normalize: cleanKeybindings },
    { id: "keymapStyle", section: "keybindings", default: "default", values: ["default", "vim", "emacs"] },
    // How much the status strip says. It is always there: no Off (2026-09-30).
    { id: "statusStrip", section: "keybindings", default: "standard", values: ["compact", "standard", "detailed"] },
    { id: "vimLeader", section: "keybindings", default: "\\", values: ["\\", ",", " "] },
    { id: "vimInsertEscape", section: "keybindings", default: "", values: ["", "jk", "jj", "kj"] },
    { id: "emacsYankSource", section: "keybindings", default: "system", values: ["system", "kill-ring"] },
    // Clipboard dialogs this browser has closed. The grant is per browser, so it
    // does not follow the account, and Reset does not ask again.
    { id: "clipboardReadDismissed", section: "keybindings", default: [], type: "json", normalize: cleanDismissed, sync: false, reset: false },
    { id: "doubleTapTrigger", section: "keybindings", default: "off", values: ["off", "shift", "control", "alt"] },
    { id: "doubleTapCommand", section: "keybindings", default: "tools.palette", type: "string" },
    { id: "doubleTapSpeed", section: "keybindings", default: "normal", values: ["normal", "fast", "relaxed"] },
    // ── Beluga ──────────────────────────────────────────────────────────────
    // Which build this device downloads: a phone and a workstation differ. The values
    // and the default are BelugaClient's table of builds (js/beluga/beluga-client.js
    // `BUILDS`, `DEFAULT_BUILD`); a value that does not work where it is read runs as
    // the default, or Stable where Wasm cannot run (tests/test-beluga-builds.mjs). A
    // stored "fast" (retired 2026-10-16) is no longer a value, so it reads as the default.
    // belugaFallbackStable ("Retry with Stable if Fast fails") went with it.
    { id: "belugaMode", section: "beluga", default: "wasm-cps", values: ["wasm-cps", "wasm", "stable"], sync: false },
    { id: "belugaCancelOnEdit", section: "beluga", default: ON },
    { id: "checkAggressiveness", section: "beluga", default: "balanced", values: ["responsive", "balanced", "thorough"] },
    { id: "suiteCheck", section: "beluga", default: "suite", values: ["suite", "active"] },
    // ── Harpoon ─────────────────────────────────────────────────────────────
    { id: "harpoonMode", section: "harpoon", default: "manual", values: ["manual", "orca"] },
    { id: "harpoonVerifyMoves", section: "harpoon", default: ON },
    { id: "autosolveFocusNext", section: "harpoon", default: ON },
    { id: "autosolveShowStats", section: "harpoon", default: ON },
    // Case completion: fill a proof's missing cases when typing pauses, or only on a command.
    { id: "caseFill", section: "harpoon", default: "auto", values: ["auto", "ask"] },
    // ── REPL ────────────────────────────────────────────────────────────────
    { id: "replAutoscroll", section: "repl", default: ON },
    { id: "replWelcome", section: "repl", default: ON },
    { id: "replEcho", section: "repl", default: ON },
    { id: "replFilterChatter", section: "repl", default: ON },
    { id: "replHoverTimestamp", section: "repl", default: OFF },
    { id: "replAutocompleteTrigger", section: "repl", default: "typing", values: ["typing", "none", "always"] },
    { id: "replAutocompleteContinue", section: "repl", default: OFF },
    { id: "replHistoryCap", section: "repl", default: 1e3, values: [100, 250, 500, 1e3] },
    // Where this browser keeps history: a shared computer is not your laptop.
    { id: "replHistoryPersist", section: "repl", default: "local", values: ["local", "session", "none"], sync: false },
    // ── Workspace ───────────────────────────────────────────────────────────
    // What a plain arrival at BelJar opens: home, or the project last opened, the
    // way an IDE reopens its last window. Early boot decides, before first paint
    // (js/boot/early-boot-core.mjs `startTarget`).
    { id: "startPage", section: "workspace", default: "home", values: ["home", "last"] },
    { id: "inspectorFollow", section: "workspace", default: OFF },
    { id: "restorePanels", section: "workspace", default: ON },
    { id: "libraryExpandDefault", section: "workspace", default: OFF },
    // Tips seen once on any computer stay seen on all of them (js/ui/hint-seen.mjs):
    // one row per tip, so two computers that each saw a different one never disagree.
    { id: "hintSeenLibrary", section: "workspace", default: OFF, reset: false },
    { id: "hintSeenInspectorCursor", section: "workspace", default: OFF, reset: false },
    { id: "hintSeenSignIn", section: "workspace", default: OFF, reset: false },
    // ── Account: how sync behaves (docs/PERSIST.md §5.7) ─────────────────────
    // Signed in, settings follow you between devices; off here, this device keeps its own.
    { id: "syncSettings", section: "account", default: ON, sync: false },
    // A file changed on this device and in the cloud since they last synced:
    // 'merge' what merges, or 'ask' about every such file (nothing merges by
    // itself: sync/merge-project.mjs `askAll`).
    { id: "syncBothChanged", section: "account", default: "merge", values: ["merge", "ask"] },
    // Merging, the lines changed on both sides: 'ask' (the review window), or
    // settle them to 'mine' or the 'cloud' as they appear (js/account/sync-ui.mjs).
    { id: "syncOverlap", section: "account", default: "ask", values: ["ask", "mine", "cloud"] },
    // Edits made while offline, once back online: 'upload' on their own, or 'ask'
    // first (held until the person uploads them or takes the cloud's instead).
    { id: "syncReconnect", section: "account", default: "upload", values: ["upload", "ask"] },
    // "Offline" in the strip, and "Back online" when it returns. The cloud beside
    // the project name says it either way.
    { id: "syncNotices", section: "account", default: ON },
    // Signing out on this browser: 'remove' the account's projects (safe on a
    // shared computer), or 'keep' them here to work on signed out; they sync
    // again when the same account signs in (work.mjs `keptAccounts`).
    { id: "signOutKeep", section: "account", default: "remove", values: ["remove", "keep"], sync: false },
    // ── Aliases ─────────────────────────────────────────────────────────────
    { id: "aliasActivation", section: "aliases", default: "greedy", values: ["greedy", "strict"] },
    // null: the built-in alias table.
    { id: "aliasPairs", section: "aliases", default: null, type: "json", normalize: cleanAliasPairs }
  ];
  var BY_ID = new Map(SETTINGS.map((row) => [row.id, row]));
  function settingRow(id) {
    return BY_ID.get(id) || null;
  }

  // js/commands/command-settings.mjs
  var ROWS = [
    // ── layout ────────────────────────────────────────────────────────────────
    {
      slug: "word-wrap",
      title: "Word wrap",
      aliases: ["wrap"],
      setting: "editorWordWrap"
    },
    {
      slug: "line-numbers",
      title: "Line numbers",
      aliases: ["number", "nu"],
      setting: "editorLineNumbers"
    },
    {
      slug: "line-number-style",
      title: "Line number style",
      labels: { absolute: "Absolute", relative: "Relative", hybrid: "Relative + current" },
      aliases: ["relativenumber", "rnu"],
      setting: "editorLineNumberMode"
    },
    {
      slug: "fold-gutter",
      title: "Code folding",
      aliases: ["foldenable", "fen"],
      setting: "editorFoldGutter"
    },
    {
      slug: "active-line",
      title: "Active line highlight",
      aliases: ["cursorline", "cul"],
      setting: "editorActiveLine"
    },
    {
      slug: "scroll-past-end",
      title: "Scroll past end",
      aliases: ["scrollpastend", "spe"],
      setting: "editorScrollPastEnd"
    },
    {
      slug: "rulers",
      title: "Print-width ruler",
      aliases: ["colorcolumn", "cc"],
      setting: "editorRulers"
    },
    {
      slug: "sticky-decl",
      title: "Structure path",
      aliases: ["sticky"],
      setting: "stickyDeclHeader"
    },
    {
      slug: "tab-size",
      title: "Tab size",
      aliases: ["tabstop", "ts"],
      labels: { 2: "2 spaces", 4: "4 spaces" },
      setting: "editorTabSize"
    },
    {
      slug: "format-width",
      title: "Format print width",
      aliases: ["textwidth", "tw"],
      labels: { 80: "80 columns", 100: "100 columns", 120: "120 columns" },
      setting: "editorFormatWidth"
    },
    {
      slug: "whitespace",
      title: "Show whitespace",
      verb: "whitespace marks",
      on: "all",
      off: "none",
      aliases: ["list"],
      labels: { none: "Off", trailing: "Trailing only", selection: "In selection", all: "All" },
      setting: "editorWhitespace"
    },
    // ── type ──────────────────────────────────────────────────────────────────
    {
      slug: "font-size",
      title: "Font size",
      labels: { sm: "Small", md: "Default", lg: "Large", xl: "Larger" },
      setting: "editorFontSize"
    },
    {
      slug: "line-height",
      title: "Line height",
      labels: { compact: "Compact", normal: "Default", relaxed: "Relaxed" },
      setting: "editorLineHeight"
    },
    {
      slug: "font-family",
      title: "Editor font",
      labels: { jetbrains: "JetBrains Mono", system: "System monospace" },
      setting: "editorFontFamily"
    },
    {
      slug: "cursor-blink",
      title: "Cursor blink",
      labels: { off: "Solid", blink: "Blink", fast: "Fast" },
      setting: "editorCursorBlink"
    },
    // ── highlighting ──────────────────────────────────────────────────────────
    {
      slug: "syntax-highlight",
      title: "Syntax highlighting",
      aliases: ["syntax"],
      setting: "editorSyntaxHighlight"
    },
    {
      slug: "semantic-highlight",
      title: "Semantic highlighting",
      setting: "editorSemanticHighlight"
    },
    {
      slug: "parse-highlight",
      title: "Invalid parse styling",
      setting: "editorParseHighlight"
    },
    {
      slug: "occurrence-highlight",
      title: "Occurrence highlight",
      setting: "editorOccurrenceHighlight"
    },
    {
      slug: "selection-matches",
      title: "Selection matches",
      aliases: ["hlsearch", "hls"],
      setting: "editorSelectionMatches"
    },
    {
      slug: "bracket-match",
      title: "Bracket matching",
      aliases: ["showmatch", "sm"],
      setting: "editorBracketMatch"
    },
    // ── editing behaviour ─────────────────────────────────────────────────────
    {
      slug: "auto-close-brackets",
      title: "Auto-close brackets",
      aliases: ["autoclose"],
      setting: "editorAutoCloseBrackets"
    },
    {
      slug: "pad-brackets",
      title: "Pad square brackets",
      setting: "editorPadBrackets"
    },
    {
      slug: "reindent-paste",
      title: "Re-indent on paste",
      setting: "editorReindentPaste"
    },
    {
      slug: "format-on-save",
      title: "Format on save",
      setting: "formatOnSave"
    },
    {
      slug: "trim-whitespace",
      title: "Trim trailing whitespace on save",
      setting: "trimTrailingWs"
    },
    // ── proof surface ─────────────────────────────────────────────────────────
    {
      slug: "hole-gutter",
      title: "Hole gutter marks",
      setting: "editorHoleGutter"
    },
    {
      slug: "hole-emphasis",
      title: "Hole gutter emphasis",
      labels: { subtle: "Subtle", normal: "Default", loud: "Loud" },
      setting: "editorHoleEmphasis"
    },
    {
      slug: "quiet-typing",
      title: "Quiet while typing",
      aliases: ["quiet"],
      setting: "quietWhileTyping"
    },
    {
      slug: "hover-sticky",
      title: "Sticky hover",
      setting: "hoverSticky"
    },
    // ── the two pages ─────────────────────────────────────────────────────────
    {
      slug: "start-page",
      title: "Start page",
      pages: "both",
      labels: { home: "Home", last: "Last project" },
      setting: "startPage"
    },
    // ── the account (Settings > Account; the labels are that panel's) ─────────
    {
      slug: "sync-settings",
      title: "Sync settings",
      verb: "settings sync",
      pages: "both",
      needs: "server",
      setting: "syncSettings"
    },
    {
      slug: "sync-both-changed",
      title: "Changed in two places",
      verb: "files changed in two places",
      pages: "both",
      needs: "server",
      labels: { merge: "Merge them", ask: "Ask me" },
      setting: "syncBothChanged"
    },
    {
      slug: "sync-overlap",
      title: "Where edits overlap",
      pages: "both",
      needs: "server",
      labels: { ask: "Ask me", mine: "Keep mine", cloud: "Keep the cloud\u2019s" },
      setting: "syncOverlap"
    },
    {
      slug: "sync-reconnect",
      title: "Back online",
      verb: "edits made offline",
      pages: "both",
      needs: "server",
      labels: { upload: "Upload them", ask: "Ask me first" },
      setting: "syncReconnect"
    },
    {
      slug: "sync-notices",
      title: "Say when you go offline",
      verb: "offline notices",
      pages: "both",
      needs: "server",
      setting: "syncNotices"
    },
    {
      slug: "sign-out-keep",
      title: "Projects in this browser",
      verb: "projects kept on sign-out",
      pages: "both",
      needs: "server",
      labels: { remove: "Remove them", keep: "Keep them" },
      setting: "signOutKeep"
    }
  ];
  function serverAnswers() {
    const A = globalThis.Account;
    return !!(A && typeof A.available === "function" && A.available());
  }
  function offered(s) {
    return s.needs !== "server" || serverAnswers();
  }
  var SETTINGS2 = ROWS.map((r) => {
    const row = settingRow(r.setting);
    if (!row) throw new Error(`command-settings: "${r.slug}" names no setting "${r.setting}"`);
    return typeOf(row) === "bool" ? { ...r, kind: "bool" } : { ...r, kind: "enum", values: row.values };
  });
  function lowerFirst(text) {
    const t = String(text || "");
    return t.charAt(0).toLowerCase() + t.slice(1);
  }
  function settingId(slug) {
    return "set." + slug;
  }
  function settingEntries() {
    return SETTINGS2.map((s) => ({
      id: settingId(s.slug),
      title: (s.kind === "bool" ? "Toggle " : "Cycle ") + lowerFirst(s.verb || s.title),
      section: "Settings",
      scope: "global",
      keybindable: true,
      palette: true,
      pages: s.pages || "editor"
    }));
  }
  function optionNames() {
    const out = [];
    for (const s of SETTINGS2.filter(offered)) {
      out.push(s.slug);
      for (const a of s.aliases || []) out.push(a);
    }
    return out;
  }
  function optionCandidates() {
    const out = [];
    for (const s of SETTINGS2.filter(offered)) {
      out.push({ value: s.slug, label: s.title });
      for (const a of s.aliases || []) out.push({ value: a, label: s.title });
    }
    for (const s of SETTINGS2.filter(offered)) {
      if (s.kind !== "bool" && s.off === void 0) continue;
      out.push({ value: "no" + s.slug, label: s.title + " (off)" });
      for (const a of s.aliases || []) out.push({ value: "no" + a, label: s.title + " (off)" });
    }
    return out;
  }
  function findSetting(name) {
    const key = String(name == null ? "" : name).toLowerCase();
    if (!key) return null;
    const bare = key.startsWith("set.") ? key.slice(4) : key;
    const here = SETTINGS2.filter(offered);
    return here.find((s) => s.slug === bare) || here.find((s) => (s.aliases || []).indexOf(bare) >= 0) || null;
  }
  function nextValue(spec, current, requested) {
    if (!spec) return null;
    if (spec.kind === "bool") {
      if (requested === true || requested === false) return requested;
      if (requested == null || requested === "") return !current;
      const word = String(requested).toLowerCase();
      if (["on", "true", "yes", "1"].indexOf(word) >= 0) return true;
      if (["off", "false", "no", "0"].indexOf(word) >= 0) return false;
      return null;
    }
    const values = spec.values || [];
    if (requested === true) return spec.on === void 0 ? null : spec.on;
    if (requested === false) return spec.off === void 0 ? null : spec.off;
    if (requested != null && requested !== "") {
      const wanted = values.find((v) => String(v) === String(requested));
      return wanted === void 0 ? null : wanted;
    }
    const at = values.findIndex((v) => String(v) === String(current));
    return values[(at + 1) % values.length];
  }
  function nearestSetting(name) {
    const lower = String(name || "").toLowerCase();
    if (!lower) return null;
    let best = null;
    let bestLen = 0;
    for (const n of optionNames()) {
      let i = 0;
      while (i < n.length && i < lower.length && n[i] === lower[i]) i += 1;
      if (i > bestLen || i === bestLen && best && n.length > best.length) {
        best = n;
        bestLen = i;
      }
    }
    return bestLen >= 2 ? best : null;
  }
  function parseSet(raw) {
    const text = String(raw == null ? "" : raw).trim();
    if (!text) return { error: "usage" };
    const eq = text.indexOf("=");
    const value = eq >= 0 ? text.slice(eq + 1).trim() : null;
    const typed = (eq >= 0 ? text.slice(0, eq) : text).trim();
    let name = typed.toLowerCase();
    let toggle = false;
    if (name.endsWith("!")) {
      name = name.slice(0, -1);
      toggle = true;
    }
    let negated = false;
    if (!findSetting(name) && name.startsWith("no") && findSetting(name.slice(2))) {
      name = name.slice(2);
      negated = true;
    }
    const spec = findSetting(name);
    if (!spec) {
      return { error: "unknown", name, near: nearestSetting(name), typed, value, negated, toggle };
    }
    if (value != null && value !== "" && spec.kind === "enum" && !(spec.values || []).some((v) => String(v) === String(value))) {
      return { error: "value", name, spec, value };
    }
    if (negated && spec.kind === "enum" && spec.off === void 0) {
      return { error: "not-boolean", name, spec };
    }
    let requested;
    if (value != null && value !== "") requested = value;
    else if (negated) requested = false;
    else if (toggle) requested = void 0;
    else if (spec.kind === "bool" || spec.on !== void 0) requested = true;
    else requested = void 0;
    return { spec, requested };
  }
  function orList(values) {
    const all = (values || []).map(String);
    if (all.length < 2) return all.join("");
    return all.slice(0, -1).join(", ") + " or " + all[all.length - 1];
  }
  function describeChange(spec, value) {
    if (value === true) return spec.title + " on";
    if (value === false) return spec.title + " off";
    const labels = spec.labels || {};
    return spec.title + ": " + (labels[value] != null ? labels[value] : String(value));
  }
  function applyValue(settings, spec, requested) {
    if (!settings || typeof settings.get !== "function" || !spec) {
      return { ok: false, message: "Settings are not ready yet." };
    }
    const value = nextValue(spec, settings.get(spec.setting), requested);
    if (value === null) return { ok: false, message: `${spec.title}: no such value.` };
    if (!settings.set(spec.setting, value)) return { ok: false, message: `${spec.title} could not be saved.` };
    return { ok: true, applied: true, spec, value, message: describeChange(spec, value) };
  }
  function runSetOn(settings, raw) {
    const res = parseSet(raw);
    if (res.error === "usage") {
      return { ok: false, message: "Usage: :set nu, :set nowrap, :set ts=4" };
    }
    if (res.error === "unknown") {
      return {
        ok: false,
        message: res.near ? `Unknown option "${res.name}". Did you mean "${res.near}"?` : `Unknown option "${res.name}".`
      };
    }
    if (res.error === "value") {
      return { ok: false, message: `${res.name} takes ${orList(res.spec.values)}.` };
    }
    if (res.error === "not-boolean") {
      return {
        ok: false,
        message: `${res.spec.title} is not on or off. Try :set ${res.name}=${res.spec.values[0]}.`
      };
    }
    return applyValue(settings, res.spec, res.requested);
  }

  // js/commands/command-catalog.mjs
  var ROWS2 = [
    // ── File ───────────────────────────────────────────────────────────────────
    { id: "project.new", title: "New Project\u2026", section: "File", scope: "global", palette: true },
    { id: "file.new", title: "New File\u2026", section: "File", scope: "global", palette: true },
    { id: "file.upload", title: "Upload File", section: "File", scope: "global", palette: true },
    { id: "file.upload-folder", title: "Upload Folder", section: "File", scope: "global", palette: true },
    { id: "file.import-folder", title: "Import Folder as New Project", section: "File", scope: "global", palette: true },
    { id: "file.download", title: "Download Current File", section: "File", scope: "global", palette: true },
    // A .calf file's Beluga, as its reading shows it, as a .bel file (calf/editor-plan.md E2): the
    // Download in the reading's header, offered while a .calf file has elaborated.
    { id: "calf.download-beluga", title: "Download Beluga", section: "File", scope: "global", palette: true, keybindable: true },
    // The whole project as a zip: how work outlives a browser that clears its storage.
    { id: "project.download", title: "Download Project", section: "File", scope: "global", palette: true },
    // Every version the cloud keeps, and Restore (js/ui/version-history.mjs): signed in only.
    { id: "project.history", title: "Version History", section: "File", scope: "global", palette: true },
    // A link anyone can read, and taking it back (js/ui/share-window.mjs): where a server keeps links.
    { id: "project.share", title: "Share Project\u2026", section: "File", scope: "global", palette: true },
    { id: "project.publish", title: "Publish Project\u2026", section: "File", scope: "global", palette: true },
    { id: "tab.next", title: "Next Tab", section: "File", scope: "global", palette: true, keybindable: true, ex: ["bn"] },
    { id: "tab.prev", title: "Previous Tab", section: "File", scope: "global", palette: true, keybindable: true, ex: ["bp"] },
    { id: "tab.close", title: "Close Tab", section: "File", scope: "global", palette: true, keybindable: true },
    { id: "tab.close-others", title: "Close Other Tabs", section: "File", scope: "global", palette: true, keybindable: true },
    { id: "tab.close-right", title: "Close Tabs to the Right", section: "File", scope: "global", palette: true, keybindable: true },
    // `:w`. BelJar autosaves, so this is "commit it NOW" — including the
    // format-on-save and trim-trailing-whitespace transforms, which otherwise
    // wait for the debounce. `:wa` is the same act: there is one live buffer, so
    // a separate save-all would be a second name for one thing.
    {
      id: "file.save",
      title: "Save Now",
      section: "File",
      scope: "global",
      palette: true,
      keybindable: true,
      ex: ["w", "write", "wa", "wall"],
      styles: { vim: "always" }
    },
    // `:e util.bel` — open a project file by name, with completion. Opening one
    // that is already open just focuses its tab, which is what `:b` would do.
    {
      id: "file.open",
      title: "Open File",
      section: "File",
      scope: "global",
      palette: false,
      keybindable: false,
      ex: ["e", "edit"],
      args: [{ kind: "file", label: "file" }]
    },
    // Suite membership for the current file. Gated on the file's directory having
    // exactly ONE active suite: with two, the answer is a question, and a command
    // that guesses would be rewriting a .cfg on the user's behalf.
    {
      id: "suite.add-file",
      title: "Add to Suite",
      section: "File",
      scope: "global",
      palette: true,
      keybindable: true
    },
    {
      id: "suite.remove-file",
      title: "Remove from Suite",
      section: "File",
      scope: "global",
      palette: true,
      keybindable: true
    },
    // ── Edit ───────────────────────────────────────────────────────────────────
    {
      id: "edit.undo",
      title: "Undo",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Mod+Z",
      keybindable: true,
      palette: true,
      styles: { vim: "insert-only" }
    },
    {
      id: "edit.redo",
      title: "Redo",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Mod+Y",
      macDefaultSpec: "Mod+Shift+Z",
      keybindable: true,
      palette: true,
      styles: { vim: "insert-only", emacs: "off" }
    },
    // Cut/Copy/Paste run through the browser's own clipboard (`document.execCommand`
    // in editor-commands.mjs — the same mechanism the context menu and the Edit
    // menu already used ad hoc, now centralised behind one id each).
    //
    // ⛔ BOTH styles take all three chords, and neither policy may be softer than
    // that. This shipped as `vim: 'always'` on the strength of a remembered claim
    // that "neither this vim package nor real vim binds Ctrl+X/Ctrl+V"; the
    // package's own keymap says otherwise on every line — `<C-x>` is
    // incrementNumberToken (it DECREMENTS THE NUMBER under the caret), `<C-v>` is
    // blockwise visual mode, and `<C-c>` is `<Esc>`. Vim runs at `Prec.highest` and
    // preventDefaults what it matched, so the chord never reached these commands:
    // the sheet offered Cut on Ctrl+X, Available Keys printed it as pressable,
    // and pressing it edited the document instead. Insert-only is the truth — vim
    // matches only `context: 'insert'` commands there, so all three fall through.
    //
    // Emacs: `C-x` and `C-c` are prefixes and `C-v` is scroll-up-command, so the
    // chords are gone outright. Emacs' own kill-ring — `C-w`/`M-w`/`C-y`, already
    // live and already listed in Available Keys — is what fires instead.
    {
      id: "edit.cut",
      title: "Cut",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Mod+X",
      keybindable: true,
      palette: true,
      styles: { vim: "insert-only", emacs: "off" }
    },
    {
      id: "edit.copy",
      title: "Copy",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Mod+C",
      keybindable: true,
      palette: true,
      styles: { vim: "insert-only", emacs: "off" }
    },
    {
      id: "edit.paste",
      title: "Paste",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Mod+V",
      keybindable: true,
      palette: true,
      styles: { vim: "insert-only", emacs: "off" }
    },
    {
      id: "edit.find",
      title: "Find\u2026",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Mod+F",
      keybindable: true,
      palette: true,
      styles: { vim: "insert-only", emacs: "off" }
    },
    {
      id: "edit.search-project",
      title: "Search in Project\u2026",
      section: "Edit",
      scope: "global",
      defaultSpec: "Mod+Shift+F",
      keybindable: true,
      palette: true
    },
    {
      id: "edit.toggle-comment",
      title: "Toggle Line Comment",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Mod+/",
      keybindable: true,
      palette: true,
      styles: { vim: "insert-only", emacs: "off" }
    },
    // ⛔ `emacs: 'off'`, and it is not a preference. `Alt+Shift+F` is `S-M-f` to
    // the Emacs handler, which binds it to forward-word-selecting off the package's
    // own key table — at `Prec.highest`, so Format Document never ran under Emacs
    // and every surface went on offering the chord. `C-c q` is the substitute, in
    // the one place an Emacs user would look for it: `M-q` is fill-paragraph.
    {
      id: "edit.format",
      title: "Format Document",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Alt+Shift+F",
      keybindable: true,
      palette: true,
      ex: ["fmt", "format"],
      styles: { vim: "always", emacs: "off" }
    },
    {
      id: "edit.rename",
      title: "Rename Symbol",
      section: "Edit",
      scope: "editor",
      defaultSpec: "F2",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "edit.select-all",
      title: "Select All",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Mod+A",
      keybindable: true,
      palette: true,
      styles: { vim: "insert-only", emacs: "off" }
    },
    {
      // Chord-only: "show me completions" is meaningless from a palette you had
      // to open with the keyboard anyway.
      id: "edit.autocomplete",
      title: "Show Autocomplete",
      section: "Edit",
      scope: "editor",
      defaultSpec: "Control+Space",
      keybindable: true,
      styles: { vim: "insert-only", emacs: "off" }
    },
    { id: "edit.delete-line", title: "Delete Line", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.move-line-up", title: "Move Line Up", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.move-line-down", title: "Move Line Down", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.duplicate-line", title: "Duplicate Line", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.duplicate-line-up", title: "Duplicate Line Up", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.indent", title: "Indent", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.dedent", title: "Dedent", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.reindent", title: "Reindent Selection", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.transpose-chars", title: "Transpose Characters", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.split-line", title: "Split Line", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.blank-line", title: "Insert Blank Line", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    { id: "edit.trim-whitespace", title: "Trim Trailing Whitespace", section: "Edit", scope: "editor", keybindable: true, palette: true, styles: { vim: "insert-only" } },
    // ── Motion ─────────────────────────────────────────────────────────────────
    // Bindable, but in NEITHER the palette nor the command line: nobody searches
    // a command list for "move left", and `:motion-char-left` is not a thing
    // anyone types. They exist so "bind anything" is true — `cmdline: false` is what
    // keeps 31 of them out of the line's completion.
    //
    // ⛔ This is the only section that turns the flag off, and the reason it
    // exists. Anything else added here must earn the same argument.
    { id: "motion.char-left", title: "Move Left", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.char-right", title: "Move Right", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.word-left", title: "Move Word Left", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.word-right", title: "Move Word Right", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.line-up", title: "Move Up", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.line-down", title: "Move Down", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.line-start", title: "Move to Line Start", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.line-end", title: "Move to Line End", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.doc-start", title: "Move to Start of File", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.doc-end", title: "Move to End of File", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.page-up", title: "Move Page Up", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.page-down", title: "Move Page Down", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.match-bracket", title: "Move to Matching Bracket", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.syntax-left", title: "Move by Syntax Left", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "motion.syntax-right", title: "Move by Syntax Right", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.char-left", title: "Select Left", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.char-right", title: "Select Right", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.word-left", title: "Select Word Left", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.word-right", title: "Select Word Right", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.line-up", title: "Select Up", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.line-down", title: "Select Down", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.line-start", title: "Select to Line Start", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.line-end", title: "Select to Line End", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.doc-start", title: "Select to Start of File", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.doc-end", title: "Select to End of File", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.page-up", title: "Select Page Up", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.page-down", title: "Select Page Down", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.match-bracket", title: "Select to Matching Bracket", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.line", title: "Select Line", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.parent-syntax", title: "Select Enclosing Syntax", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    { id: "select.collapse", title: "Collapse Selection", section: "Motion", scope: "editor", keybindable: true, cmdline: false, styles: { vim: "insert-only" } },
    /**
     * Keyboard macros — record what you type, replay it.
     *
     * ⛔ Editor scope and NO default chord. There is no cross-editor convention
     * for a non-modal keyboard macro (Emacs has `C-x (`, Vim has `q`, and both
     * reach these ids through their own style map), and inventing one is how a
     * keymap ends up fighting the user's. Bindable, so Standard users can pick.
     *
     * ⛔ `emacs: 'off'` is NOT "unavailable": Emacs reaches both through `C-x (`
     * / `C-x )` / `C-x e`, which is why they carry `STYLE_CHORDS` substitutes.
     * The declaration is about the CHORD, and Emacs owns every chord these could
     * ship on.
     */
    {
      id: "macro.record",
      title: "Record Macro",
      section: "Edit",
      scope: "editor",
      palette: true,
      keybindable: true,
      ex: ["macrorec"]
    },
    {
      id: "macro.replay",
      title: "Replay Macro",
      section: "Edit",
      scope: "editor",
      palette: true,
      keybindable: true,
      ex: ["macroplay"]
    },
    // ── Navigate ───────────────────────────────────────────────────────────────
    {
      id: "nav.symbol",
      title: "Go to Symbol\u2026",
      section: "Navigate",
      scope: "global",
      defaultSpec: "Mod+Shift+O",
      keybindable: true,
      palette: true,
      ex: ["sym"]
    },
    {
      id: "nav.anywhere",
      title: "Go to File\u2026",
      section: "Navigate",
      scope: "global",
      defaultSpec: "Mod+K",
      keybindable: true,
      styles: { emacs: "yield" }
    },
    /**
     * ⛔ `Mod+G` is not invented — it is goto-line in VS Code, Sublime, Atom,
     * Notepad++ and every IDE that has the feature, and the vim package binds no
     * `<C-g>` at all. Emacs DOES (`keyboard-quit`), so it is `off` there and
     * reaches the same command through `M-g g`, which is Emacs' own spelling.
     *
     * Until this existed the feature had no command: Vim had `:42` and `G`, the
     * palette had its `:` mode, and Emacs had `M-g` bound by the package to a
     * command the package does not ship — a dead key on the chord an Emacs user
     * presses to go to a line.
     */
    {
      id: "nav.goto-line",
      title: "Go to Line\u2026",
      section: "Navigate",
      scope: "global",
      defaultSpec: "Mod+G",
      keybindable: true,
      palette: true,
      ex: ["line"],
      styles: { emacs: "off" }
    },
    {
      id: "nav.definition",
      title: "Go to Definition",
      section: "Navigate",
      scope: "editor",
      defaultSpec: "F12",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "nav.references",
      title: "Find References",
      section: "Navigate",
      scope: "editor",
      defaultSpec: "Shift+F12",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "nav.enclosing-decl",
      title: "Go to Enclosing Declaration",
      section: "Navigate",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "nav.binder",
      title: "Go to Binder",
      section: "Navigate",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "nav.inspector",
      title: "Reveal in Inspector",
      section: "Navigate",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    // Structure motions: a Beluga file is declarations containing case branches,
    // so `]d` and `]c` are the two that matter.
    { id: "nav.next-decl", title: "Go to Next Declaration", section: "Navigate", scope: "editor", keybindable: true, palette: true, styles: { vim: "always" } },
    { id: "nav.prev-decl", title: "Go to Previous Declaration", section: "Navigate", scope: "editor", keybindable: true, palette: true, styles: { vim: "always" } },
    { id: "nav.next-case", title: "Go to Next Case Branch", section: "Navigate", scope: "editor", keybindable: true, palette: true, styles: { vim: "always" } },
    { id: "nav.prev-case", title: "Go to Previous Case Branch", section: "Navigate", scope: "editor", keybindable: true, palette: true, styles: { vim: "always" } },
    // A proof with a hole or an error; the status strip's progress segment.
    { id: "nav.next-unfinished", title: "Go to Next Unfinished Proof", section: "Navigate", scope: "editor", keybindable: true, palette: true, styles: { vim: "always" } },
    { id: "nav.prev-unfinished", title: "Go to Previous Unfinished Proof", section: "Navigate", scope: "editor", keybindable: true, palette: true, styles: { vim: "always" } },
    // The jump list. Everything above jumps; these are the way back.
    { id: "nav.jump-back", title: "Jump Back", section: "Navigate", scope: "editor", keybindable: true, palette: true, styles: { vim: "always" } },
    { id: "nav.jump-forward", title: "Jump Forward", section: "Navigate", scope: "editor", keybindable: true, palette: true, styles: { vim: "always" } },
    {
      id: "nav.next-hole",
      title: "Go to Next Hole",
      section: "Navigate",
      scope: "editor",
      defaultSpec: "F8",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "nav.prev-hole",
      title: "Go to Previous Hole",
      section: "Navigate",
      scope: "editor",
      defaultSpec: "Shift+F8",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "nav.next-problem",
      title: "Go to Next Problem",
      section: "Navigate",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "nav.prev-problem",
      title: "Go to Previous Problem",
      section: "Navigate",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    // ── Prover ─────────────────────────────────────────────────────────────────
    // Everything here is gated on the caret standing in a hole, so the palette
    // stays quiet unless there is actually a goal under the cursor.
    {
      id: "prover.hole-intro",
      title: "Intro at Hole",
      section: "Prover",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "prover.hole-split",
      title: "Split at Hole",
      section: "Prover",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "prover.hole-fill",
      title: "Fill Hole",
      section: "Prover",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "prover.open-in-harpoon",
      title: "Open Hole in Harpoon",
      section: "Prover",
      scope: "editor",
      keybindable: true,
      palette: true,
      ex: ["harpoon"],
      styles: { vim: "always" }
    },
    // Case completion (docs/case-completion.md). The missing cases of a proof are filled
    // in the background and drawn as faint arms; these act on the one whose ghost hangs
    // from the caret's line, else on every one of the proof under the caret. Gated on
    // there being something to act on, so the palette stays quiet otherwise.
    {
      id: "prover.case-accept",
      title: "Accept Filled Case",
      section: "Prover",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "prover.case-fill",
      title: "Fill This Case",
      section: "Prover",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "prover.case-dismiss",
      title: "Dismiss Filled Case",
      section: "Prover",
      scope: "editor",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    // Reading the proof state, from the editor. Not gated on standing IN a hole:
    // "how many are left" is a question you ask from anywhere in the file.
    {
      id: "prover.count-holes",
      title: "Count Holes",
      section: "Prover",
      scope: "editor",
      keybindable: true,
      palette: true,
      ex: ["holes"],
      styles: { vim: "always" }
    },
    {
      id: "prover.goal-at-cursor",
      title: "Show Goal at Cursor",
      section: "Prover",
      scope: "editor",
      keybindable: true,
      palette: true,
      ex: ["goal"],
      styles: { vim: "always" }
    },
    // Driving the Harpoon lab itself. `when()` resolves the session the user is
    // looking at (`Harpoon.activeSession`), so with no lab open these vanish from
    // the palette rather than reporting a failure.
    {
      id: "harpoon.next-goal",
      title: "Next Goal",
      section: "Prover",
      scope: "global",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "harpoon.prev-goal",
      title: "Previous Goal",
      section: "Prover",
      scope: "global",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "harpoon.undo-move",
      title: "Undo Proof Move",
      section: "Prover",
      scope: "global",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "harpoon.redo-move",
      title: "Redo Proof Move",
      section: "Prover",
      scope: "global",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "harpoon.orca-start",
      title: "Run Orca",
      section: "Prover",
      scope: "global",
      keybindable: true,
      palette: true,
      ex: ["orca"],
      styles: { vim: "always" }
    },
    {
      id: "harpoon.orca-pause",
      title: "Pause Orca",
      section: "Prover",
      scope: "global",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    {
      id: "harpoon.orca-absorb",
      title: "Take Over from Orca",
      section: "Prover",
      scope: "global",
      keybindable: true,
      palette: true,
      styles: { vim: "always" }
    },
    // ── Run ────────────────────────────────────────────────────────────────────
    // What the Run button does: a suite member runs the suite up to and including
    // itself; an isolated file runs alone. The status segment uses this so it can
    // never be a weaker Run than the button beside it.
    { id: "run.default", title: "Run", section: "Run", scope: "global", palette: true, keybindable: true },
    { id: "run.file", title: "Run File", section: "Run", scope: "global", palette: true, keybindable: true, ex: ["run"] },
    { id: "run.here", title: "Run Suite to Here", section: "Run", scope: "global", palette: true, keybindable: true },
    { id: "run.module", title: "Run Suite", section: "Run", scope: "global", palette: true, keybindable: true, ex: ["runs"] },
    { id: "run.project", title: "Run Project", section: "Run", scope: "global", palette: true, keybindable: true, ex: ["runp"] },
    { id: "run.stop", title: "Stop Run", section: "Run", scope: "global", palette: true, keybindable: true },
    { id: "run.clear-output", title: "Clear Output", section: "Run", scope: "global", palette: true, keybindable: true },
    // ── View ───────────────────────────────────────────────────────────────────
    { id: "view.theme", title: "Toggle Theme", section: "View", scope: "global", palette: true, keybindable: true },
    { id: "view.explorer", title: "Toggle Explorer", section: "View", scope: "global", palette: true, keybindable: true },
    { id: "view.reveal-file", title: "Reveal in Explorer", section: "View", scope: "global", palette: true, keybindable: true },
    { id: "view.library", title: "Toggle Library", section: "View", scope: "global", palette: true, keybindable: true },
    { id: "view.harpoon", title: "Toggle Harpoon", section: "View", scope: "global", palette: true, keybindable: true },
    // The `⟲` widget in the status strip is the same panel; a surface you can only
    // reach by clicking is one the palette and the `:` line cannot offer.
    { id: "view.edit-history", title: "Toggle Edit History", section: "View", scope: "global", palette: true, keybindable: true, ex: ["undolist"] },
    // The checks Calf adds, in a .calf file's Beluga reading: hidden first, shown on request
    // (calf/contract.md D15). The button in the reading's header, offered while it has elaborated.
    { id: "calf.toggle-checks", title: "Toggle Calf's Checks", section: "View", scope: "global", palette: true, keybindable: true },
    { id: "view.settings", title: "Open Settings\u2026", section: "View", scope: "global", palette: true, keybindable: true },
    { id: "fold.all", title: "Fold All", section: "View", scope: "editor", palette: true, keybindable: true },
    { id: "fold.unfold-all", title: "Unfold All", section: "View", scope: "editor", palette: true, keybindable: true },
    // ── Settings ───────────────────────────────────────────────────────────────
    // Generated from `command-settings.mjs`: one declaration behind the palette
    // row, the bindable chord and Vim's `:set`.
    ...settingEntries(),
    // The line's way in. Not in the palette: without an argument it does nothing,
    // and each preference already has its own palette row above.
    {
      id: "settings.set",
      title: "Set Option",
      section: "Settings",
      scope: "global",
      palette: false,
      keybindable: false,
      ex: ["set", "se"],
      args: [{ kind: "option", label: "option" }]
    },
    // ── Account ────────────────────────────────────────────────────────────────
    // The avatar's and the cloud's actions, by name (js/account/). Each is
    // available only where it works: no server, no sign-in; signed out, no sync.
    { id: "account.sign-in", title: "Sign In with GitHub", section: "Account", scope: "global", palette: true, keybindable: true },
    { id: "account.sign-out", title: "Sign Out", section: "Account", scope: "global", palette: true, keybindable: true },
    { id: "sync.now", title: "Sync Now", section: "Account", scope: "global", palette: true, keybindable: true },
    { id: "sync.review", title: "Review Differences", section: "Account", scope: "global", palette: true, keybindable: true },
    { id: "sync.review-offline", title: "Review Changes Made Offline", section: "Account", scope: "global", palette: true, keybindable: true },
    // ── Tools ──────────────────────────────────────────────────────────────────
    // Not keybindable: `nav.anywhere` owns Mod+K. The literal `shortcut` is the
    // palette's own display fallback for an entry with no chord of its own.
    // Fullscreen + `navigator.keyboard.lock()`. Measured by hand: under lock the
    // ten reserved chords reach the page AND their browser actions do not fire.
    { id: "keys.full-keyboard", title: "Toggle Full Keyboard", section: "Tools", scope: "global", palette: true, keybindable: true, ex: ["fullkeys"] },
    // Generated from `describe()`, so it is the keymap rather than a copy of it.
    // `keys.show-chords` from the original Wave G list folded in here: one sheet
    // that answers "what can I press" beats two that answer half each.
    // ⛔ The ID stays `keys.macros` while the NAME changes. Ids are the stable
    // contract — a user's stored keybindings are keyed by them, and renaming one
    // orphans their chord silently. `:macros` stays an alias for the same reason.
    //
    // The name had to change: "macro" already means a recorded keystroke sequence
    // in both Vim (`q`/`@`) and Emacs (`C-x (`), and Vim's works here — the strip
    // prints `recording @a` while you record one. A window listing pressable KEYS
    // cannot also be called that.
    {
      id: "keys.macros",
      title: "Available Keys\u2026",
      section: "Tools",
      scope: "global",
      palette: true,
      keybindable: true,
      ex: ["keys", "help", "macros"]
    },
    /**
     * Reload the page.
     *
     * ⛔ A real command, because it is a real thing people do — and because
     * everything BelJar can do must be reachable BY NAME. It was reachable only by
     * the browser's own chord, which means it existed for the mouse and for F5 and
     * for nobody typing `:`.
     *
     * ⛔ NO DEFAULT CHORD — and NOT because the browser has `Ctrl+R`. It does not:
     * the hand audit (`scripts/chord-audit.html`, every Ctrl+letter, Chrome 152 /
     * Windows 11) measured it ARRIVING, which is why it is absent from
     * `BROWSER_RESERVED_PC`. Emacs proves the point by taking it — `C-r` is bound
     * to reverse-search there.
     *
     * The real reason is that it is spoken for in two of the three styles, by the
     * ⛔ rule that a style policy is a claim about the PACKAGE'S keymap:
     *   vim    `<C-r>` is REDO, in the package's own table.
     *   emacs  `C-r` is reverse-search, re-pointed at BelJar's search line.
     * So a default could only be Standard-only — a chord that shadows the
     * browser's own reload to do what the browser's own reload already does,
     * since `beforeunload` flushes on that path too. Bindable if someone wants
     * it; not worth a default.
     *
     * The work is safe: `beforeunload`, `pagehide` and `visibilitychange` all
     * flush every buffer to storage, so a reload loses nothing.
     */
    { id: "app.reload", title: "Reload BelJar", section: "Tools", scope: "global", palette: true, keybindable: true, ex: ["reload", "refresh"] },
    // Home: your projects and the account (index.html). The house button in the
    // header is this command; the brand reloads the page.
    { id: "app.home", title: "Go Home", section: "Tools", scope: "global", palette: true, keybindable: true, ex: ["home"] },
    { id: "app.report-issue", title: "Report an Issue", section: "Tools", scope: "global", palette: true, keybindable: true },
    { id: "cmdline.repeat", title: "Repeat Last Command", section: "Tools", scope: "global", palette: true, keybindable: true },
    { id: "cmdline.open", title: "Command Line", section: "Tools", scope: "global", palette: true, keybindable: true },
    { id: "tools.palette", title: "Open Command Palette", section: "Tools", scope: "global", palette: true, shortcut: "Mod+K" },
    { id: "tools.graph", title: "Open Dependency Graph", section: "Tools", scope: "global", palette: true, keybindable: true, ex: ["graph"] },
    { id: "tools.inspector", title: "Open Inspector", section: "Tools", scope: "global", palette: true, keybindable: true },
    {
      id: "tools.commands",
      title: "Run Command\u2026",
      section: "Tools",
      scope: "global",
      // ⛔ NOT `Mod+Shift+P`. That was the shipped chord until `scripts/chord-audit.html`
      // measured Chrome on Windows taking it before the page ever sees it — a
      // default that simply did nothing for half our users. `Alt+X` was measured
      // arriving, and it reads as "execute a command" to anyone who has met M-x.
      defaultSpec: "Alt+X",
      // ⚠ Alt is Option on a Mac and composes characters — Option+X types "≈", so
      // the Windows chord cannot carry over. Cmd+Shift+P is free there (Chrome's
      // incognito chord is Cmd+Shift+N) and is what every editor uses anyway.
      macDefaultSpec: "Mod+Shift+P",
      keybindable: true,
      // …which is exactly what Emacs binds it to, so Emacs' own M-x wins there.
      styles: { emacs: "off" }
    }
  ];
  var HOME_TOO = [
    "project.new",
    "file.import-folder",
    "nav.anywhere",
    "view.theme",
    "account.sign-in",
    "account.sign-out",
    "sync.now",
    "sync.review",
    "sync.review-offline",
    "app.reload",
    "app.report-issue",
    "tools.palette",
    "tools.commands"
  ];
  var CATALOG = ROWS2.map((row) => Object.assign({ pages: HOME_TOO.includes(row.id) ? "both" : "editor" }, row));

  // js/commands/command-shadows.mjs
  var STYLE_TAKES = {
    emacs: [
      { spec: "Mod+F", key: "C-f", runs: "forward-char" },
      // ⛔ Emacs binds `C-z` to undo and `ensureEmacsUndoBridge` re-binds that same
      // spec to BelJar's history — so Ctrl+Z under Emacs IS Undo, reached through
      // Emacs' own key. `sameCommand`, like `M-x`, because nothing is lost.
      { spec: "Mod+Z", key: "C-z", runs: "undo", sameCommand: "edit.undo" },
      // ⛔ Not a no-op: the package binds `C-x C-p|C-x h` to selectAll, and
      // `probe-keymap.mjs` measures it selecting the whole document. A remembered
      // claim about a dependency once told Emacs users a working chord did not
      // exist. Read the package's key table, do not recall it.
      { spec: "Mod+A", key: "C-a", runs: "move-beginning-of-line" },
      { spec: "Control+Space", key: "C-Space", runs: "set-mark-command" },
      { spec: "Mod+Y", key: "C-y", runs: "yank" },
      { spec: "Mod+/", key: "C-/", runs: "undo" },
      { spec: "Mod+K", key: "C-k", runs: "kill-line" },
      // ⛔ `C-g` is the one chord an Emacs user presses to get OUT of something.
      // BelJar's Go to Line ships on `Mod+G` — the universal IDE chord — so under
      // Emacs it stands aside and answers to `M-g g`, Emacs' own goto-map.
      { spec: "Mod+G", key: "C-g", runs: "keyboard-quit" },
      // ⛔ A PREFIX takes the chord as surely as a command does. `C-x` and `C-c`
      // are not in the package's key table — they are chain heads — so a table
      // built by reading `emacsKeys` alone missed them, and Cut and Copy went on
      // advertising Ctrl+X and Ctrl+C under Emacs with no tag on either.
      { spec: "Mod+X", key: "C-x", runs: "the C-x prefix" },
      { spec: "Mod+C", key: "C-c", runs: "the C-c prefix" },
      { spec: "Mod+V", key: "C-v", runs: "scroll-up-command" },
      { spec: "Alt+Shift+F", key: "S-M-f", runs: "forward-word, selecting" },
      // ⛔ `M-x` IS Run Command — Emacs reaches the same command through its own
      // binding. `sameCommand` stops it reading as a loss, because nothing is lost.
      { spec: "Alt+X", key: "M-x", runs: "execute-extended-command", sameCommand: "tools.commands" }
    ],
    // Vim takes no chord for itself: what it does is make BelJar's chords
    // Insert-only, which is a MODE caveat and carries its own tag.
    vim: []
  };
  var INSERT_ALTERNATIVE = {
    vim: {
      "edit.undo": "u",
      "edit.redo": "C-r",
      "edit.find": "/",
      // The kill-ring answer, not the chord: in Normal mode Vim's own operators
      // are what cut, copy and paste, and the chords belong to Vim there.
      "edit.cut": "d",
      "edit.copy": "y",
      "edit.paste": "p"
    }
  };
  var STYLE_CHORDS = {
    emacs: {
      "edit.find": "C-s",
      "edit.select-all": "C-x h",
      "edit.redo": "C-S-z",
      "edit.format": "C-c q",
      "tools.commands": "M-x",
      "nav.anywhere": "C-x C-f",
      // Emacs' own goto-map. `M-g` alone is the prefix; `M-g g` and `M-g M-g`
      // both land here, exactly as they do in Emacs.
      "nav.goto-line": "M-g g",
      // Emacs' own kmacro keys, running BelJar's one macro engine.
      "macro.record": "C-x (",
      "macro.replay": "C-x e"
    },
    vim: {}
  };
  var STYLE_NAME = { emacs: "Emacs", vim: "Vim" };
  function readableStyleChord(keys) {
    const raw = String(keys == null ? "" : keys).trim();
    if (!raw) return "";
    if (raw.indexOf(" ") >= 0) return raw.split(/\s+/).map(readableStyleChord).join(" ");
    if (raw.indexOf("-") < 0) return raw.length === 1 ? raw.toUpperCase() : raw;
    const parts = raw.split("-");
    const last = parts.pop();
    const mods = parts.map((p) => ({ C: "Ctrl", S: "Shift", M: "Alt" })[p] || p);
    const rank = { Ctrl: 0, Alt: 1, Shift: 2 };
    mods.sort((a, b) => (rank[a] ?? 9) - (rank[b] ?? 9));
    const name = last === "Space" ? "Space" : last.length === 1 ? last.toUpperCase() : last;
    return mods.concat([name]).join("+");
  }
  function specFromStyleKey(key) {
    const raw = String(key == null ? "" : key).trim();
    if (!raw || /\s/.test(raw)) return "";
    const sep = raw.indexOf("-") >= 0 ? "-" : "+";
    const parts = raw.split(sep);
    const last = parts.pop();
    if (!last) return "";
    const mods = { Mod: false, Alt: false, Shift: false };
    for (const part of parts) {
      if (part === "C" || part === "Ctrl" || part === "Mod") mods.Mod = true;
      else if (part === "M" || part === "Alt") mods.Alt = true;
      else if (part === "S" || part === "Shift") mods.Shift = true;
      else return "";
    }
    if (!mods.Mod && !mods.Alt && !mods.Shift) return "";
    const out = [];
    if (mods.Mod) out.push("Mod");
    if (mods.Alt) out.push("Alt");
    if (mods.Shift) out.push("Shift");
    out.push(last.length === 1 ? last.toUpperCase() : last);
    return out.join("+");
  }
  function chordInStyle(described) {
    if (!described) return "";
    if (described.styleChord) return described.styleChord;
    if (described.availableInStyle === false) return "";
    if (described.shadow && described.shadow.kind === "shadowed") return "";
    return described.chord || "";
  }
  function takesChord(style, spec) {
    if (!spec) return null;
    const table = STYLE_TAKES[style] || [];
    for (const entry of table) {
      if (entry.spec === spec) return entry;
    }
    return null;
  }
  function chordShadow(opts) {
    const style = opts.style;
    if (!STYLE_NAME[style]) return null;
    const name = STYLE_NAME[style];
    if (opts.policy === "insert-only") {
      const instead = (INSERT_ALTERNATIVE[style] || {})[opts.commandId] || "";
      return {
        kind: "insert",
        tag: "insert",
        instead,
        tip: instead ? `Only while you are typing. In Normal mode, press ${instead}.` : `Only while you are typing, not in ${name}'s Normal mode.`
      };
    }
    const spec = opts.spec || "";
    const label = opts.label || spec;
    const taken = takesChord(style, spec);
    if (taken && taken.sameCommand !== opts.commandId) {
      return {
        kind: "shadowed",
        tag: "shadowed",
        key: taken.key,
        runs: taken.runs,
        // ⛔ A statement about the CHORD, naming both claimants. Never "without
        // Emacs this command would be…" — that describes a world you are not in.
        tip: `${name} uses ${label} for ${taken.runs}.`
      };
    }
    if (!opts.fromStyle) return null;
    const owner = typeof opts.baseOwnerOf === "function" ? opts.baseOwnerOf(spec) : null;
    if (owner && owner.id !== opts.commandId) {
      return {
        kind: "shadowing",
        tag: "shadowing",
        owner: owner.id,
        tip: `${name} uses ${label} here. In Standard, ${label} is ${owner.title}.`
      };
    }
    return null;
  }

  // js/commands/command-context.mjs
  function editingStyle() {
    try {
      const v = Settings.get("keymapStyle");
      return v === "vim" || v === "emacs" ? v : "default";
    } catch (_) {
      return "default";
    }
  }

  // js/commands/command-names.mjs
  var MX_PREFIX = "beljar-";
  function mxNameFor(id, explicit) {
    if (explicit) return String(explicit);
    const slug = String(id == null ? "" : id).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return slug ? MX_PREFIX + slug : "";
  }
  function exNamesFor(ex) {
    const raw = ex == null ? [] : Array.isArray(ex) ? ex : [ex];
    const out = [];
    for (const name of raw) {
      const clean = String(name == null ? "" : name).trim().replace(/^:+/, "");
      if (clean && out.indexOf(clean) < 0) out.push(clean);
    }
    return out;
  }
  function titleFor(id, explicit) {
    if (explicit) return String(explicit);
    const tail = String(id == null ? "" : id).split(".").pop() || "";
    const words = tail.replace(/[-_]+/g, " ").trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : String(id || "");
  }

  // js/commands/command-registry.mjs
  var global = globalThis;
  var POLICIES = ["off", "yield", "insert-only", "always"];
  var DEFAULT_POLICY = "always";
  var order = [];
  var byId = /* @__PURE__ */ Object.create(null);
  var version = 0;
  function currentPage() {
    const routes = global.Routes;
    if (!routes || typeof routes.pageOf !== "function" || !global.location) return null;
    return routes.pageOf(global.location) === "edit" ? "editor" : "home";
  }
  function runsOn(cmd, page) {
    return !page || cmd.pages === "both" || cmd.pages === page;
  }
  function normalize(record) {
    const id = String(record.id);
    return Object.assign({}, record, {
      id,
      title: titleFor(id, record.title),
      section: record.section || "",
      scope: record.scope || "global",
      pages: record.pages === "home" || record.pages === "both" ? record.pages : "editor",
      keybindable: !!record.keybindable,
      palette: !!record.palette,
      cmdline: record.cmdline === false ? false : true,
      ex: exNamesFor(record.ex),
      mx: mxNameFor(id, record.mx),
      styles: record.styles || null
    });
  }
  function define(desc) {
    if (!desc || typeof desc !== "object") return false;
    const id = desc.id == null ? "" : String(desc.id);
    if (!id) return false;
    const prev = byId[id];
    if (!prev) order.push(id);
    const next = normalize(Object.assign({}, prev || {}, desc, { id }));
    if (!runsOn(next, currentPage())) {
      delete next.run;
      delete next.when;
      delete next.preview;
    }
    byId[id] = next;
    version += 1;
    return true;
  }
  function defineAll(list2) {
    if (!Array.isArray(list2)) return 0;
    let n = 0;
    for (const desc of list2) if (define(desc)) n += 1;
    return n;
  }
  function attach(id, behaviour) {
    if (!id || !behaviour) return false;
    const patch = { id: String(id) };
    if (typeof behaviour.run === "function") patch.run = behaviour.run;
    if (typeof behaviour.when === "function") patch.when = behaviour.when;
    if (typeof behaviour.preview === "function") patch.preview = behaviour.preview;
    return define(patch);
  }
  function unregister(id) {
    const key = String(id == null ? "" : id);
    if (!byId[key]) return false;
    delete byId[key];
    const at = order.indexOf(key);
    if (at >= 0) order.splice(at, 1);
    version += 1;
    return true;
  }
  function get(id) {
    return byId[String(id == null ? "" : id)] || null;
  }
  function has(id) {
    return !!get(id);
  }
  function isAvailable(cmd, ctx) {
    if (!cmd || typeof cmd.when !== "function") return true;
    try {
      return !!cmd.when(ctx);
    } catch (_) {
      return false;
    }
  }
  function list(filter) {
    const f = filter || {};
    const out = [];
    for (const id of order) {
      const cmd = byId[id];
      if (!cmd) continue;
      if (f.palette === true && !cmd.palette) continue;
      if (f.keybindable === true && !cmd.keybindable) continue;
      if (f.cmdline === true && !cmd.cmdline) continue;
      if (f.runnable === true && typeof cmd.run !== "function") continue;
      if (f.scope && cmd.scope !== f.scope) continue;
      if (f.page && !runsOn(cmd, f.page)) continue;
      if (f.section && cmd.section !== f.section) continue;
      if (f.available === true && !isAvailable(cmd, f.ctx)) continue;
      out.push(cmd);
    }
    return out;
  }
  function idsWithStyle(style, policy) {
    const out = [];
    for (const id of order) {
      const cmd = byId[id];
      if (cmd && cmd.styles && cmd.styles[style] === policy) out.push(id);
    }
    return out;
  }
  function styleFor(id, style) {
    const cmd = get(id);
    if (!cmd || !cmd.styles) return DEFAULT_POLICY;
    const p = cmd.styles[style];
    return POLICIES.indexOf(p) >= 0 ? p : DEFAULT_POLICY;
  }
  function styleChordFor(id, style) {
    return readableStyleChord((STYLE_CHORDS[style] || {})[id] || "");
  }
  function baseOwnerOf(spec, exceptId) {
    const KB = global.Keybindings;
    if (!spec || !KB || typeof KB.findConflict !== "function") return null;
    const id = KB.findConflict(spec, exceptId);
    if (!id) return null;
    const cmd = get(id);
    return cmd ? { id, title: cmd.title } : null;
  }
  function describe(id, opts) {
    const cmd = get(id);
    if (!cmd) return null;
    const o = opts || {};
    const style = o.style || "default";
    const KB = global.Keybindings;
    let spec = "";
    let chord = "";
    if (KB && typeof KB.has === "function" && KB.has(cmd.id)) {
      spec = KB.resolve(cmd.id, o.isMac) || "";
      chord = KB.labelFor(cmd.id, o.isMac) || "";
    } else if (cmd.shortcut && KB && typeof KB.formatShortcut === "function") {
      spec = KB.normalizeSpec ? KB.normalizeSpec(cmd.shortcut) : "";
      chord = KB.formatShortcut(cmd.shortcut, o.isMac) || "";
    }
    const policy = styleFor(cmd.id, style);
    const styleChord = styleChordFor(cmd.id, style);
    const showingStyle = o.showing === "style" && !!styleChord;
    const shownSpec = showingStyle ? specFromStyleKey(styleChord) : spec;
    const shownLabel = showingStyle ? styleChord : chord;
    return {
      id: cmd.id,
      title: cmd.title,
      section: cmd.section,
      scope: cmd.scope,
      chord,
      spec,
      styleChord,
      ex: cmd.ex.slice(),
      mx: cmd.mx,
      keybindable: cmd.keybindable,
      palette: cmd.palette,
      runnable: typeof cmd.run === "function",
      policy,
      availableInStyle: policy !== "off",
      shadow: chordShadow({
        style,
        policy,
        commandId: cmd.id,
        spec: shownSpec,
        label: shownLabel,
        fromStyle: showingStyle,
        baseOwnerOf: (s) => baseOwnerOf(s, cmd.id)
      })
    };
  }
  function defaults() {
    return list({ keybindable: true }).map((c) => ({
      id: c.id,
      title: c.title,
      section: c.section,
      scope: c.scope,
      defaultSpec: c.defaultSpec || "",
      macDefaultSpec: c.macDefaultSpec || ""
    }));
  }
  function run(id, ctx) {
    const cmd = get(id);
    if (!cmd || typeof cmd.run !== "function") return false;
    if (!isAvailable(cmd, ctx)) return false;
    return cmd.run(ctx) !== false;
  }
  defineAll(CATALOG);
  var Commands2 = {
    define,
    defineAll,
    attach,
    unregister,
    get,
    has,
    list,
    describe,
    defaults,
    run,
    styleFor,
    idsWithStyle,
    /** 'home' | 'editor', or null with no page (tests). */
    page: currentPage,
    /** Whether `id` runs on this page (its `pages` in the catalogue). */
    runsHere(id) {
      const cmd = get(id);
      return !!cmd && runsOn(cmd, currentPage());
    },
    // The preference table, so the editor's `:set` resolves through the same
    // source as the palette rows without importing across the bundle seam.
    settings: {
      list: () => SETTINGS2.slice(),
      find: findSetting,
      next: nextValue,
      nearest: nearestSetting,
      id: settingId,
      parse: parseSet,
      describe: describeChange,
      candidates: optionCandidates
    },
    /**
     * The tag for an arbitrary chord shown for a command — for surfaces that
     * render a style's OWN maps (`gd`, `C-x C-s`) rather than a catalogue chord.
     *
     * ⛔ One entry point, so nothing else decides when a chord is contested.
     */
    chordShadowFor(opts) {
      const o = opts || {};
      const cmd = get(o.commandId);
      return chordShadow({
        style: o.style,
        policy: "always",
        commandId: o.commandId,
        spec: specFromStyleKey(o.keys),
        label: o.keys,
        // Always: this entry point only ever describes a STYLE's own map.
        fromStyle: true,
        baseOwnerOf: (s) => baseOwnerOf(s, cmd ? cmd.id : null)
      });
    },
    /**
     * The chord that invokes `id` RIGHT NOW, in the style currently in force, or
     * '' when nothing does.
     *
     * ⛔ The one call for a surface that prints a key beside a command's name.
     * `describe().chord` is BelJar's own binding and says nothing about whether the
     * style left it alone — print that under Emacs and the Find row offers Ctrl+F,
     * which Emacs uses for forward-char. A row with no chord is right; a row with a
     * chord that does nothing is not.
     */
    liveChord(id, opts) {
      const o = opts || {};
      const style = o.style || editingStyle();
      return chordInStyle(describe(id, Object.assign({}, o, { style, showing: "style" })));
    },
    isAvailable,
    version: () => version,
    _pure: { normalize, POLICIES, DEFAULT_POLICY, chordShadow, STYLE_TAKES, STYLE_CHORDS, specFromStyleKey, CATALOG }
  };
  global.Commands = Commands2;

  // js/frame/routes.mjs
  var g4 = typeof window !== "undefined" ? window : globalThis;
  var PROJECT_ID = /^p_[0-9a-hjkmnp-tv-z]{26}$/;
  var EDIT_SHORT = /(?:^|\/)edit\/?$/;
  var EDIT_ANY = /(?:^|\/)edit(?:\.html)?\/?$/;
  var PRIVACY_ANY = /(?:^|\/)privacy(?:\.html)?\/?$/;
  var SHARE_PATH = /(?:^|\/)s\/([^/]*)\/?$/;
  var SHARE_PAGE = /(?:^|\/)share(?:\.html)?\/?$/;
  var LIBRARY_PATH = /(?:^|\/)library(?:\/([^/.]*))?\/?$/;
  var RECORD_ID = /^(?:[a-z0-9][a-z0-9-]{0,47}|[A-Za-z0-9_-]{22})$/;
  var SHARE_ID = /^[A-Za-z0-9_-]{22}$/;
  function short() {
    if (g4.BELJAR_DEPLOYED) return true;
    const path = g4.location && typeof g4.location.pathname === "string" ? g4.location.pathname : "";
    return EDIT_SHORT.test(path) || SHARE_PATH.test(path) || LIBRARY_PATH.test(path);
  }
  function query(pairs) {
    const parts = [];
    for (const [k, v] of pairs) if (v) parts.push(k + "=" + encodeURIComponent(v));
    return parts.length ? "?" + parts.join("&") : "";
  }
  function startsOnLast() {
    const S = g4.Settings;
    try {
      return !!S && typeof S.get === "function" && S.get("startPage") === "last";
    } catch (_) {
      return false;
    }
  }
  function homeUrl(opts) {
    const base = short() ? "/" : "index.html";
    if (opts && opts.open) return base + query([["open", opts.open]]);
    if (opts && opts.copy) return base + query([["copy", opts.copy]]);
    if (opts && opts.join) return base + query([["join", opts.join]]);
    return base + (startsOnLast() ? "?home" : "");
  }
  function editUrl(pid) {
    return (short() ? "/edit" : "edit.html") + query([["p", pid]]);
  }
  function privacyUrl() {
    return short() ? "/privacy" : "privacy.html";
  }
  function shareUrl(id, absolute) {
    const rel = short() ? "/s/" + encodeURIComponent(id) : "share.html" + query([["s", id]]);
    if (!absolute) return rel;
    try {
      return new URL(rel, g4.location && g4.location.href ? g4.location.href : "https://beljar.deanbarry.com/").href;
    } catch (_) {
      return rel;
    }
  }
  function libraryUrl(id, absolute) {
    const rel = short() ? "/library" + (id ? "/" + encodeURIComponent(id) : "") : "index.html?library" + (id ? "=" + encodeURIComponent(id) : "");
    if (!absolute) return rel;
    try {
      return new URL(rel, g4.location && g4.location.href ? g4.location.href : "https://beljar.deanbarry.com/").href;
    } catch (_) {
      return rel;
    }
  }
  function joinUrl(id, absolute) {
    const rel = short() ? "/j/" + encodeURIComponent(id) : "index.html" + query([["join", id]]);
    if (!absolute) return rel;
    try {
      return new URL(rel, g4.location && g4.location.href ? g4.location.href : "https://beljar.deanbarry.com/").href;
    } catch (_) {
      return rel;
    }
  }
  function signInUrl(loc) {
    const l = loc || g4.location;
    const back = l ? String(l.pathname || "/") + String(l.search || "") : "/";
    return "/api/auth/github/start" + query([["return", back]]);
  }
  function pageOf(loc) {
    const p = String(loc && loc.pathname || "");
    if (EDIT_ANY.test(p)) return "edit";
    if (SHARE_PATH.test(p) || SHARE_PAGE.test(p)) return "share";
    if (LIBRARY_PATH.test(p)) return "library";
    if (!EDIT_ANY.test(p) && !PRIVACY_ANY.test(p) && hasParam(loc, "library")) return "library";
    return PRIVACY_ANY.test(p) ? "privacy" : "home";
  }
  function projectParam(loc, name) {
    const pairs = String(loc && loc.search || "").replace(/^\?/, "").split("&");
    for (const pair of pairs) {
      const eq = pair.indexOf("=");
      if (eq === -1 || pair.slice(0, eq) !== name) continue;
      let v = pair.slice(eq + 1);
      try {
        v = decodeURIComponent(v);
      } catch (_) {
        return null;
      }
      return PROJECT_ID.test(v) ? v : null;
    }
    return null;
  }
  function projectOf(loc) {
    return pageOf(loc) === "edit" ? projectParam(loc, "p") : null;
  }
  function hasParam(loc, name) {
    return String(loc && loc.search || "").replace(/^\?/, "").split("&").some((pair) => pair === name || pair.startsWith(name + "="));
  }
  function param(loc, name) {
    for (const pair of String(loc && loc.search || "").replace(/^\?/, "").split("&")) {
      const eq = pair.indexOf("=");
      if (eq === -1 || pair.slice(0, eq) !== name) continue;
      try {
        return decodeURIComponent(pair.slice(eq + 1));
      } catch (_) {
        return null;
      }
    }
    return null;
  }
  function shareOf(loc) {
    if (pageOf(loc) !== "share") return null;
    const m = SHARE_PATH.exec(String(loc.pathname || ""));
    let id = m ? m[1] : param(loc, "s");
    if (m) {
      try {
        id = decodeURIComponent(id);
      } catch (_) {
        return null;
      }
    }
    return id && SHARE_ID.test(id) ? id : null;
  }
  function recordOf(loc) {
    if (pageOf(loc) !== "library") return null;
    const m = LIBRARY_PATH.exec(String(loc.pathname || ""));
    let id = m && m[1] ? m[1] : param(loc, "library");
    if (m && m[1]) {
      try {
        id = decodeURIComponent(id);
      } catch (_) {
        return null;
      }
    }
    return id && RECORD_ID.test(id) ? id : null;
  }
  function copyOf(loc) {
    if (pageOf(loc) !== "home") return null;
    const id = param(loc, "copy");
    return id && SHARE_ID.test(id) ? id : null;
  }
  function joinOf(loc) {
    if (pageOf(loc) !== "home") return null;
    const id = param(loc, "join");
    return id && SHARE_ID.test(id) ? id : null;
  }
  function pendingOf(loc) {
    return pageOf(loc) === "home" ? projectParam(loc, "open") : null;
  }
  var ISSUES_URL = "https://github.com/dpbarry/bel-jar/issues";
  var CONTACT_EMAIL = "dean.barry@mail.mcgill.ca";
  var CONTACT_URL = "mailto:" + CONTACT_EMAIL;
  function reportIssue() {
    if (typeof g4.open === "function") g4.open(ISSUES_URL, "_blank", "noopener");
  }
  function go(url, opts) {
    if (!g4.location) return;
    if (opts && opts.replace) g4.location.replace(url);
    else g4.location.assign(url);
  }
  function settle(url) {
    const h = g4.history;
    const l = g4.location;
    if (!h || !l || typeof h.replaceState !== "function") return false;
    const u = String(url);
    h.replaceState(h.state, "", u.includes("#") ? u : u + String(l.hash || ""));
    return true;
  }
  function show(url) {
    const h = g4.history;
    if (!h || typeof h.pushState !== "function") return false;
    h.pushState(null, "", url);
    return true;
  }
  function nameProject(pid) {
    const l = g4.location;
    if (!l || pageOf(l) !== "edit" || projectOf(l) === pid) return false;
    return settle(editUrl(pid));
  }
  var Routes = {
    PROJECT_ID,
    SHARE_ID,
    RECORD_ID,
    ISSUES_URL,
    CONTACT_URL,
    homeUrl,
    editUrl,
    privacyUrl,
    shareUrl,
    joinUrl,
    libraryUrl,
    signInUrl,
    pageOf,
    projectOf,
    pendingOf,
    shareOf,
    copyOf,
    joinOf,
    recordOf,
    go,
    show,
    settle,
    nameProject,
    reportIssue
  };
  g4.Routes = Routes;

  // js/commands/shared-commands.mjs
  var g5 = globalThis;
  function attachSharedCommands(page) {
    const say = page && typeof page.say === "function" ? page.say : () => {
    };
    const applied = page && typeof page.applied === "function" ? page.applied : () => {
    };
    const on = (id, run2, when) => Commands2.attach(id, when ? { run: run2, when } : { run: run2 });
    const account = () => g5.Account || null;
    const sync = () => g5.Persist && typeof g5.Persist.syncSummary === "function" ? g5.Persist.syncSummary() : null;
    on("account.sign-in", () => account().signIn(), () => !!account() && account().available() && !account().user());
    on("account.sign-out", () => account().signOut(), () => !!account() && !!account().user());
    on("sync.now", () => g5.Persist.confirmSynced(), () => {
      const s = sync();
      return !!s && s.signedIn && s.state !== "offline" && s.state !== "held";
    });
    on("sync.review", () => g5.SyncUI.review(), () => {
      const s = sync();
      return !!s && s.differs.length > 0;
    });
    on("sync.review-offline", () => g5.SyncUI.reviewOffline(), () => {
      const s = sync();
      return !!s && s.state === "held";
    });
    on("view.theme", () => g5.Frame.toggleTheme());
    on("app.report-issue", () => Routes.reportIssue());
    on("tools.palette", () => g5.CommandPalette.open());
    for (const spec of SETTINGS2) {
      const id = settingId(spec.slug);
      if (!Commands2.runsHere(id)) continue;
      on(id, () => {
        const res = applyValue(g5.Settings, spec, void 0);
        if (res.applied) applied(spec);
        say(res.message);
        return res.ok;
      }, spec.needs === "server" ? serverAnswers : void 0);
    }
  }

  // js/app/app-command-palette.mjs
  function create10(deps) {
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
      const on = (id, run2, when) => Commands2.attach(id, when ? { run: run2, when } : { run: run2 });
      const say = (text) => {
        if (typeof StatusStrip !== "undefined" && StatusStrip.setMessage) StatusStrip.setMessage(text);
      };
      const reapplyPrefs = () => {
        if (typeof BelEditor !== "undefined" && BelEditor.applyEditorPrefs) BelEditor.applyEditorPrefs();
      };
      attachSharedCommands({ say, applied: reapplyPrefs });
      const runSet = (argText) => {
        const res = runSetOn(Settings, argText);
        if (res.applied) reapplyPrefs();
        say(res.message);
        return res.ok;
      };
      Commands2.runSet = runSet;
      const currentEditor = () => window.CurrentEditor;
      const editorLacks = (id) => {
        const e = currentEditor();
        return !!(e && e.lacks && typeof e.lacks.has === "function" && e.lacks.has(id));
      };
      const onEditor = (id, fn, ready) => Commands2.attach(id, {
        run: () => {
          const e = currentEditor();
          if (!e) return false;
          if (typeof e.focus === "function") e.focus();
          return fn(e);
        },
        when: () => {
          const e = currentEditor();
          if (!e || editorLacks(id)) return false;
          return ready ? !!ready(e) : true;
        }
      });
      const holeAtCaret = (e) => typeof e.holeAtCursor === "function" ? e.holeAtCursor() : null;
      const caretHead = (e) => {
        const view = typeof e.getView === "function" ? e.getView() : null;
        return view ? view.state.selection.main.head : null;
      };
      const openTabIds = () => {
        if (typeof Persist.getOpenFileIds !== "function") return [];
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
      on("project.new", () => newProject());
      on("file.new", () => newFile());
      on("file.upload", () => fileInputEl.click());
      on("file.upload-folder", () => uploadFolderInputEl.click());
      on("file.import-folder", () => folderInputEl.click());
      on("file.download", downloadCurrentFile);
      on("project.download", () => downloadProject(), () => (Persist.listFiles() || []).length > 0);
      on("project.history", () => window.VersionHistory.open(), () => !!window.VersionHistory && window.VersionHistory.available());
      on("project.share", () => window.ShareWindow.open(), () => !!window.ShareWindow && window.ShareWindow.available());
      on("project.publish", () => window.PublishWindow.open(), () => !!window.PublishWindow && window.PublishWindow.available());
      on("tab.next", () => stepTab(1), () => openTabIds().length > 1);
      on("tab.prev", () => stepTab(-1), () => openTabIds().length > 1);
      on(
        "tab.close",
        () => {
          const id = getPersist() ? getPersist().getCurrentFileId() : null;
          if (!id) return false;
          closeFile(id);
          return true;
        },
        () => !!(getPersist() && getPersist().getCurrentFileId())
      );
      const tabsRightOf = () => {
        const ids = openTabIds();
        const at = ids.indexOf(getPersist() ? getPersist().getCurrentFileId() : null);
        return at < 0 ? [] : ids.slice(at + 1);
      };
      const otherTabs = () => {
        const current = getPersist() ? getPersist().getCurrentFileId() : null;
        return openTabIds().filter((id) => id !== current);
      };
      on(
        "tab.close-others",
        () => {
          closeTabsForFiles(otherTabs());
          return true;
        },
        () => otherTabs().length > 0
      );
      on(
        "tab.close-right",
        () => {
          closeTabsForFiles(tabsRightOf());
          return true;
        },
        () => tabsRightOf().length > 0
      );
      on("file.save", () => {
        const p = getPersist();
        if (!p || typeof p.flushCheckpoint !== "function") return false;
        p.flushCheckpoint();
        if (typeof Persist.syncNow === "function") Persist.syncNow();
        const file = Persist.getFileById ? Persist.getFileById(p.getCurrentFileId()) : null;
        say(file && file.name ? "Saved " + file.name : "Saved.");
        return true;
      }, () => !!(getPersist() && getPersist().getCurrentFileId() && typeof getPersist().flushCheckpoint === "function"));
      on("file.open", (ctx) => {
        const wanted = String(ctx && ctx.argText || "").trim();
        if (!wanted) {
          say("Usage: :e <file>");
          return false;
        }
        const files = Persist.listFiles() || [];
        const lower = wanted.toLowerCase();
        const base = (n) => n.slice(n.lastIndexOf("/") + 1).toLowerCase();
        const hit = files.find((f) => f.name.toLowerCase() === lower) || files.find((f) => base(f.name) === lower) || files.find((f) => f.name.toLowerCase().indexOf(lower) >= 0);
        if (!hit) {
          say(`No file matching "${wanted}".`);
          return false;
        }
        switchToFile(hit.id);
        return true;
      });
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
        const cfgName = m.cfg.slice(m.cfg.lastIndexOf("/") + 1);
        say((add ? "Added to " : "Removed from ") + cfgName);
        return true;
      };
      on("suite.add-file", () => editSuite(true), () => {
        const m = membership();
        return !!m && !m.member;
      });
      on("suite.remove-file", () => editSuite(false), () => {
        const m = membership();
        return !!m && m.member;
      });
      on("edit.undo", () => editorExec("undo"));
      on("edit.redo", () => editorExec("redo"));
      on("edit.find", () => editorExec("openSearch"));
      on("edit.search-project", () => CommandPalette.open({ mode: "search" }));
      on("edit.toggle-comment", () => editorExec("toggleComment"));
      on("edit.format", () => editorExec("format"), () => !editorLacks("edit.format"));
      onEditor("edit.rename", (e) => e.rename());
      onEditor("edit.select-all", (e) => e.selectAll());
      on("nav.symbol", () => CommandPalette.open({ mode: "symbols" }), () => !editorLacks("nav.symbol"));
      onEditor("nav.definition", (e) => e.goToDefinition());
      onEditor("nav.references", (e) => e.findReferences());
      onEditor("nav.enclosing-decl", (e) => {
        const head = caretHead(e);
        if (head == null) return false;
        const span = e.getDeclSpan(head);
        if (!span) return false;
        return e.jumpToRange({ from: span.from, to: span.from });
      });
      onEditor("nav.binder", (e) => e.revealBinder());
      onEditor("nav.inspector", (e) => e.revealInInspector());
      onEditor("nav.next-hole", (e) => e.cycleHole(1));
      onEditor("nav.prev-hole", (e) => e.cycleHole(-1));
      onEditor("nav.next-problem", (e) => e.jumpToNextError());
      onEditor("nav.prev-problem", (e) => e.jumpToPrevError());
      onEditor("prover.hole-intro", (e) => e.runHoleIntro(), holeAtCaret);
      onEditor("prover.hole-split", (e) => e.runHoleSplit(), holeAtCaret);
      onEditor("prover.hole-fill", (e) => e.runHoleFill(), holeAtCaret);
      onEditor("prover.open-in-harpoon", (e) => e.openHoleInHarpoon(), holeAtCaret);
      const caseState = (e) => typeof e.caseCommandState === "function" ? e.caseCommandState() : null;
      onEditor("prover.case-accept", (e) => e.acceptFilledCase(), (e) => !!caseState(e)?.hasFilled);
      onEditor("prover.case-fill", (e) => e.fillCaseNow(), (e) => !!caseState(e)?.inProof);
      onEditor("prover.case-dismiss", (e) => e.dismissFilledCase(), (e) => !!caseState(e)?.hasFilled);
      const lab = () => {
        const H = window.Harpoon;
        return H && typeof H.activeSession === "function" ? H.activeSession() : null;
      };
      const onLab = (id, fn, ready) => Commands2.attach(id, {
        run: () => {
          const s = lab();
          if (!s) return false;
          return fn(s) !== false;
        },
        when: () => {
          const s = lab();
          return !!s && (!ready || ready(s));
        }
      });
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
      onLab("harpoon.next-goal", stepGoal(1), manyGoals);
      onLab("harpoon.prev-goal", stepGoal(-1), manyGoals);
      const editorApi = () => window.BelEditor || null;
      const canUndoMove = (s) => {
        const E = editorApi();
        const st = s.manual && s.manual.state;
        return !!(E && st && typeof E.manualCanUndo === "function" && E.manualCanUndo(st));
      };
      const canRedoMove = (s) => {
        const E = editorApi();
        const st = s.manual && s.manual.state;
        return !!(E && st && typeof E.manualCanRedo === "function" && E.manualCanRedo(st));
      };
      onLab("harpoon.undo-move", (s) => {
        s.manualStepBack();
        return true;
      }, canUndoMove);
      onLab("harpoon.redo-move", (s) => {
        s.manualStepForward();
        return true;
      }, canRedoMove);
      const searching = (s) => !!s.nativeAuto;
      onLab(
        "harpoon.orca-start",
        (s) => {
          s.runOrca();
          return true;
        },
        (s) => !s.nativeAuto && !!(s.manual && s.manual.state)
      );
      onLab("harpoon.orca-pause", (s) => {
        s.toggleOrcaPause();
        return true;
      }, searching);
      onLab("harpoon.orca-absorb", (s) => {
        s.backToManual();
        return true;
      }, searching);
      on("settings.set", (ctx) => runSet(ctx && ctx.argText));
      on("cmdline.open", () => StatusStrip.openCommandLine(""));
      on("nav.goto-line", () => {
        StatusStrip.openCommandLine("", { prompt: "Go to line" });
        return true;
      }, () => !!window.CurrentEditor);
      on(
        "keys.full-keyboard",
        () => {
          FullKeyboard.toggle();
          return true;
        },
        () => FullKeyboard.isSupported()
      );
      on("keys.macros", () => AvailableMacros.open());
      on(
        "cmdline.repeat",
        () => StatusStrip.repeatLastCommand(),
        () => !!(typeof StatusStrip !== "undefined" && StatusStrip.lastCommandLine && StatusStrip.lastCommandLine())
      );
      on("nav.anywhere", () => CommandPalette.open());
      on("tools.commands", () => CommandPalette.runCommandEntry());
      onEditor("edit.autocomplete", (e) => e.toggleAutocomplete() !== false);
      on("tools.graph", () => window.CurrentEditor?.openDependencyGraph(), () => !editorLacks("tools.graph"));
      on(
        "tools.inspector",
        () => window.dispatchEvent(new Event("beljar:open-inspector")),
        () => !editorLacks("tools.inspector")
      );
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
        return !!(e && typeof e.checkNow === "function" && e.checkNow());
      };
      const runDefault = () => {
        const file = activeFile();
        if (file && /\.cfg$/i.test(file.name)) {
          BelugaRun.runModuleCfg(file.name);
          return true;
        }
        if (file && ProjectSource.isCalfPath(file.name)) return checkCalfNow();
        if (!file || !moduleNameFor(file.id)) {
          BelugaRun.runFile();
          return true;
        }
        BelugaRun.runToHere();
        return true;
      };
      on("run.default", runDefault);
      on("run.file", () => {
        if (calfOpen()) return checkCalfNow();
        if (BelugaRun.runFile) BelugaRun.runFile();
      });
      on("run.here", () => {
        if (BelugaRun.runToHere) BelugaRun.runToHere();
      }, () => !calfOpen());
      on("run.module", () => {
        if (BelugaRun.runModule) BelugaRun.runModule();
      }, () => !!moduleNameFor());
      on("run.project", () => {
        if (BelugaRun.runProject) BelugaRun.runProject();
      }, () => signatureFileCount() > 1 && !calfOpen());
      on("run.stop", () => BelugaRun.stop(), () => !!(BelugaRun.isStoppable && BelugaRun.isStoppable()));
      on("run.clear-output", () => {
        ReplOutput.clearOutput();
      }, () => !calfOpen());
      on("calf.download-beluga", () => {
        const e = currentEditor();
        return !!(e && typeof e.downloadBeluga === "function" && e.downloadBeluga());
      }, () => {
        const e = currentEditor();
        return calfOpen() && !!(e && typeof e.hasBeluga === "function" && e.hasBeluga());
      });
      on("calf.toggle-checks", () => {
        const e = currentEditor();
        return !!(e && typeof e.toggleChecks === "function" && e.toggleChecks());
      }, () => {
        const e = currentEditor();
        return calfOpen() && !!(e && typeof e.hasReading === "function" && e.hasReading());
      });
      on("app.home", () => Account.goHome());
      on("app.reload", () => {
        try {
          flushEverythingToStorage(false);
        } catch (_) {
        }
        window.location.reload();
      });
      on("view.explorer", () => toggleSidePanel("explorer"));
      on("view.reveal-file", () => revealActiveFile(), () => !!Persist.getActiveFileId());
      on("view.library", () => toggleSidePanel("library"));
      on("view.harpoon", () => toggleSidePanel("harpoon"));
      on("view.edit-history", () => {
        window.StatusStrip?.openHistory?.();
      });
      on("view.settings", () => {
        SettingsUI.open();
      });
      onEditor("fold.all", (e) => e.foldAll());
      onEditor("fold.unfold-all", (e) => e.unfoldAll());
      CommandPalette.setProvider("files", () => {
        const currentId = getPersist() ? getPersist().getCurrentFileId() : null;
        const recent = Persist.getRecentFileIds ? Persist.getRecentFileIds() : [];
        return Persist.listFiles().filter((f) => f.id !== currentId).map((f) => ({
          title: f.name.slice(f.name.lastIndexOf("/") + 1),
          detail: ProjectSource.dirOf(f.name) || "",
          usedAt: recent.indexOf(f.id) < 0 ? 0 : recent.length - recent.indexOf(f.id),
          run: () => switchToFile(f.id)
        }));
      });
      CommandPalette.setProvider("symbols", () => {
        const ed = window.CurrentEditor;
        const engine = ed && ed.getSemanticEngine ? ed.getSemanticEngine() : null;
        const snap = engine && engine.getSnapshot ? engine.getSnapshot() : null;
        const symbols = snap && snap.symbols ? snap.symbols.globalSymbols : [];
        function statusPrefix(symbolId) {
          const node = snap && snap.graph && snap.graph.nodeMap ? snap.graph.nodeMap.get(symbolId) : null;
          const st = node && node.status;
          if (st === "syntax-fault" || st === "erroring") return "\u26A0 ";
          if (st === "blocked") return "\u2298 ";
          return "";
        }
        const items = symbols.map((s) => ({
          title: statusPrefix(s.id) + s.name,
          detail: s.label || "",
          run: () => ed.jumpToRange(s.nameRange || s.range)
        }));
        const cross = ed && typeof ed.listProjectSymbols === "function" ? ed.listProjectSymbols() : [];
        for (const s of cross) {
          items.push({
            title: s.name,
            detail: s.fileName.split("/").pop(),
            run: () => openFileAt(s.fileId, s.from, s.to)
          });
        }
        return items;
      });
      let corpus = null;
      let corpusSession = -1;
      const searchCorpus = () => {
        const session = typeof CommandPalette.sessionId === "function" ? CommandPalette.sessionId() : -1;
        if (corpus && corpusSession === session) return corpus;
        corpusSession = session;
        corpus = Persist.listFiles().map((f) => ({
          id: f.id,
          name: f.name,
          text: projectFileText(f.id)
        }));
        return corpus;
      };
      CommandPalette.setProvider("search", (query2) => {
        if (!query2) return [];
        return ProjectSource.scanProjectText(searchCorpus(), query2, 60).map((m) => ({
          title: m.lineText,
          mono: true,
          detail: m.name.split("/").pop() + ":" + m.line,
          run: () => openFileAt(m.id, m.from, m.to)
        }));
      });
    }
  }

  // js/app/suite-notice.mjs
  function createSuiteWatch() {
    const last = /* @__PURE__ */ new Map();
    return {
      observe(suite, members, openPath) {
        const bad = members.filter((m) => m.errors > 0);
        const red = bad.length > 0;
        const prev = last.get(suite);
        last.set(suite, { red, bad: new Set(bad.map((m) => m.path)) });
        if (!prev || prev.red === red) return null;
        const name = suite.replace(/\.cfg$/i, "").replace(/^.*\//, "");
        if (red) {
          const turned = bad.find((m) => !prev.bad.has(m.path)) || bad[0];
          if (turned.path === openPath) return null;
          const notice = {
            kind: "error",
            category: "ops",
            source: "suite.colour",
            dedupeKey: "suite." + suite,
            title: "Suite " + name + " has errors",
            body: turned.path.replace(/^.*\//, "") + " has errors now."
          };
          if (turned.fileId && Number.isFinite(turned.line)) notice.links = { fileId: turned.fileId, path: turned.path, line: turned.line };
          return notice;
        }
        const fixed = [...prev.bad];
        if (fixed.length === 1 && fixed[0] === openPath) return null;
        return {
          kind: "success",
          category: "ops",
          source: "suite.colour",
          dedupeKey: "suite." + suite,
          title: "Suite " + name + " checks again",
          body: fixed.length === 1 ? fixed[0].replace(/^.*\//, "") + " was the last to be fixed." : "Every file in it checks."
        };
      }
    };
  }

  // js/app/app.mjs
  var teardown = [];
  var mounted = false;
  var editor = null;
  var NO_OPEN_DOCUMENT = { sides: () => null, resolve: () => null };
  var openDocument = NO_OPEN_DOCUMENT;
  var resumeDoor = () => false;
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
    const editorMount = document.getElementById("editor");
    const editorEmptyEl = document.getElementById("editor-empty");
    const inspectorProjectEmptyEl = document.getElementById("inspector-project-empty");
    const cmdInput = typeof ReplStream !== "undefined" && ReplStream.getCommandInput ? ReplStream.getCommandInput() : document.getElementById("command-input");
    const btnRun = typeof ReplStream !== "undefined" && ReplStream.getRunButton ? ReplStream.getRunButton() : document.getElementById("btn-run");
    if (!Persist.leaving()) Routes.nameProject(Persist.getActiveProjectId());
    onDoc("visibilitychange", () => {
      if (document.visibilityState === "visible" && !Persist.leaving()) Persist.projectInUse();
    });
    ensureProjectActiveCfgs();
    if (typeof EditHistoryInstall !== "undefined") {
      EditHistoryInstall.init();
    }
    const openFileIds = Persist.getOpenFileIds();
    const activeFileId = openFileIds.length ? openFileIds.includes(Persist.getActiveFileId()) ? Persist.getActiveFileId() : openFileIds[0] : null;
    let persist = activeFileId ? Persist.createPersist({ documentId: activeFileId }) : null;
    const initialCheckpoint = persist ? persist.getInitialCheckpoint() : null;
    function mountEditorFor(snapshot, openOpts) {
      if (typeof BelEditor === "undefined" || !BelEditor.mount) return null;
      const initialLocal = openOpts && openOpts.initialLocal != null ? openOpts.initialLocal : snapshot ? snapshot.editor.local : null;
      const docId = persist && persist.getCurrentFileId() || snapshot && snapshot.meta && snapshot.meta.documentId || void 0;
      const file = docId ? Persist.getFileById(docId) : null;
      const ed = BelEditor.mount(editorMount, {
        doc: snapshot ? snapshot.editor.text : persist ? persist.getEditorText() : "",
        initialLocal,
        semanticCheckpoint: snapshot ? snapshot.semantic : null,
        documentId: docId,
        filePath: file ? file.name : void 0,
        jumpAt: openOpts && openOpts.jumpAt,
        persist,
        // A .calf file's output is its Beluga: the pane shows it in place of the REPL while the file
        // is open (calf/editor-plan.md E2), and the REPL is back when the editor goes.
        readingHost: document.querySelector(".output-panel"),
        onDocChange: function(text) {
          if (persist) {
            if (text == null && typeof persist.markEditorDirty === "function") {
              persist.markEditorDirty();
            } else {
              persist.scheduleEditorPersist(text);
            }
          }
          if (file && /\.cfg$/i.test(file.name)) scheduleCfgExplorerRefresh(file.name);
        }
      });
      if (ed && typeof EditHistory !== "undefined") {
        queueMicrotask(() => {
          const id = ed.getCurrentFileId?.();
          const text = ed.getValue?.();
          if (id != null && text != null) EditHistory.reconcileActiveFile(id, text);
        });
      }
      return ed;
    }
    function holdsOpenFile(pid, fid) {
      return !!persist && Persist.getActiveProjectId() === pid && persist.getCurrentFileId() === fid && typeof persist.getConflict === "function" && !!persist.getConflict();
    }
    function openConflictSides(pid, fid) {
      if (!holdsOpenFile(pid, fid)) return null;
      const c = persist.getConflict();
      return { mine: persist.getEditorText(), theirs: Persist.getFileText(fid), source: c.source };
    }
    function resolveOpenConflict(pid, fid, choice) {
      if (!holdsOpenFile(pid, fid)) return null;
      const res = persist.resolveConflict(choice);
      return !!(res && res.ok);
    }
    openDocument = { sides: openConflictSides, resolve: resolveOpenConflict };
    teardown.push(() => {
      openDocument = NO_OPEN_DOCUMENT;
    });
    function getActiveEditorView() {
      return editor && editor.getView ? editor.getView() : null;
    }
    function getSemanticEngine() {
      return editor && editor.getSemanticEngine ? editor.getSemanticEngine() : null;
    }
    function collectWorkspaceFloating(fileId, out) {
      if (!fileId || !out) return;
      if (typeof BelEditor !== "undefined") {
        if (BelEditor.collectFloatingInspectorWindows) {
          BelEditor.collectFloatingInspectorWindows(fileId, out);
        }
        if (BelEditor.collectFloatingGraphWindows) {
          BelEditor.collectFloatingGraphWindows(fileId, out);
        }
      }
      if (typeof Harpoon !== "undefined" && Harpoon.collectFloatingHarpoonWindows) {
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
        if (entry.kind === "inspector" && typeof BelEditor !== "undefined" && BelEditor.restoreFloatingInspectorWindow) {
          ok = BelEditor.restoreFloatingInspectorWindow(entry, view);
        } else if (entry.kind === "graph" && typeof BelEditor !== "undefined" && BelEditor.restoreFloatingGraphWindow) {
          ok = BelEditor.restoreFloatingGraphWindow(entry, view);
        } else if (entry.kind === "harpoon" && typeof Harpoon !== "undefined" && Harpoon.restoreFloatingHarpoonWindow) {
          ok = Harpoon.restoreFloatingHarpoonWindow(entry, view, engine);
        }
        if (!ok) skipped += 1;
      }
      if (skipped > 0 && Toasts.error) {
        Toasts.error(
          skipped === 1 ? "Could not restore a floating window after reload." : `Could not restore ${skipped} floating windows after reload.`,
          { duration: "long" }
        );
      }
    }
    function registerWorkspaceProviders() {
      WorkspaceState.registerProvider("inspector", {
        collect(out) {
          if (typeof BelEditor !== "undefined" && BelEditor.collectWorkspaceInspector) {
            BelEditor.collectWorkspaceInspector(out);
          }
        },
        restoreSidebar(sidebar, deps) {
          if (typeof BelEditor !== "undefined" && BelEditor.restoreWorkspaceInspector) {
            BelEditor.restoreWorkspaceInspector(sidebar, deps);
          }
        }
      });
      WorkspaceState.registerProvider("explorer", {
        collect(out) {
          if (getExplorerController() && getExplorerController().collectWorkspaceExplorer) {
            getExplorerController().collectWorkspaceExplorer(out);
          }
        },
        restoreSidebar(sidebar) {
          if (!workspaceEl?.classList.contains("is-explorer-open")) return;
          if (getExplorerController() && getExplorerController().restoreWorkspaceExplorer) {
            getExplorerController().restoreWorkspaceExplorer(sidebar);
          }
        }
      });
      WorkspaceState.registerProvider("harpoon-panel", {
        collect(out) {
          if (typeof HarpoonPanel !== "undefined" && HarpoonPanel.collectWorkspaceHarpoon) {
            HarpoonPanel.collectWorkspaceHarpoon(out);
          }
        },
        restoreSidebar(sidebar, deps) {
          if (!workspaceEl?.classList.contains("is-harpoon-open")) return;
          if (typeof HarpoonPanel !== "undefined" && HarpoonPanel.restoreWorkspaceHarpoon) {
            HarpoonPanel.restoreWorkspaceHarpoon(sidebar, deps);
          }
        }
      });
      WorkspaceState.registerProvider("floating", {
        collect(out) {
          const fileId = persist ? persist.getCurrentFileId() : Persist.getActiveFileId();
          collectWorkspaceFloating(fileId, out);
        }
      });
    }
    function revealActiveFile() {
      if (!workspaceEl || !workspaceEl.classList.contains("is-explorer-open")) {
        closeOtherSidePanels("explorer");
        setSidePanelOpen("explorer", true);
        notifySidePanelLayout();
      }
      getExplorerController()?.restoreWorkspaceExplorer?.({
        explorer: { revealActiveFile: true, scrollActiveIntoView: true }
      });
      return true;
    }
    function applyStoredSidePanel(id) {
      if (!id) return;
      if (!Settings.get("restorePanels")) return;
      closeOtherSidePanels(id);
      setSidePanelOpen(id, true);
      notifySidePanelLayout();
    }
    let workspaceBootPending = true;
    const restoredFloatIds = /* @__PURE__ */ new Set();
    function restoreWorkspaceForFile(fileId) {
      if (!fileId) return;
      const ws = WorkspaceState.readWorkspace();
      const openIds = Persist.getOpenFileIds();
      const floats = WorkspaceState.filterFloatingForFile(ws.floating, fileId, openIds).filter((entry) => !restoredFloatIds.has(entry.id));
      if (!floats.length) return;
      restoreWorkspaceFloating(floats, {
        view: getActiveEditorView(),
        engine: getSemanticEngine(),
        activeFileId: fileId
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
        }
      });
    }
    function isCfgFileName(name) {
      return /\.cfg$/i.test(String(name || ""));
    }
    function isCalfFileName(name) {
      return /.calf$/i.test(String(name || ""));
    }
    function fileEditorKind(name) {
      if (isCfgFileName(name)) return "cfg";
      if (isCalfFileName(name)) return "calf";
      return "bel";
    }
    function editorViewKind(ed) {
      if (!ed || typeof ed.getView !== "function") return null;
      const view = ed.getView();
      const cls = view && view.dom && view.dom.classList;
      if (!cls) return null;
      if (cls.contains("jar-editor--cfg")) return "cfg";
      if (cls.contains("jar-editor--calf")) return "calf";
      return "bel";
    }
    function remountActiveEditor(openOpts) {
      if (!persist || !editor) return;
      const id = persist.getCurrentFileId();
      if (!id) return;
      persist.flushCheckpoint();
      const snapshot = persist.getInitialCheckpoint();
      editor.destroy();
      editor = mountEditorFor(snapshot, openOpts || {});
      window.CurrentEditor = editor;
      window.BelJarCurrentEditor = window.CurrentEditor;
      syncEditorCmTheme();
      if (typeof BelugaClient !== "undefined" && BelugaClient.noteEditorChange) {
        BelugaClient.noteEditorChange(editor ? editor.getValue() : "");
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
    window.BelJarCurrentEditor = window.CurrentEditor;
    let cfgExplorerRefreshTimer = null;
    function projectFileText(fileId) {
      if (!fileId) return "";
      const activeId = Persist.getActiveFileId();
      const ed = typeof window !== "undefined" ? window.CurrentEditor : null;
      if (fileId === activeId && ed && typeof ed.getValue === "function") {
        return ed.getValue();
      }
      return Persist.getFileText(fileId) ?? "";
    }
    function scheduleCfgExplorerRefresh(cfgName) {
      clearTimeout(cfgExplorerRefreshTimer);
      cfgExplorerRefreshTimer = setTimeout(() => onCfgContentChange(cfgName), 80);
    }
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
      return Persist.listFiles().length === 0 && Persist.listEmptyFolders().length === 0;
    }
    function editorCanvasIdle() {
      if (projectIsEmpty()) return true;
      return Persist.getOpenFileIds().length === 0;
    }
    function enterCanvasIdleView() {
      if (persist) persist.flushCheckpoint();
      WorkspaceState.flushWorkspace();
      if (editor && typeof editor.destroy === "function") editor.destroy();
      editor = null;
      window.CurrentEditor = null;
      window.BelJarCurrentEditor = window.CurrentEditor;
      persist = null;
      if (typeof FloatingWindow !== "undefined" && FloatingWindow.closeAll) FloatingWindow.closeAll();
      if (typeof BelugaClient !== "undefined" && BelugaClient.noteEditorChange) {
        BelugaClient.noteEditorChange("");
      }
      const ex = getExplorerController();
      if (ex && typeof ex.clearSelection === "function") ex.clearSelection();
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
      if (!editor || typeof editor.setDarkTheme !== "function") return;
      editor.setDarkTheme(!document.documentElement.classList.contains("light"));
    }
    window.syncEditorCmTheme = syncEditorCmTheme;
    if (editor) syncEditorCmTheme();
    function onWorkspaceLayoutResize() {
      if (editor && editor.getView) editor.getView().requestMeasure();
    }
    WorkspaceSplit.init({ onResize: onWorkspaceLayoutResize });
    SidePanelResize.init({ onResize: onWorkspaceLayoutResize });
    var restoredTranscript = typeof ReplPersist !== "undefined" && ReplPersist.restore && ReplPersist.restore();
    if (!restoredTranscript) ReplOutput.insertWelcomeBanner();
    BelugaRun.init();
    Frame.mount();
    function shouldApplyEditorPrefs(key) {
      if (!key || key === "layout-reset") return false;
      if (key === "theme") return false;
      if (/^repl-/.test(key) || key === "repl-reset") return false;
      if (/^beluga-/.test(key) || key === "beluga-reset") return false;
      if (key === "check-aggressiveness" || key === "suite-check") return false;
      if (/^autosolve-/.test(key) || /^harpoon-/.test(key) || key === "harpoon-reset") return false;
      if (key === "workspace-reset" || key === "restore-panels" || key === "library-expand-default" || key === "inspector-follow") return false;
      if (key === "motion-pref" || key === "toast-duration") return false;
      if (/^alias/.test(key) || key === "aliases-reset") return false;
      return true;
    }
    function applyLiveSettings(key) {
      if (!key || key === "layout-reset") return;
      if (key === "theme" || key === "appearance-reset" || key === "settings-import") syncEditorCmTheme();
      if (shouldApplyEditorPrefs(key) || key === "editor-reset" || key === "settings-import") {
        if (typeof BelEditor !== "undefined" && typeof BelEditor.applyEditorPrefs === "function") {
          BelEditor.applyEditorPrefs();
        }
      }
      if (key === "keymap-style" || key === "status-strip" || key === "keybindings-reset" || key === "settings-import" || key === "settings-reset-all") {
        if (typeof StatusStrip !== "undefined" && typeof StatusStrip.apply === "function") StatusStrip.apply();
      }
      if ((key === "library-expand-default" || key === "workspace-reset") && getLibraryController() && typeof getLibraryController().refresh === "function") {
        getLibraryController().refresh();
      }
      if (key === "repl-history-persist" || key === "repl-reset") {
        if (typeof ReplPersist !== "undefined" && ReplPersist.saveNow) {
          ReplPersist.saveNow();
        }
      }
    }
    window.beljarApplyLiveSettings = applyLiveSettings;
    onWin("beljar:settings-changed", function(e) {
      applyLiveSettings(e && e.detail ? e.detail.key : "");
    });
    function showToast(message, opts) {
      return Toasts.show(message, opts);
    }
    if (!editor && (typeof BelEditor === "undefined" || !BelEditor.mount)) {
      {
        Toasts.error("CodeMirror editor bundle failed to load.", { duration: 0, closable: true });
      }
    }
    function setTip(el, text, opts) {
      if (!el || typeof Tooltips === "undefined" || !Tooltips.set) return;
      Tooltips.set(el, text, opts);
    }
    window.Repl = {
      appendBuffered: function(text, kind) {
        ReplOutput.appendOutput(text, kind || "auto");
      }
    };
    window.BelJarRepl = window.Repl;
    const filesBtn = document.getElementById("btn-files");
    const inspectorBtn = document.getElementById("btn-inspector");
    const libraryBtn = document.getElementById("btn-library");
    const harpoonBtn = document.getElementById("btn-harpoon");
    const workspaceEl = document.querySelector(".workspace");
    const explorerPanelEl = document.getElementById("explorer-panel");
    const inspectorPanelEl = document.getElementById("inspector-panel");
    const libraryPanelEl = document.getElementById("library-panel");
    const harpoonPanelEl = document.getElementById("harpoon-panel");
    const INSPECTOR_FOLLOW_HINT = "inspector-cursor";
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
      if (typeof Hint === "undefined" || !Hint.isVisible || !Hint.dismiss) return;
      if (Hint.isVisible(INSPECTOR_FOLLOW_HINT)) Hint.dismiss(INSPECTOR_FOLLOW_HINT);
    }
    function acknowledgeInspectorFollowHint() {
      cancelInspectorFollowHintWait();
      if (typeof Hint !== "undefined" && Hint.dismiss) Hint.dismiss(INSPECTOR_FOLLOW_HINT);
    }
    function pumpInspectorFollowHint(gen, tries) {
      if (gen !== inspectorFollowHintGen) return;
      inspectorFollowHintWait = 0;
      if (!workspaceEl || !workspaceEl.classList.contains("is-inspector-open")) return;
      if (typeof Hint === "undefined" || !Hint.show) return;
      if (Hint.wasDismissed && Hint.wasDismissed(INSPECTOR_FOLLOW_HINT)) return;
      if (Hint.isVisible && Hint.isVisible(INSPECTOR_FOLLOW_HINT)) return;
      if (Hint.isVisible && Hint.isVisible()) {
        inspectorFollowHintWait = setTimeout(() => pumpInspectorFollowHint(gen, tries || 0), 200);
        return;
      }
      const anchor = document.getElementById("inspector-sync-toggle");
      const box = anchor && anchor.getBoundingClientRect();
      if (!anchor || !box || box.width < 1 || box.height < 1) {
        if ((tries || 0) > 20) return;
        inspectorFollowHintWait = setTimeout(() => pumpInspectorFollowHint(gen, (tries || 0) + 1), 50);
        return;
      }
      Hint.show({
        id: INSPECTOR_FOLLOW_HINT,
        anchor,
        text: "Click to make the inspector follow your cursor and vice versa"
      });
    }
    function scheduleInspectorFollowHint() {
      if (typeof Hint === "undefined" || !Hint.show) return;
      if (Hint.wasDismissed && Hint.wasDismissed(INSPECTOR_FOLLOW_HINT)) return;
      if (Hint.isVisible && Hint.isVisible(INSPECTOR_FOLLOW_HINT)) return;
      cancelInspectorFollowHintWait();
      const gen = inspectorFollowHintGen;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (gen !== inspectorFollowHintGen) return;
          if (Hint.wasDismissed && !Hint.wasDismissed("library") && !(Hint.isVisible && Hint.isVisible())) {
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
        openClass: "is-explorer-open"
      },
      inspector: {
        btn: inspectorBtn,
        panel: inspectorPanelEl,
        openClass: "is-inspector-open",
        onOpenChange: (open) => {
          if (open) scheduleInspectorFollowHint();
          else hideInspectorFollowHint();
        }
      },
      library: {
        btn: libraryBtn,
        panel: libraryPanelEl,
        openClass: "is-library-open",
        onOpenChange: (open) => {
          if (!open) {
            const lib = getLibraryController();
            if (lib && typeof lib.reset === "function") lib.reset();
          }
        }
      },
      harpoon: {
        btn: harpoonBtn,
        panel: harpoonPanelEl,
        openClass: "is-harpoon-open"
      }
    };
    const editorTabsEl = document.getElementById("editor-tabs");
    const cfgTabLint = /* @__PURE__ */ new Map();
    function lintKeptByTab(name) {
      return /\.cfg$/i.test(String(name || "")) || ProjectSource.isCalfPath(String(name || ""));
    }
    function liveFileLint() {
      const ed = window.CurrentEditor;
      if (!ed || typeof ed.getIdeStatus !== "function") return null;
      const st = ed.getIdeStatus();
      return { errors: st.errors, warnings: st.warnings };
    }
    function belFileHealth(fileId) {
      if (typeof BelEditor === "undefined" || typeof BelEditor.fileHealthFor !== "function") {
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
      const file = Persist.getFileById(fileId);
      const name = file?.name || "";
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
        items: Array.isArray(lint.items) ? lint.items : cfgTabLint.get(fileId)?.items
      });
    }
    function lintTooltipHead(items) {
      if (!items || !items.length) return "";
      const errs = items.filter((d) => d.kind === "error").length;
      const warns = items.length - errs;
      const parts = [];
      if (errs) parts.push(errs === 1 ? "1 error" : `${errs} errors`);
      if (warns) parts.push(warns === 1 ? "1 warning" : `${warns} warnings`);
      return parts.join(" \xB7 ");
    }
    function explorerFileDiagItems(fileId, fileName) {
      if (lintKeptByTab(fileName)) {
        const activeId = Persist.getActiveFileId();
        const ed = window.CurrentEditor;
        if (fileId === activeId && ed && typeof ed.getLintTooltipItems === "function") {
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
      el.removeAttribute("title");
      const items = explorerFileDiagItems(fileId, fileName);
      if (items && items.length) {
        el.setAttribute("data-tooltip", lintTooltipHead(items));
        el.setAttribute("data-tooltip-head", "");
        el.setAttribute("data-tooltip-errors", JSON.stringify(items));
        if (typeof Tooltips !== "undefined" && Tooltips.bind) Tooltips.bind(el);
        return;
      }
      setTip(el, diag === "error" ? "Has errors" : "Has warnings", { ariaLabel: false });
    }
    function updateTabLintStyles() {
      if (!editorTabsEl) return;
      const activeId = persist ? persist.getCurrentFileId() : Persist.getActiveFileId();
      editorTabsEl.querySelectorAll(".editor-tab[data-file-id]").forEach((tab) => {
        const id = tab.getAttribute("data-file-id");
        tab.classList.toggle("has-errors", fileTabHasErrors(id, activeId));
      });
      if (getExplorerController() && typeof getExplorerController().refreshDiags === "function") {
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
      return explorerBootstrapApi && explorerBootstrapApi.getExplorerController ? explorerBootstrapApi.getExplorerController() : null;
    }
    function getLibraryController() {
      return explorerBootstrapApi && explorerBootstrapApi.getLibraryController ? explorerBootstrapApi.getLibraryController() : null;
    }
    function ensureProjectActiveCfgs() {
      if (suiteCfgApi) return suiteCfgApi.ensureProjectActiveCfgs.apply(suiteCfgApi, arguments);
      if (typeof ProjectSource.inferActiveCfgByDir !== "function") return;
      if (typeof Persist.backfillActiveCfgByDir !== "function") return;
      const files = Persist.listFiles();
      const getText = (id) => projectFileText(id);
      Persist.backfillActiveCfgByDir(ProjectSource.inferActiveCfgByDir(files, getText));
    }
    function ensureActiveCfgForDir() {
      return suiteCfgApi.ensureActiveCfgForDir.apply(suiteCfgApi, arguments);
    }
    function activeCfgForDir() {
      return suiteCfgApi.activeCfgForDir.apply(suiteCfgApi, arguments);
    }
    function activeCfgsForDir() {
      return suiteCfgApi.activeCfgsForDir.apply(suiteCfgApi, arguments);
    }
    function suiteLayoutForDir() {
      return suiteCfgApi.suiteLayoutForDir.apply(suiteCfgApi, arguments);
    }
    function reconcileActiveCfgsInDir() {
      return suiteCfgApi.reconcileActiveCfgsInDir.apply(suiteCfgApi, arguments);
    }
    function makeActiveCfgForFile() {
      return suiteCfgApi.makeActiveCfgForFile.apply(suiteCfgApi, arguments);
    }
    function moduleNameFor() {
      return suiteCfgApi.moduleNameFor.apply(suiteCfgApi, arguments);
    }
    function activeSuiteMembership() {
      return suiteCfgApi.activeSuiteMembership.apply(suiteCfgApi, arguments);
    }
    function explorerFileDiag() {
      return suiteCfgApi.explorerFileDiag.apply(suiteCfgApi, arguments);
    }
    function afterSuiteEdit() {
      return suiteCfgApi.afterSuiteEdit.apply(suiteCfgApi, arguments);
    }
    function activeFileRecord() {
      return suiteCfgApi.activeFileRecord.apply(suiteCfgApi, arguments);
    }
    function updateRunButtonTooltip() {
      return suiteCfgApi.updateRunButtonTooltip.apply(suiteCfgApi, arguments);
    }
    function explorerCreateMenuItems() {
      return explorerBootstrapApi.explorerCreateMenuItems.apply(explorerBootstrapApi, arguments);
    }
    function renameFolderInteractive() {
      return explorerBootstrapApi.renameFolderInteractive.apply(explorerBootstrapApi, arguments);
    }
    function ensureExplorer() {
      return explorerBootstrapApi.ensureExplorer.apply(explorerBootstrapApi, arguments);
    }
    function ensureLibrary() {
      return explorerBootstrapApi.ensureLibrary.apply(explorerBootstrapApi, arguments);
    }
    function renderExplorerTree() {
      return explorerBootstrapApi.renderExplorerTree.apply(explorerBootstrapApi, arguments);
    }
    function refreshExplorerActiveAndDiags() {
      return explorerBootstrapApi.refreshExplorerActiveAndDiags.apply(explorerBootstrapApi, arguments);
    }
    function refreshInspector() {
      return explorerBootstrapApi.refreshInspector.apply(explorerBootstrapApi, arguments);
    }
    function notifyActiveEditorView() {
      return explorerBootstrapApi.notifyActiveEditorView.apply(explorerBootstrapApi, arguments);
    }
    function switchToFile() {
      return fileLifecycleApi.switchToFile.apply(fileLifecycleApi, arguments);
    }
    function openFileAt() {
      return fileLifecycleApi.openFileAt.apply(fileLifecycleApi, arguments);
    }
    function newFile() {
      return fileLifecycleApi.newFile.apply(fileLifecycleApi, arguments);
    }
    function closeFile() {
      return fileLifecycleApi.closeFile.apply(fileLifecycleApi, arguments);
    }
    function deleteFileInteractive() {
      return fileLifecycleApi.deleteFileInteractive.apply(fileLifecycleApi, arguments);
    }
    function closeTabsForFiles() {
      return fileLifecycleApi.closeTabsForFiles.apply(fileLifecycleApi, arguments);
    }
    function selectionDeleteFileIds() {
      return fileLifecycleApi.selectionDeleteFileIds.apply(fileLifecycleApi, arguments);
    }
    function selectionDeleteDisabled() {
      return fileLifecycleApi.selectionDeleteDisabled.apply(fileLifecycleApi, arguments);
    }
    function deleteSelectionInteractive() {
      return fileLifecycleApi.deleteSelectionInteractive.apply(fileLifecycleApi, arguments);
    }
    function deleteFolderInteractive() {
      return fileLifecycleApi.deleteFolderInteractive.apply(fileLifecycleApi, arguments);
    }
    function exportLibraryAsNewProject() {
      return uploadImportApi.exportLibraryAsNewProject.apply(uploadImportApi, arguments);
    }
    function applyFileReplacement() {
      return uploadImportApi.applyFileReplacement.apply(uploadImportApi, arguments);
    }
    function deleteProjectFilesById() {
      return uploadImportApi.deleteProjectFilesById.apply(uploadImportApi, arguments);
    }
    function executeUploadPlan() {
      return uploadImportApi.executeUploadPlan.apply(uploadImportApi, arguments);
    }
    function reloadActiveEditorFromPersist() {
      return uploadImportApi.reloadActiveEditorFromPersist.apply(uploadImportApi, arguments);
    }
    function resolveAndApplyMove() {
      return uploadImportApi.resolveAndApplyMove.apply(uploadImportApi, arguments);
    }
    function downloadCurrentFile() {
      return uploadImportApi.downloadCurrentFile.apply(uploadImportApi, arguments);
    }
    function downloadProject() {
      return uploadImportApi.downloadProject.apply(uploadImportApi, arguments);
    }
    function downloadFileById() {
      return uploadImportApi.downloadFileById.apply(uploadImportApi, arguments);
    }
    function downloadFolder() {
      return uploadImportApi.downloadFolder.apply(uploadImportApi, arguments);
    }
    function downloadSuite() {
      return uploadImportApi.downloadSuite.apply(uploadImportApi, arguments);
    }
    function suiteDownloadState() {
      return uploadImportApi.suiteDownloadState.apply(uploadImportApi, arguments);
    }
    function exportCurrentManuscript() {
      return manuscriptExportApi.exportCurrentManuscript.apply(manuscriptExportApi, arguments);
    }
    function signatureFileCount() {
      return menusApi.signatureFileCount.apply(menusApi, arguments);
    }
    function explorerSelectionContextItems() {
      return menusApi.explorerSelectionContextItems.apply(menusApi, arguments);
    }
    function fileContextItems() {
      return menusApi.fileContextItems.apply(menusApi, arguments);
    }
    function explorerFolderContextItems() {
      return menusApi.explorerFolderContextItems.apply(menusApi, arguments);
    }
    function backgroundRunItems() {
      return menusApi.backgroundRunItems.apply(menusApi, arguments);
    }
    function editorExec() {
      return menusApi.editorExec.apply(menusApi, arguments);
    }
    function updateInspectorProjectEmpty() {
      return emptyStateApi.updateInspectorProjectEmpty.apply(emptyStateApi, arguments);
    }
    function updateEditorEmptyState() {
      return emptyStateApi.updateEditorEmptyState.apply(emptyStateApi, arguments);
    }
    function setSidePanelOpen() {
      return sidePanelsApi.setSidePanelOpen.apply(sidePanelsApi, arguments);
    }
    function closeOtherSidePanels() {
      return sidePanelsApi.closeOtherSidePanels.apply(sidePanelsApi, arguments);
    }
    function notifySidePanelLayout() {
      return sidePanelsApi.notifySidePanelLayout.apply(sidePanelsApi, arguments);
    }
    function toggleSidePanel() {
      return sidePanelsApi.toggleSidePanel.apply(sidePanelsApi, arguments);
    }
    function wireSidebarOpenTooltip() {
      return sidePanelsApi.wireSidebarOpenTooltip.apply(sidePanelsApi, arguments);
    }
    function renderTabs() {
      return fileTabsApi.renderTabs.apply(fileTabsApi, arguments);
    }
    const peelHub = {
      getEditor: () => editor,
      setEditor: (ed) => {
        editor = ed;
        window.CurrentEditor = ed;
        window.BelJarCurrentEditor = ed;
      },
      getPersist: () => persist,
      setPersist: (p) => {
        persist = p;
      }
    };
    function __initAppPeels() {
      emptyStateApi = create({
        getInspectorPanelEl: () => inspectorPanelEl,
        getInspectorProjectEmptyEl: () => inspectorProjectEmptyEl,
        getEditorEmptyEl: () => editorEmptyEl,
        getEditorMount: () => editorMount,
        projectTreeEmpty,
        editorCanvasIdle
      });
      sidePanelsApi = create2({
        workspaceEl,
        panels: SIDE_PANELS,
        onLayout: () => {
          if (editor && editor.getView) editor.getView().requestMeasure();
        },
        scheduleWorkspaceSave: () => {
          WorkspaceState.scheduleSave();
        }
      });
      fileTabsApi = create3({
        editorTabsEl,
        listOpenFiles: () => {
          return Persist.getOpenFileIds().map((id) => Persist.getFileById(id)).filter(Boolean);
        },
        getActiveId: () => persist ? persist.getCurrentFileId() : Persist.getActiveFileId(),
        fileHasErrors: (fileId) => {
          const activeId = persist ? persist.getCurrentFileId() : Persist.getActiveFileId();
          return fileTabHasErrors(fileId, activeId);
        },
        setTip,
        onSwitch: (id) => switchToFile(id),
        onClose: (id) => closeFile(id),
        onNew: () => newFile()
      });
      suiteCfgApi = create4(Object.assign({}, peelHub, {
        projectFileText,
        showToast,
        belFileHealth,
        liveFileLint,
        cfgTabLint,
        setTip,
        renderExplorerTree,
        updateHeaderContext,
        reloadActiveEditorFromPersist,
        renderTabs,
        getLibraryController
      }));
      uploadImportApi = create5(Object.assign({}, peelHub, {
        showToast,
        projectFileText,
        switchToFile,
        switchProjectAndReload,
        ensureEditorMatchesFileKind,
        updateEditorEmptyState,
        renderTabs,
        renderExplorerTree,
        updateHeaderContext,
        updateRunButtonTooltip,
        enterEmptyProjectView,
        enterCanvasIdleView,
        projectIsEmpty,
        onCfgContentChange,
        cfgTabLint
      }));
      manuscriptExportApi = create9(Object.assign({}, peelHub, {
        projectFileText,
        showToast
      }));
      fileLifecycleApi = create6(Object.assign({}, peelHub, {
        mountEditorFor,
        ensurePersistForFile,
        syncEditorCmTheme,
        updateEditorEmptyState,
        renderTabs,
        renderExplorerTree,
        updateHeaderContext,
        updateRunButtonTooltip,
        notifyActiveEditorView,
        refreshInspector,
        refreshExplorerActiveAndDiags,
        scheduleTabLintStyles,
        liveFileLint,
        rememberCfgLint,
        cfgTabLint,
        lintKeptByTab,
        ensureActiveCfgForDir,
        ensureEditorMatchesFileKind,
        showToast,
        projectIsEmpty,
        enterCanvasIdleView,
        enterEmptyProjectView,
        deleteProjectFilesById,
        getExplorerController,
        syncCfgEditorsAfterRewrite: uploadImportApi.syncCfgEditorsAfterRewrite
      }));
      explorerBootstrapApi = create7(Object.assign({}, peelHub, {
        projectFileText,
        showToast,
        setTip,
        explorerPanelEl,
        libraryPanelEl,
        inspectorPanelEl,
        inspectorProjectEmptyEl,
        renderTabs,
        updateHeaderContext,
        updateRunButtonTooltip,
        reloadActiveEditorFromPersist,
        switchToFile,
        ensureEditorMatchesFileKind,
        activeCfgForDir,
        activeCfgsForDir,
        suiteLayoutForDir,
        explorerFileDiag,
        bindExplorerDiagTip,
        makeActiveCfgForFile,
        fileContextItems,
        explorerSelectionContextItems,
        explorerFolderContextItems,
        backgroundRunItems,
        resolveAndApplyMove,
        afterSuiteEdit,
        applyFileReplacement,
        executeUploadPlan,
        exportLibraryAsNewProject,
        projectIsEmpty,
        projectTreeEmpty,
        updateInspectorProjectEmpty,
        getWorkspaceBootPending: () => workspaceBootPending,
        restoreWorkspaceForFile
      }));
      menusApi = create8(Object.assign({}, peelHub, {
        newProject,
        newFile,
        buildSwitchProjectSubmenu,
        buildDeleteProjectSubmenu,
        normalizeProjectRenameName,
        validateProjectRenameName,
        applyProjectRename,
        fileInputEl: uploadImportApi.fileInputEl,
        uploadFolderInputEl: uploadImportApi.uploadFolderInputEl,
        folderInputEl: uploadImportApi.folderInputEl,
        downloadCurrentFile,
        downloadProject,
        downloadFileById,
        downloadFolder,
        downloadSuite,
        suiteDownloadState,
        exportCurrentManuscript,
        deleteFileInteractive,
        closeFile,
        closeTabsForFiles,
        selectionDeleteFileIds,
        selectionDeleteDisabled,
        deleteSelectionInteractive,
        deleteFolderInteractive,
        renameFolderInteractive,
        explorerCreateMenuItems,
        makeActiveCfgForFile,
        moduleNameFor,
        activeSuiteMembership,
        activeCfgsForDir,
        afterSuiteEdit,
        renderTabs,
        renderExplorerTree,
        updateHeaderContext,
        ensureEditorMatchesFileKind,
        showToast,
        ensureExplorer,
        getExplorerController,
        editorTabsEl,
        projectFileText
      }));
      create10(Object.assign({}, peelHub, {
        toggleSidePanel,
        revealActiveFile,
        newProject,
        newFile,
        fileInputEl: uploadImportApi.fileInputEl,
        uploadFolderInputEl: uploadImportApi.uploadFolderInputEl,
        folderInputEl: uploadImportApi.folderInputEl,
        downloadCurrentFile,
        downloadProject,
        editorExec,
        moduleNameFor,
        closeFile,
        closeTabsForFiles,
        activeSuiteMembership,
        afterSuiteEdit,
        signatureFileCount,
        switchToFile,
        openFileAt,
        projectFileText,
        flushEverythingToStorage
      }));
    }
    __initAppPeels();
    if (filesBtn && workspaceEl) {
      const hideExplorerTooltipUntilLeave = wireSidebarOpenTooltip(filesBtn);
      filesBtn.addEventListener("click", () => {
        const wasOpen = workspaceEl.classList.contains("is-explorer-open");
        if (!wasOpen) hideExplorerTooltipUntilLeave();
        toggleSidePanel("explorer");
      });
    }
    let suppressUnloadFlush = false;
    function switchProjectAndReload(mutate, opts) {
      if (persist) persist.flushCheckpoint();
      WorkspaceState.flushWorkspace();
      if (typeof ReplPersist !== "undefined" && ReplPersist.saveNow) ReplPersist.saveNow();
      if (typeof ReplPersist !== "undefined" && ReplPersist.hold) ReplPersist.hold();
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
          ariaLabel: "New project",
          message: "New project",
          value: Persist.DEFAULT_PROJECT_NAME,
          selection: { start: 0, end: Persist.DEFAULT_PROJECT_NAME.length },
          normalize: NamePrompt.defaultNormalize,
          validate: function(n) {
            return n ? null : "Name is required.";
          },
          confirmLabel: "Create"
        });
      }
      if (projName === null) return;
      switchProjectAndReload(() => Persist.newBlankProject(projName && projName.trim() || Persist.DEFAULT_PROJECT_NAME));
    }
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
    teardown.push(() => {
      resumeDoor = () => false;
    });
    function switchToProject(id) {
      if (id === Persist.getActiveProjectId()) return;
      switchProjectAndReload(() => Persist.setActiveProjectId(id));
    }
    async function deleteProjectInteractive(id) {
      const projects = Persist.listProjects();
      if (projects.length <= 1) return;
      const target = projects.find((p) => p.id === id);
      if (!target) return;
      if (!await ConfirmDialog.confirm({
        subject: target.name,
        message: "Delete this project and all of its files?",
        ariaLabel: "Delete project"
      })) return;
      const wasActive = id === Persist.getActiveProjectId();
      if (wasActive) {
        switchProjectAndReload(() => Persist.deleteProject(id), { replace: true });
        return;
      }
      Persist.deleteProject(id);
      showToast('Deleted project "' + target.name + '".');
    }
    function buildSwitchProjectSubmenu() {
      const projects = Persist.listProjects();
      if (projects.length <= 1) return null;
      const activeId = Persist.getActiveProjectId();
      return projects.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).map((p) => ({
        label: p.name,
        checked: p.id === activeId,
        onSelect: () => switchToProject(p.id)
      }));
    }
    function buildDeleteProjectSubmenu() {
      const all = Persist.listProjects();
      if (all.length <= 1) return null;
      const projects = all.filter((p) => !p.sharedBy);
      if (!projects.length) return null;
      const activeId = Persist.getActiveProjectId();
      return projects.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).map((p) => ({
        label: p.name,
        checked: p.id === activeId,
        onSelect: () => deleteProjectInteractive(p.id)
      }));
    }
    function headerContextFileHint() {
      const n = Persist.listFiles().length;
      if (n === 0) return "No files";
      return n === 1 ? "1 file" : n + " files";
    }
    function normalizeProjectRenameName(raw) {
      if (NamePrompt.defaultNormalize) {
        return NamePrompt.defaultNormalize(raw);
      }
      return String(raw || "").trim();
    }
    function validateProjectRenameName(name) {
      return name ? null : "Name is required.";
    }
    function applyProjectRename(name) {
      Persist.setProjectName(name);
      updateHeaderContext();
    }
    let headerProjectRenameInput = null;
    function endHeaderProjectRename() {
      const el = document.getElementById("header-context");
      if (!el || !headerProjectRenameInput) return;
      const nameEl = document.createElement("span");
      nameEl.className = "header-context-name";
      nameEl.id = "header-context-name";
      headerProjectRenameInput.replaceWith(nameEl);
      headerProjectRenameInput = null;
      el.classList.remove("is-renaming");
    }
    function startHeaderProjectRename() {
      if (headerProjectRenameInput) return;
      const el = document.getElementById("header-context");
      const nameEl = document.getElementById("header-context-name");
      if (!el || !nameEl) return;
      const initial = Persist.getProjectName();
      el.classList.add("is-renaming");
      setTip(el, "");
      const input = document.createElement("input");
      input.type = "text";
      input.className = "header-context-inline-name";
      input.value = initial;
      input.spellcheck = false;
      input.setAttribute("aria-label", "Project name");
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
          showToast(err, { kind: "warn" });
          input.classList.add("is-invalid");
          input.focus();
          input.select();
          setTimeout(() => input.classList.remove("is-invalid"), 400);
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
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          suppressBlurDismiss = true;
          if (commit()) {
            settled = true;
          } else {
            setTimeout(() => {
              suppressBlurDismiss = false;
            }, 0);
          }
        } else if (e.key === "Escape") {
          e.preventDefault();
          dismiss();
        }
      });
      input.addEventListener("input", () => {
        input.size = Math.max(input.value.length, 6);
      });
      input.addEventListener("click", (e) => {
        e.stopPropagation();
      });
      input.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
      });
      input.addEventListener("blur", () => {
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
      const el = document.getElementById("header-context");
      const nameEl = document.getElementById("header-context-name");
      if (!el || !nameEl) return;
      if (headerProjectRenameInput) return;
      nameEl.textContent = Persist.getProjectName();
      const tip = headerContextFileHint();
      el.setAttribute("aria-label", tip);
      setTip(el, tip);
    }
    const headerContextEl = document.getElementById("header-context");
    if (headerContextEl) {
      headerContextEl.addEventListener("click", (e) => {
        if (headerProjectRenameInput) return;
        const nameEl = e.target.closest("#header-context-name");
        if (!nameEl) return;
        e.stopPropagation();
        startHeaderProjectRename();
      });
    }
    function setActiveTabErrorDot(id, hasErrors) {
      if (!editorTabsEl) return;
      const tab = editorTabsEl.querySelector('.editor-tab[data-file-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      if (tab) tab.classList.toggle("has-errors", !!hasErrors);
    }
    onWin("beljar:file-lint", (ev) => {
      const id = persist ? persist.getCurrentFileId() : null;
      if (!id || !ev.detail) return;
      const file = Persist.getFileById(id);
      if (!file) return;
      if (lintKeptByTab(file.name)) {
        rememberCfgLint(id, ev.detail);
        scheduleTabLintStyles();
        return;
      }
      if (ProjectSource.isSignaturePath(file.name)) {
        const health = belFileHealth(id);
        const errs = health.errors || 0;
        const warns = health.warnings || 0;
        setActiveTabErrorDot(id, errs > 0);
        if (getExplorerController() && typeof getExplorerController().setFileDiag === "function") {
          getExplorerController().setFileDiag(id, errs > 0 ? "error" : warns > 0 ? "warning" : null);
        }
      }
    });
    onWin("beljar:explorer-health-changed", () => scheduleTabLintStyles());
    onWin("beljar:development-checked", () => scheduleTabLintStyles());
    const suiteWatch = createSuiteWatch();
    let suiteWatchTimer = 0;
    function watchSuites() {
      suiteWatchTimer = 0;
      const N = window.Notifications;
      if (!N || typeof N.emit !== "function") return;
      const files = Persist.listFiles() || [];
      const open = Persist.getFileById(Persist.getActiveFileId());
      for (const cfg of files.filter((f) => /\.cfg$/i.test(f.name))) {
        const members = ProjectSource.developmentFilesForCfg(files, cfg.name, projectFileText).map((f) => {
          const health = belFileHealth(f.id);
          const first = (health.items || []).find((it) => it.kind === "error");
          return { path: f.name, fileId: f.id, errors: health.errors || 0, line: first ? first.line : void 0 };
        });
        const notice = suiteWatch.observe(cfg.name, members, open ? open.name : null);
        if (notice) N.emit(notice);
      }
    }
    onWin("beljar:explorer-health-changed", () => {
      if (!suiteWatchTimer) suiteWatchTimer = setTimeout(watchSuites, 600);
    });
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
      if (!workspaceEl.classList.contains("is-inspector-open")) {
        closeOtherSidePanels("inspector");
        setSidePanelOpen("inspector", true);
        notifySidePanelLayout();
      }
      requestAnimationFrame(() => refreshInspector({ live: true }));
    }
    if (inspectorBtn && workspaceEl) {
      const hideInspectorTooltipUntilLeave = wireSidebarOpenTooltip(inspectorBtn);
      inspectorBtn.addEventListener("click", () => {
        const wasOpen = workspaceEl.classList.contains("is-inspector-open");
        if (!wasOpen) hideInspectorTooltipUntilLeave();
        const open = toggleSidePanel("inspector");
        if (open) refreshInspector({ live: true });
      });
      onWin("beljar:open-inspector", openInspector);
    }
    const inspectorFollowBtn = document.getElementById("inspector-sync-toggle");
    if (inspectorFollowBtn) {
      inspectorFollowBtn.addEventListener("click", acknowledgeInspectorFollowHint);
    }
    function openLibrary() {
      if (!workspaceEl) return;
      if (!workspaceEl.classList.contains("is-library-open")) {
        closeOtherSidePanels("library");
        setSidePanelOpen("library", true);
        notifySidePanelLayout();
      }
      ensureLibrary();
      if (getLibraryController() && typeof getLibraryController().refresh === "function") {
        getLibraryController().refresh();
      }
    }
    if (libraryBtn && workspaceEl) {
      const hideLibraryTooltipUntilLeave = wireSidebarOpenTooltip(libraryBtn);
      libraryBtn.addEventListener("click", () => {
        if (Hint.dismiss) {
          Hint.dismiss("library");
        }
        const wasOpen = workspaceEl.classList.contains("is-library-open");
        if (!wasOpen) hideLibraryTooltipUntilLeave();
        const open = toggleSidePanel("library");
        if (open) {
          ensureLibrary();
          if (getLibraryController() && typeof getLibraryController().refresh === "function") {
            getLibraryController().refresh();
          }
        }
      });
      if (Hint.show) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            Hint.show({
              id: "library",
              anchor: libraryBtn,
              text: "Check the library to view or insert Beluga examples",
              onClick: openLibrary
            });
          });
        });
      }
    }
    ensureLibrary();
    if (workspaceEl && workspaceEl.classList.contains("is-inspector-open")) {
      scheduleInspectorFollowHint();
    }
    if (libraryBtn && workspaceEl && window.location.hash === "#library") {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      if (!workspaceEl.classList.contains("is-library-open")) libraryBtn.click();
    }
    let harpoonPanelInited = false;
    function ensureHarpoonPanel() {
      if (harpoonPanelInited || typeof HarpoonPanel === "undefined") return;
      const bodyEl = harpoonPanelEl && harpoonPanelEl.querySelector("#harpoon-panel-body");
      if (!bodyEl) return;
      HarpoonPanel.init(bodyEl, { panelEl: harpoonPanelEl });
      harpoonPanelInited = true;
    }
    function refreshHarpoonPanelIfOpen() {
      if (workspaceEl && workspaceEl.classList.contains("is-harpoon-open") && typeof HarpoonPanel !== "undefined" && HarpoonPanel.refresh) {
        HarpoonPanel.refresh();
      }
    }
    if (harpoonBtn && workspaceEl) {
      const hideProofTooltipUntilLeave = wireSidebarOpenTooltip(harpoonBtn);
      harpoonBtn.addEventListener("click", () => {
        const wasOpen = workspaceEl.classList.contains("is-harpoon-open");
        if (!wasOpen) hideProofTooltipUntilLeave();
        const open = toggleSidePanel("harpoon");
        if (open) {
          ensureHarpoonPanel();
          refreshHarpoonPanelIfOpen();
        }
      });
      let harpoonRefreshTimer = null;
      const debouncedHarpoonRefresh = () => {
        if (harpoonRefreshTimer) clearTimeout(harpoonRefreshTimer);
        harpoonRefreshTimer = setTimeout(refreshHarpoonPanelIfOpen, 120);
      };
      onWin("beljar:doc-changed", debouncedHarpoonRefresh);
      onWin("beljar:file-lint", debouncedHarpoonRefresh);
      onWin("beljar:active-editor-view", debouncedHarpoonRefresh);
      onWin("beljar:development-checked", debouncedHarpoonRefresh);
      onWin("beljar:hole-goals-updated", debouncedHarpoonRefresh);
      if (workspaceEl.classList.contains("is-harpoon-open")) {
        ensureHarpoonPanel();
        refreshHarpoonPanelIfOpen();
      }
    }
    document.getElementById("btn-load").addEventListener("click", (e) => {
      const file = activeFileRecord();
      if (file && /\.cfg$/i.test(file.name)) {
        BelugaRun.runModuleCfg(file.name);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && file && moduleNameFor(file.id)) {
        BelugaRun.runModule();
        return;
      }
      Commands.run("run.default");
    });
    document.getElementById("btn-clear").addEventListener("click", () => {
      ReplOutput.clearOutput();
      ReplCommands.resetHistoryIndex();
    });
    if (btnRun) {
      btnRun.addEventListener("click", () => {
        ReplCommands.runCmd();
      });
    }
    if (cmdInput) {
      if (typeof ReplAutocomplete !== "undefined" && ReplAutocomplete.bind) {
        ReplAutocomplete.bind(cmdInput);
      }
      cmdInput.addEventListener("input", () => {
        ReplCommands.resetHistoryIndex();
        if (typeof ReplAutocomplete !== "undefined" && ReplAutocomplete.onInput) {
          ReplAutocomplete.onInput();
        } else if (typeof ReplAutocomplete !== "undefined" && ReplAutocomplete.refresh) {
          ReplAutocomplete.refresh();
        }
      });
      cmdInput.addEventListener("keydown", (e) => {
        if (typeof ReplAutocomplete !== "undefined" && ReplAutocomplete.onKeyDown) {
          if (ReplAutocomplete.onKeyDown(e)) {
            e.preventDefault();
            return;
          }
        }
        if (e.key === "Enter") {
          if (typeof ReplAutocomplete !== "undefined" && ReplAutocomplete.hide) {
            ReplAutocomplete.hide();
          }
          ReplCommands.runCmd();
          return;
        }
        if (e.key === "ArrowUp") {
          if (ReplCommands.historyUp()) e.preventDefault();
          return;
        }
        if (e.key === "ArrowDown") {
          if (ReplCommands.historyDown()) e.preventDefault();
        }
      });
      cmdInput.addEventListener("blur", () => {
        setTimeout(() => {
          if (typeof ReplAutocomplete !== "undefined" && ReplAutocomplete.hide) {
            ReplAutocomplete.hide();
          }
        }, 120);
      });
    }
    function flushEverythingToStorage(pendingOnly) {
      const wasDirty = !!(persist && persist.hasPendingSave && persist.hasPendingSave());
      if (typeof ReplPersist !== "undefined") {
        if (pendingOnly && ReplPersist.saveIfPending) ReplPersist.saveIfPending();
        else if (ReplPersist.saveNow) ReplPersist.saveNow();
      }
      if (persist && !suppressUnloadFlush) {
        if (pendingOnly && persist.flushCheckpointIfDirty) persist.flushCheckpointIfDirty();
        else persist.flushCheckpoint();
      }
      if (!pendingOnly || wasDirty) WorkspaceState.flushWorkspace();
    }
    onWin("beforeunload", () => flushEverythingToStorage(false));
    onWin("pagehide", () => flushEverythingToStorage(false));
    onDoc("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushEverythingToStorage(true);
    });
    {
      RunProgress.bind({
        header: document.getElementById("output-panel-header"),
        fill: document.getElementById("output-header-progress"),
        status: document.getElementById("output-header-status"),
        output: document.getElementById("output")
      });
    }
  }
  function unmount() {
    if (!mounted) return;
    mounted = false;
    while (teardown.length) {
      const off = teardown.pop();
      try {
        off();
      } catch (_) {
      }
    }
    const peers = [
      globalThis.Notifications,
      globalThis.Toasts,
      globalThis.WorkspaceSplit,
      globalThis.SidePanelResize,
      globalThis.CommandPalette,
      globalThis.HarpoonPanel,
      globalThis.Explorer,
      globalThis.Library
    ];
    for (const peer of peers) {
      if (peer && typeof peer.dispose === "function") {
        try {
          peer.dispose();
        } catch (_) {
        }
      }
    }
    if (editor && typeof editor.destroy === "function") {
      try {
        editor.destroy();
      } catch (_) {
      }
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
    pendingTeardown: () => teardown.length
  };
  window.BelJarApp = window.App;
  mount();
})();
