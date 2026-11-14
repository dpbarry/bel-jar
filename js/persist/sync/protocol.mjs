/**
 * What sync says to the server (docs/PERSIST.md §5), as data.
 *
 * A project VERSION is a manifest: the project's name, its files in the
 * user's order (id, path, content hash), its empty folders and its active
 * suites. File texts travel and are stored once per content hash. A manifest
 * is small, so comparing two of them is how sync knows what changed: no
 * clock is ever consulted.
 *
 * Pure: shared by the engine, the reference server and the tests.
 *
 * The transport a server implements (every method async; `pid` a project id):
 *   heads()                        [{ id, version, deleted }]  every project of the account
 *   heads({ settings: true })      { projects: [...as above], settings: version (0: none) }
 *        The same list, with where the account's settings are: an idle round is
 *        then ONE request (plan v6 c8). Without the option the answer is as it
 *        always was, for a page that has not reloaded since.
 *   head(pid)                      { version, deleted, manifest } | null
 *   blobs(pid, hashes)             { [hash]: text } for the ones it has
 *   missing(pid, hashes)           [hash] it does not have
 *   putBlobs(pid, { hash: text })  { ok } (every text is checked against its hash)
 *   commit(pid, { id, base, manifest, texts? })
 *        { ok: true, version } | { ok: false, head } | { ok: false, missing: [hash] }
 *        Moves the head only if it is still `base` (0: the project is new).
 *        A commit id seen before answers with the version it made, so a retry
 *        after a lost response can never commit twice.
 *        `texts` ({ hash: text }) travel with it: a push is ONE request. Each is
 *        checked against its hash and kept only if the manifest names it; the
 *        server answers `missing` with what it still lacks (texts it was not
 *        sent), and keeps the ones it took for the next try.
 *   remove(pid, { id, base })      { ok: true, version } | { ok: false, head }
 *   settings()                     { version, values } | null
 *   commitSettings({ id, base, values })   as commit
 *   versions(pid, { before?, limit? })
 *        [{ version, createdAt, deleted, name, files }]: the project's history,
 *        newest first, a page at a time (VERSIONS_PAGE, at most VERSIONS_MAX),
 *        each below `before` when given. `files` counts them. Version history.
 *   version(pid, n)                { version, createdAt, deleted, manifest } | null
 *        One version, whole. Its texts come from `blobs`: a text, once kept,
 *        is never removed while the account lasts.
 *   shares(pid)                    [{ id, version, createdAt, versionAt }]  the project's links (docs/PERSIST.md §5.12),
 *        the project link (version 0, which follows the head) first, then the version links, newest first
 *   share(pid, { version })        { ok: true, id, version, createdAt, versionAt } | { ok: false, error }
 *        `versionAt`: when the version a version link names was made (0 for the project link).
 *        A link anyone can read: version 0 the project as its head is, n that version.
 *        One link per kind: asking again answers the one there is, so a retry never makes two.
 *        error: 'not-found' (not in the cloud, or another account's), 'deleted', 'no-version', 'too-many'
 *   unshare(pid, id)               { ok: true }  the link is gone (or never was); another account's stays
 * Collaborators (docs/PERSIST.md §5.13): a member reads and writes a project as
 * its owner does, its texts in the OWNER's pool; only the owner manages people.
 * `heads()` lists the projects an account is on too, each with `owner` (the
 * owner's handle); a pending invitation to the account's handle becomes a
 * membership as heads are asked.
 *   members(pid)                   { owner, link, members: [{ handle, since }], invited: [{ handle, since }] } | null
 *        `link`: the invite link's id, to the owner only (null otherwise, or none made)
 *   invite(pid, handle)            { ok: true } | { ok: false, error }   the owner's only
 *        error: 'not-found', 'forbidden' (not the owner), 'too-many' (MEMBER_LIMIT), 'self', 'bad-handle'
 *        A handle never seen waits as an invitation; asking twice answers the one there is.
 *   uninvite(pid, handle)          { ok: true }  the owner removing someone or an invitation
 *   leave(pid)                     { ok: true }  a member removing themselves
 *   inviteLink(pid)                { ok: true, id } | { ok: false, error }  the owner's; one per project
 *   revokeInviteLink(pid)          { ok: true }
 *   join(id)                       { ok: true, pid } | { ok: false, error: 'not-found' | 'too-many' }
 *        Joining a project you own or are on answers its id.
 * Submissions (docs/MARKETPLACE.md §2): one version of a project sent to be
 * checked, by anyone on it; the verifier (server/verifier.mjs) posts the verdict.
 *   submit(pid, { version })       { ok: true, id, version, state } | { ok: false, error }
 *        version 0: the head as it is now. One per project and version: asking
 *        again answers the one there is. error: 'not-found', 'deleted', 'no-version'
 *   submissions(pid)               [{ id, version, state, createdAt, checkedAt, level, label, reasons }]
 *        newest first; `level` and the rest once `state` is 'done', null before.
 * Publishing (docs/MARKETPLACE.md §3): the owner publishes, and anyone on it sees how it stands.
 *   publish(pid, { title, summary, tags })   { ok: true, listing } | { ok: false, error }
 *        Keeps the words and sends the head, as it is now, to be checked (`submit`).
 *        error: 'not-found', 'forbidden' (not the owner), 'deleted', 'bad-title', 'bad-summary', 'bad-tags'
 *   unpublish(pid)                 { ok: true }  the listing is gone (the owner's only)
 *   listing(pid)                   listingView (below) | null
 * Notices the server makes (docs/MARKETPLACE.md §5): a verdict reaches everyone
 * on the project when the verifier posts it, signed in or not.
 *   notices()                      [noticeView]  the account's, newest first, up to NOTICE_LIMIT
 *   markNotices({ read, dismiss }) { ok: true }  ids read, ids dismissed (gone from every device);
 *        another account's ids, or ids never made, change nothing
 * Another account's project answers [] and null, as if it did not exist.
 * A transport that cannot reach the server throws; that is never an answer.
 *
 * And the one thing anyone may ask without an account (`readShare`, served
 * as GET /api/share/<id>): what a link shows, or null.
 *   { name, by, version, updatedAt, follows, files: [{ path, text }], folders, suites }
 * Only the one version the link names, and only the texts its manifest names.
 */

export const MANIFEST_VERSION = 1;

/**
 * Every method a transport has, in one list: the Worker answers these and no
 * other, and the HTTP transport speaks these. Two copies of it is how one side
 * learns a method the other never heard of.
 */
export const TRANSPORT_METHODS = Object.freeze(['heads', 'head', 'blobs', 'missing', 'putBlobs', 'commit', 'remove',
  'settings', 'commitSettings', 'versions', 'version', 'shares', 'share', 'unshare',
  'members', 'invite', 'uninvite', 'leave', 'inviteLink', 'revokeInviteLink', 'join', 'handOver',
  'submit', 'submissions', 'publish', 'unpublish', 'listing', 'notices', 'markNotices']);

/**
 * What one account may hold (plan v6 c10): projects that are not deleted, and
 * text stored, counted in one row per account. A commit that would make one
 * project too many is refused 'quota-projects'; texts that would pass the
 * limit, 'quota-texts'. Far above what a class writes: a guard against a bug
 * that loops more than against a person.
 */
export const QUOTA = { projects: 1000, textBytes: 1024 * 1024 * 1024 };

/** Versions a history page holds, by default and at most. */
export const VERSIONS_PAGE = 50;
export const VERSIONS_MAX = 200;

/**
 * Links (docs/PERSIST.md §5.12): an address is 22 base64url characters, 128
 * random bits. At most SHARE_LIMIT on one project; a read carries at most
 * SHARE_BYTES of text.
 */
export const SHARE_ID = /^[A-Za-z0-9_-]{22}$/;
export const SHARE_LIMIT = 50;
export const SHARE_BYTES = 8 * 1024 * 1024;

/**
 * The verifier's queue (docs/MARKETPLACE.md §2): how long a claim holds a
 * submission before another claim may take it, how many claims may run out
 * before it is Failed, and how large a verdict may be.
 */
export const LEASE_MS = 10 * 60 * 1000;
export const MAX_ATTEMPTS = 3;
export const VERDICT_BYTES = 256 * 1024;
export const VERDICT_LEVELS = Object.freeze(['failed', 'types', 'checked']);

/** The verdict a verifier ran out of attempts on. */
export function stoppedVerdict(now) {
  return {
    level: 'failed', label: 'Failed', runtime: null, at: now, log: '',
    reasons: [{ file: null, line: null, theorem: null, words: 'The verifier stopped three times while checking it.' }],
  };
}

/**
 * A verdict as a verifier posts it, checked for shape and size: the verdict to
 * keep, or null. (js/verify/verdict.mjs makes them; nothing else is taken.)
 */
export function checkVerdict(v) {
  if (!v || typeof v !== 'object' || !VERDICT_LEVELS.includes(v.level) || typeof v.label !== 'string') return null;
  if (!Array.isArray(v.reasons) || v.reasons.length > 2000) return null;
  const reasons = [];
  for (const r of v.reasons) {
    if (!r || typeof r.words !== 'string') return null;
    reasons.push({
      file: typeof r.file === 'string' ? r.file : null,
      line: Number.isInteger(r.line) ? r.line : null,
      theorem: typeof r.theorem === 'string' ? r.theorem : null,
      words: r.words,
    });
  }
  const out = {
    level: v.level,
    label: v.label,
    reasons,
    runtime: v.runtime && typeof v.runtime === 'object' ? v.runtime : null,
    at: typeof v.at === 'number' ? v.at : 0,
    log: typeof v.log === 'string' ? v.log : '',
  };
  return new TextEncoder().encode(JSON.stringify(out)).length <= VERDICT_BYTES ? out : null;
}

/** A submission as `submissions` lists it, from what a server keeps. */
export function submissionView({ id, version, state, createdAt, checkedAt, verdict }) {
  const v = verdict || null;
  return {
    id, version, state, createdAt, checkedAt: checkedAt || null,
    level: v ? v.level : null, label: v ? v.label : null, reasons: v ? v.reasons : null,
  };
}

/** What a listing may say (docs/MARKETPLACE.md §3). */
export const LISTING = Object.freeze({ title: 80, summary: 280, tags: 5, tag: 24 });
/** The levels a version is listed at: verification is the gate. */
export const LISTED_LEVELS = Object.freeze(['types', 'checked']);

/**
 * A listing's words as the owner typed them: { title, summary, tags } or
 * { error }. Spaces folded; tags without case, each said once, in the order typed.
 */
export function normalizeListing(o) {
  const fold = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
  const title = fold(o && o.title);
  if (!title || title.length > LISTING.title) return { error: 'bad-title' };
  const summary = fold(o && o.summary);
  if (summary.length > LISTING.summary) return { error: 'bad-summary' };
  const raw = o && Array.isArray(o.tags) ? o.tags : [];
  const tags = [];
  for (const t of raw) {
    const tag = fold(t).toLowerCase();
    if (!tag) continue;
    if (tag.length > LISTING.tag) return { error: 'bad-tags' };
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > LISTING.tags) return { error: 'bad-tags' };
  return { title, summary, tags };
}

/**
 * How a listing stands, from its row and the project's submissions (newest
 * first, as `submissions` lists them): `shown` is the newest version with a
 * verdict that lists it, `latest` the newest version sent; 'listed' once there
 * is a `shown`, a 'draft' before.
 */
export function listingView(row, subs) {
  const shown = subs.find((x) => x.state === 'done' && LISTED_LEVELS.includes(x.level)) || null;
  const latest = subs[0] || null;
  const brief = (x) => x && { version: x.version, state: x.state, level: x.level, label: x.label, reasons: x.reasons, checkedAt: x.checkedAt };
  return {
    id: row.id, title: row.title, summary: row.summary, tags: row.tags,
    createdAt: row.createdAt, updatedAt: row.updatedAt,
    state: shown ? 'listed' : 'draft', shown: brief(shown), latest: brief(latest),
  };
}

/** Notices an account keeps, newest first; older ones go as new ones come (docs/MARKETPLACE.md §5). */
export const NOTICE_LIMIT = 100;

/**
 * What a verdict's notice holds: the facts the bell says it from, and nothing
 * else (the words are the page's, js/ui/remote-notices.mjs). `title` is the
 * listing's when the project is published; `reason`, the verdict's first.
 */
export function verdictFacts({ version, verdict, title }) {
  const first = (verdict && Array.isArray(verdict.reasons) ? verdict.reasons : []).find((r) => r && typeof r.words === 'string');
  return {
    kind: 'verdict',
    version: Number(version) || 0,
    level: verdict.level,
    label: verdict.label,
    title: typeof title === 'string' && title ? title : null,
    reason: first ? first.words.slice(0, 300) : null,
  };
}

/** A notice as `notices` lists it. */
export function noticeView({ id, project, facts, createdAt, readAt }) {
  return { id, project, ...facts, at: Number(createdAt) || 0, readAt: readAt ? Number(readAt) : null };
}

/** The ids a markNotices names, as strings: at most NOTICE_LIMIT of each. */
export function noticeIds(o, which) {
  const list = o && Array.isArray(o[which]) ? o[which] : [];
  return [...new Set(list.filter((x) => typeof x === 'string' && x.length > 0 && x.length <= 64))].slice(0, NOTICE_LIMIT);
}

/** How many listed projects the Library is sent at most, newest first (docs/LIBRARY.md §6). */
export const LIBRARY_LIMIT = 500;

/**
 * A listed project as the Library shows it, to anyone (docs/LIBRARY.md §6):
 * what its owner wrote, who is on it (GitHub handles, the owner first), the
 * verdict of the version it shows and that version's files. Null for a
 * listing with no listed version, or whose version is gone.
 *
 * Without `texts` (the list): each file's path. With them (one listing read):
 * each file's text too, its suites, and the verdict's reasons (what Beluga did
 * not check, which the record's page lists: docs/LIBRARY.md §4); null when a
 * text is missing.
 */
export function libraryEntry({ row, shown, handles, manifest }, texts) {
  if (!row || !shown || !manifest || !Array.isArray(manifest.files)) return null;
  const files = [];
  for (const f of manifest.files) {
    if (!texts) {
      files.push({ path: f.path });
      continue;
    }
    if (typeof texts[f.hash] !== 'string') return null;
    files.push({ path: f.path, text: texts[f.hash] });
  }
  const out = {
    id: row.id, title: row.title, summary: row.summary, tags: (row.tags || []).slice(),
    handles: (handles || []).filter(Boolean),
    verdict: { level: shown.level, label: shown.label },
    version: shown.version,
    at: Number(shown.checkedAt) || Number(row.createdAt) || 0,
    files,
  };
  if (texts) {
    out.suites = JSON.parse(JSON.stringify(manifest.suites || {}));
    out.verdict.reasons = (shown.reasons || []).map((r) => ({ file: r.file, line: r.line, theorem: r.theorem, words: r.words }));
  }
  return out;
}

/** People on one project, the owner included (docs/PERSIST.md §5.13): a bug cannot invite a school. */
export const MEMBER_LIMIT = 10;

/**
 * A GitHub handle as the server keeps it, or null: GitHub's rule (letters,
 * digits, single hyphens, at most 39), an `@` before it allowed, compared
 * without case (GitHub's handles are case-insensitive).
 */
export function normalizeHandle(handle) {
  const h = String(handle == null ? '' : handle).trim().replace(/^@/, '');
  return /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(h) ? h.toLowerCase() : null;
}

export function isShareId(id) {
  return typeof id === 'string' && SHARE_ID.test(id);
}

/** A new link's address: 16 random bytes, base64url, no padding. */
export function newShareId() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let bits = 0;
  let acc = 0;
  let out = '';
  for (const b of bytes) {
    acc = (acc << 8) | b;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += A[(acc >> bits) & 63];
    }
  }
  if (bits) out += A[(acc << (6 - bits)) & 63];
  return out;
}

/** The share a version number asks for: 0 (the head) or a version, else null. */
export function shareVersion(o) {
  const v = o && o.version != null ? o.version : 0;
  return Number.isInteger(v) && v >= 0 ? v : null;
}

/** Links in the order `shares` lists them: the project link, then versions newest first. */
export function shareOrder(a, b) {
  if (!a.version !== !b.version) return a.version ? 1 : -1;
  return b.version - a.version;
}

/**
 * What a link shows, from the version it names: the files in the manifest's
 * order with their texts (`texts`: hash → text). Null when a text is missing.
 */
export function shareView({ manifest, version, createdAt, follows, by }, texts) {
  const files = [];
  for (const f of manifest.files) {
    if (typeof texts[f.hash] !== 'string') return null;
    files.push({ path: f.path, text: texts[f.hash] });
  }
  return {
    name: manifest.name, by: by || null, version, updatedAt: Number(createdAt) || 0, follows: !!follows,
    files, folders: manifest.folders.slice(), suites: JSON.parse(JSON.stringify(manifest.suites || {})),
  };
}

/** The page size a `versions` call asked for, within bounds. */
export function versionsLimit(n) {
  return Number.isInteger(n) && n > 0 ? Math.min(n, VERSIONS_MAX) : VERSIONS_PAGE;
}

/** A history row: what Version history lists of one version. */
export function versionSummary(v, createdAt) {
  return {
    version: v.version,
    createdAt: Number(createdAt) || 0,
    deleted: !!v.deleted,
    name: v.deleted || !v.manifest ? null : v.manifest.name,
    files: v.deleted || !v.manifest ? 0 : v.manifest.files.length,
  };
}

/** JSON with every object's keys sorted: one spelling per value. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
}

const HASH = /^[0-9a-f]{64}$/;

export function isHash(h) {
  return typeof h === 'string' && HASH.test(h);
}

function hex(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

/**
 * SHA-256 of a text's UTF-8 bytes, as lowercase hex, at once: the same value
 * as `sha256`. For a page that is going: Web Crypto answers on a later turn,
 * and a tab being closed may not have one (engine.mjs `flush`).
 */
export function sha256Sync(text) {
  const bytes = new TextEncoder().encode(String(text));
  const n = bytes.length;
  const words = new Uint32Array((((n + 9 + 63) >> 6) << 4));
  for (let i = 0; i < n; i++) words[i >> 2] |= bytes[i] << (24 - (i & 3) * 8);
  words[n >> 2] |= 0x80 << (24 - (n & 3) * 8);
  words[words.length - 1] = n * 8;
  words[words.length - 2] = Math.floor(n / 0x20000000);
  const h = new Uint32Array(SHA_INIT);
  const w = new Uint32Array(64);
  for (let off = 0; off < words.length; off += 16) {
    for (let t = 0; t < 16; t++) w[t] = words[off + t];
    for (let t = 16; t < 64; t++) {
      const x = w[t - 15];
      const y = w[t - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (k + S1 + ((e & f) ^ (~e & g)) + SHA_K[t] + w[t]) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
  }
  let s = '';
  for (let i = 0; i < 8; i++) s += h[i].toString(16).padStart(8, '0');
  return s;
}

const SHA_INIT = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const SHA_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** SHA-256 of a text's UTF-8 bytes, as lowercase hex. */
export async function sha256(text) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) throw new Error('sync: Web Crypto is not available');
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return hex(new Uint8Array(digest));
}

export function emptyManifest() {
  return { v: MANIFEST_VERSION, name: '', createdAt: 0, files: [], folders: [], suites: {} };
}

function stringList(raw) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  for (const x of raw) {
    if (typeof x === 'string' && x && !out.includes(x)) out.push(x);
  }
  return out;
}

/**
 * A manifest the engine may trust, or null. Anything malformed is refused
 * whole, never repaired: a manifest that lost a file in repair would read
 * as that file having been deleted.
 */
export function normalizeManifest(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== MANIFEST_VERSION || !Array.isArray(raw.files)) return null;
  if (typeof raw.name !== 'string') return null;
  const ids = new Set();
  const paths = new Set();
  const files = [];
  for (const f of raw.files) {
    if (!f || typeof f.id !== 'string' || !f.id || typeof f.path !== 'string' || !f.path || !isHash(f.hash)) return null;
    if (ids.has(f.id) || paths.has(f.path)) return null;
    ids.add(f.id);
    paths.add(f.path);
    files.push({ id: f.id, path: f.path, hash: f.hash });
  }
  const suites = {};
  if (raw.suites && typeof raw.suites === 'object' && !Array.isArray(raw.suites)) {
    for (const dir of Object.keys(raw.suites).sort()) {
      const list = stringList(raw.suites[dir]);
      if (list.length) suites[dir] = list;
    }
  }
  return {
    v: MANIFEST_VERSION,
    name: raw.name,
    createdAt: typeof raw.createdAt === 'number' && raw.createdAt > 0 ? raw.createdAt : 0,
    files,
    folders: stringList(raw.folders).sort(),
    suites,
  };
}

/**
 * The manifest of a project as it stands locally. `hashes` maps each file id
 * to the hash of its text. Folders are sorted: their order means nothing, and
 * two devices listing them differently must not look like a change.
 */
export function manifestOf(meta, tree, hashes) {
  return normalizeManifest({
    v: MANIFEST_VERSION,
    name: meta.name,
    createdAt: meta.createdAt,
    files: tree.files.map((f) => ({ id: f.id, path: f.name, hash: hashes[f.id] })),
    folders: tree.folders,
    suites: tree.suites,
  });
}

export function sameManifest(a, b) {
  return canonicalJson(a) === canonicalJson(b);
}

/** file id → manifest entry */
export function filesById(manifest) {
  const m = new Map();
  for (const f of manifest.files) m.set(f.id, f);
  return m;
}
