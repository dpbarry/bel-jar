// The Beluga reading of a .calf file (calf/editor-plan.md E2, step 5; docs/calf.md §11.2). It
// lives in the output pane, which shows it in place of the REPL while a .calf file is open: the
// pane holds whatever the open file outputs, and a .calf file's output is its Beluga.
//
// It shows the Beluga that Calf writes, read-only, coloured as Beluga and spelled as the editor
// spells it (`|-` as ⊢: reading-model.mjs `spellBeluga`). It shows it in one of two forms
// (calf/contract.md D15): first as a person writes it, the checks Calf adds erased; with them on
// request, as Beluga checked it. Beluga's verdict is always on the second. Each Beluga line answers to the Calf
// lines it came from (reading-model.mjs `readingLinks`), so the caret on a Calf line tints the
// Beluga it made, a Beluga line under the pointer tints its Calf lines in the editor, and a click
// on a Beluga line puts the caret on its Calf line. Where Beluga refused the file, the reading
// marks the place, with Beluga's own words on hover. When the text does not elaborate, the pane
// keeps the last elaboration that did, marked stale, and the links are off: their line numbers
// belong to text that has since changed.
//
// The pane's actions are in its header, where the REPL's Clear is: the checks Calf adds, shown or
// hidden (`calf.toggle-checks`), and Download, the form on screen as a .bel file
// (`calf.download-beluga`); the palette and the menus front both.
import { EditorState, Compartment, StateEffect, StateField, RangeSetBuilder } from '@codemirror/state';
import { EditorView, Decoration, hoverTooltip } from '@codemirror/view';
import { syntaxHighlighting } from '@codemirror/language';
import { beluga, defaultBelugaHighlightStyle } from '../language.mjs';
import { buildDiagnosticTip } from '../ide/hover.mjs';
import { writeSystemClipboard } from '../ide/clipboard-bridge.mjs';
import { readingLinks, readingForm, spellBeluga, readingGlyphs, refusalIn, refusalAt, readingNote, readingFileName } from './reading-model.mjs';

const g = typeof window !== 'undefined' ? window : globalThis;

const setMarks = StateEffect.define();

/**
 * The reading's marks: the Beluga lines the caret's Calf line made (`linked`), the line under
 * the pointer (`hover`), where Beluga refused (`refusal`, a span), and each line's hanging indent
 * for a wrapped line (from the text itself).
 */
const marksField = StateField.define({
  create: () => ({ linked: [], hover: null, refusal: null }),
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setMarks)) value = { ...value, ...e.value };
    if (tr.docChanged && !tr.effects.some((e) => e.is(setMarks))) value = { linked: [], hover: null, refusal: null };
    return value;
  },
  provide: (f) => EditorView.decorations.compute([f, 'doc'], (state) => {
    const { linked, hover, refusal } = state.field(f);
    const doc = state.doc;
    const linkedSet = new Set(linked);
    const builder = new RangeSetBuilder();
    for (let n = 1; n <= doc.lines; n++) {
      const line = doc.line(n);
      const lead = line.text.length - line.text.trimStart().length;
      const cls = [];
      if (linkedSet.has(n)) cls.push('jar-calf-reading__linked');
      if (hover === n) cls.push('jar-calf-reading__hover');
      if (lead || cls.length) builder.add(line.from, line.from, lineDeco(lead, cls.join(' ')));
      if (refusal && refusal.line === n && refusal.to > refusal.from) {
        builder.add(line.from + refusal.from, line.from + Math.min(refusal.to, line.length), REFUSED);
      }
    }
    return builder.finish();
  }),
});

const lineDecos = new Map();
/** A line's decoration: its classes, and its indent, so a wrapped line hangs under its own text. */
function lineDeco(lead, cls) {
  const key = lead + '|' + cls;
  if (!lineDecos.has(key)) {
    lineDecos.set(key, Decoration.line({
      class: cls || undefined,
      attributes: lead ? { style: `--calf-hang:${lead}ch` } : undefined,
    }));
  }
  return lineDecos.get(key);
}
const REFUSED = Decoration.mark({ class: 'cm-lintRange cm-lintRange-error jar-calf-reading__refused' });

// ── The editor's half: the Calf lines that answer to the Beluga line under the pointer ──

const setCalfLinked = StateEffect.define();
const CALF_LINKED = Decoration.line({ class: 'jar-calf-linked' });

/** In the Calf editor: the lines tinted while the pointer is on a Beluga line they made. */
export const calfLinkedField = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) {
      if (!e.is(setCalfLinked)) continue;
      const builder = new RangeSetBuilder();
      const ext = e.value;
      if (ext) {
        const lines = new Set(ext.also || []);
        for (let n = ext.from; n <= ext.to; n++) lines.add(n);
        for (const n of [...lines].sort((a, b) => a - b)) {
          if (n < 1 || n > tr.state.doc.lines) continue;
          builder.add(tr.state.doc.line(n).from, tr.state.doc.line(n).from, CALF_LINKED);
        }
      }
      return builder.finish();
    }
    return tr.docChanged ? Decoration.none : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

/** Tint the Calf lines `{ from, to, also }` in `view` (from to to, and each line of `also`), or none. */
export function showCalfLinked(view, extent) {
  view.dispatch({ effects: setCalfLinked.of(extent || null) });
}

/** The empty pane's words, while nothing has elaborated. */
export const READING_EMPTY = 'The Beluga for this file shows here once it elaborates.';

// Lucide's shield-check: the guard Calf adds around each line, which Beluga checks.
const CHECKS_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>'
  + '<path d="m9 12 2 2 4-4"/></svg>';

// Which form the reading shows: the session's choice, kept from one .calf file to the next. The
// shown form first (D15).
let sessionForm = 'shown';

// Lucide's download: what the button does, and the twin of the Share window's upload glyph.
const DOWNLOAD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></svg>';

function setTip(el, text) {
  if (g.Tooltips && typeof g.Tooltips.set === 'function') g.Tooltips.set(el, text);
  else {
    el.setAttribute('data-tooltip', text);
    el.setAttribute('aria-label', text);
  }
}

/** The chord for a command in the style in force, or '' (as the editor's context menu prints it). */
function chordFor(id) {
  try { return (g.Commands && typeof g.Commands.liveChord === 'function' && g.Commands.liveChord(id)) || ''; } catch (_) { return ''; }
}

/**
 * Mount the reading in `host` (the output pane, which hides the REPL while the reading is in it:
 * css/calf.css). `look` is the editor's own look (its theme and chrome, as `setLook` changes them
 * later); `glyphs()` the editor's alias pairs, read at each `show`; `fileName` what a download is
 * called. `onPick(calfLine)` is a click on a linked Beluga line (or Go to in its menu, or the line
 * a stale note names); `onHover({ from, to } | null)` the Calf lines of the Beluga line under the
 * pointer; `onDownload()` the header's Download; `onToggleChecks()` the header's other button,
 * which shows or hides the checks Calf adds (`setForm`). `destroy` takes it out again.
 */
export function mountBelugaReading(host, {
  look = [], highlight = true, glyphs = () => [], fileName = readingFileName(''),
  onPick = () => {}, onHover = () => {}, onDownload = () => {}, onToggleChecks = () => {},
} = {}) {
  const doc = host.ownerDocument;
  const root = doc.createElement('aside');
  root.className = 'jar-calf-reading is-empty';
  root.setAttribute('aria-label', 'Beluga reading');
  // The pane's own header and label, as the REPL's are (OUTPUT): only the words change.
  const head = doc.createElement('div');
  head.className = 'panel-header jar-calf-reading__head';
  const label = doc.createElement('span');
  label.className = 'panel-label';
  label.textContent = 'Output';
  const note = doc.createElement('span');
  note.className = 'jar-calf-reading__note';
  const actions = doc.createElement('div');
  actions.className = 'panel-header-actions';
  const checks = doc.createElement('button');
  checks.type = 'button';
  checks.className = 'icon-btn jar-calf-reading__checks';
  checks.innerHTML = CHECKS_ICON;
  checks.disabled = true;
  checks.addEventListener('click', () => onToggleChecks());
  const download = doc.createElement('button');
  download.type = 'button';
  download.className = 'icon-btn jar-calf-reading__download';
  download.innerHTML = DOWNLOAD_ICON;
  download.disabled = true;
  download.addEventListener('click', () => onDownload());
  actions.append(checks, download);
  head.append(label, note, actions);
  const body = doc.createElement('div');
  body.className = 'jar-calf-reading__body';
  const empty = doc.createElement('p');
  empty.className = 'jar-calf-reading__empty';
  empty.textContent = READING_EMPTY;
  // The code in a box of its own: CodeMirror's root insists on being shown (display: flex !important).
  const code = doc.createElement('div');
  code.className = 'jar-calf-reading__code';
  body.append(empty, code);
  root.append(head, body);
  host.append(root);

  let name = fileName;
  let form = sessionForm;
  let spelledForm = form;
  let last = { tr: null, declined: null, calfText: '', refusal: null };
  let shown = { tr: null, declined: null };
  let links = readingLinks(null);
  let spelled = { text: '', columns: [] };
  let spelledWith = '';
  let caretLine = null;
  let hoverLine = null;
  let menuOpen = false;
  const linksOn = () => !!shown.tr && !shown.declined;

  const tips = () => {
    const chord = chordFor('calf.download-beluga');
    setTip(download, `Download ${name}` + (chord ? ` (${chord})` : ''));
    const on = form === 'checked';
    const toggle = chordFor('calf.toggle-checks');
    setTip(checks, `${on ? 'Hide' : 'Show'} the checks Calf adds` + (toggle ? ` (${toggle})` : ''));
    checks.classList.toggle('is-on', on);
    checks.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  tips();

  /** The Beluga line at a pointer's height, or null (above, below, or off the text). */
  function lineAtPointer(v, event) {
    const y = event.clientY;
    const top = v.documentTop;
    if (y < top || y > top + v.contentHeight) return null;
    const block = v.lineBlockAtHeight(y - top);
    if (!block) return null;
    const n = v.state.doc.lineAt(block.from).number;
    return block.top + top <= y && y <= block.bottom + top ? n : null;
  }
  const extentOf = (n) => (linksOn() && n ? links.lines[n - 1] || null : null);

  function setHover(n) {
    const next = extentOf(n) ? n : null;
    if (next === hoverLine) return;
    hoverLine = next;
    view.dispatch({ effects: setMarks.of({ hover: hoverLine }) });
    root.classList.toggle('is-pointing', hoverLine != null);
    const ext = hoverLine ? extentOf(hoverLine) : null;
    onHover(ext ? { from: ext.from, to: ext.to, also: ext.also || [] } : null);
  }

  /** The text selected in the reading, if the page's selection is in it. */
  function selectedText() {
    const sel = doc.getSelection && doc.getSelection();
    if (!sel || sel.isCollapsed || !sel.anchorNode || !view.contentDOM.contains(sel.anchorNode)) return '';
    return sel.toString();
  }

  function openMenu(event, v) {
    if (!g.Menu || typeof g.Menu.openContext !== 'function') return false;
    if (event.shiftKey) return false;              // the browser's own menu, as in the editor
    const n = lineAtPointer(v, event);
    const ext = extentOf(n);
    const items = [];
    if (ext) {
      items.push({ label: `Go to Calf Line ${ext.anchor}`, onSelect: () => onPick(ext.anchor) });
      items.push({ type: 'separator' });
    }
    const picked = selectedText();
    items.push({ label: 'Copy', shortcut: chordFor('edit.copy'), disabled: !picked, onSelect: () => writeSystemClipboard(picked) });
    items.push({ label: 'Copy All', disabled: !spelled.text, onSelect: () => writeSystemClipboard(spelled.text) });
    items.push({ type: 'separator' });
    items.push({ label: "Show Calf's Checks", checked: form === 'checked', shortcut: chordFor('calf.toggle-checks'), disabled: !shown.tr, onSelect: () => onToggleChecks() });
    items.push({ label: `Download ${name}`, shortcut: chordFor('calf.download-beluga'), disabled: !spelled.text, onSelect: () => onDownload() });
    event.preventDefault();
    setHover(n);
    menuOpen = true;
    g.Menu.openContext({
      x: event.clientX,
      y: event.clientY,
      side: 'bottom',
      align: 'start',
      items,
      onClose: () => {
        menuOpen = false;
        setHover(null);
      },
      onReady: () => {
        const active = doc.activeElement;
        if (active && active.classList && active.classList.contains('menu-item')) active.blur();
      },
    });
    return true;
  }

  // Beluga's words where it refused, on hover over the mark: the editor's own diagnostic frame.
  const refusalTip = hoverTooltip((v, pos) => {
    const r = v.state.field(marksField).refusal;
    if (!r || !r.message) return null;
    const line = v.state.doc.line(Math.min(r.line, v.state.doc.lines));
    const from = line.from + r.from;
    const to = line.from + Math.min(r.to, line.length);
    if (pos < from || pos > to) return null;
    return {
      pos: from,
      end: to,
      above: true,
      create() {
        const stack = doc.createElement('div');
        stack.className = 'jar-hover-stack';
        const tip = buildDiagnosticTip({ severity: 'error', message: r.message });
        tip.classList.add('beljar-tip');
        stack.appendChild(tip);
        return { dom: stack };
      },
    };
  }, { hoverTime: 280 });

  const highlightCompartment = new Compartment();
  const lookCompartment = new Compartment();
  const view = new EditorView({
    parent: code,
    state: EditorState.create({
      doc: '',
      extensions: [
        beluga(),
        highlightCompartment.of(highlight ? syntaxHighlighting(defaultBelugaHighlightStyle) : []),
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Beluga that Calf writes', class: 'jar-calf-reading__content' }),
        marksField,
        refusalTip,
        EditorView.domEventHandlers({
          // While a line's menu is open the pointer is on the menu, and the line keeps its tint.
          mousemove(event, v) { if (!menuOpen) setHover(lineAtPointer(v, event)); return false; },
          mouseleave() { if (!menuOpen) setHover(null); return false; },
          click(event, v) {
            if (event.button !== 0 || !linksOn()) return false;
            if (selectedText()) return false;      // a drag to copy, not a pick
            const ext = extentOf(lineAtPointer(v, event));
            if (!ext) return false;
            onPick(ext.anchor);
            return true;
          },
          contextmenu(event, v) { return openMenu(event, v); },
        }),
        lookCompartment.of(look),
      ],
    }),
  });

  /** Bring `lines` into view unless one of them is in it: near, the least scroll; far, centred. */
  function reveal(lines) {
    if (!lines.length) return;
    const sd = view.scrollDOM;
    const h = sd.clientHeight;
    if (!h) return;
    const top = sd.scrollTop;
    const off = view.documentTop - sd.getBoundingClientRect().top + top;
    const blocks = lines.map((n) => view.lineBlockAt(view.state.doc.line(n).from));
    if (blocks.some((b) => b.top + off >= top - 1 && b.bottom + off <= top + h + 1)) return;
    const first = blocks[0];
    const near = first.top + off < top + 2 * h && first.bottom + off > top - h;
    view.dispatch({ effects: EditorView.scrollIntoView(first.from, { y: near ? 'nearest' : 'center', yMargin: 24 }) });
  }

  function tint({ scroll = true } = {}) {
    const lines = linksOn() && caretLine != null ? (links.byCalf.get(caretLine) || []) : [];
    view.dispatch({ effects: setMarks.of({ linked: lines }) });
    if (scroll) reveal(lines);
  }

  function paintNote() {
    const said = readingNote(shown);
    note.replaceChildren();
    if (!said.line) {
      note.textContent = said.text;
      return;
    }
    // "line 7" goes to line 7: the line Calf stopped at, in the editor.
    const at = said.text.indexOf(`line ${said.line}`);
    const go = doc.createElement('button');
    go.type = 'button';
    go.className = 'jar-calf-reading__go';
    go.textContent = `line ${said.line}`;
    go.addEventListener('click', () => onPick(said.line));
    note.append(said.text.slice(0, at), go, said.text.slice(at + go.textContent.length));
  }

  const api = {
    root,
    view,
    /**
     * The last elaboration that succeeded (`tr`), why the current text is not it (`declined`), the
     * Calf text it is of (`calfText`, for the lines a statement takes), and Beluga's output when it
     * refused that elaboration (`refusal`).
     */
    show(next) {
      last = next;
      // The glyphs are the editor's, which the user may change: a new table spells the text anew.
      const marks = readingGlyphs(glyphs());
      const marksKey = JSON.stringify(marks);
      const fresh = next.tr !== shown.tr || marksKey !== spelledWith || form !== spelledForm;
      shown = { tr: next.tr || null, declined: next.declined || null };
      if (fresh) {
        const f = readingForm(shown.tr, form);
        links = readingLinks(f, next.calfText || '');
        spelled = f ? spellBeluga(f.bel, marks) : { text: '', columns: [] };
        spelledWith = marksKey;
        spelledForm = form;
        const cur = view.state.doc.toString();
        if (spelled.text !== cur) {
          // Only what changed, so the reading keeps its place as the text is written.
          let a = 0;
          while (a < cur.length && a < spelled.text.length && cur[a] === spelled.text[a]) a++;
          let b = 0;
          while (b < cur.length - a && b < spelled.text.length - a
            && cur[cur.length - 1 - b] === spelled.text[spelled.text.length - 1 - b]) b++;
          view.dispatch({ changes: { from: a, to: cur.length - b, insert: spelled.text.slice(a, spelled.text.length - b) } });
        }
      }
      // Where Beluga refused, in the form drawn (it refused the checked form), its columns read
      // through the spelling.
      let refusal = null;
      const said = linksOn() ? refusalIn(next.refusal) : null;
      const at = said ? refusalAt(shown.tr, said, form) : null;
      if (at && at.line >= 1 && at.line <= view.state.doc.lines) {
        const map = spelled.columns[at.line - 1] || [];
        const col = (c) => map[Math.min(Math.max(0, c), map.length - 1)] ?? 0;
        refusal = { line: at.line, from: col(at.from), to: col(at.to), message: spellBeluga(said.message, marks).text };
      }
      view.dispatch({ effects: setMarks.of({ refusal }) });
      // The line under the pointer may answer to other Calf lines now, or to none: said again.
      if (hoverLine != null) {
        const pointing = hoverLine;
        hoverLine = -1;
        setHover(pointing);
      }
      paintNote();
      root.classList.toggle('is-stale', !!shown.declined && !!shown.tr);
      root.classList.toggle('is-empty', !shown.tr);
      download.disabled = !shown.tr;
      checks.disabled = !shown.tr;
      tint({ scroll: fresh });
    },
    /** The form shown, 'shown' or 'checked' (reading-model.mjs READING_FORMS). */
    form: () => form,
    /** Show the other form, kept for the session: the caret's lines stay in view. */
    setForm(next) {
      if (next !== 'shown' && next !== 'checked') return;
      sessionForm = form = next;
      tips();
      api.show(last);
    },
    /** The Calf line under the caret. */
    linkTo(line) {
      caretLine = line;
      tint();
    },
    /** The Beluga as drawn (what Download saves and Copy All copies), or '' while there is none. */
    text: () => spelled.text,
    /** The Beluga lines that answer to a Calf line, while the links are on. */
    linesFor: (calfLine) => (linksOn() ? links.byCalf.get(calfLine) || [] : []),
    /** The Calf lines a Beluga line answers to, or null. */
    extentOf,
    setFileName(next) {
      name = next;
      tips();
    },
    setLook(exts) {
      view.dispatch({ effects: lookCompartment.reconfigure(exts) });
      tips();
    },
    setHighlight(on) {
      view.dispatch({ effects: highlightCompartment.reconfigure(on ? syntaxHighlighting(defaultBelugaHighlightStyle) : []) });
    },
    destroy() {
      if (hoverLine != null) onHover(null);
      view.destroy();
      root.remove();
    },
  };
  return api;
}
