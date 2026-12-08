# `.calf` in the editor: the plan

Today Calf is a Node tool: `node calf/calf.mjs file.calf --check`. The aim is a `.calf` file
in a BelJar project that is written, checked and read like a `.bel` file, with the Beluga it
elaborates to beside it. This is the IDE half of `docs/calf.md` §14 Phase 3, and §10's
"main-line file type, not a lab". The language does not change: the contract (D1 to D14) and
the Beluga that Calf writes stay as they are. D15 decides what the reading shows (section 6).

Status: built 2 December 2026, uncommitted. Dean took E1 to E5 as recommended the same day, and
then moved the Beluga reading into the output pane (E2). The reading was finished on 8 December
(section 5), and shows the Beluga with the checks Calf adds erased from the same day (section 6).
Section 1 is how things stood before.
`npm run probe:calf` holds the whole of it in Chrome; `probe:keymap` (its parity phase) and
`probe:undo` hold a `.calf` file to the editing every file has.

## 1. Where things stand

- **The elaborator** is `calf/calf.mjs`: `translate(src)` gives the Beluga and a line map (each
  Beluga line names the `.calf` line it came from), or a `Decline` at a line; `explain` turns
  Beluga's error into Calf's words at a `.calf` line. It is pure, but the file imports `node:fs`
  for its command line, so the browser cannot load it as it is.
- **The browser's checker** already has the call Calf needs: `BelugaClient.checkResult(code)`
  answers `{ ok, output }` on the worker, the shape `check` takes, only asynchronous.
- **The editor** has two mounts (`js/editor-src/editor.mjs`): the Beluga editor, and a small
  one for `.cfg` (`mountAuxEditor`), with its own linter and its lint kept per tab
  (`cfgTabLint` in `js/app/app.mjs`). `.cfg` is the precedent for a file type that is not
  Beluga.
- **What a `.calf` file meets today.** It opens in the Beluga editor: Beluga's parser and
  semantic engine run on it, and greedy aliases rewrite `->` as `→` while you type. Import and
  upload drop it (`projectEntriesFromPickerFiles` keeps only Beluga and `.cfg` files). Storage
  leaves its text alone, sync and sharing carry it like any file, and the share page shows it as
  plain text.
- **The `.cfg` editor has no Vim or Emacs.** Its extensions leave out the keymap styles, the
  macro recorder and the bracket keymap. A `.calf` file built the same way would break the
  standing rule that the three styles are equally reachable (`docs/COMMANDS.md`).

## 2. Decisions

**E1. Highlighting: from the reader, not a Lezer grammar.** `docs/calf.md` §10 makes a Lezer
`calf.grammar` the default, and asks for a reason before a second parser stack. The reason now
exists: D14 built the reader, and it is the truth about what a `.calf` file says. A grammar
would be a second reader of the same language, and two readers drift. Instead, the highlighter
is a line tokenizer (CodeMirror's `StreamLanguage`) built from the reader's own token pattern
and word list, exported from it, so there is one definition. It colours keywords, the rule bar
and the rule's name, comments, names and symbols, and it works on text that does not parse,
which is most text while you type. Recommended. The question comes back with the tree reading
(§11.2): drawing the part of a proof that parsed needs a parser that recovers from errors, and
Lezer is one. That is the next plan's.

**E2. Where the Beluga reading goes: a column to the right of the Calf text.** This is how the
genre does it: VS Code's Markdown preview to the side, Overleaf's PDF, Lean's infoview. It is
also §15's three-column test with the paper left out. The column is read-only and highlighted as
Beluga. A command in the palette's View section shows and hides it, as `Toggle Explorer` does a
panel, and the choice is remembered per device. The cursor on a Calf line tints the Beluga lines it made; a click on a Beluga line moves
the cursor to its Calf line. When the text does not elaborate, the column keeps the last
elaboration that did, marked stale (§11.2), instead of going blank. The alternative is a fifth
side panel beside Explorer, Inspector, Library and Harpoon. It is cheaper, since panels already
open, resize and come back, but it opens on the left, away from the text. Recommended: the
column.

*Changed by Dean, 2 December, once it was built:* the reading goes in the output pane, in place
of the REPL, while a `.calf` file is open. A `.calf` file's output is its Beluga, and nothing
runs in the REPL for it. The column had split an editor that already shares the window with
the output pane, so each half was narrow and long lines ran off its edge. The pane is there
whenever the file is, so the toggle and its setting went. Everything else above stands: read-only,
highlighted, linked both ways, stale rather than blank. On a Beluga file the pane is the REPL
again, its transcript as it was; a run that would answer only in the REPL (Run Project) and
Clear Output are not offered while a `.calf` file is open.

**E3. A `.calf` file stands alone.** It elaborates and checks by itself. It is not in a `.cfg`,
its theorems are not visible to `.bel` files, and it cannot cite theorems in them. Citing
across would need Calf to read Beluga's declarations, which is a rule Dean has not designed.
Recommended, for this plan.

**E4. No aliases in `.calf`.** Unicode and ASCII spellings of one token are deferred (S3). The
reader treats `->` and `→` as different tokens, so an alias that rewrote one as the other would
change what a line says. Glyph ligatures in the font change only what is drawn, and stay.
Recommended until S3 is decided.

**E5. What editing gets now.** Everything that is not Beluga: Vim, Emacs and Standard, undo
through `EditHistory`, macros, search, brackets, folding by indentation, Enter keeping the
indentation (one step further after `proof`, `case`, a split line, `syntax` and `notation`), the
editor's settings and themes. Nothing that needs Calf's names: completing rule, theorem and fact
names, go to definition, hover, rename, format. Those need names from text that does not parse,
which is E1's question again. A command that does not work on a `.calf` file is not offered
there. Recommended.

Settled already, not asked: checking is live, after a pause in typing, as for `.bel`. Calf's own
refusals come from the main thread (the reader is pure and quick); Beluga's run on the worker
(`docs/calf.md` §10), and only on text Calf accepted. A result for text that has since changed is
dropped. One error shows at a time, because both Calf and Beluga stop at the first.

## 3. Steps

Each step ends green on `npm test` and the probes it names.

1. **The elaborator in the browser.** The pure part moves to `js/editor-src/calf/` (the domain
   folder §10 names), with `checkAsync` beside `check`. `calf/calf.mjs` keeps the command line
   and the Node checker, and imports the rest, so the tests and `calf/evidence/` stay where they
   are. A test holds that nothing under `js/editor-src/calf/` imports `node:`. The bundle builds.
2. **The file type.** `isCalfPath` in `project-paths.mjs`. Import and upload keep `.calf` files;
   the explorer shows them; storage still leaves their text alone (a test holds it, now that it
   is a rule and not an accident). The share page shows them plainly, as now, and highlights them
   once the highlighter exists (E1).
3. **The editor.** `baseExtensions` is split: the editing that every file gets (keymap styles,
   macros, brackets, history, search, selection, the paste filter) and the Beluga layer. The
   Calf mount takes the first, then the highlighter (E1), folding and indentation, and no
   aliases. This touches the Beluga editor, which ships, so the gate is the whole of
   `npm run probe` (keymap and undo included), plus a `.calf` pass in `probe:keymap`'s parity
   phase and in `probe:undo`.
4. **Checking.** On a pause: `translate`; a decline is a diagnostic at its line; otherwise
   `checkResult` on the worker, then `explain`, then a diagnostic at the `.calf` line, or
   accepted. The lint reaches the strip, the tab and the explorer as `.cfg`'s does
   (`cfgTabLint` becomes one table of non-Beluga lint). A new `npm run probe:calf` types a
   seeded fault into `vsound-fixed.calf` in Chrome and sees the error at the `.calf` line, in
   Calf's words; then it fixes the fault and sees the file checked.
5. **The Beluga reading** (E2): read-only, highlighted, stale when the text does not elaborate,
   lines linked both ways through the line map, in the output pane. `probe:calf` grows to
   cover it in both themes, with painted pixels for the tint.
6. **Documents.** `docs/calf.md` §10 and §14 Phase 3 status, `docs/CODEMAP.md`, `docs/UI.md`
   for the reading, `docs/COMMANDS.md` for what is not offered, `AGENTS.md` for `probe:calf`.

My estimate is three to four sessions: one for steps 1 and 2, one for step 3 with its probes,
one for steps 4 and 5, and the rest for what the probes find. Step 3 carries the risk, because
it is the only one that changes the Beluga editor.

## 4. Not in this plan

- The tree reading, and §11's shared selection and value-granular source map. The line map
  links lines to lines; §9 asks for values, and that is the correspondence plan.
- Holes (`?`), Harpoon, Orca and case completion on `.calf` files. The language has no holes yet.
- Completion, hover, go to definition, rename and format in Calf (E5).
- `.calf` in a `.cfg`, citations between `.calf` and `.bel` (E3), and checking only the theorems
  that changed. Every check is of the whole file, which is fine at tutorial sizes;
  §11.3's incremental elaboration comes with the correspondence plan.
- Library records and tutorials in Calf (§11.4), and publishing a `.calf` file for the verifier.
- Contexts, T1 to T5: the language, not the editor.

## 5. The reading, finished (8 December)

Dean asked for the reading in glyphs, a Download where the REPL's Clear is, and the links both
ways done well. What it does now, beyond section 3's step 5:

- **Glyphs.** The reading draws Beluga as the Beluga editor does, `⊢ → ⇒` from the alias table
  (`readingGlyphs` and `spellBeluga` in `js/editor-src/calf/reading-model.mjs`), and an edit to
  the table redraws it. The glyphs are characters, not a font's ligatures, so what is copied
  and downloaded is what is drawn; Beluga accepts it (`tests/test-calf-beluga.mjs` §8). E4
  stands: the Calf text gets no aliases. A long line wraps under its own indent.
- **Download.** A download button in the pane's header, where the REPL's Clear is, and
  Download Beluga (`calf.download-beluga`) in the palette while the file has elaborated. It
  saves the reading as shown, as `NAME.bel`.
- **Links by construct.** The line map names the one Beluga line a construct starts at; the
  reading answers for the whole construct (`readingLinks`): a rule with its premises, bar and
  conclusion, a case with the rule drawn under it, a theorem's statement over its lines. The
  caret on a premise tints its constructor. The pointer on a Beluga line tints the Calf lines
  it came from. A click lands as every jump does: the caret at the line's first word, the
  flash, the jump list. The reading scrolls only when no linked line is in view.
- **Beluga's own words.** The Calf line carries Calf's words, as before. The reading underlines
  the term Beluga named, with Beluga's message on hover, in glyphs. The Calf line's message is
  on hover too, in the frame Beluga files use. Neither is a hover over names (E5).
- **Menus.** The reading: Go to Calf Line N, Copy, Copy All, Download. The Calf editor: the
  editing every file has, and Download Beluga.
- **Stale.** "line N" in the note goes to line N.
- **Moving.** Next and Previous Declaration and Case step through Calf's layout
  (`calfNavPoints`): `syntax`, `notation`, `theorem`, `lemma`, and each `case`.
- **Not offered, more.** Reindent (a `.calf` file's indentation is what it says, D14:
  reindenting guesses it from the line above, and could change a proof), unfinished proofs,
  the hole count and the goal at the caret. These were offered before, because the commands
  the editor attaches itself did not ask what it lacks (`docs/COMMANDS.md`).
- **Fixed on the way.** A new, empty `.calf` file showed an error before its first word; now it
  is not checked, and the pane says what will be there. Library > Insert was offered on a
  `.calf` or `.cfg` file, where it would paste Beluga. The Calf error's tooltip stayed after
  an edit.

`npm run probe:calf` holds each of these in Chrome.

## 6. Shown and checked (8 December)

Dean asked for the reading without the checks Calf adds, and a button for them, off at first.
The rules are the contract's D15 and E8; here is what the editor does with them.

- **Two forms.** `translate` returns the checked form, as before, and `shown`, the same proof
  with the checks erased, each with its own line map from the `.calf` lines. `readingForm` in
  `reading-model.mjs` gives either; the links, the glyphs, Copy All and Download take the form on
  screen. Beluga is given the checked form, always.
- **The button.** Lucide's shield-check, in the header before Download, in the colour every
  toggle has when it is on. Its tip says what pressing it does: "Show the checks Calf adds", or
  "Hide". The reading's menu has the same as a checked row, "Show Calf's Checks", and the
  palette has Toggle Calf's Checks (`calf.toggle-checks`, bindable, unbound) while a `.calf`
  file has elaborated.
- **For the session.** The choice holds from file to file until the page is left, and is not
  stored: the shown form is what a person opens to. If it should be kept, it is a row in the
  preferences table (`docs/PERSIST.md`).
- **Links in the shown form.** A rule fact written where it is used has no line of its own: the
  line it is written in answers to its `.calf` line as well, so the caret on that line tints
  where the fact now is, and the pointer there tints both.
- **Beluga's mark.** Beluga's refusal is on the checked form; `refusalAt` places it in the form
  on screen: a line both forms share, at the same place; else the line written for the same
  construct, at the same word when the part is written the same way, the justification when the
  part Beluga named was erased, the term when the fact is written in place.
- **Checked by the tests.** The shown form of every program the Calf tests have Beluga accept is
  accepted too (`tests/test-calf-beluga.mjs` §9). The editor does not check it again; doing so
  is the contract's §6, item 10, still open.

`npm run probe:calf` holds the button, the menu row, the command, the form kept from file to
file, the links and Download in both forms.

Asked the same day: the header says Output, as the REPL's does, and the reading's body is lifted
a step off the editor (`--calf-reading-bg` in `css/tokens.css`, with a faint lit edge on the side
that meets the editor), so it reads as a view. The button's first icon, a checklist, was replaced.
