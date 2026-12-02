# Pre-Calf: the elaboration contract

What the elaborator promises, rule by rule, with the reason for each choice and where it
follows or leaves SASyLF and Sasybel. Written after the 17 November meeting, before the code
changed; the code (`calf/pre-calf.mjs`) is mechanised from this, not the other way round.
Agreed 1 December 2026 (§6).

Every claim about Beluga below has a file in `calf/evidence/`; `node calf/evidence/run.mjs`
re-runs them and says which verdict each should get (`--all` runs every build BelJar ships).
The elaborator's own behaviour is held by `tests/test-calf.mjs` (no Beluga) and
`tests/test-calf-beluga.mjs` (with Beluga), both in `npm test`.

| Where | What |
|---|---|
| `calf/pre-calf.mjs` | the elaborator: `node calf/pre-calf.mjs <file.sbel>` prints the Beluga, `--map` the source map, `--check` Beluga's verdict in Calf's words |
| `calf/examples/sum-fixed.sbel` | Dean's corrected `sum` |
| `calf/examples/sum.sbel` | `Beluga-W/sasybel/examples/sum.sbel`, verbatim (line 52 is the typo) |
| `calf/evidence/` | one `.bel` per claim in §1, and `target-sum.bel` (§3) |

The 17 November version, which checked stated lines itself, is kept as
`scratch/pre-calf-2026-11-17.mjs` (local, not tracked); §4 is the verdict on it, item by item.

---

## 0. The rule the rest follows

**Calf writes; Beluga decides.** Every judgment the author states, and every case the author
draws, appears in the emitted Beluga in a place where Beluga type-checks it. Calf itself checks
only what it needs in order to write the output at all: names resolve, arities match, every
metavariable has one category. If Calf's checks were deleted, it would accept nothing that
Beluga does not.

This is the answer to the meeting's second objection. The 17 November pre-calf checked stated
judgments itself, with a first-order matcher, and Beluga never saw them. That made the
elaborator a second proof checker, trusted, and wrong as soon as binders arrive. Under this
contract there is no proof checking in Calf.

It also removes most of that version: `match`, the coverage check by rule names, the "smaller"
set, and the goal check at the end of each case all go. What is left is a translator.

## 1. What the probes showed

The meeting's suggestion was "check stated judgments with an annotated `let`". I tried it
properly, with seeded errors, and it does not work in the Beluga we ship. Each row is files in
`calf/evidence/`; every verdict is the same on the stable, Wasm and Wasm CPS builds.

| # | Finding | Files |
|---|---|---|
| F1 | `let x : [ ⊢ J] = [ ⊢ E] in` (a computation-level variable with a type), with `E` bound by a case, **crashes** Beluga (`Match_failure` at `reconstruct.ml:916`) whenever `J` can be unified with `E`'s type: when `J` is right, and when it is wrong but merges two variables. Our 22 September patch to `reconstruct.ml` (Beluga-W `9960ffca`) made this form return `()` for a variable pattern, which skipped the only check: it then accepted a false `J` and derived a closed proof of an uninhabited judgment. The patch was reverted on 1 December (§6), so the crash is back. With a computation on the right (`let x : [ ⊢ J] = d in`), the same form accepts a `J` that refines an index and **derives false** in stock Beluga. A wrong `J` that cannot be unified with `E`'s type is rejected | `f1-let-variable-right.bel` (crash), `f1-let-variable-merges.bel` (crash), `f1-let-variable-computation.bel` (false proof), `f1-let-variable-closed-wrong.bel`, `f1-control-*.bel` |
| F2 | An annotated *variable* pattern whose annotation merges two variables is accepted silently and **derives false**: a `case` branch `\| [ ⊢ E] : [ ⊢ le N N] =>` on a proof of `le N M`, and a box-pattern `let [ ⊢ X] : [ ⊢ le N N] = [ ⊢ E] in`. Neither touches the patch; the fork's core changes before it are I/O only, so this is upstream's checker, though not run on an upstream build | `f2-case-pattern-merges.bel`, `f2-let-box-merges.bel`, `f2-control-no-inhabitant.bel` |
| F3 | An annotated *constructor* pattern, the shape a drawn case takes (D6), does not have F2's hole: drawings that merge the same two variables are refused by coverage | `f3-drawn-case-merges.bel`, `f3-control-drawn-right.bel` |
| F4 | A rule with no premises cannot be let-bound at all: `let [ ⊢ D] : [ ⊢ sum z (s z) (s z)] = [ ⊢ sum-z] in` is "not closed", annotation or not. Type ascription `(e : T)` crashes Beluga (`reconstruct.ml:1194`, a pattern-match failure) | `f4-let-axiom-not-closed.bel`, `f4-let-axiom-no-annotation.bel`, `f4-ascription-crash.bel` |
| F5 | Even a correct `let [ ⊢ Q] = [ ⊢ less-transitive D less-one] in` fails coverage: a `let` on a box is a one-branch `case`, and coverage looks for the rule's other shapes. The same two facts through restates (D4) are accepted | `f5-let-spurious-coverage.bel`, `f5-control-restate.bel` |
| F6 | With no totality line and no `--coverage`, a missing case is not noticed and the file derives a closed proof of `eq (s z) z` (Beluga was not asked for a proof, so this is not its defect). A bare `/ total /` with no measure does not check coverage either, and derives the same. A totality line naming its measure, or `--coverage` at the top of the file, refuses it | `f6-no-total.bel`, `f6-total-no-measure.bel`, `f6-total-measure.bel`, `f6-coverage-pragma.bel` |
| F7 | **What does work:** passing the fact as an *argument* to a function whose type is the stated judgment. An argument is checked against the parameter type, which is a plain conversion check with no refinement. F2's claim made this way is refused at its own line, and `sum-fixed.sbel` under these rules is accepted. Every seeded misstatement is refused at the line at fault, the split line included once it is wrapped (D4) | `f7-restate-blocks-false.bel`, `target-sum.bel`; the seeded faults are `FAULTS` in `tests/test-calf-beluga.mjs` |

⛔ So Calf never emits an annotated variable pattern (`let x : … =`, `let [ ⊢ X] : … =`, or a
`case` branch `[ ⊢ E] : … =>`), and never a type ascription.

The other chat's third finding (some wrong statements looping until Beluga runs out of memory)
was not kept there and has not been reproduced here, so it is not a finding of this contract.

## 2. Decisions

Each decision: what, the rule, why, and how it sits against the two ancestors.

### D1. A metavariable's category comes from where it is written, not from its name

**Rule.** A metavariable's category is the category of the position it fills: a hole in a
notation, or an argument of a constructor. All its occurrences in one declaration must agree.
Where a quantified object occurs nowhere else (`forall N exists …` with no `N` in the
conclusion), the author writes it: `forall N : n`. Annotations are allowed only at that
binding site and are never required otherwise.

**Why.** It is what the TA and the meeting asked for, and it is what a paper does: `n1` is a
number because it sits where a number goes. Writing `a : nat + b : nat = c : nat` would repeat
what the notation already says. Categories here are atomic names with no polymorphism, so this
is a lookup per position, not type inference.

**What it costs.** A misspelt constructor becomes a metavariable. Inside proofs this is caught
because every metavariable must already be in scope. In a rule declaration it is not caught.
SASyLF's naming convention would catch it; we accept that.

**SASyLF.** Departs. SASyLF types a metavariable by its name (`t1` is a `t`; Boyland 2022 §3.6
calls the name "bound up in its type"). **Sasybel.** Departs; `.sbel` relied on the same
convention, and the 17 November pre-calf's `catOf` copied it.

**Consequence.** Notation lookup cannot use hole categories, because those categories are what
lookup decides. So two notations with the same shape (`n + n = n` and `n * n = n` are not the
same; `n + n = n` and `b + b = b` are) are refused at declaration.

### D2. Every theorem argument is explicit

**Rule.** Every metavariable of a theorem's statement, and every premise, is a `{x : [ ⊢ c]}`
argument bound by `mlam`. Order: the author's `forall` items left to right, each preceded by its
own metavariables that are not yet bound, in order of first occurrence. No `fn`, no `->`, no
implicit arguments. A `forall N` written after a premise that already mentions `N` is declined:
`N` is an argument already, before the place the author put it.

```
theorem sum-s-rh : forall D1 : N1 + N2 = N3 exists N1 + (s N2) = (s N3);

rec sum-s-rh : {N1 : [ |- n]} {N2 : [ |- n]} {N3 : [ |- n]} {D1 : [ |- sum N1 N2 N3]}
               [ |- sum N1 (s N2) (s N3)] =
mlam N1 => mlam N2 => mlam N3 => mlam D1 =>
```

**Why.** The meeting asked for it. It also removes a whole tax: with nothing implicit there is
nothing to count, so T9 in `docs/calf.md` disappears instead of being computed, and the
totality line names its arguments instead of padding with underscores.

**A metavariable only in the conclusion** (`forall D : N1 + N2 = N3 exists N3 + N4 = N5`) is
declined. On paper it is "there exists N4"; Beluga would read the free variable as "for all N4"
and the theorem would mean something else.

**SASyLF.** Same reading: its theorems are `forall … exists …` with no implicit arguments to
manage. **Sasybel.** Departs; it produced Beluga's implicit style (`[ ⊢ J] -> [ ⊢ J']`).

### D3. A citation lists what the author quantified; Beluga fills the rest

**Rule.** `by theorem T on A, B` (and `by lemma`, and `by induction hypothesis on …`) passes one
argument per `forall` the author wrote in `T`'s statement, in order: `[ ⊢ A]`. Every other
argument of `T` (the metavariables D2 added) is passed as `[ ⊢ _]`. Calf checks the count and
the kind (an object where `T` quantified an object, a derivation where it quantified one);
whether the derivation fits is Beluga's. `T` must be declared above the theorem citing it.

**Why.** Those arguments are exactly the ones a premise mentions, so Beluga can always infer
them. The author never counts anything. The 17 November rule E3′ ("explicit only if no premise
mentions it") has not gone; it moved from the type, where it decided what was implicit, to the
call, where it decides what is written.

**SASyLF / Sasybel.** Same surface (`by theorem T on d1, d2`). Sasybel could not cite a theorem
at all (`PTheorem` was never implemented; `docs/calf.md` §16).

### D4. Every stated judgment passes through a restate function

**Rule.** For each judgment `J` with holes of categories `c1 … ck`, the signature gets

```
rec sum! : {N1 : [ |- n]} {N2 : [ |- n]} {N3 : [ |- n]} [ |- sum N1 N2 N3] -> [ |- sum N1 N2 N3] =
mlam N1 => mlam N2 => mlam N3 => fn d => d;
```

and every fact `X : J(t1 … tk) by …` becomes

```
let [ |- X] = sum! [ |- t1] [ |- t2] [ |- t3] (justification) in
```

The last fact of a proof is the same expression without the `let`, returned. **A split is the
justification of its own stated judgment:** `X : J by induction on Y` becomes
`sum! [ |- t1] [ |- t2] [ |- t3] (case [ |- Y] of …)`, so the split's line is checked like any
other (each case must prove it, as the case refines it), and a split may stand anywhere in a
proof, `let`-bound like a fact when it is not the last line.

**Why.** It is the one encoding in §1 that checks: the justification is an argument, so Beluga
checks it against the stated judgment with no refinement and no coverage side-effect (F7). It
needs nothing Beluga does not already do correctly (application). It also fixes F4 for free: in
checking position a premise-free rule like `sum-z` is closed, so the signature keeps Beluga's
ordinary implicit style. The first draft of this contract left the split's own line out of the
output, which would have left exactly one stated line per split unchecked; a wrong split line
is now refused at the first case's last line, which names both.

**Rejected alternatives.** Annotated `let` (F1, F2, F5). Type ascription (crashes, F4). Making
every LF constructor take its metavariables explicitly (`sum-z : {N : n} sum z N N`): that works
for F4, but then Calf has to work out each rule instance itself, which needs the matcher back.

**Naming.** `!` cannot occur in a Calf identifier, so `sum!` cannot clash with anything the
author writes.

**SASyLF.** Same promise (every stated line is checked), different checker: SASyLF checks with
its own engine and produces no output. **Sasybel.** Departs; it dropped the stated judgment and
kept only the justification, which is why line 52 of `sum.sbel` survived for fifteen years.

### D5. A rule application is a term inside the restate

**Rule.** `X : J by rule R on F1 … Fn` gives the justification `[ |- R F1 … Fn]`. Facts named
`F1 … Fn` are box variables bound earlier, so the term is ordinary LF. Calf checks that `R`
has `n` premises and that each `Fi` is a derivation; whether each fits is Beluga's.

**Every line that is not the last of its proof has a name**, or Calf declines: a later line can
use a fact only by name, so a nameless one could never be used.

**Why.** It makes E5 and E6 one rule: a rule and a theorem are cited the same way and checked the
same way (U1 in `docs/calf.md`). The 17 November version inlined rule facts into the place they
were used, so the `.bel` had no line for them; now every Calf fact has its own `.bel` line.

### D6. A case binds its drawing

**Rule.** For a split on `X`, emit `case [ |- X] of`. Every metavariable in a drawn case is bound
by that branch.

- Rule case: `| {vars : [ |- c]} {P : [ |- drawn premise]} ([ |- R P …] : [ |- drawn conclusion]) =>`.
  An unnamed premise is bound under a name Calf makes, `P!k` for the k-th premise.
- Object case: `| {vars : [ |- c]} [ |- con x …] =>`.

Calf checks that `R` exists, concludes the judgment `X` is a derivation of, and has as many
premises as are drawn; that an object case is a constructor of `X`'s category; and that rule
cases split a derivation and object cases an object.

**Why.** The author's names have to exist in the branch for later lines to mention them, and
the drawing is a claim like any other. Here Beluga checks it: a drawing that is not an instance
of the rule, or not a possible shape of `X`, is a type error or a coverage failure on that line
(F3).

Binding every variable, even one whose name is already in scope, is deliberate.
`case (s N) is` under a split on `N` reuses `N` for the predecessor, which is how `sum.sbel` and
most paper proofs are written. Beluga already treats a pattern's variables as new, so the inner
`N` is the predecessor either way. Declaring it writes its category into the output. For rule
cases the declarations are necessary anyway, because the constructor's arguments are implicit
and the pattern alone would not mention `N1'` or `N3'`. One rule for both kinds of case.

**Unnamed premises.** The first draft wrote `_` for an unnamed premise. Beluga refuses that
("Leftover meta-variables in computation-level expression"), so every premise gets a binder,
and `!` keeps Calf's names apart from the author's (`d6-premise-underscore.bel`,
`d6-premise-named.bel`).

**SASyLF / Sasybel.** Same surface (`case rule … is`, `case (s N) is`).

### D7. Totality only from an authored induction

**Rule.** `by induction on X`, anywhere in the proof, emits `/ total x (T a1 … ak) /`, where
`a1 … ak` are the theorem's arguments and `x` is `X`'s position among them. `X` must be a theorem
argument (not a name a case rebound), and a theorem has at most one induction; otherwise Calf
declines. **The induction hypothesis is used only inside the cases of that induction;** anywhere
else Calf declines.

**Why.** `docs/calf.md` §8: a measure Calf invents can switch off Beluga's termination check.
The position is the author's own induction variable, so nothing is invented. The 17 November
version only emitted the line for an induction at the top of the proof. An induction nested in
a case analysis then produced no line, so the induction hypothesis went unchecked. With no
totality line Beluga does not check that a recursive call is smaller (nor coverage, F6), so an
induction hypothesis outside an induction would be a circular proof Beluga accepts. Lexicographic
induction is the Complete tier (`docs/calf.md` §3.3), so a second induction is declined for now
rather than ignored.

**SASyLF.** Same authored measure. **Sasybel.** Same.

### D8. Every file starts `--coverage`

**Rule.** The first line of every emitted file is `--coverage`.

**Why.** Without it, a case analysis outside an induction is never checked for missing cases
(F6). With it, coverage is Beluga's for every split, including inversion with impossible cases
left out. The 17 November version's own check by rule names was stricter than Beluga's: it
would demand a case for a rule that cannot apply.

### D9. One Beluga name per source name

**Rule.** Metavariables and fact names are capitalised for Beluga (`nat1` → `Nat1`). If two
different source names in one scope become the same Beluga name (`n` and `N`), Calf declines at
the second. So does a name that would become a declared constant or a word Beluga reserves.

**Why.** Otherwise they would silently be the same variable.

### D10. Errors come back by line

**Rule.** Beluga's location maps to the Calf line through the source map, and the column to the
part of the emitted line it falls in (the restate's head, the stated terms, the justification,
one cited name, a drawing). The message is reworded for the class:

| Beluga says, at a line Calf emitted for | Calf says |
|---|---|
| `Ill-typed` in a justification | this line states J, but rule R on F (or theorem T, or the induction hypothesis) gives J′ |
| `Ill-typed` at the head of the last line of a case | this line states J, but this case has to prove J′ (line L, in this case) |
| the same, at the last line of a theorem | this line states J, but the theorem (line L) concludes J′ |
| `Ill-typed` at one cited name | 'F' does not fit rule R here: 'F' is J, and R needs J′ there |
| `Ill-typed` in a drawn case | this case is not an instance of rule R: it draws J, but from the premises drawn, R concludes J′ |
| coverage failure at a `case` | missing case: rule R (or constructor c), naming the head constant of each uncovered pattern; ", beyond the instance drawn at line L" when the case is drawn too narrowly |
| `not structurally smaller` | the induction hypothesis is used on 'A', which is not smaller than 'X' |
| anything else | "Beluga reports:" and the raw text, at the Calf line |

J′ is Beluga's type printed back in the author's notation. Beluga names a case's variables
itself (`"i2`), so the printer learns those names by laying Beluga's other type over the line
the author wrote; a name it cannot learn prints as `_`.

**Why.** `docs/calf.md` §9 assumed Calf would pre-check these questions itself. F7 shows that
Beluga reports each one at the exact line and column once the encoding is right, so the work is
rewording, not re-deciding. The printer is a printer, not a checker.

**Measured** on the seeded faults (`tests/test-calf-beluga.mjs`): every one lands on the line at
fault, in Calf's words. The original `sum.sbel` comes back as

```
calf/examples/sum.sbel:52: this line states (s N) + (s N) = (s (s N)), but rule sum-s on F gives (s N) + (s z) = (s (s N))
```

### D11. The surface stays Sasybel's for this slice

**Rule.** The parser reads `.sbel` for the closed fragment, with these departures: categories by
position (D1), and statements may write `forall A ; B` (Sasybel), `forall A forall B` (SASyLF),
or `forall A ; forall B`.

**Why.** The contract is about facts and splits (`docs/calf.md` §3.1) and does not depend on the
surface, which is not frozen (§6 there). Keeping a real ancestor's input means the test files are
not ones I invented. The 17 November version accepted only the repeated `forall`, so it could
not read the statement of `unique.sbel`; that was a departure with no reason.

### D12. Scope: closed terms now, binders next, contexts on paper

See §5.

## 3. The rules, as they now stand

| | Source | Beluga |
|---|---|---|
| E0 | the file | `--coverage` first |
| E1 | `n ::= z \| s n` | `LF n : type = \| z : n \| s : n -> n;` (unchanged) |
| E2 | `notation sum: n + n = n`, rules | `LF sum : n -> n -> n -> type = \| sum-s : sum N1 N2 N3 -> sum (s N1) N2 (s N3);` (unchanged, implicit) |
| E2! | the same notation | `rec sum! : {N1 : [ ⊢ n]} … [ ⊢ sum N1 N2 N3] -> [ ⊢ sum N1 N2 N3]` (D4) |
| E2′ | `n1` | `N1`, one Beluga name per source name (D9) |
| E3 | `forall D1 : N1 + N2 = N3 exists J` | `{N1 : [ ⊢ n]} {N2} {N3} {D1 : [ ⊢ sum N1 N2 N3]} [ ⊢ J]`, all `mlam` (D1, D2) |
| E4 | `by induction on D1` | `/ total d1 (sum-s-rh n1 n2 n3 d1) /` (D7) |
| E5 | `X : J by rule R on F` | `let [ ⊢ X] = J! [ ⊢ t…] [ ⊢ R F] in` (D4, D5) |
| E6 | `X : J by theorem T on A` / `by induction hypothesis on A` | `let [ ⊢ X] = J! [ ⊢ t…] (T [ ⊢ _] … [ ⊢ A]) in` (D3, D4) |
| E6′ | the last fact | the same `J! …` expression, returned |
| E6″ | `X : J by induction on Y` / `by case analysis on Y` | `J! [ ⊢ t…] (case [ ⊢ Y] of …)`, `let`-bound when not last (D4) |
| E7 | `case rule … R … is` | `\| {vars} {P : [ ⊢ premise]} ([ ⊢ R P] : [ ⊢ conclusion]) =>`, `P!k` for an unnamed premise (D6) |
| E7′ | `case (s N) is` | `\| {N : [ ⊢ n]} [ ⊢ s N] =>` (D6) |

The whole of `sum-fixed.sbel` under these rules is `calf/evidence/target-sum.bel`, written by
hand from the table, accepted by Beluga, and then matched byte for byte by the elaborator
(`tests/test-calf.mjs`). The `plus1` part:

```
rec plus1 : {N : [ |- n]} [ |- sum N (s z) (s N)] =
/ total n (plus1 n) /
mlam N =>
sum! [ |- N] [ |- s z] [ |- s N] (case [ |- N] of
| [ |- z] =>
  sum! [ |- z] [ |- s z] [ |- s z] [ |- sum-z]
| {N : [ |- n]} [ |- s N] =>
  let [ |- F] = sum! [ |- N] [ |- s z] [ |- s N] (plus1 [ |- N]) in
  sum! [ |- s N] [ |- s z] [ |- s (s N)] [ |- sum-s F]);
```

The one thing Beluga cannot catch is a mistranslated *statement* (E3), because the translation
is the statement. That rule stays small enough to read by eye in the output.

## 4. The 17 November version, item by item

All applied in `calf/pre-calf.mjs`.

| The 17 November pre-calf does | Verdict |
|---|---|
| `catOf`: category from the name's letters | **Replaced** with D1 |
| E3′: an object is implicit if a premise mentions it | **Replaced** with D2; the condition moves to citations (D3) |
| Totality only for an induction at the top | **Fixed** (D7) |
| Coverage checked by rule names | **Removed**; stricter than Beluga, and `--coverage` does it (D8) |
| `match`: first-order checking of stated lines, IH fit, drawn cases | **Removed**; Beluga checks all three (D4, D6). This is the piece that would have broken under binders |
| "smaller" check: only premises of the case just split | **Removed**; stricter than Beluga's totality check, which allows any structurally smaller argument |
| Goal check on the last line of a case | **Removed**; Beluga reports it at the line (`tests/test-calf-beluga.mjs`, "a last line that is not the goal") |
| Rule facts inlined where used | **Replaced** with D5 |
| A split must be the last line, and its line is not emitted | **Replaced** with D4's wrapped split |
| Notation lookup ignores hole categories | **Kept**; now required by D1 |
| A literal cannot have a category's name | **Kept**; it is how a notation says which tokens are holes. SASyLF's judgment forms work the same way |
| Hyphens join identifiers (`n1-n2` is one name) | **Kept**; rule names need it (`sum-s`), as in SASyLF. Write `n1 - n2` with spaces |
| `=>` lexes as `=` `>` | **Kept**; matching is on token sequences, so this is only cosmetic in messages |
| Productions must start with a terminal | **Kept** for this slice; binders lift it (§5) |
| Only `forall A forall B` | **Fixed** (D11) |
| No `use induction on` | **Out**. SASyLF has it; nothing in the corpus needs it |
| `--check` import path relative to the working directory | **Fixed**: resolved from the script's own location |
| `nat` and `Nat` both become `Nat` | **Fixed** (D9) |

## 5. Scope: binders and contexts

**Must (before the check-in after this one):** the closed fragment under this contract, i.e.
`sum` end to end, with the seeded errors reported in Calf's words. **Done 2 December 2026:**
`sum-fixed.sbel` is accepted, the original `sum.sbel` is refused at line 52 in its own
notation, and eleven seeded faults each come back at their line (`tests/test-calf-beluga.mjs`).

**Should (before the paper):** binders, i.e. `vsound`. Dropping `match` changes what binders
cost. With no checking in Calf, `lam x. e[x]` is a parsing and printing problem only: E1 emits
`lam : (exp -> exp) -> exp`, a term `e[x]` prints as `E x`, and substitution `e[v]` prints as
`E V`. Nothing in D1 to D10 changes. `vsound.sbel` needs repairing first: it writes application
two ways (`(app e1 e2)` in rule `ev-app`, line 41; `(e1 e2)` in the proof's case, line 95), and
`let` two ways (lines 46 and 107).

**Specified, not built:** contexts, T1 to T5 (`docs/calf.md` §2). The paper can state the rules
and say which are designed and which are built. Phase 1 in `docs/calf.md` (`unique` end to end)
is not reachable before the paper, and the paper should say so (`docs/calf.md` §15.4: honest
"not yet" rows count).

## 6. Decided (Dean, 1 December 2026)

1. **The `reconstruct.ml` patch (F1)** is reverted: `Beluga-W/src/core/reconstruct.ml` is back
   to its state before `9960ffca`, and the runtime is rebuilt (stamp 20261201233545). It reaches
   the site with the next `npm run upload:runtime` and deploy; until then the live site runs the
   patched build. No upstream report; F2's routes are recorded here and in `docs/calf.md` §16,
   and Calf never emits them (§1).
2. **No Calf-side guard for messages.** The contract has no proof checking in Calf. Beluga's
   message is already at the right line (D10), and a guard that only works without binders is
   the thing the meeting objected to.
3. **Scope** as in §5: closed terms now, binders before the paper, contexts specified but not
   built.
4. **No explicit LF constructors** (rejected under D4): it would need the matcher back.
5. **The split line is wrapped** (D4), so every stated line is checked, the split's included.
6. **Pre-Calf lives in `calf/`**, tracked, outside the deployed site (`.assetsignore`), with its
   tests in `npm test`.

## 7. What changed in `docs/calf.md`

- §2 T9: removed by D2 rather than handled.
- §9 mechanism 1 ("Calf-side pre-check, primary … every coverage question"): replaced by §0 and
  D10. Name resolution stays on the Calf side.
- §12.4 (inversion uniqueness in the elaborator): Beluga's, under `--coverage`.
- §14 Phase 1's differential against `unique-standard.bel`: agrees up to explicit arguments and
  restates, not just naming.
- §16: F1 and F2 next to the September patch, now with their files in `calf/evidence/`.
