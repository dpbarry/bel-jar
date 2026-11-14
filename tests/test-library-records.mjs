// The Library's records (docs/LIBRARY.md): the catalogue and the files agree,
// records.json is what the generator makes of them, a bundled record never says
// Failed, and what the surfaces read from a record (search, its words, order)
// says what it should.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildRecords, fileOrder } from '../library/refresh-records.mjs';
import {
  shapeRecords, searchRecords, markRuns, whoShort, whoLong, filesWords, linesWords, sortRecords, tagCounts, withTag,
  openingFile, fileUrl, fold, queryWords, loadRecords, loadedRecords, forgetRecords, recordEntries, rebase, dirOf, peopleOf, publishedRecord,
} from '../js/library/records.mjs';
import { treeOf, pathsUnder } from '../js/library/file-tree.mjs';
import { checksOf, reasonKind, noteOf, checksSentence, notesSentence, whyWords } from '../js/verify/checks.mjs';
import { ALIAS_PAIRS, expandWith } from '../js/editor-src/alias-map.mjs';
import { readsAsBeluga } from '../js/library/library-page-code.mjs';
import { runsByLine } from '../js/library/code-lines.mjs';
import { Routes } from '../js/frame/routes.mjs';
import { LIBRARY_PATH } from '../server/worker.mjs';
import { addedPaths, activeSuites, addedWords, madeBy } from '../js/library/library-panel.mjs';

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIB = path.join(ROOT, 'library');
const catalog = JSON.parse(fs.readFileSync(path.join(LIB, 'catalog.json'), 'utf8'));
const written = JSON.parse(fs.readFileSync(path.join(LIB, 'records.json'), 'utf8'));
const verdicts = JSON.parse(fs.readFileSync(path.join(LIB, 'verdicts.json'), 'utf8')).records;

// ── 1. the catalogue, the files and records.json agree ──────────────────────
{
  const check = spawnSync(process.execPath, [path.join(LIB, 'refresh-records.mjs'), '--check'], { encoding: 'utf8' });
  expect(check.status === 0, 'records.json is what refresh-records.mjs makes of the catalogue and the files (npm run library:refresh): ' + check.stderr.trim());
  const built = buildRecords();
  expect(built.records.length === catalog.records.length && built.records.length >= 36, `every catalogue entry is a record (${built.records.length})`);
  const ids = new Set(built.records.map((r) => r.id));
  expect(ids.size === built.records.length, 'no two records share an id');
  expect([...ids].every((id) => Routes.RECORD_ID.test(id)), 'every id is an address (Routes.RECORD_ID)');
  expect(catalog.fundamentals.length === 8 && catalog.fundamentals.every((id) => ids.has(id)), 'the eight Fundamentals are records');
  expect(JSON.stringify(written.fundamentals) === JSON.stringify(catalog.fundamentals), 'and keep their order');
  for (const r of catalog.records) {
    expect(r.title && r.summary && r.summary.length <= 280 && Array.isArray(r.tags) && r.tags.length >= 1 && r.tags.length <= 5,
      `${r.id}: a title, a summary of up to 280 characters, one to five tags (as a published listing)`);
    expect(!/[—–]\s/.test(r.summary) && !/\s[—]/.test(r.title), `${r.id}: no dashes as punctuation in its words`);
  }
  // Every file of a record's folder is in it, but those the catalogue leaves out (docs/LIBRARY.md §2), and each exists.
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const r of written.records) {
    const root = path.join(LIB, 'data', r.folder);
    const left = new Set((catalog.records.find((c) => c.id === r.id) || {}).leaveOut || []);
    const onDisk = walk(root).filter((f) => /\.(bel|elf|cfg)$/i.test(f)).map((f) => path.relative(root, f).split(path.sep).join('/'));
    expect([...left].every((p) => onDisk.includes(p) && !r.files.some((f) => f.path === p)), `${r.id}: what it leaves out is there, and not listed`);
    const kept = onDisk.filter((p) => !left.has(p));
    expect(kept.length === r.files.length && kept.every((p) => r.files.some((f) => f.path === p)), `${r.id}: every other file of ${r.folder} is listed`);
    expect(r.files.map((f) => f.path).join('|') === r.files.map((f) => f.path).slice().sort(fileOrder).join('|'), `${r.id}: in the order the generator gives`);
    expect(r.lines === r.files.reduce((s, f) => s + f.lines, 0), `${r.id}: its lines are its files' lines`);
  }
  const logrel = written.records.find((r) => r.id === 'logrel');
  const wn = logrel.files.find((f) => f.path === 'weak-norm.bel');
  expect(wn && JSON.stringify(wn.items.slice(0, 2)) === JSON.stringify([['halts_step', 116], ['bwd_closed', 129]]),
    'a file\'s outline is its theorems and their lines, as the reading page\'s parser finds them');
  expect(logrel.open === 'weak-norm.bel' && openingFile(logrel) === 'weak-norm.bel', 'a record may say which file it opens on');
  const lpHorn = written.records.find((r) => r.id === 'lp-horn');
  expect(['nd.elf', 'can.elf', 'uniform.elf', 'test.cfg'].every((p) => lpHorn.files.some((f) => f.path === p)),
    'lp-horn carries the signatures its suites load (Beluga-W\'s .lf, brought in as .elf)');
}

// ── 2. ⛔ a bundled record never says Failed ──────────────────────────────────
{
  const shown = written.records.filter((r) => r.verdict);
  expect(shown.length >= 20 && shown.every((r) => r.verdict.level === 'checked' || r.verdict.level === 'types'),
    `a record shows Checked or Types only (${shown.length} with a verdict)`);
  for (const r of written.records) {
    const v = verdicts[r.id];
    expect(v, `${r.id}: the census reached a verdict on it (npm run library:census)`);
    if (v.level === 'failed') expect(!r.verdict, `${r.id}: its census failed, so it shows no verdict at all`);
    else expect(r.verdict && r.verdict.level === v.level, `${r.id}: it shows the census's level`);
  }
  expect(written.records.find((r) => r.id === 'arith').verdict.level === 'checked', 'Peano arithmetic is Checked: every function declares its totality');
  // Every record has one (Dean, 13 November): what Beluga-W's own test never loads is left out (catalog.json leaveOut).
  const without = written.records.filter((r) => !r.verdict).map((r) => r.id);
  expect(!without.length, `every bundled record has a verdict (none without: ${without.join(', ') || 'none'})`);
}

// ── 3. what the surfaces read ────────────────────────────────────────────────
const data = shapeRecords(written);
{
  expect(data.fundamentals.length === 8 && data.fundamentals[0].id === 'literate-beluga', 'the shelf, in order');
  expect(data.records.length === written.records.length && data.fundamentals.every((f) => data.records.includes(f)),
    'Everything is every record, the Fundamentals too, so a search or a tag never misses one');
  expect(shapeRecords(null).records.length === 0 && shapeRecords({ records: [{ id: 'x' }] }).records.length === 0, 'nothing, or a record without a title, shows nothing');

  const by = (id) => data.byId.get(id);
  expect(whoShort(by('arith')) === '' && whoShort(by('bigstep-deterministic')) === 'Andrew Cave', 'one author by name, none by nothing');
  expect(whoShort(by('higher-order')) === 'Cave and Pientka' && whoShort(by('classical-processes')) === 'Sano et al.', 'two by surname, more as "et al."');
  expect(whoLong(by('classical-processes')) === 'Chuta Sano, Ryan Kavanagh and Brigitte Pientka', 'in full on its page');
  expect(whoShort({ handles: ['dean', 'ana'], authors: [] }) === '@dean' && whoLong({ handles: ['dean', 'ana'] }) === '@dean and @ana',
    'a published record by its people\'s handles');
  expect(filesWords(1) === '1 file' && filesWords(12) === '12 files' && linesWords(3352) === '3,352 lines' && linesWords(1) === '1 line', 'sizes in words');

  const found = searchRecords(data.records, 'normal2exp');
  expect(found.length === 1 && found[0].record.id === 'polylam' && found[0].hit && found[0].hit.name === 'normal2exp' && found[0].hit.path === 'normal.bel',
    'a theorem\'s name finds its record, and says where');
  const norm = searchRecords(data.records, 'normalization');
  expect(norm.length >= 4 && norm[0].record.title.toLowerCase().includes('normalization') && norm.every((x) => !x.hit),
    'a word in the title ranks first; a record found by its words shows no file');
  expect(searchRecords(data.records, 'cut sequent').map((x) => x.record.id).join() === 'cut-elim', 'every word must be found');
  expect(searchRecords(data.records, 'pientka').length >= 8 && searchRecords(data.records, 'oopsla').length === 1, 'people and sources are searched');
  expect(searchRecords(data.records, 'lambda').length === searchRecords(data.records, 'λ').length && searchRecords(data.records, 'lambda').length > 3,
    '"lambda" finds λ, and λ finds "lambda"');
  expect(searchRecords(data.records, '').length === data.records.length && searchRecords(data.records, 'zzzqqq').length === 0, 'nothing typed is everything; nonsense is nothing');
  expect(fold('Löf É') === 'lof e' && queryWords('  Weak  HEAD ').join(',') === 'weak,head', 'case and accents are folded');

  const runs = markRuns('Weak head normalization', ['normal']);
  expect(runs.length === 3 && runs[1].text === 'normal' && runs[1].mark && !runs[0].mark && runs.map((r) => r.text).join('') === 'Weak head normalization',
    'the match is marked, the text kept');
  expect(markRuns('Church–Rosser', []).length === 1 && markRuns('', ['x']).length === 0, 'no words, one plain run');

  const titled = sortRecords(data.records, 'title').map((r) => r.title);
  expect(titled.indexOf('The harmony lemma for the π-calculus') > titled.indexOf('Free variables') && titled.indexOf('The harmony lemma for the π-calculus') < titled.indexOf('Hilbert and natural deduction'),
    'A to Z ignores a leading article');
  const pub = { id: 'AbCdEfGhIjKlMnOpQrStUv', title: 'New', published: true, at: 5, files: [] };
  expect(sortRecords([data.records[0], pub], 'added')[0] === pub, 'recently added: a published record before the bundled ones');
  const tags = tagCounts(data.records);
  expect(tags[0].count >= tags[1].count && tags.some((t) => t.tag === 'logic'), 'tags, the most used first');
  expect(withTag(data.records, 'logic').every((r) => r.tags.includes('logic')) && withTag(data.records, null).length === data.records.length, 'a tag narrows; none does not');
  expect(fileUrl(by('poplmark-reloaded-sums'), 'sn_def.bel') === '/library/data/examples/poplmark-reloaded%2B/sn_def.bel',
    'a file\'s address, every part encoded');
}

// ── 4. loading, and the files of a record ────────────────────────────────────
{
  forgetRecords();
  let asked = 0;
  const fake = (url) => {
    asked += 1;
    if (url === '/library/records.json') return Promise.resolve({ ok: true, json: () => Promise.resolve(written) });
    return Promise.resolve({ ok: true, text: () => Promise.resolve('text of ' + url + '\r\n') });
  };
  expect(loadedRecords() === null, 'nothing is known before it arrives');
  const [a, b] = await Promise.all([loadRecords(fake), loadRecords(fake)]);
  expect(a === b && asked === 1 && loadedRecords() === a, 'the records are asked for once a page');
  const entries = await recordEntries(a.byId.get('fol'), fake);
  expect(entries.length === a.byId.get('fol').files.length && entries.every((e) => !e.text.includes('\r')), 'a record\'s files as a project holds them');
  const someOf = a.byId.get('fol').files.slice(0, 1).map((f) => f.path);
  const some = await recordEntries(a.byId.get('fol'), fake, someOf);
  expect(some.length === 1 && some[0].name === someOf[0], 'one file of a record is fetched on its own (a file added by itself)');
  const pubEntries = await recordEntries({ published: true, files: [{ path: 'a.bel', text: 'x' }] }, fake);
  expect(pubEntries[0].text === 'x', 'a published record carries its texts');
  forgetRecords();
  let failedOnce = false;
  try { await loadRecords(() => Promise.resolve({ ok: false, status: 500 })); } catch (_) { failedOnce = true; }
  expect(failedOnce && loadedRecords() === null, 'a failed load is not kept: the next asks again');
  forgetRecords();
}

// ── 5. drawing, adding, addresses ────────────────────────────────────────────
{
  expect(expandWith(ALIAS_PAIRS, '[g |- tm A] -> B => C') === '[g ⊢ tm A] → B ⇒ C', 'a record\'s code is spelled as the editor spells it');
  expect(readsAsBeluga('a.bel') && readsAsBeluga('b.elf') && !readsAsBeluga('t.cfg'), 'Beluga and its signatures are highlighted; a suite is shown as it is');
  expect(runsByLine([{ text: 'a\nb', cls: 'x' }, { text: '\n', cls: '' }]).length === 3, 'runs split at line ends');
  expect(addedPaths({ id: 'arith' }, ['arith.bel']).join() === 'arith.bel', 'one file is added at the top level');
  expect(addedPaths({ id: 'logrel' }, ['a.bel', 'b/c.bel']).join() === 'logrel/a.bel,logrel/b/c.bel', 'more go in a folder named after the record');
  // A file or a folder on its own (docs/LIBRARY.md §5): a file by its name, a folder by its name with what is inside.
  expect(dirOf('a/b/c.bel') === 'a/b' && dirOf('c.bel') === '', 'the folder a path is in');
  expect(rebase('src/nd.elf', 'src', '') === 'nd.elf', 'a file added at the top level keeps only its name');
  expect(rebase('src/nd.elf', 'src', 'mine') === 'mine/nd.elf', 'and in the open file\'s folder, goes there');
  expect(rebase('a/src/nd.elf', 'a', '') === 'src/nd.elf', 'a folder added keeps its own name');
  expect(rebase('a/src/nd.elf', 'a/src', '') === 'nd.elf', 'a copy of a folder is what is inside it');
  expect(rebase('nd.elf', '', 'x') === 'x/nd.elf', 'from the top of a record');
  const t = treeOf([{ path: 'z.bel' }, { path: 'sub/b.bel' }, { path: 'a/c.bel' }, { path: 'sub/deep/d.bel' }, { path: 'y.cfg' }]);
  expect(t.dirs.map((d) => d.name).join() === 'a,sub' && t.files.map((f) => f.path).join() === 'z.bel,y.cfg',
    'the tree: folders by name, then the files in the record\'s own order');
  expect(t.dirs[1].dirs[0].path === 'sub/deep' && pathsUnder(t.dirs[1]).join() === 'sub/b.bel,sub/deep/d.bel', 'a folder holds what is under it, at any depth');
  // Adding says so (the panel does not go to what was added: Dean, 13 November).
  expect(addedWords(['arith.bel']) === 'Added arith.bel to this project.', 'a record of one file: its name');
  expect(addedWords(['fol/a.bel', 'fol/b.elf'], { what: 'Hilbert and natural deduction' }) === 'Added Hilbert and natural deduction to this project, in fol/.', 'a record of several: its title, and the folder');
  expect(addedWords(['mine/nd.elf'], { into: 'mine' }) === 'Added nd.elf to mine/.', 'a file beside the open one: that folder');
  expect(addedWords(['x/iscan.bel'], { suite: 'x/test.cfg' }) === 'Added iscan.bel to x/test.cfg.', 'into a suite: the suite');
  expect(addedWords(['mine/cls (2)/a.bel', 'mine/cls (2)/b.bel'], { kind: 'folder', into: 'mine' }) === 'Added cls (2)/ to mine/.', 'a folder: its name as it went in (renamed, if it was)');
  expect(addedWords([]) === '' && madeBy({ create: [{ name: 'a' }], replace: [{ name: 'b' }], replaceFolder: [{ entries: [{ name: 'c/d' }] }] }).join() === 'a,b,c/d',
    'nothing added, nothing said; and what was added counts what replaced too');
  const proj = [{ name: 'a.bel' }, { name: 'x/x.cfg' }, { name: 'x/y.cfg' }, { name: 'top.cfg' }, { name: 'x/u.bel' }];
  const suites = activeSuites(proj, (d) => (d === 'x' ? ['x/y.cfg', 'x/gone.cfg'] : d === '' ? ['top.cfg'] : []));
  expect(suites.map((sv) => sv.label).join() === 'top.cfg,x/y.cfg' && suites[1].dir === 'x',
    'a file can be added to each folder\'s active suites, and only to suites the project has');
  for (const p of ['/library', '/library/', '/library/logrel', '/library/AbCdEfGhIjKlMnOpQrStUv']) expect(LIBRARY_PATH.test(p), `the Worker answers ${p} with home`);
  for (const p of ['/library/records.json', '/library/data', '/library/data/', '/library/data/examples/arith/arith.bel', '/libraryx', '/library/a/b']) {
    expect(!LIBRARY_PATH.test(p), `and leaves ${p} to the files`);
  }
  const wr = JSON.parse(fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''));
  expect(wr.assets.run_worker_first.includes('/library') && !wr.assets.run_worker_first.includes('/library/*'),
    'the Worker sees /library first (the folder of the same name would answer it), never the files under it');
}

// ── A listing found by tag and by author (plan 06 m6) ───────────────────────
{
  const pub = publishedRecord({ id: 'AbCdEfGhIjKlMnOpQrStUv', title: 'Predecessor', summary: 'Total.', tags: ['arithmetic', 'examples'],
    handles: ['dean-b', 'mia'], verdict: { level: 'checked', label: 'Checked' }, version: 1, at: 5, files: [{ path: 'a.bel' }] });
  const all = [pub, ...data.records];
  expect(searchRecords(all, '@dean-b').map((x) => x.record.id).join() === pub.id, 'a handle with its @ finds what they published, and nothing else');
  expect(searchRecords(all, 'mia')[0].record.id === pub.id, 'every person on it, not only the owner');
  expect(withTag(all, 'examples').some((r) => r.id === pub.id) && tagCounts(all).some((t) => t.tag === 'examples'), 'its tags are among the Library’s, and narrow to it');
  expect(JSON.stringify(peopleOf(pub)) === '[{"label":"@dean-b","query":"@dean-b"},{"label":"@mia","query":"@mia"}]'
    && peopleOf(data.byId.get('classical-processes')).map((x) => x.query).join() === 'Chuta Sano,Ryan Kavanagh,Brigitte Pientka',
    'each person on a record’s page searches for their work');
  expect(searchRecords(data.records, 'Pientka').length >= 10, `an author's name finds their records (${searchRecords(data.records, 'Pientka').length})`);
  expect(queryWords('@@x y') .join() === 'x,y', 'an @ is not a word');
}

// ── What a record's page says Beluga checked (docs/LIBRARY.md §4) ──────────
{
  // The words are verdict.mjs's: the kinds are read from them, so a change there must show here.
  const vsrc = fs.readFileSync(path.join(ROOT, 'js', 'verify', 'verdict.mjs'), 'utf8');
  const said = (re) => { const m = re.exec(vsrc); return m ? m[1].replace(/\$\{t\.name\}/g, 'f').replace(/\$\{holeWords\(item\.holes\)\}/g, '2 holes open') : ''; };
  const noTotal = said(/r\(`(\$\{t\.name\} has no totality declaration[^`]*)`\)/);
  const trusted = said(/r\(`(\$\{t\.name\} is trusted[^`]*)`\)/);
  const holes = said(/r\(`(\$\{t\.name\} has \$\{holeWords\(item\.holes\)\}\.)`\)/);
  expect(noTotal && trusted && holes, 'verdict.mjs still says the three things about a function');
  expect(reasonKind({ theorem: 'f', words: noTotal }) === 'total' && reasonKind({ theorem: 'f', words: trusted }) === 'trust'
    && reasonKind({ theorem: 'f', words: holes }) === 'holes:2' && reasonKind({ theorem: null, words: 'x' }) === null,
    'each is read as its kind; a reason about no function is a note');
  const c = checksOf(10, [
    { file: 'a.bel', line: 3, theorem: 'f', words: noTotal },
    { file: 'a.bel', line: 3, theorem: 'f', words: holes },
    { file: 'b.bel', line: 9, theorem: 'g', words: trusted },
    { file: 't.cfg', line: null, theorem: null, words: 'With coverage checked everywhere, Beluga refuses it: File "b.bel", line 12, characters 2-7: Pattern matching failed' },
  ]);
  expect(JSON.stringify(c.unchecked) === '[["a.bel",3,"f","holes:2"],["b.bel",9,"g","trust"]]', 'a function is listed once, a hole saying more than a missing declaration');
  expect(JSON.stringify(c.notes) === '[["b.bel",12,"Not every case is covered"]]', 'coverage refused is said plainly, where Beluga said');
  expect(JSON.stringify(noteOf({ file: 'x.cfg', words: 'With coverage checked everywhere, Beluga refuses it: Error: ###' })) === '["x.cfg",null,"Not every case is covered"]', 'and at its suite when Beluga said nowhere');
  expect(checksSentence(c, 'types') === 'Beluga checked termination for 8 of 10 functions.' && notesSentence(c) === 'With coverage checked, one place has cases not covered.',
    'the sentence counts what was checked, then the cases not covered');
  expect(checksSentence({ functions: 5, unchecked: [], notes: [] }, 'checked') === 'Beluga checked termination and coverage for all 5 functions.'
    && /no functions/.test(checksSentence({ functions: 0, unchecked: [], notes: [] }, 'checked')), 'a Checked record says all, and one with no functions says so');
  expect(whyWords('total') === 'No totality declaration' && whyWords('holes:1') === '1 hole open', 'a row says why in a few words');
  const built = buildRecords();
  for (const r of built.records) {
    if (!r.verdict) {
      expect(!r.checks, `${r.id}: no verdict, nothing said about what was checked`);
      continue;
    }
    expect(r.checks && r.checks.functions >= r.checks.unchecked.length, `${r.id}: counts its functions (${r.checks && r.checks.functions}) and lists no more than that unchecked`);
    if (r.verdict.level === 'checked') expect(!r.checks.unchecked.length && !r.checks.notes.length, `${r.id}: Checked, nothing listed as unchecked`);
    else expect(r.checks.unchecked.length + r.checks.notes.length > 0, `${r.id}: Types only, and the page says what was not checked`);
    for (const [file] of r.checks.unchecked) expect(r.files.some((f) => f.path === file), `${r.id}: ${file} is one of its files, so its row opens it`);
  }
}

console.log(`OK library records (${n} checks: the catalogue, the files and records.json agree; no bundled record says Failed; search, words, order; loading once; adding and the addresses)`);
