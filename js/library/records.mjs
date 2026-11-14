/**
 * The Library's records (docs/LIBRARY.md): what every surface of it reads, the
 * Library page, a record's page, and the editor's panel and window. Pure: no
 * DOM, no storage.
 *
 * A record is one thing to find and open: a bundled folder of the library
 * (library/records.json, built by library/refresh-records.mjs), or a project
 * someone published (docs/MARKETPLACE.md §3). Both have the same shape here:
 *
 *   { id, title, summary, tags, authors, handles?, source?, lines, verdict?,
 *     files: [{ path, lines, items: [[name, line]] }], open?, published? }
 *
 * `authors` are names as the files give them; a published record has `handles`
 * (GitHub, the owner first) instead.
 */

const g = typeof window !== 'undefined' ? window : globalThis;

/** Where the bundled records are, from any page (library.html is served at /library/ID). */
export const RECORDS_URL = '/library/records.json';

/** Where a bundled record's file is. */
export function fileUrl(record, path) {
  return '/library/data/' + record.folder.split('/').map(encodeURIComponent).join('/') + '/'
    + String(path).split('/').map(encodeURIComponent).join('/');
}

/**
 * The bundled records: { fundamentals: [record], records: [record], byId }.
 * `fundamentals` in their order; `records` every record, fundamentals too, so a
 * search or a tag never misses one.
 */
export function shapeRecords(data) {
  const records = (data && Array.isArray(data.records) ? data.records : []).filter((r) => r && r.id && r.title);
  const byId = new Map(records.map((r) => [r.id, r]));
  const fundamentals = (data && data.fundamentals || []).map((id) => byId.get(id)).filter(Boolean);
  return { fundamentals, records, byId };
}

let loading = null;
let loaded = null;
/** Fetch the bundled records once per page. */
export function loadRecords(doFetch = (...a) => g.fetch(...a)) {
  if (!loading) {
    loading = Promise.resolve(doFetch(RECORDS_URL))
      .then((res) => {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then((data) => {
        loaded = shapeRecords(data);
        return loaded;
      })
      .catch((err) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}

/** The records, when they have arrived (for what must answer at once: the palette); else null. */
export function loadedRecords() {
  return loaded;
}

/** For tests: forget the fetched records. */
export function forgetRecords() {
  loading = null;
  loaded = null;
  published = null;
  publishedLoading = null;
}

const texts = new Map();
/** A bundled record's file, fetched once per page. */
export function fetchFile(record, path, doFetch = (...a) => g.fetch(...a)) {
  if (record.published) {
    const f = (record.files || []).find((x) => x.path === path);
    return Promise.resolve(f && typeof f.text === 'string' ? f.text : '');
  }
  const url = fileUrl(record, path);
  if (!texts.has(url)) {
    texts.set(url, Promise.resolve(doFetch(url)).then((res) => {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then((t) => t.replace(/\r\n?/g, '\n')).catch((err) => {
      texts.delete(url);
      throw err;
    }));
  }
  return texts.get(url);
}

// ── Published projects (docs/LIBRARY.md §6) ─────────────────────────────

/** Where the server lists the published projects, and reads one. */
export const LIBRARY_API = '/api/library';

function countLines(text) {
  if (typeof text !== 'string' || !text) return 0;
  const n = text.split('\n').length;
  return text.endsWith('\n') ? n - 1 : n;
}

/** A listed project as a record: the server's entry (protocol.mjs `libraryEntry`) in a bundled record's shape. */
export function publishedRecord(e) {
  if (!e || !e.id || !e.title || !Array.isArray(e.files)) return null;
  const listed = e.verdict && (e.verdict.level === 'checked' || e.verdict.level === 'types');
  const files = e.files.map((f) => {
    const out = { path: f.path, lines: countLines(f.text), items: [] };
    if (typeof f.text === 'string') out.text = f.text.replace(/\r\n?/g, '\n');
    return out;
  });
  const record = {
    id: e.id, title: e.title, summary: e.summary || '', tags: Array.isArray(e.tags) ? e.tags.slice() : [],
    authors: [], handles: Array.isArray(e.handles) ? e.handles.filter(Boolean) : [],
    lines: files.reduce((n, f) => n + f.lines, 0),
    files, published: true, at: Number(e.at) || 0, version: e.version,
  };
  if (listed) record.verdict = { level: e.verdict.level, label: e.verdict.label };
  // One listing read carries what Beluga did not check; its page counts the functions (docs/LIBRARY.md §4).
  if (listed && Array.isArray(e.verdict.reasons)) record.reasons = e.verdict.reasons;
  if (e.suites && typeof e.suites === 'object') record.suites = e.suites;
  return record;
}

/** The records with the published ones among them: Everything holds both; the Fundamentals are the catalogue's. */
export function withPublished(data, list) {
  const pub = (list || []).filter((r) => r && !data.byId.has(r.id));
  if (!pub.length) return data;
  const records = pub.concat(data.records);
  return { fundamentals: data.fundamentals, records, byId: new Map(records.map((r) => [r.id, r])) };
}

let published = null;
let publishedLoading = null;
/**
 * The published projects, fetched once a page ([] where no server answers, or
 * on any trouble: the bundled records are the Library still).
 */
export function loadPublished(doFetch = (...a) => g.fetch(...a)) {
  if (!publishedLoading) {
    publishedLoading = Promise.resolve()
      .then(() => doFetch(LIBRARY_API, { cache: 'no-store', credentials: 'omit' }))
      .then((res) => (res && res.ok ? res.json() : []))
      .then((list) => {
        published = (Array.isArray(list) ? list : []).map(publishedRecord).filter(Boolean);
        return published;
      }, () => {
        publishedLoading = null;
        return [];
      });
  }
  return publishedLoading;
}

/** The records as the page has them now: the bundled ones, and the published once they have come. */
export function libraryData(bundled) {
  return published ? withPublished(bundled, published) : bundled;
}

/**
 * One published project with its files: { record } or { why: 'gone' | 'too-large' | 'network' }.
 */
export async function fetchListing(id, doFetch = (...a) => g.fetch(...a)) {
  let res;
  try {
    res = await doFetch(LIBRARY_API + '/' + encodeURIComponent(id), { cache: 'no-store', credentials: 'omit' });
  } catch (_) {
    return { why: 'network' };
  }
  if (res.status === 404) return { why: 'gone' };
  if (res.status === 413) return { why: 'too-large' };
  if (res.status !== 200) return { why: 'network' };
  try {
    const record = publishedRecord(await res.json());
    return record ? { record } : { why: 'network' };
  } catch (_) {
    return { why: 'network' };
  }
}

/**
 * Run `fn` once the page knows a server answers (the account's first answer,
 * js/account/account.mjs): a static server has no /api, and asking it would
 * only log a failure.
 */
export function whenServer(fn) {
  const A = g.Account;
  if (A && typeof A.available === 'function' && A.available()) {
    fn();
    return;
  }
  if (typeof g.addEventListener !== 'function') return;
  g.addEventListener('beljar:account', () => {
    const B = g.Account;
    if (B && typeof B.available === 'function' && B.available()) fn();
  }, { once: true });
}

/** Every file of a record, as a new project would hold them: [{ name, text }]. */
export async function recordEntries(record, doFetch, only) {
  let r = record;
  // A published record from the list names its files without their texts: its listing has them.
  if (r.published && !(r.files || []).every((f) => typeof f.text === 'string')) {
    const got = await fetchListing(r.id, doFetch);
    if (!got.record) throw new Error(got.why);
    r = got.record;
  }
  const wanted = only ? new Set(only) : null;
  const files = (r.files || []).filter((f) => !wanted || wanted.has(f.path));
  return Promise.all(files.map(async (f) => ({ name: f.path, text: await fetchFile(r, f.path, doFetch) })));
}

/**
 * A path of a record moved: `from` (a folder of the record, '' for its top)
 * taken off its front and `into` (a folder of a project, '' for its top) put
 * on. A file added on its own keeps its name (from = its folder); a folder
 * keeps its own name (from = the folder it is in); a copy of a folder is what
 * is inside it (from = the folder).
 */
export function rebase(path, from, into) {
  const rest = from && path.startsWith(from + '/') ? path.slice(from.length + 1) : path;
  return into ? into + '/' + rest : rest;
}

/** The folder a path is in ('' at the top). */
export function dirOf(path) {
  const i = String(path || '').lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i);
}

/** The file a record opens on: the one it names, else its first Beluga file, else its first. */
export function openingFile(record) {
  const files = record.files || [];
  if (record.open && files.some((f) => f.path === record.open)) return record.open;
  const bel = files.find((f) => /\.bel$/i.test(f.path));
  return (bel || files[0] || {}).path || null;
}

// ── Words ───────────────────────────────────────────────────────────────

function surname(name) {
  const parts = String(name).trim().split(/\s+/);
  return parts[parts.length - 1];
}

function andList(xs) {
  if (xs.length <= 1) return xs.join('');
  return xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
}

/**
 * Who, in a row's narrow column: one author by name, two by surname, more as
 * the first surname "et al."; a published record by its owner's handle. Empty
 * when the files name no one (a source alone is not a person).
 */
export function whoShort(record) {
  if (record.handles && record.handles.length) return '@' + record.handles[0];
  const a = record.authors || [];
  if (!a.length) return '';
  if (a.length === 1) return a[0];
  if (a.length === 2) return surname(a[0]) + ' and ' + surname(a[1]);
  return surname(a[0]) + ' et al.';
}

/** Who, in full, on a record's page: "Chuta Sano, Ryan Kavanagh and Brigitte Pientka". */
export function whoLong(record) {
  if (record.handles && record.handles.length) return andList(record.handles.map((h) => '@' + h));
  return andList(record.authors || []);
}

/** "12 files" */
export function filesWords(n) {
  return n === 1 ? '1 file' : n + ' files';
}

/** "3,352 lines" */
export function linesWords(n) {
  return Number(n || 0).toLocaleString('en-US') + (n === 1 ? ' line' : ' lines');
}

// ── Tags and order ──────────────────────────────────────────────────────

/** Every tag in use, the most used first, then A to Z: [{ tag, count }]. */
export function tagCounts(records) {
  const n = new Map();
  for (const r of records) for (const t of r.tags || []) n.set(t, (n.get(t) || 0) + 1);
  return [...n].map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'en', { sensitivity: 'base' }));
}

export function withTag(records, tag) {
  return tag ? records.filter((r) => (r.tags || []).includes(tag)) : records;
}

/** The orders "Everything" can be in. */
export const SORTS = Object.freeze([
  { id: 'added', label: 'Recently added' },
  { id: 'title', label: 'Title' },
]);

function titleKey(t) {
  return String(t || '').replace(/^(the|a|an)\s+/i, '');
}

/**
 * Recently added: published records newest first, then the bundled ones in
 * the catalogue's order. Title: A to Z, ignoring a leading article.
 */
export function sortRecords(records, how) {
  const list = records.slice();
  if (how === 'title') {
    return list.sort((a, b) => titleKey(a.title).localeCompare(titleKey(b.title), 'en', { sensitivity: 'base' }));
  }
  const at = (r) => (r.published ? Number(r.at || 0) : -1);
  return list.map((r, i) => ({ r, i })).sort((a, b) => at(b.r) - at(a.r) || a.i - b.i).map((x) => x.r);
}

// ── Search ──────────────────────────────────────────────────────────────

/** The words of a query, folded as the text they are matched against. */
export function queryWords(q) {
  // `@dean-b` finds what dean-b published: the handle is matched without its @.
  return fold(q).split(/\s+/).map((w) => w.replace(/^@+/, '')).filter(Boolean);
}

/** The people of a record, each as a search finds them: [{ label, query }]. */
export function peopleOf(record) {
  if (record.handles && record.handles.length) return record.handles.map((h) => ({ label: '@' + h, query: '@' + h }));
  return (record.authors || []).map((a) => ({ label: a, query: a }));
}

/** Case and accents folded, and λ read as "lambda" both ways, so either finds the other. */
export function fold(s) {
  return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function foldedHas(text, w) {
  const t = fold(text);
  if (t.includes(w)) return true;
  if (w === 'lambda') return t.includes('λ');
  if (w === 'λ') return t.includes('lambda');
  return false;
}

/**
 * Search the records for `q`: every word must be found in the record, in its
 * title, summary, tags, people, source, file names or theorem names. Ranked by
 * where the words were found (the title first). A record found only by what
 * is inside it says where: `hit` { path, name, line }, its first theorem whose
 * name has a word, else its first file whose name has one.
 *
 *   [{ record, hit }]
 */
export function searchRecords(records, q) {
  const words = queryWords(q);
  if (!words.length) return records.map((record) => ({ record, hit: null }));
  const out = [];
  records.forEach((record, order) => {
    const people = (record.authors || []).concat(record.handles || []).join(' ');
    const fields = {
      title: record.title,
      tags: (record.tags || []).join(' '),
      people,
      source: record.source || '',
      summary: record.summary || '',
    };
    let score = 0;
    let insideOnly = true;
    let hit = null;
    for (const w of words) {
      let found = false;
      if (foldedHas(fields.title, w)) { score += 8; found = true; }
      if (foldedHas(fields.tags, w)) { score += 4; found = true; }
      if (foldedHas(fields.people, w) || foldedHas(fields.source, w)) { score += 3; found = true; }
      if (foldedHas(fields.summary, w)) { score += 2; found = true; }
      if (found) insideOnly = false;
      for (const f of record.files || []) {
        const item = (f.items || []).find(([name]) => foldedHas(name, w));
        if (item) {
          if (!hit || hit.name == null) hit = { path: f.path, name: item[0], line: item[1] };
          score += 1;
          found = true;
          break;
        }
        if (foldedHas(f.path, w)) {
          if (!hit) hit = { path: f.path, name: null, line: null };
          score += 1;
          found = true;
          break;
        }
      }
      if (!found) return;
    }
    out.push({ record, hit: insideOnly ? hit : null, score, order });
  });
  return out.sort((a, b) => b.score - a.score || a.order - b.order).map(({ record, hit }) => ({ record, hit }));
}

/**
 * `text` as runs, each marked when it is a match for one of the words:
 * [{ text, mark }]. Matching is folded (case, accents); the runs are the
 * original text.
 */
export function markRuns(text, words) {
  const src = String(text || '');
  if (!words || !words.length || !src) return src ? [{ text: src, mark: false }] : [];
  const folded = fold(src);
  // NFKD can change lengths; mark only when it did not (true of nearly all text here).
  if (folded.length !== src.length) return [{ text: src, mark: false }];
  const on = new Array(src.length).fill(false);
  for (const w of words) {
    if (!w) continue;
    for (let at = folded.indexOf(w); at !== -1; at = folded.indexOf(w, at + 1)) {
      for (let i = at; i < at + w.length; i++) on[i] = true;
    }
  }
  const runs = [];
  for (let i = 0; i < src.length;) {
    let j = i;
    while (j < src.length && on[j] === on[i]) j++;
    runs.push({ text: src.slice(i, j), mark: on[i] });
    i = j;
  }
  return runs;
}

export const LibraryRecords = {
  RECORDS_URL, LIBRARY_API, SORTS, fileUrl, shapeRecords, loadRecords, loadedRecords, fetchFile,
  publishedRecord, withPublished, loadPublished, libraryData, fetchListing, whenServer, recordEntries, rebase, dirOf, openingFile, peopleOf,
  whoShort, whoLong, filesWords, linesWords, tagCounts, withTag, sortRecords, searchRecords, markRuns, queryWords, fold,
};
