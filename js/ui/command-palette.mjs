// Command palette — multi-mode “Eye of Sauron” router (Ctrl/Cmd+K).
// Modes (prefixes):
//   (none)  anywhere  — files + symbols
//   >       commands
//   @       symbols
//   %       project text search  (# soft-redirects here)
//   :       go to line
//   !       problems
//   /       library
//   ?       mode help
// Pure logic is exposed on ._pure for DOM-free tests.
//
// Commands come from the shared registry (`js/commands/`), not a list of their
// own: `register()` here is a thin front door that marks an entry palette-visible.
import { Commands } from '../commands/command-registry.mjs';
import { listStepDelta } from './list-step.mjs';

const global = globalThis;
// ── Pure logic ──────────────────────────────────────────────────────────────

  function fuzzyScore(query, text) {
    if (!query) return { score: 0, positions: [] };
    const t = String(text || '');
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
      const before = idx > 0 ? t[idx - 1] : '';
      const isWordStart =
        idx === 0 || before === ' ' || before === '-' || before === '_' ||
        before === '.' || before === '/' || before === ':';
      const isHump = t[idx] >= 'A' && t[idx] <= 'Z' && before >= 'a' && before <= 'z';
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
    const t = String(text || '');
    const q = String(query);
    const idx = t.toLowerCase().indexOf(q.toLowerCase());
    if (idx < 0) return null;
    const positions = [];
    for (let i = 0; i < q.length; i++) positions.push(idx + i);
    return positions;
  }

  // Parse mode prefix. `#` soft-redirects to project search (`%`).
  function parseInput(raw) {
    const s = String(raw || '');
    if (s.startsWith('>')) return { mode: 'commands', query: s.slice(1).trim() };
    if (s.startsWith('@')) return { mode: 'symbols', query: s.slice(1).trim() };
    if (s.startsWith('%')) return { mode: 'search', query: s.slice(1).trim() };
    if (s.startsWith('#')) {
      return { mode: 'search', query: s.slice(1).trim(), legacyHash: true };
    }
    if (s.startsWith(':')) return { mode: 'line', query: s.slice(1).trim() };
    if (s.startsWith('!')) return { mode: 'problems', query: s.slice(1).trim() };
    if (s.startsWith('/')) return { mode: 'library', query: s.slice(1).trim() };
    if (s.startsWith('?')) return { mode: 'help', query: s.slice(1).trim() };
    return { mode: 'anywhere', query: s.trim() };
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
    if (part === 'Mod') return isMac ? '⌘' : 'Ctrl';
    if (part === 'Shift') return isMac ? '⇧' : 'Shift';
    if (part === 'Alt') return isMac ? '⌥' : 'Alt';
    return part;
  }

  function shortcutParts(spec, isMac) {
    if (!spec) return [];
    return String(spec).split('+').map((part) => formatShortcutPart(part, isMac));
  }

  function formatShortcut(spec, isMac) {
    if (!spec) return '';
    const parts = shortcutParts(spec, isMac);
    return parts.join(isMac ? '' : '+');
  }

  function parseLineQuery(query) {
    const m = String(query || '').match(/^(\d+)(?::(\d+))?$/);
    if (!m) return null;
    const line = parseInt(m[1], 10);
    const col = m[2] != null ? parseInt(m[2], 10) : 1;
    if (!Number.isFinite(line) || line < 1) return null;
    return { line, col: Number.isFinite(col) && col >= 1 ? col : 1 };
  }

  /**
   * ⛔ Each mode names a COMMAND, never a chord.
   *
   * These rows used to carry chord strings — `'Mod+Shift+P'` for Commands among
   * them, a chord Chrome eats on Windows and which moved to `Alt+X` when that
   * was measured. The string was then used as a lookup KEY to find the command
   * id and ask `Keybindings` for the real chord, so the right key was usually
   * printed and the wrong one was one rename away from being printed instead.
   * The id is the only thing the two halves should share, and `liveChord` is
   * the one reducer that knows whether the active style has taken the chord —
   * Ctrl+K is `yield` under Emacs, where it is kill-line, so printing BelJar's
   * own binding there tells the user to press a key that edits their document.
   */
  const HELP_CATALOG = [
    { mode: 'anywhere', title: 'Anywhere', detail: 'Go to files & symbols', prefix: '', commandId: 'nav.anywhere' },
    { mode: 'commands', title: 'Commands', detail: 'Run a command', prefix: '>', commandId: 'tools.commands' },
    { mode: 'symbols', title: 'Symbols', detail: 'Go to symbol', prefix: '@', commandId: 'nav.symbol' },
    { mode: 'search', title: 'Search project', detail: 'Find text across files', prefix: '%', commandId: 'edit.search-project' },
    { mode: 'line', title: 'Go to line', detail: 'Jump to line[:column]', prefix: ':' },
    { mode: 'problems', title: 'Problems', detail: 'Errors & warnings', prefix: '!' },
    { mode: 'library', title: 'Library', detail: 'Go to a record in the library', prefix: '/' },
    { mode: 'help', title: 'Help', detail: 'This mode list', prefix: '?' },
  ];

  const MODE_META = {
    anywhere: { label: 'Anywhere', placeholder: 'Go to file/symbol or change mode…' },
    commands: { label: 'Commands', placeholder: 'Type a command…' },
    symbols: { label: 'Symbols', placeholder: 'Go to symbol…' },
    search: { label: 'Search', placeholder: 'Search project text…' },
    line: { label: 'Line', placeholder: 'Line number, or line:column…' },
    problems: { label: 'Problems', placeholder: 'Filter errors & warnings…' },
    library: { label: 'Library', placeholder: 'Go to a record in the library…' },
    help: { label: 'Help', placeholder: 'Filter modes…' },
  };

  const MODE_PREFIX = {
    anywhere: '',
    commands: '>',
    symbols: '@',
    search: '%',
    line: ':',
    problems: '!',
    library: '/',
    help: '?',
  };

  const PROVIDER_KINDS = ['files', 'symbols', 'search', 'problems', 'library'];

  // ── Registry ────────────────────────────────────────────────────────────────

  const providers = Object.create(null);
  for (const k of PROVIDER_KINDS) providers[k] = null;

  // A palette registration is a registry entry that is runnable and marked
  // palette-visible. Catalogue metadata already there (chord, style policy,
  // ex/M-x names) is preserved — only the keys passed here are overwritten.
  function register(cmd) {
    if (!cmd || !cmd.id || typeof cmd.run !== 'function') return;
    Commands.define(Object.assign({ palette: true }, cmd));
  }

  function unregister(id) {
    Commands.unregister(id);
  }

  function setProvider(kind, fn) {
    if (PROVIDER_KINDS.indexOf(kind) < 0) return;
    providers[kind] = fn;
  }

  /**
   * ⛔ A mode exists only where something answers it. The palette is on both
   * pages (docs/PERSIST.md §5.11), and home has no symbols, no project text, no
   * line to go to, no problems and no library: there those modes are not
   * listed, not hinted at, and their prefix is just a character in the query.
   * The editor provides all of them, so nothing changes there.
   */
  function modeAvailable(mode) {
    if (mode === 'anywhere' || mode === 'commands' || mode === 'help') return true;
    if (mode === 'line') return !!global.CurrentEditor;
    return typeof providers[mode] === 'function';
  }

  /** What was typed, as the mode this page can answer: an unanswered prefix is ordinary text. */
  function parseHere(raw) {
    const parsed = parseInput(raw);
    return modeAvailable(parsed.mode) ? parsed : { mode: 'anywhere', query: String(raw || '').trim() };
  }

  /** A page's own words for a mode: { label, placeholder, helpTitle, helpDetail }. Home goes to projects, not files. */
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
      section: c.section || '',
      shortcut: c.shortcut || '',
      detail: c.detail || '',
    }));
  }

  function providerItems(kind, arg) {
    const fn = providers[kind];
    if (!fn) return [];
    try { return fn(arg) || []; } catch { return []; }
  }

  /**
   * ⛔ What the palette lists before anything is typed, for every page and style,
   * in one table (Dean, 2026-10-12): what you used last first, then the rest in
   * the order its page gives them, and nothing cut off. Typing ranks as before.
   *
   * An item says when it was used with `usedAt` (larger is later; absent, never).
   * A page's provider sets it: the editor's files from the project's session
   * (`Persist.getRecentFileIds`), the commands from this palette's own record of
   * what was run from it. Home's projects arrive newest first already
   * (home.mjs `orderProjects`), and keep that order.
   *
   * A part takes items `from` a source; `only: 'used'` keeps those with a
   * `usedAt`; `order: 'recent'` puts the latest first, ties in the page's order;
   * `max` caps the part; `unshown` drops what an earlier part listed. `label` is
   * the section the part is shown under; `section` only fills in a missing one.
   * A mode not named here lists as it did.
   */
  const RECENT_COMMANDS = 5;
  const BEFORE_TYPING = {
    anywhere: [
      { from: 'files', section: 'Files', order: 'recent' },
      { from: 'symbols', label: 'Symbols' },
    ],
    commands: [
      { from: 'commands', label: 'Recent', only: 'used', order: 'recent', max: RECENT_COMMANDS },
      { from: 'commands', unshown: true },
    ],
    symbols: [
      { from: 'symbols' },
    ],
  };

  function byRecent(items) {
    return items.map((item, i) => ({ item, i }))
      .sort((a, b) => (b.item.usedAt || 0) - (a.item.usedAt || 0) || a.i - b.i)
      .map((x) => x.item);
  }

  /** The rows for `mode` with nothing typed, or null when the table does not name it. `source(from)` gives a part's items. */
  function listBeforeTyping(mode, source) {
    const plan = BEFORE_TYPING[mode];
    if (!plan) return null;
    const shown = new Set();
    const out = [];
    for (const part of plan) {
      let items = source(part.from) || [];
      if (part.unshown) items = items.filter((it) => !shown.has(it));
      if (part.only === 'used') items = items.filter((it) => it.usedAt > 0);
      if (part.order === 'recent') items = byRecent(items);
      if (part.max) items = items.slice(0, part.max);
      for (const it of items) {
        shown.add(it);
        out.push({ ...it, section: part.label || it.section || part.section || '', _match: null });
      }
    }
    return out;
  }

  // ── What was run from here ──────────────────────────────────────────────────
  // A command run by its key is one you know; one found here by name is one you
  // may come looking for again. So only the palette's own runs are kept, on this
  // device, newest first (device-schema.mjs `paletteRecent`).

  function recentCommands() {
    const D = global.Device;
    try { return D ? D.get('paletteRecent') || [] : []; } catch { return []; }
  }

  function rememberCommand(id) {
    const D = global.Device;
    if (!D || !id) return;
    try { D.set('paletteRecent', [id].concat(recentCommands().filter((x) => x !== id))); } catch { /* the run still happens */ }
  }

  // ── Overlay UI ──────────────────────────────────────────────────────────────

  const IS_MAC = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform || '');

  let ui = null;
  let isOpen = false;
  let sessionId = 0;
  let flatItems = [];
  let activeIndex = 0;
  let restoreFocusTo = null;

  const SEARCH_ICON =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';

  function buildUi() {
    const backdrop = document.createElement('div');
    backdrop.className = 'jar-palette-backdrop';
    backdrop.addEventListener('pointerdown', close);

    const panel = document.createElement('div');
    panel.className = 'jar-palette';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Command palette');

    const inputWrap = document.createElement('div');
    inputWrap.className = 'jar-palette-inputwrap';

    const modeChip = document.createElement('span');
    modeChip.className = 'jar-palette-mode';
    modeChip.setAttribute('aria-hidden', 'true');

    const iconHost = document.createElement('span');
    iconHost.className = 'jar-palette-icon';
    iconHost.innerHTML = SEARCH_ICON;
    iconHost.setAttribute('aria-hidden', 'true');

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'jar-palette-input';
    input.placeholder = MODE_META.anywhere.placeholder;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('data-surface-find', '');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', 'jar-palette-list');

    inputWrap.append(modeChip, iconHost, input);

    const list = document.createElement('div');
    list.className = 'jar-palette-list';
    list.id = 'jar-palette-list';
    list.setAttribute('role', 'listbox');

    const empty = document.createElement('div');
    empty.className = 'jar-palette-empty';
    empty.textContent = 'No matching results';
    empty.hidden = true;

    const hint = document.createElement('div');
    hint.className = 'jar-palette-hint';
    hint.hidden = true;

    panel.append(inputWrap, list, empty, hint);

    input.addEventListener('input', renderResults);
    input.addEventListener('keydown', (e) => {
      // ⛔ An editing style is not an editor feature. The command line already
      // walks its list on `C-n`/`C-m`/`C-p` and aborts on `C-g`; this list did
      // neither, so an Emacs user reaching the SAME kind of popup found the same
      // keys dead in one of the two places it appears. A style has to hold
      // wherever the app puts a list in front of you.
      //
      // ⛔ `listStepDelta` is IMPORTED, not restated: `C-m` is forward here because
      // Chromium never delivers `Ctrl+N` to a page, and that substitution has to
      // mean one thing across the whole app. Two copies of that table is how the
      // trio came to mean RET in one surface and next-line in the other.
      const delta = listStepDelta(e);
      if (delta) {
        e.preventDefault();
        setActive(activeIndex + delta);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        runActive();
      } else if (e.key === 'Escape' || (e.ctrlKey && e.key === 'g')) {
        // `C-g` aborts, the same as on the command line.
        e.preventDefault();
        close();
      } else if (e.key === 'Tab') {
        e.preventDefault();
      }
    });

    document.body.append(backdrop, panel);
    ui = { backdrop, panel, input, list, empty, hint, modeChip };
    return ui;
  }

  /**
   * The command rows, built ONCE per palette session.
   *
   * ⛔ This ran on every keystroke, and each row resolved its own chord through
   * `Keybindings` — which reads and parses the stored override map every time.
   * A hundred and fifty rows meant a hundred and fifty `localStorage` reads per
   * character typed into the palette, and the list cannot change while the
   * palette holds focus, so all of it was waste.
   *
   * ⛔ And the chord is `liveChord`, not `Keybindings.labelFor`. A row that
   * prints a key is promising that key works: under Emacs, `Find… Ctrl+F` sends
   * the user to forward-char, and `Cut Ctrl+X` to the C-x prefix. `liveChord`
   * answers with the chord that works in the style actually loaded, or nothing —
   * and a row with no chord shows its detail instead, which is right.
   */
  let commandItemsCache = null;
  let commandItemsKey = '';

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
      section: c.section || 'Commands',
      shortcut: Commands.liveChord ? (Commands.liveChord(c.id) || '') : '',
      detail: c.detail || '',
      run: c.run,
    }));
    return commandItemsCache;
  }

  function helpItems() {
    return HELP_CATALOG.filter((h) => modeAvailable(h.mode)).map((h) => {
      // The prefix is always the way in; a chord is shown only where one works
      // right now, in the style that is actually loaded.
      let shortcut = h.prefix || 'bare';
      if (h.commandId) {
        const live = Commands.liveChord ? Commands.liveChord(h.commandId) : '';
        if (live) shortcut = live;
      }
      // A page's own words for a mode win (`setModeMeta`): on home the first row goes to projects.
      const meta = MODE_META[h.mode] || {};
      return {
        title: (h.prefix ? h.prefix + '  ' : '') + (meta.helpTitle || h.title),
        detail: meta.helpDetail || h.detail,
        shortcut,
        section: 'Modes',
        run: () => { open({ mode: h.mode }); },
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
      title: 'Go to line ' + parsed.line + (query.indexOf(':') >= 0 ? ', column ' + parsed.col : ''),
      detail: 'Current file',
      mono: false,
      run: () => {
        const ed = global.CurrentEditor;
        if (!ed || typeof ed.getView !== 'function') return;
        const view = ed.getView();
        if (!view) return;
        const doc = view.state.doc;
        const line = Math.min(Math.max(1, parsed.line), doc.lines);
        const lineObj = doc.line(line);
        const col = Math.min(Math.max(1, parsed.col), lineObj.length + 1);
        const pos = Math.min(lineObj.from + col - 1, lineObj.to);
        if (typeof ed.jumpToRange === 'function') ed.jumpToRange({ from: pos, to: pos });
        else {
          view.dispatch({ selection: { anchor: pos, head: pos }, scrollIntoView: true });
          view.focus();
        }
      },
    }];
  }

  function gatherItems(parsed) {
    if (!parsed.query) {
      const listed = listBeforeTyping(parsed.mode, (from) => (from === 'commands' ? commandItems() : providerItems(from)));
      if (listed) return listed;
    }
    if (parsed.mode === 'symbols') {
      return rankItems(providerItems('symbols'), parsed.query, 80);
    }
    if (parsed.mode === 'search') {
      return providerItems('search', parsed.query)
        .slice(0, 60)
        .map((item) => {
          const positions = substringPositions(parsed.query, item.title);
          return { ...item, _match: positions };
        });
    }
    if (parsed.mode === 'commands') {
      // The catalogue outgrew the old cap of 50 and silently dropped the tail
      // (Tools) from the empty-query list. It is a scrolling list; show them all.
      return rankItems(commandItems(), parsed.query, 300);
    }
    if (parsed.mode === 'line') {
      return lineJumpItems(parsed.query);
    }
    if (parsed.mode === 'problems') {
      return rankItems(providerItems('problems', parsed.query), parsed.query, 60);
    }
    if (parsed.mode === 'library') {
      return rankItems(providerItems('library', parsed.query), parsed.query, 40);
    }
    if (parsed.mode === 'help') {
      return rankItems(helpItems(), parsed.query, 20);
    }
    // anywhere: files + symbols
    const files = providerItems('files').map((f) => ({ section: 'Files', ...f }));
    const symbols = providerItems('symbols').map((s) => ({ ...s, section: 'Symbols' }));
    return rankItems(files.concat(symbols), parsed.query, 50);
  }

  function emptyMessage(parsed) {
    if (parsed.legacyHash) return 'Project search is now %. Type after % to search.';
    if (parsed.mode === 'search' && !parsed.query) {
      return 'Type to search the project…';
    }
    if (parsed.mode === 'line') {
      return parsed.query ? 'Enter a line number (e.g. 42 or 42:8)' : 'Type a line number…';
    }
    if (parsed.mode === 'problems') return 'No problems in the project';
    if (parsed.mode === 'library') {
      return parsed.query ? 'Nothing in the library matches' : 'Type to search the library…';
    }
    if (parsed.mode === 'help') return 'No matching modes';
    return 'No matching results';
  }

  function syncModeChrome(parsed) {
    const meta = MODE_META[parsed.mode] || MODE_META.anywhere;
    ui.modeChip.textContent = meta.label;
    ui.input.placeholder = meta.placeholder;
    ui.panel.setAttribute('data-mode', parsed.mode);
  }

  function renderResults() {
    if (!ui) return;
    const parsed = parseHere(ui.input.value);
    syncModeChrome(parsed);
    flatItems = gatherItems(parsed);
    const grouped = !parsed.query
      && (parsed.mode === 'commands' || parsed.mode === 'anywhere' || parsed.mode === 'help' || parsed.mode === 'problems');
    ui.list.innerHTML = '';
    ui.empty.hidden = flatItems.length > 0;
    ui.empty.textContent = emptyMessage(parsed);

    const showHint = parsed.mode === 'anywhere' && !parsed.query;
    ui.hint.hidden = !showHint;
    if (showHint) {
      ui.hint.textContent = ['> for commands', modeAvailable('search') ? '% to search project' : '', '? to see modes']
        .filter(Boolean).join(' · ');
    }

    let lastSection = null;
    flatItems.forEach((item, i) => {
      if (grouped && item.section && item.section !== lastSection) {
        lastSection = item.section;
        const head = document.createElement('div');
        head.className = 'jar-palette-section';
        head.textContent = item.section;
        ui.list.appendChild(head);
      }
      const row = document.createElement('div');
      row.className = 'jar-palette-item';
      if (item.severity === 'error') row.classList.add('is-severity-error');
      if (item.severity === 'warning') row.classList.add('is-severity-warning');
      if (item.kind === 'library') row.classList.add('is-library');
      row.id = 'jar-palette-opt-' + i;
      row.setAttribute('role', 'option');
      row.setAttribute('data-index', String(i));

      const title = document.createElement('span');
      title.className = 'jar-palette-item-title' + (item.mono ? ' is-mono' : '');
      appendHighlighted(title, item.title, item._match);
      row.appendChild(title);

      const side = item.shortcut || item.detail;
      if (side) {
        const meta = document.createElement('span');
        meta.className = item.shortcut ? 'jar-palette-item-shortcut' : 'jar-palette-item-detail';
        meta.textContent = side;
        row.appendChild(meta);
      }

      row.addEventListener('pointerdown', (e) => e.preventDefault());
      row.addEventListener('click', () => {
        activeIndex = i;
        runActive();
      });
      row.addEventListener('pointermove', () => {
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
    let run = '';
    let runHit = set.has(0);
    for (let i = 0; i < text.length; i++) {
      const hit = set.has(i);
      if (hit !== runHit) {
        flush();
        runHit = hit;
      }
      run += text[i];
    }
    flush();
    function flush() {
      if (!run) return;
      if (runHit) {
        const b = document.createElement('b');
        b.textContent = run;
        el.appendChild(b);
      } else {
        el.appendChild(document.createTextNode(run));
      }
      run = '';
    }
  }

  function setActive(index, opts) {
    if (!ui || !flatItems.length) {
      activeIndex = 0;
      if (ui) ui.input.removeAttribute('aria-activedescendant');
      return;
    }
    const n = flatItems.length;
    activeIndex = ((index % n) + n) % n;
    const rows = ui.list.querySelectorAll('.jar-palette-item');
    rows.forEach((row) => {
      const on = Number(row.getAttribute('data-index')) === activeIndex;
      row.classList.toggle('is-active', on);
      row.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    ui.input.setAttribute('aria-activedescendant', 'jar-palette-opt-' + activeIndex);
    if (!opts || opts.scroll !== false) {
      const row = ui.list.querySelector('.jar-palette-item.is-active');
      if (row) row.scrollIntoView({ block: 'nearest' });
    }
  }

  function runActive() {
    const item = flatItems[activeIndex];
    if (!item) return;
    if (item.command) rememberCommand(item.id);
    close();
    try { item.run(); } catch (err) {
      if (global.console && console.error) console.error('[palette]', err);
      if (global.Toasts && global.Toasts.warn) {
        const msg = err && err.message ? String(err.message) : String(err);
        global.Toasts.warn('Command failed: ' + msg);
      }
    }
  }

  function open(opts) {
    let mode = 'anywhere';
    if (opts && opts.mode && MODE_PREFIX[opts.mode] != null && modeAvailable(opts.mode)) mode = opts.mode;
    if (!ui) buildUi();
    // A new session. Providers that have to gather something expensive — the
    // project-text corpus, say — key their cache on this: nothing can edit a
    // file while the palette holds focus, so the corpus is fixed for the run of
    // one session and the cache is safe by construction rather than by TTL.
    sessionId += 1;
    commandItemsCache = null;
    restoreFocusTo = document.activeElement;
    isOpen = true;
    ui.backdrop.classList.add('is-open');
    ui.panel.classList.add('is-open');
    // `query`: opened by typing (home: a letter pressed on a row finds a project).
    ui.input.value = MODE_PREFIX[mode] + (opts && typeof opts.query === 'string' ? opts.query : '');
    renderResults();
    ui.input.focus();
    // Place caret after the mode prefix.
    const len = ui.input.value.length;
    try { ui.input.setSelectionRange(len, len); } catch (_) {}
  }

  function close() {
    if (!ui || !isOpen) return;
    isOpen = false;
    ui.backdrop.classList.remove('is-open');
    ui.panel.classList.remove('is-open');
    const back = restoreFocusTo;
    restoreFocusTo = null;
    if (back && typeof back.focus === 'function' && document.contains(back)) back.focus();
  }

  function toggle(opts) {
    if (isOpen) close();
    else open(opts);
  }

  /**
   * "Run a command by name" — the command line, in whatever the style calls it.
   *
   * ⛔ One chord, ONE window. Under Emacs, `M-x` opened the M-x line inside the
   * editor and the PALETTE everywhere else, because the Emacs keymap only exists
   * while CodeMirror has focus and the global chord fell through to
   * `tools.commands`: one chord, two different windows, depending on where you
   * happened to be looking.
   *
   * ⛔ Standard was the half of that fix that never landed, and it cost Standard
   * the command line ENTIRELY. `cmdline.open` ships no chord, the double-tap
   * gesture is off by default, and this branch sent Alt+X to the palette — so
   * `:set ts=4`, `:e util.bel`, the bang, a line address, arguments and the
   * line's history were Vim-and-Emacs-only features of a supposedly
   * style-neutral app. Two commands (`settings.set`, `file.open`) exist ONLY on
   * that line and were unreachable by keyboard in Standard.
   *
   * The palette has not moved: it is still `Mod+K` (`nav.anywhere` and
   * `tools.palette` both), and `>` still gets its commands mode. What changed is
   * that the chord named "Run Command…" now opens the surface that runs a
   * command by name in every style, with the prompt each style expects.
   *
   * ⚠ Both the global chord and `Commands.run('tools.commands')` come through
   * here, so the two halves cannot drift into meaning different things.
   */
  function runCommandEntry() {
    var style = Settings.get('keymapStyle');
    var line = typeof StatusStrip !== 'undefined' && StatusStrip.openCommandLine;
    // No strip to open it in (a page with no editor mounted yet): the palette is
    // the honest fallback, not an error.
    if (!line) return toggle({ mode: 'commands' });
    if (style === 'emacs') return StatusStrip.openCommandLine('', { prompt: 'M-x' });
    return StatusStrip.openCommandLine('');
  }

  // Only the fallback keydown needs undoing. On the Keybindings path the
  // registry owns the chords, and the panel's own listeners die with its DOM.
  let fallbackKeydown = null;

  function onFallbackKeydown(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = (e.key || '').toLowerCase();
    if (key === 'k' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggle({ mode: 'anywhere' });
    } else if (key === 'p' && e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggle({ mode: 'commands' });
    } else if (key === 'o' && e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggle({ mode: 'symbols' });
    } else if (key === 'f' && e.shiftKey && !e.altKey) {
      e.preventDefault();
      toggle({ mode: 'search' });
    }
  }

  function dispose() {
    close();
    if (fallbackKeydown) {
      window.removeEventListener('keydown', fallbackKeydown, true);
      fallbackKeydown = null;
    }
  }

  function init() {
    dispose();
    if (typeof Keybindings !== 'undefined' && typeof Keybindings.initGlobals === 'function') {
      Keybindings.initGlobals({
        'nav.anywhere': () => toggle({ mode: 'anywhere' }),
        'tools.commands': runCommandEntry,
        'nav.symbol': () => toggle({ mode: 'symbols' }),
        'edit.search-project': () => toggle({ mode: 'search' }),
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
          if (!cmd || typeof cmd.run !== 'function') return null;
          return () => Commands.run(id);
        },
      });
      return;
    }
    fallbackKeydown = onFallbackKeydown;
    window.addEventListener('keydown', fallbackKeydown, true);
  }

  function shortcutLabelFor(idOrSpec) {
    if (typeof Keybindings !== 'undefined' && Keybindings.has(idOrSpec)) {
      return Keybindings.labelFor(idOrSpec);
    }
    return formatShortcut(idOrSpec, IS_MAC);
  }

  global.CommandPalette = {
    register,
    dispose,
    unregister,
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
      listBeforeTyping,
    },
    _registry: { activeCommands },
  };
