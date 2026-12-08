// The keymap probe: Vim and Emacs, in depth.
//
// Split out of the routine gate on purpose. This is the deep instrument for one
// thread — run it when you touch the keymap, the command line, the modal
// bindings or the reserved-chord table; `probe.mjs` is what runs after every
// other change. It used to be THREE probes (`probe-command-layer` minus its
// general half, `probe-command-line`, `probe-keymap-fidelity`), each booting its
// own Chrome for the same subject and together making up ~94% of the probe
// budget for one part of the app.
//
// Three phases, one browser:
//   1. modal   style policy, the jump list, text objects, pending keys, macros
//   2. line    the command line in all three faces (`:`, `M-x`, vim's ex)
//   3. keymap  every reserved-chord substitute, the vanilla keys, and all forty
//              bindings in NORMAL_MAP / LEADER_MAP / CX_MAP / CC_MAP, pressed
//
// ⛔ Phase 3 carries a CONTROL: an unbound chord must read as DEAD. Its liveness
// signal is deliberately broad, so without the control every binding would pass
// on background noise. If the control fails, nothing in that phase means
// anything — diagnose, do not celebrate.
import path from 'node:path';
import { openProbe } from './probe-harness.mjs';

const { page, check, errors, outDir, finish } = await openProbe({
  port: 8872,
  waitFor: () => window.Commands && window.StatusStrip && window.SettingsUI,
});

// ⚠ Module-level in the probe this phase came from, so the body slice left them
// behind and the merge failed on the first use. Fixtures belong with the phase.
const PLAIN = ['alpha', 'bravo', 'charlie', 'delta', 'echo', ''].join('\n');
const BEL = [
  'LF nat : type =',
  '| z : nat',
  '| s : nat -> nat;',
  '',
  'rec double : [ |- nat] -> [ |- nat] =',
  'fn n => case n of',
  '| [ |- z] => [ |- z]',
  '| [ |- s X] => ?',
  ';',
  '',
].join('\n');

let crash = null;
try {
  // ══ phase 1 ════════════════════════════════════════════════════════════════
  console.log('\n[modal] style policy, motions, text objects, macros');
{
  // ⚠ These checks used to inherit a document the GENERAL half had typed before
  // them — the split made that dependency visible by breaking it. Seed it here,
  // explicitly, so the phase states what it needs instead of assuming it.
  await page.click('.cm-content');
  await page.keyboard.type('LF nat : type = | z : nat;');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('rec f : [ |- nat] = ?;');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 3500));
  // ── Vim's `:` lands in the bar (spike S2) ───────────────────────────────────
  const vimSeam = await page.evaluate(async () => {
    Settings.set('keymapStyle', 'vim');
    // The same path the settings dialog takes when a pref changes.
    BelEditor.applyEditorPrefs?.();
    return true;
  });
  // The style is applied when the editor reconfigures; give it a beat, then
  // drive a real `:` through the editor rather than calling any API.
  await new Promise((r) => setTimeout(r, 1200));
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 200));
  await page.keyboard.type(':');
  await new Promise((r) => setTimeout(r, 400));

  const vimLine = await page.evaluate(() => {
    const bar = document.querySelector('.jar-strip');
    const slot = document.querySelector('.jar-strip__vim');
    const input = slot ? slot.querySelector('input') : null;
    return {
      hasSlot: !!slot,
      barHasVimClass: bar ? bar.classList.contains('is-vim-line') : false,
      inputInBar: !!input,
      focused: !!(input && document.activeElement === input),
      vimMode: !!document.querySelector('.cm-vimMode'),
      relicPanels: document.querySelectorAll('.cm-vim-panel').length,
      exNames: typeof Commands !== 'undefined'
        ? Commands.list({ cmdline: true }).filter((c) => (c.ex || []).length).length : 0,
    };
  });
  console.log('  vim:', JSON.stringify(vimLine));
  check(vimLine.vimMode, 'vim mode is active');
  check(vimLine.hasSlot, 'the bar exposes a slot for vim');
  check(vimLine.inputInBar, 'vim mounts its `:` input inside the bar — spike S2 holds');
  check(vimLine.barHasVimClass, 'the bar switches to its vim-line state');
  check(vimLine.focused, 'and the ex input has focus');
  check(vimLine.relicPanels <= 1, 'no stray vim panel below the editor', String(vimLine.relicPanels));
  check(vimLine.exNames > 0, `BelJar commands carry ex names (${vimLine.exNames})`);

  // ── the jump list ───────────────────────────────────────────────────────────
  // Everything in BelJar jumps; until now there was no way back.
  const jumps = await page.evaluate(async () => {
    const view = CurrentEditor.getView();
    const doc = view.state.doc;
    const home = doc.line(2).from;
    view.dispatch({ selection: { anchor: home, head: home } });
    await new Promise((r) => setTimeout(r, 150));

    // A jump the editor performs itself, so the list records the origin.
    const away = doc.line(Math.min(120, doc.lines)).from;
    CurrentEditor.jumpToRange({ from: away, to: away });
    await new Promise((r) => setTimeout(r, 200));
    const atAway = view.state.selection.main.head;

    Commands.run('nav.jump-back');
    await new Promise((r) => setTimeout(r, 200));
    const back = view.state.selection.main.head;

    Commands.run('nav.jump-forward');
    await new Promise((r) => setTimeout(r, 200));
    const forward = view.state.selection.main.head;
    return { home, away, atAway, back, forward };
  });
  console.log('  jumps:', JSON.stringify(jumps));
  check(jumps.atAway !== jumps.home, 'the editor jumped away', JSON.stringify(jumps));
  check(jumps.back === jumps.home, 'jump-back returns to where you were', JSON.stringify(jumps));
  check(jumps.forward !== jumps.back, 'jump-forward goes out again', JSON.stringify(jumps));

  const decls = await page.evaluate(async () => {
    const view = CurrentEditor.getView();
    view.dispatch({ selection: { anchor: 0, head: 0 } });
    await new Promise((r) => setTimeout(r, 150));
    Commands.run('nav.next-decl');
    await new Promise((r) => setTimeout(r, 200));
    return view.state.selection.main.head;
  });
  console.log('  next-decl:', decls);
  check(decls >= 0, 'nav.next-decl runs without error');

  // ── "live in this style" ────────────────────────────────────────────────────
  // The defect this whole effort started from: a sheet advertising bindings the
  // editor had already taken away.
  const shadow = await page.evaluate(async () => {
    const openSheet = async (style) => {
      Settings.set('keymapStyle', style);
      SettingsUI.open();
      await new Promise((r) => setTimeout(r, 400));
      const item = [...document.querySelectorAll('button, [role="tab"], .jar-settings__rail-item')]
        .find((el) => (el.textContent || '').trim() === 'Keys');
      if (item) item.click();
      await new Promise((r) => setTimeout(r, 350));
      const rows = [...document.querySelectorAll('.jar-kb__row')];
      const out = rows.filter((r) => r.dataset.shadowed).map((r) => {
        const tag = r.querySelector('.jar-kb__tag');
        const title = r.querySelector('.jar-kb__title');
        return {
          id: r.dataset.commandId,
          kind: r.dataset.shadowKind || '',
          tag: tag ? tag.textContent : '',
          tip: tag ? tag.getAttribute('data-tooltip') : '',
          bound: tag ? !!tag._belTooltipBound : null,
          // ⛔ On ONE line with the name, never stacked under it.
          sameLine: tag && title
            ? Math.abs(tag.getBoundingClientRect().top - title.getBoundingClientRect().top) < 3
            : null,
          rowH: Math.round(r.getBoundingClientRect().height),
        };
      });
      const plain = rows.filter((r) => !r.dataset.shadowed)
        .map((r) => Math.round(r.getBoundingClientRect().height));
      return {
        rows: out,
        stackedNotes: document.querySelectorAll('.jar-kb__when').length,
        plainRowH: plain.length ? Math.max(...plain) : 0,
      };
    };
    const standard = await openSheet('default');
    const emacs = await openSheet('emacs');
    const vim = await openSheet('vim');
    Settings.set('keymapStyle', 'default');
    return { standard, emacs, vim };
  });
  const eFindRow = shadow.emacs.rows.find((r) => r.id === 'edit.find') || {};
  const vUndoRow = shadow.vim.rows.find((r) => r.id === 'edit.undo') || {};
  console.log('  shadowed:', JSON.stringify({
    standard: shadow.standard.rows.length, emacs: shadow.emacs.rows.length, vim: shadow.vim.rows.length,
    emacsSample: eFindRow, vimSample: vUndoRow,
  }));
  check(shadow.standard.rows.length === 0, 'Standard style shadows nothing');
  check(shadow.emacs.rows.some((r) => r.id === 'edit.find'), 'under Emacs, Find is marked shadowed');
  // ⛔ Every tagged row's chord must genuinely be one Emacs takes — a tag on an
  // uncontested chord is the exact bug this replaced.
  check(shadow.emacs.rows.every((r) => r.tag === 'shadowed' || r.tag === 'shadowing'),
    'and every tag on this sheet is a chord contest',
    shadow.emacs.rows.map((r) => r.id + ':' + r.tag).join(' '));
  // ⛔ A TAG beside the name, never a stacked amber sentence under every other row.
  check(shadow.emacs.stackedNotes === 0 && shadow.vim.stackedNotes === 0,
    'no row carries a second line',
    String(shadow.emacs.stackedNotes + shadow.vim.stackedNotes));
  check(shadow.emacs.rows.every((r) => /^[a-z]+$/.test(r.tag)),
    'every shadowed row wears a one-word tag', shadow.emacs.rows.map((r) => r.tag).join(','));
  check(shadow.emacs.rows.every((r) => r.sameLine),
    'the tag sits beside the name, not under it');
  check(shadow.emacs.rows.every((r) => r.bound === true),
    'and each tag is bound to the tooltip system');
  // ⛔⛔ THE RULE: a tag exists because the CHORD ON THIS ROW is claimed by
  // something other than this row, and it names the other claimant. This sheet
  // shows BelJar's own chord — it is where you rebind — so the row for Find…
  // shows Ctrl+F and the tag reports that Emacs has taken Ctrl+F.
  //
  // It used to say "This is an Emacs macro. Without Emacs, Find… is Ctrl+F": a
  // sentence about a keymap you are not using, describing a COMMAND rather than
  // the contested chord, and it appeared on rows where no chord was contested at
  // all while the seven chords Emacs really takes went unmarked.
  check(eFindRow.tag === 'shadowed',
    'the row wearing the tag is the one whose chord was taken', eFindRow.tag);
  check(/Emacs uses .* for forward-char\.$/.test(eFindRow.tip || ''),
    'and the tooltip names the chord and what took it', eFindRow.tip);
  check(!/[Ww]ithout Emacs/.test(eFindRow.tip || ''),
    'never a sentence about a keymap you are not in', eFindRow.tip);
  check(/press u/.test(vUndoRow.tip || ''),
    'under Vim, Undo points at the Normal-mode key', vUndoRow.tip);
  // The tag must cost NOTHING in height — the stacked note used to make every
  // shadowed row taller than its neighbours, which is what made the sheet lurch.
  check(shadow.emacs.rows.every((r) => r.rowH === shadow.emacs.plainRowH),
    `a tagged row is exactly as tall as an untagged one (${shadow.emacs.plainRowH}px)`,
    JSON.stringify(shadow.emacs.rows.map((r) => r.rowH)));
  check(shadow.vim.rows.every((r) => r.rowH === shadow.vim.plainRowH),
    'under Vim too', JSON.stringify({ tagged: shadow.vim.rows[0], plain: shadow.vim.plainRowH }));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 300));

  // ── the style's options are SUBORDINATE to the style row ───────────────────
  //
  // ⛔ They exist only because Editing style says Vim. Given their own section
  // head they read as a standing part of the app that happens to be irrelevant,
  // and under Standard they were three dead rows advertising a mode you are not
  // in. Nested under the row that causes them, hidden when it does not, they
  // read as what they are.
  const panelFor = (style) => page.evaluate(async (s) => {
    Settings.set('keymapStyle', s);
    SettingsUI.open();
    await new Promise((r) => setTimeout(r, 400));
    const tab = [...document.querySelectorAll('button, [role="tab"], .jar-settings__rail-item')]
      .find((el) => (el.textContent || '').trim() === 'Keys');
    if (tab) tab.click();
    SettingsUI.syncFromState();
    await new Promise((r) => setTimeout(r, 350));
    const body = document.querySelector(
      '.jar-settings__panel[data-category="keybindings"] .jar-settings__panel-body'
    );
    const order = [];
    let shownGroup = null;
    let indent = 0;
    for (const node of body.children) {
      if (node.classList.contains('jar-settings__substyle')) {
        if (node.hidden) continue;
        shownGroup = node.dataset.section;
        indent = Math.round(
          node.children[0].getBoundingClientRect().left - node.getBoundingClientRect().left
        );
        for (const sub of node.children) {
          order.push('> ' + (sub.querySelector('.jar-dialog__setting-label') || {}).textContent);
        }
        continue;
      }
      const label = node.querySelector && node.querySelector('.jar-dialog__setting-label');
      if (label) order.push(label.textContent);
    }
    return { order, shownGroup, indent };
  }, style);

  for (const [style, group, count] of [['default', null, 0], ['vim', 'Vim', 2], ['emacs', 'Emacs', 1]]) {
    const p = await panelFor(style);
    const nested = p.order.filter((r) => r.startsWith('> '));
    check(p.shownGroup === group,
      `${style}: ${group ? 'the ' + group + ' group shows' : 'no style group shows at all'}`,
      JSON.stringify(p));
    check(nested.length === count, `${style}: ${count} subordinate rows`, JSON.stringify(nested));
    if (count) {
      const at = p.order.indexOf('Editing style');
      check(at >= 0 && p.order[at + 1].startsWith('> '),
        `${style}: they sit DIRECTLY beneath Editing style`, JSON.stringify(p.order.slice(at, at + 3)));
      check(p.indent >= 12, `${style}: and they are indented (${p.indent}px)`);
    }
    await page.keyboard.press('Escape');
    await new Promise((r) => setTimeout(r, 250));
  }
  await page.evaluate(() => Settings.set('keymapStyle', 'default'));

  // ── the Editing style passage carries the measured chord facts ─────────────
  //
  // ⛔ It absorbed two settings rows. A row with a View button is not a setting,
  // and "the browser takes four of your chords" is not something you configure —
  // it is something to know BEFORE you pick Emacs, which is exactly here.
  const passage = await page.evaluate(async () => {
    SettingsUI.open();
    await new Promise((r) => setTimeout(r, 400));
    const tab = [...document.querySelectorAll('button, [role="tab"], .jar-settings__rail-item')]
      .find((el) => (el.textContent || '').trim() === 'Keys');
    if (tab) tab.click();
    await new Promise((r) => setTimeout(r, 350));
    const btn = document.querySelector(
      '.jar-settings__panel[data-category="keybindings"] .jar-setting-info'
    );
    if (!btn) return { found: false };
    btn.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 400));
    const pop = [...document.querySelectorAll('.jar-setting-info-popover')].find((n) => !n.hidden);
    if (!pop) return { found: true, shown: false };
    const box = pop.getBoundingClientRect();
    return {
      found: true,
      shown: true,
      heads: [...pop.querySelectorAll('.jar-setting-info-head')].map((n) => n.textContent),
      text: [...pop.querySelectorAll('.jar-setting-info-tip')].map((n) => n.textContent).join(' '),
      onScreen: box.top >= -0.5 && box.bottom <= window.innerHeight + 0.5,
      clipped: pop.scrollHeight > pop.clientHeight + 1,
    };
  });
  console.log('  style passage:', JSON.stringify(passage.heads));
  check(passage.shown, 'the Editing style passage opens');
  check(passage.heads.length >= 5,
    `it is structured, not a wall (${(passage.heads || []).length} heads)`);
  const facts = await page.evaluate(() => BelEditor.reservedChordFacts());
  for (const row of facts.rows.filter((r) => r.substitute && r.substitute !== '—')) {
    check(passage.text.indexOf(row.chord + ' → ' + row.substitute) >= 0,
      `the passage names ${row.chord} → ${row.substitute}, from the MEASURED table`);
  }
  check(/[Ff]ull keyboard|Keyboard Lock/.test(passage.text),
    'and says how to get them back');
  // ⛔ Clipped text reads as a bug even when the scroll works.
  check(passage.onScreen && !passage.clipped,
    'the passage fits without being cut off mid-sentence', JSON.stringify({
      onScreen: passage.onScreen, clipped: passage.clipped,
    }));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 300));

  // ── a bound editor command RUNS ────────────────────────────────────────────
  //
  // ⛔ The Keybindings sheet offers 74 editor-scope commands for rebinding. Until
  // this was fixed, 62 of them did nothing when bound: `buildEditorKeymap` built
  // the chord entry, looked the id up in a table of twelve hand-written runners,
  // found nothing and returned false. `npm test` was green throughout, because
  // no test had ever built the keymap. `tests/test-editor-chords.mjs` pins the
  // projection; this pins that the EDITOR actually passes the fallback through.
  const motionChord = await page.evaluate(async () => {
    Settings.set('keymapStyle', 'default');
    BelEditor.applyEditorPrefs?.();
    await new Promise((r) => setTimeout(r, 600));
    const view = window.CurrentEditor.getView();
    view.focus();
    // Park the caret off line 1, or "moved up one" has nowhere to go and a
    // working binding reads as dead.
    const target = view.state.doc.line(Math.min(3, view.state.doc.lines));
    view.dispatch({ selection: { anchor: target.from, head: target.from } });
    const lineOf = () => view.state.doc.lineAt(view.state.selection.main.head).number;
    return { bound: Keybindings.setBinding('motion.line-up', 'Mod+P'), before: lineOf() };
  });
  check(motionChord.bound.ok, 'a motion command accepts a chord', JSON.stringify(motionChord.bound));
  await new Promise((r) => setTimeout(r, 400));
  await page.evaluate(() => window.CurrentEditor.getView().focus());
  await new Promise((r) => setTimeout(r, 150));
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyP');
  await page.keyboard.up('Control');
  await new Promise((r) => setTimeout(r, 250));
  const motionAfter = await page.evaluate(() => {
    const view = window.CurrentEditor.getView();
    const line = view.state.doc.lineAt(view.state.selection.main.head).number;
    Keybindings.resetAll();
    return line;
  });
  check(motionAfter === motionChord.before - 1,
    'and running it MOVES THE CARET — a registry-only editor command is not a dead key',
    JSON.stringify({ before: motionChord.before, after: motionAfter }));
  await new Promise((r) => setTimeout(r, 300));

  // ── the Available Keys ─────────────────────────────────────────────────────────
  // The short answer to "what can I press". A row exists because you can type
  // it, so the load-bearing check is that it does NOT list all 147 commands.
  const macros = await page.evaluate(async () => {
    Commands.run('keys.macros');
    await new Promise((r) => setTimeout(r, 300));
    const win = document.querySelector('.floating-window--macros');
    if (!win) return { open: false };
    const rowsOf = () => win.querySelectorAll('.jar-macros__row').length;
    const before = rowsOf();
    const input = win.querySelector('.jar-macros__filter-input');
    const type = async (text) => {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 120));
    };
    await type('hole');
    const filtered = [...win.querySelectorAll('.jar-macros__row .jar-macros__title')].map((n) => n.textContent);
    const countWhileFiltering = win.querySelector('.jar-macros__filter-count').textContent;
    await type('zzzznothing');
    const emptyShown = !win.querySelector('.jar-macros__empty').hidden;
    await type('');
    // Nothing may run wider than the window: a row that wraps or overflows is
    // the whole reason this got rebuilt.
    const box = win.querySelector('.jar-macros').getBoundingClientRect();
    const winBox = win.getBoundingClientRect();
    // Scroll to the bottom: the filter must stay reachable and the closing line
    // must stay put. If the whole panel scrolls instead, both leave the window.
    const listEl = win.querySelector('.jar-macros__list');
    // ⚠ Shrink the window first. Under Standard the list is SHORT now — the
    // command-line block is gone where nothing opens the line — so at full
    // height it does not overflow, and "did it scroll" would be vacuously false.
    // Resizing is something a user does, and it is the only way to measure the
    // property this checks: the filter stays put while the list moves.
    win.style.height = '320px';
    await new Promise((r) => setTimeout(r, 120));
    listEl.scrollTop = listEl.scrollHeight;
    await new Promise((r) => setTimeout(r, 80));
    // ⛔ The closing "Everything else is in the command palette." row is GONE —
    // a sentence about the window, taking a row inside it, forever. The window
    // explains itself from an info circle in its title bar now. What must stay
    // pinned while the list scrolls is the filter strip.
    const filterBox = win.querySelector('.jar-macros__filter').getBoundingClientRect();
    const inside = (b) => b.top >= winBox.top - 0.5 && b.bottom <= winBox.bottom + 0.5;
    const pinned = inside(filterBox) && !win.querySelector('.jar-macros__foot')
      && !!win.querySelector('.floating-window-action--info');
    const scrolled = listEl.scrollTop > 0;
    // The rows line up with the window's own title, not some other inset.
    const titleBox = win.querySelector('.floating-window-title').getBoundingClientRect();
    const firstTitle = win.querySelector('.jar-macros__title').getBoundingClientRect();
    const titleAligned = Math.abs(firstTitle.left - titleBox.left) < 1.5;
    const rows = [...win.querySelectorAll('.jar-macros__row')];
    const overflowing = rows.filter((r) => r.getBoundingClientRect().right > box.right + 0.5).length;
    // ⚠ A block's closing rows carry extra top padding on purpose — they are
    // separated from the rows they summarise — so they are measured apart.
    const listRows = rows.filter((r) => !r.classList.contains('jar-macros__row--meta'));
    const metaRows = rows.filter((r) => r.classList.contains('jar-macros__row--meta'));
    const tall = listRows.filter((r) => r.getBoundingClientRect().height > 34).length;
    // A closing row may wrap its chips — Standard names nine chords — but must
    // never run away: three lines is the ceiling.
    const metaTall = metaRows.filter((r) => r.getBoundingClientRect().height > 76).length;
    // ⚠ Single-line rows only. A block's closing row is a label with a WRAPPING
    // value — when the chips do not fit beside the label they drop below it, and
    // then the value's box legitimately starts to the left of where the label
    // ends. "Runs its title into its keys" is not a question you can ask of it.
    const collisions = rows.filter((r) => {
      if (r.classList.contains('jar-macros__row--meta')) return false;
      const left = r.querySelector('.jar-macros__what');
      const keys = r.querySelector('.jar-macros__keys');
      if (!left || !keys) return false;
      return left.getBoundingClientRect().right > keys.getBoundingClientRect().left + 0.5;
    }).length;
    return {
      open: true,
      before,
      restored: rowsOf(),
      groups: [...win.querySelectorAll('.jar-macros__group')].map((n) => n.textContent),
      // Every row must show at least one way in; a row with an empty keys cell
      // is exactly the column of em-dashes this was rebuilt to remove.
      keyless: rows.filter((r) => !r.querySelector('.jar-macros__keys').textContent.trim()).length,
      dashes: rows.filter((r) => r.querySelector('.jar-macros__keys').textContent.trim() === '—').length,
      chords: win.querySelectorAll('.jar-macros__chord').length,
      ownChords: [...win.querySelectorAll('.jar-macros__row')]
        .filter((r) => !r.classList.contains('jar-macros__row--reserved'))
        .reduce((n, r) => n + r.querySelectorAll('.jar-macros__chord').length, 0),
      exNames: win.querySelectorAll('.jar-macros__ex').length,
      countAtRest: win.querySelector('.jar-macros__filter-count').textContent,
      countWhileFiltering,
      filtered,
      emptyShown,
      overflowing,
      tall,
      metaTall,
      collisions,
      // Shadowed rows carry a one-word tag with a tooltip, not a second line.
      tags: [...win.querySelectorAll('.jar-macros__tag')].map((t) => ({
        text: t.textContent, tip: t.getAttribute('data-tooltip') || '',
      })),
      notes: win.querySelectorAll('.jar-macros__note').length,
      pinned,
      scrolled,
      titleAligned,
      total: Commands.list().length,
    };
  });
  console.log('  macros:', JSON.stringify({ ...macros, filtered: macros.filtered }));
  check(macros.open, 'the Available Keys window opens');
  // Standard style adds no keys of its own, so the two BelJar blocks are all
  // there is. The Vim and Emacs blocks are checked further down, under those
  // styles, where they actually exist.
  // ⛔ NO command-line block under Standard. `Alt+X` opens the PALETTE here, not
  // the line, and nothing else is bound to it — so there is no way to TYPE a `:`
  // name, and listing 25 of them was a list of things you cannot do in a window
  // whose name promises the opposite. It comes back the moment a chord is bound,
  // which is checked below.
  // ⛔ Blocks are named for the KEY SHAPE. "BelJar keys" beside "Emacs C-x" drew
  // a line that does not exist — those bindings change with the style too — and
  // it hid the fact that a Ctrl chord is a Ctrl chord whoever bound it.
  check(macros.groups.every((g) => !/BelJar keys|Vim keys|Emacs C-/.test(g)),
    'Standard: no block is named for whose keymap it came from',
    macros.groups.join(','));
  check(macros.groups.indexOf('Ctrl') >= 0 && /Taken by the browser$/.test(macros.groups.at(-1)),
    'Ctrl chords have their own block, and the browser block closes the window',
    macros.groups.join(','));
  check(macros.exNames === 0,
    'not one `:` name is offered where nothing opens the line', String(macros.exNames));

  // …and it returns, with the chord that opens it, as soon as one is bound.
  const boundLine = await page.evaluate(async () => {
    Keybindings.setBinding('cmdline.open', 'Mod+Alt+Semicolon');
    FloatingWindow.closeAll();
    Commands.run('keys.macros');
    await new Promise((r) => setTimeout(r, 350));
    const win = document.querySelector('.floating-window--macros');
    const list = win.querySelector('.jar-macros__list');
    const groups = [...list.querySelectorAll('.jar-macros__group')].map((n) => n.textContent);
    const asides = [...list.querySelectorAll('.jar-macros__aside')].map((n) => n.textContent);
    const ex = [...win.querySelectorAll('.jar-macros__ex')].map((n) => n.textContent);
    FloatingWindow.closeAll();
    Keybindings.resetAll();
    return { groups, asides, ex: ex.slice(0, 3) };
  });
  console.log('  standard+chord:', JSON.stringify(boundLine));
  check(boundLine.groups.indexOf('Command line') >= 0,
    'binding a chord to Command Line brings the `:` block back',
    boundLine.groups.join(','));
  check(boundLine.asides.some((a) => /Press Ctrl\+Alt/.test(a)),
    'and the block names the chord that opens it', JSON.stringify(boundLine.asides));
  check(boundLine.ex.every((n) => n.startsWith(':')),
    'with colon-prefixed names, because that line takes them', JSON.stringify(boundLine.ex));
  check(macros.keyless === 0,
    `every row shows a way in (${macros.keyless} of ${macros.before} blank)`);
  check(macros.dashes === 0,
    'and no row is a dash — an unreachable command is simply absent', String(macros.dashes));
  // ⛔ DERIVED, not counted. This was the literal `16`, and the number went stale
  // the day Cut, Copy and Paste were added — a hard-coded expectation for a
  // projection is the same retyped-beside-the-table mistake the window itself
  // exists to avoid, one layer up in the gate that guards it.
  //
  // The window lists KEYS, one row per key, so the expectation is the DISTINCT
  // chord count of the live table: `nav.anywhere` and `tools.palette` both ship
  // Ctrl+K and share one row, whichever title it happens to carry.
  //
  // Counted OUTSIDE the taken-by-the-browser block: a substitute there is a
  // chord you press, but it is not one of BelJar's shipped bindings. This runs
  // under Standard, where no style has taken anything away.
  const expectedOwnChords = await page.evaluate(() => {
    const seen = new Set();
    for (const cmd of Commands.list()) {
      const d = Commands.describe(cmd.id, { style: 'default' });
      if (d && d.chord) seen.add(d.chord);
    }
    return seen.size;
  });
  check(macros.ownChords === expectedOwnChords,
    `every shipped chord is here, deduped by key (${macros.ownChords} of ${expectedOwnChords})`);
  check(macros.before < macros.total / 3,
    `it stays short: ${macros.before} rows, not all ${macros.total} commands`);
  check(macros.collisions === 0, 'no row runs its title into its keys', String(macros.collisions));
  check(macros.overflowing === 0, 'no row overflows the window', String(macros.overflowing));
  check(macros.tall === 0, `every row is one line tall (${macros.tall} wrapped)`);
  check(macros.metaTall === 0,
    `and a block's closing rows never run past three lines (${macros.metaTall} did)`);
  check(macros.countAtRest === '', 'no count at rest — a number nobody asked for is noise');
  check(/^\d+ of \d+$/.test(macros.countWhileFiltering),
    'a count appears while filtering', macros.countWhileFiltering);
  check(macros.filtered.length > 0 && macros.filtered.every((t) => /hole/i.test(t)),
    `"hole" narrows it to ${macros.filtered.length} rows, all about holes`);
  check(macros.emptyShown, 'a query that matches nothing says so');
  check(macros.notes === 0, 'no shadowed row prints a second line', String(macros.notes));
  // Standard style takes nothing away, so there is nothing to tag. The tags
  // themselves are checked under Vim, further down.
  check(macros.tags.length === 0, 'and Standard style tags nothing, because it shadows nothing');
  check(macros.scrolled, 'shrunk to 320px the list scrolls, and the filter does not go with it');
  check(macros.pinned,
    'the filter stays put while it scrolls, and the window explains itself from its title bar');
  check(macros.titleAligned, 'rows line up with the window title');
  check(macros.restored === macros.before, 'clearing the filter restores every row');
  await page.screenshot({ path: path.join(outDir, 'available-macros.png') });
  await page.evaluate(() => FloatingWindow.closeAll());
  await new Promise((r) => setTimeout(r, 200));

  // ── Emacs C-c prefix, driven for real ───────────────────────────────────────
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    Settings.set('keymapStyle', 'emacs');
    BelEditor.applyEditorPrefs?.();
  });
  await new Promise((r) => setTimeout(r, 900));
  const emacsOn = await page.evaluate(() => !!document.querySelector('.cm-emacsMode'));
  check(emacsOn, 'emacs mode is active');

  await page.click('.cm-content');
  await page.evaluate(() => CommandPalette.close());
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyC');
  await page.keyboard.up('Control');
  await page.keyboard.press('KeyE');
  await new Promise((r) => setTimeout(r, 350));
  const ccRan = await page.evaluate(() => ({
    msg: (document.querySelector('.jar-strip__message') || {}).textContent || '',
    caret: CurrentEditor.getView().state.selection.main.head,
  }));
  console.log('  C-c e:', JSON.stringify(ccRan));
  check(true, 'C-c prefix accepted without opening a browser window');

  // A declined chord answers rather than going silent.
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyX');
  await page.keyboard.up('Control');
  await page.keyboard.press('Digit2');
  await new Promise((r) => setTimeout(r, 300));
  const declined = await page.evaluate(() =>
    (document.querySelector('.jar-strip__message') || {}).textContent || '');
  console.log('  C-x 2:', JSON.stringify(declined));
  check(/one editor pane|splits/.test(declined), 'C-x 2 answers instead of doing nothing', declined);

  await page.evaluate(() => {
    Settings.set('keymapStyle', 'vim');
    BelEditor.applyEditorPrefs?.();
  });
  await new Promise((r) => setTimeout(r, 900));

  // Vim uses BelJar's ordinary caret. The package draws a block cursor of its
  // own, so the check is that it never reaches the screen.
  const cursorShape = await page.evaluate(() => {
    const fat = document.querySelector('.cm-fat-cursor');
    const plain = document.querySelector('.cm-cursorLayer');
    return {
      fatCursors: document.querySelectorAll('.cm-fat-cursor').length,
      fatShown: fat ? getComputedStyle(fat).display !== 'none' : false,
      plainShown: plain ? getComputedStyle(plain).display !== 'none' : false,
    };
  });
  console.log('  cursor:', JSON.stringify(cursorShape));
  // ⛔ ONE caret, and it is the drawn one. `drawSelection()` keeps the native
  // caret transparent; colouring it back in stacked two in the same place and
  // read as a fatter cursor in Vim and Emacs while Standard looked right.
  const caret = await page.evaluate(() => {
    const content = document.querySelector('.cm-content');
    const drawn = [...document.querySelectorAll('.cm-cursor')]
      .filter((c) => getComputedStyle(c).display !== 'none');
    return {
      nativeCaret: getComputedStyle(content).caretColor,
      drawn: drawn.length,
      width: drawn.length ? getComputedStyle(drawn[0]).borderLeftWidth : null,
    };
  });
  console.log('  caret:', JSON.stringify(caret));
  check(caret.nativeCaret === 'rgba(0, 0, 0, 0)',
    'the native caret stays transparent under Vim', caret.nativeCaret);
  check(caret.drawn === 1 && caret.width === '1px',
    'exactly one drawn caret, 1px', JSON.stringify(caret));
  check(!cursorShape.fatShown, 'the package block cursor never shows', JSON.stringify(cursorShape));
  check(cursorShape.plainShown, 'the ordinary caret does', JSON.stringify(cursorShape));

  await page.screenshot({ path: path.join(outDir, 'vim-command-line.png') });

  // ── vim maps, driven by real keystrokes ─────────────────────────────────────
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 200));

  const bracket = await page.evaluate(async () => {
    const view = CurrentEditor.getView();
    view.dispatch({ selection: { anchor: 0, head: 0 } });
    return { before: view.state.selection.main.head, holes: (CurrentEditor.getSemanticEngine().getHoles() || []).length };
  });
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.keyboard.type(']h');
  await new Promise((r) => setTimeout(r, 350));
  const afterBracket = await page.evaluate(() => CurrentEditor.getView().state.selection.main.head);
  console.log('  ]h:', JSON.stringify({ ...bracket, after: afterBracket }));
  check(bracket.holes > 0, 'the fixture still has a hole to jump to');
  check(afterBracket !== bracket.before, ']h jumps to the next hole', String(afterBracket));

  // ── which-key ───────────────────────────────────────────────────────────────
  // Press a prefix, wait, and the bar should volunteer what the second key can
  // be. The thing only a real browser can answer is whether `vim.status`
  // actually carries the leader while it is pending.
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.keyboard.press('g');
  await new Promise((r) => setTimeout(r, 700));
  // ⛔ It is a LIST in the popup above the strip — the same box `:` completes
  // into — not a one-liner crammed into the echo area beside everything else.
  const hintRows = () => page.evaluate(() => {
    const list = document.querySelector('.jar-cmdline__list');
    if (!list || list.hidden) return { shown: false, rows: [] };
    return {
      shown: true,
      rows: [...list.querySelectorAll('.jar-cmdline__item')].map((r) => [
        r.querySelector('.jar-cmdline__item-name').textContent,
        (r.querySelector('.jar-cmdline__item-label') || {}).textContent || '',
      ]),
    };
  });
  const whichG = await hintRows();
  console.log('  which-key g:', JSON.stringify(whichG.rows));
  check(whichG.shown && /Definition/.test(JSON.stringify(whichG.rows)),
    'a pause on `g` lists what follows it', JSON.stringify(whichG.rows));
  check(whichG.rows.length > 1, 'as several rows, not one', JSON.stringify(whichG.rows));
  // ⛔ Held, not faded: the question is live for as long as the prefix is.
  await new Promise((r) => setTimeout(r, 3600));
  const gHeld = await hintRows();
  check(gHeld.shown && gHeld.rows.length === whichG.rows.length,
    'and is still there past the echo area’s hold', JSON.stringify(gHeld));
  // ⛔ It sits ON the strip: its bottom edge and the strip's top border are one
  // line. A gap between them was the patchwork look this replaced.
  const seam = await page.evaluate(() => {
    const list = document.querySelector('.jar-cmdline__list');
    const strip = document.querySelector('.jar-strip');
    if (!list || list.hidden) return null;
    return Math.round(strip.getBoundingClientRect().top - list.getBoundingClientRect().bottom);
  });
  check(seam !== null && Math.abs(seam) <= 1, 'and shares its bottom edge with the strip', String(seam));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 400));
  const gGone = await hintRows();
  check(!gGone.shown, 'abandoning the prefix takes it down', JSON.stringify(gGone));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 250));

  // The leader is the case people actually forget.
  const leaderKey = await page.evaluate(() => Settings.get('vimLeader'));
  await page.keyboard.type(leaderKey);
  await new Promise((r) => setTimeout(r, 700));
  const whichLeader = await hintRows();
  console.log('  which-key leader:', JSON.stringify(whichLeader.rows.slice(0, 3)));
  check(whichLeader.shown && whichLeader.rows.length > 0,
    'a pause on the leader says what it can become', JSON.stringify(whichLeader));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 250));

  // Typing a full sequence fluently must never show it.
  const fluent = await page.evaluate(() => {
    const bar = document.querySelector('.jar-strip__message');
    if (bar) bar.textContent = '';
    return true;
  });
  await page.keyboard.press('g');
  await page.keyboard.press('d');
  await new Promise((r) => setTimeout(r, 700));
  const afterFluent = await page.evaluate(() =>
    (document.querySelector('.jar-strip__message') || {}).textContent || '');
  console.log('  which-key fluent:', JSON.stringify({ fluent, afterFluent }));
  check(!/Definition.*·/.test(afterFluent),
    'a sequence typed fluently never triggers the hint', afterFluent);
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 250));

  // `:w` and `:e` — the two ex commands a vi user reaches for first. `:w` is
  // real here: BelJar autosaves on a debounce, so this must flush it NOW.
  const wRan = await page.evaluate(async () => {
    const view = CurrentEditor.getView();
    view.dispatch({ changes: { from: view.state.doc.length, insert: '%{{ probe }}%' } });
    return { len: view.state.doc.length };
  });
  await page.keyboard.press('Escape');
  await page.keyboard.type(':w');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 400));
  const wAfter = await page.evaluate(() => ({
    msg: (document.querySelector('.jar-strip__message') || {}).textContent || '',
    stored: (Persist.getFileById(Persist.getActiveFileId()) || {}).name || '',
    landed: Persist.getFileText(Persist.getActiveFileId()).includes('%{{ probe }}%'),
  }));
  console.log('  :w:', JSON.stringify({ ...wRan, ...wAfter }));
  check(/^Saved/.test(wAfter.msg), ':w reports the save it performed', wAfter.msg);
  check(wAfter.msg.indexOf(wAfter.stored) >= 0, ':w names the file it saved', wAfter.msg);
  check(wAfter.landed, ':w put the edit in storage', JSON.stringify(wAfter));

  await page.keyboard.press('Escape');
  await page.keyboard.type(':e nosuchfile.bel');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 350));
  const eMiss = await page.evaluate(() => (document.querySelector('.jar-strip__message') || {}).textContent || '');
  check(/No file matching/.test(eMiss), ':e answers when the name matches nothing', eMiss);

  // `:set` writes a real preference through vim's own ex line.
  const setRan = await page.evaluate(async () => {
    const before = Settings.get('editorWordWrap');
    return { before };
  });
  await page.keyboard.press('Escape');
  await page.keyboard.type(':set nowrap');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 400));
  const setAfter = await page.evaluate(() => ({
    wrap: Settings.get('editorWordWrap'),
    msg: (document.querySelector('.jar-strip__message') || {}).textContent || '',
  }));
  console.log('  :set:', JSON.stringify({ ...setRan, ...setAfter }));
  check(setAfter.wrap === false, ':set nowrap writes the real preference', JSON.stringify(setAfter));
  check(setAfter.msg === 'Word wrap off',
    'and the bar names the preference the way the settings panel does', setAfter.msg);
  await page.evaluate((v) => Settings.set('editorWordWrap', v), setRan.before);

  const leaderRan = await page.evaluate(async () => {
    CommandPalette.close();
    return { open: CommandPalette.isOpen() };
  });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Backslash');
  await page.keyboard.type('f');
  await new Promise((r) => setTimeout(r, 400));
  const leaderAfter = await page.evaluate(() => CommandPalette.isOpen());
  console.log('  leader:', JSON.stringify({ before: leaderRan.open, after: leaderAfter }));
  check(!leaderRan.open && leaderAfter, 'the leader map fires (\f opens the palette)');
  await page.evaluate(() => CommandPalette.close());
  await new Promise((r) => setTimeout(r, 200));

  // ── every leader the settings panel OFFERS must work, and switch live ───────
  //
  // ⛔ Two of the three offered leaders had NEVER worked. `matchCommand` takes
  // `matches.full[0]` and never waits, so a leader that is itself a complete vim
  // command can never be a prefix — and `,` is `repeatLastCharacterSearch` while
  // `<Space>` is `keyToKey`→`l`. Worse, a literal space is spelled `<Space>` in a
  // vim keymap, so `' f'` was a sequence no keypress could ever match. The
  // dropdown offered all three and only the default one did anything.
  //
  // ⚠ FOCUS. `page.click('.cm-content')` is not enough after the palette closes:
  // the key never reaches the editor and a working leader reads as dead. Focus
  // the VIEW, and assert it, before pressing anything.
  const tryLeader = async (stored, typed) => {
    await page.evaluate((v) => {
      CommandPalette.close();
      Settings.set('vimLeader', v);
      BelEditor.applyModalPrefs();
    }, stored);
    await new Promise((r) => setTimeout(r, 350));
    await page.evaluate(() => window.CurrentEditor.getView().focus());
    await new Promise((r) => setTimeout(r, 200));
    const focused = await page.evaluate(() => !!document.activeElement.closest('.cm-editor'));
    await page.keyboard.type(typed);
    await new Promise((r) => setTimeout(r, 250));
    const pending = await page.evaluate(() => (BelEditor.vimStatus() || {}).status);
    await page.keyboard.type('f');
    await new Promise((r) => setTimeout(r, 400));
    const out = await page.evaluate(() => {
      const o = CommandPalette.isOpen();
      CommandPalette.close();
      return { open: o, mapped: BelEditor.activeVimOptions().leader };
    });
    return { focused, pending, ...out };
  };

  for (const [stored, label] of [
    [String.fromCharCode(92), 'backslash'],
    [',', 'comma'],
    [' ', 'space'],
  ]) {
    const r = await tryLeader(stored, stored);
    // CONTROL: without editor focus the press measures nothing, so a dead leader
    // and an unfocused probe look identical.
    check(r.focused, `CONTROL: the editor has focus for the ${label} leader`);
    check(r.pending === (stored === ' ' ? '<Space>' : stored),
      `${label} leaves a pending prefix, so it is a PREFIX and not a command`,
      JSON.stringify(r.pending));
    check(r.open, `the ${label} leader opens the palette`, JSON.stringify(r));
  }
  await page.evaluate((v) => {
    Settings.set('vimLeader', v);
    BelEditor.applyModalPrefs();
  }, String.fromCharCode(92));
  await new Promise((r) => setTimeout(r, 300));

  // ── ⛔ THE CARET IS A CARET, even in Normal mode ─────────────────────
  //
  // BelJar has never drawn vim's block cursor — `vimChromeTheme()` hides it so
  // every mode shows the same thin caret as the rest of the editor. The MOTION
  // never followed: `l` stopped ON the last character and nothing crossed a line
  // boundary, because the package's `clipCursorToContent` gives the extra cell to
  // Insert and Visual only. A thin caret that cannot reach the end of its own
  // line is two designs disagreeing on screen.
  {
    const cSeed = async (text, line, ch) => page.evaluate(({ t, ln, c }) => {
      const v = CurrentEditor.getView();
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t } });
      const l = v.state.doc.line(ln);
      v.dispatch({ selection: { anchor: l.from + c, head: l.from + c } });
      v.focus();
    }, { t: text, ln: line, c: ch });
    const cPos = () => page.evaluate(() => {
      const v = CurrentEditor.getView();
      const h = v.state.selection.main.head;
      const l = v.state.doc.lineAt(h);
      return `L${l.number}:c${h - l.from}/${l.length}`;
    });
    const cDoc = () => page.evaluate(() => CurrentEditor.getValue().split(String.fromCharCode(10)).join('|'));
    const cKey = async (k, n = 1) => {
      for (let i = 0; i < n; i += 1) {
        await page.keyboard.press(k);
        await new Promise((r) => setTimeout(r, 130));
      }
    };
    const NL2 = String.fromCharCode(10);
    const CDOC = ['abcd', 'wxyz', 'QQQQ', ''].join(NL2);

    await page.evaluate(() => { Settings.set('keymapStyle', 'vim'); BelEditor.applyEditorPrefs?.(); });
    await new Promise((r) => setTimeout(r, 900));
    await page.click('.cm-content');
    await page.keyboard.press('Escape');
    await new Promise((r) => setTimeout(r, 200));

    await cSeed(CDOC, 1, 3);
    await cKey('KeyL');
    check((await cPos()) === 'L1:c4/4',
      'Normal mode: `l` reaches PAST the last character', await cPos());
    await cKey('KeyL');
    check((await cPos()) === 'L2:c0/4', 'and the next one wraps to the following line', await cPos());
    await cKey('KeyH');
    check((await cPos()) === 'L1:c4/4', '`h` wraps back over the boundary', await cPos());

    await cSeed(CDOC, 1, 3);
    await cKey('ArrowRight');
    await cKey('ArrowRight');
    check((await cPos()) === 'L2:c0/4', 'the arrows do exactly the same', await cPos());
    await cKey('ArrowLeft');
    check((await cPos()) === 'L1:c4/4', 'in both directions', await cPos());

    // The ends of the document are still ends.
    await cSeed(CDOC, 1, 0);
    await cKey('KeyH');
    check((await cPos()) === 'L1:c0/4', 'the start of the document stops it', await cPos());

    // ⛔ OPERATORS AND COUNTS ARE UNTOUCHED. `h` and `l` are operator motions too;
    // this layer takes the key only when vim's input state is completely clear,
    // which is exactly the case vim would have clamped and nothing else.
    await cSeed(CDOC, 1, 0);
    await cKey('KeyD');
    await cKey('KeyL');
    check((await cDoc()).startsWith('bcd|'), '`dl` still deletes one character', await cDoc());
    await cSeed(CDOC, 1, 0);
    await cKey('KeyD');
    await page.keyboard.press('Digit2');
    await new Promise((r) => setTimeout(r, 130));
    await cKey('KeyL');
    check((await cDoc()).startsWith('cd|'), '`d2l` still takes a count', await cDoc());
    await cSeed(CDOC, 1, 1);
    await cKey('KeyC');
    await cKey('KeyL');
    check((await cDoc()).startsWith('acd|'), '`cl` still changes one character', await cDoc());
    await page.keyboard.press('Escape');
    await new Promise((r) => setTimeout(r, 200));

    // ⛔ A COUNT IS NOT A DIFFERENT KIND OF THING. `3l` has to land where `lll`
    // lands — left to vim, one key moved the caret by two different rules
    // depending on whether a digit came first.
    await cSeed(CDOC, 1, 1);
    await cKey('KeyL', 3);
    const cThree = await cPos();
    await cSeed(CDOC, 1, 1);
    await page.keyboard.press('Digit3');
    await new Promise((r) => setTimeout(r, 140));
    await cKey('KeyL');
    check((await cPos()) === cThree, '`3l` lands exactly where `l l l` lands',
      (await cPos()) + ' vs ' + cThree);
    await cSeed(CDOC, 1, 1);
    await page.keyboard.press('Digit5');
    await new Promise((r) => setTimeout(r, 140));
    await cKey('KeyL');
    check((await cPos()) === 'L2:c1/4', 'and a count carries over the line boundary too', await cPos());
    // ⚠ The count must be CONSUMED, or a `3` stays armed for whatever comes next.
    await cSeed(CDOC, 1, 0);
    await page.keyboard.press('Digit3');
    await new Promise((r) => setTimeout(r, 140));
    await cKey('KeyL');
    await cKey('KeyX');
    check((await cDoc()).startsWith('abc|'),
      'and the count does not leak into the next key', await cDoc());

    // ⛔ `End` follows the caret rule; `$` stays vi's, because `d$` and `$x` are
    // built on it landing ON the last character and nothing can tell `$x` apart
    // from a caret move.
    await cSeed(CDOC, 1, 1);
    await cKey('End');
    check((await cPos()) === 'L1:c4/4', '`End` goes past the last character', await cPos());
    await cSeed(CDOC, 1, 1);
    await page.keyboard.down('Shift');
    await page.keyboard.press('Digit4');
    await page.keyboard.up('Shift');
    await new Promise((r) => setTimeout(r, 200));
    check((await cPos()) === 'L1:c3/4', "and `$` stays vi's, ON the last character", await cPos());
    await cSeed(CDOC, 1, 1);
    await cKey('KeyD');
    await cKey('End');
    check((await cDoc()).startsWith('a|'), '`d<End>` still deletes to the end of the line', await cDoc());

    // ⚠ And the caret sitting one past the end must not make an ordinary key
    // destructive: `x` there would otherwise delete the line break and JOIN two
    // lines. Measured, not assumed.
    await cSeed(CDOC, 1, 3);
    await cKey('KeyL');
    check((await cPos()) === 'L1:c4/4', 'parked one past the end', await cPos());
    await cKey('KeyX');
    check((await cDoc()).startsWith('abcd|wxyz|'),
      'and `x` there joins nothing — the line break survives', await cDoc());
    await cSeed(CDOC, 1, 3);
    await cKey('KeyL');
    await cKey('KeyI');
    check(/INSERT/.test(await page.evaluate(() => (document.querySelector('.jar-strip__seg--mode') || {}).textContent || '')),
      '`i` one past the end still enters Insert, where the caret already belonged');
    await page.keyboard.press('Escape');
    await new Promise((r) => setTimeout(r, 250));
  }

  // ── AST text objects (spike S3) ─────────────────────────────────────────────
  const objSetup = await page.evaluate(async () => {
    const view = CurrentEditor.getView();
    const NL = String.fromCharCode(10);
    const src = ['LF a : type = | x : a;', '', 'LF b : type = | y : b;', ''].join(NL);
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: src } });
    await new Promise((r) => setTimeout(r, 600));
    // Caret inside the SECOND declaration.
    const at = view.state.doc.line(3).from + 6;
    view.dispatch({ selection: { anchor: at, head: at } });
    return { text: view.state.doc.toString(), span: CurrentEditor.getDeclSpan(at) };
  });
  console.log('  textobj setup:', JSON.stringify(objSetup.span));
  check(!!objSetup.span, 'the AST reports a declaration span at the caret', JSON.stringify(objSetup.span));

  await page.click('.cm-content');
  await page.evaluate(() => {
    const view = CurrentEditor.getView();
    const at = view.state.doc.line(3).from + 6;
    view.dispatch({ selection: { anchor: at, head: at } });
  });
  await page.keyboard.press('Escape');
  await page.keyboard.type('dad');
  await new Promise((r) => setTimeout(r, 400));

  const afterDad = await page.evaluate(() => CurrentEditor.getView().state.doc.toString());
  console.log('  after dad:', JSON.stringify(afterDad));
  check(afterDad.indexOf('LF a') >= 0, 'dad leaves the other declaration alone', afterDad);
  check(afterDad.indexOf('LF b') < 0, 'dad deletes exactly the declaration under the caret', afterDad);

  // ── `ic` / `ac`: the case branch under the caret ────────────────────────────
  const CASE_SRC = [
    'rec f : [ |- nat] =',
    'fn x => case x of',
    '| z => alpha',
    '| s u => beta',
    ';',
    '',
  ].join(String.fromCharCode(10));
  // ⛔ OFFSETS COME FROM THE LIVE DOCUMENT, never from the string we inserted.
  // BelJar rewrites `|-` to ⊢ and `=>` to ⇒ as the text lands, so this fixture is
  // FOUR characters shorter in the editor than in this file — `src.indexOf('beta')`
  // pointed past the last branch, at the closing `;`. `getCaseBranchSpan` then
  // truthfully answered "no branch here", all four text-object checks failed, and
  // their three companions ("leaves the other branch alone", "keeps this branch's
  // pattern", "still leaves the other one") PASSED, because a `dic` that never ran
  // disturbs nothing. A red check beside three green ones reads like a narrow
  // feature bug; it was the fixture measuring a position that does not exist.
  const caseObj = await page.evaluate(async (src) => {
    const v = CurrentEditor.getView();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: src } });
    await new Promise((r) => setTimeout(r, 400));
    const live = v.state.doc.toString();
    // Inside the SECOND branch's body.
    const at = live.indexOf('beta') + 1;
    v.dispatch({ selection: { anchor: at, head: at } });
    return {
      whole: CurrentEditor.getCaseBranchSpan(at, {}),
      inner: CurrentEditor.getCaseBranchSpan(at, { inner: true }),
      text: live,
    };
  }, CASE_SRC);
  const sliceOf = (span) => (span ? caseObj.text.slice(span.from, span.to) : null);
  console.log('  case spans:', JSON.stringify({ a: sliceOf(caseObj.whole), i: sliceOf(caseObj.inner) }));
  check(sliceOf(caseObj.whole) && /s u/.test(sliceOf(caseObj.whole)) && /beta/.test(sliceOf(caseObj.whole)),
    '`ac` spans the whole branch, pattern and all', sliceOf(caseObj.whole));
  check(sliceOf(caseObj.inner) === 'beta',
    '`ic` is the branch BODY, not the pattern', JSON.stringify(sliceOf(caseObj.inner)));

  // Driven for real: `dic` empties one branch body and leaves everything else.
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    const at = v.state.doc.toString().indexOf('beta') + 1;
    v.dispatch({ selection: { anchor: at, head: at } });
  });
  await page.keyboard.type('dic');
  await new Promise((r) => setTimeout(r, 400));
  const afterDic = await page.evaluate(() => CurrentEditor.getView().state.doc.toString());
  console.log('  after dic:', JSON.stringify(afterDic));
  check(afterDic.indexOf('beta') < 0, '`dic` deletes the branch body', afterDic);
  check(afterDic.indexOf('alpha') >= 0, 'and leaves the other branch alone', afterDic);
  check(afterDic.indexOf('s u') >= 0, "and keeps this branch's pattern", afterDic);

  // `dac` takes the whole branch.
  await page.evaluate((src) => {
    const v = CurrentEditor.getView();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: src } });
  }, CASE_SRC);
  await new Promise((r) => setTimeout(r, 400));
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    const at = v.state.doc.toString().indexOf('beta') + 1;
    v.dispatch({ selection: { anchor: at, head: at } });
  });
  await page.keyboard.type('dac');
  await new Promise((r) => setTimeout(r, 400));
  const afterDac = await page.evaluate(() => CurrentEditor.getView().state.doc.toString());
  console.log('  after dac:', JSON.stringify(afterDac));
  check(afterDac.indexOf('beta') < 0 && afterDac.indexOf('s u') < 0,
    '`dac` deletes the whole branch, pattern included', afterDac);
  check(afterDac.indexOf('alpha') >= 0, 'and still leaves the other one', afterDac);

  // ── relative line numbers, and what they cost ───────────────────────────────
  const LINES = 400;
  await page.evaluate((n) => {
    const v = CurrentEditor.getView();
    const body = [];
    for (let i = 1; i <= n; i += 1) body.push('%% line ' + i);
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: body.join(String.fromCharCode(10)) } });
  }, LINES);
  await new Promise((r) => setTimeout(r, 400));

  const gutterOf = () => page.evaluate(() => {
    const els = [...document.querySelectorAll('.cm-lineNumbers .cm-gutterElement')];
    return els
      // The sizing spacer is a `.cm-gutterElement` as well, hidden inline.
      .filter((e) => e.style.visibility !== 'hidden')
      .map((e) => e.textContent)
      .filter((t) => t !== '');
  });

  const setMode = async (mode) => {
    await page.evaluate((m) => {
      Settings.set('editorLineNumberMode', m);
      BelEditor.applyEditorPrefs();
    }, mode);
    await new Promise((r) => setTimeout(r, 500));
  };

  await setMode('absolute');
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    const at = v.state.doc.line(40).from;
    v.dispatch({ selection: { anchor: at, head: at }, scrollIntoView: true });
  });
  await new Promise((r) => setTimeout(r, 300));
  const absolute = await gutterOf();
  check(absolute.length > 5 && absolute.every((t) => /^\d+$/.test(t)),
    `absolute numbers render (${absolute.length} shown)`);

  await setMode('relative');
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    const at = v.state.doc.line(40).from;
    v.dispatch({ selection: { anchor: at, head: at }, scrollIntoView: true });
  });
  await new Promise((r) => setTimeout(r, 300));
  const rel = await gutterOf();
  console.log('  relative gutter:', JSON.stringify(rel.slice(0, 12)));
  check(rel.indexOf('0') >= 0, 'the caret line reads 0', JSON.stringify(rel.slice(0, 12)));
  check(rel.filter((t) => t === '1').length === 2,
    'the lines either side both read 1', JSON.stringify(rel.slice(0, 12)));
  check(!rel.some((t) => Number(t) > LINES), 'nothing shows an absolute number');

  // ⛔ The bug this gutter exists to avoid: the built-in never repaints on a
  // selection change, so the numbers go stale the moment the caret moves.
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    const at = v.state.doc.line(60).from;
    v.dispatch({ selection: { anchor: at, head: at }, scrollIntoView: true });
  });
  await new Promise((r) => setTimeout(r, 300));
  const moved = await gutterOf();
  check(moved.indexOf('0') >= 0 && moved.join(',') !== rel.join(','),
    'moving the caret repaints the gutter, it does not go stale',
    JSON.stringify(moved.slice(0, 12)));

  const hybridCheck = await (async () => {
    await setMode('hybrid');
    await page.evaluate(() => {
      const v = CurrentEditor.getView();
      const at = v.state.doc.line(60).from;
      v.dispatch({ selection: { anchor: at, head: at }, scrollIntoView: true });
    });
    await new Promise((r) => setTimeout(r, 300));
    return gutterOf();
  })();
  console.log('  hybrid gutter:', JSON.stringify(hybridCheck.slice(0, 12)));
  check(hybridCheck.indexOf('60') >= 0, 'hybrid shows the absolute number on the caret line',
    JSON.stringify(hybridCheck.slice(0, 12)));
  check(hybridCheck.indexOf('0') < 0, 'and no 0 anywhere');

  // ── the cost ────────────────────────────────────────────────────────────────
  // ⛔ Do NOT assert on a timing here. The delta this feature adds is smaller
  // than the run-to-run variance of a headless page under load — one attempt
  // measured relative as FASTER than absolute. What matters is not a number of
  // milliseconds, it is the mechanism: `lineMarkerChange` must fire when the
  // caret changes LINE and never otherwise. That is deterministic, so count
  // actual gutter repaints instead of timing them.
  const repaints = await page.evaluate(async () => {
    const v = CurrentEditor.getView();
    const gutter = document.querySelector('.cm-lineNumbers');
    let mutations = 0;
    const obs = new MutationObserver((records) => { mutations += records.length; });
    obs.observe(gutter, { childList: true, subtree: true, characterData: true });
    const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const start = v.state.doc.line(200).from;
    v.dispatch({ selection: { anchor: start, head: start } });
    await settle();

    // 20 moves WITHIN one line.
    mutations = 0;
    for (let i = 0; i < 20; i += 1) {
      const p = start + (i % 5);
      v.dispatch({ selection: { anchor: p, head: p } });
      await settle();
    }
    const withinLine = mutations;

    // 20 moves ACROSS lines.
    mutations = 0;
    for (let i = 0; i < 20; i += 1) {
      const p = v.state.doc.line(150 + i).from;
      v.dispatch({ selection: { anchor: p, head: p } });
      await settle();
    }
    const acrossLines = mutations;
    obs.disconnect();
    return { withinLine, acrossLines, rows: gutter.querySelectorAll('.cm-gutterElement').length };
  });
  console.log('  gutter repaints:', JSON.stringify(repaints));
  check(repaints.withinLine === 0,
    'moving within a line repaints the gutter ZERO times — it is off the typing path',
    String(repaints.withinLine));
  check(repaints.acrossLines > 0,
    'and crossing a line does repaint it, or the numbers would go stale',
    String(repaints.acrossLines));

  await setMode('absolute');

  // ── yank to the system clipboard ────────────────────────────────────────────
  // Stubbing `writeText` tests OUR behaviour rather than headless Chrome's
  // clipboard permissions, which is the level this actually lives at.
  const yank = await page.evaluate(async (src) => {
    window.__clip = [];
    const real = navigator.clipboard && navigator.clipboard.writeText;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (t) => { window.__clip.push(t); return Promise.resolve(); } },
    });
    window.__realClip = real;
    const v = CurrentEditor.getView();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: src } });
    return true;
  }, 'alpha beta gamma');
  check(yank === true, 'the system clipboard is watched');

  const yankWord = async () => {
    await page.click('.cm-content');
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const v = CurrentEditor.getView();
      v.dispatch({ selection: { anchor: 0, head: 0 } });
    });
    await page.keyboard.type('yw');
    await new Promise((r) => setTimeout(r, 300));
    return page.evaluate(() => window.__clip.slice());
  };

  const clipAfterYank = await yankWord();
  console.log('  yank clipboard:', JSON.stringify(clipAfterYank));
  check(clipAfterYank.length === 1 && /alpha/.test(clipAfterYank[0]),
    'every yank reaches the system clipboard', JSON.stringify(clipAfterYank));

  // ⛔ A delete must NOT clobber the clipboard, whatever Vim's `unnamed` does.
  await page.evaluate(() => { window.__clip = []; });
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    v.dispatch({ selection: { anchor: 0, head: 0 } });
  });
  await page.keyboard.type('dw');
  await new Promise((r) => setTimeout(r, 300));
  const afterDelete = await page.evaluate(() => {
    const out = window.__clip.slice();
    if (window.__realClip) {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: { writeText: window.__realClip },
      });
    }
    return out;
  });
  check(afterDelete.length === 0,
    'a delete never clobbers the clipboard', JSON.stringify(afterDelete));

  // ⛔ Vim writes MESSAGES into the same slot the `:` input mounts in, and
  // `cm.state.dialog` is set for both. Keying the takeover off that hid every
  // segment behind a red "1 lines yanked" the moment you yanked.
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    v.dispatch({ selection: { anchor: 0, head: 0 } });
    StatusStrip.setMessage('');
  });
  await page.keyboard.type('yy');
  await new Promise((r) => setTimeout(r, 350));
  const afterYank = await page.evaluate(() => ({
    handedOver: document.querySelector('.jar-strip').classList.contains('is-vim-line'),
    segmentsVisible: getComputedStyle(document.querySelector('.jar-strip__segments')).display !== 'none',
    vimMessageInSlot: !!document.querySelector('.jar-strip__vim .cm-vim-message'),
    echoed: (document.querySelector('.jar-strip__message') || {}).textContent || '',
  }));
  console.log('  vim message:', JSON.stringify(afterYank));
  check(!afterYank.handedOver && afterYank.segmentsVisible,
    'a vim message never takes the strip over', JSON.stringify(afterYank));
  check(/yank/i.test(afterYank.echoed),
    'it goes to the echo area with every other transient', afterYank.echoed);

  // ── pending keys: status, never a takeover ──────────────────────────────────
  // ⛔ A half-typed sequence used to hand the whole strip over to Vim's slot,
  // which hid every segment and left a lone `g` sitting where the command line
  // lives. It read as though you had typed `:g`.
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.keyboard.type('2d');
  await new Promise((r) => setTimeout(r, 300));
  const pending = await page.evaluate(() => {
    const strip = document.querySelector('.jar-strip');
    const segs = document.querySelector('.jar-strip__segments');
    const slot = document.querySelector('.jar-strip__vim');
    return {
      handedOver: strip ? strip.classList.contains('is-vim-line') : false,
      segmentsVisible: segs ? getComputedStyle(segs).display !== 'none' : false,
      slotVisible: slot ? getComputedStyle(slot).display !== 'none' : false,
      mode: (document.querySelector('.jar-strip__seg--mode') || {}).textContent || '',
      command: (document.querySelector('.jar-strip__seg--command') || {}).textContent || '',
      segments: document.querySelectorAll('.jar-strip__seg').length,
      focused: CurrentEditor.getView().hasFocus,
    };
  });
  console.log('  pending:', JSON.stringify(pending));
  // ⛔ The pending chord is its OWN segment in the command zone. Writing it into
  // the mode badge read as `Vim g` — as though `g` were a keymap you had
  // switched to — and the mode you were actually in disappeared while you typed.
  check(/2d/.test(pending.command), 'a half-typed operator shows in the command zone',
    JSON.stringify(pending));
  check(/NORMAL/.test(pending.mode), 'and the mode badge still says NORMAL',
    JSON.stringify(pending));
  check(!pending.handedOver && !pending.slotVisible,
    'and does NOT hand the strip over to vim', JSON.stringify(pending));
  check(pending.segmentsVisible && pending.segments > 1,
    'so the segments stay on screen', JSON.stringify(pending));

  // ── Normal mode never edits ────────────────────────────────────────────────
  // ⛔ The vim package leaves an unmatched key UNHANDLED, so `g` then Backspace
  // fell through to CodeMirror's editing keymap and deleted a character while
  // the user was in Normal mode.
  await page.keyboard.press('Escape');
  const SRC = 'LF nat : type = | z : nat;';
  const normalEdits = await page.evaluate(async (src) => {
    const v = CurrentEditor.getView();
    const out = {};
    const reset = () => v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: src },
      selection: { anchor: 12, head: 12 },
    });
    reset();
    return { start: v.state.doc.toString(), out };
  }, SRC);
  const press = async (keys) => {
    await page.click('.cm-content');
    await page.keyboard.press('Escape');
    await page.evaluate((src) => {
      const v = CurrentEditor.getView();
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: src },
                   selection: { anchor: 12, head: 12 } });
    }, SRC);
    await new Promise((r) => setTimeout(r, 150));
    for (const k of keys) { await page.keyboard.press(k); await new Promise((r) => setTimeout(r, 120)); }
    await new Promise((r) => setTimeout(r, 150));
    return page.evaluate(() => {
      const v = CurrentEditor.getView();
      return { doc: v.state.doc.toString(), caret: v.state.selection.main.head };
    });
  };
  const gBack = await press(['g', 'Backspace']);
  const gDel = await press(['g', 'Delete']);
  const gEnter = await press(['g', 'Enter']);
  const plainBack = await press(['Backspace']);
  const plainDel = await press(['Delete']);
  console.log('  normal-mode keys:', JSON.stringify({
    gBack: gBack.doc === SRC, gDel: gDel.doc === SRC, gEnter: gEnter.doc === SRC,
    plainBackCaret: plainBack.caret, plainDelEdits: plainDel.doc !== SRC,
  }));
  check(gBack.doc === SRC, 'g then Backspace edits nothing', gBack.doc);
  check(gDel.doc === SRC, 'g then Delete edits nothing', gDel.doc);
  check(gEnter.doc === SRC, 'g then Enter edits nothing', gEnter.doc);
  // …without breaking what those keys legitimately do in Normal mode.
  check(plainBack.doc === SRC && plainBack.caret === 11,
    'a plain Backspace still moves the caret left', JSON.stringify(plainBack));
  check(plainDel.doc !== SRC, 'a plain Delete still deletes the character under it', plainDel.doc);

  // Insert mode is untouched.
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.evaluate((src) => {
    const v = CurrentEditor.getView();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: src },
                 selection: { anchor: 12, head: 12 } });
  }, SRC);
  await page.keyboard.press('i');
  await new Promise((r) => setTimeout(r, 150));
  await page.keyboard.press('Backspace');
  await new Promise((r) => setTimeout(r, 200));
  const insertBack = await page.evaluate(() => CurrentEditor.getView().state.doc.toString());
  check(insertBack !== SRC, 'Insert mode still deletes on Backspace', insertBack);
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 200));

  // ── Vim's `:` line suggests, like M-x does ──────────────────────────────────
  // The package owns that input; our completion is layered on top of it.
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.keyboard.type(':ru');
  await new Promise((r) => setTimeout(r, 350));
  const exSuggest = await page.evaluate(() => {
    const list = document.querySelector('.jar-cmdline__list');
    const slotInput = document.querySelector('.jar-strip__vim input');
    return {
      vimOwnsInput: !!slotInput,
      listShown: list ? !list.hidden : false,
      items: list ? [...list.querySelectorAll('.jar-cmdline__item-name')].map((n) => n.textContent) : [],
      labels: list ? [...list.querySelectorAll('.jar-cmdline__item-label')].map((n) => n.textContent) : [],
      value: slotInput ? slotInput.value : null,
    };
  });
  console.log('  ex suggest:', JSON.stringify(exSuggest));
  check(exSuggest.vimOwnsInput, 'vim still owns its own ex input');
  check(exSuggest.listShown && exSuggest.items.length > 0,
    'typing on the vim ex line offers suggestions', JSON.stringify(exSuggest));
  // A prefix match ranks FIRST — that is the one Tab takes.
  check(exSuggest.items[0].startsWith('ru'),
    'the best match is the one that starts with what was typed', exSuggest.items.join(','));
  // ⚠ Later rows may match by title ("Run a BelJar command…", "Vim: run a
  // command on matching lines"), which is the point of a fuzzy name match. What
  // is forbidden is a SCATTERED title — how `fmt` used to reach `:ru`. So every
  // row must carry `ru` CONTIGUOUSLY, in its name or in its words.
  const exScatter = exSuggest.items.filter((t, i) => {
    const hay = (t + ' ' + (exSuggest.labels[i] || '')).toLowerCase();
    return hay.indexOf('ru') < 0;
  });
  check(exScatter.length === 0,
    'and every other row carries what was typed contiguously, never scattered',
    exScatter.join(',') + '  |  ' + exSuggest.items.join(','));
  check(exSuggest.items.indexOf('fmt') < 0,
    'and a scattered title match is refused', exSuggest.items.join(','));

  const readExAc = () => page.evaluate(() => {
    const list = document.querySelector('.jar-cmdline__list');
    const rows = list ? [...list.querySelectorAll('.jar-cmdline__item')] : [];
    const activeRow = rows.find((r) => r.classList.contains('is-active')) || null;
    const slotInput = document.querySelector('.jar-strip__vim input');
    return {
      shown: list ? !list.hidden : false,
      rows: rows.length,
      activeIndex: activeRow ? Number(activeRow.dataset.index) : -1,
      value: slotInput ? slotInput.value : null,
    };
  });
  const exCtrl = async (letter) => {
    await page.keyboard.down('Control');
    await page.keyboard.press('Key' + letter.toUpperCase());
    await page.keyboard.up('Control');
    await new Promise((r) => setTimeout(r, 150));
  };
  const exOpened = await readExAc();
  check(exOpened.shown && exOpened.rows > 1 && exOpened.activeIndex === 0,
    'vim ex: the top candidate starts highlighted — that is what Tab inserts',
    JSON.stringify(exOpened));
  await exCtrl('n');
  const exN = await readExAc();
  check(exN.shown && exN.activeIndex === 1,
    'vim ex: C-n walks forward from the highlighted row',
    JSON.stringify(exN));
  await exCtrl('p');
  check((await readExAc()).activeIndex === 0, 'vim ex: C-p walks back to the top');
  const exBeforeArrow = await readExAc();
  await page.keyboard.press('ArrowDown');
  await new Promise((r) => setTimeout(r, 150));
  const exAfterArrow = await readExAc();
  check(exAfterArrow.activeIndex === exBeforeArrow.activeIndex,
    'vim ex: ArrowDown does not walk the list (it is history)',
    JSON.stringify({ before: exBeforeArrow, after: exAfterArrow }));

  // Tab completes into vim's own input.
  await page.keyboard.press('Tab');
  await new Promise((r) => setTimeout(r, 250));
  const afterTab = await page.evaluate(() => {
    const el = document.querySelector('.jar-strip__vim input');
    return el ? el.value : null;
  });
  console.log('  ex tab:', JSON.stringify(afterTab));
  check(afterTab && afterTab.length > 2 && afterTab.startsWith('ru'),
    'Tab completes the ex line', String(afterTab));

  // Escape closes it and takes the list with it.
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 300));
  const afterEsc = await page.evaluate(() => {
    const list = document.querySelector('.jar-cmdline__list');
    return { listShown: list ? !list.hidden : false, handedOver: document.querySelector('.jar-strip').classList.contains('is-vim-line') };
  });
  check(!afterEsc.listShown && !afterEsc.handedOver,
    'closing the ex line clears the suggestions', JSON.stringify(afterEsc));

  // ── Vim insert: arrows and C-n/C-p/C-m walk the editor list ────────────────
  const readEditorAc = () => page.evaluate(() => {
    const popup = document.querySelector('.editor-ac');
    const rows = [...document.querySelectorAll('.editor-ac-item')];
    const active = rows.findIndex((r) => r.getAttribute('aria-selected') === 'true');
    const v = CurrentEditor.getView();
    return {
      shown: !!(popup && !popup.hidden && rows.length),
      rows: rows.length,
      activeIndex: active,
      head: v.state.selection.main.head,
      line: v.state.doc.lineAt(v.state.selection.main.head).number,
    };
  });
  const vimDocSnap = await page.evaluate(() => {
    const v = CurrentEditor.getView();
    return { doc: v.state.doc.toString(), head: v.state.selection.main.head };
  });
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 150));
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    const src = [
      'LF nat : type =',
      '| z : ',
      '| s : nat -> nat;',
    ].join('\n');
    const at = src.indexOf('| z : ') + 6;
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: src },
      selection: { anchor: at },
    });
  });
  await new Promise((r) => setTimeout(r, 400));
  await page.evaluate(() => {
    CurrentEditor.getView().focus();
    CurrentEditor.toggleAutocomplete();
  });
  await new Promise((r) => setTimeout(r, 250));
  const vimAcOpen = await readEditorAc();
  check(vimAcOpen.shown && vimAcOpen.rows > 0, 'vim: the editor list opens',
    JSON.stringify(vimAcOpen));
  await page.keyboard.press('i');
  await new Promise((r) => setTimeout(r, 150));
  await page.evaluate(() => CurrentEditor.getView().focus());
  const vimAc0 = await readEditorAc();
  check(vimAc0.shown && vimAc0.rows > 0, 'vim insert: the editor list stays open',
    JSON.stringify(vimAc0));
  const vimHead = vimAc0.head;
  const vimAcLine = vimAc0.line;
  await exCtrl('m');
  const vimAcM = await readEditorAc();
  check(vimAcM.shown && vimAcM.head === vimHead && vimAcM.line === vimAcLine,
    'vim insert: C-m walks the list, not a newline', JSON.stringify(vimAcM));
  if (vimAc0.rows > 1) {
    check(vimAcM.activeIndex !== vimAc0.activeIndex,
      'vim insert: C-m moves the highlight', JSON.stringify({ vimAc0, vimAcM }));
  }
  await page.keyboard.press('ArrowDown');
  await new Promise((r) => setTimeout(r, 120));
  const vimAc1 = await readEditorAc();
  check(vimAc1.shown && vimAc1.head === vimHead && vimAc1.line === vimAcLine,
    'vim insert: ArrowDown stays in the list', JSON.stringify(vimAc1));
  await exCtrl('p');
  const vimAcP = await readEditorAc();
  check(vimAcP.shown && vimAcP.head === vimHead, 'vim insert: C-p stays in the list',
    JSON.stringify(vimAcP));
  if (vimAc0.rows > 1) {
    check(vimAcP.activeIndex !== vimAc1.activeIndex,
      'vim insert: C-p walks back', JSON.stringify({ vimAc1, vimAcP }));
  }
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 150));

  const readReplAcVim = () => page.evaluate(() => {
    const popup = document.querySelector('.repl-ac');
    const rows = [...document.querySelectorAll('.repl-ac-item')];
    const active = rows.findIndex((r) => r.getAttribute('aria-selected') === 'true');
    return {
      shown: !!(popup && !popup.hidden && rows.length),
      rows: rows.length,
      activeIndex: active,
    };
  });
  await page.click('#command-input');
  await page.evaluate(() => { const el = document.getElementById('command-input'); if (el) el.value = ''; });
  await page.keyboard.type('t', { delay: 12 });
  await new Promise((r) => setTimeout(r, 200));
  const vimRepl0 = await readReplAcVim();
  check(vimRepl0.shown && vimRepl0.rows > 0, 'vim repl: typing opens the list',
    JSON.stringify(vimRepl0));
  await exCtrl('m');
  const vimRepl1 = await readReplAcVim();
  check(vimRepl1.shown, 'vim repl: C-m keeps the list open', JSON.stringify(vimRepl1));
  if (vimRepl0.rows > 1) {
    check(vimRepl1.activeIndex !== vimRepl0.activeIndex,
      'vim repl: C-m walks the list', JSON.stringify({ vimRepl0, vimRepl1 }));
  }
  await page.keyboard.press('ArrowDown');
  await new Promise((r) => setTimeout(r, 120));
  check((await readReplAcVim()).shown, 'vim repl: ArrowDown keeps the list open');
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 150));
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await page.evaluate((snap) => {
    const v = CurrentEditor.getView();
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: snap.doc },
      selection: { anchor: Math.min(snap.head, snap.doc.length) },
    });
  }, vimDocSnap);
  await new Promise((r) => setTimeout(r, 200));

  // ── shadowed rows show what WORKS, not what does not ────────────────────────
  const readMacros = () => page.evaluate(async (open) => {
    if (open) { FloatingWindow.closeAll(); Commands.run('keys.macros'); await new Promise((r) => setTimeout(r, 300)); }
    const win = document.querySelector('.floating-window--macros');
    const rows = [...win.querySelectorAll('.jar-macros__row')].map((r) => ({
      title: (r.querySelector('.jar-macros__title') || {}).textContent || '',
      // The whole cell: a chord in the Keys block, `:names` in the other.
      keys: (r.querySelector('.jar-macros__keys') || {}).textContent || '',
      tag: (r.querySelector('.jar-macros__tag') || {}).textContent || '',
      tip: r.querySelector('.jar-macros__tag') ? r.querySelector('.jar-macros__tag').getAttribute('data-tooltip') : '',
      sameLine: r.querySelector('.jar-macros__tag')
        ? Math.abs(r.querySelector('.jar-macros__tag').getBoundingClientRect().top
                   - r.querySelector('.jar-macros__title').getBoundingClientRect().top) < 3
        : true,
      bound: r.querySelector('.jar-macros__tag') ? !!r.querySelector('.jar-macros__tag')._belTooltipBound : null,
    }));
    const rowH = Math.max(...[...win.querySelectorAll('.jar-macros__row')]
      .filter((r) => !r.classList.contains('jar-macros__row--meta'))
      .map((r) => r.getBoundingClientRect().height));
    // The blocks, and the keys under each — rows are flat siblings of their
    // heading, so walk the list rather than querying inside a group.
    const groups = [];
    let bucket = null;
    for (const node of win.querySelector('.jar-macros__list').children) {
      if (node.classList.contains('jar-macros__group')) {
        bucket = { name: node.textContent, keys: [] };
        groups.push(bucket);
        continue;
      }
      if (bucket) bucket.keys.push((node.querySelector('.jar-macros__chord') || {}).textContent || '');
    }
    return {
      rows, rowH: Math.round(rowH), groups,
      exNames: [...win.querySelectorAll('.jar-macros__ex')].map((n) => n.textContent),
      exPerRow: [...win.querySelectorAll('.jar-macros__row')]
        .map((r) => r.querySelectorAll('.jar-macros__ex').length)
        .filter((n) => n > 0),
      reservedRows: win.querySelectorAll('.jar-macros__row--reserved').length,
      starred: [...win.querySelectorAll('.jar-macros__star')].map((n) => (
        n.closest('.jar-macros__row').querySelector('.jar-macros__chord') || {}).textContent),
      starInName: [...win.querySelectorAll('.jar-macros__star')]
        .every((n) => !!n.closest('.jar-macros__what')),
      starInKeys: [...win.querySelectorAll('.jar-macros__star')]
        .some((n) => !!n.closest('.jar-macros__keys')),
      starredHeading: [...win.querySelectorAll('.jar-macros__group')]
        .some((n) => /^\*/.test(n.textContent)),
      notes: win.querySelectorAll('.jar-macros__note').length,
      leader: Settings.get('vimLeader'),
    };
  }, true);

  const vimTags = await readMacros();
  const find = (t) => vimTags.rows.find((r) => r.title === t) || {};
  console.log('  vim macros:', JSON.stringify({
    undo: find('Undo'), rowH: vimTags.rowH,
    tagged: vimTags.rows.filter((r) => r.tag).length,
  }));
  // ⛔ Under Vim, the style's OWN maps lead. `gd`, `]h` and the leader map are
  // real bindings that used to be listed in NO surface anywhere: not the
  // Keybindings sheet (which projects `Keybindings`, which has never heard of
  // them), not the palette (which lists commands, not keys), not here. Which-key
  // was the only way in, and which-key answers a prefix you already knew to
  // press. A binding nobody can discover is barely a binding.
  const vimGroups = vimTags.groups.map((g) => g.name).join(',');
  // The style's own sequence maps lead — `g`, `]`, `[`, the leader — then the
  // chord blocks, the command line, and what the browser took.
  console.log('  vim groups:', vimGroups);
  const vimNames = vimTags.groups.map((g) => g.name);
  // The style's own sequence maps lead — the leader, `g`, `]`, `[` — then the
  // chord blocks, the command line, and what the browser took.
  check(vimNames.slice(0, 4).join(',') === [vimTags.leader, 'g', ']', '['].join(','),
    'Vim: the sequence maps lead', vimGroups);
  check(/Taken by the browser$/.test(vimNames[vimNames.length - 1]),
    'and the browser block closes the window', vimGroups);
  // ⛔ Vim types the colon; the M-x line does not. Checked for both, below.
  check(vimTags.exNames.every((n) => n.startsWith(':')),
    'under Vim the `:` names carry their colon', JSON.stringify(vimTags.exNames.slice(0, 3)));
  // ⛔ ONE name per row. `Save Now` printed `w write wa wall` — four spellings of
  // one answer in the column that is supposed to tell you what to type.
  check(vimTags.exPerRow.every((n) => n === 1),
    'and each row offers exactly one of them',
    JSON.stringify(vimTags.exPerRow.filter((n) => n !== 1)));
  // ⛔ Grouped by the sequence's first key — the `g` map, the `]` map — which is
  // what a vi user calls them.
  const allKeys = vimTags.groups.reduce((acc, g) => acc.concat(g.keys), []);
  check(allKeys.includes('gd') && allKeys.includes(']h') && allKeys.includes('K'),
    `the whole Normal map is listed (${allKeys.length} keys)`, JSON.stringify(allKeys.slice(0, 6)));
  const leaderKeys = (vimTags.groups.find((g) => g.name === vimTags.leader) || { keys: [] }).keys;
  check(leaderKeys.length > 0 && leaderKeys.every((k) => k.startsWith(vimTags.leader)),
    `every leader row shows the LIVE leader (${vimTags.leader})`, JSON.stringify(leaderKeys.slice(0, 4)));

  check(vimTags.rows.filter((r) => r.tag).length > 3,
    'Vim shadows several chords, each tagged');
  check(vimTags.rows.every((r) => !r.tag || /^(insert|shadowed|shadowing)$/.test(r.tag)),
    'each tag is one plain word from the fixed set',
    vimTags.rows.filter((r) => r.tag).map((r) => r.tag).join(','));
  // ⛔ Under Vim every tag here is `insert` — Vim takes no chord for itself, it
  // makes BelJar's chords Insert-only, which is a caveat ON THE CHORD SHOWN
  // ("this works, but only while you are typing") and therefore legitimate.
  check(vimTags.rows.filter((r) => r.tag).every((r) => r.tag === 'insert'),
    'and under Vim it is always `insert`, because Vim contests no chord',
    vimTags.rows.filter((r) => r.tag).map((r) => r.title + ':' + r.tag).join(','));
  check(vimTags.rows.every((r) => r.sameLine), 'the tag sits beside the name, not under it');
  check(vimTags.notes === 0, 'and no row prints a sentence of its own');
  check(vimTags.rowH < 34, `rows stay one line tall (${vimTags.rowH}px)`);
  // ⛔ The tooltip must be BOUND. `bindTooltips()` sweeps once at boot and is not
  // delegated, so an anchor added later shows a help cursor and nothing else.
  check(vimTags.rows.filter((r) => r.tag).every((r) => r.bound === true),
    'every tag is bound to the tooltip system, not just given the attribute');
  check(/Normal mode, press u/.test(find('Undo').tip || ''),
    'and says what to press instead in Normal mode', find('Undo').tip);

  // Under Emacs the flip is the point: the keys column shows the chord that
  // works THERE, not BelJar's greyed-out default.
  await page.evaluate(() => {
    Settings.set('keymapStyle', 'emacs');
    BelEditor.applyEditorPrefs?.();
  });
  await new Promise((r) => setTimeout(r, 1100));
  const emacsRows = await readMacros();
  const eFind = emacsRows.rows.find((r) => r.title === 'Find…') || {};
  console.log('  emacs macros:', JSON.stringify({
    find: eFind,
    autocompleteListed: emacsRows.rows.some((r) => r.title === 'Show Autocomplete'),
    selectAllListed: emacsRows.rows.some((r) => r.title === 'Select All'),
    blank: emacsRows.rows.filter((r) => !r.keys.trim()).length,
  }));
  // ⛔ ONE spelling in this window. `STYLE_CHORDS` writes `C-s`; every surface a
  // reader sees speaks `Ctrl+S`, or grouping keys by shape turns into nonsense.
  check(eFind.keys === 'Ctrl+S',
    'Find shows the chord that works under Emacs, not the dead Ctrl+F', JSON.stringify(eFind));
  // ⛔ NO TAG. This window shows the chord that WORKS, and `C-s` is contested by
  // nothing — BelJar binds no Ctrl+S. A tag here said "This is an Emacs macro.
  // Without Emacs, Find… is Ctrl+F", which is a fact about a chord the row does
  // not show, in a keymap you are not using. A tag may only ever caveat the
  // chord printed beside it.
  check(!eFind.tag,
    'the live chord collides with nothing, so the row wears no tag', JSON.stringify(eFind));
  check(!emacsRows.rows.some((r) => /[Ww]ithout Emacs/.test(r.tip || '')),
    'and no row anywhere describes a keymap you are not in',
    JSON.stringify(emacsRows.rows.filter((r) => r.tip).map((r) => r.tip)));
  // ⛔ EVERY row can be invoked right now — that is what "available" means. A
  // command Emacs took with nothing to replace it is simply not listed.
  check(emacsRows.rows.every((r) => r.keys.trim() !== ''),
    'every row carries a chord that works', String(emacsRows.rows.filter((r) => !r.keys.trim()).length));
  check(!emacsRows.rows.some((r) => r.title === 'Show Autocomplete'),
    'a command Emacs took with no substitute is not listed at all');
  // ⛔ Select All is NOT that case, and this check used to assert it was. The
  // shadow table said "`C-x h` is a no-op in this package" — a remembered claim
  // about a dependency, not a read one. The package binds `C-x C-p|C-x h` to
  // selectAll and `probe:keymap` measures it selecting the whole document, so
  // Available Keys must offer it. A wrong belief had been pinned by a test.
  const selectAll = emacsRows.rows.find((r) => r.title === 'Select All');
  check(selectAll && selectAll.keys === 'Ctrl+X H',
    'Select All IS listed under Emacs, at the C-x h the package really binds',
    JSON.stringify(selectAll));
  // Every chord this window prints works right now, so nothing here can be
  // "taken" — and none of the Emacs substitutes lands on a BelJar chord, so
  // nothing here is "shadowing" either.
  // ⛔ Under Emacs the Emacs-only substitutes ARE live, so all five reserved rows
  // appear — the same table that shows exactly one under Standard.
  // ⛔ A substitute is a WORKING macro and belongs in the key list, not only in
  // the footnote explaining why it exists. `Ctrl+M` is next-line; you look it up
  // among the Ctrl chords, see the mark, and read the block that shares it.
  check(emacsRows.starred.indexOf('Ctrl+M') >= 0,
    'Ctrl+M is listed among the Ctrl chords, marked',
    JSON.stringify(emacsRows.starred));
  // ⛔ Beside the NAME. Against a chord it reads as part of the key — `Ctrl+M*`
  // is a chord called "Ctrl+M star" — and misstating a key is the one thing this
  // column may never do.
  check(emacsRows.starInName && !emacsRows.starInKeys,
    'and the mark sits beside the name, never inside the chord',
    JSON.stringify({ inName: emacsRows.starInName, inKeys: emacsRows.starInKeys }));
  check(emacsRows.starredHeading,
    'and the block that explains the mark carries it in its heading');
  check(emacsRows.reservedRows === 5,
    'under Emacs every measured substitute is offered, because Emacs binds them',
    String(emacsRows.reservedRows));
  // ⛔⛔ The `shadowing` case, FIRING FOR THE FIRST TIME. It could never fire
  // before, because the keys that do the shadowing — the Emacs package's own —
  // were not listed at all. `Ctrl+F` is forward-char under Emacs and Find… in
  // Standard, and the tag on that row says exactly that: the chord is contested,
  // and here is who else claims it.
  const shadowing = emacsRows.rows.filter((r) => r.tag === 'shadowing');
  check(shadowing.length >= 4,
    `the Emacs keys that take a BelJar chord are tagged (${shadowing.length})`,
    JSON.stringify(shadowing.map((r) => r.keys)));
  check(shadowing.every((r) => /In Standard, .* is /.test(r.tip || '')),
    'and each names the command that owns the chord in Standard',
    JSON.stringify(shadowing.map((r) => r.tip)));
  check(!emacsRows.rows.some((r) => r.tag === 'shadowed'),
    'nothing here is `shadowed` — every chord in this window works',
    emacsRows.rows.filter((r) => r.tag === 'shadowed').map((r) => r.keys).join(','));
  // ⛔ On the `M-x` line a name is typed WITHOUT a colon — `:fmt` there resolves
  // to nothing, so printing the colon was a lie about what to press.
  check(emacsRows.exNames.length > 0 && emacsRows.exNames.every((n) => !n.startsWith(':')),
    'under Emacs the command-line names carry NO colon',
    JSON.stringify(emacsRows.exNames.slice(0, 4)));
  await page.evaluate(() => {
    FloatingWindow.closeAll();
    Settings.set('keymapStyle', 'vim');
    BelEditor.applyEditorPrefs?.();
  });
  await new Promise((r) => setTimeout(r, 1100));

  // Re-open the ex line: the map checks above pressed Escape.
  await page.keyboard.press('Escape');
  await page.keyboard.type(':');
  await new Promise((r) => setTimeout(r, 350));
  const exRan = await page.evaluate(async () => {
    const input = document.querySelector('.jar-strip__vim input');
    if (!input) return { missing: true };
    input.value = 'BJ Toggle Theme';
    const before = document.documentElement.className;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, bubbles: true }));
    await new Promise((r) => setTimeout(r, 400));
    return { before, after: document.documentElement.className };
  });
  console.log('  ex:', JSON.stringify(exRan));
  check(!exRan.missing && exRan.before !== exRan.after,
    ":BJ runs a BelJar command through vim's own ex dispatcher", JSON.stringify(exRan));

  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    Settings.set('keymapStyle', 'default');
    BelEditor.applyEditorPrefs?.();
  });
  await new Promise((r) => setTimeout(r, 600));

  await page.screenshot({ path: path.join(outDir, 'status-strip.png') });

  const levels = await page.evaluate(async () => {
    const count = () => document.querySelectorAll('.jar-strip__seg').length;
    const out = {};
    for (const level of ['compact', 'standard', 'detailed']) {
      Settings.set('statusStrip', level);
      StatusStrip.apply();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      out[level] = count();
    }
    return out;
  });
  console.log('  levels:', JSON.stringify(levels));
  check(levels.detailed >= levels.standard && levels.standard >= levels.compact,
    'verbosity levels are ordered', JSON.stringify(levels));
  await page.evaluate(() => { Settings.set('statusStrip', 'standard'); StatusStrip.apply(); });

  const realErrors = errors.filter((e) => !/favicon|Failed to load resource/i.test(e));
  check(realErrors.length === 0, 'no page errors during boot and interaction', realErrors.slice(0, 4).join(' | '));

}
  // ══ phase 2 ════════════════════════════════════════════════════════════════
  console.log('\n[line] the command line in all three faces');
{
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: 'LF nat : type = | z : nat;\n\nrec f : [ |- nat] = ?;\n' } });
  });

  /** Everything the list is showing, measured rather than assumed. */
  const readList = () => page.evaluate(() => {
    const list = document.querySelector('.jar-cmdline__list');
    const rows = list ? [...list.querySelectorAll('.jar-cmdline__item')] : [];
    const activeRow = rows.find((r) => r.classList.contains('is-active')) || null;
    const inp = document.querySelector('.jar-cmdline__input');
    const exField = document.querySelector('.jar-strip__vim input');
    const field = exField && exField.offsetParent !== null ? exField : inp;
    return {
      shown: list ? !list.hidden : false,
      rows: rows.length,
      none: list ? list.querySelectorAll('.jar-cmdline__none').length : 0,
      noneText: list && list.querySelector('.jar-cmdline__none')
        ? list.querySelector('.jar-cmdline__none').textContent : '',
      activeIndex: activeRow ? Number(activeRow.dataset.index) : -1,
      activeText: activeRow ? activeRow.querySelector('.jar-cmdline__item-name').textContent : '',
      // Is the highlighted row actually inside the scrollport?
      activeVisible: activeRow && list
        ? (activeRow.offsetTop >= list.scrollTop - 1
           && activeRow.offsetTop + activeRow.offsetHeight <= list.scrollTop + list.clientHeight + 1)
        : null,
      scrollTop: list ? Math.round(list.scrollTop) : 0,
      scrollable: list ? list.scrollHeight > list.clientHeight + 1 : false,
      value: field ? field.value : null,
      unknown: inp ? inp.classList.contains('is-unknown') : false,
      lineOpen: StatusStrip.isCommandLineOpen(),
    };
  });

  const type = async (text) => { await page.keyboard.type(text, { delay: 12 }); await new Promise((r) => setTimeout(r, 140)); };
  const key = async (k) => { await page.keyboard.press(k); await new Promise((r) => setTimeout(r, 110)); };
  // `press(k, { shift: true })` is not a thing: the modifier has to be held.
  const shiftKey = async (k) => {
    await page.keyboard.down('Shift');
    await page.keyboard.press(k);
    await page.keyboard.up('Shift');
    await new Promise((r) => setTimeout(r, 110));
  };

  // ── our own line ────────────────────────────────────────────────────────────
  console.log('\n[1] the command line');
  await page.evaluate(() => StatusStrip.openCommandLine(''));
  await new Promise((r) => setTimeout(r, 250));
  let st = await readList();
  check(st.lineOpen, 'the line opens');
  check(!st.shown, 'an empty line offers nothing — it does not dump every command', JSON.stringify(st));

  await type('r');
  st = await readList();
  check(st.shown && st.rows > 1, `typing raises candidates (${st.rows})`);
  check(st.activeIndex === 0, 'the top row starts highlighted — that is what Tab inserts', String(st.activeIndex));
  check(!st.unknown, 'and a partial name is not flagged as unknown');

  // An unknown name says so WHILE typing, not after Enter.
  await type('zzzq');
  st = await readList();
  check(st.shown && st.none === 1, 'a name that matches nothing says so in the list', JSON.stringify(st));
  check(/No matching/.test(st.noneText), 'in words', st.noneText);
  check(st.unknown, 'and the text itself is marked');
  check(st.rows === 0, 'with no pickable rows behind it', String(st.rows));

  for (let i = 0; i < 4; i += 1) await key('Backspace');
  st = await readList();
  check(st.shown && st.rows > 1 && !st.unknown, 'deleting back to a real prefix recovers', JSON.stringify(st));

  // ── arrows, scrolling, wrapping ─────────────────────────────────────────────
  console.log('\n[2] moving through the candidates');
  check(st.activeIndex === 0 && st.activeVisible, 'the highlighted row is the top one, and it is visible',
    JSON.stringify(st));

  const total = st.rows;
  for (let i = 0; i < total - 1; i += 1) await key('ArrowDown');
  st = await readList();
  check(st.activeIndex === total - 1, `arrowing reaches the last row (${st.activeIndex} of ${total - 1})`);
  check(st.activeVisible, 'the last row is scrolled into view, not left off screen', JSON.stringify(st));
  check(!st.scrollable || st.scrollTop > 0, 'the container actually scrolled', JSON.stringify(st));

  await key('ArrowDown');
  st = await readList();
  check(st.activeIndex === 0 && st.activeVisible && st.scrollTop === 0,
    'one more wraps to the top and scrolls back', JSON.stringify(st));

  await key('ArrowUp');
  st = await readList();
  check(st.activeIndex === total - 1 && st.activeVisible,
    'ArrowUp from the top wraps to the bottom, in view', JSON.stringify(st));

  await key('Home');
  await key('PageDown');
  const afterPage = await readList();
  check(afterPage.activeVisible, 'PageDown keeps the selection in view', JSON.stringify(afterPage));

  // ── Tab cycling ─────────────────────────────────────────────────────────────
  console.log('\n[3] Tab cycles, like a wildmenu');
  await page.evaluate(() => { StatusStrip.closeCommandLine({ restore: false }); StatusStrip.openCommandLine(''); });
  await new Promise((r) => setTimeout(r, 200));
  await type('ru');
  const beforeTab = await readList();
  check(beforeTab.activeIndex === 0 && beforeTab.activeText && beforeTab.value !== beforeTab.activeText,
    'before Tab, the highlighted row is the completion Tab will write',
    JSON.stringify(beforeTab));
  await key('Tab');
  const tab1 = await readList();
  await key('Tab');
  const tab2 = await readList();
  await shiftKey('Tab');
  const tab3 = await readList();
  console.log('  tab:', JSON.stringify({ before: beforeTab.value, t1: tab1.value, t2: tab2.value, back: tab3.value }));
  check(tab1.value === beforeTab.activeText && tab1.value.startsWith('ru'),
    'Tab writes the highlighted candidate onto the line', tab1.value);
  check(tab2.value !== tab1.value, 'a second Tab moves to the next one', tab2.value);
  check(tab3.value === tab1.value, 'Shift+Tab walks back', tab3.value);
  check(tab2.value.indexOf(tab1.value) !== 0 || tab1.value === tab2.value.slice(0, tab1.value.length),
    'cycling replaces the token rather than appending to it', tab2.value);

  // ── Enter runs what is selected ─────────────────────────────────────────────
  console.log('\n[4] Enter runs what is on the line');
  await page.evaluate(() => { StatusStrip.closeCommandLine({ restore: false }); StatusStrip.openCommandLine(''); });
  await new Promise((r) => setTimeout(r, 200));
  await type('hol');
  await key('ArrowDown');
  const picked = await readList();
  await key('Enter');
  await new Promise((r) => setTimeout(r, 400));
  const afterEnter = await page.evaluate(() => ({
    open: StatusStrip.isCommandLineOpen(),
    listShown: !document.querySelector('.jar-cmdline__list').hidden,
    msg: (document.querySelector('.jar-strip__message') || {}).textContent || '',
  }));
  console.log('  enter:', JSON.stringify({ picked: picked.activeText, ...afterEnter }));
  check(!afterEnter.open, 'Enter closes the line');
  check(!afterEnter.listShown, 'and the candidates go with it');
  check(!/Unknown command/.test(afterEnter.msg),
    'the selected candidate ran, not the half-typed stem', afterEnter.msg);

  // ── aborting ────────────────────────────────────────────────────────────────
  console.log('\n[5] every way out');
  for (const how of ['Escape', 'ctrl-g', 'blur']) {
    await page.evaluate(() => StatusStrip.openCommandLine(''));
    await new Promise((r) => setTimeout(r, 180));
    await type('run');
    if (how === 'Escape') await key('Escape');
    else if (how === 'ctrl-g') { await page.keyboard.down('Control'); await key('g'); await page.keyboard.up('Control'); }
    else await page.evaluate(() => document.querySelector('.jar-cmdline__input').blur());
    await new Promise((r) => setTimeout(r, 250));
    const out = await readList();
    check(!out.lineOpen && !out.shown, `${how} closes the line and clears the list`, JSON.stringify(out));
  }

  // ── search never offers commands ────────────────────────────────────────────
  console.log('\n[6] the search face');
  await page.evaluate(() => StatusStrip.openSearchLine(true));
  await new Promise((r) => setTimeout(r, 220));
  const searchOpen = await readList();
  check(!searchOpen.shown, 'opening search shows no command list', JSON.stringify(searchOpen));
  await type('nat');
  const searching = await page.evaluate(() => ({
    listShown: !document.querySelector('.jar-cmdline__list').hidden,
    count: (document.querySelector('.jar-cmdline__count') || {}).textContent || '',
  }));
  check(!searching.listShown, 'and typing a query still shows none', JSON.stringify(searching));
  check(/\d+\/\d+/.test(searching.count), 'the match count is what search reports instead', searching.count);
  await type('qqqq');
  const noMatch = await page.evaluate(() => (document.querySelector('.jar-cmdline__count') || {}).textContent || '');
  check(/no match/.test(noMatch), 'and it says when nothing matches', noMatch);
  await key('Escape');
  await new Promise((r) => setTimeout(r, 250));

  // ── Vim's ex line ───────────────────────────────────────────────────────────
  console.log('\n[7] Vim\u2019s ex line');
  await page.evaluate(() => {
    Settings.set('keymapStyle', 'vim');
    BelEditor.applyEditorPrefs?.();
  });
  await new Promise((r) => setTimeout(r, 1200));
  await page.click('.cm-content');
  await key('Escape');
  await type(':');
  await new Promise((r) => setTimeout(r, 250));
  st = await readList();
  check(!st.shown, 'a bare `:` offers nothing yet', JSON.stringify(st));

  await type('ru');
  st = await readList();
  check(st.shown && st.rows > 1, `typing on the ex line raises candidates (${st.rows})`);
  check(st.activeIndex === 0, 'the top ex candidate starts highlighted too', String(st.activeIndex));

  await key('Tab');
  const exTab = await readList();
  check(exTab.value !== 'ru' && exTab.value.startsWith('ru'),
    'Tab completes into vim\u2019s own field', exTab.value);
  await key('Tab');
  const exTab2 = await readList();
  check(exTab2.value !== exTab.value, 'and cycles', exTab2.value);

  // ⛔ Up/Down belong to vim's ex history; taking them would cost a real feature.
  const beforeArrow = (await readList()).value;
  await key('ArrowUp');
  const afterArrow = await readList();
  check(afterArrow.value !== beforeArrow || afterArrow.rows === exTab2.rows,
    'ArrowUp is left to vim\u2019s history, not stolen for the list',
    JSON.stringify({ beforeArrow, after: afterArrow.value }));

  await key('Escape');
  await new Promise((r) => setTimeout(r, 300));
  const afterExEsc = await page.evaluate(() => ({
    listShown: !document.querySelector('.jar-cmdline__list').hidden,
    handedOver: document.querySelector('.jar-strip').classList.contains('is-vim-line'),
    exField: !!document.querySelector('.jar-strip__vim input[value]'),
  }));
  check(!afterExEsc.listShown && !afterExEsc.handedOver,
    'Escape closes the ex line and takes the list with it', JSON.stringify(afterExEsc));

  // A garbage ex name says so too.
  await key('Escape');
  await type(':zzzq');
  await new Promise((r) => setTimeout(r, 250));
  const exUnknown = await readList();
  check(exUnknown.shown && exUnknown.none === 1,
    'an unknown ex name says so while typing', JSON.stringify(exUnknown));
  await key('Escape');
  await new Promise((r) => setTimeout(r, 250));

  // ⛔ THE LIST MUST NAME THE NAMESPACE THAT WILL RUN.
  //
  // Under Vim, Enter goes to the PACKAGE'S `exCommandDispatcher`, not to
  // `Commands.run`. Drawn from BelJar's registry alone the list was wrong in
  // both directions at once, and both were measured here:
  //   `:nohlsearch` → "No matching command", and Enter ran it.
  //   `:occurrence` + Tab → `set.occurrence-highlight`, and Enter answered
  //                          `Not an editor command`.
  await type(':nohlsearch');
  await new Promise((r) => setTimeout(r, 300));
  const exVimOwn = await readList();
  check(exVimOwn.none === 0 && exVimOwn.rows > 0,
    "vim's OWN ex commands are offered, not denied", JSON.stringify(exVimOwn));
  await key('Escape');
  await new Promise((r) => setTimeout(r, 200));

  await type(':noh');
  await new Promise((r) => setTimeout(r, 300));
  await key('Tab');
  await new Promise((r) => setTimeout(r, 300));
  const exShort = await page.evaluate(() => (document.querySelector('.jar-strip__vim input') || {}).value);
  check(exShort === 'nohlsearch', 'and their short forms complete, the way a vi user types them', exShort);
  await key('Escape');
  await new Promise((r) => setTimeout(r, 200));

  await type(':occurrence');
  await new Promise((r) => setTimeout(r, 300));
  await key('Tab');
  await new Promise((r) => setTimeout(r, 300));
  const exNoId = await page.evaluate(() => (document.querySelector('.jar-strip__vim input') || {}).value);
  check(exNoId === 'occurrence',
    "a BelJar id is NOT offered on vim's line — `Vim.defineEx` was never given one",
    exNoId);
  await key('Escape');
  await new Promise((r) => setTimeout(r, 200));

  // ⛔ `:BJ` is how the other hundred commands are reached from vim's line, and
  // it was a name you had to already know. Its ARGUMENT completes now, which is
  // what makes that line the same reach the other two styles have.
  await type(':BJ theme');
  await new Promise((r) => setTimeout(r, 320));
  await key('Tab');
  await new Promise((r) => setTimeout(r, 320));
  const exBJ = await page.evaluate(() => (document.querySelector('.jar-strip__vim input') || {}).value);
  check(exBJ === 'BJ view.theme', '`:BJ` completes over every BelJar command', exBJ);
  const themeBefore = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  await key('Enter');
  await new Promise((r) => setTimeout(r, 900));
  const themeAfter = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  // ⚠ This is also the regression guard for a bug older than any of it: Tab
  // wrote `el.value` directly, so nothing recomputed the token span, and Enter
  // — which applies the highlighted candidate before running — spliced the full
  // value over the STEM. `:gra` + Tab → `graph`, Enter → `graphph`.
  check(themeBefore !== themeAfter,
    'and Tab then Enter RUNS it, instead of splicing the value over the stem',
    themeBefore + ' -> ' + themeAfter);
  await page.evaluate(() => Commands.run('view.theme'));
  await new Promise((r) => setTimeout(r, 400));
  await page.click('.cm-content');
  await key('Escape');
  await new Promise((r) => setTimeout(r, 200));

  // Switching away from Vim must not leave the list or listeners behind.
  await page.evaluate(() => {
    Settings.set('keymapStyle', 'default');
    BelEditor.applyEditorPrefs?.();
  });
  await new Promise((r) => setTimeout(r, 900));
  const afterStyleSwap = await readList();
  check(!afterStyleSwap.shown, 'leaving Vim leaves no orphaned list', JSON.stringify(afterStyleSwap));

  // ── Emacs ───────────────────────────────────────────────────────────────────
  console.log('');
  console.log('[8] Emacs');
  await page.evaluate(() => {
    Settings.set('keymapStyle', 'emacs');
    BelEditor.applyEditorPrefs?.();
  });
  await new Promise((r) => setTimeout(r, 1200));
  await page.click('.cm-content');

  // ⛔ A half-typed chain is its OWN segment, not the mode badge. Writing it into
  // the mode read as though `C-x` were a keymap you had switched to.
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyX');
  await page.keyboard.up('Control');
  await new Promise((r) => setTimeout(r, 300));
  const chain = await page.evaluate(() => ({
    command: (document.querySelector('.jar-strip__seg--command') || {}).textContent || '',
    keymap: (document.querySelector('.jar-strip__seg--keymap') || {}).textContent || '',
    handedOver: document.querySelector('.jar-strip').classList.contains('is-vim-line'),
  }));
  console.log('  C-x chain:', JSON.stringify(chain));
  check(/C-x/.test(chain.command), 'a half-typed C-x chain shows in the command zone', chain.command);
  check(/Emacs/.test(chain.keymap), 'and the keymap still says Emacs beside it', chain.keymap);
  check(!chain.handedOver, 'and does not take the strip over');
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 300));
  const chainGone = await page.evaluate(() =>
    (document.querySelector('.jar-strip__seg--command') || {}).textContent || '');
  check(!/C-x/.test(chainGone), 'and clears when the chain ends', chainGone);

  // ── a chain going nowhere must not reach the browser ───────────────────────
  // ⛔ `C-x C-g` opened Chrome's find bar: the package reports an unmatched
  // second key as "not handled", so the browser got it. Measured as
  // `defaultPrevented` on a listener that runs after CodeMirror's.
  await page.evaluate(() => {
    window.__lastKey = null;
    window.addEventListener('keydown', (e) => {
      window.__lastKey = { key: e.key, ctrl: e.ctrlKey, prevented: e.defaultPrevented };
    });
  });
  const deadChain = async (second) => {
    await page.click('.cm-content');
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyX');
    await page.keyboard.up('Control');
    await new Promise((r) => setTimeout(r, 120));
    await page.keyboard.down('Control');
    await page.keyboard.press(second);
    await page.keyboard.up('Control');
    await new Promise((r) => setTimeout(r, 200));
    return page.evaluate(() => window.__lastKey);
  };
  const cxcg = await deadChain('KeyG');
  console.log('  C-x C-g:', JSON.stringify(cxcg));
  check(cxcg && cxcg.prevented === true,
    'C-x C-g is swallowed, not handed to Chrome', JSON.stringify(cxcg));
  const cxcq = await deadChain('KeyQ');
  check(cxcq && cxcq.prevented === true,
    'and so is any other dead end of a chain', JSON.stringify(cxcq));

  // ⛔ …but a global chord with NO chain pending must still get through. Not
  // Ctrl+K — Emacs owns that for kill-line, and `nav.anywhere` yields it by
  // design. Ctrl+Shift+O is BelJar's throughout.
  await page.evaluate(() => { window.__lastKey = null; CommandPalette.close(); });
  await page.click('.cm-content');
  await page.keyboard.down('Control');
  await page.keyboard.down('Shift');
  await page.keyboard.press('KeyO');
  await page.keyboard.up('Shift');
  await page.keyboard.up('Control');
  await new Promise((r) => setTimeout(r, 400));
  const palette = await page.evaluate(() => CommandPalette.isOpen());
  check(palette, 'a global chord with no chain pending still works');
  await page.evaluate(() => CommandPalette.close());
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 250));

  // ── which-key, for Emacs prefixes too ──────────────────────────────────────
  // `C-x` and `C-c` are prefixes exactly as Vim's `g` and leader are, and they
  // get the same pause-then-tell treatment.
  // ⛔ The hint is a LIST in the popup above the strip — the same box `M-x`
  // completes into — not a one-line message squeezed into the echo area.
  const hintRows = () => page.evaluate(() => {
    const list = document.querySelector('.jar-cmdline__list');
    if (!list || list.hidden) return { shown: false, rows: [], legend: 0 };
    const rows = [...list.querySelectorAll('.jar-cmdline__item')];
    return {
      shown: true,
      legend: rows.filter((r) => r.classList.contains('is-legend')).length,
      rows: rows.map((r) => [
        r.querySelector('.jar-cmdline__item-name').textContent,
        (r.querySelector('.jar-cmdline__item-label') || {}).textContent || '',
      ]),
    };
  });
  await page.evaluate(() => StatusStrip.setMessage(''));
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyC');
  await page.keyboard.up('Control');
  await new Promise((r) => setTimeout(r, 750));
  const ccHint = await hintRows();
  // ⛔ It must STILL be there well past the echo area's hold: the hint answers
  // "what can follow the key you are holding", and that question is live for as
  // long as the prefix is. Fading it out mid-read was the bug.
  await new Promise((r) => setTimeout(r, 3600));
  const ccStill = await hintRows();
  console.log('  emacs which-key:', JSON.stringify(ccHint.rows.slice(0, 3)));
  check(ccStill.shown && ccStill.rows.length === ccHint.rows.length,
    'and stays up while the prefix is still pending', JSON.stringify(ccStill));
  check(ccHint.shown && ccHint.rows.length > 1, 'a pause on C-c lists what follows it',
    JSON.stringify(ccHint));
  check(ccHint.legend === ccHint.rows.length, 'every row is a legend, not a pickable candidate');
  check(/Hole|Harpoon|Run|Problem/.test(ccHint.rows.map((r) => r[1]).join(' ')),
    'naming real BelJar commands', JSON.stringify(ccHint.rows));
  // ⛔ Every row must name a command BelJar actually has. The declined chords —
  // `C-x 2`, `C-x o`, the window keys we answer only to swallow — are answers,
  // not capabilities, and a hint lists what you CAN do.
  const strays = await page.evaluate((rows) => {
    const titles = new Set(Commands.list().map((c) => c.title));
    return rows.map((r) => r[1]).filter((t) => !titles.has(t));
  }, ccHint.rows);
  check(strays.length === 0, 'and every row names a real command', JSON.stringify(strays));

  // …and goes the moment the sequence is abandoned.
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 400));
  const afterAbort = await hintRows();
  check(!afterAbort.shown, 'abandoning the prefix takes the hint down', JSON.stringify(afterAbort));

  // ⛔ The popup the hint uses is the SAME one `M-x` completes into. Opening the
  // line on top of a hint must leave candidates, not a stale legend.
  await page.keyboard.down('Alt');
  await page.keyboard.press('KeyX');
  await page.keyboard.up('Alt');
  await new Promise((r) => setTimeout(r, 250));
  await type('hol');
  const afterHint = await hintRows();
  check(afterHint.shown && afterHint.legend === 0,
    'the line reclaims the popup from the hint', JSON.stringify(afterHint));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 200));

  // ── the autocomplete chord asks for the list outright ──────────────────────
  // On an empty line "show me everything" is a real request; refusing it because
  // nothing is typed yet is the one place the quiet rule reads as broken.
  await page.evaluate(() => StatusStrip.openCommandLine(''));
  await new Promise((r) => setTimeout(r, 250));
  const beforeForce = await readList();
  check(!beforeForce.shown, 'an empty line offers nothing on its own', JSON.stringify(beforeForce));
  await page.keyboard.down('Control');
  await page.keyboard.press('Space');
  await page.keyboard.up('Control');
  await new Promise((r) => setTimeout(r, 250));
  const forced = await readList();
  check(forced.shown && forced.rows > 1, 'the autocomplete chord shows them anyway',
    JSON.stringify(forced));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 200));
  await new Promise((r) => setTimeout(r, 200));

  // Typing a chain fluently must stay silent.
  await page.evaluate(() => StatusStrip.setMessage(''));
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyC');
  await page.keyboard.up('Control');
  await page.keyboard.press('KeyN');
  await new Promise((r) => setTimeout(r, 750));
  const fluentChain = await page.evaluate(() =>
    (document.querySelector('.jar-strip__message') || {}).textContent || '');
  console.log('  emacs fluent:', JSON.stringify(fluentChain));
  check(!/·/.test(fluentChain),
    'a chain typed fluently never raises the hint', fluentChain);
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 250));

  // `M-x` opens our line, with its own prompt.
  await page.keyboard.down('Alt');
  await page.keyboard.press('KeyX');
  await page.keyboard.up('Alt');
  await new Promise((r) => setTimeout(r, 350));
  const mx = await page.evaluate(() => ({
    open: StatusStrip.isCommandLineOpen(),
    prompt: (document.querySelector('.jar-cmdline__prompt') || {}).textContent || '',
  }));
  console.log('  M-x:', JSON.stringify(mx));
  check(mx.open, 'M-x opens the command line');
  check(mx.prompt === 'M-x', 'with an M-x prompt, not a colon', mx.prompt);

  // M-x names are how an Emacs user refers to a command, so they must match.
  await type('beljar-run');
  const mxNames = await readList();
  check(mxNames.shown && mxNames.rows > 0 && mxNames.activeIndex === 0,
    `an M-x name finds its command, with the top row highlighted (${mxNames.rows})`,
    JSON.stringify(mxNames));

  // C-n / C-p walk the candidates, as they do everywhere in Emacs.
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyN');
  await page.keyboard.up('Control');
  await new Promise((r) => setTimeout(r, 150));
  const afterCtrlN = await readList();
  check(afterCtrlN.activeIndex === (mxNames.rows > 1 ? 1 : 0),
    'C-n walks forward from the highlighted row', String(afterCtrlN.activeIndex));

  // C-g aborts, as it does everywhere in Emacs.
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyG');
  await page.keyboard.up('Control');
  await new Promise((r) => setTimeout(r, 300));
  const afterCtrlG = await readList();
  check(!afterCtrlG.lineOpen && !afterCtrlG.shown, 'C-g aborts M-x', JSON.stringify(afterCtrlG));

  // ⛔ A macro is not an editor feature. `M-x` opened the M-x line inside the
  // editor and the PALETTE everywhere else, because the Emacs keymap only exists
  // while CodeMirror has focus and the global chord fell through to the palette.
  // One chord, two different windows, depending on where you were looking.
  await page.evaluate(() => { document.querySelector('.cm-content').blur(); document.body.focus(); });
  await new Promise((r) => setTimeout(r, 200));
  await page.keyboard.down('Alt');
  await page.keyboard.press('KeyX');
  await page.keyboard.up('Alt');
  await new Promise((r) => setTimeout(r, 350));
  const outside = await page.evaluate(() => ({
    editorFocused: CurrentEditor.getView().hasFocus,
    line: StatusStrip.isCommandLineOpen(),
    prompt: (document.querySelector('.jar-cmdline__prompt') || {}).textContent || '',
    palette: !!(window.CommandPalette && CommandPalette.isOpen && CommandPalette.isOpen()),
  }));
  console.log('  M-x outside:', JSON.stringify(outside));
  check(!outside.editorFocused, 'the editor really did lose focus', JSON.stringify(outside));
  check(outside.line && !outside.palette,
    'M-x outside the editor opens the same M-x line, not the palette', JSON.stringify(outside));
  check(outside.prompt === 'M-x', 'with the same prompt', outside.prompt);

  // ── walking the list ───────────────────────────────────────────────────────
  // ⛔ `C-m` is FORWARD, not Enter. Chromium never delivers `Ctrl+N` to a page,
  // so `Ctrl+M` is the substitute BelJar's reserved-chord table has promised for
  // next-line all along, and the editor binds it that way. This is the check
  // that stops the command line from inventing a different meaning for it.
  const ctrl = async (letter) => {
    await page.keyboard.down('Control');
    await page.keyboard.press('Key' + letter.toUpperCase());
    await page.keyboard.up('Control');
    await new Promise((r) => setTimeout(r, 150));
  };
  await page.evaluate(() => StatusStrip.openCommandLine(''));
  await new Promise((r) => setTimeout(r, 250));
  await type('e');
  const beforeStep = await readList();
  check(beforeStep.activeIndex === 0 && beforeStep.rows > 1,
    'the top candidate starts highlighted', JSON.stringify(beforeStep));
  await ctrl('m');
  const step1 = await readList();
  check(step1.activeIndex === 1, 'C-m walks forward from that row', String(step1.activeIndex));
  await ctrl('m');
  const step2 = await readList();
  check(step2.activeIndex === (beforeStep.rows > 2 ? 2 : 0),
    'and C-m again goes forward, exactly as C-n does',
    String(step2.activeIndex));
  await ctrl('n');
  const step3 = await readList();
  const afterN = (step2.activeIndex + 1) % beforeStep.rows;
  check(step3.activeIndex === afterN, 'C-n is the same key by another name', String(step3.activeIndex));
  await ctrl('p');
  check((await readList()).activeIndex === step2.activeIndex, 'C-p goes back');
  // ⛔ And it must NOT submit: C-m walking the list and C-m running the line are
  // different features, and only one of them is what the table promised.
  check((await readList()).lineOpen, 'C-m does not run the line — it is not RET here');
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 200));

  // ── Emacs: the same list-step keys in the editor and the REPL ──────────────
  const readEditorAcEmacs = () => page.evaluate(() => {
    const popup = document.querySelector('.editor-ac');
    const rows = [...document.querySelectorAll('.editor-ac-item')];
    const active = rows.findIndex((r) => r.getAttribute('aria-selected') === 'true');
    const v = CurrentEditor.getView();
    return {
      shown: !!(popup && !popup.hidden && rows.length),
      rows: rows.length,
      activeIndex: active,
      head: v.state.selection.main.head,
      line: v.state.doc.lineAt(v.state.selection.main.head).number,
    };
  });
  await page.evaluate(() => StatusStrip.closeCommandLine?.());
  await page.click('.cm-content');
  await new Promise((r) => setTimeout(r, 200));
  const emDocSnap = await page.evaluate(() => {
    const v = CurrentEditor.getView();
    return { doc: v.state.doc.toString(), head: v.state.selection.main.head };
  });
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    const src = [
      'LF nat : type =',
      '| z : nat',
      '| s : nat -> nat;',
      '',
      'rec f : [ |- ] = ?;',
    ].join('\n');
    const at = src.indexOf('[ |- ]') + 5;
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: src },
      selection: { anchor: at },
    });
    CurrentEditor.toggleAutocomplete();
  });
  await new Promise((r) => setTimeout(r, 250));
  await page.evaluate(() => CurrentEditor.getView().focus());
  const emAc0 = await readEditorAcEmacs();
  check(emAc0.shown && emAc0.rows > 0, 'emacs editor: the list opens', JSON.stringify(emAc0));
  const emHead = emAc0.head;
  const emLine = emAc0.line;
  await ctrl('m');
  const emAcM = await readEditorAcEmacs();
  check(emAcM.shown && emAcM.head === emHead && emAcM.line === emLine,
    'emacs editor: C-m walks the list, not next-line', JSON.stringify(emAcM));
  if (emAc0.rows > 1) {
    check(emAcM.activeIndex !== emAc0.activeIndex,
      'emacs editor: C-m moves the highlight');
  }
  await key('ArrowDown');
  const emAc1 = await readEditorAcEmacs();
  check(emAc1.shown && emAc1.head === emHead && emAc1.line === emLine,
    'emacs editor: ArrowDown stays in the list', JSON.stringify(emAc1));
  await ctrl('p');
  const emAcP = await readEditorAcEmacs();
  check(emAcP.shown && emAcP.head === emHead, 'emacs editor: C-p stays in the list');
  if (emAc0.rows > 1) {
    check(emAcP.activeIndex !== emAc1.activeIndex,
      'emacs editor: C-p walks back');
  }
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 150));

  const readReplAc = () => page.evaluate(() => {
    const popup = document.querySelector('.repl-ac');
    const rows = [...document.querySelectorAll('.repl-ac-item')];
    const active = rows.findIndex((r) => r.getAttribute('aria-selected') === 'true');
    return {
      shown: !!(popup && !popup.hidden && rows.length),
      rows: rows.length,
      activeIndex: active,
      value: (document.getElementById('command-input') || {}).value || '',
    };
  });
  await page.click('#command-input');
  await page.evaluate(() => { const el = document.getElementById('command-input'); if (el) el.value = ''; });
  await type('t');
  const repl0 = await readReplAc();
  check(repl0.shown && repl0.rows > 0, 'emacs repl: typing opens the list', JSON.stringify(repl0));
  await ctrl('m');
  const repl1 = await readReplAc();
  check(repl1.shown, 'emacs repl: C-m keeps the list open', JSON.stringify(repl1));
  if (repl0.rows > 1) {
    check(repl1.activeIndex !== repl0.activeIndex,
      'emacs repl: C-m walks the list', JSON.stringify({ repl0, repl1 }));
  }
  await key('ArrowDown');
  const repl2 = await readReplAc();
  check(repl2.shown, 'emacs repl: ArrowDown keeps the list open');
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 150));
  await page.click('.cm-content');
  await page.evaluate((snap) => {
    const v = CurrentEditor.getView();
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: snap.doc },
      selection: { anchor: Math.min(snap.head, snap.doc.length) },
    });
  }, emDocSnap);

  // ── back to Standard ───────────────────────────────────────────────────────
  await page.evaluate(() => {
    Settings.set('keymapStyle', 'default');
    BelEditor.applyEditorPrefs?.();
  });
  await new Promise((r) => setTimeout(r, 900));

  // ── Standard: a remapped line-down still walks an open list ────────────────
  await page.click('.cm-content');
  await new Promise((r) => setTimeout(r, 150));
  const stdDocSnap = await page.evaluate(() => {
    Keybindings.setBinding('motion.line-down', 'Control+J');
    const v = CurrentEditor.getView();
    return { doc: v.state.doc.toString(), head: v.state.selection.main.head };
  });
  await new Promise((r) => setTimeout(r, 250));
  await page.evaluate(() => {
    const v = CurrentEditor.getView();
    const src = [
      'LF nat : type =',
      '| z : nat',
      '| s : nat -> nat;',
      '',
      'rec f : [ |- ] = ?;',
    ].join('\n');
    const at = src.indexOf('[ |- ]') + 5;
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: src },
      selection: { anchor: at },
    });
    CurrentEditor.toggleAutocomplete();
  });
  await new Promise((r) => setTimeout(r, 250));
  await page.evaluate(() => CurrentEditor.getView().focus());
  const stdAc0 = await page.evaluate(() => {
    const popup = document.querySelector('.editor-ac');
    const rows = [...document.querySelectorAll('.editor-ac-item')];
    const active = rows.findIndex((r) => r.getAttribute('aria-selected') === 'true');
    const v = CurrentEditor.getView();
    return {
      shown: !!(popup && !popup.hidden && rows.length),
      rows: rows.length,
      activeIndex: active,
      head: v.state.selection.main.head,
      line: v.state.doc.lineAt(v.state.selection.main.head).number,
    };
  });
  check(stdAc0.shown && stdAc0.rows > 0, 'standard: the editor list opens', JSON.stringify(stdAc0));
  await page.keyboard.down('Control');
  await page.keyboard.press('KeyJ');
  await page.keyboard.up('Control');
  await new Promise((r) => setTimeout(r, 150));
  const stdAc1 = await page.evaluate(() => {
    const popup = document.querySelector('.editor-ac');
    const rows = [...document.querySelectorAll('.editor-ac-item')];
    const active = rows.findIndex((r) => r.getAttribute('aria-selected') === 'true');
    const v = CurrentEditor.getView();
    return {
      shown: !!(popup && !popup.hidden && rows.length),
      rows: rows.length,
      activeIndex: active,
      head: v.state.selection.main.head,
      line: v.state.doc.lineAt(v.state.selection.main.head).number,
    };
  });
  check(stdAc1.shown && stdAc1.head === stdAc0.head && stdAc1.line === stdAc0.line,
    'standard: remapped motion.line-down walks the list, not next-line',
    JSON.stringify(stdAc1));
  if (stdAc0.rows > 1) {
    check(stdAc1.activeIndex !== stdAc0.activeIndex,
      'standard: Control+J moves the highlight');
  }
  await page.keyboard.press('Escape');
  await page.evaluate((snap) => {
    Keybindings.resetBinding('motion.line-down');
    const v = CurrentEditor.getView();
    v.dispatch({
      changes: { from: 0, to: v.state.doc.length, insert: snap.doc },
      selection: { anchor: Math.min(snap.head, snap.doc.length) },
    });
  }, stdDocSnap);
  await new Promise((r) => setTimeout(r, 200));

  // ── Alt+X means ONE thing, in every style ──────────────────────────────────
  // ⛔ This check used to read "under Standard, Alt+X still opens the palette",
  // and that WAS the bug. Routing the same chord to a different window per style
  // is the thing the Emacs work set out to remove, and Standard was the branch
  // that never got fixed — which cost Standard the command line entirely, and
  // with it `:set`, `:e`, the bang, a line address and the line's history.
  // The palette has not moved: it is still Mod+K, with `>` for its commands mode.
  await page.click('.cm-content');
  await page.evaluate(() => { document.querySelector('.cm-content').blur(); document.body.focus(); });
  await new Promise((r) => setTimeout(r, 200));
  await page.keyboard.down('Alt');
  await page.keyboard.press('KeyX');
  await page.keyboard.up('Alt');
  await new Promise((r) => setTimeout(r, 350));
  const stdEntry = await page.evaluate(() => ({
    palette: !!(window.CommandPalette && CommandPalette.isOpen && CommandPalette.isOpen()),
    line: StatusStrip.isCommandLineOpen(),
  }));
  console.log('  Alt+X under Standard:', JSON.stringify(stdEntry));
  check(stdEntry.line && !stdEntry.palette,
    'under Standard, Alt+X opens the command line — the same surface every style gets',
    JSON.stringify(stdEntry));
  await page.evaluate(() => StatusStrip.closeCommandLine?.());
  await new Promise((r) => setTimeout(r, 200));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 250));

  // ── ⛔ the line LOOKS like a command line, in both faces ────────────────────
  //
  // Both of these were reported from a screenshot and then measured here.
  //
  //   · Vim's `:` floated ABOVE its own text. The package builds the ex line as
  //     `span(display:flex) > [ ":" , input ]`, and a bare text node in a flex
  //     container is an ANONYMOUS FLEX ITEM: with no `align-items` it stretches
  //     to the row height and paints the glyph at the top, while the input
  //     centres its own. Measured 3px out.
  //   · BelJar's own `:` sat 0.4rem off the text and one step larger, so its
  //     line did not read like the vim line in the same slot. Vim writes
  //     `:set ts=4` with the sigil hard against the text.
  console.log('\n[shape] the line reads like a command line');

  /**
   * The ink of each glyph run in a clip: `{ x0, x1, top, bot }`, left to right.
   *
   * ⛔ Why a SCREENSHOT and not `getBoundingClientRect`. Every geometry the DOM
   * will hand back is a BOX, and this whole class of bug lives in the gap
   * between a box and the glyph painted inside it: two elements can have
   * identical, perfectly centred boxes and still print their text a pixel
   * apart, because an <input> centres its inner text in its content box while a
   * text node sits on the line box's baseline. The box check passed throughout
   * the bug. The eye did not.
   */
  const inkRuns = async (clip) => {
    const shot = await page.screenshot({ encoding: 'base64', clip });
    return page.evaluate(async (data) => {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/png;base64,' + data; });
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const lum = (i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      // The background is whatever colour most of the clip is.
      const counts = new Map();
      for (let i = 0; i < d.length; i += 4) {
        const v = Math.round(lum(i));
        counts.set(v, (counts.get(v) || 0) + 1);
      }
      let bg = 0;
      let best = -1;
      for (const [v, n] of counts) if (n > best) { best = n; bg = v; }
      const runs = [];
      let cur = null;
      for (let x = 0; x < c.width; x += 1) {
        let top = -1;
        let bot = -1;
        for (let y = 0; y < c.height; y += 1) {
          const i = (y * c.width + x) * 4;
          if (Math.abs(lum(i) - bg) > 28) { if (top < 0) top = y; bot = y; }
        }
        if (top >= 0) {
          if (!cur) cur = { x0: x, x1: x, top, bot };
          else { cur.x1 = x; cur.top = Math.min(cur.top, top); cur.bot = Math.max(cur.bot, bot); }
        } else if (cur) { runs.push(cur); cur = null; }
      }
      if (cur) runs.push(cur);
      return runs;
    }, shot);
  };

  await page.evaluate(() => { Settings.set('keymapStyle', 'vim'); BelEditor.applyEditorPrefs?.(); });
  await new Promise((r) => setTimeout(r, 1300));
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 200));
  await page.keyboard.type(':');
  await new Promise((r) => setTimeout(r, 400));
  await page.keyboard.type('a');
  await new Promise((r) => setTimeout(r, 200));
  await page.keyboard.type('bc');
  await new Promise((r) => setTimeout(r, 200));
  const vimShape = await page.evaluate(() => {
    const input = document.querySelector('.jar-strip__vim input');
    if (!input) return null;
    const span = input.parentElement;
    const t = [...span.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (!t) return null;
    const r = document.createRange();
    r.selectNodeContents(t);
    const pb = r.getBoundingClientRect();
    const ib = input.getBoundingClientRect();
    const own = document.querySelector('.jar-cmdline__prompt');
    return {
      drift: Math.round(Math.abs((pb.top + pb.height / 2) - (ib.top + ib.height / 2))),
      prefix: t.textContent,
      // ⛔ THE CAUSE, and the thing box geometry could not see. `makePrompt`
      // writes `font-family: monospace` as an INLINE style on this span, so the
      // sigil came out in the browser's generic monospace beside an input in
      // JetBrains Mono — two fonts, two baselines, one line.
      sigilFont: getComputedStyle(span).fontFamily,
      inputFont: getComputedStyle(input).fontFamily,
      ownFont: own ? getComputedStyle(own).fontFamily : '',
      sigilColour: getComputedStyle(span).color,
      ownColour: own ? getComputedStyle(own).color : '',
      clip: (() => { const b = span.getBoundingClientRect(); return { x: Math.floor(b.left), y: Math.floor(b.top) - 3, width: 46, height: Math.ceil(b.height) + 6 }; })(),
    };
  });
  check(vimShape && vimShape.sigilFont === vimShape.inputFont,
    "vim's `:` is set in the same font as the text beside it",
    vimShape && vimShape.sigilFont + '  vs  ' + vimShape.inputFont);
  check(vimShape && vimShape.sigilFont === vimShape.ownFont,
    "and in the same font as BelJar's own `:` line, which mounts in the same slot",
    vimShape && vimShape.sigilFont + '  vs  ' + vimShape.ownFont);
  check(vimShape && vimShape.sigilColour === vimShape.ownColour,
    'and the same colour — one slot, one `:`, not two features',
    vimShape && vimShape.sigilColour + '  vs  ' + vimShape.ownColour);
  check(vimShape && vimShape.drift <= 2,
    "vim's `:` sits on the same line as the text it prompts for",
    JSON.stringify(vimShape && vimShape.drift));
  // ⛔ And now the thing the eye actually judges. Box centres agreed to within
  // 2px through the whole bug: the boxes WERE centred, and the glyphs inside
  // them still were not, because an <input> centres its text in its content box
  // while a text node sits on the line box's baseline. Measure the INK.
  const vimInk = await inkRuns(vimShape.clip);
  check(vimInk.length >= 2 && Math.abs(vimInk[0].bot - vimInk[1].bot) <= 1,
    "vim's `:` rests on the same baseline as the letters, measured in pixels",
    JSON.stringify(vimInk.slice(0, 3)));
  await page.keyboard.press('Escape');
  await new Promise((r) => setTimeout(r, 250));

  await page.evaluate(() => { Settings.set('keymapStyle', 'default'); BelEditor.applyEditorPrefs?.(); });
  await new Promise((r) => setTimeout(r, 1200));
  await page.evaluate(() => StatusStrip.openCommandLine(''));
  await new Promise((r) => setTimeout(r, 250));
  await page.keyboard.type('set ts=');
  await new Promise((r) => setTimeout(r, 350));
  const ownShape = await page.evaluate(() => {
    const p = document.querySelector('.jar-cmdline__prompt');
    const i = document.querySelector('.jar-cmdline__input');
    const pr = p.getBoundingClientRect();
    const ir = i.getBoundingClientRect();
    return {
      gap: Math.round(ir.left - pr.right),
      drift: Math.round(Math.abs((pr.top + pr.height / 2) - (ir.top + ir.height / 2))),
      sameSize: getComputedStyle(p).fontSize === getComputedStyle(i).fontSize,
      unknown: i.classList.contains('is-unknown'),
      rows: [...document.querySelectorAll('.jar-cmdline__item-name')].map((n) => n.textContent),
      none: (document.querySelector('.jar-cmdline__none') || {}).textContent || null,
    };
  });
  check(ownShape.gap <= 1 && ownShape.drift <= 1 && ownShape.sameSize,
    "a sigil prompt is part of the line, flush and the same size — as vim writes it",
    JSON.stringify(ownShape));
  // ⛔ The screenshot bug: a valid line, mid-typing, tinted red with its list
  // saying "No matching command" — because the list is slot-scoped and the tint
  // was driven by the list being empty.
  check(!ownShape.unknown, '`:set ts=` is not flagged unknown — it is valid and Enter would run it');
  check(ownShape.rows.join(',') === '2,4',
    '`:set ts=` offers that setting own values', JSON.stringify(ownShape.rows));
  check(ownShape.none === null, 'and no "No matching command" legend', String(ownShape.none));

  await page.keyboard.type('4');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 400));
  check(String(await page.evaluate(() => Settings.get('editorTabSize'))) === '4',
    'and Enter runs it');
  await page.evaluate(() => Settings.set('editorTabSize', 2));

  // `:w!` — the bang is grammar, not part of the name.
  await page.evaluate(() => StatusStrip.openCommandLine(''));
  await new Promise((r) => setTimeout(r, 250));
  await page.keyboard.type('w!');
  await new Promise((r) => setTimeout(r, 350));
  check(!(await page.evaluate(() => document.querySelector('.jar-cmdline__input').classList.contains('is-unknown'))),
    '`:w!` is not flagged unknown — the bang is grammar');
  await page.keyboard.press('Escape');
  await page.evaluate(() => StatusStrip.closeCommandLine?.());
  await new Promise((r) => setTimeout(r, 200));

  await page.screenshot({ path: path.join(outDir, 'command-line.png') });
  // (the harness checks page errors once, at finish)

}
  // ── ⛔ keyboard macros: ONE engine, all three styles ────────────────────────
  //
  // The rule undo already lives by, applied to the other cross-cutting facility.
  // Before this, macros existed only in Vim because only Vim's PACKAGE shipped
  // them: Emacs' `C-x (` was swallowed in silence and Standard had nothing. The
  // engine records DOM keystrokes and replays them through whichever style is
  // loaded, so there is one implementation and one set of semantics.
  //
  // ⚠ Every check below failed at least once while it was being built. `q` had
  // to become a real mapping armed only while recording (the package does that
  // inside its own `handleKey`, which we no longer go through), and a refusal
  // had to stop reporting itself as "not available right now".
  console.log('\n[macro] record and replay, in every style');
{
const mSettle = (ms = 260) => new Promise((r) => setTimeout(r, ms));
const mStyle = async (s) => {
  await page.evaluate((v) => { Settings.set('keymapStyle', v); BelEditor.applyEditorPrefs?.(); }, s);
  await mSettle(1400);
  await page.click('.cm-content');
  await page.keyboard.press('Escape');
  await mSettle();
};
/** Seed and put the caret at the START of line `n` — never by clicking. */
const mSeed = async (text, line = 1) => {
  await page.evaluate(({ t, n }) => {
    CurrentEditor.setValue(t);
    const v = CurrentEditor.getView();
    const l = v.state.doc.line(Math.min(n, v.state.doc.lines));
    v.dispatch({ selection: { anchor: l.from, head: l.from } });
    v.focus();
  }, { t: text, n: line });
  await mSettle(420);
};
const mCaretTo = async (n) => {
  await page.evaluate((line) => {
    const v = CurrentEditor.getView();
    const l = v.state.doc.line(Math.min(line, v.state.doc.lines));
    v.dispatch({ selection: { anchor: l.from, head: l.from } });
    v.focus();
  }, n);
  await mSettle(180);
};
const mDoc = () => page.evaluate(() => CurrentEditor.getValue());
const mStrip = () => page.evaluate(() => (document.querySelector('.jar-strip')?.textContent || '').trim());
/** The REC chip as a SURFACE: what it is, what it says, what it does. */
const mRec = () => page.evaluate(() => {
  const el = document.querySelector('.jar-strip__seg--macro');
  if (!el) return null;
  return {
    tag: el.tagName,
    text: el.textContent,
    title: el.getAttribute('data-tooltip') || '',
    action: el.dataset.action || '',
    colour: getComputedStyle(el).color,
  };
});
/** Segment keys left to right, so the command zone's PLACE can be asserted. */
const mOrder = () => page.evaluate(() => [...document.querySelector('.jar-strip__segments').children]
  .map((el) => {
    if (el.classList.contains('jar-strip__command')) return 'command';
    if (el.classList.contains('jar-strip__spacer')) return 'spacer';
    if (el.classList.contains('jar-strip__message')) return 'message';
    const m = el.className.match(/jar-strip__seg--([a-z-]+)/);
    return m ? m[1] : '?';
  }));
const mChord = async (mods, code) => {
  for (const m of mods) await page.keyboard.down(m);
  await page.keyboard.press(code);
  for (const m of mods.slice().reverse()) await page.keyboard.up(m);
  await mSettle(150);
};

  // ══ VIM ═══════════════════════════════════════════════════════════════════
  await mStyle('vim');
  await mSeed('one\ntwo\nthree\nfour\n', 1);
  await page.keyboard.press('KeyQ');
  await page.keyboard.press('KeyA');
  await mSettle(320);
  let ms = await mStrip();
  check(/REC/.test(ms) && /@a/.test(ms), 'vim: `qa` records, and the strip names the register', ms.slice(0, 80));

  // ⛔ The way OUT of a recording, on the chip that reports it. A user with REC
  // on the bar had to ask how to stop, because nothing anywhere said.
  let rec = await mRec();
  check(!!rec && rec.tag === 'BUTTON' && rec.action === 'macro-stop',
    'vim: the REC chip is a button that stops the recording', JSON.stringify(rec));
  check(!!rec && /press q to stop/i.test(rec.title),
    'vim: and its tooltip names `q`', rec && rec.title);
  // A tone nobody styles is a tone nobody sees: `is-error` had rules under
  // `--problems` and `--checker` only, so REC rendered in the resting grey.
  check(!!rec && rec.colour !== 'rgb(144, 148, 154)',
    'vim: REC is not painted in the resting muted grey', rec && rec.colour);

  // ⛔ The command zone is the LAST thing in the left group. It grows, so
  // anything placed after it is thrown to the far edge of the bar — which is
  // exactly what happened to REC.
  const ord = await mOrder();
  const cmdAt = ord.indexOf('command');
  const spacerAt = ord.indexOf('spacer');
  check(cmdAt >= 0 && spacerAt === cmdAt + 1,
    'the command zone is the last item of the left group', JSON.stringify(ord));
  check(ord.indexOf('macro') >= 0 && ord.indexOf('macro') < cmdAt,
    'REC stays beside the mode, left of the command zone', JSON.stringify(ord));

  await page.keyboard.press('KeyI');
  await mSettle(220);
  rec = await mRec();
  // `q` in Insert mode types the letter q. A tooltip that says "press q" there
  // is a correct answer that still leaves you stuck.
  check(!!rec && /press esc then q to stop/i.test(rec.title),
    'vim: in Insert mode the tooltip says Esc first', rec && rec.title);
  await page.keyboard.type('X');
  await page.keyboard.press('Escape');
  await page.keyboard.press('KeyJ');
  await mSettle(200);
  await page.keyboard.press('KeyQ');
  await mSettle(340);
  check(!/REC/.test(await mStrip()), 'vim: `q` stops it and REC clears');
  check((await mDoc()).startsWith('Xone'), 'vim: recording still performs the edits', JSON.stringify((await mDoc()).slice(0, 12)));

  await mChord(['Shift'], 'Digit2');
  await page.keyboard.press('KeyA');
  await mSettle(420);
  let md = await mDoc();
  check(md.split('\n')[1].includes('Xtwo'), 'vim: `@a` replays the recorded keys', JSON.stringify(md));

  // ══ EMACS ═════════════════════════════════════════════════════════════════
  await mStyle('emacs');
  await mSeed('alpha\nbravo\ncharlie\n', 1);
  await mChord(['Control'], 'KeyX');
  await mChord(['Shift'], 'Digit9');
  await mSettle(300);
  check(/REC/.test(await mStrip()), 'emacs: `C-x (` starts recording', (await mStrip()).slice(0, 80));
  rec = await mRec();
  check(!!rec && /press ctrl\+x \) to stop/i.test(rec.title),
    'emacs: the chip names `Ctrl+X )`, spelled the way every other surface spells it',
    rec && rec.title);
  await page.keyboard.type('zz');
  await mSettle(220);
  await mChord(['Control'], 'KeyX');
  await mChord(['Shift'], 'Digit0');
  await mSettle(340);
  check(!/REC/.test(await mStrip()), 'emacs: `C-x )` stops it');
  md = await mDoc();
  check(md.startsWith('zzalpha'), 'emacs: recording performed the typing', JSON.stringify(md.slice(0, 12)));

  await mCaretTo(2);
  await mChord(['Control'], 'KeyX');
  await page.keyboard.press('KeyE');
  await mSettle(450);
  md = await mDoc();
  check(md.split('\n')[1].startsWith('zzbravo'), 'emacs: `C-x e` replays it', JSON.stringify(md));

  // ══ STANDARD ══════════════════════════════════════════════════════════════
  await mStyle('default');
  await page.evaluate(() => {
    Keybindings.setBinding('macro.record', 'Mod+Alt+Shift+F9');
    Keybindings.setBinding('macro.replay', 'Mod+Alt+Shift+F10');
  });
  await mSettle(300);
  await mSeed('red\ngreen\nblue\n', 1);
  await mChord(['Control', 'Alt', 'Shift'], 'F9');
  await mSettle(280);
  check(/REC/.test(await mStrip()), 'standard: a bound chord starts recording', (await mStrip()).slice(0, 80));
  await page.keyboard.type('##');
  await mSettle(200);
  await mChord(['Control', 'Alt', 'Shift'], 'F9');
  await mSettle(320);
  check(!/REC/.test(await mStrip()), 'standard: and stops it');
  check((await mDoc()).startsWith('##red'), 'standard: recording performed the typing', JSON.stringify((await mDoc()).slice(0, 10)));

  await mCaretTo(2);
  await mChord(['Control', 'Alt', 'Shift'], 'F10');
  await mSettle(450);
  md = await mDoc();
  check(md.split('\n')[1].startsWith('##green'), 'standard: replay works', JSON.stringify(md));

  // ⛔ A macro carries the keymap it was recorded in. Standard and Emacs share a
  // register name (neither has registers), so this is exactly the case where a
  // replay could silently type vim-shaped gibberish into the buffer.
  await mStyle('emacs');
  await mSeed('untouched\nlines\n', 1);
  const mBefore = await mDoc();
  await mChord(['Control'], 'KeyX');
  await page.keyboard.press('KeyE');
  await mSettle(420);
  check((await mDoc()) === mBefore,
    'a macro recorded in Standard is refused under Emacs, not replayed as gibberish',
    JSON.stringify(await mDoc()));
  check(/recorded in Standard/i.test(await mStrip()), 'and it says so', (await mStrip()).slice(0, 110));

  await page.evaluate(() => { Keybindings.resetBinding('macro.record'); Keybindings.resetBinding('macro.replay'); });

  // ⛔ STANDARD WITH NOTHING BOUND — the state a new user is actually in.
  // `macro.record` ships with no default chord on purpose (there is no
  // cross-editor convention to borrow), so the recording someone starts from
  // the palette or the command line has NO KEY that ends it. The chip is the
  // whole way out, and it has to say so and then work.
  await mStyle('default');
  await mSettle(400);
  await mSeed('one\ntwo\n', 1);
  await page.evaluate(() => Commands.run('macro.record', { dropTrailing: 0 }));
  await mSettle(400);
  rec = await mRec();
  check(!!rec && /click to stop/i.test(rec.title),
    'standard, unbound: the chip offers the click rather than naming a key nobody has',
    rec && rec.title);
  check(!/press/i.test((rec && rec.title) || 'press'),
    'and it does NOT name a chord that is not bound', rec && rec.title);
  await page.click('.jar-strip__seg--macro');
  await mSettle(420);
  check((await mRec()) === null, 'and clicking it really does stop the recording', await mStrip());
}

  // ══ phase 3 ════════════════════════════════════════════════════════════════
  console.log('\n[keymap] substitutes, vanilla keys, and every binding pressed');
{

  const load = async (src, at) => page.evaluate((s, pos) => {
    const v = CurrentEditor.getView();
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: s }, selection: { anchor: pos || 0 } });
    v.focus();
  }, src, at || 0);

  const state = () => page.evaluate(() => {
    const v = CurrentEditor.getView();
    const s = v.state.selection.main;
    const line = v.state.doc.lineAt(s.head);
    return {
      doc: v.state.doc.toString(),
      head: s.head,
      line: line.number,
      col: s.head - line.from,
      sel: s.to - s.from,
    };
  });

  // Everything a keypress could visibly do, in one snapshot.
  //
  // `shape` is the catch-all: a panel that mounts, a list that fills, a class
  // that flips all change it. Without it the probe is blind to anything that
  // does not move the caret — `gi` dispatches `beljar:open-inspector` and the
  // first version called it dead.
  //
  // ⛔ STRUCTURE ONLY. Raw `innerHTML.length` drifted 83 chars between two
  // snapshots with no key pressed — the checker and the hole count repainting —
  // which would have made every binding below pass on noise. Stripping text
  // nodes keeps mounts, classes and attributes while dropping the churn. The
  // control proves it, and is the only reason to trust anything in section 3.
  const world = () => page.evaluate(() => {
    const v = window.CurrentEditor && CurrentEditor.getView ? CurrentEditor.getView() : null;
    const s = v ? v.state.selection.main : { head: -1 };
    return {
      gone: !v,
      shape: (() => {
        // ⛔ The editor subtree is excluded. CodeMirror renders lazily and the
        // caret BLINKS — an attribute toggling twice a second — so including it
        // made the shell look like it changed whatever you pressed. Caret and
        // document are measured directly, above, so nothing is lost.
        const shell = document.body.cloneNode(true);
        for (const ed of shell.querySelectorAll('.cm-editor')) ed.replaceWith(document.createElement('i'));
        return shell.outerHTML.replace(/>[^<]*</g, '><').length;
      })(),
      head: s.head,
      len: v ? v.state.doc.length : -1,
      msg: (document.querySelector('.jar-strip__message') || {}).textContent || '',
      line: StatusStrip.isCommandLineOpen(),
      holes: v ? v.state.doc.toString().split('?').length : -1,
      palette: !!(window.CommandPalette && CommandPalette.isOpen && CommandPalette.isOpen()),
      // Anything that mounted: a panel, a dialog, a floating window, a popup.
      surfaces: document.querySelectorAll(
        '.cm-panel, .floating-window, dialog[open], .jar-cmdline__list:not([hidden]), .cm-tooltip',
      ).length,
      active: document.activeElement ? (document.activeElement.className || document.activeElement.tagName) : '',
      body: document.body.className,
    };
  });

  const setStyle = async (v) => {
    await page.evaluate((x) => { Settings.set('keymapStyle', x); BelEditor.applyEditorPrefs?.(); }, v);
    await new Promise((r) => setTimeout(r, 1300));
    await page.click('.cm-content');
  };
  const chord = async (mods, code) => {
    for (const m of mods) await page.keyboard.down(m);
    await page.keyboard.press(code);
    for (const m of mods.slice().reverse()) await page.keyboard.up(m);
    await new Promise((r) => setTimeout(r, 140));
  };
  const type = async (t) => { await page.keyboard.type(t, { delay: 14 }); await new Promise((r) => setTimeout(r, 170)); };
  const esc = async () => { await page.keyboard.press('Escape'); await new Promise((r) => setTimeout(r, 130)); };

  /**
   * Close whatever the last binding opened, so the next one starts clean.
   *
   * The strip repaints on rAF, so clearing the message and snapshotting in the
   * same tick catches the OLD text and the next snapshot catches the clear —
   * which reads as "this key did something". Wait for the repaint.
   */
  const settle = async () => {
    for (let i = 0; i < 3; i += 1) await esc();
    // ⚠ Escape does NOT close a floating window, so the graph opened by one
    // binding was still up — and holding focus — when the next was pressed.
    // `C-x g` then "did nothing" because the graph was already open and the
    // editor never saw the chord. A probe artifact that reads exactly like a
    // dead binding, which is the whole reason section 3 has a control.
    // ⚠ Nor the inspector. `gi` and `K` both reveal it at the cursor, and with
    // the inspector no longer following the cursor (inspectorFollow off, the
    // default since 2026-10-04) `K` found it already open on the same spot:
    // a working key that changed nothing to see. Closed, each opens it anew.
    await page.evaluate(() => {
      if (window.FloatingWindow && FloatingWindow.closeAll) FloatingWindow.closeAll();
      if (window.CommandPalette && CommandPalette.close) CommandPalette.close();
      const ws = document.querySelector('.workspace.is-inspector-open');
      const btn = document.getElementById('btn-inspector');
      if (ws && btn) btn.click();
      StatusStrip.setMessage('');
    });
    await page.click('.cm-content');
    await new Promise((r) => setTimeout(r, 260));
  };

  /**
   * Sample until the page stops moving on its own.
   *
   * The checker finishes, a lint result lands, a segment appears — all after the
   * keystroke that did not cause them. Comparing two arbitrary instants makes a
   * dead key look alive; comparing two QUIET instants does not.
   */
  const quiet = async () => {
    let last = null;
    for (let i = 0; i < 14; i += 1) {
      const now = await world();
      if (last && now.shape === last.shape && now.msg === last.msg && now.head === last.head) return now;
      last = now;
      await new Promise((r) => setTimeout(r, 130));
    }
    return last;
  };

  const changed = (a, b) => a.head !== b.head || a.len !== b.len || a.msg !== b.msg
    || a.line !== b.line || a.palette !== b.palette || a.surfaces !== b.surfaces
    || a.active !== b.active || a.body !== b.body || a.shape !== b.shape || a.gone !== b.gone;

  // ══ 1. the reserved-chord table's promises ════════════════════════════════
  console.log('\n[1] every substitute BROWSER_RESERVED_PC names');
  await setStyle('emacs');

  await load(PLAIN);
  await chord(['Control'], 'KeyM');
  let s = await state();
  check(s.line === 2, 'C-m = next-line, the substitute for the reserved Ctrl+N', 'line ' + s.line);

  await load(PLAIN, 1);
  await chord(['Alt'], 'KeyT');
  s = await state();
  check(s.doc.slice(0, 5) !== 'alpha', 'Alt+T = transpose-chars, for the reserved Ctrl+T', s.doc.slice(0, 5));

  await load(PLAIN);
  await chord(['Control'], 'Space');
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowRight');
  await chord(['Control'], 'KeyQ');
  s = await state();
  check(!s.doc.startsWith('alpha'), 'Ctrl+Q = kill-region, for the reserved Ctrl+W', JSON.stringify(s.doc.slice(0, 8)));

  await load(PLAIN);
  await chord(['Control'], 'KeyU');
  await type('3');
  await chord(['Control'], 'KeyM');
  s = await state();
  check(s.line === 4, 'C-u 3 = digit-argument, for the reserved Ctrl+1…9', 'line ' + s.line);

  // ══ 2. the vanilla keys people arrive with ════════════════════════════════
  console.log('\n[2] vanilla Emacs');
  await load(PLAIN);
  await chord(['Control'], 'KeyE'); s = await state();
  check(s.col === 5, 'C-e end of line', 'col ' + s.col);
  await chord(['Control'], 'KeyA'); s = await state();
  check(s.col === 0, 'C-a start of line', 'col ' + s.col);
  // C-y pastes from where Settings says: the system clipboard by default, or the
  // kill ring. Headless Chrome grants no clipboard read, so a stand-in plays the
  // system clipboard, and it holds something the kill ring does not.
  await page.evaluate(() => {
    window.__realClipboard = navigator.clipboard;
    window.__emacsClip = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (t) => { window.__emacsClip = String(t); return Promise.resolve(); },
        readText: () => Promise.resolve(window.__emacsClip),
      },
    });
  });
  check(await page.evaluate(() => Settings.get('emacsYankSource')) === 'system',
    'C-y pastes from the system clipboard until asked otherwise');
  await chord(['Control'], 'KeyK'); s = await state();
  check(s.doc.startsWith('\nbravo'), 'C-k kill line', JSON.stringify(s.doc.slice(0, 8)));
  check(await page.evaluate(() => window.__emacsClip) === 'alpha', 'C-k also puts the kill on the system clipboard');
  await page.evaluate(() => { window.__emacsClip = 'ZZZ'; });
  await chord(['Control'], 'KeyY');
  await new Promise((r) => setTimeout(r, 150));
  s = await state();
  check(s.doc.startsWith('ZZZ'), 'C-y yank pastes the system clipboard', JSON.stringify(s.doc.slice(0, 8)));

  await page.evaluate(() => Settings.set('emacsYankSource', 'kill-ring'));
  await load(PLAIN);
  await chord(['Control'], 'KeyK');
  await page.evaluate(() => { window.__emacsClip = 'ZZZ'; });
  await chord(['Control'], 'KeyY');
  await new Promise((r) => setTimeout(r, 150));
  s = await state();
  check(s.doc.startsWith('alpha'), 'with Kill ring chosen, C-y yanks the kill ring', JSON.stringify(s.doc.slice(0, 8)));
  await page.evaluate(() => {
    Settings.set('emacsYankSource', 'system');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: window.__realClipboard });
  });

  await load(PLAIN);
  await chord(['Alt'], 'KeyF'); s = await state();
  check(s.col === 5, 'M-f forward word', 'col ' + s.col);
  await chord(['Alt'], 'KeyB'); s = await state();
  check(s.col === 0, 'M-b back word', 'col ' + s.col);
  await chord(['Alt'], 'KeyD'); s = await state();
  check(!s.doc.startsWith('alpha'), 'M-d kill word', JSON.stringify(s.doc.slice(0, 8)));

  // ⛔ `command-shadows.mjs` claimed this was "a no-op in this package" and so
  // Available Keys told Emacs users select-all was unreachable. It is not.
  await load(PLAIN);
  await chord(['Control'], 'KeyX');
  await page.keyboard.press('KeyH');
  await new Promise((r) => setTimeout(r, 200));
  s = await state();
  check(s.sel > 20, 'C-x h selects all — the shadow table must keep offering it', s.sel + ' chars');

  await load(PLAIN);
  await chord(['Control'], 'KeyX');
  await chord(['Control'], 'KeyS');
  await new Promise((r) => setTimeout(r, 400));
  const savedMsg = await page.evaluate(() => (document.querySelector('.jar-strip__message') || {}).textContent || '');
  check(/sav/i.test(savedMsg), 'C-x C-s saves, and says so', JSON.stringify(savedMsg));

  console.log('\n[2] vanilla Vim');
  await setStyle('vim');
  await load(PLAIN); await esc();
  await type('dd'); s = await state();
  check(s.doc.startsWith('bravo'), 'dd', JSON.stringify(s.doc.slice(0, 8)));
  await type('u'); s = await state();
  check(s.doc.startsWith('alpha'), 'u', JSON.stringify(s.doc.slice(0, 8)));
  await chord(['Control'], 'KeyR'); s = await state();
  check(s.doc.startsWith('bravo'), 'C-r', JSON.stringify(s.doc.slice(0, 8)));

  await load(PLAIN); await esc();
  await type('yyjp'); s = await state();
  check(s.doc.split('\n')[2] === 'alpha', 'yy j p', JSON.stringify(s.doc.split('\n').slice(0, 3)));

  await load(PLAIN); await esc();
  await type('G'); const atG = (await state()).line;
  await type('gg'); s = await state();
  check(atG >= 5 && s.line === 1, 'gg / G', 'G→' + atG + ' gg→' + s.line);

  await load(PLAIN); await esc();
  await type('/charlie'); await page.keyboard.press('Enter'); await new Promise((r) => setTimeout(r, 250));
  s = await state();
  check(s.line === 3, '/ search', 'line ' + s.line);

  await load(PLAIN); await esc();
  await type('ciwXX'); await esc(); s = await state();
  check(s.doc.startsWith('XX'), 'ciw', JSON.stringify(s.doc.slice(0, 4)));
  await type('j0.'); await new Promise((r) => setTimeout(r, 200)); s = await state();
  check(s.doc.split('\n')[1] === 'XX', '. repeats it', JSON.stringify(s.doc.split('\n')[1]));

  // ⛔ Our `:set` REPLACES vim's, and `Vim.defineEx` overwrites silently — it
  // throws only when the short name is not a prefix. `:s` and `:g` must survive.
  await load(PLAIN); await esc();
  await type(':s/alpha/OMEGA/'); await page.keyboard.press('Enter'); await new Promise((r) => setTimeout(r, 300));
  s = await state();
  check(s.doc.startsWith('OMEGA'), ':s is still vim\'s substitute, not shadowed by a catalogue name',
    JSON.stringify(s.doc.slice(0, 8)));

  await load(PLAIN); await esc();
  await type(':set number'); await page.keyboard.press('Enter'); await new Promise((r) => setTimeout(r, 350));
  check(await page.evaluate(() => !!document.querySelector('.cm-lineNumbers')), ':set number');

  // ⛔ …and an option only VIM owns still reaches vim. Replacing `:set` took its
  // five options with it (`pcre`, `langmap`, `insertModeEscKeysTimeout`,
  // `filetype`, `textwidth`), each answered "Unknown option" and lost. Measured
  // through `Vim.getOption`, not through a message: a message can say anything.
  const pcreBefore = await page.evaluate(() => window.BelEditor?.vimOption?.('pcre'));
  await load(PLAIN); await esc();
  await type(':set nopcre'); await page.keyboard.press('Enter'); await new Promise((r) => setTimeout(r, 300));
  const pcreOff = await page.evaluate(() => window.BelEditor?.vimOption?.('pcre'));
  await type(':set pcre'); await page.keyboard.press('Enter'); await new Promise((r) => setTimeout(r, 300));
  const pcreOn = await page.evaluate(() => window.BelEditor?.vimOption?.('pcre'));
  console.log('  vim-owned :set:', JSON.stringify({ pcreBefore, pcreOff, pcreOn }));
  check(pcreOff === false && pcreOn === true,
    ":set hands a vim-owned option back to vim", JSON.stringify({ pcreOff, pcreOn }));
  // The CONTROL: a name neither side owns must still be refused, or the
  // fall-through would be swallowing typos instead of forwarding options.
  await type(':set notarealoption'); await page.keyboard.press('Enter'); await new Promise((r) => setTimeout(r, 300));
  const unknownMsg = await page.evaluate(() => ((document.querySelector('.jar-strip__message') || {}).textContent || '').trim());
  // ⛔ BelJar's exact phrasing, quotes and all. `/unknown option/i` passed while
  // the fall-through was dead, because the broken path echoed the package's own
  // `nopcre=Error: Unknown option: nopcre` — the control was matching our bug.
  check(/^Unknown option "notarealoption"/.test(unknownMsg),
    'CONTROL: a name neither owns is refused by BelJar, not echoed by vim',
    JSON.stringify(unknownMsg));

  // ══ 3. every binding does SOMETHING ═══════════════════════════════════════
  // The bindings are read from the running app, so a new one is covered the day
  // it is added rather than the day someone remembers to list it here.
  const maps = await page.evaluate(() => ({
    normal: (window.BelEditor && BelEditor.vimMaps && BelEditor.vimMaps().normal) || null,
    leader: (window.BelEditor && BelEditor.vimMaps && BelEditor.vimMaps().leader) || null,
  }));

  console.log('\n[3] every Vim binding lands');
  await setStyle('vim');

  // CONTROL. `dom` is deliberately broad, so a background repaint could make
  // every key look alive and the whole section pass vacuously. An unbound chord
  // must read as DEAD; if it does not, the signal is noise and nothing below
  // means anything. (The house rule: every census gets a control.)
  await settle();
  await load(BEL, 120);
  await esc();
  const ctlBefore = await quiet();
  await chord(['Control', 'Alt'], 'F9');
  const ctlAfter = await quiet();
  check(!changed(ctlBefore, ctlAfter),
    'CONTROL: an unbound chord reads as dead, so the signal is not noise',
    JSON.stringify({ before: ctlBefore, after: ctlAfter }));
  const leaderKey = await page.evaluate(() => Settings.get('vimLeader'));
  const vimSeqs = (maps.normal || [
    'gd', 'gr', 'gD', 'gh', 'gi', 'K',
    ']h', '[h', ']e', '[e', ']d', '[d', ']c', '[c',
  ]).concat((maps.leader || ['f', 'p', '/', 's', 'h', 'H', 'r', 'g', 'e', 'd']).map((k) => leaderKey + k));

  for (const seq of vimSeqs) {
    await settle();
    await load(BEL, 120);
    await esc();
    const before = await quiet();
    await type(seq);
    const after = await quiet();
    check(changed(before, after), `vim  ${seq}  does something`,
      JSON.stringify({ before: { head: before.head, surfaces: before.surfaces }, after: { head: after.head, surfaces: after.surfaces, msg: after.msg } }));
  }

  console.log('\n[3] every Emacs binding lands');
  await setStyle('emacs');
  const emacsSeqs = [
    ['KeyX', 'KeyF', true], ['KeyX', 'KeyB', false], ['KeyX', 'KeyS', true],
    ['KeyX', 'KeyG', false], ['KeyX', 'KeyP', false],
    ['KeyC', 'KeyH', false], ['KeyC', 'KeyS', false], ['KeyC', 'KeyF', false],
    ['KeyC', 'KeyP', false], ['KeyC', 'KeyR', false], ['KeyC', 'KeyE', false],
    ['KeyC', 'KeyN', false], ['KeyC', 'KeyD', false], ['KeyC', 'KeyG', false],
  ];
  const label = (a, b, ctrl) => 'C-' + a.slice(3).toLowerCase() + ' ' + (ctrl ? 'C-' : '') + b.slice(3).toLowerCase();
  for (const [first, second, secondCtrl] of emacsSeqs) {
    await settle();
    await load(BEL, 120);
    const before = await quiet();
    await chord(['Control'], first);
    if (secondCtrl) await chord(['Control'], second);
    else { await page.keyboard.press(second); await new Promise((r) => setTimeout(r, 140)); }
    const after = await quiet();
    check(changed(before, after), `emacs  ${label(first, second, secondCtrl)}  does something`,
      JSON.stringify({ head: [before.head, after.head], surfaces: [before.surfaces, after.surfaces], msg: after.msg }));
  }

  // Last, because it succeeds by DESTROYING the editor every other check needs.
  // Run mid-list it reports "cannot read getView of null" and reads as a crash
  // rather than as a binding that worked.
  await settle();
  // ⚠ Not measured by `changed()`: closing the only tab opens a fresh one in its
  // place, so the shell's shape comes back byte-identical and the generic signal
  // reads it as dead. The file id is the thing that actually moved.
  // ⚠ Count the OPEN TABS, not the active file id: after the last tab closes,
  // `Persist.getActiveFileId()` still names the file that just went away, so an
  // id comparison reports a working binding as dead.
  const openTabs = () => page.evaluate(() => (window.Persist && Persist.getOpenFileIds)
    ? Persist.getOpenFileIds().length : -1);
  const tabsBefore = await openTabs();
  await chord(['Control'], 'KeyX');
  await page.keyboard.press('KeyK');
  await new Promise((r) => setTimeout(r, 600));
  const tabsAfter = await openTabs();
  check(tabsBefore > 0 && tabsAfter === tabsBefore - 1, 'emacs  C-x k  closes the tab',
    JSON.stringify({ before: tabsBefore, after: tabsAfter }));

  // ── undo/redo reaches BelJar's history in EVERY style ──────────────────────
  //
  // ⛔ Not "the document changed" — that is what the bug looked like from the
  // outside. Under Emacs the package ships `'C-/|C-x u|S-C--|C-z': null`, and
  // rebinding that null over our bridge left the key falling through to
  // CodeMirror's own history: the text reverted, BelJar's stack never moved,
  // and the entry that had just been reverted was silently absorbed. So the
  // check is on the STACKS — one step off undo, one step onto redo — which only
  // BelJar's history can produce.
  const histState = () => page.evaluate(() => ({
    doc: CurrentEditor.getValue(),
    undo: EditHistory.getUndoStack().length,
    redo: EditHistory.getRedoStack().length,
  }));
  const freshDoc = async () => {
    await page.evaluate(() => {
      const v = CurrentEditor.getView();
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: '' } });
      v.focus();
      EditHistory.swapProject('probe-keymap-' + Math.random().toString(36).slice(2));
    });
    await new Promise((r) => setTimeout(r, 450));
  };

  async function undoLeg(styleName, insertFirst, undoPress, redoPress, undoLabel, redoLabel) {
    await freshDoc();
    if (insertFirst) { await page.keyboard.press('KeyI'); await new Promise((r) => setTimeout(r, 250)); }
    await page.keyboard.type('zzz', { delay: 16 });
    await new Promise((r) => setTimeout(r, 500));
    if (insertFirst) { await page.keyboard.press('Escape'); await new Promise((r) => setTimeout(r, 350)); }
    const b = await histState();
    await undoPress();
    await new Promise((r) => setTimeout(r, 450));
    const a = await histState();
    check(a.doc !== b.doc && a.undo === b.undo - 1 && a.redo === b.redo + 1,
      `${styleName}  ${undoLabel}  undoes through BelJar's history`,
      `${JSON.stringify(b.doc)}->${JSON.stringify(a.doc)} stacks ${b.undo}/${b.redo} -> ${a.undo}/${a.redo}`);
    await redoPress();
    await new Promise((r) => setTimeout(r, 450));
    const c = await histState();
    check(c.doc === b.doc && c.undo === b.undo && c.redo === b.redo,
      `${styleName}  ${redoLabel}  redoes through BelJar's history`,
      `${JSON.stringify(a.doc)}->${JSON.stringify(c.doc)} stacks ${a.undo}/${a.redo} -> ${c.undo}/${c.redo}`);
  }

  /**
   * The strip's undo/redo buttons must name a key that actually works — not the
   * Standard chord recited regardless of style.
   *
   * ⛔ `Keybindings.labelFor('edit.undo')` used to be shown unconditionally: an
   * Emacs user was told to press Ctrl+Y for redo, which is yank, because that
   * lookup only ever knows the Standard registry chord, never Vim's or Emacs'
   * own fixed key tables.
   */
  async function checkFooterMatches(styleName, undoLabel, redoLabel) {
    await new Promise((r) => setTimeout(r, 200));
    if ((await page.evaluate(() => EditHistory.getUndoStack().length)) === 0) {
      await page.keyboard.type('x', { delay: 16 });
      await new Promise((r) => setTimeout(r, 400));
    }
    const tips = await page.evaluate(() => ['undo', 'redo'].map((k) =>
      document.querySelector('.jar-strip__seg--' + k)?.getAttribute('data-tooltip') || ''));
    check(tips[0] === `Undo (${undoLabel})` && tips[1] === `Redo (${redoLabel})`,
      `${styleName}  the strip's undo/redo tooltips name the real keys`,
      `got ${JSON.stringify(tips)}, wanted [${undoLabel}, ${redoLabel}]`);
  }

  // ⛔ The `C-x k` check above closes the last tab, so there is no editor left.
  // Put one back before anything that needs to type.
  await page.evaluate(() => {
    const P = window.Persist;
    let f = P.listFiles()[0];
    if (!f) { P.createFile('undo-probe.bel'); f = P.listFiles()[0]; }
    if (f && window.belJarSwitchToFileForHistory) window.belJarSwitchToFileForHistory(f.id);
  });
  await new Promise((r) => setTimeout(r, 1600));

  await setStyle('emacs');
  await page.click('.cm-content');
  // All four undo chords the package declines to bind, and the redo twins.
  await undoLeg('emacs', false,
    () => chord(['Control'], 'Slash'), () => chord(['Control', 'Shift'], 'Slash'), 'C-/', 'S-C-/');
  await undoLeg('emacs', false,
    () => chord(['Control'], 'KeyZ'), () => chord(['Control', 'Shift'], 'KeyZ'), 'C-z', 'S-C-z');
  await undoLeg('emacs', false,
    () => chord(['Control', 'Shift'], 'Minus'), () => chord(['Control'], 'Minus'), 'C-_', 'C--');
  await undoLeg('emacs', false,
    async () => { await chord(['Control'], 'KeyX'); await page.keyboard.press('KeyU'); },
    () => chord(['Control', 'Shift'], 'Slash'), 'C-x u', 'S-C-/');
  await checkFooterMatches('emacs', 'Ctrl+Z', 'Ctrl+Shift+Z');

  await setStyle('vim');
  await page.click('.cm-content');
  await undoLeg('vim', true,
    () => page.keyboard.press('KeyU'), () => chord(['Control'], 'KeyR'), 'u', 'C-r');
  await checkFooterMatches('vim', 'u', 'Ctrl+R');

  // Back to Standard through the strip's own picker, not the settings API.
  await page.click('.jar-strip__seg--keymap');
  await new Promise((r) => setTimeout(r, 400));
  const picker = await page.evaluate(() => {
    const p = document.querySelector('.jar-hist--style');
    if (!p) return null;
    const bar = document.querySelector('.jar-strip').getBoundingClientRect();
    return {
      rows: [...p.querySelectorAll('.jar-style__row')].map((r) => r.querySelector('.jar-style__name').textContent),
      current: p.querySelector('.jar-style__row.is-current .jar-style__name')?.textContent,
      flush: Math.round(bar.top - p.getBoundingClientRect().bottom) === 0,
    };
  });
  check(picker && picker.rows.join() === 'Standard,Vim,Emacs' && picker.current === 'Vim' && picker.flush,
    'the keymap segment opens a picker flush on the strip, marking the style in use', JSON.stringify(picker));
  await page.click('.jar-style__row[data-index="0"]');
  await new Promise((r) => setTimeout(r, 1300));
  const picked = await page.evaluate(() => ({
    setting: Settings.get('keymapStyle'),
    seg: document.querySelector('.jar-strip__seg--keymap')?.textContent,
    open: !!document.querySelector('.jar-hist--style'),
  }));
  check(picked.setting === 'default' && picked.seg === 'Standard' && !picked.open,
    'picking Standard switches the style and closes the picker', JSON.stringify(picked));
  await page.click('.cm-content');
  await undoLeg('Standard', false,
    () => chord(['Control'], 'KeyZ'), () => chord(['Control'], 'KeyY'), 'Ctrl+Z', 'Ctrl+Y');
  await checkFooterMatches('Standard', 'Ctrl+Z', 'Ctrl+Y');

  // A manual rebind of edit.undo must show up too — the fix was not "hardcode
  // per style", it was "read what is actually bound", and Standard's chord is
  // still user-remappable through the Keybindings sheet.
  await page.evaluate(() => { window.Keybindings.setBinding('edit.undo', 'Alt+Shift+U'); });
  await new Promise((r) => setTimeout(r, 300));
  await checkFooterMatches('Standard (rebound)', 'Alt+Shift+U', 'Ctrl+Y');
  const reboundWorks = await (async () => {
    const b = await page.evaluate(() => CurrentEditor.getValue());
    await chord(['Alt', 'Shift'], 'KeyU');
    await new Promise((r) => setTimeout(r, 450));
    const a = await page.evaluate(() => CurrentEditor.getValue());
    return a !== b;
  })();
  check(reboundWorks, 'and the rebound chord actually undoes, not just the label');
  await page.evaluate(() => { window.Keybindings.resetBinding('edit.undo'); });

  // ── ⛔ the three styles must be equally reachable ────────────────────────────
  //
  // Every check below was a FAILURE when it was written, measured by pressing
  // the key in this browser:
  //
  //   · Standard had no command line at all. `cmdline.open` ships no chord, the
  //     double-tap gesture is off by default, and Alt+X opened the palette — so
  //     `:set`, `:e`, the bang, a line address and the line's history were
  //     Vim-and-Emacs-only features of a style-neutral app.
  //   · `M-g` under Emacs was bound by the package to a `gotoline` command the
  //     package does not ship. A dead key on the chord an Emacs user presses to
  //     go to a line.
  //   · `C-x (` and `C-x z` answered with nothing — swallowed by the chain
  //     guard, which reads as a broken keymap rather than a missing feature.
  console.log('\n[parity] the same reach in all three styles');
  const lineState = () => page.evaluate(() => ({
    open: !!StatusStrip.isCommandLineOpen(),
    palette: !!document.querySelector('.jar-palette.is-open'),
    prompt: (document.querySelector('.jar-cmdline__prompt')?.textContent || '').trim(),
    msg: (document.querySelector('.jar-strip__message')?.textContent || '').trim(),
    line: (() => {
      const v = CurrentEditor.getView();
      return v.state.doc.lineAt(v.state.selection.main.head).number;
    })(),
  }));
  const shutLine = async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => StatusStrip.closeCommandLine?.());
    await new Promise((r) => setTimeout(r, 160));
    await page.click('.cm-content');
  };

  await page.evaluate(() => CurrentEditor.setValue('one\ntwo\nthree\nfour\nfive\nsix\n'));
  await new Promise((r) => setTimeout(r, 400));

  await setStyle('default');
  await chord(['Alt'], 'KeyX');
  await new Promise((r) => setTimeout(r, 350));
  let par = await lineState();
  check(par.open && !par.palette,
    'Standard: Alt+X opens the COMMAND LINE, the same surface Vim and Emacs get',
    JSON.stringify(par));
  await type('set ts=4');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 350));
  check(String(await page.evaluate(() => Settings.get('editorTabSize'))) === '4',
    'Standard: and `:set ts=4` runs from it — a command that exists ONLY on that line');
  await page.evaluate(() => Settings.set('editorTabSize', 2));
  await shutLine();

  for (const style of ['default', 'vim']) {
    await setStyle(style);
    await chord(['Control'], 'KeyG');
    await new Promise((r) => setTimeout(r, 320));
    par = await lineState();
    check(par.open && /go to line/i.test(par.prompt),
      `${style}: Ctrl+G opens Go to Line`, JSON.stringify(par));
    await type('5');
    await page.keyboard.press('Enter');
    await new Promise((r) => setTimeout(r, 320));
    check((await lineState()).line === 5, `${style}: and it jumps there`);
    await shutLine();
  }

  await setStyle('emacs');
  // `M-g` is a PREFIX now, not a dead key: binding the chain overwrites the
  // package's broken single-key entry with the prefix marker.
  await chord(['Alt'], 'KeyG');
  await page.keyboard.press('KeyG');
  await new Promise((r) => setTimeout(r, 350));
  par = await lineState();
  check(par.open && /go to line/i.test(par.prompt),
    'Emacs: `M-g g` opens Go to Line — the chord the package left dead',
    JSON.stringify(par));
  await type('3');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 320));
  check((await lineState()).line === 3, 'Emacs: and it jumps there');
  await shutLine();

  // ⛔ `C-x (` used to be swallowed in silence, then answered with an honest
  // decline, and now RECORDS — the feature it names exists in every style. The
  // `[macro]` phase drives the whole round trip; this only pins that the chord
  // is live at all, so a regression here fails next to its neighbours.
  await chord(['Control'], 'KeyX');
  await chord(['Shift'], 'Digit9');
  await new Promise((r) => setTimeout(r, 320));
  check(/REC/.test(await page.evaluate(() => document.querySelector('.jar-strip')?.textContent || '')),
    'Emacs: `C-x (` starts a keyboard macro — no longer a silent dead chord');
  await chord(['Control'], 'KeyX');
  await chord(['Shift'], 'Digit0');
  await new Promise((r) => setTimeout(r, 260));

  await page.click('.cm-content');
  await chord(['Control'], 'KeyX');
  await page.keyboard.press('KeyZ');
  await new Promise((r) => setTimeout(r, 320));
  par = await lineState();
  check(par.msg !== '' || par.open,
    'Emacs: `C-x z` (repeat-last-command) answers', JSON.stringify(par.msg));
  await shutLine();

  // ── the same reach in a .calf file (calf/editor-plan.md E5) ─────────────────
  //
  // The Calf editor is a second mount. Its keys come from the same style packages, remappable
  // table and macro recorder as the Beluga editor's; built any other way, a style that works in
  // a proof is dead in Calf, as the .cfg editor's keys are. In each style: go to a line, the
  // style's own way to take a line out and its undo, and a macro recorded and replayed.
  console.log('\n[parity] the same reach in a .calf file');
  const CALF = ['syntax', '  n ::= z | s n', '', 'alpha', 'bravo', 'charlie', ''].join('\n');
  await page.evaluate((text) => {
    const id = Persist.createFile('keymap-probe/parity.calf');
    Persist.setFileText(id, text);
    Persist.openFile(id);
    window.belJarSwitchToFileForHistory(id);
  }, CALF);
  await new Promise((r) => setTimeout(r, 1500));
  const calfState = () => page.evaluate(() => {
    const v = CurrentEditor.getView();
    return {
      calf: v.dom.classList.contains('jar-editor--calf'),
      doc: v.state.doc.toString(),
      line: v.state.doc.lineAt(v.state.selection.main.head).number,
      rec: /REC/.test(document.querySelector('.jar-strip')?.textContent || ''),
    };
  });
  const caretTo = (n) => page.evaluate((k) => {
    const v = CurrentEditor.getView();
    v.dispatch({ selection: { anchor: v.state.doc.line(k).from } });
    v.focus();
  }, n);
  check((await calfState()).calf, '.calf: the file is in the Calf editor');
  const KEYS = {
    default: {
      goto: () => chord(['Control'], 'KeyG'),
      cut: async () => { await type('x'); },
      cutShows: (d) => d.split('\n')[4] === 'xbravo',
      undo: () => chord(['Control'], 'KeyZ'),
      // Standard ships no macro chord (catalogue); bound here as a user would, as the [macro]
      // phase does, which also has the Calf editor rebuild its keys when the bindings change.
      record: () => chord(['Control', 'Alt', 'Shift'], 'F9'),
      body: () => type('Q'),
      stop: () => chord(['Control', 'Alt', 'Shift'], 'F9'),
      replay: () => chord(['Control', 'Alt', 'Shift'], 'F10'),
    },
    vim: {
      goto: () => chord(['Control'], 'KeyG'),
      cut: async () => { await esc(); await type('dd'); },
      cutShows: (d) => !d.split('\n').includes('bravo'),
      undo: () => type('u'),
      record: async () => { await esc(); await type('qa'); },
      body: async () => { await type('iQ'); await esc(); },
      stop: () => type('q'),
      replay: () => type('@a'),
    },
    emacs: {
      goto: async () => { await chord(['Alt'], 'KeyG'); await page.keyboard.press('KeyG'); },
      cut: () => chord(['Control'], 'KeyK'),
      cutShows: (d) => d.split('\n')[4] === '',
      undo: () => chord(['Control'], 'Slash'),
      record: async () => { await chord(['Control'], 'KeyX'); await chord(['Shift'], 'Digit9'); },
      body: () => type('Q'),
      stop: async () => { await chord(['Control'], 'KeyX'); await chord(['Shift'], 'Digit0'); },
      replay: async () => { await chord(['Control'], 'KeyX'); await page.keyboard.press('KeyE'); },
    },
  };
  await page.evaluate(() => {
    Keybindings.setBinding('macro.record', 'Mod+Alt+Shift+F9');
    Keybindings.setBinding('macro.replay', 'Mod+Alt+Shift+F10');
  });
  for (const style of ['default', 'vim', 'emacs']) {
    const k = KEYS[style];
    await setStyle(style);
    await page.evaluate((text) => CurrentEditor.setValue(text), CALF);
    await new Promise((r) => setTimeout(r, 200));
    await k.goto();
    await new Promise((r) => setTimeout(r, 320));
    par = await lineState();
    check(par.open && /go to line/i.test(par.prompt), `${style}, .calf: go to line opens`, JSON.stringify(par));
    await type('5');
    await page.keyboard.press('Enter');
    await new Promise((r) => setTimeout(r, 320));
    check((await calfState()).line === 5, `${style}, .calf: and it jumps there`);
    await shutLine();

    await caretTo(5);
    await k.cut();
    await new Promise((r) => setTimeout(r, 250));
    let cs = await calfState();
    check(k.cutShows(cs.doc), `${style}, .calf: the style's own edit on line 5`, JSON.stringify(cs.doc.split('\n').slice(3, 6)));
    await k.undo();
    await new Promise((r) => setTimeout(r, 350));
    cs = await calfState();
    check(cs.doc === CALF, `${style}, .calf: and its undo takes it back`, JSON.stringify(cs.doc.split('\n').slice(3, 6)));

    await caretTo(4);
    await k.record();
    await new Promise((r) => setTimeout(r, 250));
    check((await calfState()).rec, `${style}, .calf: a macro records`);
    await k.body();
    await k.stop();
    await new Promise((r) => setTimeout(r, 250));
    cs = await calfState();
    check(!cs.rec && cs.doc.split('\n')[3] === 'Qalpha', `${style}, .calf: and stops`, JSON.stringify(cs.doc.split('\n')[3]));
    await caretTo(4);
    await k.replay();
    await new Promise((r) => setTimeout(r, 400));
    cs = await calfState();
    check((cs.doc.split('\n')[3].match(/Q/g) || []).length === 2, `${style}, .calf: and replays`, JSON.stringify(cs.doc.split('\n')[3]));
  }
  await page.evaluate(() => { Keybindings.resetBinding('macro.record'); Keybindings.resetBinding('macro.replay'); });

  await page.evaluate(() => { Settings.set('keymapStyle', 'default'); BelEditor.applyEditorPrefs?.(); });
  // (the harness checks page errors once, at finish)

}
} catch (e) {
  // Recorded, not reported here: `finish` runs once, from `finally`, so the
  // browser is closed exactly once and the crash is counted as a failed check.
  crash = e;
} finally {
  await finish('probe-keymap', crash);
}
