(() => {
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
    let toggle2 = false;
    if (name.endsWith("!")) {
      name = name.slice(0, -1);
      toggle2 = true;
    }
    let negated = false;
    if (!findSetting(name) && name.startsWith("no") && findSetting(name.slice(2))) {
      name = name.slice(2);
      negated = true;
    }
    const spec = findSetting(name);
    if (!spec) {
      return { error: "unknown", name, near: nearestSetting(name), typed, value, negated, toggle: toggle2 };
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
    else if (toggle2) requested = void 0;
    else if (spec.kind === "bool" || spec.on !== void 0) requested = true;
    else requested = void 0;
    return { spec, requested };
  }
  function describeChange(spec, value) {
    if (value === true) return spec.title + " on";
    if (value === false) return spec.title + " off";
    const labels = spec.labels || {};
    return spec.title + ": " + (labels[value] != null ? labels[value] : String(value));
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
  var Commands = {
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
  global.Commands = Commands;

  // js/ui/list-step.mjs
  var LIST_STEP = { n: 1, m: 1, p: -1 };
  var LIST_PAGE = 8;
  function stepLetter(e) {
    if (!e.ctrlKey || e.shiftKey) return "";
    if (e.key && e.key.length === 1) return e.key.toLowerCase();
    if (e.code && e.code.length === 4 && e.code.startsWith("Key")) return e.code[3].toLowerCase();
    return "";
  }
  function listStepDelta(e, opts) {
    if (!e || e.altKey || e.metaKey) return 0;
    const arrows = !opts || opts.arrows !== false;
    if (e.key === "PageDown") return LIST_PAGE;
    if (e.key === "PageUp") return -LIST_PAGE;
    if (arrows && !e.ctrlKey && !e.shiftKey) {
      if (e.key === "ArrowDown") return 1;
      if (e.key === "ArrowUp") return -1;
    }
    const letter = stepLetter(e);
    if (letter && LIST_STEP[letter] !== void 0) return LIST_STEP[letter];
    const KB = typeof globalThis !== "undefined" ? globalThis.Keybindings : null;
    if (KB && typeof KB.matchesId === "function") {
      if (!arrows && (e.key === "ArrowDown" || e.key === "ArrowUp")) return 0;
      if (KB.matchesId(e, "motion.line-down")) return 1;
      if (KB.matchesId(e, "motion.line-up")) return -1;
    }
    return 0;
  }

  // js/ui/command-palette.mjs
  var global2 = globalThis;
  function fuzzyScore(query, text) {
    if (!query) return { score: 0, positions: [] };
    const t = String(text || "");
    const q = query.toLowerCase();
    const tl = t.toLowerCase();
    if (q.length > tl.length) return null;
    let score = 0;
    let prev = -2;
    let from = 0;
    const positions = [];
    for (let qi = 0; qi < q.length; qi++) {
      const idx = tl.indexOf(q[qi], from);
      if (idx < 0) return null;
      let s = 1;
      if (idx === prev + 1) s += 4;
      const before = idx > 0 ? t[idx - 1] : "";
      const isWordStart = idx === 0 || before === " " || before === "-" || before === "_" || before === "." || before === "/" || before === ":";
      const isHump = t[idx] >= "A" && t[idx] <= "Z" && before >= "a" && before <= "z";
      if (isWordStart || isHump) s += 6;
      score += s;
      positions.push(idx);
      prev = idx;
      from = idx + 1;
    }
    const spread = positions[positions.length - 1] - positions[0] - (q.length - 1);
    score -= Math.floor(spread * 0.5);
    if (positions[0] === 0) score += 3;
    return { score, positions };
  }
  function substringPositions(query, text) {
    if (!query) return null;
    const t = String(text || "");
    const q = String(query);
    const idx = t.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0) return null;
    const positions = [];
    for (let i = 0; i < q.length; i++) positions.push(idx + i);
    return positions;
  }
  function parseInput(raw) {
    const s = String(raw || "");
    if (s.startsWith(">")) return { mode: "commands", query: s.slice(1).trim() };
    if (s.startsWith("@")) return { mode: "symbols", query: s.slice(1).trim() };
    if (s.startsWith("%")) return { mode: "search", query: s.slice(1).trim() };
    if (s.startsWith("#")) {
      return { mode: "search", query: s.slice(1).trim(), legacyHash: true };
    }
    if (s.startsWith(":")) return { mode: "line", query: s.slice(1).trim() };
    if (s.startsWith("!")) return { mode: "problems", query: s.slice(1).trim() };
    if (s.startsWith("/")) return { mode: "library", query: s.slice(1).trim() };
    if (s.startsWith("?")) return { mode: "help", query: s.slice(1).trim() };
    return { mode: "anywhere", query: s.trim() };
  }
  function rankItems(items, query, limit) {
    const cap = limit || 50;
    if (!query) {
      return items.slice(0, cap).map((item) => ({ ...item, _match: null }));
    }
    const scored = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const onTitle = fuzzyScore(query, item.title);
      if (onTitle) {
        scored.push({ item, score: onTitle.score, positions: onTitle.positions, index: i });
        continue;
      }
      if (item.detail) {
        const onDetail = fuzzyScore(query, item.detail);
        if (onDetail) scored.push({ item, score: onDetail.score * 0.5, positions: null, index: i });
      }
    }
    scored.sort((a, b) => b.score - a.score || a.index - b.index);
    return scored.slice(0, cap).map((s) => ({ ...s.item, _match: s.positions }));
  }
  function formatShortcutPart(part, isMac) {
    if (part === "Mod") return isMac ? "\u2318" : "Ctrl";
    if (part === "Shift") return isMac ? "\u21E7" : "Shift";
    if (part === "Alt") return isMac ? "\u2325" : "Alt";
    return part;
  }
  function shortcutParts(spec, isMac) {
    if (!spec) return [];
    return String(spec).split("+").map((part) => formatShortcutPart(part, isMac));
  }
  function formatShortcut(spec, isMac) {
    if (!spec) return "";
    const parts = shortcutParts(spec, isMac);
    return parts.join(isMac ? "" : "+");
  }
  function parseLineQuery(query) {
    const m = String(query || "").match(/^(\d+)(?::(\d+))?$/);
    if (!m) return null;
    const line = parseInt(m[1], 10);
    const col = m[2] != null ? parseInt(m[2], 10) : 1;
    if (!Number.isFinite(line) || line < 1) return null;
    return { line, col: Number.isFinite(col) && col >= 1 ? col : 1 };
  }
  var HELP_CATALOG = [
    { mode: "anywhere", title: "Anywhere", detail: "Go to files & symbols", prefix: "", commandId: "nav.anywhere" },
    { mode: "commands", title: "Commands", detail: "Run a command", prefix: ">", commandId: "tools.commands" },
    { mode: "symbols", title: "Symbols", detail: "Go to symbol", prefix: "@", commandId: "nav.symbol" },
    { mode: "search", title: "Search project", detail: "Find text across files", prefix: "%", commandId: "edit.search-project" },
    { mode: "line", title: "Go to line", detail: "Jump to line[:column]", prefix: ":" },
    { mode: "problems", title: "Problems", detail: "Errors & warnings", prefix: "!" },
    { mode: "library", title: "Library", detail: "Go to a record in the library", prefix: "/" },
    { mode: "help", title: "Help", detail: "This mode list", prefix: "?" }
  ];
  var MODE_META = {
    anywhere: { label: "Anywhere", placeholder: "Go to file/symbol or change mode\u2026" },
    commands: { label: "Commands", placeholder: "Type a command\u2026" },
    symbols: { label: "Symbols", placeholder: "Go to symbol\u2026" },
    search: { label: "Search", placeholder: "Search project text\u2026" },
    line: { label: "Line", placeholder: "Line number, or line:column\u2026" },
    problems: { label: "Problems", placeholder: "Filter errors & warnings\u2026" },
    library: { label: "Library", placeholder: "Go to a record in the library\u2026" },
    help: { label: "Help", placeholder: "Filter modes\u2026" }
  };
  var MODE_PREFIX = {
    anywhere: "",
    commands: ">",
    symbols: "@",
    search: "%",
    line: ":",
    problems: "!",
    library: "/",
    help: "?"
  };
  var PROVIDER_KINDS = ["files", "symbols", "search", "problems", "library"];
  var providers = /* @__PURE__ */ Object.create(null);
  for (const k of PROVIDER_KINDS) providers[k] = null;
  function register(cmd) {
    if (!cmd || !cmd.id || typeof cmd.run !== "function") return;
    Commands.define(Object.assign({ palette: true }, cmd));
  }
  function unregister2(id) {
    Commands.unregister(id);
  }
  function setProvider(kind, fn) {
    if (PROVIDER_KINDS.indexOf(kind) < 0) return;
    providers[kind] = fn;
  }
  function modeAvailable(mode) {
    if (mode === "anywhere" || mode === "commands" || mode === "help") return true;
    if (mode === "line") return !!global2.CurrentEditor;
    return typeof providers[mode] === "function";
  }
  function parseHere(raw) {
    const parsed = parseInput(raw);
    return modeAvailable(parsed.mode) ? parsed : { mode: "anywhere", query: String(raw || "").trim() };
  }
  function setModeMeta(mode, meta) {
    if (!MODE_META[mode] || !meta) return;
    MODE_META[mode] = Object.assign({}, MODE_META[mode], meta);
  }
  function activeCommands() {
    return Commands.list({ palette: true, runnable: true, available: true });
  }
  function listCommands() {
    return Commands.list({ palette: true }).map((c) => ({
      id: c.id,
      title: c.title || c.id,
      section: c.section || "",
      shortcut: c.shortcut || "",
      detail: c.detail || ""
    }));
  }
  function providerItems(kind, arg) {
    const fn = providers[kind];
    if (!fn) return [];
    try {
      return fn(arg) || [];
    } catch {
      return [];
    }
  }
  var RECENT_COMMANDS = 5;
  var BEFORE_TYPING = {
    anywhere: [
      { from: "files", section: "Files", order: "recent" },
      { from: "symbols", label: "Symbols" }
    ],
    commands: [
      { from: "commands", label: "Recent", only: "used", order: "recent", max: RECENT_COMMANDS },
      { from: "commands", unshown: true }
    ],
    symbols: [
      { from: "symbols" }
    ]
  };
  function byRecent(items) {
    return items.map((item, i) => ({ item, i })).sort((a, b) => (b.item.usedAt || 0) - (a.item.usedAt || 0) || a.i - b.i).map((x) => x.item);
  }
  function listBeforeTyping(mode, source) {
    const plan = BEFORE_TYPING[mode];
    if (!plan) return null;
    const shown = /* @__PURE__ */ new Set();
    const out = [];
    for (const part of plan) {
      let items = source(part.from) || [];
      if (part.unshown) items = items.filter((it) => !shown.has(it));
      if (part.only === "used") items = items.filter((it) => it.usedAt > 0);
      if (part.order === "recent") items = byRecent(items);
      if (part.max) items = items.slice(0, part.max);
      for (const it of items) {
        shown.add(it);
        out.push({ ...it, section: part.label || it.section || part.section || "", _match: null });
      }
    }
    return out;
  }
  function recentCommands() {
    const D = global2.Device;
    try {
      return D ? D.get("paletteRecent") || [] : [];
    } catch {
      return [];
    }
  }
  function rememberCommand(id) {
    const D = global2.Device;
    if (!D || !id) return;
    try {
      D.set("paletteRecent", [id].concat(recentCommands().filter((x) => x !== id)));
    } catch {
    }
  }
  var IS_MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.platform || "");
  var ui = null;
  var isOpen = false;
  var sessionId = 0;
  var flatItems = [];
  var activeIndex = 0;
  var restoreFocusTo = null;
  var SEARCH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  function buildUi() {
    const backdrop = document.createElement("div");
    backdrop.className = "jar-palette-backdrop";
    backdrop.addEventListener("pointerdown", close);
    const panel = document.createElement("div");
    panel.className = "jar-palette";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Command palette");
    const inputWrap = document.createElement("div");
    inputWrap.className = "jar-palette-inputwrap";
    const modeChip = document.createElement("span");
    modeChip.className = "jar-palette-mode";
    modeChip.setAttribute("aria-hidden", "true");
    const iconHost = document.createElement("span");
    iconHost.className = "jar-palette-icon";
    iconHost.innerHTML = SEARCH_ICON;
    iconHost.setAttribute("aria-hidden", "true");
    const input = document.createElement("input");
    input.type = "text";
    input.className = "jar-palette-input";
    input.placeholder = MODE_META.anywhere.placeholder;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("data-surface-find", "");
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", "jar-palette-list");
    inputWrap.append(modeChip, iconHost, input);
    const list2 = document.createElement("div");
    list2.className = "jar-palette-list";
    list2.id = "jar-palette-list";
    list2.setAttribute("role", "listbox");
    const empty = document.createElement("div");
    empty.className = "jar-palette-empty";
    empty.textContent = "No matching results";
    empty.hidden = true;
    const hint = document.createElement("div");
    hint.className = "jar-palette-hint";
    hint.hidden = true;
    panel.append(inputWrap, list2, empty, hint);
    input.addEventListener("input", renderResults);
    input.addEventListener("keydown", (e) => {
      const delta = listStepDelta(e);
      if (delta) {
        e.preventDefault();
        setActive(activeIndex + delta);
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        runActive();
      } else if (e.key === "Escape" || e.ctrlKey && e.key === "g") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab") {
        e.preventDefault();
      }
    });
    document.body.append(backdrop, panel);
    ui = { backdrop, panel, input, list: list2, empty, hint, modeChip };
    return ui;
  }
  var commandItemsCache = null;
  var commandItemsKey = "";
  function commandItems() {
    const key = `${sessionId}|${Commands.version()}`;
    if (commandItemsCache && commandItemsKey === key) return commandItemsCache;
    commandItemsKey = key;
    const recent = recentCommands();
    commandItemsCache = activeCommands().map((c) => ({
      id: c.id,
      command: true,
      usedAt: recent.indexOf(c.id) < 0 ? 0 : recent.length - recent.indexOf(c.id),
      title: c.title,
      section: c.section || "Commands",
      shortcut: Commands.liveChord ? Commands.liveChord(c.id) || "" : "",
      detail: c.detail || "",
      run: c.run
    }));
    return commandItemsCache;
  }
  function helpItems() {
    return HELP_CATALOG.filter((h) => modeAvailable(h.mode)).map((h) => {
      let shortcut = h.prefix || "bare";
      if (h.commandId) {
        const live = Commands.liveChord ? Commands.liveChord(h.commandId) : "";
        if (live) shortcut = live;
      }
      const meta = MODE_META[h.mode] || {};
      return {
        title: (h.prefix ? h.prefix + "  " : "") + (meta.helpTitle || h.title),
        detail: meta.helpDetail || h.detail,
        shortcut,
        section: "Modes",
        run: () => {
          open({ mode: h.mode });
        }
      };
    });
  }
  function lineJumpItems(query) {
    const parsed = parseLineQuery(query);
    if (!parsed) {
      if (!query) return [];
      return [];
    }
    return [{
      title: "Go to line " + parsed.line + (query.indexOf(":") >= 0 ? ", column " + parsed.col : ""),
      detail: "Current file",
      mono: false,
      run: () => {
        const ed = global2.CurrentEditor;
        if (!ed || typeof ed.getView !== "function") return;
        const view = ed.getView();
        if (!view) return;
        const doc = view.state.doc;
        const line = Math.min(Math.max(1, parsed.line), doc.lines);
        const lineObj = doc.line(line);
        const col = Math.min(Math.max(1, parsed.col), lineObj.length + 1);
        const pos = Math.min(lineObj.from + col - 1, lineObj.to);
        if (typeof ed.jumpToRange === "function") ed.jumpToRange({ from: pos, to: pos });
        else {
          view.dispatch({ selection: { anchor: pos, head: pos }, scrollIntoView: true });
          view.focus();
        }
      }
    }];
  }
  function gatherItems(parsed) {
    if (!parsed.query) {
      const listed = listBeforeTyping(parsed.mode, (from) => from === "commands" ? commandItems() : providerItems(from));
      if (listed) return listed;
    }
    if (parsed.mode === "symbols") {
      return rankItems(providerItems("symbols"), parsed.query, 80);
    }
    if (parsed.mode === "search") {
      return providerItems("search", parsed.query).slice(0, 60).map((item) => {
        const positions = substringPositions(parsed.query, item.title);
        return { ...item, _match: positions };
      });
    }
    if (parsed.mode === "commands") {
      return rankItems(commandItems(), parsed.query, 300);
    }
    if (parsed.mode === "line") {
      return lineJumpItems(parsed.query);
    }
    if (parsed.mode === "problems") {
      return rankItems(providerItems("problems", parsed.query), parsed.query, 60);
    }
    if (parsed.mode === "library") {
      return rankItems(providerItems("library", parsed.query), parsed.query, 40);
    }
    if (parsed.mode === "help") {
      return rankItems(helpItems(), parsed.query, 20);
    }
    const files = providerItems("files").map((f) => ({ section: "Files", ...f }));
    const symbols = providerItems("symbols").map((s) => ({ ...s, section: "Symbols" }));
    return rankItems(files.concat(symbols), parsed.query, 50);
  }
  function emptyMessage(parsed) {
    if (parsed.legacyHash) return "Project search is now %. Type after % to search.";
    if (parsed.mode === "search" && !parsed.query) {
      return "Type to search the project\u2026";
    }
    if (parsed.mode === "line") {
      return parsed.query ? "Enter a line number (e.g. 42 or 42:8)" : "Type a line number\u2026";
    }
    if (parsed.mode === "problems") return "No problems in the project";
    if (parsed.mode === "library") {
      return parsed.query ? "Nothing in the library matches" : "Type to search the library\u2026";
    }
    if (parsed.mode === "help") return "No matching modes";
    return "No matching results";
  }
  function syncModeChrome(parsed) {
    const meta = MODE_META[parsed.mode] || MODE_META.anywhere;
    ui.modeChip.textContent = meta.label;
    ui.input.placeholder = meta.placeholder;
    ui.panel.setAttribute("data-mode", parsed.mode);
  }
  function renderResults() {
    if (!ui) return;
    const parsed = parseHere(ui.input.value);
    syncModeChrome(parsed);
    flatItems = gatherItems(parsed);
    const grouped = !parsed.query && (parsed.mode === "commands" || parsed.mode === "anywhere" || parsed.mode === "help" || parsed.mode === "problems");
    ui.list.innerHTML = "";
    ui.empty.hidden = flatItems.length > 0;
    ui.empty.textContent = emptyMessage(parsed);
    const showHint = parsed.mode === "anywhere" && !parsed.query;
    ui.hint.hidden = !showHint;
    if (showHint) {
      ui.hint.textContent = ["> for commands", modeAvailable("search") ? "% to search project" : "", "? to see modes"].filter(Boolean).join(" \xB7 ");
    }
    let lastSection = null;
    flatItems.forEach((item, i) => {
      if (grouped && item.section && item.section !== lastSection) {
        lastSection = item.section;
        const head = document.createElement("div");
        head.className = "jar-palette-section";
        head.textContent = item.section;
        ui.list.appendChild(head);
      }
      const row = document.createElement("div");
      row.className = "jar-palette-item";
      if (item.severity === "error") row.classList.add("is-severity-error");
      if (item.severity === "warning") row.classList.add("is-severity-warning");
      if (item.kind === "library") row.classList.add("is-library");
      row.id = "jar-palette-opt-" + i;
      row.setAttribute("role", "option");
      row.setAttribute("data-index", String(i));
      const title = document.createElement("span");
      title.className = "jar-palette-item-title" + (item.mono ? " is-mono" : "");
      appendHighlighted(title, item.title, item._match);
      row.appendChild(title);
      const side = item.shortcut || item.detail;
      if (side) {
        const meta = document.createElement("span");
        meta.className = item.shortcut ? "jar-palette-item-shortcut" : "jar-palette-item-detail";
        meta.textContent = side;
        row.appendChild(meta);
      }
      row.addEventListener("pointerdown", (e) => e.preventDefault());
      row.addEventListener("click", () => {
        activeIndex = i;
        runActive();
      });
      row.addEventListener("pointermove", () => {
        if (activeIndex !== i) setActive(i, { scroll: false });
      });
      ui.list.appendChild(row);
    });
    setActive(0, { scroll: true });
  }
  function appendHighlighted(el, text, positions) {
    if (!positions || !positions.length) {
      el.textContent = text;
      return;
    }
    const set = new Set(positions);
    let run2 = "";
    let runHit = set.has(0);
    for (let i = 0; i < text.length; i++) {
      const hit = set.has(i);
      if (hit !== runHit) {
        flush();
        runHit = hit;
      }
      run2 += text[i];
    }
    flush();
    function flush() {
      if (!run2) return;
      if (runHit) {
        const b = document.createElement("b");
        b.textContent = run2;
        el.appendChild(b);
      } else {
        el.appendChild(document.createTextNode(run2));
      }
      run2 = "";
    }
  }
  function setActive(index, opts) {
    if (!ui || !flatItems.length) {
      activeIndex = 0;
      if (ui) ui.input.removeAttribute("aria-activedescendant");
      return;
    }
    const n = flatItems.length;
    activeIndex = (index % n + n) % n;
    const rows = ui.list.querySelectorAll(".jar-palette-item");
    rows.forEach((row) => {
      const on = Number(row.getAttribute("data-index")) === activeIndex;
      row.classList.toggle("is-active", on);
      row.setAttribute("aria-selected", on ? "true" : "false");
    });
    ui.input.setAttribute("aria-activedescendant", "jar-palette-opt-" + activeIndex);
    if (!opts || opts.scroll !== false) {
      const row = ui.list.querySelector(".jar-palette-item.is-active");
      if (row) row.scrollIntoView({ block: "nearest" });
    }
  }
  function runActive() {
    const item = flatItems[activeIndex];
    if (!item) return;
    if (item.command) rememberCommand(item.id);
    close();
    try {
      item.run();
    } catch (err) {
      if (global2.console && console.error) console.error("[palette]", err);
      if (global2.Toasts && global2.Toasts.warn) {
        const msg = err && err.message ? String(err.message) : String(err);
        global2.Toasts.warn("Command failed: " + msg);
      }
    }
  }
  function open(opts) {
    let mode = "anywhere";
    if (opts && opts.mode && MODE_PREFIX[opts.mode] != null && modeAvailable(opts.mode)) mode = opts.mode;
    if (!ui) buildUi();
    sessionId += 1;
    commandItemsCache = null;
    restoreFocusTo = document.activeElement;
    isOpen = true;
    ui.backdrop.classList.add("is-open");
    ui.panel.classList.add("is-open");
    ui.input.value = MODE_PREFIX[mode] + (opts && typeof opts.query === "string" ? opts.query : "");
    renderResults();
    ui.input.focus();
    const len = ui.input.value.length;
    try {
      ui.input.setSelectionRange(len, len);
    } catch (_) {
    }
  }
  function close() {
    if (!ui || !isOpen) return;
    isOpen = false;
    ui.backdrop.classList.remove("is-open");
    ui.panel.classList.remove("is-open");
    const back = restoreFocusTo;
    restoreFocusTo = null;
    if (back && typeof back.focus === "function" && document.contains(back)) back.focus();
  }
  function toggle(opts) {
    if (isOpen) close();
    else open(opts);
  }
  function runCommandEntry() {
    var style = Settings.get("keymapStyle");
    var line = typeof StatusStrip !== "undefined" && StatusStrip.openCommandLine;
    if (!line) return toggle({ mode: "commands" });
    if (style === "emacs") return StatusStrip.openCommandLine("", { prompt: "M-x" });
    return StatusStrip.openCommandLine("");
  }
  var fallbackKeydown = null;
  function onFallbackKeydown(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = (e.key || "").toLowerCase();
    if (key === "k" && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggle({ mode: "anywhere" });
    } else if (key === "p" && e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggle({ mode: "commands" });
    } else if (key === "o" && e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggle({ mode: "symbols" });
    } else if (key === "f" && e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggle({ mode: "search" });
    }
  }
  function dispose() {
    close();
    if (fallbackKeydown) {
      window.removeEventListener("keydown", fallbackKeydown, true);
      fallbackKeydown = null;
    }
  }
  function init() {
    dispose();
    if (typeof Keybindings !== "undefined" && typeof Keybindings.initGlobals === "function") {
      Keybindings.initGlobals({
        "nav.anywhere": () => toggle({ mode: "anywhere" }),
        "tools.commands": runCommandEntry,
        "nav.symbol": () => toggle({ mode: "symbols" }),
        "edit.search-project": () => toggle({ mode: "search" })
      }, {
        // ⛔ Everything else runs through the registry. These four need a
        // closure because they open a specific palette MODE; the other 63
        // global commands are ordinary ids, and without this they accepted a
        // chord in the Keybindings sheet and did nothing when pressed.
        //
        // Null when nothing is attached yet, so the chord falls through to the
        // browser rather than being swallowed by a handler that cannot act.
        fallback: (id) => {
          const cmd = Commands.get(id);
          if (!cmd || typeof cmd.run !== "function") return null;
          return () => Commands.run(id);
        }
      });
      return;
    }
    fallbackKeydown = onFallbackKeydown;
    window.addEventListener("keydown", fallbackKeydown, true);
  }
  function shortcutLabelFor(idOrSpec) {
    if (typeof Keybindings !== "undefined" && Keybindings.has(idOrSpec)) {
      return Keybindings.labelFor(idOrSpec);
    }
    return formatShortcut(idOrSpec, IS_MAC);
  }
  global2.CommandPalette = {
    register,
    dispose,
    unregister: unregister2,
    setProvider,
    setModeMeta,
    modeAvailable,
    open,
    close,
    toggle,
    runCommandEntry,
    init,
    isOpen: () => isOpen,
    /** Bumped on every `open()`. See the note there. */
    sessionId: () => sessionId,
    shortcutLabel: shortcutLabelFor,
    shortcutParts: (spec) => shortcutParts(spec, IS_MAC),
    listCommands,
    _pure: {
      fuzzyScore,
      parseInput,
      rankItems,
      formatShortcut,
      shortcutParts,
      parseLineQuery,
      substringPositions,
      HELP_CATALOG,
      MODE_PREFIX,
      BEFORE_TYPING,
      listBeforeTyping
    },
    _registry: { activeCommands }
  };
})();
