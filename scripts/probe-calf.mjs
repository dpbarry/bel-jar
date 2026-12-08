// A .calf file in the real editor (calf/editor-plan.md, steps 3 and 4).
//
//   npm run probe:calf
//
// vsound-fixed.calf opened from a project folder: it gets the Calf editor (no Beluga parser,
// engine or aliases), coloured by the reader's tokens; Beluga checks it on the worker and the
// strip says so; a fault typed into it, one Calf refuses and one Beluga refuses, comes back at
// its .calf line in Calf's words, on the strip, the tab and the explorer, and goes when the
// fault is typed out; Enter indents as the layout does; Run checks it now. The output pane shows
// the Beluga it elaborates to in place of the REPL, spelled with glyphs, linked construct to
// line both ways (the caret, the pointer, a click, Jump Back), with Beluga's own words where it
// refused, a Download in the header where the REPL's Clear is, and a menu of its own; the REPL is
// back, its transcript whole, on a Beluga file (E2). The pane shows the Beluga with the checks
// Calf adds erased; a button beside Download, a row of its menu and a command show them, for the
// session (calf/contract.md D15). Commands it cannot run are not offered, each
// beside a Beluga file where the same command is (the control), and no suite offers to take it
// (E3). An empty .calf file is not an error.
import { readFileSync } from 'node:fs';
import { openProbe } from './probe-harness.mjs';
import { translate } from '../calf/calf.mjs';
import { ALIAS_PAIRS } from '../js/editor-src/alias-map.mjs';
import { readingForm, readingGlyphs, readingLinks, spellBeluga } from '../js/editor-src/calf/reading-model.mjs';

const P = await openProbe({
  port: Number(process.env.PROBE_PORT || 8893),
  waitFor: () => window.Commands && window.StatusStrip && window.BelugaClient && window.Persist && window.CurrentEditor,
});
const { page, check, wait, type, key, shot } = P;

const VSOUND = readFileSync('calf/examples/vsound-fixed.calf', 'utf8').replace(/\r\n/g, '\n');
const IH_LINE = '    H : E2 value by induction hypothesis on I.';
const PROOF_LINE = 'proof by induction on D.';
const lineNo = (s) => VSOUND.split('\n').indexOf(s) + 1;
const TARGET = readFileSync('calf/evidence/target-vsound.bel', 'utf8').replace(/\r\n/g, '\n');
const TR = translate(VSOUND);
// The reading's two forms (D15): shown first, the checks Calf adds erased, and checked, the Beluga
// Beluga checks (TR.bel). What the pane draws is either, spelled as the editor spells Beluga (the
// default aliases here).
const FORM = { shown: readingForm(TR, 'shown'), checked: readingForm(TR, 'checked') };
const SHOWN = spellBeluga(FORM.shown.bel, readingGlyphs(ALIAS_PAIRS)).text;
const CHECKED = spellBeluga(FORM.checked.bel, readingGlyphs(ALIAS_PAIRS)).text;
const LINKS = readingLinks(FORM.shown, VSOUND);
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The output pane as the page has it: the Beluga reading (shown, its text, its note, which lines
 *  are tinted) or the REPL, and how much of the editor the text has. */
const pane = () => page.evaluate(() => {
  const ed = window.CurrentEditor;
  const rv = ed && ed.getBelugaReadingView ? ed.getBelugaReadingView() : null;
  const root = document.querySelector('.jar-calf-reading');
  const pane = document.querySelector('.output-panel');
  const seen = (el) => !!el && el.getBoundingClientRect().height > 0 && getComputedStyle(el).display !== 'none';
  const text = document.querySelector('.jar-editor--calf');
  const host = document.getElementById('editor');
  return {
    shown: !!root && root.getBoundingClientRect().width > 100,
    inPane: !!root && root.parentElement === pane,
    label: (root && root.querySelector('.panel-label')?.textContent) || '',
    repl: seen(document.getElementById('output')),
    replHead: seen(document.getElementById('output-panel-header')),
    replText: document.getElementById('output')?.textContent || '',
    textWhole: !!text && !!host && Math.abs(text.getBoundingClientRect().width - host.getBoundingClientRect().width) <= 2,
    doc: rv ? rv.state.doc.toString() : null,
    readOnly: rv ? rv.state.readOnly : null,
    note: (root && root.querySelector('.jar-calf-reading__note')?.textContent) || '',
    stale: !!(root && root.classList.contains('is-stale')),
    linked: rv ? [...rv.contentDOM.querySelectorAll('.jar-calf-reading__linked')].map((el) => rv.state.doc.lineAt(rv.posAtDOM(el)).number) : [],
  };
});
const caretAt = async (n) => {
  await page.evaluate((k) => {
    const v = window.CurrentEditor.getView();
    const ln = v.state.doc.line(k);
    v.dispatch({ selection: { anchor: ln.from + (ln.text.length - ln.text.trimStart().length) } });
    v.focus();
  }, n);
  await wait(250);
};
/** Mean colour of a few CSS pixels in a screenshot, decoded in the page (as probe-cloud reads ink). */
async function meanColour(r) {
  const png = await page.screenshot({ encoding: 'base64', clip: { x: r.x, y: r.y, width: r.w, height: r.h } });
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const cx = cv.getContext('2d');
    cx.drawImage(img, 0, 0);
    const d = cx.getImageData(0, 0, cv.width, cv.height).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) { sum[0] += d[i]; sum[1] += d[i + 1]; sum[2] += d[i + 2]; }
    return sum.map((v) => Math.round(v / (d.length / 4)));
  }, png);
}
/** The painted tint: the left padding of a linked Beluga line (no ink there) against a nearby untinted one. */
async function tintPixels(n) {
  const geo = await page.evaluate((k) => {
    const rv = window.CurrentEditor.getBelugaReadingView();
    const lines = [...rv.contentDOM.querySelectorAll('.cm-line')].map((el) => ({ el, n: rv.state.doc.lineAt(rv.posAtDOM(el)).number }));
    const a = lines.find((x) => x.n === k);
    const b = lines.find((x) => !x.el.classList.contains('jar-calf-reading__linked') && Math.abs(x.n - k) <= 8);
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + 1, y: r.top + r.height / 2 - 1, w: 3, h: 2 }; };
    return a && b ? { a: box(a.el), b: box(b.el), other: b.n } : null;
  }, n);
  if (!geo) return { diff: 0, why: 'lines not drawn' };
  const linked = await meanColour(geo.a);
  const other = await meanColour(geo.b);
  return { linked, other, otherLine: geo.other, diff: linked.reduce((acc, v, i) => acc + Math.abs(v - other[i]), 0) };
}

/** The dot on the strip, the editor's lint, and which editor is mounted. */
const state = () => page.evaluate(() => {
  const ed = window.CurrentEditor;
  const dot = document.querySelector('.jar-strip .ide-status-dot');
  const view = ed && ed.getView && ed.getView();
  return {
    live: dot ? dot.getAttribute('data-live-state') : null,
    items: ed && ed.getLintTooltipItems ? ed.getLintTooltipItems() : [],
    calf: !!(view && view.dom.classList.contains('jar-editor--calf')),
    kind: ed && ed.kind,
    doc: view ? view.state.doc.toString() : '',
  };
});
/** Wait until the strip's dot reads `want` (the check is on the worker; the runtime boots once). */
async function until(want, ms = 90000) {
  const t0 = Date.now();
  let s = await state();
  while (!want(s) && Date.now() - t0 < ms) {
    await wait(250);
    s = await state();
  }
  return s;
}
// ⛔ `isAvailable` takes the command, not its id: given a string it answers true for everything.
const available = (ids) => page.evaluate((list) => Object.fromEntries(list.map((id) => {
  const cmd = window.Commands.get(id);
  return [id, !!cmd && !!window.Commands.isAvailable(cmd)];
})), ids);
const openById = async (id) => {
  await page.evaluate((x) => window.belJarSwitchToFileForHistory(x), id);
  await wait(900);
};
/** Select `text` at the start of `line`'s occurrence of it (the probe then types over it). */
const selectIn = (line, text) => page.evaluate((l, t) => {
  const v = window.CurrentEditor.getView();
  const ln = v.state.doc.line(l);
  const at = ln.text.indexOf(t);
  if (at < 0) return false;
  v.dispatch({ selection: { anchor: ln.from + at, head: ln.from + at + t.length } });
  v.focus();
  return true;
}, line, text);

/** The open menu's rows, `label` or `label(off)`, and a pick of one by its label. */
const menuRows = () => page.evaluate(() => [...document.querySelectorAll('.menu-root .menu:last-child .menu-item')]
  .map((b) => b.querySelector('.menu-item-label').textContent.trim() + (b.disabled ? '(off)' : '')
    + (b.getAttribute('aria-checked') === 'true' ? '(on)' : '')));
const pickRow = (label) => page.evaluate((l) => {
  const b = [...document.querySelectorAll('.menu-root .menu .menu-item')].find((x) => x.querySelector('.menu-item-label').textContent.trim() === l);
  if (b) b.click();
  return !!b;
}, label);
/** Where a Beluga line of the reading is drawn: a point on its text (`col` characters in). */
const readingAt = (n, col = 4) => page.evaluate((k, cc) => {
  const rv = window.CurrentEditor.getBelugaReadingView();
  const line = rv.state.doc.line(k);
  const r = rv.coordsAtPos(line.from + Math.min(cc, line.length));
  return r ? { x: r.left + 1, y: (r.top + r.bottom) / 2 } : null;
}, n, col);
/** The Calf lines tinted for the pointer, and the reading's lines under it. */
const pointed = () => page.evaluate(() => {
  const v = window.CurrentEditor.getView();
  const rv = window.CurrentEditor.getBelugaReadingView();
  const calf = [...v.contentDOM.querySelectorAll('.jar-calf-linked')].map((el) => v.state.doc.lineAt(v.posAtDOM(el)).number);
  const bel = [...rv.contentDOM.querySelectorAll('.jar-calf-reading__hover')].map((el) => rv.state.doc.lineAt(rv.posAtDOM(el)).number);
  return { calf, bel };
});
const caretNow = () => page.evaluate(() => {
  const v = window.CurrentEditor.getView();
  const h = v.state.selection.main.head;
  return { line: v.state.doc.lineAt(h).number, col: h - v.state.doc.lineAt(h).from };
});

let crash = null;
try {
  // A folder with a suite that lists both files: it has the Beluga file, and cannot have the Calf
  // one (E3: a .cfg entry is never a .calf). The Beluga file is the control for every "not offered".
  const ids = await page.evaluate((text) => {
    const Pz = window.Persist;
    const mk = (name, body) => { const id = Pz.createFile(name); Pz.setFileText(id, body); Pz.openFile(id); return id; };
    return {
      cfg: mk('calf-probe/suite.cfg', ['nat.bel', 'vsound.calf', ''].join(String.fromCharCode(10))),
      bel: mk('calf-probe/nat.bel', 'LF nat : type =\n  | z : nat\n  | s : nat → nat;\n'),
      calf: mk('calf-probe/vsound.calf', text),
    };
  }, VSOUND);

  console.log('\n[the Calf editor]');
  await openById(ids.calf);
  let s = await state();
  check(s.calf && s.kind === 'calf' && s.doc === VSOUND, `vsound.calf opens in the Calf editor, its text whole (${s.kind}, ${s.doc.length} chars)`);
  check(await page.evaluate(() => window.CurrentEditor.getSemanticEngine() === null && !document.querySelector('.jar-editor--calf .cm-hole')),
    'no Beluga engine under it');

  // The colours: each kind its own class and drawn in a colour that is not the text's; the classes are
  // CodeMirror's, made from the editor's palette, so the Beluga editor's keyword is compared below.
  const colours = await page.evaluate(() => {
    const spans = [...document.querySelectorAll('.jar-editor--calf .cm-line span')];
    const plain = getComputedStyle(document.querySelector('.jar-editor--calf .cm-line')).color;
    const of = (t) => {
      const el = spans.find((x) => x.textContent === t);
      return el ? { cls: el.className, coloured: getComputedStyle(el).color !== plain } : { cls: '', coloured: false };
    };
    return { theorem: of('theorem'), proof: of('proof'), ruleDef: of('ev-lam'), meta: of('E1') };
  });
  const kinds = [colours.theorem.cls, colours.ruleDef.cls, colours.meta.cls];
  check(Object.values(colours).every((c) => c.cls && c.coloured) && colours.theorem.cls === colours.proof.cls && new Set(kinds).size === 3,
    `Calf's words, rule names and metavariables are coloured, each kind its own (${JSON.stringify(colours)})`);

  console.log('\n[checking]');
  s = await until((x) => x.live === 'checked');
  check(s.live === 'checked' && !s.items.length, `Beluga accepts it and the strip says checked (${s.live})`);
  const tip = await page.evaluate(() => {
    const b = document.getElementById('btn-load');
    return b ? (b.getAttribute('data-tooltip') || b.getAttribute('aria-label') || '') : '';
  });
  check(tip === 'Check', `the Run button says what it does here (${JSON.stringify(tip)})`);
  await shot('calf-checked');

  console.log('\n[the Beluga reading, in the output pane]');
  // What Calf writes for this file, worked out here from the same elaborator, so the reading is held
  // to it line for line: its text, and which Beluga lines each Calf line made, in either form.
  const made = (calfLine, form = 'shown') => FORM[form].lines.map((l, i) => (l.src === calfLine ? i + 1 : 0)).filter(Boolean);
  let c = await pane();
  check(TR.bel === TARGET && c.shown && c.inPane && c.readOnly && c.doc === SHOWN && c.note === '' && !c.stale,
    `in the output pane, read-only, the Beluga Calf writes for it, word for word (${c.doc && c.doc.length} chars, note ${JSON.stringify(c.note)})`);
  check(/value!/.test(CHECKED) && /\] : \[/.test(CHECKED) && !/value!|eval!/.test(c.doc) && !/\] : \[/.test(c.doc) && /^--coverage/.test(c.doc),
    'first without the checks Calf adds: no restates, no annotated drawings, --coverage kept');
  check(/⊢/.test(c.doc) && /→/.test(c.doc) && /⇒/.test(c.doc) && !/\|-|->|=>/.test(c.doc),
    'spelled as the editor spells Beluga: ⊢ → ⇒, none left in ASCII');
  check(!c.repl && !c.replHead && c.label === 'Output', `in place of the REPL and its header, under its own, named as the REPL's is (${JSON.stringify(c.label)})`);
  // A view, not a text: its surface lifted off the editor's, in both themes (checked below too).
  const surfaces = () => page.evaluate(() => {
    const bg = (el) => (el ? getComputedStyle(el).backgroundColor : '');
    const clear = (c) => !c || c === 'transparent' || /rgba\(.*, 0\)$/.test(c);
    // what is painted behind the Calf text: the first of it and its boxes with a colour
    let el = document.querySelector('.jar-editor--calf .cm-scroller');
    while (el && clear(bg(el))) el = el.parentElement;
    return {
      reading: bg(document.querySelector('.jar-calf-reading__body')),
      view: bg(document.querySelector('.jar-calf-reading__body .cm-editor')),
      editor: bg(el),
    };
  });
  const lum = (rgb) => { const m = (rgb.match(/[\d.]+/g) || []).map(Number); return m.length >= 3 ? 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2] : NaN; };
  let sf = await surfaces();
  check(lum(sf.reading) > lum(sf.editor) && /rgba\(0, 0, 0, 0\)|transparent/.test(sf.view),
    `its surface lifted above the editor's, the view clear over it (${JSON.stringify(sf)})`);
  check(c.textWhole, 'and the Calf text has the editor to itself');
  const replWhileCalf = c.replText;

  const ih = lineNo(IH_LINE);
  await caretAt(ih);
  c = await pane();
  check(made(ih).length > 0 && same(c.linked, made(ih)),
    `the caret on line ${ih} tints the Beluga lines it made (${c.linked.join(',')}; made ${made(ih).join(',')})`);
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => window.Settings.set('theme', t), theme);
    await wait(500);
    const px = await tintPixels(made(ih)[0]);
    check(px.diff >= 10, `${theme}: the tint is painted, a linked line against its neighbour (${JSON.stringify(px)})`);
    sf = await surfaces();
    check(lum(sf.reading) > lum(sf.editor), `${theme}: the reading's surface is lifted (${sf.reading} over ${sf.editor})`);
    await shot(`calf-reading-${theme}`);
  }
  await page.evaluate(() => window.Settings.set('theme', 'dark'));
  await wait(300);

  // A click on a Beluga line puts the caret on the Calf line it came from.
  // The reading scrolls to the line's Beluga; then the caret steps onto the blank line above,
  // which made nothing, so the reading stays where it is and the click has a line to move to.
  const pickFrom = lineNo('    z value by rule val-z.');
  const pickTo = made(pickFrom)[0];
  await caretAt(pickFrom);
  check(VSOUND.split('\n')[pickFrom - 2].trim() === '', 'the line above it is blank');
  await caretAt(pickFrom - 1);
  const at = await page.evaluate((n) => {
    const rv = window.CurrentEditor.getBelugaReadingView();
    const r = rv.coordsAtPos(rv.state.doc.line(n).from);
    return r ? { x: r.left + 12, y: (r.top + r.bottom) / 2 } : null;
  }, pickTo);
  if (at) await page.mouse.click(at.x, at.y);
  await wait(300);
  s = await state();
  const caret = await page.evaluate(() => {
    const v = window.CurrentEditor.getView();
    return v.state.doc.lineAt(v.state.selection.main.head).number;
  });
  check(!!at && caret === pickFrom, `a click on Beluga line ${pickTo} puts the caret on Calf line ${pickFrom} (${caret})`);

  console.log('\n[links, by construct, both ways]');
  // A rule answers as a whole: the caret on its premise tints its constructor.
  const premise = lineNo('  E1 value');
  const valS = FORM.shown.bel.split('\n').findIndex((l) => l.startsWith('| val-s :')) + 1;
  await caretAt(premise);
  c = await pane();
  check(premise > 0 && same(c.linked, [valS]), `the caret on rule val-s's premise (line ${premise}) tints its constructor, Beluga line ${valS} (${c.linked})`);
  // The pointer on the ev-s pattern tints the case it came from in the editor: `case rule` and its drawing.
  const pattern = FORM.shown.bel.split('\n').findIndex((l) => l.includes('ev-s I]')) + 1;
  const ext = LINKS.lines[pattern - 1];
  const caseLines = [];
  for (let k = ext.from; k <= ext.to; k++) caseLines.push(k);
  await caretAt(ext.from);                      // in view in both panes
  await caretAt(ext.from - 1);
  let at2 = await readingAt(pattern);
  await page.mouse.move(at2.x, at2.y);
  await wait(250);
  let pt = await pointed();
  check(caseLines.length === 4 && same(pt.calf, caseLines) && same(pt.bel, [pattern]),
    `the pointer on Beluga line ${pattern} tints Calf lines ${caseLines.join(',')}, the case and its drawn rule (${JSON.stringify(pt)})`);
  await shot('calf-pointer');
  const box = await page.evaluate(() => { const r = window.CurrentEditor.getView().dom.getBoundingClientRect(); return { x: r.left + 40, y: r.top + 40 }; });
  await page.mouse.move(box.x, box.y);
  await wait(250);
  pt = await pointed();
  check(!pt.calf.length && !pt.bel.length, 'and the pointer gone, both tints go');
  // A click lands as every jump does: the caret at the case's word, the line flashed; Jump Back returns.
  const before = await caretNow();
  at2 = await readingAt(pattern);
  await page.mouse.click(at2.x, at2.y);
  await wait(60);
  const landed = await caretNow();
  const flashed = await page.evaluate(() => {
    const v = window.CurrentEditor.getView();
    return [...v.contentDOM.querySelectorAll('.cm-jar-flash-line')].map((el) => v.state.doc.lineAt(v.posAtDOM(el)).number);
  });
  check(landed.line === ext.anchor && landed.col === 2 && same(flashed, [ext.anchor]),
    `a click puts the caret on 'case' (line ${landed.line}, column ${landed.col}) and flashes the line (${flashed})`);
  await wait(900);
  await page.evaluate(() => window.Commands.run('nav.jump-back'));
  await wait(300);
  const back = await caretNow();
  check(back.line === before.line, `Jump Back returns to where the caret was (line ${back.line}, was ${before.line})`);

  console.log('\n[Download]');
  await page.evaluate(() => {
    window.__downloads = [];
    window.DownloadZip.downloadTextFile = (text, name) => window.__downloads.push({ text, name });
    window.__copied = [];
    navigator.clipboard.writeText = (t) => { window.__copied.push(t); return Promise.resolve(); };
  });
  const dlBtn = await page.evaluate(() => {
    const b = document.querySelector('.jar-calf-reading__head .jar-calf-reading__download');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { tip: b.getAttribute('data-tooltip'), disabled: b.disabled, right: r.right, cy: r.top + r.height / 2, svg: !!b.querySelector('svg') };
  });
  check(!!dlBtn && !dlBtn.disabled && dlBtn.svg && dlBtn.tip === 'Download vsound.bel', `a download button in the reading's header (${JSON.stringify(dlBtn)})`);
  await page.click('.jar-calf-reading__download');
  await wait(200);
  let dl = await page.evaluate(() => window.__downloads.slice());
  check(dl.length === 1 && dl[0].name === 'vsound.bel' && dl[0].text === SHOWN,
    `clicking it downloads vsound.bel, the Beluga as the reading shows it (${dl.map((d) => d.name + ':' + d.text.length)})`);
  check((await available(['calf.download-beluga']))['calf.download-beluga'], 'and Download Beluga is in the palette while it is open');

  console.log('\n[menus]');
  at2 = await readingAt(pattern);
  await page.mouse.click(at2.x, at2.y, { button: 'right' });
  await wait(300);
  let rows = await menuRows();
  check(same(rows, [`Go to Calf Line ${ext.anchor}`, 'Copy(off)', 'Copy All', "Show Calf's Checks", 'Download vsound.bel']),
    `the reading's menu: go to its Calf line, copy, the checks, download (${rows.join(' | ')})`);
  // The pointer goes to the menu, and the line it is about keeps its tint, in both panes.
  const onMenu = await page.evaluate(() => {
    const r = document.querySelector('.menu-root .menu:last-child .menu-item:last-of-type').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(onMenu.x, onMenu.y, { steps: 4 });
  await wait(200);
  pt = await pointed();
  check(same(pt.calf, caseLines) && same(pt.bel, [pattern]), `with the pointer on the menu, its line stays tinted (${JSON.stringify(pt)})`);
  await pickRow('Copy All');
  await wait(200);
  pt = await pointed();
  check(!pt.calf.length && !pt.bel.length, 'and the menu closed, the tint goes with it');
  const copied = await page.evaluate(() => window.__copied.slice());
  check(copied.length === 1 && copied[0] === SHOWN, 'Copy All copies the reading as drawn');
  await caretAt(premise);
  at2 = await readingAt(pattern);
  await page.mouse.click(at2.x, at2.y, { button: 'right' });
  await wait(300);
  await pickRow(`Go to Calf Line ${ext.anchor}`);
  await wait(300);
  check((await caretNow()).line === ext.anchor, `Go to Calf Line ${ext.anchor} goes there`);
  const calfAt = await page.evaluate((k) => {
    const v = window.CurrentEditor.getView();
    const r = v.coordsAtPos(v.state.doc.line(k).from + 6);
    return { x: r.left, y: (r.top + r.bottom) / 2 };
  }, ih);
  await page.mouse.click(calfAt.x, calfAt.y, { button: 'right' });
  await wait(300);
  rows = await menuRows();
  const wantCalf = ['Undo', 'Cut', 'Copy', 'Paste', 'Select All', 'Find…', 'Download Beluga'];
  check(wantCalf.every((w) => rows.some((r) => r.replace('(off)', '') === w)) && !rows.some((r) => /Format|Rename|Definition|References/.test(r)),
    `the Calf editor's menu: the editing every file has, and Download Beluga (${rows.join(' | ')})`);
  await key('Escape', 200);

  console.log("\n[the checks Calf adds]");
  // A button beside Download, off: pressed, the Beluga Beluga checks, restates and all, still linked.
  const checksBtn = () => page.evaluate(() => {
    const b = document.querySelector('.jar-calf-reading__head .jar-calf-reading__checks');
    const d = document.querySelector('.jar-calf-reading__head .jar-calf-reading__download');
    if (!b || !d) return null;
    const r = b.getBoundingClientRect();
    const q = d.getBoundingClientRect();
    return {
      tip: b.getAttribute('data-tooltip'), pressed: b.getAttribute('aria-pressed'), on: b.classList.contains('is-on'),
      disabled: b.disabled, svg: !!b.querySelector('svg'), beside: r.right <= q.left + 0.5 && q.left - r.right < 12,
      level: Math.abs((r.top + r.height / 2) - (q.top + q.height / 2)) <= 0.5, ink: getComputedStyle(b).color,
    };
  });
  let cb = await checksBtn();
  check(!!cb && !cb.disabled && cb.svg && cb.pressed === 'false' && !cb.on && cb.tip === 'Show the checks Calf adds' && cb.beside && cb.level,
    `beside Download, a button for the checks Calf adds, off (${JSON.stringify(cb)})`);
  const offInk = cb && cb.ink;
  await caretAt(ih);
  await page.click('.jar-calf-reading__checks');
  await page.mouse.move(5, 5);
  await wait(300);
  c = await pane();
  cb = await checksBtn();
  check(c.doc === CHECKED && cb.pressed === 'true' && cb.on && cb.tip === 'Hide the checks Calf adds' && cb.ink !== offInk,
    `pressed, the Beluga as Beluga checks it, and the button says so (${c.doc && c.doc.length} chars, ${JSON.stringify({ pressed: cb.pressed, tip: cb.tip, ink: [offInk, cb.ink] })})`);
  check(made(ih, 'checked').length > 0 && same(c.linked, made(ih, 'checked')) && !same(made(ih, 'checked'), made(ih)),
    `the caret's line tints the lines it made in this form (${c.linked.join(',')}; made ${made(ih, 'checked').join(',')})`);
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => window.Settings.set('theme', t), theme);
    await wait(400);
    await shot(`calf-checks-${theme}`);
  }
  await page.evaluate(() => window.Settings.set('theme', 'dark'));
  await wait(300);
  await page.click('.jar-calf-reading__download');
  await wait(200);
  dl = await page.evaluate(() => window.__downloads.slice());
  check(dl.length === 2 && dl[1].text === CHECKED, 'Download takes the form on screen');
  // Its row in the reading's menu, checked while they show; picked, they go.
  const patternChecked = FORM.checked.lines.findIndex((l) => l.text.includes('ev-s I]')) + 1;
  at2 = await readingAt(patternChecked);
  await page.mouse.click(at2.x, at2.y, { button: 'right' });
  await wait(300);
  rows = await menuRows();
  check(rows.includes("Show Calf's Checks(on)"), `the menu's row is checked (${rows.join(' | ')})`);
  await pickRow("Show Calf's Checks");
  await wait(300);
  c = await pane();
  cb = await checksBtn();
  check(c.doc === SHOWN && cb.pressed === 'false' && !cb.on, 'picked, the checks go again');
  // The command, offered on a .calf file; the choice kept for the session, from file to file.
  check((await available(['calf.toggle-checks']))['calf.toggle-checks'], "Toggle Calf's Checks is in the palette while it is open");
  check(await page.evaluate(() => window.Commands.run('calf.toggle-checks') !== false), 'and runs');
  await wait(300);
  c = await pane();
  check(c.doc === CHECKED, 'the command shows them');

  // On the Beluga file the pane is the REPL again, with what it held; back, the reading.
  await openById(ids.bel);
  const trash = await page.evaluate(() => {
    const r = document.getElementById('btn-clear').getBoundingClientRect();
    return { right: r.right, cy: r.top + r.height / 2 };
  });
  check(Math.abs(trash.right - dlBtn.right) <= 1 && Math.abs(trash.cy - dlBtn.cy) <= 1,
    `the download button stands where the REPL's Clear does (download ${dlBtn.right.toFixed(1)},${dlBtn.cy.toFixed(1)}; clear ${trash.right.toFixed(1)},${trash.cy.toFixed(1)})`);
  const onBelugaFile = await available(['calf.download-beluga', 'calf.toggle-checks']);
  check(!onBelugaFile['calf.download-beluga'] && !onBelugaFile['calf.toggle-checks'], `on a Beluga file, neither Calf command is offered (${JSON.stringify(onBelugaFile)})`);
  c = await pane();
  check(!c.shown && c.repl && c.replHead, 'on the Beluga file, the REPL is back in the pane, under its header');
  check(c.replText === replWhileCalf && c.replText.length > 0, `with its transcript as it was (${c.replText.length} chars)`);
  await openById(ids.calf);
  c = await pane();
  cb = await checksBtn();
  check(c.shown && c.inPane && !c.repl && c.doc === CHECKED && cb.on, 'and back on the Calf file, the reading again, its checks still shown');
  await page.evaluate(() => window.Commands.run('calf.toggle-checks'));
  await wait(300);
  c = await pane();
  check(c.doc === SHOWN, 'and hidden again by the command');
  await until((x) => x.live === 'checked');

  // A fault Beluga refuses, typed: the line states the wrong judgment for the hypothesis.
  check(ih > 0 && await selectIn(ih, 'E2'), `the seed line is there (line ${ih})`);
  await type('E1', 200);
  s = await until((x) => x.live === 'error');
  const beluga = s.items[0] || {};
  check(s.live === 'error' && s.items.length === 1 && beluga.line === ih
    && beluga.msg === 'this line states E1 value, but the induction hypothesis on I gives E2 value',
    `Beluga's refusal comes back at line ${ih}, in Calf's words (${JSON.stringify(s.items)})`);
  check(await page.evaluate((l) => {
    const v = window.CurrentEditor.getView();
    const line = v.state.doc.line(l);
    return [...document.querySelectorAll('.jar-editor--calf .cm-lintRange-error')]
      .some((el) => { const p = v.posAtDOM(el); return p >= line.from && p <= line.to; });
  }, ih), 'and the editor marks that line');
  const tabErr = () => page.evaluate((id) => {
    const tab = document.querySelector(`.editor-tab[data-file-id="${CSS.escape(id)}"]`);
    return !!(tab && tab.classList.contains('has-errors'));
  }, ids.calf);
  await wait(600);
  check(await tabErr(), 'its tab shows the error');
  // In the reading, Beluga's own mark where it refused, and its words over it.
  const mark = await page.evaluate(() => {
    const el = document.querySelector('.jar-calf-reading .jar-calf-reading__refused');
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + Math.min(6, r.width / 2), y: r.top + r.height / 2, text: el.textContent };
  });
  check(!!mark && mark.text === 'val-sound', `the reading marks where Beluga refused (${mark && JSON.stringify(mark.text)})`);
  if (mark) {
    await wait(200);
    const m2 = await page.evaluate(() => { const r = document.querySelector('.jar-calf-reading__refused').getBoundingClientRect(); return { x: r.left + 4, y: r.top + r.height / 2 }; });
    await page.mouse.move(m2.x, m2.y);
    await wait(900);
    const said = await page.evaluate(() => document.querySelector('.jar-calf-reading .cm-tooltip-hover')?.textContent || '');
    check(/Ill-typed expression/.test(said) && /⊢/.test(said) && !/\|-/.test(said), `pointed at, Beluga's own words, in glyphs (${JSON.stringify(said.slice(0, 90))})`);
    await shot('calf-refusal-mark');
  }
  // In the editor, the line's message where it is marked.
  const fault = await page.evaluate((l) => {
    const v = window.CurrentEditor.getView();
    const line = v.state.doc.line(l);
    const r = v.coordsAtPos(line.from + line.text.indexOf('E1') + 1);
    return r ? { x: r.left, y: (r.top + r.bottom) / 2 } : null;
  }, ih);
  await page.mouse.move(fault.x, fault.y);
  await wait(900);
  const calfTip = await page.evaluate(() => document.querySelector('.jar-editor--calf .cm-tooltip-hover')?.textContent || '');
  check(calfTip.includes('this line states E1 value'), `pointed at, the Calf line says what is wrong (${JSON.stringify(calfTip.slice(0, 90))})`);
  await page.mouse.move(5, 5);
  await shot('calf-refused');

  // Away to the Beluga file and back: the Beluga editor mounts there, the Calf tab keeps its error.
  await openById(ids.bel);
  s = await state();
  check(!s.calf && s.kind !== 'calf', 'the Beluga file next to it opens in the Beluga editor');
  const belugaKeyword = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.cm-editor .cm-line span')].find((x) => x.textContent === 'LF');
    return el ? el.className : '';
  });
  check(!!belugaKeyword && belugaKeyword.split(' ').includes(colours.theorem.cls),
    `Calf's keyword is drawn as Beluga's (LF: ${belugaKeyword}; theorem: ${colours.theorem.cls})`);
  await wait(400);
  check(await tabErr(), 'and the Calf tab still shows its error while closed');

  // The control: on the Beluga file these are offered.
  const BELUGA_ONLY = ['edit.format', 'edit.rename', 'edit.reindent', 'nav.definition', 'nav.references', 'nav.symbol', 'tools.graph',
    'run.here', 'run.clear-output', 'suite.remove-file', 'nav.next-unfinished', 'nav.prev-unfinished', 'prover.count-holes', 'prover.goal-at-cursor'];
  const onBel = await available(BELUGA_ONLY);
  check(BELUGA_ONLY.every((id) => onBel[id]), `on the Beluga file: offered (${JSON.stringify(onBel)})`);

  await openById(ids.calf);
  s = await state();
  check(s.calf, 'and back, the Calf editor again');
  const onCalf = await available([...BELUGA_ONLY, 'suite.add-file']);
  check(Object.values(onCalf).every((x) => !x), `on the Calf file: not offered, and no suite offers to take it (${JSON.stringify(onCalf)})`);
  const EVERY_FILE = ['edit.undo', 'edit.redo', 'edit.find', 'edit.toggle-comment', 'edit.select-all', 'fold.all', 'fold.unfold-all', 'nav.next-problem', 'run.default', 'run.file'];
  const kept = await available(EVERY_FILE);
  check(EVERY_FILE.every((id) => kept[id]), `the editing every file has, offered (${JSON.stringify(kept)})`);
  check(await page.evaluate(() => window.Commands.run('edit.format') === false && window.Commands.run('nav.definition') === false),
    'and run anyway, the Beluga ones refuse');

  // Typed out: the line back as it was, and the file checked again.
  s = await until((x) => x.live === 'error' && x.items.length === 1, 30000);
  check(await selectIn(ih, 'E1'), 'the fault is still on its line after the round trip');
  await type('E2', 200);
  s = await until((x) => x.live === 'checked');
  check(s.live === 'checked' && s.doc === VSOUND, `typed out, it checks again (${s.live})`);
  await wait(600);
  check(!(await tabErr()), 'and the tab clears');

  // A fault Calf refuses itself, before Beluga is asked.
  const pl = lineNo(PROOF_LINE);
  check(pl > 0 && await selectIn(pl, ' D.'), `the induction line is there (line ${pl})`);
  await type('.', 200);
  s = await until((x) => x.live === 'error');
  check(s.live === 'error' && s.items.length === 1 && s.items[0].line === pl,
    `Calf refuses at line ${pl}, before Beluga (${JSON.stringify(s.items)})`);
  c = await pane();
  check(c.stale && c.note === `Stale: line ${pl} does not elaborate` && c.doc === SHOWN && !c.linked.length,
    `the reading keeps the last elaboration, marked stale, its links off (${JSON.stringify(c.note)}, ${c.linked.length} tinted)`);
  await shot('calf-stale');
  // "line N" in the note is a way there.
  await caretAt(1);
  await page.click('.jar-calf-reading__note .jar-calf-reading__go');
  await wait(300);
  check((await caretNow()).line === pl, `the note's "line ${pl}" puts the caret there`);
  await selectIn(pl, 'on.');
  await type('on D.', 200);
  s = await until((x) => x.live === 'checked');
  check(s.live === 'checked' && s.doc === VSOUND, `fixed, checked (${s.live})`);
  c = await pane();
  check(!c.stale && c.note === '' && c.doc === SHOWN && same(c.linked, made(pl)), `and the reading is current again, linked (${JSON.stringify(c.note)})`);

  console.log('\n[typing]');
  // Enter after the induction line goes one step in; `->` stays `->` (no aliases, E4).
  await page.evaluate((l) => {
    const v = window.CurrentEditor.getView();
    v.dispatch({ selection: { anchor: v.state.doc.line(l).to } });
    v.focus();
  }, pl);
  await key('Enter', 200);
  const indented = await page.evaluate((l) => window.CurrentEditor.getView().state.doc.line(l + 1).text, pl);
  check(indented === '  ', `Enter under '${PROOF_LINE}' indents two spaces (${JSON.stringify(indented)})`);
  await type('% a -> b', 300);
  const typed = await page.evaluate((l) => window.CurrentEditor.getView().state.doc.line(l + 1).text, pl);
  check(typed === '  % a -> b', `-> is not rewritten (${JSON.stringify(typed)})`);
  await page.evaluate(() => window.Commands.run('edit.undo'));
  await wait(300);
  await page.evaluate(() => window.Commands.run('edit.undo'));
  await wait(300);
  s = await state();
  check(s.doc === VSOUND, `undo takes both back, through the history every file has (${s.doc.length} vs ${VSOUND.length})`);

  console.log('\n[Run]');
  // Run checks now: the dot goes to checking without waiting for a pause, then checked.
  const ran = await page.evaluate(async () => {
    const seen = new Set();
    const dot = document.querySelector('.jar-strip .ide-status-dot');
    const mo = new MutationObserver(() => seen.add(dot.getAttribute('data-live-state') + (dot.hasAttribute('data-beluga-checking') ? '+pending' : '')));
    mo.observe(dot, { attributes: true });
    document.getElementById('btn-load').click();
    await new Promise((r) => setTimeout(r, 4000));
    mo.disconnect();
    return [...seen];
  });
  s = await until((x) => x.live === 'checked');
  check(ran.some((x) => /pending|checking/.test(x)) && s.live === 'checked', `Run checks it at once (${ran.join(', ')}), and it is checked`);

  console.log('\n[moving through it]');
  // Next declaration steps through Calf's: syntax, notation, theorem; next case through the cases.
  const starts = (re) => VSOUND.split('\n').map((l, i) => (re.test(l) ? i + 1 : 0)).filter(Boolean);
  const decls = starts(/^(syntax|notation|theorem|lemma)\b/);
  const cases = starts(/^\s*case\b/);
  const walk = async (id, n) => {
    await caretAt(1);
    const seen = [];
    for (let k = 0; k < n; k++) {
      await page.evaluate((x) => window.Commands.run(x), id);
      await wait(80);
      seen.push((await caretNow()).line);
    }
    return seen;
  };
  const dWalk = await walk('nav.next-decl', decls.length);
  check(decls.length >= 3 && same(dWalk, decls), `Next Declaration visits ${decls.join(',')} (${dWalk.join(',')})`);
  const cWalk = await walk('nav.next-case', cases.length);
  check(cases.length >= 2 && same(cWalk, cases), `Next Case visits ${cases.join(',')} (${cWalk.join(',')})`);

  console.log('\n[an empty file]');
  // A new .calf file is not an error before its first word: no mark, the pane says what will be there.
  const emptyId = await page.evaluate(() => {
    const id = window.Persist.createFile('calf-probe/new.calf');
    window.Persist.openFile(id);
    return id;
  });
  await openById(emptyId);
  await wait(1500);
  s = await state();
  const empty = await page.evaluate((id) => {
    const root = document.querySelector('.jar-calf-reading');
    const msg = root && root.querySelector('.jar-calf-reading__empty');
    const dl = root && root.querySelector('.jar-calf-reading__download');
    const ck = root && root.querySelector('.jar-calf-reading__checks');
    const tab = document.querySelector(`.editor-tab[data-file-id="${CSS.escape(id)}"]`);
    return {
      shown: !!msg && msg.getBoundingClientRect().height > 0,
      text: msg ? msg.textContent : '',
      download: dl ? dl.disabled : null,
      checks: ck ? ck.disabled : null,
      tabErr: !!(tab && tab.classList.contains('has-errors')),
    };
  }, emptyId);
  check(s.calf && !s.items.length && s.live !== 'error' && !empty.tabErr, `no error on an empty file (${s.live}, ${s.items.length} problems)`);
  check(empty.shown && empty.text === 'The Beluga for this file shows here once it elaborates.' && empty.download === true && empty.checks === true,
    `the pane says what will be there, and there is nothing to download or show (${JSON.stringify(empty)})`);
  const onEmpty = await available(['calf.download-beluga', 'calf.toggle-checks']);
  check(!onEmpty['calf.download-beluga'] && !onEmpty['calf.toggle-checks'], `nor are their commands offered (${JSON.stringify(onEmpty)})`);
  await shot('calf-empty');
} catch (e) {
  crash = e;
}
await P.finish('probe-calf', crash);
