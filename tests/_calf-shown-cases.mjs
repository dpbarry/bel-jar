// Calf programs for the shown form (calf/contract.md D15), each appended to sum-fixed.calf: one for
// every place the shown form keeps a check, or writes a fact where it is used. tests/test-calf.mjs
// holds the shape of each shown form; tests/test-calf-beluga.mjs has Beluga accept each one, in
// both forms.

/** A split before the last line, its fact cited after it: the split keeps its restate. */
export const SPLIT = `theorem t : if N : n then (s N) + (s z) = (s (s N)).
proof
  y : N + (s z) = (s N) by case analysis on N.
    case z
      z + (s z) = (s z) by rule sum-z.
    case (s M)
      (s M) + (s z) = (s (s M)) by theorem plus1 on N.
  (s N) + (s z) = (s (s N)) by rule sum-s on y.
qed`;

/** A split as the last line of a case that is not the last: in parentheses. */
export const NESTED = `theorem t : if N : n and M : n then N + (s z) = (s N).
proof by case analysis on N.
  case z
    z + (s z) = (s z) by case analysis on M.
      case z
        z + (s z) = (s z) by rule sum-z.
      case (s K)
        z + (s z) = (s z) by rule sum-z.
  case (s P)
    (s P) + (s z) = (s (s P)) by theorem plus1 on N.
qed`;

/** Rule facts whose premises fix their type, in a chain: one term where they are used. */
export const INPLACE = `theorem t : if D : N1 + N2 = N3 then (s (s N1)) + (s N2) = (s (s (s N3))).
proof
  a : (s N1) + N2 = (s N3) by rule sum-s on D.
  b : (s (s N1)) + N2 = (s (s N3)) by rule sum-s on a.
  (s (s N1)) + (s N2) = (s (s (s N3))) by theorem sum-s-rh on b.
qed`;

/** A rule fact nothing uses: not written. */
export const UNUSED = `theorem t : z < (s z).
proof
  q : z < (s z) by rule less-one.
  z < (s z) by rule less-one.
qed`;

/** A rule with no premises, cited before the last line: nothing fixes its N, so it keeps its line. */
export const AXIOM = `theorem t : if N : n then z + (s (s N)) = (s (s N)).
proof
  q : z + (s N) = (s N) by rule sum-z.
  h : z + (s (s N)) = (s (s N)) by theorem sum-s-rh on q.
  z + (s (s N)) = (s (s N)) by theorem sum-s-rh on q.
qed`;

/** The same rule cited by the last line, where the goal fixes its type: in place. */
export const AXIOM_LAST = `theorem t : if N : n then z + (s (s N)) = (s (s N)).
proof
  q : z + (s N) = (s N) by rule sum-z.
  z + (s (s N)) = (s (s N)) by theorem sum-s-rh on q.
qed`;

/** A rule fact split on, its premises fixing its type: in place. */
export const SUBJECT = `theorem t : if D : N1 + N2 = N3 then (s N1) + (s N2) = (s (s N3)).
proof
  a : (s N1) + N2 = (s N3) by rule sum-s on D.
  (s N1) + (s N2) = (s (s N3)) by case analysis on a.
    case rule
      I : M1 + N2 = M3
      ------ sum-s
      (s M1) + N2 = (s M3)

      h : M1 + (s N2) = (s M3) by theorem sum-s-rh on I.
      (s M1) + (s N2) = (s (s M3)) by rule sum-s on h.
qed`;

/** A rule fact with no premises split on: restated. */
export const AXIOM_SUBJECT = `theorem t : if N2 : n then z + (s N2) = (s N2).
proof
  z0 : z + N2 = N2 by rule sum-z.
  z + (s N2) = (s N2) by case analysis on z0.
    case rule
      ------ sum-z
      z + M = M

      z + (s M) = (s M) by rule sum-z.
qed`;

/** A premise rebound by a case before the fact is used: the fact keeps its line. */
export const REBOUND = `theorem t : if D : N1 + N2 = N3 and E : N1 + N2 = N3 then (s N1) + (s N2) = (s (s N3)).
proof
  x : (s N1) + N2 = (s N3) by rule sum-s on D.
  (s N1) + (s N2) = (s (s N3)) by case analysis on E.
    case rule
      ------ sum-z
      z + M = M

      (s z) + (s M) = (s (s M)) by theorem sum-s-rh on x.
    case rule
      D : M1 + N2 = M3
      ------ sum-s
      (s M1) + N2 = (s M3)

      (s (s M1)) + (s N2) = (s (s (s M3))) by theorem sum-s-rh on x.
qed`;

/** The same, the case's premise named apart: the fact is written in place again. */
export const REBOUND_APART = REBOUND.replace('      D : M1 + N2 = M3', '      F : M1 + N2 = M3');

/** A line under a drawn case that names a metavariable only the drawing binds: that case keeps it. */
export const NAMED = `theorem t : if D : N1 + N2 = N3 then N1 + (s z) = (s N1).
proof by case analysis on D.
  case rule
    ------ sum-z
    z + M = M

    z + (s z) = (s z) by rule sum-z.
  case rule
    I : M1 + N2 = M3
    ------ sum-s
    (s M1) + N2 = (s M3)

    p : M1 + (s z) = (s M1) by theorem plus1 on M1.
    (s M1) + (s z) = (s (s M1)) by rule sum-s on p.
qed`;

/** A restate kept inside a drawn case names the case's metavariables (M3): the case keeps its drawing. */
export const KEPT_IN_CASE = `theorem t : if D : N1 + N2 = N3 then N1 + (s N2) = (s N3).
proof by case analysis on D.
  case rule
    ------ sum-z
    z + M = M

    z + (s M) = (s M) by rule sum-z.
  case rule
    I : M1 + N2 = M3
    ------ sum-s
    (s M1) + N2 = (s M3)

    q : z + (s M3) = (s M3) by rule sum-z.
    r : z + (s (s M3)) = (s (s M3)) by theorem sum-s-rh on q.
    h : M1 + (s N2) = (s M3) by theorem sum-s-rh on I.
    (s M1) + (s N2) = (s (s M3)) by rule sum-s on h.
qed`;

/** A case inside a drawn case names the drawing's metavariable (M1): the drawn case keeps its drawing. */
export const NESTED_NAMED = `theorem t : if D : N1 + N2 = N3 and K : n then N1 + (s z) = (s N1).
proof by case analysis on D.
  case rule
    ------ sum-z
    z + M = M

    z + (s z) = (s z) by rule sum-z.
  case rule
    I : M1 + N2 = M3
    ------ sum-s
    (s M1) + N2 = (s M3)

    (s M1) + (s z) = (s (s M1)) by case analysis on K.
      case z
        p : M1 + (s z) = (s M1) by theorem plus1 on M1.
        (s M1) + (s z) = (s (s M1)) by rule sum-s on p.
      case (s J)
        p : M1 + (s z) = (s M1) by theorem plus1 on M1.
        (s M1) + (s z) = (s (s M1)) by rule sum-s on p.
qed`;

/** A premise with no name: _ in the pattern. Rules with no premises, in place in the last line. */
export const UNNAMED = `theorem t : if D : N1 < N2 then N1 < (s N2).
proof by case analysis on D.
  case rule
    ------ less-one
    m < (s m)

    a : m < (s m) by rule less-one.
    b : (s m) < (s (s m)) by rule less-one.
    m < (s (s m)) by rule less-transitive on a, b.
  case rule
    p : a1 < a3
    a3 < a2
    ---- less-transitive
    a1 < a2

    q : a2 < (s a2) by rule less-one.
    a1 < (s a2) by rule less-transitive on D, q.
qed`;

export const SHOWN_CASES = Object.freeze({
  SPLIT, NESTED, INPLACE, UNUSED, AXIOM, AXIOM_LAST, SUBJECT, AXIOM_SUBJECT, REBOUND, REBOUND_APART, NAMED,
  KEPT_IN_CASE, NESTED_NAMED, UNNAMED,
});
