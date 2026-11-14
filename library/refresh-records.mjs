#!/usr/bin/env node
/**
 * library/records.json, from library/catalog.json and the files under
 * library/data (docs/LIBRARY.md §1). Every surface of the Library reads it: the
 * Library page and a record's page (library.html), and the editor's panel and
 * window.
 *
 * A record is a folder of the library, shown as one thing: its title, summary,
 * tags and people come from the catalogue; its files, their lines and the
 * theorems in each are read here from the files themselves, with the reading
 * page's own parser (js/share/share-render.mjs), so the outline cannot disagree
 * with the text. Its verdict comes from library/verdicts.json, which
 * `npm run library:census` writes by checking each record as the verifier would.
 *
 * ⛔ A bundled record never says Failed (docs/LIBRARY.md §2): a record whose
 * census failed shows no verdict at all, and the census says which so it is
 * fixed rather than labelled.
 *
 *   node library/refresh-records.mjs           write records.json
 *   node library/refresh-records.mjs --check   fail if records.json is stale
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, outline } from '../js/share/share-render.mjs';
import { checksOf } from '../js/verify/checks.mjs';
import { functionCount } from '../js/verify/declarations.mjs';

const LIB = dirname(fileURLToPath(import.meta.url));
const DATA = join(LIB, 'data');
const OUT = join(LIB, 'records.json');
const VERDICTS = join(LIB, 'verdicts.json');

/** What a record's files may be. */
export const RECORD_FILE = /\.(bel|elf|cfg)$/i;

/** The levels a bundled record may show (js/verify/verdict.mjs LEVELS ids). */
const SHOWN = new Set(['checked', 'types']);

function walk(dir) {
  let out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out = out.concat(walk(p));
    else if (RECORD_FILE.test(e.name)) out.push(p);
  }
  return out;
}

/**
 * A record's files, as paths under its folder: every Beluga, Elf and suite file
 * there, less those the catalogue's `leaveOut` names (docs/LIBRARY.md §2: the
 * Twelf originals and stray drafts Beluga-W's own test never loads, left out so
 * the record can have a verdict; Dean, 13 November). The census reads the same.
 */
export function recordPaths(record, dataDir = DATA) {
  const root = join(dataDir, record.folder);
  const out = new Set(record.leaveOut || []);
  const all = walk(root).map((abs) => relative(root, abs).split(sep).join('/'));
  for (const p of out) if (!all.includes(p)) throw new Error(record.id + ': leaves out ' + p + ', which is not one of its files');
  return all.filter((p) => !out.has(p));
}

/**
 * The order a record's files are listed in: folder by folder (the top level
 * first), Beluga before Elf, and a suite's .cfg after the files it names.
 */
export function fileOrder(a, b) {
  const da = a.includes('/') ? a.slice(0, a.lastIndexOf('/')) : '';
  const db = b.includes('/') ? b.slice(0, b.lastIndexOf('/')) : '';
  if (da !== db) return da === '' ? -1 : db === '' ? 1 : da.localeCompare(db);
  const rank = (p) => (/\.cfg$/i.test(p) ? 2 : /\.elf$/i.test(p) ? 1 : 0);
  return rank(a) - rank(b) || a.localeCompare(b);
}

function lineCount(text) {
  if (!text) return 0;
  const n = text.split('\n').length;
  return text.endsWith('\n') ? n - 1 : n;
}

/** The theorems in a Beluga file as [name, line] pairs (Elf and suites have none here). */
function theorems(path, text) {
  if (!/\.bel$/i.test(path)) return [];
  const tree = parse(text);
  if (!tree) return [];
  return outline(text, tree).items.map((it) => [it.name, it.line]);
}

/** How many functions Beluga is asked about in a file (js/verify/checks.mjs): Beluga files only. */
function functionsIn(path, text) {
  if (!/\.bel$/i.test(path)) return 0;
  const tree = parse(text);
  return tree ? functionCount(tree, text) : 0;
}

function readVerdicts() {
  if (!existsSync(VERDICTS)) return {};
  return JSON.parse(readFileSync(VERDICTS, 'utf8')).records || {};
}

export function buildRecords() {
  const catalog = JSON.parse(readFileSync(join(LIB, 'catalog.json'), 'utf8'));
  const verdicts = readVerdicts();
  const seen = new Set();
  const records = catalog.records.map((r) => {
    if (seen.has(r.id)) throw new Error('two records are called ' + r.id);
    seen.add(r.id);
    const root = join(DATA, r.folder);
    if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(r.id + ': no folder ' + r.folder);
    const files = recordPaths(r)
      .sort(fileOrder)
      .map((path) => {
        const text = readFileSync(join(root, path), 'utf8').replace(/\r\n?/g, '\n');
        return { path, lines: lineCount(text), items: theorems(path, text), fns: functionsIn(path, text) };
      });
    if (!files.length) throw new Error(r.id + ': no files in ' + r.folder);
    const v = verdicts[r.id];
    const out = {
      id: r.id,
      title: r.title,
      summary: r.summary,
      tags: r.tags || [],
      authors: r.authors || [],
    };
    if (r.source) out.source = r.source;
    out.folder = r.folder;
    out.lines = files.reduce((n, f) => n + f.lines, 0);
    if (v && SHOWN.has(v.level)) {
      out.verdict = { level: v.level, label: v.label };
      // What Beluga checked, function by function (docs/LIBRARY.md §4).
      out.checks = checksOf(files.reduce((n, f) => n + f.fns, 0), v.reasons);
    }
    if (r.open) {
      if (!files.some((f) => f.path === r.open)) throw new Error(r.id + ': opens ' + r.open + ', which is not one of its files');
      out.open = r.open;
    }
    out.files = files.map(({ fns, ...f }) => f);
    return out;
  });
  for (const id of catalog.fundamentals) {
    if (!seen.has(id)) throw new Error('fundamental ' + id + ' is not a record');
  }
  return { version: 1, fundamentals: catalog.fundamentals.slice(), records };
}

/** The JSON as written: one record per line keeps the diff of a change readable. */
export function serialize(built) {
  const lines = built.records.map((r) => '    ' + JSON.stringify(r));
  return '{\n  "version": ' + built.version + ',\n  "fundamentals": ' + JSON.stringify(built.fundamentals)
    + ',\n  "records": [\n' + lines.join(',\n') + '\n  ]\n}\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = serialize(buildRecords());
  if (process.argv.includes('--check')) {
    const now = existsSync(OUT) ? readFileSync(OUT, 'utf8') : '';
    if (now !== text) {
      console.error('library/records.json is stale: run npm run library:refresh');
      process.exit(1);
    }
    console.log('library/records.json is current');
  } else {
    writeFileSync(OUT, text);
    const built = JSON.parse(text);
    console.log(`Library records refreshed: ${built.records.length} records, ${built.records.reduce((n, r) => n + r.files.length, 0)} files, ${Math.round(text.length / 1024)} KB`);
  }
}
