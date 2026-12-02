// Pre-Calf: Sasybel's surface (.sbel), closed terms only, elaborated to Beluga by the rules
// in calf/contract.md. Calf writes; Beluga decides (§0): every judgment the author states and
// every case the author draws is written where Beluga type-checks it, and Calf checks only
// what it needs in order to write the output (names resolve, arities match, every
// metavariable has one category). When Beluga refuses, the refusal comes back at the .sbel
// line it came from, reworded for its class (D10).
//
//   node calf/pre-calf.mjs calf/examples/sum-fixed.sbel           the Beluga it writes
//   node calf/pre-calf.mjs calf/examples/sum-fixed.sbel --map     each Beluga line beside its .sbel line
//   node calf/pre-calf.mjs calf/examples/sum.sbel --check         Beluga's verdict, in Calf's words
//
// Tests: tests/test-calf.mjs (the elaborator alone), tests/test-calf-beluga.mjs (with Beluga).

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** A refusal by Calf itself, at a .sbel line. Beluga never saw the file. */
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

export function lex(src) {
  // %{ … }% and % … comments become spaces, so line numbers survive
  src = src.replace(/%\{[\s\S]*?\}%/g, (m) => m.replace(/[^\n]/g, ' '));
  src = src.replace(/%[^\n]*/g, (m) => ' '.repeat(m.length));
  const toks = [];
  // Hyphens join identifiers (sum-s, n1-n2), as in SASyLF; write n1 - n2 with spaces.
  const re = /(\n)|[ \t\r]+|(-{3,})|(::=)|([A-Za-z_][A-Za-z0-9_']*(?:-[A-Za-z0-9_']+)*)|(.)/gy;
  let line = 1;
  let m;
  while ((m = re.exec(src))) {
    if (m[1]) line++;
    else if (m[2]) toks.push({ t: 'bar', v: m[2], line });
    else if (m[3]) toks.push({ t: 'sym', v: '::=', line });
    else if (m[4]) toks.push({ t: 'id', v: m[4], line });
    else if (m[5]) toks.push({ t: 'sym', v: m[5], line });
  }
  return toks;
}

// ───────────────────── terms and judgments ─────────────────────
//
// A judgment written in the author's notation has no fixed grammar: it is a run of tokens,
// decoded against the declared notations by its shape. Holes then give their contents a
// category, and that is the only place a metavariable's category comes from (D1).

function group(run) {
  let j = 0;
  const go = () => {
    const out = [];
    while (j < run.length && run[j].v !== ')') {
      if (run[j].v === '(') {
        const open = run[j++];
        out.push({ group: go(), line: open.line });
        if (j >= run.length) decline(open.line, "a '(' is not closed");
        j++;
      } else out.push(run[j++]);
    }
    return out;
  };
  const out = go();
  if (j < run.length) decline(run[j].line, "a ')' has no '('");
  return out;
}

// A term where a `cat` goes. A constructor must be one of `cat`'s; any other name is a
// metavariable, and this position gives it its category. Prefix with known arities, so
// `s s N` reads as s (s N).
function term(file, atoms, pos, line, cat) {
  const a = atoms[pos.i++];
  if (!a) decline(line, `a ${cat} is missing here`);
  if (a.group) {
    const p = { i: 0 };
    const t = term(file, a.group, p, a.line, cat);
    if (p.i !== a.group.length) decline(a.line, 'extra symbols inside parentheses');
    return t;
  }
  if (a.t !== 'id') decline(a.line, `'${a.v}' cannot stand where a ${cat} goes`);
  const con = file.cons.get(a.v);
  if (con) {
    if (con.cat !== cat) decline(a.line, `'${a.v}' is a ${con.cat}, but a ${cat} goes here`);
    return { con: con.name, args: con.args.map((c) => term(file, atoms, pos, a.line, c)) };
  }
  if (!/^[A-Za-z]/.test(a.v)) decline(a.line, `'${a.v}': a metavariable starts with a letter`);
  return { v: a.v, cat, line: a.line };
}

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
  j.form.forEach((f, k) => { if (f.hole) args.push(term(file, [atoms[k]], { i: 0 }, line, f.hole)); });
  return { judg: j.name, args, line };
}

// ───────────────────────── parser ─────────────────────────

export function parse(src) {
  const toks = lex(src);
  let i = 0;
  const peek = (k = 0) => toks[i + k];
  const at = (v, k = 0) => !!peek(k) && peek(k).v === v && peek(k).t !== 'bar';
  const lineNow = () => (peek() || toks[toks.length - 1] || { line: 1 }).line;
  const next = () => toks[i++] || decline(lineNow(), 'unexpected end of file');
  const expect = (v) => (at(v) ? next() : decline(lineNow(), `expected '${v}'${peek() ? `, found '${peek().v}'` : ''}`));
  const ident = (what) => {
    const t = next();
    if (t.t !== 'id') decline(t.line, `expected ${what}, found '${t.v}'`);
    return t;
  };
  const until = (...stops) => {            // the tokens up to (not including) a stop word
    const run = [];
    while (peek() && !(peek().t !== 'bar' && stops.includes(peek().v))) run.push(next());
    if (!peek()) decline(lineNow(), `expected ${stops.map((s) => `'${s}'`).join(' or ')}`);
    return run;
  };

  const file = {
    terminals: new Set(), cats: new Map(), cons: new Map(), judgs: new Map(), rules: new Map(),
    thms: [], consts: new Map(),
  };
  // One namespace for everything Beluga sees as a constant.
  const declare = (name, kind, line) => {
    if (KEYWORDS.has(name)) decline(line, `'${name}' is a word Beluga reserves`);
    const had = file.consts.get(name);
    if (had) decline(line, `'${name}' is already declared, as a ${had.kind} at line ${had.line}`);
    file.consts.set(name, { kind, line });
  };
  const jdg = (run) => judgment(file, run, lineNow());
  const named = (run) => (run.length > 1 && run[1].v === ':' && run[0].t === 'id'
    ? { name: run[0].v, nameLine: run[0].line, ...jdg(run.slice(2)) }
    : { name: null, ...jdg(run) });

  // premises ; … ; ----- name  conclusion ;
  const ruleShape = () => {
    const prems = [];
    while (peek() && peek().t !== 'bar') {
      const run = until(';');
      const bar = run.find((t) => t.t === 'bar');
      if (bar) decline(bar.line, "each premise above the line ends with ';'");
      prems.push(named(run));
      next();
    }
    const bar = next();
    const name = ident('a rule name after the line');
    const concl = jdg(until(';'));
    next();
    return { name: name.v, nameLine: name.line, prems, concl, line: bar.line };
  };

  // ── syntax: cat ::= alt | alt … ; ──
  if (at('terminals')) { next(); while (peek() && !at('syntax')) file.terminals.add(next().v); }
  expect('syntax');
  const raw = [];
  while (peek() && peek().t === 'id' && at('::=', 1)) {
    const cat = next();
    next();
    const alts = [[]];
    while (!at(';')) {
      const t = next();
      if (t.t === 'sym' && t.v === '|') alts.push([]);
      else alts[alts.length - 1].push(t);
    }
    next();
    raw.push({ cat, alts });
  }
  for (const { cat } of raw) {
    declare(cat.v, 'category', cat.line);
    file.cats.set(cat.v, { name: cat.v, line: cat.line, cons: [] });
  }
  for (const { cat, alts } of raw) {
    for (const [head, ...rest] of alts) {
      // this slice: a production is a terminal followed by categories
      if (!head || head.t !== 'id' || !file.terminals.has(head.v)) {
        decline(head ? head.line : cat.line, `a production of '${cat.v}' must start with a terminal (binders and mixfix syntax are not in this slice)`);
      }
      for (const r of rest) if (!file.cats.has(r.v)) decline(r.line, `'${r.v}' is not a syntactic category`);
      declare(head.v, 'constructor', head.line);
      const con = { name: head.v, cat: cat.v, args: rest.map((r) => r.v), line: head.line };
      file.cats.get(cat.v).cons.push(con);
      file.cons.set(con.name, con);
    }
  }

  // ── forall A forall B (SASyLF) or forall A ; B (Sasybel), D11 ──
  const statement = (head, line) => {
    if (!head.length) return [];
    if (head[0].v !== 'forall') decline(head[0].line, `expected 'forall' or 'exists', found '${head[0].v}'`);
    const items = [];
    let after = null;                       // the separator just read: '; forall' is one separator
    for (const t of head) {
      const sep = t.t !== 'bar' && (t.v === 'forall' || t.v === ';');
      if (sep && !(after === ';' && t.v === 'forall')) items.push([]);
      if (!sep) items[items.length - 1].push(t);
      after = sep ? t.v : null;
    }
    return items.map((run) => {
      if (!run.length) decline(line, "a 'forall' with nothing after it");
      const l = run[0].line;
      if (run[0].t !== 'id') decline(l, `expected a name after 'forall', found '${run[0].v}'`);
      if (run.length === 1) return { kind: 'obj', name: run[0].v, line: l };
      if (run[1].v !== ':') decline(l, "expected 'forall N', 'forall N : category' or 'forall D : judgment'");
      if (run.length === 3 && file.cats.has(run[2].v)) return { kind: 'obj', name: run[0].v, ann: run[2].v, line: l };
      return { kind: 'deriv', name: run[0].v, nameLine: l, ...jdg(run.slice(2)), line: l };
    });
  };

  // ── proofs: facts and splits (calf.md §3.1) ──
  const proof = (closer) => {               // items up to "end <closer>"
    const items = [];
    while (!at('end')) {
      if (!peek()) decline(lineNow(), `expected 'end ${closer}'`);
      items.push(item());
    }
    next();
    expect(closer);
    return items;
  };
  const onNames = () => {
    const out = [];
    if (!at('on')) return out;
    next();
    for (;;) {
      const t = ident("a name after 'on'");
      out.push({ name: t.v, line: t.line });
      if (!at(',')) return out;
      next();
    }
  };
  const item = () => {
    if (at('case')) decline(lineNow(), "a 'case' outside a case analysis or an induction");
    const stated = named(until('by'));
    next();
    const line = stated.line;
    if (at('rule')) {
      next();
      const r = ident('a rule name');
      const on = onNames();
      expect(';');
      return { kind: 'fact', by: 'rule', cite: r.v, on, ...stated, line };
    }
    if (at('theorem') || at('lemma')) {
      next();
      const r = ident('a theorem name');
      const on = onNames();
      expect(';');
      return { kind: 'fact', by: 'thm', cite: r.v, citeLine: r.line, on, ...stated, line };
    }
    if (at('induction') && at('hypothesis', 1)) {
      next(); next();
      const on = onNames();
      expect(';');
      return { kind: 'fact', by: 'ih', on, ...stated, line };
    }
    if (at('induction') || (at('case') && at('analysis', 1))) {
      const induction = at('induction');
      next();
      if (!induction) next();
      expect('on');
      const on = ident('the name to split on');
      if (at(':')) next();                  // unique.sbel writes "by case analysis on f:"
      if (at(';')) next();
      const branches = [];
      while (at('case')) {
        const cl = next().line;
        if (at('rule')) {
          next();
          const shape = ruleShape();
          expect('is');
          branches.push({ rule: shape, body: proof('case'), line: cl });
        } else {
          const run = until('is');
          next();
          branches.push({ pat: run, body: proof('case'), line: cl });
        }
      }
      if (!branches.length) decline(lineNow(), "a split needs at least one 'case'");
      expect('end');
      if (induction) expect('induction');
      else { expect('case'); expect('analysis'); }
      return { kind: 'split', induction, on: on.v, onLine: on.line, branches, ...stated, line };
    }
    return decline(lineNow(), `unknown justification 'by ${peek() ? peek().v : ''}'`);
  };

  // ── declarations ──
  while (peek()) {
    if (at('notation')) {
      next();
      const name = ident('a judgment name');
      expect(':');
      // A literal cannot have a category's name: it is how a notation says which tokens are holes.
      const form = until(';').map((t) => (file.cats.has(t.v) ? { hole: t.v } : { lit: t.v }));
      next();
      declare(name.v, 'judgment', name.line);
      const skel = form.map((f) => (f.hole ? '_' : f.lit)).join(' ');
      // Lookup cannot use hole categories (D1 decides them from the lookup), so shapes must differ.
      for (const j of file.judgs.values()) {
        if (j.skel === skel) decline(name.line, `notation '${name.v}' has the same shape as '${j.name}' (line ${j.line}); a judgment is found by its shape, so two may not share one`);
      }
      const judg = { name: name.v, form, skel, rules: [], line: name.line };
      file.judgs.set(name.v, judg);
      while (peek() && !at('notation') && !at('theorem') && !at('lemma')) {
        const r = ruleShape();
        if (r.concl.judg !== name.v) decline(r.line, `rule '${r.name}' concludes '${r.concl.judg}', but it is declared under '${name.v}'`);
        declare(r.name, 'rule', r.nameLine);
        judg.rules.push(r);
        file.rules.set(r.name, r);
      }
    } else if (at('theorem') || at('lemma')) {
      const kw = next().v;
      const name = ident(`a ${kw} name`);
      expect(':');
      const head = until('exists');
      next();
      const foralls = statement(head, name.line);
      const goal = jdg(until(';'));
      next();
      const body = proof(kw);
      declare(name.v, kw, name.line);
      file.thms.push({ name: name.v, kw, foralls, goal, body, line: name.line });
    } else decline(lineNow(), `expected 'notation' or 'theorem', found '${peek().v}'`);
  }
  return file;
}

// ───────────────────────── printing ─────────────────────────

const bel = (name) => name[0].toUpperCase() + name.slice(1);    // Beluga's metavariables are capitalised
const holes = (j) => j.form.filter((f) => f.hole).map((f) => f.hole);
const lfT = (t, inner = false) => {
  if (t.v !== undefined) return bel(t.v);
  if (!t.args.length) return t.con;
  const s = [t.con, ...t.args.map((a) => lfT(a, true))].join(' ');
  return inner ? `(${s})` : s;
};
const lfJ = (j) => [j.judg, ...j.args.map((a) => lfT(a, true))].join(' ');
// in the author's notation, for messages
const showT = (t, inner = false) => {
  if (t.v !== undefined) return t.v;
  if (!t.args.length) return t.con;
  const s = [t.con, ...t.args.map((a) => showT(a, true))].join(' ');
  return inner ? `(${s})` : s;
};
export function showJ(file, j) {
  let k = 0;
  return file.judgs.get(j.judg).form.map((f) => (f.hole ? showT(j.args[k++], true) : f.lit)).join(' ');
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

  // The metavariables of some judgments, in order of first occurrence. Every occurrence agrees
  // on one category (D1), and no two names are written the same in Beluga (D9).
  const metasOf = (judgments) => {
    const seen = new Map();
    const byBel = new Map();
    const walk = (t) => {
      if (t.v === undefined) return t.args.forEach(walk);
      const had = seen.get(t.v);
      if (had) {
        if (had.cat !== t.cat) decline(t.line, `'${t.v}' stands where a ${had.cat} goes (line ${had.line}) and where a ${t.cat} goes; a metavariable has one category`);
        return undefined;
      }
      const other = byBel.get(bel(t.v));
      if (other) decline(t.line, `'${t.v}' and '${other}' would both be '${bel(t.v)}' in Beluga; rename one`);
      seen.set(t.v, { cat: t.cat, line: t.line });
      byBel.set(bel(t.v), t.v);
      return undefined;
    };
    judgments.forEach((j) => j.args.forEach(walk));
    return [...seen].map(([name, m]) => ({ name, cat: m.cat, line: m.line }));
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
  // Every metavariable of a stated judgment is in scope, with the category its position needs.
  const inScope = (j, env) => {
    const walk = (t) => {
      if (t.v === undefined) return t.args.forEach(walk);
      const e = env.get(t.v);
      if (!e) decline(t.line, `'${t.v}' is not a constructor of ${t.cat}, and nothing named '${t.v}' is in scope here`);
      if (e.kind !== 'obj') decline(t.line, `'${t.v}' is a derivation here, but a ${t.cat} goes in this place`);
      if (e.cat !== t.cat) decline(t.line, `'${t.v}' is a ${e.cat}, but a ${t.cat} goes here`);
      return undefined;
    };
    j.args.forEach(walk);
  };
  const scopeOf = (env) => new Map([...env.keys()].map((n) => [bel(n), n]));

  emit('--coverage', null);                 // D8: Beluga checks coverage on every split
  blank();

  // ── E1: categories ──
  for (const c of file.cats.values()) {
    emit(`LF ${c.name} : type =`, c.line);
    for (const k of c.cons) emit(`| ${k.name} : ${[...k.args, c.name].join(' -> ')}`, k.line);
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
    emit(`rec ${j.name}! : ${ps.map((p) => `{${p.name} : [ |- ${p.cat}]} `).join('')}[ |- ${app}] -> [ |- ${app}] =`, j.line);
    emit(`${ps.map((p) => `mlam ${p.name} => `).join('')}fn d => d;`, j.line);
    blank();
  }

  // ── theorems ──
  const done = new Map();                   // theorems elaborated so far: citable (U1)
  for (const th of file.thms) {
    theorem(th);
    done.set(th.name, th);
  }
  return { lines: out, bel: out.map((l) => l.text).join('\n'), file };

  function theorem(th) {
    // D2: every metavariable of the statement and every premise is an explicit argument, in
    // the author's forall order, each premise preceded by its own metavariables not yet bound.
    const derivs = th.foralls.filter((f) => f.kind === 'deriv');
    const catOf = new Map(metasOf([...derivs, th.goal]).map((m) => [m.name, m]));
    const args = [];
    const env = new Map();
    const bind = (a, line) => {
      addName(env, a.name, a.kind === 'obj' ? { kind: 'obj', cat: a.cat, argIndex: args.length } : { kind: 'fact', stated: a.stated, argIndex: args.length }, line);
      args.push(a);
    };
    th.foralls.forEach((f, k) => {
      if (f.kind === 'obj') {
        const m = catOf.get(f.name);
        if (!m && !f.ann) decline(f.line, `'${f.name}' occurs nowhere else in the statement, so no position gives its category; write 'forall ${f.name} : <category>'`);
        if (m && f.ann && m.cat !== f.ann) decline(f.line, `'${f.name}' is declared a ${f.ann}, but it stands where a ${m.cat} goes (line ${m.line})`);
        if (env.has(f.name)) decline(f.line, `'${f.name}' already occurs in an earlier premise, so it is already an argument; put 'forall ${f.name}' before that premise`);
        bind({ kind: 'obj', name: f.name, cat: m ? m.cat : f.ann, authored: k }, f.line);
      } else {
        for (const m of metasOf([f])) if (!env.has(m.name)) bind({ kind: 'obj', name: m.name, cat: m.cat, authored: -1 }, m.line);
        if (env.has(f.name)) decline(f.nameLine, `'${f.name}' is already a name in this statement`);
        bind({ kind: 'deriv', name: f.name, stated: f, authored: k }, f.nameLine);
      }
    });
    for (const m of metasOf([th.goal])) {
      if (!env.has(m.name)) decline(m.line, `'${m.name}' occurs only in what the theorem concludes. On paper that reads 'there exists ${m.name}', but Beluga would read it as 'for all ${m.name}', so Calf does not elaborate it`);
    }
    th.args = args;

    const type = args.map((a) => `{${bel(a.name)} : [ |- ${a.kind === 'obj' ? a.cat : lfJ(a.stated)}]} `).join('');
    emit(`rec ${th.name} : ${type}[ |- ${lfJ(th.goal)}] =`, th.line);
    const totalAt = out.length;             // D7: the totality line goes here once the induction is found
    if (args.length) emit(args.map((a) => `mlam ${bel(a.name)} =>`).join(' '), th.line);

    const state = { th, induction: null, argEntries: new Map(env) };
    proof(th.body, env, { state, pad: '', goal: { what: 'theorem', line: th.line, stated: th.goal }, inInduction: false }, th.line);
    end(';');
    blank();

    if (state.induction) {
      let names = args.map((a) => bel(a.name).toLowerCase());
      if (new Set(names).size !== names.length || names.some((n) => KEYWORDS.has(n))) names = args.map((_, k) => `a${k + 1}`);
      out.splice(totalAt, 0, new Line(`/ total ${names[state.induction.argIndex]} (${[th.name, ...names].join(' ')}) /`, state.induction.line));
    }
  }

  // A proof: facts and splits, the last of which proves the goal and is returned.
  function proof(items, env, ctx, line) {
    if (!items.length) decline(line, 'this proof has no lines');
    items.forEach((it, n) => {
      const last = n === items.length - 1;
      if (!last && !it.name) decline(it.line, "this line is not the last of its proof, so later lines can use it only by name; write '<name> : …'");
      if (it.kind === 'split') split(it, env, ctx, last);
      else fact(it, env, ctx, last);
      if (!last) addName(env, it.name, { kind: 'fact', stated: it }, it.nameLine || it.line);
    });
  }

  // `J! [ |- t1] … [ |- tk]`, the stated judgment, written where Beluga checks it (D4).
  function restate(L, j, ctx, last) {
    L.put(`${j.judg}!`, { role: 'head', item: j, goal: ctx.goal, last });
    for (const a of j.args) L.put(' ').put(`[ |- ${lfT(a)}]`, { role: 'stmt', item: j });
  }

  // X : J by … (E5, E6): `let [ |- X] = J! [ |- t…] (justification) in`, or returned when last.
  function fact(it, env, ctx, last) {
    inScope(it, env);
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
      if (authored.length !== it.on.length) decline(it.line, `${who} takes ${count(authored.length, 'argument')} (one per 'forall'), but ${it.on.length} ${it.on.length === 1 ? 'is' : 'are'} cited`);
      authored.forEach((a, k) => {
        const c = cited[k];
        const nm = it.on[k].name;
        if (a.kind === 'obj' && c.kind !== 'obj') decline(it.on[k].line, `'${nm}' is a derivation, but ${who} takes a ${a.cat} here`);
        if (a.kind === 'obj' && c.cat !== a.cat) decline(it.on[k].line, `'${nm}' is a ${c.cat}, but ${who} takes a ${a.cat} here`);
        if (a.kind === 'deriv' && c.kind !== 'fact') decline(it.on[k].line, `'${nm}' is a ${c.cat}, but ${who} takes a derivation of ${showJ(file, a.stated)} here`);
      });
      L.put(`(${T.name}`);
      let k = 0;
      for (const a of T.args) {
        L.put(' ');
        if (a.authored < 0) { L.put('[ |- _]'); continue; }
        L.put(`[ |- ${bel(it.on[k].name)}]`, { role: 'arg', k, cited: cited[k], name: it.on[k].name, need: a.kind === 'obj' ? null : a.stated, who });
        k++;
      }
      L.put(')');
    }
    L.spans.push({ from, to: L.text.length, role: 'just', item: it });
    if (!last) L.put(' in');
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
    const L = emit(ctx.pad, sp.line, { item: sp, scope: scopeOf(env), state: ctx.state });
    if (!last) L.put(`let [ |- ${bel(sp.name)}] = `);
    restate(L, sp, ctx, last);
    L.put(' (');
    L.put(`case [ |- ${bel(sp.on)}] of`, { role: 'case', item: sp });
    const inner = { ...ctx, pad: ctx.pad + '  ', goal: { what: 'split', line: sp.line, stated: sp }, inInduction: ctx.inInduction || sp.induction };
    for (const b of sp.branches) branch(b, sp, on, env, ctx.pad, inner);
    end(last ? ')' : ') in');
  }

  // D6: a case binds every metavariable of its drawing.
  function branch(b, sp, on, env, pad, ctx) {
    const inner = new Map(env);
    const L = emit(pad, b.line, { item: sp, branch: b, state: ctx.state });
    L.put('| ');
    if (b.rule) {
      // E7: | {vars} {P : [ |- premise]} ([ |- R P …] : [ |- conclusion]) =>
      if (on.kind !== 'fact') decline(b.line, `'${sp.on}' is a ${on.cat}, so its cases are its constructors: write 'case <term> is'`);
      const r = file.rules.get(b.rule.name) || decline(b.rule.nameLine, `there is no rule named '${b.rule.name}'`);
      if (r.concl.judg !== on.stated.judg) decline(b.rule.nameLine, `rule ${r.name} concludes a '${r.concl.judg}', but '${sp.on}' is a '${on.stated.judg}'`);
      if (r.prems.length !== b.rule.prems.length) decline(b.line, `rule ${r.name} has ${count(r.prems.length, 'premise')}, but this case draws ${b.rule.prems.length}`);
      const metas = metasOf([...b.rule.prems, b.rule.concl]);
      for (const m of metas) {
        L.put(`{${bel(m.name)} : [ |- ${m.cat}]} `);
        addName(inner, m.name, { kind: 'obj', cat: m.cat }, m.line);
      }
      // An unnamed premise still needs a binder; P!k cannot clash with a Calf name.
      const pnames = b.rule.prems.map((p, k) => (p.name ? bel(p.name) : `P!${k + 1}`));
      b.rule.prems.forEach((p, k) => {
        if (p.name && metas.some((m) => m.name === p.name)) decline(p.nameLine, `'${p.name}' names a premise and a metavariable of this case`);
        L.put(`{${pnames[k]} : [ |- ${lfJ(p)}]}`, { role: 'drawn-premise', k, rule: r, drawn: p });
        L.put(' ');
        if (p.name) addName(inner, p.name, { kind: 'fact', stated: p }, p.nameLine);
      });
      L.put('([ |- ');
      L.put(r.name, { role: 'pattern', rule: r, drawn: b.rule.concl });
      pnames.forEach((p, k) => L.put(' ').put(p, { role: 'drawn-premise', k, rule: r, drawn: b.rule.prems[k] }));
      L.put('] : ');
      L.put(`[ |- ${lfJ(b.rule.concl)}]`, { role: 'pattern', rule: r, drawn: b.rule.concl });
      L.put(') =>');
    } else {
      // E7′: | {vars} [ |- con x …] =>
      if (on.kind !== 'obj') decline(b.line, `'${sp.on}' is a derivation, so its cases are rules: write 'case rule … is'`);
      const atoms = group(b.pat);
      const pos = { i: 0 };
      const pat = term(file, atoms, pos, b.line, on.cat);
      if (pos.i !== atoms.length) decline(b.line, 'extra symbols after the case');
      if (pat.v !== undefined) decline(b.line, `a case of '${sp.on}' is one of the constructors of ${on.cat}`);
      for (const m of metasOf([{ args: [pat] }])) {
        L.put(`{${bel(m.name)} : [ |- ${m.cat}]} `);
        addName(inner, m.name, { kind: 'obj', cat: m.cat }, m.line);
      }
      L.put(`[ |- ${lfT(pat)}]`, { role: 'pattern' });
      L.put(' =>');
    }
    L.scope = scopeOf(inner);
    proof(b.body, inner, ctx, b.line);
  }
}

export function translate(src) {
  return elaborate(parse(src));
}

// ───────────────────── Beluga's verdict, in Calf's words (D10) ─────────────────────

// Beluga's printed type: `sum (s "i2) (s z) (s (s "i2))`, or a box `[ |- …]`, as a tree.
function parseBel(s) {
  s = s.replace(/\s+/g, ' ').trim();
  const box = /^\[[^\]]*?\|-\s*(.*)\]$/.exec(s);
  if (box) s = box[1].trim();
  const toks = s.match(/\(|\)|[^\s()]+/g) || [];
  if (!toks.length || toks.includes('->')) return null;
  let i = 0;
  const atom = () => {
    const t = toks[i++];
    if (t !== '(') return { atom: t };
    const a = app();
    i++;
    return a;
  };
  const app = () => {
    const parts = [];
    while (i < toks.length && toks[i] !== ')') parts.push(atom());
    return parts.length === 1 ? parts[0] : { head: parts[0], args: parts.slice(1) };
  };
  const tree = app();
  return i === toks.length && (tree.atom || tree.head.atom) ? tree : null;
}

function belTypes(text) {
  const m = /Expected type:\s*([\s\S]*?)\s*(?:Actual|Inferred) type:\s*([\s\S]*?)\s*(?:In expression:[\s\S]*)?$/.exec(text);
  return m ? { expected: parseBel(m[1]), actual: parseBel(m[2]) } : null;
}

/**
 * Reword Beluga's output for the file `tr` was elaborated from: which .sbel line, and what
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
  // Beluga's names back to the author's: capitalisation undone through the scope, and the
  // names Beluga makes up for case variables ("i2) learnt by laying its type over a line the
  // author wrote.
  const learn = (t, s, names) => {
    if (!t || !s) return;
    if (s.v !== undefined) {
      if (t.atom && !constant(t.atom) && !t.atom.startsWith('?')) names.set(t.atom, s.v);
      return;
    }
    const head = s.con || s.judg;
    if (t.atom || t.head.atom !== head || t.args.length !== s.args.length) return;
    t.args.forEach((a, k) => learn(a, s.args[k], names));
  };
  // `miss` counts names that could not be read back (printed `_`, like Beluga's own holes)
  const show = (t, names, inner = false, miss = { n: 0 }) => {
    if (t.atom) {
      const a = t.atom;
      const j = file.judgs.get(a);
      if (!inner && j && !holes(j).length) return j.form.map((f) => f.lit).join(' ');
      if (a.startsWith('?')) return '_';
      if (constant(a)) return a;
      if (names.has(a)) return names.get(a);
      if (a.startsWith('"')) { miss.n++; return '_'; }
      return a;
    }
    const h = t.head.atom;
    const j = file.judgs.get(h);
    if (!inner && j && holes(j).length === t.args.length) {
      let k = 0;
      return j.form.map((f) => (f.hole ? show(t.args[k++], names, true, miss) : f.lit)).join(' ');
    }
    const s = [h, ...t.args.map((a) => show(a, names, true, miss))].join(' ');
    return inner ? `(${s})` : s;
  };
  const types = belTypes(text);
  const say = (line, message) => ({ line, message });

  // coverage: name the head constant of each uncovered pattern
  if (/COVERAGE FAILURE/.test(text) && L.item && L.item.kind === 'split') {
    const sp = L.item;
    const part = text.split(/NOT COVERED:/)[1] || '';
    const heads = [...new Set([...part.matchAll(/\[\s*\|-\s*([^\s\]()]+)/g)].map((m) => m[1]))];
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

/** A checker over one Beluga instance (the stable JS build, the test suite's oracle, by default). */
export async function loadChecker(build = 'stable') {
  const { loadBelugaRuntime } = await import(new URL('../tests/_beluga-runtime.mjs', import.meta.url).href);
  const { Beluga } = await loadBelugaRuntime(build);
  return (belText) => {
    try { return Beluga.checkFromString(belText); } catch (e) { return { ok: false, output: `Beluga stopped: ${e && e.message}` }; }
  };
}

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

// ───────────────────────── command line ─────────────────────────

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [path, ...flags] = process.argv.slice(2);
  if (!path) {
    console.error('usage: node calf/pre-calf.mjs <file.sbel> [--map | --check]');
    process.exit(2);
  }
  const src = readFileSync(path, 'utf8');
  if (flags.includes('--check')) {
    const r = check(src, await loadChecker());
    if (r.ok) console.log(`${path}: Beluga accepts it`);
    else console.error(`${path}:${r.line ?? '?'}: ${r.message}`);
    process.exit(r.ok ? 0 : 1);
  }
  let tr;
  try { tr = translate(src); } catch (e) {
    if (!(e instanceof Decline)) throw e;
    console.error(`${path}:${e.line}: ${e.message}`);
    process.exit(1);
  }
  if (flags.includes('--map')) {
    tr.lines.forEach((l, n) => { if (l.src) console.log(`${String(n + 1).padStart(4)}  <- ${String(l.src).padStart(4)}   ${l.text}`); });
  } else process.stdout.write(tr.bel);
}
