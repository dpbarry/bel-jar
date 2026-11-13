/**
 * The verdict on a version of a project (docs/MARKETPLACE.md §1, ratified by
 * Dean 2026-11-07): Checked, Types only or Failed, with the reasons and the log.
 *
 * Two runs of Beluga per unit (a suite, or a file no suite names with the files
 * before it): the project as written, then the same with coverage checked
 * everywhere (`--coverage` added, `--warncoverage` taken out). Then, from the
 * parse (`declarations.mjs`), whether Beluga was asked everything: every
 * theorem declares its totality, none is trusted, no hole is open.
 *
 * ⛔ Beluga is the arbiter (Dean, 2026-11-12): what it accepts when asked, BelJar
 * does not second-guess, even where its termination check is known to be weak
 * (docs/MARKETPLACE.md §1).
 *
 * Runs wherever the runtime does: the verifier on the Pi (m2) runs it in Node
 * with the build the site serves. `beluga` is that runtime's object
 * (`checkFromString`); `runtime` says which it is.
 */
import { parser } from '../editor-src/beluga-parser.js';
import { isCfgPath, isSignaturePath } from '../editor-src/project-paths.mjs';
import {
  assembleProjectCode, developmentFilesFor, developmentFilesForCfg, remapLocations,
} from '../workspace/project-source.mjs';
import { outline } from '../share/share-render.mjs';
import { theoremsOf } from './declarations.mjs';

/** The three levels, weakest first. The one table every surface reads. */
export const LEVELS = Object.freeze({
  failed: { key: 'failed', label: 'Failed', rank: 0, says: 'Beluga refused it.' },
  types: { key: 'types', label: 'Types only', rank: 1, says: 'It type-checks, but something it proves was not checked.' },
  checked: { key: 'checked', label: 'Checked', rank: 2, says: 'Types, coverage and termination checked for every theorem.' },
});

/**
 * The units a project is checked in: each suite (a cfg file), then each Beluga file
 * no suite names, with the files before it in its folder. Every file is in one.
 */
export function checkUnits(files) {
  const list = files.map((f) => ({ id: f.path, name: f.path, text: String(f.text ?? '') }));
  const byId = new Map(list.map((f) => [f.id, f]));
  const getText = (id) => (byId.get(id) || {}).text || '';
  const units = [];
  const covered = new Set();
  for (const cfg of list.filter((f) => isCfgPath(f.name)).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const dev = developmentFilesForCfg(list, cfg.name, getText);
    if (!dev.length) continue;
    units.push({ name: cfg.name, files: dev.map((f) => byId.get(f.id)) });
    for (const f of dev) covered.add(f.name);
  }
  const rest = list.filter((f) => isSignaturePath(f.name) && !covered.has(f.name))
    .map((f) => ({ f, dev: developmentFilesFor(list, f.id, getText) }))
    .sort((a, b) => b.dev.length - a.dev.length);
  for (const { f, dev } of rest) {
    if (covered.has(f.name)) continue;
    const chain = dev.length ? dev : [f];
    units.push({ name: f.name, files: chain.map((x) => byId.get(x.id)) });
    for (const x of chain) covered.add(x.name);
  }
  return units;
}

/** The project with coverage checked everywhere: `--coverage` first, `--warncoverage` gone. Lines keep their numbers, one down. */
export function strictCode(code) {
  return '--coverage\n' + String(code).replace(/^[ \t]*--warncoverage\b[^\n]*$/gm, '');
}

function shift(spans, by) {
  return spans.map((s) => ({ ...s, startLine: s.startLine + by, endLine: s.endLine + by }));
}

function firstError(output) {
  const lines = String(output || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const at = lines.findIndex((l) => /error/i.test(l));
  return lines.slice(at < 0 ? 0 : at, (at < 0 ? 0 : at) + 3).join(' ').slice(0, 300);
}

function holeWords(n) {
  return n === 1 ? '1 hole open' : n + ' holes open';
}

/**
 * The verdict on `files` ([{ path, text }], a version of a project).
 * @returns {Promise<{ level, label, reasons: [{ file, line, theorem, words }], units: [{ name, files, level }], runtime, at, log }>}
 */
export async function verdict(files, { beluga, runtime = null, now = Date.now } = {}) {
  const reasons = [];
  const seen = new Set();
  const say = (r) => {
    const key = [r.file, r.line, r.words].join('\u0000');
    if (seen.has(key)) return;
    seen.add(key);
    reasons.push(r);
  };
  const logs = [];
  const units = [];
  let worst = LEVELS.checked;

  const parsed = new Map();
  const parse = (f) => {
    if (!parsed.has(f.name)) {
      const tree = parser.parse(f.text);
      parsed.set(f.name, { theorems: theoremsOf(tree, f.text), outline: outline(f.text, tree) });
    }
    return parsed.get(f.name);
  };

  const all = checkUnits(files);
  if (!all.length) {
    return { level: 'failed', label: LEVELS.failed.label, reasons: [{ file: null, line: null, theorem: null, words: 'There is no Beluga file to check.' }], units: [], runtime, at: now(), log: '' };
  }

  for (const unit of all) {
    let level = LEVELS.checked;
    const lower = (l) => { if (l.rank < level.rank) level = l; };
    const { code, spans } = assembleProjectCode(unit.files);
    const asWritten = await beluga.checkFromString(code);
    logs.push(`── ${unit.name}, as written\n` + remapLocations(String(asWritten.output || ''), spans));
    if (!asWritten.ok) {
      lower(LEVELS.failed);
      say({ file: unit.name, line: null, theorem: null, words: 'Beluga refused it: ' + firstError(remapLocations(String(asWritten.output || ''), spans)) });
      units.push({ name: unit.name, files: unit.files.map((f) => f.name), level: level.key });
      if (level.rank < worst.rank) worst = level;
      continue;
    }

    // What Beluga was asked: every theorem declares its totality, none is trusted,
    // and no hole is open. Whether a declared measure is sound is Beluga's to say.
    const theorems = [];
    for (const f of unit.files) {
      const p = parse(f);
      for (const t of p.theorems) if (!t.skipped) theorems.push({ ...t, file: f.name, outline: p.outline });
    }
    for (const t of theorems) {
      const r = (words) => { lower(LEVELS.types); say({ file: t.file, line: t.line, theorem: t.name, words }); };
      const item = t.outline.items.find((i) => i.name === t.name && i.line === t.line);
      if (item && item.holes) r(`${t.name} has ${holeWords(item.holes)}.`);
      if (!t.totality) r(`${t.name} has no totality declaration, so Beluga does not check that it terminates.`);
      else if (t.totality.kind === 'trust') r(`${t.name} is trusted (/ trust /): its totality is assumed, not checked.`);
    }
    // Holes outside any theorem still leave something unproved.
    for (const f of unit.files) {
      const p = parse(f);
      const inside = p.outline.items.reduce((n, i) => n + i.holes, 0);
      const loose = p.outline.holes.length - inside;
      if (loose > 0) { lower(LEVELS.types); say({ file: f.name, line: null, theorem: null, words: `${f.name} has ${holeWords(loose)}.` }); }
    }

    const strict = await beluga.checkFromString(strictCode(code));
    const strictLog = remapLocations(String(strict.output || ''), shift(spans, 1));
    logs.push(`── ${unit.name}, coverage checked everywhere\n` + strictLog);
    if (!strict.ok) {
      lower(LEVELS.types);
      say({ file: unit.name, line: null, theorem: null, words: 'With coverage checked everywhere, Beluga refuses it: ' + firstError(strictLog) });
    }
    units.push({ name: unit.name, files: unit.files.map((f) => f.name), level: level.key });
    if (level.rank < worst.rank) worst = level;
  }
  return { level: worst.key, label: worst.label, reasons, units, runtime, at: now(), log: logs.join('\n\n') };
}
