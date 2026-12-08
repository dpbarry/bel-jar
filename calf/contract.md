# Calf: the elaboration contract

What the elaborator promises, rule by rule, with the reason for each choice and where it
follows or leaves SASyLF and Sasybel. Written after the 17 November meeting, before the code
changed; the code (`calf/calf.mjs`) is mechanised from this, not the other way round.
Agreed 1 December 2026; D13, binders, the answer to F8, and D14, the surface, agreed 2 December;
D15, what the editor shows, 8 December (§6). Until D14 the elaborator read Sasybel (`.sbel`) and
was called Pre-Calf; it now reads `.calf` only. The examples under D1 to D13 are written in
Sasybel, as they were decided; D14 gives the Calf spelling, and every rule holds for it unchanged.

Every claim about Beluga below has a file in `calf/evidence/`; `node calf/evidence/run.mjs`
re-runs them and says which verdict each should get (`--all` runs every build BelJar ships).
The elaborator's own behaviour is held by `tests/test-calf.mjs` (no Beluga) and
`tests/test-calf-beluga.mjs` (with Beluga), both in `npm test`.

| Where | What |
|---|---|
| `calf/calf.mjs` | the elaborator: `node calf/calf.mjs <file.calf>` prints the Beluga, `--shown` the form the editor shows (D15), `--map` the source map, `--check` Beluga's verdict in Calf's words |
| `calf/examples/sum-fixed.calf` | Dean's corrected `sum`, in Calf (D14) |
| `calf/examples/vsound-fixed.calf` | `Beluga-W/sasybel/examples/vsound.sbel` with binders, repaired (§5), in Calf |
| `calf/examples/two-places.calf` | the printing rules for binders that `vsound` does not use (D13) |
| `calf/plan.md` | the move from Sasybel to Calf's surface, with the decisions D14 records |
| `calf/editor-plan.md` | `.calf` in the editor: the file type, checking, and its Beluga in the output pane (built) |
| `calf/evidence/` | one `.bel` per claim in §1, D13 and D15, and `target-sum.bel`, `target-vsound.bel` (§3), `shown-sum.bel`, `shown-vsound.bel` (D15) |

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
| F8 | **Coverage does not check a rule whose premise substitutes into a metavariable** (`e[e2'] eval v`; in Beluga `eval (E V2) V`, as `ev-app` and `ev-let` in `vsound`). Under `--coverage` and a totality line naming its measure, a split that leaves such a rule out is accepted, and so is one that draws it narrower than the rule, in its conclusion or in a premise, as long as the drawing keeps the substitution. Either way a closed proof of an empty type follows, even with every rule drawn. Beluga's own `mini-ml/vsound-explicit.bel` with its `ev_l` case deleted is accepted too, so this is not Calf's encoding. What is noticed: a drawing that fixes the substituted metavariable, so that the substitution is computed away; a rule with the substitution only in its conclusion; a first-order rule, left out or drawn narrow. The closed fragment has no substitution, so `sum` cannot reach it; binders can (D13) | `f8-missing-case-false.bel`, `f8-narrow-false.bel`, `f8-upstream-no-let.bel` (all three accepted, wrongly), `f8-control-first-order.bel`, `f8-control-empty.bel`, `f8-upstream-no-s.bel`, `f8-drawn-narrow.bel`, `f8-control-drawn-full.bel`, `f8-conclusion-side.bel`, `f8-narrow-control-*.bel` |

⛔ So Calf never emits an annotated variable pattern (`let x : … =`, `let [ ⊢ X] : … =`, or a
`case` branch `[ ⊢ E] : … =>`), and never a type ascription.

Calf cannot work around F8 in what it emits: a case that is missing is not in the output, and
a drawing narrower than its rule is the author's claim, which only Beluga checks. It is recorded
here and named in the paper, and Calf adds nothing for it (§6, item 8).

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
fault, in Calf's words. The typo Sasybel's `sum.sbel` has at its line 52, seeded into
`sum-fixed.calf` at line 49, comes back as

```
49: this line states (s N) + (s N) = (s (s N)), but rule sum-s on F gives (s N) + (s z) = (s (s N))
```

(`sum.calf`, the original in Calf with its typo kept, was removed on 2 December 2026: Dean, "a
fabrication". No one wrote that file. The typo is a seeded fault, and called one.)

### D11. The surface stays Sasybel's for this slice

**Retired 2 December 2026 by D14.** What it said:

**Rule.** The parser reads `.sbel` for closed terms with binders (D13), with these departures: categories by
position (D1), and statements may write `forall A ; B` (Sasybel), `forall A forall B` (SASyLF),
or `forall A ; forall B`.

**Why.** The contract is about facts and splits (`docs/calf.md` §3.1) and does not depend on the
surface, which is not frozen (§6 there). Keeping a real ancestor's input means the test files are
not ones I invented. The 17 November version accepted only the repeated `forall`, so it could
not read the statement of `unique.sbel`; that was a departure with no reason.

### D12. Scope: closed terms and binders now, contexts on paper

See §5.

### D13. Binders

**Rule, syntax.** A production that is a single name and not a terminal declares a variable of
its category (`exp ::= … | x`). This is Sasybel's convention; it makes no constructor, because
Beluga's own LF variables are the variables. After its head terminal, a production may contain:

- a category, which may list the variables bound in it: `exp`, `exp[x]`, `exp[x, y]`;
- a variable standing alone, at the place where it is bound: `let exp = x in exp[x]`. The
  lambda form `\x.` is the same thing with the symbols `\` and `.` around it;
- any other terminal or symbol, which every term of that form writes as it stands (`=`, `in`).
  Parentheses, brackets and commas group terms, so a production cannot use them.

A name in `[…]` must be bound earlier in the same production. The LF constructor takes the
categories in order, and a category with bound variables becomes a function type:
`lambda \x.exp[x]` gives `lambda : (exp -> exp) -> exp`, and `double \ x y . exp[x] exp[x,y]`
gives `double : (exp -> exp) -> (exp -> exp -> exp) -> exp`.

**Rule, terms.** A term of such a form follows its production, with names of the author's
choosing at the binding places: `(lambda \x. e1[x])`, `(let e1 = y in e2[y])`. Inside, a bound
name stands for its variable, and a metavariable may have **places**: `e[t1, …, tk]` says that
`e` may mention k variables and gives the term in each place. In `e1[x]` under its binder, the
term in the place is the variable itself; `e[e2']` substitutes. A metavariable written with no
brackets has no places: it does not mention a variable bound around it, as on paper. A hole of
a notation holds one atom, as before: a name, `e[…]`, or a term in parentheses.

**D1 with places.** A metavariable's category is the category of its position together with
the category of each place: the category of the variable bound there, or of the term written
there. All occurrences agree, in the number of places too.

**Rule, printing.** Beluga has two levels, so there are two printings.

- In rules (LF): `\x. e[x]` prints as `\x. E x`, and `e[t]` as `E t`, as Beluga's own
  `mini-ml/vsound.bel` writes them. There `E` is implicitly a function, `exp -> exp`.
- In theorems (inside `[ |- …]`): `\x. E[x]`, `E[t]`, `E[t1, t2]`. A metavariable with places
  is declared with its places as a context, `{E : [x:exp |- exp]}`, both as a theorem argument
  (D2) and as a case's variable (D6). The names in that context are the ones bound where `e` is
  first written under its binders, otherwise `x1 … xk`. Under a binder, a metavariable with no
  places is written `E[]`: Beluga reads a bare `E` there as mentioning the variables bound
  around it, and refuses it (`d13-no-places-bare.bel`, `d13-no-places-empty.bel`).
- The argument Beluga fills in a citation (D3) carries the same context: `[x:exp |- _]`. An
  object the author cites for such an argument is passed in it too, `[x:exp |- E2[x]]`, and
  must have the same places, or Calf declines.

**Rule, names.** A terminal that is a word Beluga reserves is written with a `!` in Beluga:
`let` becomes `let!`, and messages print it back as `let`. A bound name is written as the
author wrote it, and may not have the Beluga name of a metavariable or a constant where it
stands (D9). A declared variable written where nothing binds it is an open term, which needs a
context, so Calf declines (D12).

**Why.** It is Sasybel's surface (D11), and `exp[x]` means what SASyLF's `t[x]` means: an `exp`
in which `x` may occur. Nothing else changes. Judgments are still over closed terms, so the
restate functions, explicit arguments, totality and coverage work as before; a binder changes
only how a term is written. Each printing rule is the one Beluga accepts (`d13-contextual.bel`,
`d13-places.bel`). Writing theorems the way §5 first proposed, `E x` with
`{E : [ |- exp -> exp]}`, is refused (`d13-function-type.bel`), and so is the filler `[ |- _]`
for a metavariable with places (`d3-filler-no-context.bel`).

**What it costs.** F8: a split that leaves out a rule with a substituting premise, or draws it
narrower than the rule, is accepted. A forgotten `ev-app` case in `vsound` would pass, and the
original's `ev-let` case does (§5, repair 6; §6, item 8).

**SASyLF.** Same reading of `t[x]`. **Sasybel.** Same surface. It wrote `letv` for `let`, a name
an author could also choose; `let!` cannot be one.

### D14. The surface is Calf's

**Rule.** The elaborator reads `.calf` files and nothing else. A file is read by lines: a
declaration starts at the left margin, and what belongs to it is indented under it, with
spaces.

- **Syntax.** `syntax` first, then one category per line, `n ::= z | s n` (a line starting `|`
  continues the category above it), and `variables x y : exp`. There is no `terminals` line: a
  word in a production that is not a category or a declared variable is a terminal, and a
  production starts with one. D13 is unchanged; a binder is spelt as its production writes it,
  `lambda x. exp[x]` or `lambda \x. exp[x]`.
- **Notations.** `notation eval : exp eval exp`, then its rules: premises one per line, named or
  not; a line of three or more dashes with the rule's name after it; the conclusion on the line
  under it. A notation may not use the words Calf reads in statements and proofs (`if`, `then`,
  `and`, `by`) or a `.`.
- **Statements.** `theorem T : if D : J and N : n then J'.` Hypotheses are joined by `and`, and
  each is named: `D : judgment`, or `N : category` for a term (Sasybel's `forall N`). With
  nothing assumed, `theorem T : J.` A statement may go on to the lines under it, and ends with the
  `.` that ends a line. `lemma` is `theorem`.
- **Proofs.** `proof by <justification>.` proves the statement with one justification, and a
  split's cases follow under it; `proof` on its own line is followed by the proof's lines. `qed`
  ends a proof. A line of a proof is `[X :] J by <justification>.`, one to a line, all at one
  indentation. The justifications are D5's and D7's: `rule R on …`, `theorem T on …` (or
  `lemma`), `induction hypothesis on …`, `induction on X`, `case analysis on X`.
- **Cases.** A split's cases are indented under the line that splits, alike. `case rule` has the
  rule drawn under it as a rule is declared, and then the case's lines; a split on a term has
  `case <term>`. D6 is unchanged.
- **Comments** are `%` and `%{ … }%`. No noise words.
- **Not decided here:** Unicode and ASCII spellings of one token (`docs/calf.md` §5.2).

**Why.** Dean, 2 December 2026, on `calf/plan.md` S1 to S8: the recommendations there, with
`notation` kept rather than `judgment`, cases drawn rather than written on one line, and `.calf`
only. The surface is the sketch `docs/calf.md` §6 had except for those three, and §6 now records
it. The output does not change: `sum-fixed.calf` and `vsound-fixed.calf` elaborate to
`target-sum.bel` and `target-vsound.bel`, the files written by hand for their `.sbel` versions,
byte for byte (`tests/test-calf.mjs`).

The one-line case header of that sketch (`case rule ev-s, with I : E1 eval E2, so V = suc
E2:`) was measured before it was turned down (`calf/plan.md` §2). It is checked as well as a
drawing, with one exception: for `ev-let`, whose premise writes `E2` only as `E2[E1]`, Beluga
cannot rebuild a case that does not say what the subject is, and its refusal ("outside the
pattern fragment") carries no line for D10 to map. A drawn case always has its conclusion.

**SASyLF.** Close to its layout (rules drawn in a case, `theorem T : forall … exists …` there).
**Sasybel.** Departs: `;`, `is`, `end case` and `terminals` go, and `forall … exists …` becomes
`if … then …`.

### D15. The editor shows the Beluga a person would write

**Rule.** One elaboration gives two forms of the same proof. The *checked form* is what §3
emits, and it is the only Beluga that Beluga is given: its verdict, and every error D10 brings
back, are on the checked form. The *shown form* is the checked form with the checks Calf adds
erased (E8), and it is what the editor's output pane shows first. A button in the pane's header,
a row of its menu and the command Toggle Calf's Checks show the checked form instead, for the
rest of the session; Download saves the form on screen (`calf/editor-plan.md` §6).

Erased, because Beluga accepts the proof without them once the checked form has passed:

- `J! [ ⊢ t…] (e)` around a theorem or induction hypothesis cited, and `J! [ ⊢ t…] [ ⊢ R F]`
  around the last fact: `e`, `[ ⊢ R F]`. `J!` is the identity, so the term is the same.
- `J! [ ⊢ t…] (case [ ⊢ Y] of …)` around a split that is the last line: `case [ ⊢ Y] of …`, in
  parentheses when it ends a case that is not the last.
- A rule fact used later: it has no line; its term is written where it is used,
  `[ ⊢ less-transitive less-one less-one]`. A rule fact nothing uses is not written.
- A drawn case's declarations and annotation: `| [ ⊢ sum-s I] =>`, with `_` for a premise
  with no name. A split on a term: `| [ ⊢ s N] =>`.
- The restate definitions (`rec sum! …`) that nothing left in the shown form calls.

Kept, because without them Beluga does not accept the shown form:

- A split before the last line keeps its restate and its `let`: Beluga cannot infer the type of
  a `case`, and stops (`d15-split-let.bel`, crashed; `d15-split-kept.bel`).
- A theorem or induction hypothesis cited before the last line keeps its restate when the
  arguments Beluga fills (`[ ⊢ _]`, D3) are not all fixed by the derivations passed to it.
- A rule fact keeps its line, restated, where its term cannot stand: as an argument cited before
  the last line, or as the subject of a split, when its premises do not fix every metavariable
  of its rule (`d15-axiom-arg.bel`, refused; at the last line, `d15-axiom-arg-last.bel`,
  accepted; `d15-rule-arg.bel` and `d15-case-on-rule.bel` with premises that fix it, accepted);
  and where a case between its line and its use binds a name it was written with again.
- A drawn case keeps its declarations and annotation when a line under it, or a restate kept
  under it, names a metavariable only the drawing binds (`d15-arm-name.bel`, refused;
  `d15-arm-kept.bel`).
- `--coverage` (E0), a citation's explicit arguments and `[ ⊢ _]` (D2, D3), the totality line
  (D7), and `let!` for a terminal that is a Beluga keyword. These are the proof, not checks
  Calf adds.

**The display invariant.** The pane shows the erasure of the program Beluga checked. The shown
form of every program `tests/test-calf-beluga.mjs` has Beluga accept is accepted by Beluga too
(30 programs, among them every place above that keeps a check, `tests/_calf-shown-cases.mjs`),
and `sum-fixed.calf` and `vsound-fixed.calf` show `shown-sum.bel` and `shown-vsound.bel`, the
files written by hand from these rules, byte for byte. The editor does not check the shown form
again: what it shows is trusted to the tests (§6, item 10).

**Errors.** Beluga's refusal is on the checked form; D10 brings it back to the `.calf` line as
before. In the pane it is marked in the form on screen: on a line both forms share, at the same
place; else on the line written for the same construct, at the same part (the same word, or the
justification when the part Beluga named was erased, or the term of a fact written in place).

**Why.** Dean, 8 December 2026. The checked form is written to be checked, not read: in
`vsound-fixed.calf` the checks are three fifths of the proof's Beluga (1,145 characters checked,
440 shown, the restate definitions not counted), and in `sum-fixed.calf` close to half.
The shown form is the Beluga a person writes for the same proof, so the pane teaches Beluga
rather than Calf's encoding, and the checks stay one click away, where the restate is itself a
point about Beluga (checking against a type, not refining by it).

F4 and F5 measured once more for this: a `let` of a rule is refused only with a rule of no
premises inside it; a rule whose premises fix its type can be let-bound
(`d15-let-fixed-rule.bel`, accepted). The shown form still writes every rule fact in place, as
the 17 November version did: that is how Beluga is written by hand.

**SASyLF.** Has no output to show. **Sasybel.** Its output is close to the shown form, and that
was the D4 hole: it was the Beluga that Beluga checked. Here the shown form is only shown, and
Beluga checks the checked form.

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
| E1″ | `exp ::= … \| x \| lambda \x.exp[x]` | `\| lambda : (exp -> exp) -> exp`; the variable production emits nothing (D13) |
| E2″ | `(lambda \x. e[x])`, `e[t]` in a rule | `lambda (\x. E x)`, `E t` (D13) |
| E3″ | `(lambda \x. e[x])`, `e[t]` in a theorem | `lambda \x. E[x]`, `E[t]`, with `{E : [x:exp ⊢ exp]}` wherever `E` is bound, and `[x:exp ⊢ _]` where Beluga fills it; `E[]` for one with no places, under a binder (D13) |
| E8 | the same proof, shown | the checked form with the checks Calf adds erased, where Beluga accepts it without them: restates, a rule fact's `let` (its term written where it is used), a drawn case's declarations and annotation; the rest kept (D15). Shown, never checked |

The whole of `sum-fixed.sbel` (now `sum-fixed.calf`, D14) under these rules is `calf/evidence/target-sum.bel`, written by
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

The same holds for `vsound-fixed.sbel` (now `vsound-fixed.calf`) and `calf/evidence/target-vsound.bel` (D13). Its `ev-app`
case, where the drawing has a binder and a substitution:

```
| {E1 : [ |- exp]} {E3 : [x:exp |- exp]} {E2 : [ |- exp]} {E2' : [ |- exp]} {E1' : [ |- exp]} {D1 : [ |- eval E1 (lambda \x. E3[x])]} {D2 : [ |- eval E2 E2']} {D3 : [ |- eval E3[E2'] E1']} ([ |- ev-app D1 D2 D3] : [ |- eval (app E1 E2) E1']) =>
  value! [ |- E1'] (val-sound [ |- _] [ |- _] [ |- D3])
```

The one thing Beluga cannot catch is a mistranslated *statement* (E3), because the translation
is the statement. That rule stays small enough to read by eye in the output.

## 4. The 17 November version, item by item

All applied in `calf/calf.mjs`.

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
| Productions must start with a terminal | **Kept**, with one addition: a production that is one name declares a variable (D13). Mixfix syntax is still out |
| Only `forall A forall B` | **Fixed** (D11) |
| No `use induction on` | **Out**. SASyLF has it; nothing in the corpus needs it |
| `--check` import path relative to the working directory | **Fixed**: resolved from the script's own location |
| `nat` and `Nat` both become `Nat` | **Fixed** (D9) |

## 5. Scope: binders and contexts

**Must (before the check-in after this one):** the closed fragment under this contract, i.e.
`sum` end to end, with the seeded errors reported in Calf's words. **Done 2 December 2026:**
`sum-fixed.sbel` is accepted, the original `sum.sbel` is refused at line 52 in its own
notation, and eleven seeded faults each come back at their line (`tests/test-calf-beluga.mjs`).

**Should (before the paper):** binders, i.e. `vsound`, under D13. **Done 2 December 2026.**
Dropping `match` changed what binders cost: with no checking in Calf they were a parsing and
printing problem, and that held. `vsound-fixed.sbel` elaborates to
`calf/evidence/target-vsound.bel`, written by hand from the table first, and Beluga accepts it;
`two-places.sbel` (now `calf/examples/two-places.calf`) covers the printing rules `vsound` does not use. The original
`vsound.sbel` was declined at line 11, where `let` is not a terminal. Ten seeded faults each come
back at their line in the author's notation (`tests/test-calf-beluga.mjs`): stated lines,
drawings, a substitution, the induction hypothesis, a missing case. Three things did not hold
as first written. The reading that `e[x]` prints as `E x` everywhere holds only in rules (D13).
Under a binder, a metavariable with no places has to be written `E[]` (D13). And Beluga does not
check coverage for a rule with a substituting premise, left out or drawn narrow (F8): two rows
of the same test pin that a missing `ev-app` case, and the original's `ev-let` drawing, are
accepted.

`vsound.sbel` was repaired first, as `vsound-fixed.sbel` (now `calf/examples/vsound-fixed.calf`):

1. It writes application two ways: `(app e1 e2)` in rule `ev-app` (line 41), `(e1 e2)` in the
   proof's case (line 95).
2. It writes `let` two ways (lines 46 and 108).
3. `let` and `in` are not declared terminals (line 3).
4. The proof states `e'` (lines 74, 85, 99, 112) where the statement binds `E'`. Each case's
   last line has to state that case's goal, as in `sum-fixed.sbel`.
5. Line 91 writes `e1 eval lambda \x. e3[x]` without parentheses, and a hole holds one atom.
6. The `ev-let` case draws its second premise as `e1 eval e1'` (line 106), where the rule has
   `e1 eval v1`: narrower than the rule. Beluga accepts it as written (F8), so this one is found
   by reading, not by checking.

**The surface (D14). Done 2 December 2026.** The examples are `.calf` now, translated line for
line, and elaborate to the same targets byte for byte. Every seeded fault above comes back from
its `.calf` line with the same message, and the layout has declines of its own: a missing `.`
or `qed`, cases not indented under their split, a tab in the indentation
(`tests/test-calf.mjs`). Each of the reader's 18 rules, switched off alone, fails a test.

**Specified, not built:** contexts, T1 to T5 (`docs/calf.md` §2). The paper can state the rules
and say which are designed and which are built. Phase 1 in `docs/calf.md` (`unique` end to end)
is not reachable before the paper, and the paper should say so (`docs/calf.md` §15.4: honest
"not yet" rows count).

## 6. Decided

Dean, 1 December 2026:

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

Dean, 2 December 2026:

7. **D13, binders**, as written.
8. **F8 is recorded, not worked around.** It is in §1 with its files (`calf/evidence/f8-*`), the
   paper says that the checker Calf relies on has this limit, and Calf adds nothing. That is the
   rule BelJar already keeps: it makes sure Beluga was asked, and does not second-guess the
   answer. The alternative was a check in Calf that every such rule is drawn. It would have to
   know when a rule cannot apply, because an inversion leaves those rules out, and knowing that
   is the matcher D4 rejected. No upstream report, as in item 1.

   Measured after this decision, the same day: F8 is wider than it was when decided. A case
   drawn narrower than its rule is not checked either, and `f8-narrow-false.bel` is a closed
   proof of an empty type with every rule drawn. A Calf-side check would still be the matcher:
   an inversion draws a rule narrower on purpose, and telling the two apart is unification.
   **Dean confirmed the decision for the wider finding, 2 December 2026.**
9. **D14, the surface**, as `calf/plan.md` recommended, with `notation` kept rather than
   `judgment`, every case drawing its rule, and `.calf` the only input: the `.sbel` reader is
   gone, not kept beside the new one. Unicode and ASCII spellings of one token wait.

Dean, 8 December 2026:

10. **D15, the shown form**, with a button to show the checks Calf adds, the shown form first.
    The shown form is checked by the tests, not again in the editor (the note's option 2).
    Checking it in the worker as well, and showing the checked form when it fails (option 1), is
    still open; it would double the Beluga time while the pane is open, and matters once the pane
    is used for teaching.

## 7. What changed in `docs/calf.md`

- §2 T9: removed by D2 rather than handled.
- §9 mechanism 1 ("Calf-side pre-check, primary … every coverage question"): replaced by §0 and
  D10. Name resolution stays on the Calf side.
- §12.4 (inversion uniqueness in the elaborator): Beluga's, under `--coverage`.
- §14 Phase 1's differential against `unique-standard.bel`: agrees up to explicit arguments and
  restates, not just naming.
- §16: F1 and F2 next to the September patch, now with their files in `calf/evidence/`.
- §16: F8, coverage and binders (2 December).
- §6: the surface as decided (D14), below the sketch, which it departs from in three places.
