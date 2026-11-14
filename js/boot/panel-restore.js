(() => {
  // js/persist/store.mjs
  var SCHEMA = 5;

  // js/persist/table.mjs
  function typeOf(row) {
    if (row.values) return "enum";
    if (row.type) return row.type;
    if (typeof row.default === "boolean") return "bool";
    if (typeof row.default === "number") return "number";
    return "string";
  }
  function clone(v) {
    return v !== null && typeof v === "object" ? JSON.parse(JSON.stringify(v)) : v;
  }
  function normalizeValue(row, raw) {
    switch (typeOf(row)) {
      case "enum": {
        if (row.values.includes(raw)) return raw;
        if (typeof raw === "string" && raw.trim() !== "" && row.values.some((v) => typeof v === "number")) {
          const n = Number(raw);
          if (row.values.includes(n)) return n;
        }
        return void 0;
      }
      case "bool":
        return typeof raw === "boolean" ? raw : void 0;
      case "string":
        return typeof raw === "string" && raw !== "" ? raw : void 0;
      case "number": {
        let n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
        if (!Number.isFinite(n)) return void 0;
        if (row.min != null && n < row.min) n = row.min;
        if (row.max != null && n > row.max) n = row.max;
        return row.integer ? Math.round(n) : n;
      }
      case "json":
        return row.normalize ? row.normalize(raw) : raw;
      default:
        return void 0;
    }
  }
  function resolveRows(rows, stored) {
    const src = stored && typeof stored === "object" ? stored : {};
    const out = {};
    for (const row of rows) {
      const n = Object.prototype.hasOwnProperty.call(src, row.id) ? normalizeValue(row, src[row.id]) : void 0;
      out[row.id] = clone(n === void 0 ? row.default : n);
    }
    return out;
  }
  function readBootRows(storage, schema, key, rows) {
    try {
      if (storage.getItem("beljar/schema") !== String(schema)) return resolveRows(rows, {});
      const env = JSON.parse(storage.getItem(key) || "null");
      return resolveRows(rows, env && env.data && env.data.values);
    } catch (_) {
      return resolveRows(rows, {});
    }
  }
  function readBootRecord(storage, schema, key) {
    try {
      if (storage.getItem("beljar/schema") !== String(schema)) return null;
      const env = JSON.parse(storage.getItem(key) || "null");
      return env && env.data && typeof env.data === "object" ? env.data : null;
    } catch (_) {
      return null;
    }
  }

  // js/persist/settings-schema.mjs
  var SETTINGS_KEY = "beljar/settings";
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
  function readBootSettings(storage, schema) {
    return readBootRows(storage, schema, SETTINGS_KEY, SETTINGS);
  }

  // js/persist/device-schema.mjs
  var DEVICE_KEY = "beljar/device";
  function stringList(cap) {
    return (raw) => {
      if (!Array.isArray(raw)) return void 0;
      const out = [];
      for (const x of raw) {
        if (typeof x === "string" && x && out.indexOf(x) === -1) out.push(x);
      }
      return cap ? out.slice(0, cap) : out;
    };
  }
  function oneRunModel(raw) {
    if (!raw || typeof raw !== "object") return void 0;
    const { baseMs, msPerLine, sampleCount } = raw;
    if (!(typeof msPerLine === "number" && msPerLine > 0) || !(typeof baseMs === "number" && baseMs >= 0)) return void 0;
    return {
      baseMs,
      msPerLine,
      sampleCount: typeof sampleCount === "number" && sampleCount >= 1 ? Math.floor(sampleCount) : 1
    };
  }
  function runModel(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return void 0;
    if (typeof raw.msPerLine === "number") {
      const legacy = oneRunModel(raw);
      return legacy ? { stable: legacy } : void 0;
    }
    const out = {};
    for (const [build, model] of Object.entries(raw)) {
      const m = /^[\w-]{1,32}$/.test(build) ? oneRunModel(model) : void 0;
      if (m) out[build] = m;
    }
    return out;
  }
  function accountIds(raw) {
    if (!Array.isArray(raw)) return void 0;
    return [...new Set(raw.filter((id) => typeof id === "string" && id !== ""))];
  }
  var idList = accountIds;
  var PANEL_W = { group: "layout", default: 250, min: 160, max: 512, integer: true, boot: true };
  var PANEL_H = { group: "layout", default: 190, min: 96, max: 384, integer: true, boot: true };
  var DEVICE = [
    // which project the next load opens (a page stays on the one it opened: work.mjs)
    { id: "activeProject", type: "string", default: "" },
    // the account this browser is signed in as ('' signed out): whose projects it
    // shows, and who owns a new one (work.mjs). An opaque id, never a credential.
    { id: "account", type: "string", default: "" },
    // signed out with "Keep in this browser": the accounts whose projects stay
    // here, usable signed out and never adopted by another account (work.mjs
    // `isVisible`). Each leaves the list when it signs in again.
    { id: "keptAccounts", type: "json", default: [], normalize: accountIds },
    // Signed out with "Remove": the account whose projects are still to leave
    // this browser ('' none). They go when the next page loads (work.mjs
    // `finishSignOut`), never under the page that signed out, which is still live.
    { id: "leftAccount", type: "string", default: "" },
    // And the projects of it that stay, kept for it: a session that ended
    // elsewhere leaves behind nothing the cloud lacks (account.mjs `sessionEnded`).
    { id: "leftKeep", type: "json", default: [], normalize: idList },
    // Why this browser was signed out without asking ('' none): 'elsewhere' or
    // 'ended'. Said once, by the page that loads next (account.mjs).
    { id: "signedOutNote", type: "string", default: "" },
    // Signing in again: the account whose work this browser should come back
    // to, and the project it had open when it signed out here ('' the newest).
    // Used once, by the first load that finds a blank placeholder open
    // (account.mjs `resumeAfterSignIn`, work.mjs `isBlankProject`).
    { id: "resumeAccount", type: "string", default: "" },
    { id: "resumeProject", type: "string", default: "" },
    // "Back online: Ask me first": the account whose offline edits wait
    // for the person ('' none). Outlives a reload (sync/hold.mjs).
    { id: "syncHeldFor", type: "string", default: "" },
    // durability.mjs: when this browser was last asked to keep BelJar's storage,
    // and when this device was told Safari may delete it (ms; 0: never)
    { id: "persistAskedAt", type: "number", default: 0 },
    { id: "durabilityWarnedAt", type: "number", default: 0 },
    // layout
    { id: "editorSplit", group: "layout", default: 0.5, min: 0.18, max: 0.82, boot: true },
    { id: "explorerWidth", ...PANEL_W, cssVar: "--explorer-w" },
    { id: "explorerHeight", ...PANEL_H, max: 320, cssVar: "--explorer-h" },
    { id: "inspectorWidth", ...PANEL_W, cssVar: "--inspector-w" },
    { id: "inspectorHeight", ...PANEL_H, cssVar: "--inspector-h" },
    { id: "libraryWidth", ...PANEL_W, cssVar: "--library-w" },
    { id: "libraryHeight", ...PANEL_H, cssVar: "--library-h" },
    { id: "harpoonWidth", ...PANEL_W, cssVar: "--harpoon-w" },
    { id: "harpoonHeight", ...PANEL_H, cssVar: "--harpoon-h" },
    { id: "harpoonDetailsCollapsed", default: false },
    // the dependency graph panel
    { id: "graphLayout", default: "force", values: ["force", "flat"] },
    { id: "graphImpl", default: "show", values: ["show", "hide"] },
    { id: "graphDepth", default: 1, values: [1, 2, 3] },
    { id: "graphLabelDensity", default: 3, values: [1, 2, 3, 4, 5] },
    { id: "graphSidebarCollapsed", default: false },
    // what this device has learned or been told
    { id: "dismissedHints", type: "json", default: [], normalize: stringList() },
    { id: "commandLineHistory", type: "json", default: [], normalize: stringList(50) },
    // the commands run from the palette, newest first: its Recent section (command-palette.mjs)
    { id: "paletteRecent", type: "json", default: [], normalize: stringList(20) },
    // the run-time estimator's models, one per Beluga build (repl/run-progress.mjs)
    { id: "runModel", type: "json", default: {}, normalize: runModel },
    { id: "jumpLog", default: false }
  ];
  var BY_ID2 = new Map(DEVICE.map((row) => [row.id, row]));
  function readBootDevice(storage, schema) {
    return readBootRows(storage, schema, DEVICE_KEY, DEVICE);
  }

  // js/persist/keys.mjs
  function projectPrefix(pid) {
    return "beljar/p/" + pid + "/";
  }
  function metaKey(pid) {
    return projectPrefix(pid) + "meta";
  }
  function sessionKey(pid) {
    return projectPrefix(pid) + "session";
  }
  function readBootSession(storage, schema) {
    try {
      var pid = readBootDevice(storage, schema).activeProject;
      if (!pid) return null;
      var env = JSON.parse(storage.getItem(sessionKey(pid)) || "null");
      return env && env.data && typeof env.data === "object" ? env.data : null;
    } catch (_) {
      return null;
    }
  }

  // js/frame/routes.mjs
  var g = typeof window !== "undefined" ? window : globalThis;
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
    if (g.BELJAR_DEPLOYED) return true;
    const path = g.location && typeof g.location.pathname === "string" ? g.location.pathname : "";
    return EDIT_SHORT.test(path) || SHARE_PATH.test(path) || LIBRARY_PATH.test(path);
  }
  function query(pairs) {
    const parts = [];
    for (const [k, v] of pairs) if (v) parts.push(k + "=" + encodeURIComponent(v));
    return parts.length ? "?" + parts.join("&") : "";
  }
  function startsOnLast() {
    const S = g.Settings;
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
      return new URL(rel, g.location && g.location.href ? g.location.href : "https://beljar.deanbarry.com/").href;
    } catch (_) {
      return rel;
    }
  }
  function libraryUrl(id, absolute) {
    const rel = short() ? "/library" + (id ? "/" + encodeURIComponent(id) : "") : "index.html?library" + (id ? "=" + encodeURIComponent(id) : "");
    if (!absolute) return rel;
    try {
      return new URL(rel, g.location && g.location.href ? g.location.href : "https://beljar.deanbarry.com/").href;
    } catch (_) {
      return rel;
    }
  }
  function joinUrl(id, absolute) {
    const rel = short() ? "/j/" + encodeURIComponent(id) : "index.html" + query([["join", id]]);
    if (!absolute) return rel;
    try {
      return new URL(rel, g.location && g.location.href ? g.location.href : "https://beljar.deanbarry.com/").href;
    } catch (_) {
      return rel;
    }
  }
  function signInUrl(loc) {
    const l = loc || g.location;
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
    if (typeof g.open === "function") g.open(ISSUES_URL, "_blank", "noopener");
  }
  function go(url, opts) {
    if (!g.location) return;
    if (opts && opts.replace) g.location.replace(url);
    else g.location.assign(url);
  }
  function settle(url) {
    const h = g.history;
    const l = g.location;
    if (!h || !l || typeof h.replaceState !== "function") return false;
    const u = String(url);
    h.replaceState(h.state, "", u.includes("#") ? u : u + String(l.hash || ""));
    return true;
  }
  function show(url) {
    const h = g.history;
    if (!h || typeof h.pushState !== "function") return false;
    h.pushState(null, "", url);
    return true;
  }
  function nameProject(pid) {
    const l = g.location;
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
  g.Routes = Routes;

  // js/boot/boot-project.mjs
  function showableProject(storage, device, pid) {
    if (!pid) return null;
    const meta = readBootRecord(storage, SCHEMA, metaKey(pid));
    if (!meta) return null;
    const owner = meta.owner == null ? null : meta.owner;
    const account = device && device.account || null;
    const kept = device && Array.isArray(device.keptAccounts) ? device.keptAccounts : [];
    if (owner !== null && owner !== account && !(!account && kept.includes(owner))) return null;
    return meta;
  }

  // js/boot/panel-restore-core.mjs
  function paintProjectName(document2, storage, loc) {
    const el = document2.getElementById("header-context-name");
    if (!el) return null;
    const device = readBootDevice(storage, SCHEMA);
    const meta = showableProject(storage, device, projectOf(loc) || device.activeProject);
    if (!meta || typeof meta.name !== "string" || !meta.name) return null;
    el.textContent = meta.name;
    return meta.name;
  }
  var PANEL_CONFIG = {
    harpoon: {
      workspaceClass: "is-harpoon-open",
      panelId: "harpoon-panel",
      buttonId: "btn-harpoon"
    },
    library: {
      workspaceClass: "is-library-open",
      panelId: "library-panel",
      buttonId: "btn-library"
    },
    inspector: {
      workspaceClass: "is-inspector-open",
      panelId: "inspector-panel",
      buttonId: "btn-inspector"
    },
    explorer: {
      workspaceClass: "is-explorer-open",
      panelId: "explorer-panel",
      buttonId: "btn-files"
    }
  };
  function resolveActivePanel(storage) {
    if (!readBootSettings(storage, SCHEMA).restorePanels) return null;
    const session = readBootSession(storage, SCHEMA);
    const panel = session && session.panel;
    return typeof panel === "string" && PANEL_CONFIG[panel] ? panel : null;
  }
  function applyActivePanel(document2, activePanel) {
    const cfg = PANEL_CONFIG[activePanel];
    if (!cfg) return false;
    const workspace = document2.querySelector(".workspace");
    if (!workspace) return false;
    workspace.classList.add(cfg.workspaceClass);
    const panel = document2.getElementById(cfg.panelId);
    if (panel) panel.setAttribute("aria-hidden", "false");
    const button = document2.getElementById(cfg.buttonId);
    if (button) {
      button.classList.add("is-active");
      button.setAttribute("aria-pressed", "true");
    }
    return true;
  }
  function restorePanelState(document2, storage) {
    const activePanel = resolveActivePanel(storage);
    if (!activePanel) return false;
    return applyActivePanel(document2, activePanel);
  }

  // js/boot/panel-restore.mjs
  try {
    restorePanelState(document, localStorage);
  } catch (_) {
  }
  try {
    paintProjectName(document, localStorage, location);
  } catch (_) {
  }
})();
