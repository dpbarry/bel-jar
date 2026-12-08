# From Pre-Calf to Calf: the plan

Pre-Calf reads Sasybel (`.sbel`). The aim is for it to read `.calf` files, written in Calf's own
surface, and nothing else: `.sbel` is no longer read. The fragment does not change (closed terms
and binders), the contract does not change (§0, D1 to D13), and the Beluga it writes does not
change. `sum-fixed.calf` and `vsound-fixed.calf` must elaborate to `calf/evidence/target-sum.bel`
and `target-vsound.bel` byte for byte, the files they elaborate to today. D11 ("the surface stays
Sasybel's") is retired.

Status: proposed 2 December 2026, decided and built the same day. Dean decided S6 (a case draws
its rule) and S8 (only `.calf`), then took the recommendations for S1, S4, S5 and S7, and for S2
kept `notation` rather than `judgment`. S3 is deferred. The decisions are contract D14; the
reader is `calf/calf.mjs`.

## 1. What stays

- The elaborator: restates (D4), rule applications (D5), drawn cases (D6), totality (D7),
  `--coverage` (D8), names (D9), errors by line (D10), binders (D13).
- The evidence and its verdicts (`calf/evidence/`), including F8.
- The fragment boundary: anything outside it is declined at its line.
- Messages print judgments in the author's notation (`showJ`). That code reads the declared
  forms, so a `.calf` file's messages come out in Calf notation without new work.

## 2. Decisions

Where an example is given, Sasybel comes first, then Calf.

**S1. Declaring syntax.** `terminals …` and `syntax exp ::= … | x | … ;` become `syntax`, one
category per line, and `variables x : exp`:

```
terminals z suc lambda app let in
syntax
exp ::= z | suc exp | x | lambda \x.exp[x] | app exp exp | let exp = x in exp[x] ;
```

```calf
syntax
  exp ::= z | suc exp | lambda x. exp[x] | app exp exp | let exp = x in exp[x]
  variables x : exp
```

There is no `terminals` line: in a production, a word that is not a category or a declared
variable is a terminal. Decided. Its cost: a misspelt category (`suc epx`) becomes a
terminal, and the error shows at the first term that uses it, where the message prints the
form (`'suc' is written suc epx`). How a binder is spelt stays the author's choice under D13:
`lambda x. exp[x]` and `lambda \x. exp[x]` both work, and elaborate to the same Beluga.

**S2. Judgments and rules. Decided: `notation` stays.** `notation eval : exp eval exp;` becomes
`notation eval : exp eval exp`, without the `;` (the recommendation was `judgment`; Dean kept
`notation`). Rules are drawn as now, without the `;`: premises one per line, the line of dashes
with the rule's name, the conclusion on the next line.

**S3. Symbols. Deferred.** A notation is whatever the author declares, and its symbols are
written as declared; Pre-Calf already handles that. `docs/calf.md` §5.2 asks for more, that a
Unicode symbol and an ASCII spelling count as one token (`⇓` and `=>>`). Nothing in this step
needs it, so it waits.

**S4. Theorem statements.** What a theorem says it proves. `forall … exists …` becomes
`if … then …`:

```
theorem val-sound : forall D: E eval E' exists E' value ;
theorem plus1 : forall N exists N + (s z) = (s N);
theorem z_less_s_z: exists z < (s z) ;
```

```calf
theorem val-sound: if D : E eval E' then E' value.
theorem plus1: if N : n then N + (s z) = (s N).
theorem z_less_s_z: z < (s z).
```

Several hypotheses are joined by `and`: `if D : … and F : … then …`. In `plus1` the hypothesis
is a number, not a derivation, because the proof is by induction on `N`; `N : n` reads "N is an
n". The alternative is a separate quantifier, `for all N : n, …`, and I recommend against it
because `N : n` already says it. Two things stay as they are: metavariables not named after `if`
(`E` and `E'` in `val-sound`) are "for all" without being written, and one that occurs only
after `then` is declined. Decided.

**S5. Proof layout.** `E' value by induction on D;` … `end induction` `end theorem` becomes
`proof by induction on D.` … `qed`. Blocks are indentation, not `end` words: a case's lines are
indented under its `case` line, and a nested split's cases are indented under the line that
splits. Facts, statements and `proof by` lines end in `.`. Decided; recommended because
`docs/calf.md` §6 is written this way. The cost comes later: the editor's grammar needs an
indentation tokenizer, as Lezer's Python grammar has.

**S6. A case draws its rule. Decided.** As in Sasybel and SASyLF, without the `;`, `is` and
`end case`. The drawing comes first, then the case's proof:

```
  case rule
    I : E1 eval E2
    ------------------------ ev-s
    (suc E1) eval (suc E2)

    H : E2 value by induction hypothesis on I.
    (suc E2) value by rule val-s on H.
```

The conclusion is the one line after the dashes, so nothing has to mark where the drawing ends.
An object case is `case (s N)` with its lines under it. D6 is unchanged, so the Beluga is too.

**S7. Comments and words. Decided.** Comments are `%` and `%{ … }%`, as now. No noise words
in this step (`docs/calf.md` §5.7).

**S8. Only `.calf`. Decided.** The `.sbel` reader is removed, not kept beside the new one. The
examples become `.calf` translations; the originals stay where they came from,
`Beluga-W/sasybel/examples/`.

This answers three of `docs/calf.md` §6's open questions: the statement terminator (S5),
freshness of the names a case binds (D6: they are new), and whether unused premises must be
named (D6: no). The other two belong to contexts and stay open.

### `vsound-fixed` in Calf

Built: `calf/examples/vsound-fixed.calf`, line for line the old `vsound-fixed.sbel`, gives
`target-vsound.bel` unchanged (`tests/test-calf.mjs`).

### The one-line case header, measured and not chosen

The first draft of S6 had cases written `case rule ev-s, with I : E1 eval E2, so V = suc E2:`,
as in `docs/calf.md` §6. It was measured before Dean chose the drawing (scratch, local:
`scratch/calf-case-header/`). It was checked as well as a drawing, except for one thing worth
keeping: for `ev-let`, whose premise writes `E2` only as `E2[E1]`, Beluga cannot rebuild a case
that does not say what the subject is, and its refusal ("outside the pattern fragment") carries
no line. A drawn case always has the conclusion, so it never meets this.

## 3. Steps

All five done 2 December 2026. A mutation run switched off 36 rules one at a time (18 of the
reader's, 18 of D13's), and a test failed for every one.

1. **Dean decides S1, S2, S4, S5 and S7.** They go into `docs/calf.md` §6, which says to record
   them there, and into the contract as D14, "The surface is Calf's", which retires D11.
2. **Translations by hand, first.** `calf/examples/sum-fixed.calf`, `vsound-fixed.calf` and
   `two-places.calf`. (`sum.calf`, the original with its typo kept, was made too, and Dean removed
   it as a fabrication; the typo is a seeded fault in the tests.) No new targets: the gate is that
   the fixed files give `target-sum.bel` and `target-vsound.bel` byte for byte.
3. **The reader.** The `.calf` parser replaces the `.sbel` one in front of the same structure;
   the elaborator is untouched. The lexer gains lines and indentation. The file becomes
   `calf/calf.mjs`, since it no longer reads Pre-Calf's input. Decline messages in Calf's words:
   no "terminal", no `;`, no `end case`.
4. **Tests.** Every `.sbel` source in `tests/test-calf.mjs` and `tests/test-calf-beluga.mjs`
   restated in `.calf`: the goldens, the declines, the line sweeps, the seeded faults (`FAULTS`,
   `VFAULTS`), the F8 rows and the extras, each fault refused at its `.calf` line. Tests that
   only Sasybel can fail (the original `vsound.sbel` declined at its `terminals` line) go. A
   mutation run over the new reader, as for binders. Then `npm test`.
5. **Removals and documents.** The `.sbel` examples and reader; the contract's file table and
   §5; the status lines in `docs/calf.md`; `docs/CODEMAP.md`.

My estimate is one session: the output does not change, so the work is a parser and the tests
restated.

**After this, as a plan of its own** (written: `calf/editor-plan.md`): `.calf` in the editor (`docs/calf.md` §10):
`calf.grammar` beside `beluga.grammar` with the indentation tokenizer, the file type, elaboration
on the worker, Beluga's verdict at `.calf` lines, and the read-only `.bel` pane. That touches
BelJar itself, needs its own probes, and is several sessions.

## 4. Not in this plan

- Contexts: T1 to T5, `context Γ ::= …`, `case assumption`, membership in Γ (contract §5).
- `by inversion on F`: Calf would have to choose the rule, which is the matcher D4 rejected.
  Until that is decided, an inversion is written as a case analysis with one case, as now.
- Unicode and ASCII spellings as one token (S3).
- Equality as a statement; `so` and restatement; `and`, `or` and `there is` in conclusions;
  mutual induction; holes (`?`); noise words.
