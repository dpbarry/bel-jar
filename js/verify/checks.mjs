/**
 * What a record's page says Beluga checked (docs/LIBRARY.md §4, Dean 13
 * November): how many of its functions Beluga checked the termination of, and
 * each one it did not, with why and where. Read from a verdict's reasons
 * (verdict.mjs, the one owner of their words) and the functions in its files
 * (declarations.mjs `functionCount`, from the reading verdict.mjs itself makes), so the
 * count and the list cannot disagree with the verdict.
 *
 * Compact, as records.json carries it:
 *   { functions, unchecked: [[file, line, theorem, why]], notes: [[file, line, words]] }
 * `why` is 'total' (no totality declaration), 'trust', or 'holes:N'. A note is
 * about no one function: a suite Beluga refuses with coverage checked
 * everywhere (where Beluga says, when it says), or holes outside any function.
 */
// No imports: home's bundle draws a record's page with this (the count of functions, declarations.mjs
// `functionCount`, comes with the record or from the lazily loaded parser).

/** A reason about one function, as a kind: 'total' | 'trust' | 'holes:N', or null when it is about no function. */
export function reasonKind(r) {
  if (!r || !r.theorem) return null;
  if (/has no totality declaration/.test(r.words)) return 'total';
  if (/is trusted \(\/ trust \/\)/.test(r.words)) return 'trust';
  const h = /has (\d+) holes? open/.exec(r.words);
  if (h) return 'holes:' + h[1];
  return null;
}

/** The account from `functions` (how many) and a verdict's `reasons`. */
export function checksOf(functions, reasons) {
  const byFn = new Map();
  const notes = [];
  for (const r of reasons || []) {
    const kind = reasonKind(r);
    if (!kind) {
      notes.push(noteOf(r));
      continue;
    }
    const key = r.file + '\u0000' + r.line + '\u0000' + r.theorem;
    if (!byFn.has(key)) byFn.set(key, [r.file, r.line, r.theorem, kind]);
    // A hole says more than a missing declaration: the proof is not finished.
    else if (kind.startsWith('holes:')) byFn.get(key)[3] = kind;
  }
  return { functions, unchecked: [...byFn.values()], notes };
}

/** A reason about no one function, said plainly: Beluga's own error is in the log, not on the page. */
export function noteOf(r) {
  const words = String(r.words || '');
  if (/^With coverage checked everywhere/.test(words)) {
    const at = /File "([^"]+)", line (\d+)/.exec(words);
    return at ? [at[1], Number(at[2]), 'Not every case is covered'] : [r.file || null, null, 'Not every case is covered'];
  }
  return [r.file || null, Number.isInteger(r.line) ? r.line : null, words];
}

/** What a kind says, in a row of the list. */
export function whyWords(why) {
  if (why === 'total') return 'No totality declaration';
  if (why === 'trust') return 'Trusted';
  const n = Number(String(why).split(':')[1]) || 0;
  return n === 1 ? '1 hole open' : n + ' holes open';
}

/** The sentence over the list. */
export function checksSentence(c, level) {
  const n = c.functions;
  const done = Math.max(0, n - c.unchecked.length);
  const fns = n === 1 ? 'function' : 'functions';
  if (!n) return level === 'checked' ? 'Beluga checked every type. There are no functions whose termination it could check.' : 'There are no functions whose termination Beluga could check.';
  if (level === 'checked') return n === 1 ? 'Beluga checked termination and coverage for its one function.' : `Beluga checked termination and coverage for all ${n} ${fns}.`;
  if (!c.unchecked.length) return n === 1 ? 'Beluga checked termination for its one function.' : `Beluga checked termination for all ${n} ${fns}.`;
  return `Beluga checked termination for ${done} of ${n} ${fns}.`;
}

/** What is said after it: cases not covered, holes outside any function. '' when there are none. */
export function notesSentence(c) {
  const cover = c.notes.filter((n) => n[2] === 'Not every case is covered').length;
  const other = c.notes.length - cover;
  const out = [];
  if (cover) out.push(cover === 1 ? 'With coverage checked, one place has cases not covered.' : `With coverage checked, ${cover} places have cases not covered.`);
  if (other) out.push(other === 1 ? 'One more thing was not checked.' : `${other} more things were not checked.`);
  return out.join(' ');
}
