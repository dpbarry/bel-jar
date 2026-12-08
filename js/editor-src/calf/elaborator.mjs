// Calf's elaborator: .calf text to Beluga text and a line map, and Beluga's verdict back at the
// .calf line (calf/contract.md). Pure: no I/O, no Node, so the editor bundles it (calf/editor-plan.md)
// and the command line, calf/calf.mjs, imports it. Calf writes; Beluga decides (contract §0).
//
// Tests: tests/test-calf.mjs (the elaborator alone), tests/test-calf-beluga.mjs (with Beluga).

/** A refusal by Calf itself, at a .calf line. Beluga never saw the file. */
export class Decline extends Error {
  constructor(line, msg) { super(msg); this.line = line; }
}
const decline = (line, msg) => { throw new Decline(line, msg); };

const count = (n, what) => `${n} ${what}${n === 1 ? '' : 's'}`;

// Beluga's reserved words: no constant may be one, and no totality argument either.
const KEYWORDS = new Set(['and', 'block', 'by', 'case', 'coinductive', 'else', 'end', 'fn', 'fun', 'if',
  'impossible', 'in', 'inductive', 'let', 'LF', 'mlam', 'module', 'of', 'rec', 'schema', 'some',
  'stratified', 'struct', 'then', 'total', 'trust', 'type']);

// ───────────────────────── lexer ─────────────────────────

// The tokens, once: the lexer below and the editor's highlighter (calf-language.mjs) read
// these. Hyphens join identifiers (sum-s, n1-n2), as in SASyLF; write n1 - n2 with spaces.
export const CALF_WORD = /[A-Za-z_][A-Za-z0-9_']*(?:-[A-Za-z0-9_']+)*/;
export const CALF_BAR = /-{3,}/;
export const CALF_BLOCK_COMMENT = /%\{[\s\S]*?\}%/;
// The words Calf itself reads, wherever it reads them (D14). Anything else is the author's.
// tests/test-calf.mjs holds this list to the words the reader matches.
export const SURFACE_WORDS = Object.freeze(['analysis', 'and', 'by', 'case', 'hypothesis', 'if', 'induction',
  'lemma', 'notation', 'on', 'proof', 'qed', 'rule', 'syntax', 'then', 'theorem', 'variables']);

export function lex(src) {
  // %{ … }% and % … comments become spaces, so lines and columns survive
  src = src.replace(new RegExp(CALF_BLOCK_COMMENT.source, 'g'), (m) => m.replace(/[^\n]/g, ' '));
  src = src.replace(/%[^\n]*/g, (m) => ' '.repeat(m.length));
  const toks = [];
  const re = new RegExp(`(\\n)|([ \\t\\r]+)|(${CALF_BAR.source})|(::=)|(${CALF_WORD.source})|(.)`, 'gy');
  let line = 1;
  let start = 0;                            // where the line starts
  let first = true;                         // no token yet on this line
  let tab = false;                          // a tab before the line's first token
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) { line++; start = m.index + 1; first = true; tab = false; continue; }
    if (m[2]) { if (first && m[2].includes('\t')) tab = true; continue; }
    const tok = m[3] ? { t: 'bar', v: m[3] } : m[4] ? { t: 'sym', v: '::=' } : m[5] ? { t: 'id', v: m[5] } : { t: 'sym', v: m[6] };
    tok.line = line;
    tok.col = m.index - start;
    if (first && tab) tok.tabIndent = true;
    first = false;
    toks.push(tok);
  }
  return toks;
}

// ───────────────────── terms and judgments ─────────────────────
//
// A judgment written in the author's notation has no fixed grammar: it is a run of tokens,
// decoded against the declared notations by its shape. Holes then give their contents a
// category, and that is the only place a metavariable's category comes from (D1).

const isSym = (t, v) => !!t && t.t === 'sym' && t.v === v;

// Parentheses group. A name followed by `[ … ]` is one atom, a metavariable with places
// (D13), and each place is a run of atoms of its own.
function group(run) {
  let j = 0;
  const go = (inPlace) => {
    const out = [];
    while (j < run.length && !isSym(run[j], ')') && !isSym(run[j], ']') && !(inPlace && isSym(run[j], ','))) {
      const t = run[j];
      if (isSym(t, '(')) {
        j++;
        out.push({ group: go(false), line: t.line });
        if (!isSym(run[j], ')')) decline(t.line, "a '(' is not closed");
        j++;
      } else if (isSym(t, '[')) {
        const prev = out[out.length - 1];
        if (!prev || prev.t !== 'id') decline(t.line, "a '[' comes after the name of a metavariable, as in e[x]");
        j++;
        const places = [];
        for (;;) {
          places.push(go(true));
          if (isSym(run[j], ',')) { j++; continue; }
          if (!isSym(run[j], ']')) decline(t.line, "a '[' is not closed");
          j++;
          break;
        }
        if (places.some((p) => !p.length)) decline(t.line, `'${prev.v}[…]' has an empty place; each place holds a term`);
        out[out.length - 1] = { meta: prev.v, places, line: prev.line };
      } else {
        out.push(t);
        j++;
      }
    }
    return out;
  };
  const out = go(false);
  if (j < run.length) decline(run[j].line, `a '${run[j].v}' has no '${run[j].v === ')' ? '(' : '['}'`);
  return out;
}

// A term where a `cat` goes (null in a place: the place says nothing yet). A constructor must
// be one of `cat`'s, and its production is followed: categories, binding places, and words
// written as they stand (D13). A name bound around this position is its variable; any other
// name is a metavariable, and this position gives it its category. Prefix with known arities,
// so `s s N` reads as s (s N). `bound`: the names bound here, to their categories.
function term(file, atoms, pos, line, cat, bound) {
  const a = atoms[pos.i++];
  const what = cat || 'term';
  if (!a) decline(line, `a ${what} is missing here`);
  if (a.group) {
    const p = { i: 0 };
    const t = term(file, a.group, p, a.line, cat, bound);
    if (p.i !== a.group.length) decline(a.line, 'extra symbols inside parentheses');
    return t;
  }
  const name = a.meta !== undefined ? a.meta : a.v;
  if (a.meta === undefined && a.t !== 'id') decline(a.line, `'${a.v}' cannot stand where a ${what} goes`);
  const con = file.cons.get(name);
  if (con && a.meta !== undefined) decline(a.line, `'${name}' is a constructor; only a metavariable has places, as in e[x]`);
  if (con) {
    if (cat && con.cat !== cat) decline(a.line, `'${name}' is a ${con.cat}, but a ${cat} goes here`);
    const t = { con: con.name, bel: con.bel, args: [], bnames: [], names: [], line: a.line };
    for (const f of con.form) {
      if (f.lit !== undefined) {
        const w = atoms[pos.i++];
        if (!w || w.group || w.meta !== undefined || w.v !== f.lit) decline(w ? w.line : a.line, `'${con.name}' is written ${showForm(con)}: expected '${f.lit}' here`);
      } else if (f.bind !== undefined) {
        const w = atoms[pos.i++];
        if (!w || w.group || w.meta !== undefined || w.t !== 'id') decline(w ? w.line : a.line, `'${con.name}' is written ${showForm(con)}: a name goes where '${f.name}' is bound`);
        if (file.consts.has(w.v) && !file.vars.has(w.v)) decline(w.line, `'${w.v}' is the ${file.consts.get(w.v).kind} declared at line ${file.consts.get(w.v).line}, so it cannot be a bound name`);
        if (KEYWORDS.has(w.v)) decline(w.line, `'${w.v}' is a word Beluga reserves, so it cannot be a bound name`);
        if (t.names.some((n) => n.v === w.v)) decline(w.line, `'${w.v}' is bound twice in one '${con.name}'`);
        t.names.push({ v: w.v, cat: f.cat, line: w.line });
      } else {
        const inner = new Map(bound);
        for (const k of f.binds) inner.set(t.names[k].v, { cat: t.names[k].cat });
        t.args.push(term(file, atoms, pos, a.line, f.cat, inner));
        t.bnames.push(f.binds.map((k) => t.names[k].v));
      }
    }
    return t;
  }
  if (bound.has(name)) {
    if (a.meta !== undefined) decline(a.line, `'${name}' is a bound variable here; only a metavariable has places`);
    const b = bound.get(name);
    if (cat && b.cat !== cat) decline(a.line, `'${name}' is bound as a ${b.cat}, but a ${cat} goes here`);
    return { bv: name, cat: b.cat, line: a.line };
  }
  if (file.vars.has(name)) decline(a.line, `'${name}' is a variable, and nothing binds it here: an open term needs a context, which this slice does not have`);
  if (!/^[A-Za-z]/.test(name)) decline(a.line, `'${name}': a metavariable starts with a letter`);
  const places = (a.places || []).map((run) => {
    const p = { i: 0 };
    const t = term(file, run, p, a.line, null, bound);
    if (p.i !== run.length) decline(a.line, `extra symbols in a place of '${name}'`);
    return t;
  });
  return { v: name, cat, places, line: a.line };
}

// A constructor's production, for messages: lambda \x. exp[x]
function showForm(con) {
  const parts = [con.name];
  con.form.forEach((f, k) => {
    const s = f.lit !== undefined ? f.lit : f.bind !== undefined ? f.name : `${f.cat}${f.bnames.length ? `[${f.bnames.join(', ')}]` : ''}`;
    if (f.bind !== undefined && isLit(con.form[k - 1], '\\')) parts[parts.length - 1] += s;
    else if (isLit(f, '.') && k > 0 && con.form[k - 1].bind !== undefined) parts[parts.length - 1] += s;
    else parts.push(s);
  });
  return parts.join(' ');
}
const isLit = (f, v) => !!f && f.lit === v;

function judgment(file, run, lineIfEmpty) {
  if (!run.length) decline(lineIfEmpty, 'a judgment is missing here');
  const line = run[0].line;
  const atoms = group(run);
  const fits = [...file.judgs.values()].filter((j) => j.form.length === atoms.length
    && j.form.every((f, k) => f.hole || (!atoms[k].group && atoms[k].v === f.lit)));
  if (fits.length !== 1) {
    const said = run.map((t) => t.v).join(' ');
    decline(line, `'${said}' ${fits.length ? 'matches more than one notation' : 'matches no declared notation'}`);
  }
  const j = fits[0];
  const args = [];
  j.form.forEach((f, k) => { if (f.hole) args.push(term(file, [atoms[k]], { i: 0 }, line, f.hole, new Map())); });
  return { judg: j.name, args, line };
}

// ───────────────────────── parser ─────────────────────────
//
// A .calf file is read by lines (D14). A declaration starts at the left margin, and everything
// that belongs to it is indented under it: a category's lines under `syntax`, the rules under
// their `notation`, a statement's continuation under `theorem`, the lines of a proof under
// `proof`, a split's cases under the line that splits, and a case's drawing and lines under
// its `case`.

const isWord = (t, v) => !!t && t.t === 'id' && t.v === v;
// Words Calf reads in statements and proofs: a notation may not use them (D14).
const CALF_WORDS = new Set(['if', 'then', 'and', 'by']);

// The tokens of each line, with the line's indentation (the column of its first token).
function linesOf(toks) {
  const out = [];
  for (const t of toks) {
    const last = out[out.length - 1];
    if (last && last.line === t.line) { last.toks.push(t); continue; }
    if (t.tabIndent) decline(t.line, 'this line is indented with a tab; Calf reads indentation, so indent with spaces');
    out.push({ line: t.line, indent: t.col, toks: [t] });
  }
  return out;
}

export function parse(src) {
  const L = linesOf(lex(src));
  let i = 0;
  const lastLine = () => (L.length ? L[L.length - 1].line : 1);
  const lineNow = () => (i < L.length ? L[i].line : lastLine());
  const under = (indent) => i < L.length && L[i].indent > indent;   // the next line is indented under `indent`

  const file = {
    terminals: new Set(), cats: new Map(), cons: new Map(), judgs: new Map(), rules: new Map(),
    thms: [], consts: new Map(), vars: new Map(),
  };
  // One namespace for everything Beluga sees as a constant, and the variables. A constructor
  // may be a word Beluga reserves: it is written with a `!` there (D13).
  const declare = (name, kind, line) => {
    if (KEYWORDS.has(name) && kind !== 'constructor') decline(line, `'${name}' is a word Beluga reserves`);
    const had = file.consts.get(name);
    if (had) decline(line, `'${name}' is already declared, as a ${had.kind} at line ${had.line}`);
    file.consts.set(name, { kind, line });
  };
  const jdg = (run, line) => judgment(file, run, line);
  const named = (run, line) => (run.length > 1 && isSym(run[1], ':') && run[0].t === 'id'
    ? { name: run[0].v, nameLine: run[0].line, ...jdg(run.slice(2), line) }
    : { name: null, ...jdg(run, line) });

  // A drawn rule, in a notation or a case: premises one per line, a line of dashes with the
  // rule's name, and the conclusion on the line under it. Its lines are indented under `indent`.
  const ruleShape = (indent, inCase) => {
    const prems = [];
    while (under(indent) && L[i].toks[0].t !== 'bar') {
      const ln = L[i++];
      if (inCase && ln.toks.some((t) => isWord(t, 'by'))) {
        decline(ln.line, "'case rule' is followed by the rule, drawn: its premises, a line of dashes with its name, and its conclusion; the case's lines come after");
      }
      const bar = ln.toks.find((t) => t.t === 'bar');
      if (bar) decline(bar.line, "a line of dashes stands on its own line, with the rule's name after it");
      prems.push(named(ln.toks, ln.line));
    }
    if (!under(indent)) decline(prems.length ? prems[prems.length - 1].line : lineNow(), 'this rule has no line of dashes under its premises');
    const barLn = L[i++];
    const [bar, name, ...extra] = barLn.toks;
    if (!name || name.t !== 'id') decline(barLn.line, "a rule's name goes after its line of dashes");
    if (extra.length) decline(barLn.line, `'${extra[0].v}' after the name of rule '${name.v}': the conclusion goes on the line under the dashes`);
    if (!under(indent) || L[i].toks[0].t === 'bar') decline(barLn.line, `rule '${name.v}' has no conclusion: it goes on the line under the dashes`);
    const cl = L[i++];
    return { name: name.v, nameLine: name.line, prems, concl: jdg(cl.toks, cl.line), line: bar.line };
  };

  // ── syntax: categories, and the variables ──
  const syntax = (ln) => {
    if (ln.toks.length > 1) decline(ln.line, "'syntax' stands on its own line, with the categories indented under it");
    const raw = [];
    const varLines = [];
    const alts = (toks, line) => {
      const out = [[]];
      for (const t of toks) {
        if (isSym(t, '|')) out.push([]);
        else out[out.length - 1].push(t);
      }
      if (out.some((a) => !a.length)) decline(line, "an empty production: write something between each '|'");
      return out;
    };
    while (under(0)) {
      const l = L[i++];
      const t = l.toks;
      if (t[0].t === 'id' && isSym(t[1], '::=')) {
        raw.push({ cat: t[0], alts: alts(t.slice(2), l.line) });
      } else if (isWord(t[0], 'variables')) {
        const colon = t.findIndex((x) => isSym(x, ':'));
        const names = t.slice(1, colon < 0 ? t.length : colon);
        if (colon < 0 || !names.length || colon !== t.length - 2 || t[colon + 1].t !== 'id') decline(l.line, "expected 'variables x y : category'");
        names.forEach((x) => { if (x.t !== 'id') decline(l.line, `'${x.v}' cannot be a variable's name`); });
        varLines.push({ names, cat: t[colon + 1] });
      } else if (isSym(t[0], '|')) {
        if (!raw.length) decline(l.line, "a line starting with '|' continues the category above it, and there is none");
        raw[raw.length - 1].alts.push(...alts(t.slice(1), l.line));
      } else {
        decline(l.line, "expected 'category ::= …', a line of more productions starting with '|', or 'variables x : category'");
      }
    }
    if (!raw.length) decline(ln.line, "'syntax' declares no categories");
    for (const { cat } of raw) {
      declare(cat.v, 'category', cat.line);
      file.cats.set(cat.v, { name: cat.v, line: cat.line, cons: [] });
    }
    // A variable makes no constructor: Beluga's own LF variables are the variables (D13).
    for (const { names, cat } of varLines) {
      if (!file.cats.has(cat.v)) decline(cat.line, `'${cat.v}' is not a category declared under 'syntax'`);
      for (const x of names) {
        declare(x.v, 'variable', x.line);
        file.vars.set(x.v, { name: x.v, cat: cat.v, line: x.line });
      }
    }
    for (const { cat, alts: as } of raw) {
      for (const alt of as) {
        const [head, ...rest] = alt;
        // A production starts with a terminal: any word that is not a category or a variable.
        if (head.t === 'id' && file.vars.has(head.v)) {
          decline(head.line, `'${head.v}' is a variable (line ${file.vars.get(head.v).line}), and a production starts with a terminal; variables are declared with 'variables'`);
        }
        if (head.t !== 'id' || file.cats.has(head.v)) {
          decline(head.line, `a production of '${cat.v}' must start with a terminal (mixfix syntax is not in this slice)`);
        }
        file.terminals.add(head.v);
        // After the head: categories, which may list variables bound in them (exp[x]); a variable
        // standing alone, where it is bound; and words and symbols written as they stand (D13).
        const form = [];
        const binders = [];                 // the binding places so far: name, category
        for (let k = 0; k < rest.length; k++) {
          const r = rest[k];
          if (r.t === 'id' && file.cats.has(r.v)) {
            const f = { arg: form.filter((x) => x.arg !== undefined).length, cat: r.v, binds: [], bnames: [] };
            if (isSym(rest[k + 1], '[')) {
              k += 2;
              for (;;) {
                const b = rest[k];
                if (!b || b.t !== 'id') decline((b || r).line, `'${r.v}[…]' lists the variables bound in it, by name`);
                const at = binders.findIndex((x) => x.name === b.v);
                if (at < 0) decline(b.line, `'${b.v}' is listed in '${r.v}[…]', but it is not bound earlier in this production`);
                if (f.binds.includes(at)) decline(b.line, `'${b.v}' is listed twice in '${r.v}[…]'`);
                f.binds.push(at);
                f.bnames.push(b.v);
                k++;
                if (isSym(rest[k], ',')) { k++; continue; }
                if (!isSym(rest[k], ']')) decline(r.line, `a '[' after '${r.v}' is not closed`);
                break;
              }
            }
            form.push(f);
          } else if (r.t === 'id' && file.vars.has(r.v)) {
            if (binders.some((x) => x.name === r.v)) decline(r.line, `'${r.v}' is bound twice in this production`);
            form.push({ bind: binders.length, name: r.v, cat: file.vars.get(r.v).cat });
            binders.push({ name: r.v, cat: file.vars.get(r.v).cat });
          } else if (r.t === 'id') {
            file.terminals.add(r.v);
            form.push({ lit: r.v });
          } else if (r.t === 'sym' && !['(', ')', '[', ']', ','].includes(r.v)) {
            form.push({ lit: r.v });
          } else {
            decline(r.line, `'${r.v}' cannot be written in a production`);
          }
        }
        declare(head.v, 'constructor', head.line);
        const args = form.filter((f) => f.arg !== undefined);
        // Beluga's type: a category with variables bound in it is a function of them
        const type = [...args.map((f) => (f.binds.length ? `(${[...f.binds.map((b) => binders[b].cat), f.cat].join(' -> ')})` : f.cat)), cat.v].join(' -> ');
        const con = { name: head.v, bel: KEYWORDS.has(head.v) ? `${head.v}!` : head.v, cat: cat.v, form, args: args.map((f) => f.cat), type, line: head.line };
        file.cats.get(cat.v).cons.push(con);
        file.cons.set(con.name, con);
      }
    }
  };

  // ── notation name : form, and its rules under it ──
  const notation = (ln) => {
    const [, name, colon, ...form] = ln.toks;
    if (!name || name.t !== 'id') decline(ln.line, "expected a judgment's name after 'notation'");
    if (!isSym(colon, ':')) decline(ln.line, `expected ':' after '${name.v}'`);
    if (!form.length) decline(ln.line, `notation '${name.v}' has no form after its ':'`);
    for (const t of form) {
      if (CALF_WORDS.has(t.v) || isSym(t, '.')) decline(t.line, `'${t.v}' is read by Calf in statements and proofs, so a notation cannot use it`);
      if (t.t === 'bar') decline(t.line, 'a notation cannot contain a line of dashes');
    }
    // A literal cannot have a category's name: it is how a notation says which tokens are holes.
    const shape = form.map((t) => (file.cats.has(t.v) ? { hole: t.v } : { lit: t.v }));
    declare(name.v, 'judgment', name.line);
    const skel = shape.map((f) => (f.hole ? '_' : f.lit)).join(' ');
    // Lookup cannot use hole categories (D1 decides them from the lookup), so shapes must differ.
    for (const j of file.judgs.values()) {
      if (j.skel === skel) decline(name.line, `notation '${name.v}' has the same shape as '${j.name}' (line ${j.line}); a judgment is found by its shape, so two may not share one`);
    }
    const judg = { name: name.v, form: shape, skel, rules: [], line: name.line };
    file.judgs.set(name.v, judg);
    while (under(0)) {
      const r = ruleShape(0, false);
      if (r.concl.judg !== name.v) decline(r.line, `rule '${r.name}' concludes '${r.concl.judg}', but it is declared under '${name.v}'`);
      declare(r.name, 'rule', r.nameLine);
      judg.rules.push(r);
      file.rules.set(r.name, r);
    }
  };

  // ── proofs: facts and splits (calf.md §3.1) ──
  const onNames = (toks, line) => {          // `on A, B` → [{ name, line }]
    if (!toks.length) return [];
    if (!isWord(toks[0], 'on')) decline(line, `expected 'on', found '${toks[0].v}'`);
    const out = [];
    for (let k = 1; ; k += 2) {
      const t = toks[k];
      if (!t || t.t !== 'id') decline(line, `expected a name after '${toks[k - 1].v}'`);
      out.push({ name: t.v, line: t.line });
      if (k + 1 === toks.length) return out;
      if (!isSym(toks[k + 1], ',')) decline(line, `expected ',' between the names after 'on', found '${toks[k + 1].v}'`);
    }
  };
  // One line of a proof, `[X :] J by <justification>.`, with a split's cases under it. For
  // `proof by …`, `stated` is the theorem's statement.
  const lineItem = (ln, toks, stated) => {
    const line = ln.line;
    if (!isSym(toks[toks.length - 1], '.')) decline(line, "a line of a proof ends with '.'");
    let just = toks.slice(0, -1);
    if (!stated) {
      const k = just.findIndex((t) => isWord(t, 'by'));
      if (k < 0) decline(line, "expected '<judgment> by <justification>.'");
      stated = named(just.slice(0, k), line);
      just = just.slice(k + 1);
    }
    const [w, w2] = just;
    if (isWord(w, 'rule') || isWord(w, 'theorem') || isWord(w, 'lemma')) {
      const r = w2;
      if (!r || r.t !== 'id') decline(line, `expected a ${w.v === 'rule' ? 'rule' : 'theorem'} name after '${w.v}'`);
      const on = onNames(just.slice(2), line);
      return w.v === 'rule'
        ? { kind: 'fact', by: 'rule', cite: r.v, on, ...stated, line }
        : { kind: 'fact', by: 'thm', cite: r.v, citeLine: r.line, on, ...stated, line };
    }
    if (isWord(w, 'induction') && isWord(w2, 'hypothesis')) {
      return { kind: 'fact', by: 'ih', on: onNames(just.slice(2), line), ...stated, line };
    }
    const induction = isWord(w, 'induction');
    if (induction || (isWord(w, 'case') && isWord(w2, 'analysis'))) {
      const rest = just.slice(induction ? 1 : 2);
      if (!isWord(rest[0], 'on') || !rest[1] || rest[1].t !== 'id') decline(line, `expected 'by ${induction ? 'induction' : 'case analysis'} on <name>.'`);
      if (rest.length > 2) decline(line, `'${rest[2].v}' after the name to split on`);
      const branches = cases(ln.indent);
      if (!branches.length) decline(line, "a split needs its cases, each a 'case' indented under it");
      return { kind: 'split', induction, on: rest[1].v, onLine: rest[1].line, branches, ...stated, line };
    }
    return decline(line, `unknown justification 'by${just.length ? ` ${just.map((t) => t.v).join(' ')}` : ''}'`);
  };
  // The lines of a proof: those indented under `indent`, each at the indentation of the first.
  const items = (indent) => {
    const out = [];
    if (!under(indent)) return out;
    const at = L[i].indent;
    while (under(indent)) {
      const ln = L[i];
      if (ln.indent !== at) {
        decline(ln.line, ln.indent > at
          ? 'this line is indented further than the line above it, which has no cases'
          : 'this line is indented less than the lines above it, and further than the line they belong to');
      }
      if (isWord(ln.toks[0], 'case')) decline(ln.line, "a 'case' goes under a line that splits ('by induction on …' or 'by case analysis on …'), indented further than it");
      i++;
      out.push(lineItem(ln, ln.toks));
    }
    return out;
  };
  // A split's cases: `case rule` with the rule drawn under it, or `case <term>`, then its lines.
  const cases = (indent) => {
    const out = [];
    if (!under(indent)) return out;
    const at = L[i].indent;
    while (under(indent)) {
      const ln = L[i];
      if (ln.indent !== at) decline(ln.line, 'the cases of a split are all indented alike');
      if (!isWord(ln.toks[0], 'case')) decline(ln.line, "expected 'case': the lines indented under a split are its cases");
      i++;
      if (isWord(ln.toks[1], 'rule')) {
        if (ln.toks.length > 2) decline(ln.line, "'case rule' stands on its own line, with the rule drawn under it");
        const shape = ruleShape(at, true);
        out.push({ rule: shape, body: items(at), line: ln.line });
      } else {
        if (ln.toks.length < 2) decline(ln.line, "expected 'case rule', with the rule drawn under it, or 'case <term>'");
        out.push({ pat: ln.toks.slice(1), body: items(at), line: ln.line });
      }
    }
    return out;
  };

  // ── theorem name : [if D : J and N : c then] J.  proof … qed ──
  const theorem = (ln) => {
    const [kwTok, name, colon, ...rest] = ln.toks;
    const kw = kwTok.v;
    if (!name || name.t !== 'id') decline(ln.line, `expected a ${kw} name after '${kw}'`);
    if (!isSym(colon, ':')) decline(ln.line, `expected ':' after '${name.v}'`);
    // the statement ends with the '.' that ends a line: this one, or one indented under it
    const stmt = [...rest];
    let end = ln;
    while (!isSym(end.toks[end.toks.length - 1], '.')) {
      if (!under(0)) decline(end.line, `the statement of ${kw} ${name.v} ends with '.'`);
      end = L[i++];
      stmt.push(...end.toks);
    }
    stmt.pop();
    if (!stmt.length) decline(ln.line, `${kw} ${name.v} states nothing`);
    let hyps = [];
    let goalToks = stmt;
    if (isWord(stmt[0], 'if')) {
      const k = stmt.findIndex((t) => isWord(t, 'then'));
      if (k < 0) decline(stmt[0].line, "an 'if' with no 'then'");
      const runs = [[]];
      for (const t of stmt.slice(1, k)) {
        if (isWord(t, 'and')) runs.push([]);
        else runs[runs.length - 1].push(t);
      }
      hyps = runs.map((run) => {
        if (!run.length) decline(stmt[0].line, "a hypothesis is missing: 'if' and 'and' are each followed by one");
        const l = run[0].line;
        if (run[0].t !== 'id' || !isSym(run[1], ':') || run.length < 3) decline(l, "each hypothesis is named: 'D : judgment', or 'N : category' for a term");
        if (run.length === 3 && file.cats.has(run[2].v)) return { kind: 'obj', name: run[0].v, ann: run[2].v, line: l };
        return { kind: 'deriv', name: run[0].v, nameLine: l, ...jdg(run.slice(2), l), line: l };
      });
      goalToks = stmt.slice(k + 1);
      if (!goalToks.length) decline(stmt[k].line, "nothing after 'then'");
    }
    const goal = jdg(goalToks, goalToks[0].line);
    if (!(i < L.length && L[i].indent === 0 && isWord(L[i].toks[0], 'proof'))) {
      decline(lineNow(), `expected 'proof' at the start of the line after the statement of ${kw} ${name.v}`);
    }
    const pl = L[i++];
    let body;
    if (pl.toks.length === 1) {
      body = items(0);
      if (!body.length) decline(pl.line, "'proof' on its own line is followed by the proof's lines, indented");
    } else {
      if (!isWord(pl.toks[1], 'by')) decline(pl.line, "expected 'proof by …', or 'proof' on its own line with the proof's lines under it");
      // `proof by …` proves the statement itself, so the line states it
      body = [lineItem(pl, pl.toks.slice(2), { name: null, ...jdg(goalToks, goalToks[0].line) })];
      if (body[0].kind === 'fact' && under(0)) decline(L[i].line, `this line is indented under 'proof by', which has no cases`);
    }
    if (!(i < L.length && L[i].indent === 0 && isWord(L[i].toks[0], 'qed'))) {
      decline(under(0) ? L[i].line : lineNow(), i < L.length ? "expected 'qed' at the start of a line, ending the proof" : "expected 'qed', ending the proof");
    }
    if (L[i].toks.length > 1) decline(L[i].line, "'qed' stands on its own line");
    i++;
    declare(name.v, kw, name.line);
    file.thms.push({ name: name.v, kw, hyps, goal, body, line: name.line });
  };

  // ── declarations, at the left margin; syntax first ──
  if (!L.length) decline(1, "a Calf file starts with 'syntax'");
  if (L[0].indent > 0 || !isWord(L[0].toks[0], 'syntax')) decline(L[0].line, "a Calf file starts with 'syntax', at the left margin");
  syntax(L[i++]);
  while (i < L.length) {
    const ln = L[i];
    if (ln.indent > 0) decline(ln.line, 'this line is indented, but the line above it has nothing indented under it');
    const w = ln.toks[0];
    i++;
    if (isWord(w, 'notation')) notation(ln);
    else if (isWord(w, 'theorem') || isWord(w, 'lemma')) theorem(ln);
    else if (isWord(w, 'syntax')) decline(ln.line, "a file has one 'syntax', at its start");
    else decline(ln.line, `expected 'notation' or 'theorem' at the left margin, found '${w.v}'; the lines under a declaration are indented`);
  }
  return file;
}

// ───────────────────────── printing ─────────────────────────

const bel = (name) => name[0].toUpperCase() + name.slice(1);    // Beluga's metavariables are capitalised
const holes = (j) => j.form.filter((f) => f.hole).map((f) => f.hole);
const lambdas = (names) => names.map((x) => `\\${x}.`).join(' ');
// In rules (LF), Beluga's own style (D13): \x. E x, and E t for a metavariable with places.
const lfT = (t, inner = false) => {
  if (t.bv !== undefined) return t.bv;
  let s;
  if (t.con === undefined) {
    if (!t.places.length) return bel(t.v);
    s = [bel(t.v), ...t.places.map((p) => lfT(p, true))].join(' ');
  } else {
    if (!t.args.length) return t.bel;
    s = [t.bel, ...t.args.map((a, i) => (t.bnames[i].length ? `(${lambdas(t.bnames[i])} ${lfT(a)})` : lfT(a, true)))].join(' ');
  }
  return inner ? `(${s})` : s;
};
const lfJ = (j) => [j.judg, ...j.args.map((a) => lfT(a, true))].join(' ');
// In theorems, inside [ |- …] (D13): \x. E[x], E[t]. Under a binder, a metavariable with no
// places is E[], or Beluga would read it as mentioning the variables bound around it. An
// abstraction needs parentheses only when another argument follows it.
const thT = (t, inner = false, under = 0) => {
  if (t.bv !== undefined) return t.bv;
  if (t.con === undefined) {
    if (!t.places.length) return under ? `${bel(t.v)}[]` : bel(t.v);
    return `${bel(t.v)}[${t.places.map((p) => thT(p, false, under)).join(', ')}]`;
  }
  if (!t.args.length) return t.bel;
  const s = [t.bel, ...t.args.map((a, i) => {
    if (!t.bnames[i].length) return thT(a, true, under);
    const lam = `${lambdas(t.bnames[i])} ${thT(a, false, under + t.bnames[i].length)}`;
    return i === t.args.length - 1 ? lam : `(${lam})`;
  })].join(' ');
  return inner ? `(${s})` : s;
};
const thJ = (j) => [j.judg, ...j.args.map((a) => thT(a, true))].join(' ');
// A metavariable's box: [ |- exp], or with its places as a context, [x:exp |- exp] (D13)
const box = (m) => `[${m.places.length ? m.ctx.map((x, k) => `${x}:${m.places[k]}`).join(', ') : ''} |- ${m.cat}]`;
// in the author's notation, for messages
const showT = (file, t, inner = false) => {
  if (t.bv !== undefined) return t.bv;
  if (t.con === undefined) return t.places.length ? `${t.v}[${t.places.map((p) => showT(file, p)).join(', ')}]` : t.v;
  const con = file.cons.get(t.con);
  if (!con.form.length) return t.con;
  const parts = [t.con];
  con.form.forEach((f, k) => {
    const s = f.lit !== undefined ? f.lit : f.bind !== undefined ? t.names[f.bind].v : showT(file, t.args[f.arg], true);
    if (f.bind !== undefined && isLit(con.form[k - 1], '\\')) parts[parts.length - 1] += s;
    else if (isLit(f, '.') && k > 0 && con.form[k - 1].bind !== undefined) parts[parts.length - 1] += s;
    else parts.push(s);
  });
  const s = parts.join(' ');
  return inner ? `(${s})` : s;
};
export function showJ(file, j) {
  let k = 0;
  return file.judgs.get(j.judg).form.map((f) => (f.hole ? showT(file, j.args[k++], true) : f.lit)).join(' ');
}

class Line {
  constructor(text, src, extra) { this.text = text; this.src = src; this.spans = []; Object.assign(this, extra); }
  // Append text; a span records which part of the line it is, for reading Beluga's column (D10).
  put(s, span) {
    const from = this.text.length;
    this.text += s;
    if (span) this.spans.push({ from, to: this.text.length, ...span });
    return this;
  }
}

// ───────────────────────── elaborate ─────────────────────────

export function elaborate(file) {
  const out = [];
  const emit = (text, src, extra) => { const l = new Line(text, src, extra); out.push(l); return l; };
  const blank = () => emit('', null);
  const end = (s) => { out[out.length - 1].text += s; };

  // Every metavariable occurrence, and every bound name, in some judgments, in order.
  const walkAll = (judgments, onMeta, onBound) => {
    const walk = (t) => {
      if (t.bv !== undefined) return;
      if (t.con !== undefined) {
        t.names.forEach((n) => onBound && onBound(n));
        t.args.forEach(walk);
        return;
      }
      onMeta(t);
      t.places.forEach(walk);
    };
    judgments.forEach((j) => j.args.forEach(walk));
  };
  const namesIn = (judgments) => {
    const seen = [];
    walkAll(judgments, (t) => { if (!seen.includes(t.v)) seen.push(t.v); });
    return seen;
  };
  // The metavariables some judgments fix by unification: those written bare, or with a distinct
  // bound variable in each place (Beluga's pattern fragment). E[E2] fixes neither E nor E2.
  const fixedIn = (judgments) => {
    const out = new Set();
    walkAll(judgments, (t) => {
      if (t.places.every((p) => p.bv !== undefined) && new Set(t.places.map((p) => p.bv)).size === t.places.length) out.add(t.v);
    });
    return out;
  };
  // A rule whose premises fix every metavariable it has: applied to facts, its type is known
  // with nothing around it. A rule with no premises fixes none (sum-z : sum z N N).
  const ruleFixes = (r) => {
    const fixed = fixedIn(r.prems);
    return namesIn([...r.prems, r.concl]).every((v) => fixed.has(v));
  };
  const placesWord = (n) => (n ? count(n, 'place') : 'no places');
  // The metavariables of some judgments, in order of first occurrence. Every occurrence agrees
  // on one category and the same places (D1), and no two names are written the same in Beluga
  // (D9). A metavariable's category comes from its positions; a place's, from the term in it.
  const metasOf = (judgments) => {
    const seen = new Map();
    const byBel = new Map();
    const occs = [];
    const bounds = [];
    walkAll(judgments, (t) => {
      occs.push(t);
      const m = seen.get(t.v);
      if (!m) {
        const other = byBel.get(bel(t.v));
        if (other) decline(t.line, `'${t.v}' and '${other}' would both be '${bel(t.v)}' in Beluga; rename one`);
        seen.set(t.v, { name: t.v, cat: null, places: t.places.map(() => null), ctx: null, line: t.line });
        byBel.set(bel(t.v), t.v);
      } else if (m.places.length !== t.places.length) {
        decline(t.line, `'${t.v}' is written with ${placesWord(t.places.length)} here and with ${placesWord(m.places.length)} at line ${m.line}; a metavariable has the same places everywhere`);
      }
      // the names in its context: where it is first written with a distinct variable in each place
      const m2 = seen.get(t.v);
      if (!m2.ctx && t.places.length && t.places.every((p) => p.bv !== undefined) && new Set(t.places.map((p) => p.bv)).size === t.places.length) {
        m2.ctx = t.places.map((p) => p.bv);
      }
    }, (n) => bounds.push(n));
    const catOfTerm = (t) => (t.con !== undefined ? file.cons.get(t.con).cat : t.bv !== undefined ? t.cat : seen.get(t.v).cat);
    let changed = true;
    const setCat = (m, c, line) => {
      if (m.cat === null) { m.cat = c; m.catLine = line; changed = true; }
      else if (m.cat !== c) decline(line, `'${m.name}' stands where a ${m.cat} goes (line ${m.catLine}) and where a ${c} goes; a metavariable has one category`);
    };
    for (const t of occs) if (t.cat) setCat(seen.get(t.v), t.cat, t.line);
    while (changed) {
      changed = false;
      for (const t of occs) {
        const m = seen.get(t.v);
        t.places.forEach((p, k) => {
          const c = catOfTerm(p);
          if (c && m.places[k] === null) { m.places[k] = c; changed = true; }
          else if (c && m.places[k] !== c) decline(p.line || t.line, `place ${k + 1} of '${t.v}' holds a ${c} here, and a ${m.places[k]} elsewhere; a place has one category`);
          else if (!c && m.places[k]) setCat(seen.get(p.v), m.places[k], p.line);
        });
      }
    }
    for (const m of seen.values()) {
      if (!m.cat) decline(m.line, `nothing here gives '${m.name}' a category: it stands only in a place, and that place says nothing`);
      if (m.places.includes(null)) decline(m.line, `nothing here says what the places of '${m.name}' are for: write '${m.name}' under its binder somewhere, as in ${m.name}[x]`);
      if (!m.ctx) m.ctx = m.places.map((_, k) => `x${k + 1}`);
    }
    // a bound name is written as the author wrote it, so it may not be a metavariable's Beluga name (D13)
    for (const n of bounds) {
      if (byBel.has(n.v)) decline(n.line, `the bound name '${n.v}' is also '${byBel.get(n.v)}' in Beluga; rename one`);
    }
    return [...seen.values()].map((m) => ({ name: m.name, cat: m.cat, places: m.places, ctx: m.ctx, line: m.line }));
  };
  // Bring a name into scope. The same source name may be bound again (a case rebinds N, D6);
  // two different source names may not become one Beluga name (D9).
  const addName = (env, name, entry, line) => {
    if (!/^[A-Za-z]/.test(name)) decline(line, `'${name}': a name starts with a letter`);
    const b = bel(name);
    if (KEYWORDS.has(b)) decline(line, `'${name}' would be '${b}' in Beluga, a word Beluga reserves`);
    if (file.consts.has(b)) decline(line, `'${name}' would be '${b}' in Beluga, which is the ${file.consts.get(b).kind} declared at line ${file.consts.get(b).line}`);
    for (const other of env.keys()) {
      if (other !== name && bel(other) === b) decline(line, `'${name}' and '${other}' would both be '${b}' in Beluga; rename one`);
    }
    env.set(name, { ...entry, name });
  };
  // Every metavariable of a stated judgment is in scope, with the category its position needs
  // and the places it was bound with; no bound name is the Beluga name of one in scope.
  const inScope = (j, env) => {
    const belNames = new Map([...env.keys()].map((n) => [bel(n), n]));
    const walk = (t) => {                   // the term's category
      if (t.bv !== undefined) return t.cat;
      if (t.con !== undefined) {
        for (const n of t.names) {
          if (belNames.has(n.v)) decline(n.line, `the bound name '${n.v}' is also '${belNames.get(n.v)}' in Beluga, which is in scope here; rename one`);
        }
        t.args.forEach(walk);
        return file.cons.get(t.con).cat;
      }
      const e = env.get(t.v);
      if (!e) decline(t.line, `'${t.v}' is not a constructor${t.cat ? ` of ${t.cat}` : ''}, and nothing named '${t.v}' is in scope here`);
      if (e.kind !== 'obj') decline(t.line, `'${t.v}' is a derivation here, but a ${t.cat || 'term'} goes in this place`);
      if (t.cat && e.cat !== t.cat) decline(t.line, `'${t.v}' is a ${e.cat}, but a ${t.cat} goes here`);
      if (e.places.length !== t.places.length) decline(t.line, `'${t.v}' has ${placesWord(e.places.length)}, but it is written here with ${t.places.length || 'none'}`);
      t.places.forEach((p, k) => {
        const c = walk(p);
        if (c !== e.places[k]) decline(p.line || t.line, `place ${k + 1} of '${t.v}' is for a ${e.places[k]}, but it holds a ${c} here`);
      });
      return e.cat;
    };
    j.args.forEach(walk);
  };
  const scopeOf = (env) => new Map([...env.keys()].map((n) => [bel(n), n]));

  emit('--coverage', null);                 // D8: Beluga checks coverage on every split
  blank();

  // ── E1: categories ──
  for (const c of file.cats.values()) {
    emit(`LF ${c.name} : type =`, c.line);
    for (const k of c.cons) emit(`| ${k.bel} : ${k.type}`, k.line);
    end(';');
    blank();
  }

  // ── E2: judgments and their rules, Beluga's ordinary implicit style ──
  for (const j of file.judgs.values()) {
    if (!j.rules.length) decline(j.line, `judgment '${j.name}' has no rules`);
    emit(`LF ${j.name} : ${[...holes(j), 'type'].join(' -> ')} =`, j.line);
    for (const r of j.rules) {
      metasOf([...r.prems, r.concl]);
      emit(`| ${r.name} : ${[...r.prems, r.concl].map(lfJ).join(' -> ')}`, r.line);
    }
    end(';');
    blank();
  }

  // ── E2!: one restate function per judgment (D4). `!` cannot occur in a Calf name. ──
  for (const j of file.judgs.values()) {
    const cats = holes(j);
    const times = (c) => cats.filter((x) => x === c).length;
    const seen = new Map();
    let ps = cats.map((c) => {
      seen.set(c, (seen.get(c) || 0) + 1);
      return { name: bel(c) + (times(c) > 1 ? seen.get(c) : ''), cat: c };
    });
    if (new Set(ps.map((p) => p.name)).size !== ps.length || ps.some((p) => !/^[A-Z]/.test(p.name))) {
      ps = cats.map((c, k) => ({ name: `X${k + 1}`, cat: c }));
    }
    const app = [j.name, ...ps.map((p) => p.name)].join(' ');
    const of = { restateOf: j.name };
    emit(`rec ${j.name}! : ${ps.map((p) => `{${p.name} : [ |- ${p.cat}]} `).join('')}[ |- ${app}] -> [ |- ${app}] =`, j.line, of);
    emit(`${ps.map((p) => `mlam ${p.name} => `).join('')}fn d => d;`, j.line, of);
    emit('', null, of);
  }

  // ── theorems ──
  const done = new Map();                   // theorems elaborated so far: citable (U1)
  const plans = [];                         // each theorem's proof as parts, for the shown form (E8)
  for (const th of file.thms) {
    theorem(th);
    done.set(th.name, th);
  }
  return { lines: out, bel: out.map((l) => l.text).join('\n'), file, shown: erase() };

  function theorem(th) {
    // D2: every metavariable of the statement and every premise is an explicit argument, in
    // the order of the author's hypotheses, each preceded by its own metavariables not yet bound.
    const derivs = th.hyps.filter((f) => f.kind === 'deriv');
    const catOf = new Map(metasOf([...derivs, th.goal]).map((m) => [m.name, m]));
    const args = [];
    const env = new Map();
    const bind = (a, line) => {
      addName(env, a.name, a.kind === 'obj' ? { kind: 'obj', cat: a.cat, places: a.places, ctx: a.ctx, argIndex: args.length } : { kind: 'fact', stated: a.stated, argIndex: args.length }, line);
      args.push(a);
    };
    const obj = (m, authored) => ({ kind: 'obj', name: m.name, cat: m.cat, places: m.places, ctx: m.ctx, authored });
    th.hyps.forEach((f, k) => {
      if (f.kind === 'obj') {
        const m = catOf.get(f.name);
        if (!m && !f.ann) decline(f.line, `'${f.name}' occurs nowhere else in the statement, so no position gives its category; write '${f.name} : <category>'`);
        if (m && f.ann && m.cat !== f.ann) decline(f.line, `'${f.name}' is declared a ${f.ann}, but it stands where a ${m.cat} goes (line ${m.line})`);
        if (env.has(f.name)) decline(f.line, `'${f.name}' already occurs in an earlier hypothesis, so it is already an argument; put '${f.name} : ${f.ann}' before that hypothesis`);
        bind(obj(m || { name: f.name, cat: f.ann, places: [], ctx: [] }, k), f.line);
      } else {
        for (const name of namesIn([f])) if (!env.has(name)) bind(obj(catOf.get(name), -1), catOf.get(name).line);
        if (env.has(f.name)) decline(f.nameLine, `'${f.name}' is already a name in this statement`);
        bind({ kind: 'deriv', name: f.name, stated: f, authored: k }, f.nameLine);
      }
    });
    for (const name of namesIn([th.goal])) {
      if (!env.has(name)) decline(catOf.get(name).line, `'${name}' occurs only in what the theorem concludes. On paper that reads 'there exists ${name}', but Beluga would read it as 'for all ${name}', so Calf does not elaborate it`);
    }
    th.args = args;
    // Does a citation of this theorem have its type with nothing around it? Only when the
    // derivations passed fix every argument Beluga fills, [ |- _] (E8).
    const fixed = fixedIn(derivs);
    th.fills = args.every((a) => a.authored >= 0 || fixed.has(a.name));

    const from = out.length;
    const type = args.map((a) => `{${bel(a.name)} : ${a.kind === 'obj' ? box(a) : `[ |- ${thJ(a.stated)}]`}} `).join('');
    const recLine = emit(`rec ${th.name} : ${type}[ |- ${thJ(th.goal)}] =`, th.line);
    const totalAt = out.length;             // D7: the totality line goes here once the induction is found
    const mlamLine = args.length ? emit(args.map((a) => `mlam ${bel(a.name)} =>`).join(' '), th.line) : null;

    const state = { th, induction: null, argEntries: new Map(env) };
    const body = [];
    proof(th.body, env, { state, pad: '', goal: { what: 'theorem', line: th.line, stated: th.goal }, inInduction: false, sink: body }, th.line);
    end(';');
    blank();

    let totalLine = null;
    if (state.induction) {
      let names = args.map((a) => bel(a.name).toLowerCase());
      if (new Set(names).size !== names.length || names.some((n) => KEYWORDS.has(n))) names = args.map((_, k) => `a${k + 1}`);
      totalLine = new Line(`/ total ${names[state.induction.argIndex]} (${[th.name, ...names].join(' ')}) /`, state.induction.line);
      out.splice(totalAt, 0, totalLine);
    }
    for (let k = from; k < out.length; k++) out[k].thm = th;
    plans.push({ th, recLine, totalLine, mlamLine, body });
  }

  // A proof: facts and splits, the last of which proves the goal and is returned. Each line's
  // parts go to `ctx.sink`, for the shown form (E8).
  function proof(items, env, ctx, line) {
    if (!items.length) decline(line, 'this proof has no lines');
    items.forEach((it, n) => {
      const last = n === items.length - 1;
      if (!last && !it.name) decline(it.line, "this line is not the last of its proof, so later lines can use it only by name; write '<name> : …'");
      const node = it.kind === 'split' ? split(it, env, ctx, last) : fact(it, env, ctx, last);
      ctx.sink.push(node);
      if (!last) addName(env, it.name, { kind: 'fact', stated: it, node }, it.nameLine || it.line);
    });
  }

  // `J! [ |- t1] … [ |- tk]`, the stated judgment, written where Beluga checks it (D4).
  function restateText(j) {
    return [`${j.judg}!`, ...j.args.map((a) => `[ |- ${thT(a)}]`)].join(' ');
  }
  function restate(L, j, ctx, last) {
    L.put(`${j.judg}!`, { role: 'head', item: j, goal: ctx.goal, last });
    for (const a of j.args) L.put(' ').put(`[ |- ${thT(a)}]`, { role: 'stmt', item: j });
  }
  // A line that names a fact: what it is written with in the shown form, and where (E8).
  function usedAt(node, entry, kind, env) {
    if (entry && entry.node) entry.node.uses.push({ kind, by: node, env: new Map(env) });
  }

  // X : J by … (E5, E6): `let [ |- X] = J! [ |- t…] (justification) in`, or returned when last.
  function fact(it, env, ctx, last) {
    inScope(it, env);
    const node = { kind: 'fact', it, last, by: it.by, uses: [], restate: restateText(it) };
    const L = emit(ctx.pad, it.line, { item: it, scope: scopeOf(env), state: ctx.state });
    if (!last) L.put(`let [ |- ${bel(it.name)}] = `);
    restate(L, it, ctx, last);
    L.put(' ');
    const from = L.text.length;
    const cited = it.on.map((a) => env.get(a.name) || decline(a.line, `nothing named '${a.name}' is in scope here`));
    if (it.by === 'rule') {
      // D5: a rule application is an LF term, checked inside the restate
      const r = file.rules.get(it.cite) || decline(it.line, `there is no rule named '${it.cite}'`);
      if (r.prems.length !== it.on.length) decline(it.line, `rule ${r.name} has ${count(r.prems.length, 'premise')}, but ${count(it.on.length, 'fact')} ${it.on.length === 1 ? 'is' : 'are'} cited`);
      cited.forEach((e, k) => {
        if (e.kind !== 'fact') decline(it.on[k].line, `'${it.on[k].name}' is a ${e.cat}, not a derivation, so it cannot be a premise of rule ${r.name}`);
      });
      L.put(`[ |- ${r.name}`);
      it.on.forEach((a, k) => L.put(' ').put(bel(a.name), { role: 'arg', k, cited: cited[k], name: a.name, need: r.prems[k], who: `rule ${r.name}` }));
      L.put(']');
      node.rule = r;
      node.on = it.on.map((a, k) => ({ name: a.name, entry: cited[k] }));
      cited.forEach((e) => usedAt(node, e, 'rule', env));
    } else {
      // D3: a theorem, or the induction hypothesis, is passed what its author quantified; Beluga fills the rest
      let T;
      if (it.by === 'ih') {
        if (!ctx.inInduction) decline(it.line, "the induction hypothesis is used here, but no induction is in progress; it can be used only inside the cases of a 'by induction on'");
        T = ctx.state.th;
      } else {
        if (it.cite === ctx.state.th.name) decline(it.citeLine, `a theorem cannot cite itself; write 'by induction hypothesis on …'`);
        T = done.get(it.cite);
        if (!T) decline(it.citeLine, file.thms.some((t) => t.name === it.cite) ? `theorem ${it.cite} is declared below this one; a theorem can cite only those above it` : `there is no theorem named '${it.cite}'`);
      }
      const who = it.by === 'ih' ? 'the induction hypothesis' : `theorem ${T.name}`;
      const authored = T.args.filter((a) => a.authored >= 0);
      if (authored.length !== it.on.length) decline(it.line, `${who} takes ${count(authored.length, 'argument')} (one per hypothesis), but ${it.on.length} ${it.on.length === 1 ? 'is' : 'are'} cited`);
      authored.forEach((a, k) => {
        const c = cited[k];
        const nm = it.on[k].name;
        if (a.kind === 'obj' && c.kind !== 'obj') decline(it.on[k].line, `'${nm}' is a derivation, but ${who} takes a ${a.cat} here`);
        if (a.kind === 'obj' && c.cat !== a.cat) decline(it.on[k].line, `'${nm}' is a ${c.cat}, but ${who} takes a ${a.cat} here`);
        if (a.kind === 'obj' && c.places.join() !== a.places.join()) decline(it.on[k].line, `'${nm}' has ${placesWord(c.places.length)}${c.places.length ? ` (${c.places.join(', ')})` : ''}, but ${who} takes a ${a.cat} with ${placesWord(a.places.length)}${a.places.length ? ` (${a.places.join(', ')})` : ''} here`);
        if (a.kind === 'deriv' && c.kind !== 'fact') decline(it.on[k].line, `'${nm}' is a ${c.cat}, but ${who} takes a derivation of ${showJ(file, a.stated)} here`);
      });
      L.put(`(${T.name}`);
      node.T = T;
      node.parts = [];
      let k = 0;
      for (const a of T.args) {
        L.put(' ');
        // what Beluga fills carries the argument's context (D13)
        if (a.authored < 0) {
          const filled = a.kind === 'obj' ? box({ ...a, cat: '_' }) : '[ |- _]';
          L.put(filled);
          node.parts.push({ text: filled });
          continue;
        }
        const nm = bel(it.on[k].name);
        const given = a.kind === 'obj' && a.places.length ? `${box({ ...a, cat: `${nm}[${a.ctx.join(', ')}]` })}` : `[ |- ${nm}]`;
        L.put(given, { role: 'arg', k, cited: cited[k], name: it.on[k].name, need: a.kind === 'obj' ? null : a.stated, who });
        if (a.kind === 'obj') node.parts.push({ obj: it.on[k].name, text: given });
        else {
          node.parts.push({ fact: it.on[k].name, entry: cited[k] });
          usedAt(node, cited[k], 'thm', env);
        }
        k++;
      }
      L.put(')');
    }
    L.spans.push({ from, to: L.text.length, role: 'just', item: it });
    if (!last) L.put(' in');
    return node;
  }

  // X : J by induction on Y / by case analysis on Y: the split is the justification of its own
  // stated judgment, `J! [ |- t…] (case [ |- Y] of …)`, so the statement is checked too.
  function split(sp, env, ctx, last) {
    inScope(sp, env);
    const on = env.get(sp.on) || decline(sp.onLine, `nothing named '${sp.on}' is in scope here`);
    if (sp.induction) {
      // D7: totality from the author's induction, on a theorem argument, at most one per theorem
      if (ctx.state.induction) decline(sp.line, `a second induction in one theorem (the first is at line ${ctx.state.induction.line}); lexicographic induction is not in this slice`);
      if (on !== ctx.state.argEntries.get(sp.on)) decline(sp.onLine, `the induction must be on an argument of the theorem; '${sp.on}' here is a name bound inside the proof`);
      ctx.state.induction = { line: sp.line, argIndex: on.argIndex, name: sp.on };
    }
    const node = { kind: 'split', it: sp, last, uses: [], restate: restateText(sp), subject: { name: sp.on, entry: on }, branches: [] };
    usedAt(node, on, 'subject', env);
    const L = emit(ctx.pad, sp.line, { item: sp, scope: scopeOf(env), state: ctx.state });
    if (!last) L.put(`let [ |- ${bel(sp.name)}] = `);
    restate(L, sp, ctx, last);
    L.put(' (');
    L.put(`case [ |- ${bel(sp.on)}] of`, { role: 'case', item: sp });
    const inner = { ...ctx, pad: ctx.pad + '  ', goal: { what: 'split', line: sp.line, stated: sp }, inInduction: ctx.inInduction || sp.induction };
    for (const b of sp.branches) node.branches.push(branch(b, sp, on, env, ctx.pad, inner));
    end(last ? ')' : ') in');
    return node;
  }

  // D6: a case binds every metavariable of its drawing.
  function branch(b, sp, on, env, pad, ctx) {
    const inner = new Map(env);
    const L = emit(pad, b.line, { item: sp, branch: b, state: ctx.state });
    L.put('| ');
    const at = L.text.length;
    // the shown form's arm: the pattern alone, and the names only its declarations bind (E8)
    const arm = { b, sp, binds: [], body: [] };
    if (b.rule) {
      // E7: | {vars} {P : [ |- premise]} ([ |- R P …] : [ |- conclusion]) =>
      if (on.kind !== 'fact') decline(b.line, `'${sp.on}' is a ${on.cat}, so its cases are its constructors: write 'case <term>'`);
      const r = file.rules.get(b.rule.name) || decline(b.rule.nameLine, `there is no rule named '${b.rule.name}'`);
      if (r.concl.judg !== on.stated.judg) decline(b.rule.nameLine, `rule ${r.name} concludes a '${r.concl.judg}', but '${sp.on}' is a '${on.stated.judg}'`);
      if (r.prems.length !== b.rule.prems.length) decline(b.line, `rule ${r.name} has ${count(r.prems.length, 'premise')}, but this case draws ${b.rule.prems.length}`);
      const metas = metasOf([...b.rule.prems, b.rule.concl]);
      for (const m of metas) {
        L.put(`{${bel(m.name)} : ${box(m)}} `);
        addName(inner, m.name, { kind: 'obj', cat: m.cat, places: m.places, ctx: m.ctx }, m.line);
      }
      // An unnamed premise still needs a binder; P!k cannot clash with a Calf name.
      const pnames = b.rule.prems.map((p, k) => (p.name ? bel(p.name) : `P!${k + 1}`));
      b.rule.prems.forEach((p, k) => {
        if (p.name && metas.some((m) => m.name === p.name)) decline(p.nameLine, `'${p.name}' names a premise and a metavariable of this case`);
        L.put(`{${pnames[k]} : [ |- ${thJ(p)}]}`, { role: 'drawn-premise', k, rule: r, drawn: p });
        L.put(' ');
        if (p.name) addName(inner, p.name, { kind: 'fact', stated: p }, p.nameLine);
      });
      L.put('([ |- ');
      L.put(r.name, { role: 'pattern', rule: r, drawn: b.rule.concl });
      pnames.forEach((p, k) => L.put(' ').put(p, { role: 'drawn-premise', k, rule: r, drawn: b.rule.prems[k] }));
      L.put('] : ');
      L.put(`[ |- ${thJ(b.rule.concl)}]`, { role: 'pattern', rule: r, drawn: b.rule.concl });
      L.put(')');
      arm.binds = metas.map((m) => m.name);
      arm.pattern = `[ |- ${[r.name, ...b.rule.prems.map((p) => (p.name ? bel(p.name) : '_'))].join(' ')}]`;
    } else {
      // E7′: | {vars} [ |- con x …] =>
      if (on.kind !== 'obj') decline(b.line, `'${sp.on}' is a derivation, so its cases are rules: write 'case rule', with the rule drawn under it`);
      const atoms = group(b.pat);
      const pos = { i: 0 };
      const pat = term(file, atoms, pos, b.line, on.cat, new Map());
      if (pos.i !== atoms.length) decline(b.line, 'extra symbols after the case');
      if (pat.con === undefined) decline(b.line, `a case of '${sp.on}' is one of the constructors of ${on.cat}`);
      const metas = metasOf([{ args: [pat] }]);
      for (const m of metas) {
        L.put(`{${bel(m.name)} : ${box(m)}} `);
        addName(inner, m.name, { kind: 'obj', cat: m.cat, places: m.places, ctx: m.ctx }, m.line);
      }
      L.put(`[ |- ${thT(pat)}]`, { role: 'pattern' });
      // the pattern binds its own metavariables, so the shown arm needs no declaration
      arm.object = true;
      arm.binds = metas.map((m) => m.name);
      arm.pattern = `[ |- ${thT(pat)}]`;
    }
    arm.checked = L.text.slice(at);
    L.put(' =>');
    L.scope = scopeOf(inner);
    proof(b.body, inner, { ...ctx, sink: arm.body }, b.line);
    return arm;
  }

  // ── E8: the shown form ──
  //
  // The same proof with the bookkeeping erased: what a person writes in Beluga. Beluga's verdict
  // is always on the checked form (`lines`, `bel`); this is a view of it, and every erasure below
  // is one Beluga accepts wherever it accepted the checked form (calf/contract.md D15). A restate
  // is erased wherever Beluga knows the type it states without it, and stays where it does not.
  function erase() {
    // A rule fact used later is written where it is used: a `let` of a rule with no premises is
    // refused (F4, F5). Not where Beluga has to infer its type (a theorem's argument before the
    // last line, a split's subject) unless its premises fix the type, and not where a name it
    // mentions means something else. Those keep their line, restated.
    const inPlace = new Set();
    const collect = (nodes) => nodes.forEach((n) => {
      if (n.kind === 'fact' && n.by === 'rule' && !n.last) inPlace.add(n);
      if (n.kind === 'split') n.branches.forEach((a) => collect(a.body));
    });
    plans.forEach((p) => collect(p.body));
    const isIn = (e) => !!(e && e.node && inPlace.has(e.node));
    const fixes = (n) => ruleFixes(n.rule) && n.on.every((a) => !isIn(a.entry) || fixes(a.entry.node));
    const mentions = (n, acc = new Map()) => {
      n.on.forEach((a) => (isIn(a.entry) ? mentions(a.entry.node, acc) : acc.set(a.name, a.entry)));
      return acc;
    };
    for (let changed = true; changed;) {
      changed = false;
      for (const n of [...inPlace]) {
        const names = mentions(n);
        const ok = n.uses.every((u) => {
          const inferred = u.kind === 'subject' || (u.kind === 'thm' && !u.by.last);
          if (inferred && !fixes(n)) return false;
          for (const [name, e] of names) if (u.env.get(name) !== e) return false;
          return true;
        });
        if (!ok) { inPlace.delete(n); changed = true; }
      }
    }

    const used = new Set();                 // the judgments whose restate the shown form still calls
    // A rule fact's term, its facts written in place in turn: `R F (R' G)`. `also` gathers the
    // .calf lines of the facts written in place, which this Beluga line now answers to as well.
    const putTerm = (L, n) => {
      L.put(n.rule.name);
      n.on.forEach((a) => {
        L.put(' ');
        if (!isIn(a.entry)) { L.put(bel(a.name), { role: 'arg', name: a.name }); return; }
        const m = a.entry.node;
        const from = L.text.length;
        const lines = [m.it.line];
        const wrap = m.on.length > 0;
        if (wrap) L.put('(');
        const before = L.also.length;
        putTerm(L, m);
        if (wrap) L.put(')');
        lines.push(...L.also.slice(before));
        L.also.push(m.it.line);
        L.spans.push({ from, to: L.text.length, role: 'arg', name: a.name, also: lines });
      });
    };
    const keepRestate = (L, n, names) => {
      L.put(n.restate, { role: 'head', item: n.it });
      used.add(n.it.judg);
      namesIn([n.it]).forEach((v) => names.add(v));
    };
    // A body's lines; returns the metavariables it names, which something around it binds.
    const body = (nodes, pad, nested, sl) => {
      const names = new Set();
      for (const n of nodes) {
        if (n.kind === 'split') splitLines(n, pad, nested, sl, names);
        else if (!(n.by === 'rule' && inPlace.has(n))) sl.push(factLine(n, pad, names));
      }
      return names;
    };
    const factLine = (n, pad, names) => {
      const L = new Line(pad, n.it.line, { item: n.it, also: [] });
      const name = n.last ? null : bel(n.it.name);
      if (n.by === 'rule') {
        // last: returned where the goal is known. Kept: restated, so its type is known.
        if (name) {
          L.put(`let [ |- ${name}] = `);
          keepRestate(L, n, names);
          L.put(' ');
        }
        const from = L.text.length;
        L.put('[ |- ');
        putTerm(L, n);
        L.put(']');
        L.spans.push({ from, to: L.text.length, role: 'just', item: n.it });
        if (name) L.put(' in');
        return L;
      }
      // A theorem or the induction hypothesis: its type follows from what it is passed, when
      // that fixes every [ |- _] (th.fills); else the line keeps its restate.
      const keep = name && !n.T.fills;
      if (name) L.put(`let [ |- ${name}] = `);
      if (keep) {
        keepRestate(L, n, names);
        L.put(' (');
      }
      const from = L.text.length;
      L.put(n.T.name);
      for (const p of n.parts) {
        L.put(' ');
        if (p.obj !== undefined) {
          L.put(p.text, { role: 'arg', name: p.obj });
          names.add(p.obj);
        } else if (p.fact !== undefined && isIn(p.entry)) {
          const at = L.text.length;
          const before = L.also.length;
          L.put('[ |- ');
          putTerm(L, p.entry.node);
          L.put(']');
          L.also.push(p.entry.node.it.line);
          L.spans.push({ from: at, to: L.text.length, role: 'arg', name: p.fact, also: [p.entry.node.it.line, ...L.also.slice(before)] });
        } else if (p.fact !== undefined) {
          L.put(`[ |- ${bel(p.fact)}]`, { role: 'arg', name: p.fact });
        } else {
          L.put(p.text);
        }
      }
      L.spans.push({ from, to: L.text.length, role: 'just', item: n.it });
      if (keep) L.put(')');
      if (name) L.put(' in');
      return L;
    };
    // The last line of a proof splits with nothing around it; inside a case, in parentheses, or
    // the arms after it would be read as its own. A split before the last line keeps its restate:
    // Beluga cannot infer the type of a case, and stops with a crash: d15-split-let.bel in
    // calf/evidence, contract D15.
    const splitLines = (n, pad, nested, sl, names) => {
      const L = new Line(pad, n.it.line, { item: n.it, also: [] });
      const keep = !n.last;
      if (keep) {
        L.put(`let [ |- ${bel(n.it.name)}] = `);
        keepRestate(L, n, names);
        L.put(' (');
      } else if (nested) L.put('(');
      const e = n.subject.entry;
      const at = L.text.length;
      L.put('case [ |- ');
      if (e.kind === 'obj') {
        L.put(bel(n.subject.name));
        names.add(n.subject.name);
      } else if (isIn(e)) {
        putTerm(L, e.node);
        L.also.push(e.node.it.line);
      } else L.put(bel(n.subject.name));
      L.put('] of');
      L.spans.push({ from: at, to: L.text.length, role: 'case', item: n.it });
      sl.push(L);
      for (const arm of n.branches) armLines(arm, pad, sl, names);
      if (keep || nested) sl[sl.length - 1].text += keep ? ') in' : ')';
    };
    // An arm is its pattern alone: `| [ |- sum-s I] =>`, `_` for a premise with no name. A drawn
    // arm keeps its declarations and drawing when a line under it names a metavariable that only
    // they bind (without them Beluga refuses it as free).
    const armLines = (arm, pad, sl, names) => {
      const H = new Line(pad, arm.b.line, { item: arm.sp, branch: arm.b, also: [] });
      sl.push(H);
      const inner = body(arm.body, pad + '  ', true, sl);
      const keep = !arm.object && arm.binds.some((v) => inner.has(v));
      H.put('| ');
      H.put(keep ? arm.checked : arm.pattern, { role: 'pattern', item: arm.sp });
      H.put(' =>');
      for (const v of inner) if (!arm.binds.includes(v)) names.add(v);
    };

    const theorems = new Map(plans.map((p) => {
      const sl = [p.recLine, p.totalLine, p.mlamLine].filter(Boolean);
      body(p.body, '', false, sl);
      const lastLine = sl[sl.length - 1];
      lastLine.text += ';';
      sl.push(new Line('', null));
      return [p.th, sl];
    }));
    const lines = [];
    for (const l of out) {
      if (l.restateOf) { if (used.has(l.restateOf)) lines.push(l); continue; }
      if (l.thm) {
        if (theorems.has(l.thm)) lines.push(...theorems.get(l.thm));
        theorems.delete(l.thm);
        continue;
      }
      lines.push(l);
    }
    return { lines, bel: lines.map((l) => l.text).join('\n') };
  }
}

export function translate(src) {
  return elaborate(parse(src));
}

// ───────────────────── Beluga's verdict, in Calf's words (D10) ─────────────────────

// Beluga's printed type, `sum (s "i2) (s z) (s (s "i2))` or a box `[ |- …]`, as a tree:
// { atom }, { head, args }, { lam: 'x', body } for \x. …, { clo: 'E', sub: [trees] } for E[…].
function parseBel(s) {
  s = s.replace(/\s+/g, ' ').trim();
  const box = /^\[[^\]]*?\|-\s*(.*)\]$/.exec(s);
  if (box) s = box[1].trim();
  const toks = s.match(/\\[^\s.()[\],]+\.|[()[\],]|[^\s()[\],]+/g) || [];
  if (!toks.length || toks.includes('->')) return null;
  let i = 0;
  let ok = true;
  const expr = () => {
    if (i < toks.length && toks[i].startsWith('\\')) return { lam: toks[i++].slice(1, -1), body: expr() };
    const parts = [];
    while (i < toks.length && ![')', ']', ','].includes(toks[i])) {
      if (toks[i].startsWith('\\')) { parts.push(expr()); break; }
      parts.push(atom());
    }
    if (!parts.length) { ok = false; return { atom: '?' }; }
    return parts.length === 1 ? parts[0] : { head: parts[0], args: parts.slice(1) };
  };
  const atom = () => {
    const t = toks[i++];
    if (t === '(') {
      const a = expr();
      if (toks[i++] !== ')') ok = false;
      return a;
    }
    let a = { atom: t };
    while (toks[i] === '[') {             // E[…], and Beluga's own E[^0][] for an unknown
      i++;
      const sub = [];
      while (i < toks.length && toks[i] !== ']') {
        sub.push(expr());
        if (toks[i] === ',') i++;
      }
      i++;
      a = a.clo !== undefined ? a : { clo: t, sub };
    }
    return a;
  };
  const tree = expr();
  return ok && i === toks.length && (tree.atom || (tree.head && tree.head.atom)) ? tree : null;
}

function belTypes(text) {
  const m = /Expected type:\s*([\s\S]*?)\s*(?:Actual|Inferred) type:\s*([\s\S]*?)\s*(?:In expression:[\s\S]*)?$/.exec(text);
  return m ? { expected: parseBel(m[1]), actual: parseBel(m[2]) } : null;
}

/**
 * Reword Beluga's output for the file `tr` was elaborated from: which .calf line, and what
 * went wrong there in the author's terms. Unrecognised output comes back as
 * "Beluga reports: …" at the line it maps to.
 */
export function explain(output, tr) {
  const { file } = tr;
  const text = String(output || '');
  const loc = /line (\d+), column (\d+)/.exec(text);
  const L = loc ? tr.lines[+loc[1] - 1] : null;
  const col = loc ? +loc[2] - 1 : -1;
  const body = text.replace(/^\s*File "[^"]*", line \d+, column \d+:?\s*/, '').replace(/^Error:\s*/, '')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  const raw = () => ({ line: L ? L.src : null, message: `Beluga reports: ${body}` });
  if (!L) return raw();

  const constant = (a) => file.consts.has(a);
  const conOf = new Map([...file.cons.values()].map((c) => [c.bel, c]));     // let! is let
  const learnable = (a) => !!a && !constant(a) && !conOf.has(a) && !a.startsWith('?');
  // under k binders: the names Beluga bound, and the body
  const unlam = (t, k) => {
    const xs = [];
    while (xs.length < k && t && t.lam !== undefined) { xs.push(t.lam); t = t.body; }
    return xs.length === k ? { xs, body: t } : null;
  };
  // Beluga's names back to the author's: capitalisation undone through the scope, and the
  // names Beluga makes up for case variables ("i2) learnt by laying its type over a line the
  // author wrote.
  const learn = (t, s, names) => {
    if (!t || !s) return;
    if (s.bv !== undefined) {
      if (t.atom && learnable(t.atom) && !names.has(t.atom)) names.set(t.atom, s.bv);
      return;
    }
    if (s.v !== undefined) {
      if (!s.places.length) {
        const a = t.atom !== undefined ? t.atom : t.clo !== undefined && !t.sub.length ? t.clo : null;
        if (learnable(a)) names.set(a, s.v);
        return;
      }
      if (t.clo === undefined || t.sub.length !== s.places.length) return;
      if (learnable(t.clo)) names.set(t.clo, s.v);
      t.sub.forEach((p, k) => learn(p, s.places[k], names));
      return;
    }
    const head = s.judg || s.bel;
    const args = t.atom !== undefined ? [] : t.args;
    if (t.lam !== undefined || t.clo !== undefined || (t.atom !== undefined ? t.atom : t.head.atom) !== head || args.length !== s.args.length) return;
    args.forEach((a, k) => {
      const u = unlam(a, s.bnames ? s.bnames[k].length : 0);
      if (!u) return;
      u.xs.forEach((x, n) => { if (!names.has(x)) names.set(x, s.bnames[k][n]); });
      learn(u.body, s.args[k], names);
    });
  };
  // `miss` counts names that could not be read back (printed `_`, like Beluga's own holes)
  const show = (t, names, inner = false, miss = { n: 0 }) => {
    const name = (a) => {
      if (a.startsWith('?')) return '_';
      if (constant(a)) return a;
      if (conOf.has(a)) return conOf.get(a).name;
      if (names.has(a)) return names.get(a);
      if (a.startsWith('"')) { miss.n++; return '_'; }
      return a;
    };
    if (t.atom !== undefined) {
      const j = file.judgs.get(t.atom);
      if (!inner && j && !holes(j).length) return j.form.map((f) => f.lit).join(' ');
      return name(t.atom);
    }
    if (t.clo !== undefined) {
      const h = name(t.clo);
      if (h === '_' || !t.sub.length) return h;            // E[] is the author's bare e
      return `${h}[${t.sub.map((p) => show(p, names, false, miss)).join(', ')}]`;
    }
    if (t.lam !== undefined) {
      const s = `\\${name(t.lam)}. ${show(t.body, names, false, miss)}`;
      return inner ? `(${s})` : s;
    }
    const h = t.head.atom;
    const j = file.judgs.get(h);
    if (!inner && j && holes(j).length === t.args.length) {
      let k = 0;
      return j.form.map((f) => (f.hole ? show(t.args[k++], names, true, miss) : f.lit)).join(' ');
    }
    // a constructor is printed as its production writes it: (lambda \x. e1[x])
    const con = h !== undefined && conOf.get(h);
    if (con && con.args.length === t.args.length) {
      const parts = con.form.filter((f) => f.arg !== undefined).map((f, k) => unlam(t.args[k], f.binds.length));
      if (parts.every(Boolean)) {
        const bound = [];
        con.form.forEach((f) => { if (f.arg !== undefined) f.binds.forEach((b, n) => { if (bound[b] === undefined) bound[b] = parts[f.arg].xs[n]; }); });
        const out = [con.name];
        con.form.forEach((f, k) => {
          const s = f.lit !== undefined ? f.lit : f.bind !== undefined ? name(bound[f.bind] || f.name) : show(parts[f.arg].body, names, true, miss);
          if (f.bind !== undefined && isLit(con.form[k - 1], '\\')) out[out.length - 1] += s;
          else if (isLit(f, '.') && k > 0 && con.form[k - 1].bind !== undefined) out[out.length - 1] += s;
          else out.push(s);
        });
        const s = out.join(' ');
        return inner ? `(${s})` : s;
      }
    }
    const s = [show(t.head, names, true, miss), ...t.args.map((a) => show(a, names, true, miss))].join(' ');
    return inner ? `(${s})` : s;
  };
  const types = belTypes(text);
  const say = (line, message) => ({ line, message });

  // coverage: name the head constant of each uncovered pattern
  if (/COVERAGE FAILURE/.test(text) && L.item && L.item.kind === 'split') {
    const sp = L.item;
    const part = text.split(/NOT COVERED:/)[1] || '';
    const heads = [...new Set([...part.matchAll(/\[\s*\|-\s*([^\s\]()]+)/g)].map((m) => (conOf.has(m[1]) ? conOf.get(m[1]).name : m[1])))];
    if (!heads.length) return raw();
    const drawnFor = (h) => sp.branches.find((b) => (b.rule ? b.rule.name === h : (b.pat.find((t) => t.v !== '(') || {}).v === h));
    const what = heads.map((h) => {
      const kind = file.rules.has(h) ? 'rule' : file.cons.has(h) ? 'constructor' : null;
      const name = kind ? `${kind} ${h}` : `'${h}'`;
      const b = drawnFor(h);
      return b ? `${name}, beyond the instance drawn at line ${b.line}` : name;
    });
    return say(sp.line, `missing case${heads.length > 1 ? 's' : ''}: ${what.join('; ')}`);
  }

  // totality
  if (/not structurally smaller/.test(text) && L.item && L.item.by === 'ih' && L.state && L.state.induction) {
    const it = L.item;
    const ind = L.state.induction;
    const a = L.state.th.args[ind.argIndex];
    const k = L.state.th.args.filter((x) => x.authored >= 0).indexOf(a);
    const used = k >= 0 && it.on[k] ? it.on[k].name : null;
    const where = `(the induction on '${ind.name}' is at line ${ind.line})`;
    if (used === ind.name) return say(it.line, `the induction hypothesis is used on '${used}' itself; it applies only to something smaller ${where}`);
    return say(it.line, `the induction hypothesis is used on ${used ? `'${used}', which is` : 'something'} not smaller than '${ind.name}' ${where}`);
  }

  if (/Ill-typed/.test(text)) {
    const s = L.spans.filter((x) => x.from <= col && col < x.to).sort((a, b) => (a.to - a.from) - (b.to - b.from))[0];
    const names = new Map(L.scope || []);
    if (s && s.role === 'just') {
      const it = s.item;
      if (types && types.expected) learn(types.expected, it, names);
      const on = it.on.length ? ` on ${it.on.map((a) => a.name).join(', ')}` : '';
      const desc = it.by === 'rule' ? `rule ${it.cite}${on}` : it.by === 'ih' ? `the induction hypothesis${on}` : `theorem ${it.cite}${on}`;
      const gives = types && types.actual ? show(types.actual, names) : null;
      return say(it.line, `this line states ${showJ(file, it)}, but ${desc} gives ${gives || `something else (Beluga: ${body})`}`);
    }
    if (s && s.role === 'head' && s.last) {
      const it = s.item;
      if (s.goal.what === 'theorem') {
        return say(it.line, `this line states ${showJ(file, it)}, but the theorem (line ${s.goal.line}) concludes ${showJ(file, s.goal.stated)}`);
      }
      if (types && types.actual) learn(types.actual, it, names);
      const goal = types && types.expected ? show(types.expected, names) : showJ(file, s.goal.stated);
      return say(it.line, `this line states ${showJ(file, it)}, but this case has to prove ${goal} (line ${s.goal.line}, in this case)`);
    }
    if (s && s.role === 'arg') {
      const have = s.cited.kind === 'fact' ? showJ(file, s.cited.stated) : `a ${s.cited.cat}`;
      let need = s.need ? showJ(file, s.need) : 'something else';
      // Beluga gives the cited fact's type and the type needed, in an order that depends on the
      // error: the one that reads back as the fact is the fact's, and the other, if every name
      // in it reads back, is the need as this line instantiates it.
      if (types && types.expected && types.actual && s.cited.kind === 'fact') {
        for (const [mine, other] of [[types.actual, types.expected], [types.expected, types.actual]]) {
          const nm = new Map(names);
          learn(mine, s.cited.stated, nm);
          if (show(mine, nm) !== have) continue;
          const miss = { n: 0 };
          const o = show(other, nm, false, miss);
          if (!miss.n && !/(^|[\s(])_([\s)]|$)/.test(o)) need = o;   // fully instantiated, or the rule's own premise says more
          break;
        }
      }
      return say(L.src, `'${s.name}' does not fit ${s.who} here: '${s.name}' is ${have}, and ${s.who} needs ${need} there`);
    }
    if (s && s.role === 'pattern' && s.rule) {
      // Beluga's pair: the conclusion drawn, and what the rule concludes from the premises drawn
      const r = s.rule;
      if (types && types.expected) learn(types.expected, s.drawn, names);
      const from = r.prems.length ? `from the premise${r.prems.length > 1 ? 's' : ''} drawn, ` : '';
      const gives = types && types.actual ? show(types.actual, names) : showJ(file, r.concl);
      return say(L.src, `this case is not an instance of rule ${r.name}: it draws ${showJ(file, s.drawn)}, but ${from}${r.name} concludes ${gives}`);
    }
    if (s && s.role === 'drawn-premise') {
      return say(L.src, `this case is not an instance of rule ${s.rule.name}: it draws premise ${s.k + 1} as ${showJ(file, s.drawn)}, and ${s.rule.name}'s premise ${s.k + 1} is ${showJ(file, s.rule.prems[s.k])}`);
    }
  }
  return raw();
}

// ───────────────────────── checking ─────────────────────────

/** Elaborate and check: { ok, by: 'calf' | 'beluga', line, message, bel, raw }. */
export function check(src, checkBel) {
  let tr;
  try { tr = translate(src); } catch (e) {
    if (e instanceof Decline) return { ok: false, by: 'calf', line: e.line, message: e.message };
    throw e;
  }
  const r = checkBel(tr.bel);
  if (r.ok) return { ok: true, bel: tr.bel };
  return { ok: false, by: 'beluga', bel: tr.bel, raw: String(r.output), ...explain(r.output, tr) };
}

/** As check, with a checker that answers asynchronously (the editor's, on its worker). */
export async function checkAsync(src, checkBel) {
  let tr;
  try { tr = translate(src); } catch (e) {
    if (e instanceof Decline) return { ok: false, by: 'calf', line: e.line, message: e.message };
    throw e;
  }
  const r = await checkBel(tr.bel);
  if (r.ok) return { ok: true, bel: tr.bel, tr };
  return { ok: false, by: 'beluga', bel: tr.bel, tr, raw: String(r.output), ...explain(r.output, tr) };
}
