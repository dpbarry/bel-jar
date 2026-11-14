/**
 * The sync protocol (js/persist/sync/protocol.mjs) on Cloudflare D1 and R2:
 * the server's rules exactly as the reference server keeps them
 * (js/persist/sync/memory-server.mjs, docs/PERSIST.md §5.7), and held to the
 * same tests (tests/_sync-protocol-suite.mjs).
 *
 * ⛔ A head moves in one D1 transaction or not at all: the UPDATE moves it
 * only if it is still `base`, and the version row goes in only if that
 * UPDATE changed a row. Two commits over one base cannot both land, and a
 * commit over any other base makes nothing. There is no read-then-write.
 *
 * ⛔ Every text is checked against its hash before it is stored, and a text
 * is indexed in D1 only after R2 holds it: the index never names a text R2
 * does not have, so a manifest that passed the `missing` check can be read.
 *
 * A commit may carry the texts it names (`texts`): a push is one request.
 * They are taken under the same rules as `putBlobs`, and only those the
 * manifest names; what is still missing after them is answered as `missing`.
 */
import {
  sha256, normalizeManifest, isHash, versionsLimit, QUOTA,
  SHARE_LIMIT, SHARE_BYTES, isShareId, newShareId, shareVersion, shareOrder, shareView,
  MEMBER_LIMIT, normalizeHandle, submissionView, normalizeListing, listingView, libraryEntry, LIBRARY_LIMIT,
  NOTICE_LIMIT, verdictFacts, noticeView, noticeIds,
} from '../js/persist/sync/protocol.mjs';

/**
 * A verdict reaches everyone on its project (docs/MARKETPLACE.md §5): one row
 * of `notices` each, the owner and the members, written when the verifier
 * posts it (server/verifier.mjs); each account keeps its newest NOTICE_LIMIT.
 * Nothing when the submission or its project is gone.
 */
export async function noticeVerdict(db, { submission, verdict, at, makeId = newShareId }) {
  const sub = await db.prepare('SELECT project, version FROM submissions WHERE id = ?').bind(submission).first();
  if (!sub) return 0;
  const p = await db.prepare('SELECT owner FROM projects WHERE id = ?').bind(sub.project).first();
  if (!p) return 0;
  const m = await db.prepare('SELECT account FROM members WHERE project = ?').bind(sub.project).all();
  const l = await db.prepare('SELECT title FROM listings WHERE project = ?').bind(sub.project).first();
  const facts = JSON.stringify(verdictFacts({ version: sub.version, verdict, title: l ? l.title : null }));
  const people = [...new Set([p.owner, ...m.results.map((r) => r.account)])];
  const stmts = [];
  for (const account of people) {
    stmts.push(db.prepare('INSERT INTO notices (id, account, project, facts, created_at, read_at) VALUES (?, ?, ?, ?, ?, NULL)')
      .bind(makeId(), account, sub.project, facts, at));
    stmts.push(db.prepare('DELETE FROM notices WHERE account = ? AND id NOT IN '
      + '(SELECT id FROM notices WHERE account = ? ORDER BY created_at DESC, id LIMIT ?)').bind(account, account, NOTICE_LIMIT));
  }
  await db.batch(stmts);
  return people.length;
}

// What one request may carry. Generous for proofs; small enough that no
// single request can make the Worker run long.
export const LIMITS = {
  hashes: 2000, // hashes named in one blobs / missing call
  textBytes: 4 * 1024 * 1024, // one file's text
  putTexts: 200, // texts in one putBlobs call
  manifestBytes: 1024 * 1024,
  settingsBytes: 256 * 1024,
  commitId: 128,
};

// D1 binds at most 100 parameters to a statement.
const IN_CHUNK = 90;

/** Where an account's texts are in R2: every key under it is one of its texts (deletion.mjs lists them). */
export const textPrefix = (account) => `t/${account}/`;
const textKey = (account, hash) => textPrefix(account) + hash;
const bytes = (s) => new TextEncoder().encode(s).length;

function validCommit(req) {
  return !!req && typeof req.id === 'string' && req.id.length > 0 && req.id.length <= LIMITS.commitId
    && Number.isInteger(req.base) && req.base >= 0;
}

/** A batch of texts as one request may carry them: null when any is malformed or over a limit. */
async function checkedTexts(raw, hash) {
  const entries = Object.entries(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {});
  if (entries.length > LIMITS.putTexts) return null;
  for (const [h, text] of entries) {
    if (!isHash(h) || typeof text !== 'string' || bytes(text) > LIMITS.textBytes || (await hash(text)) !== h) return null;
  }
  return entries;
}

/**
 * @param {{ db: D1Database, texts: R2Bucket, hash?: (text: string) => Promise<string>, now?: () => number, quota?: object,
 *   shareId?: () => string, shareBytes?: number, shareLimit?: number }} o
 */
export function createSyncStore(o) {
  const db = o.db;
  const r2 = o.texts;
  const hash = o.hash || sha256;
  const now = o.now || (() => Date.now());
  const quota = Object.assign({}, QUOTA, o.quota || {});
  const makeShareId = o.shareId || newShareId;
  const shareBytes = o.shareBytes || SHARE_BYTES;
  const shareLimit = o.shareLimit || SHARE_LIMIT;
  const memberLimit = o.memberLimit || MEMBER_LIMIT;

  async function handleOf(account) {
    const u = await db.prepare('SELECT handle FROM users WHERE id = ?').bind(account).first();
    return u ? u.handle : null;
  }

  async function accountOf(handle) {
    if (!handle) return null;
    const u = await db.prepare('SELECT id FROM users WHERE lower(handle) = ?').bind(handle).first();
    return u ? u.id : null;
  }

  /** People on a project, the owner included, and invitations still waiting. */
  async function headcount(pid) {
    const r = await db.prepare('SELECT (SELECT COUNT(*) FROM members WHERE project = ?) + (SELECT COUNT(*) FROM invites WHERE project = ?) AS n')
      .bind(pid, pid).first();
    return 1 + (r ? r.n : 0);
  }

  /** The account's counts (migration 0005): { projects, text_bytes }. */
  async function usageOf(account) {
    const u = await db.prepare('SELECT projects, text_bytes FROM usage WHERE account = ?').bind(account).first();
    return u || { projects: 0, text_bytes: 0 };
  }

  async function project(pid) {
    return db.prepare('SELECT owner, head FROM projects WHERE id = ?').bind(pid).first();
  }

  async function headOf(pid, head) {
    const v = await db.prepare('SELECT version, deleted, manifest, commit_id FROM versions WHERE project = ? AND version = ?')
      .bind(pid, head).first();
    if (!v) return null;
    return { version: v.version, deleted: !!v.deleted, manifest: v.deleted ? null : JSON.parse(v.manifest), commit: v.commit_id };
  }

  async function held(account, hashes) {
    const have = new Set();
    for (let i = 0; i < hashes.length; i += IN_CHUNK) {
      const chunk = hashes.slice(i, i + IN_CHUNK);
      const rows = await db.prepare(`SELECT hash FROM texts WHERE account = ? AND hash IN (${chunk.map(() => '?').join(',')})`)
        .bind(account, ...chunk).all();
      for (const r of rows.results) have.add(r.hash);
    }
    return have;
  }

  /**
   * Move a head from `base` to `base + 1` in one transaction, writing the
   * version row with it. `create` first makes the project row (a first commit);
   * `counted`, after it, moves the account's count in the same transaction (its
   * `changes()` is the version row's: it counts only a head that moved; an
   * array, each in turn). True when it moved.
   */
  async function advance(table, keyCol, key, owner, base, versionRow, create, counted) {
    const stmts = [];
    if (create) stmts.push(create);
    stmts.push(owner == null
      ? db.prepare(`UPDATE ${table} SET head = ? WHERE ${keyCol} = ? AND head = ?`).bind(base + 1, key, base)
      : db.prepare(`UPDATE ${table} SET head = ? WHERE ${keyCol} = ? AND head = ? AND owner = ?`).bind(base + 1, key, base, owner));
    stmts.push(versionRow);
    const at = stmts.length - 1;
    if (counted) stmts.push(...[].concat(counted));
    const results = await db.batch(stmts);
    return results[at].meta.changes === 1;
  }

  /**
   * Store checked texts: R2 first, then the index (the index never names what
   * R2 lacks). Only the ones the account does not hold are stored and counted;
   * refused 'quota-texts', storing nothing, when they would pass its limit.
   */
  async function keep(account, entries) {
    if (!entries.length) return { ok: true };
    const have = await held(account, entries.map(([h]) => h));
    const fresh = entries.filter(([h]) => !have.has(h));
    if (!fresh.length) return { ok: true };
    const adding = fresh.reduce((sum, [, text]) => sum + bytes(text), 0);
    if ((await usageOf(account)).text_bytes + adding > quota.textBytes) return { ok: false, error: 'quota-texts' };
    for (const [h, text] of fresh) {
      await r2.put(textKey(account, h), text, { httpMetadata: { contentType: 'text/plain; charset=utf-8' } });
      await db.prepare('INSERT OR IGNORE INTO texts (account, hash, size, created_at) VALUES (?, ?, ?, ?)')
        .bind(account, h, bytes(text), now()).run();
    }
    await db.prepare('INSERT INTO usage (account, projects, text_bytes) VALUES (?, 0, ?) '
      + 'ON CONFLICT (account) DO UPDATE SET text_bytes = usage.text_bytes + excluded.text_bytes').bind(account, adding).run();
    return { ok: true };
  }

  function transport(account) {
    if (!account) throw new Error('sync store: a transport speaks for one account');

    /** 'owner', 'member', or null: what this account is to a project row (docs/PERSIST.md §5.13). */
    async function roleIn(p, pid) {
      if (!p) return null;
      if (p.owner === account) return 'owner';
      const m = await db.prepare('SELECT 1 AS m FROM members WHERE project = ? AND account = ?').bind(pid, account).first();
      return m ? 'member' : null;
    }

    /** The project and what this account is to it; `role` null for someone else's (or none). */
    async function access(pid) {
      const p = typeof pid === 'string' ? await project(pid) : null;
      return { p, role: await roleIn(p, pid) };
    }

    /** Nobody else's: unknown yet, or this account's to read and write. */
    async function mayWrite(pid) {
      const { p, role } = await access(pid);
      return !p || role != null;
    }

    /** Whose pool a project's texts are in: its owner's, or this account's for a new one. */
    async function poolOwner(pid) {
      const p = await project(pid);
      return p ? p.owner : account;
    }

    /**
     * Invitations waiting for this account's handle become memberships. One read
     * when there are none (every round asks), the writes only when there are.
     */
    async function claim() {
      const u = await db.prepare('SELECT lower(u.handle) AS handle FROM users u WHERE u.id = ? '
        + 'AND EXISTS (SELECT 1 FROM invites i WHERE i.handle = lower(u.handle))').bind(account).first();
      if (!u) return;
      await db.batch([
        db.prepare('INSERT INTO members (project, account, since) SELECT i.project, ?, ? FROM invites i '
          + 'JOIN projects p ON p.id = i.project WHERE i.handle = ? AND p.owner != ? ON CONFLICT DO NOTHING')
          .bind(account, now(), u.handle, account),
        db.prepare('DELETE FROM invites WHERE handle = ?').bind(u.handle),
      ]);
    }

    async function settingsHead() {
      const h = await db.prepare('SELECT head FROM settings_heads WHERE account = ?').bind(account).first();
      if (!h || !h.head) return null;
      const v = await db.prepare('SELECT version, vals FROM settings_versions WHERE account = ? AND version = ?')
        .bind(account, h.head).first();
      return v ? { version: v.version, values: JSON.parse(v.vals) } : null;
    }

    async function replayed(pid, id) {
      const r = await db.prepare('SELECT version FROM versions WHERE project = ? AND commit_id = ?').bind(pid, id).first();
      return r ? r.version : 0;
    }

    const api = {
      async heads(o) {
        await claim();
        // The account's projects, and the ones it is on, each of those saying whose it is.
        const rows = await db.prepare(
          'SELECT p.id AS id, p.head AS version, v.deleted AS deleted, CASE WHEN p.owner = ? THEN NULL ELSE u.handle END AS owner '
          + 'FROM projects p JOIN versions v ON v.project = p.id AND v.version = p.head LEFT JOIN users u ON u.id = p.owner '
          + 'WHERE p.owner = ? OR p.id IN (SELECT project FROM members WHERE account = ?)',
        ).bind(account, account, account).all();
        const list = rows.results.map((r) => {
          const row = { id: r.id, version: r.version, deleted: !!r.deleted };
          if (r.owner != null) row.owner = r.owner;
          return row;
        });
        if (!(o && o.settings === true)) return list;
        const s = await db.prepare('SELECT head FROM settings_heads WHERE account = ?').bind(account).first();
        return { projects: list, settings: s && s.head ? s.head : 0 };
      },

      async head(pid) {
        const { p, role } = await access(pid);
        return role ? headOf(pid, p.head) : null;
      },

      async blobs(pid, hashes) {
        const out = {};
        const wanted = [...new Set(Array.isArray(hashes) ? hashes : [])].filter(isHash).slice(0, LIMITS.hashes);
        if (!wanted.length || !(await mayWrite(pid))) return out;
        const owner = await poolOwner(pid);
        await Promise.all(wanted.map(async (h) => {
          const obj = await r2.get(textKey(owner, h));
          if (obj) out[h] = await obj.text();
        }));
        return out;
      },

      async missing(pid, hashes) {
        const wanted = [...new Set(Array.isArray(hashes) ? hashes : [])].filter(isHash).slice(0, LIMITS.hashes);
        if (!(await mayWrite(pid))) return wanted;
        const have = await held(await poolOwner(pid), wanted);
        return wanted.filter((h) => !have.has(h));
      },

      async putBlobs(pid, texts) {
        if (!(await mayWrite(pid))) return { ok: false, error: 'forbidden' };
        if (Object.keys(texts && typeof texts === 'object' ? texts : {}).length > LIMITS.putTexts) return { ok: false, error: 'too-many' };
        const entries = await checkedTexts(texts, hash);
        if (!entries) return { ok: false, error: 'bad-text' };
        return keep(await poolOwner(pid), entries);
      },

      async commit(pid, req) {
        if (typeof pid !== 'string' || !pid) return { ok: false, error: 'bad-commit' };
        const p = await project(pid);
        if (p && !(await roleIn(p, pid))) return { ok: false, error: 'forbidden' };
        if (!validCommit(req)) return { ok: false, error: 'bad-commit' };
        // A project's texts and counts are its owner's, whoever on it commits (§5.13).
        const owner = p ? p.owner : account;
        const seen = p ? await replayed(pid, req.id) : 0;
        if (seen) return { ok: true, version: seen, replay: true };
        const current = p ? p.head : 0;
        if (req.base !== current) return { ok: false, head: p ? await headOf(pid, p.head) : null };
        const manifest = normalizeManifest(req.manifest);
        if (!manifest) return { ok: false, error: 'bad-manifest' };
        const json = JSON.stringify(manifest);
        if (bytes(json) > LIMITS.manifestBytes) return { ok: false, error: 'bad-manifest' };
        const named = [...new Set(manifest.files.map((f) => f.hash))];
        // One project more than the account may have: a new one is refused.
        if (!p && (await usageOf(owner)).projects >= quota.projects) return { ok: false, error: 'quota-projects' };
        if (req.texts != null) {
          if (Object.keys(typeof req.texts === 'object' ? req.texts : {}).length > LIMITS.putTexts) return { ok: false, error: 'too-many' };
          const entries = await checkedTexts(req.texts, hash);
          if (!entries) return { ok: false, error: 'bad-text' };
          const wanted = new Set(named);
          const kept = await keep(owner, entries.filter(([h]) => wanted.has(h)));
          if (!kept.ok) return kept;
        }
        const have = await held(owner, named);
        const missing = named.filter((h) => !have.has(h));
        if (missing.length) return { ok: false, missing };
        let moved = false;
        try {
          moved = await advance('projects', 'id', pid, owner, req.base,
            db.prepare('INSERT INTO versions (project, version, base, commit_id, deleted, manifest, created_at) '
              + 'SELECT ?, ?, ?, ?, 0, ?, ? WHERE changes() = 1')
              .bind(pid, req.base + 1, req.base, req.id, json, now()),
            req.base === 0 ? db.prepare('INSERT INTO projects (id, owner, head) VALUES (?, ?, 0) ON CONFLICT (id) DO NOTHING').bind(pid, account) : null,
            // A project counts from its first version, and again once a deleted one comes back.
            db.prepare('INSERT INTO usage (account, projects, text_bytes) SELECT ?, 1, 0 WHERE changes() = 1 AND '
              + '(? = 0 OR EXISTS (SELECT 1 FROM versions WHERE project = ? AND version = ? AND deleted = 1)) '
              + 'ON CONFLICT (account) DO UPDATE SET projects = usage.projects + 1').bind(owner, req.base, pid, req.base));
        } catch (_) {
          // The same commit id landed at this moment from a retry: fall through to the replay check.
          moved = false;
        }
        if (moved) return { ok: true, version: req.base + 1 };
        const again = await project(pid);
        if (again && !(await roleIn(again, pid))) return { ok: false, error: 'forbidden' };
        const replay = again ? await replayed(pid, req.id) : 0;
        if (replay) return { ok: true, version: replay, replay: true };
        return { ok: false, head: again ? await headOf(pid, again.head) : null };
      },

      async remove(pid, req) {
        const p = await project(pid);
        if (!p) return { ok: false, head: null };
        if (p.owner !== account) return { ok: false, error: 'forbidden' };
        if (!validCommit(req)) return { ok: false, error: 'bad-commit' };
        const seen = await replayed(pid, req.id);
        if (seen) return { ok: true, version: seen, replay: true };
        if (req.base !== p.head) return { ok: false, head: await headOf(pid, p.head) };
        let moved = false;
        try {
          moved = await advance('projects', 'id', pid, account, req.base,
            db.prepare('INSERT INTO versions (project, version, base, commit_id, deleted, manifest, created_at) '
              + 'SELECT ?, ?, ?, ?, 1, NULL, ? WHERE changes() = 1')
              .bind(pid, req.base + 1, req.base, req.id, now()),
            null,
            [
              // A deleted project no longer counts (unless it already did not).
              db.prepare('UPDATE usage SET projects = MAX(0, projects - 1) WHERE account = ? AND changes() = 1 '
                + 'AND NOT EXISTS (SELECT 1 FROM versions WHERE project = ? AND version = ? AND deleted = 1)').bind(account, pid, req.base),
              // And its links go with it (docs/PERSIST.md §5.12), only once the deletion is in.
              db.prepare('DELETE FROM shares WHERE project = ? AND EXISTS '
                + '(SELECT 1 FROM versions WHERE project = ? AND version = ? AND deleted = 1 AND commit_id = ?)').bind(pid, pid, req.base + 1, req.id),
              // And its people and invite link (§5.13), the same way.
              db.prepare('DELETE FROM members WHERE project = ? AND EXISTS '
                + '(SELECT 1 FROM versions WHERE project = ? AND version = ? AND deleted = 1 AND commit_id = ?)').bind(pid, pid, req.base + 1, req.id),
              db.prepare('DELETE FROM invites WHERE project = ? AND EXISTS '
                + '(SELECT 1 FROM versions WHERE project = ? AND version = ? AND deleted = 1 AND commit_id = ?)').bind(pid, pid, req.base + 1, req.id),
              db.prepare('DELETE FROM listings WHERE project = ? AND EXISTS '
                + '(SELECT 1 FROM versions WHERE project = ? AND version = ? AND deleted = 1 AND commit_id = ?)').bind(pid, pid, req.base + 1, req.id),
              db.prepare('DELETE FROM submissions WHERE project = ? AND EXISTS '
                + '(SELECT 1 FROM versions WHERE project = ? AND version = ? AND deleted = 1 AND commit_id = ?)').bind(pid, pid, req.base + 1, req.id),
              db.prepare('DELETE FROM join_links WHERE project = ? AND EXISTS '
                + '(SELECT 1 FROM versions WHERE project = ? AND version = ? AND deleted = 1 AND commit_id = ?)').bind(pid, pid, req.base + 1, req.id),
              // And the notices about it (docs/MARKETPLACE.md §5).
              db.prepare('DELETE FROM notices WHERE project = ? AND EXISTS '
                + '(SELECT 1 FROM versions WHERE project = ? AND version = ? AND deleted = 1 AND commit_id = ?)').bind(pid, pid, req.base + 1, req.id),
            ]);
        } catch (_) {
          moved = false;
        }
        if (moved) return { ok: true, version: req.base + 1 };
        const replay = await replayed(pid, req.id);
        if (replay) return { ok: true, version: replay, replay: true };
        const again = await project(pid);
        return { ok: false, head: await headOf(pid, again.head) };
      },

      async versions(pid, o) {
        const { p, role } = await access(pid);
        if (!role) return [];
        const before = o && Number.isInteger(o.before) && o.before > 0 ? o.before : p.head + 1;
        // The summary is read inside D1 (its JSON functions): a page of history
        // costs one query and carries no manifest.
        const rows = await db.prepare(
          "SELECT version, deleted, created_at, json_extract(manifest, '$.name') AS name, "
          + "json_array_length(manifest, '$.files') AS files FROM versions "
          + 'WHERE project = ? AND version < ? ORDER BY version DESC LIMIT ?',
        ).bind(pid, before, versionsLimit(o && o.limit)).all();
        return rows.results.map((r) => ({
          version: r.version,
          createdAt: r.created_at,
          deleted: !!r.deleted,
          name: r.deleted ? null : r.name,
          files: r.deleted ? 0 : r.files || 0,
        }));
      },

      async version(pid, n) {
        const { role } = await access(pid);
        if (!role || !Number.isInteger(n)) return null;
        const v = await db.prepare('SELECT version, deleted, manifest, created_at FROM versions WHERE project = ? AND version = ?')
          .bind(pid, n).first();
        return v ? { version: v.version, createdAt: v.created_at, deleted: !!v.deleted, manifest: v.deleted ? null : JSON.parse(v.manifest) } : null;
      },

      async shares(pid) {
        const { p, role } = await access(pid);
        if (!role) return [];
        const rows = await db.prepare('SELECT s.id AS id, s.version AS version, s.created_at AS created_at, v.created_at AS version_at FROM shares s '
          + 'LEFT JOIN versions v ON v.project = s.project AND v.version = s.version WHERE s.project = ? AND s.owner = ?').bind(pid, p.owner).all();
        return rows.results.map((r) => ({ id: r.id, version: r.version, createdAt: r.created_at, versionAt: r.version ? r.version_at || 0 : 0 })).sort(shareOrder);
      },

      async share(pid, so) {
        const { p, role } = await access(pid);
        if (!role) return { ok: false, error: 'not-found' };
        const version = shareVersion(so);
        if (version == null) return { ok: false, error: 'no-version' };
        const v = await db.prepare('SELECT deleted FROM versions WHERE project = ? AND version = ?').bind(pid, version || p.head).first();
        if (!v) return { ok: false, error: 'no-version' };
        if (v.deleted) return { ok: false, error: 'deleted' };
        const there = () => db.prepare('SELECT s.id AS id, s.version AS version, s.created_at AS created_at, v.created_at AS version_at FROM shares s '
          + 'LEFT JOIN versions v ON v.project = s.project AND v.version = s.version WHERE s.project = ? AND s.version = ?').bind(pid, version).first();
        const answer = (r) => ({ ok: true, id: r.id, version: r.version, createdAt: r.created_at, versionAt: r.version ? r.version_at || 0 : 0 });
        const had = await there();
        if (had) return answer(had);
        const count = await db.prepare('SELECT COUNT(*) AS n FROM shares WHERE project = ?').bind(pid).first();
        if (count && count.n >= shareLimit) return { ok: false, error: 'too-many' };
        // Only while the project's head is not a deletion: a link made as the
        // project is deleted would otherwise outlive it. A link is the project's,
        // kept under its owner, whoever on it made it.
        await db.prepare('INSERT INTO shares (id, project, owner, version, created_at) '
          + 'SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM projects p JOIN versions v ON v.project = p.id AND v.version = p.head '
          + 'WHERE p.id = ? AND p.owner = ? AND v.deleted = 0) ON CONFLICT (project, version) DO NOTHING')
          .bind(makeShareId(), pid, p.owner, version, now(), pid, p.owner).run();
        const made = await there();
        return made ? answer(made) : { ok: false, error: 'deleted' };
      },

      async unshare(pid, id) {
        if (typeof id === 'string' && typeof pid === 'string' && (await access(pid)).role) {
          await db.prepare('DELETE FROM shares WHERE id = ? AND project = ?').bind(id, pid).run();
        }
        return { ok: true };
      },

      async members(pid) {
        const { p, role } = await access(pid);
        if (!role) return null;
        const people = await db.prepare('SELECT u.handle AS handle, m.since AS since FROM members m JOIN users u ON u.id = m.account '
          + 'WHERE m.project = ? ORDER BY m.since').bind(pid).all();
        const waiting = await db.prepare('SELECT handle, since FROM invites WHERE project = ? ORDER BY since').bind(pid).all();
        // The invite link is the owner's to see: asking for it would make one.
        const link = role === 'owner' ? await db.prepare('SELECT id FROM join_links WHERE project = ?').bind(pid).first() : null;
        return {
          owner: await handleOf(p.owner),
          link: link ? link.id : null,
          members: people.results.map((r) => ({ handle: r.handle, since: r.since })),
          invited: waiting.results.map((r) => ({ handle: r.handle, since: r.since })),
        };
      },

      async invite(pid, handle) {
        const { p, role } = await access(pid);
        if (!role || (await headOf(pid, p.head)).deleted) return { ok: false, error: 'not-found' };
        if (role !== 'owner') return { ok: false, error: 'forbidden' };
        const h = normalizeHandle(handle);
        if (!h) return { ok: false, error: 'bad-handle' };
        const who = await accountOf(h);
        if (who === account) return { ok: false, error: 'self' };
        const there = who
          ? await db.prepare('SELECT 1 AS x FROM members WHERE project = ? AND account = ?').bind(pid, who).first()
          : await db.prepare('SELECT 1 AS x FROM invites WHERE project = ? AND handle = ?').bind(pid, h).first();
        if (there) return { ok: true };
        if ((await headcount(pid)) >= memberLimit) return { ok: false, error: 'too-many' };
        await (who
          ? db.prepare('INSERT INTO members (project, account, since) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(pid, who, now())
          : db.prepare('INSERT INTO invites (project, handle, since) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(pid, h, now())).run();
        return { ok: true };
      },

      async uninvite(pid, handle) {
        const { role } = await access(pid);
        const h = normalizeHandle(handle);
        if (role !== 'owner' || !h) return { ok: true };
        const who = await accountOf(h);
        await db.batch([
          db.prepare('DELETE FROM invites WHERE project = ? AND handle = ?').bind(pid, h),
          ...(who ? [db.prepare('DELETE FROM members WHERE project = ? AND account = ?').bind(pid, who)] : []),
        ]);
        return { ok: true };
      },

      async leave(pid) {
        if (typeof pid === 'string') await db.prepare('DELETE FROM members WHERE project = ? AND account = ?').bind(pid, account).run();
        return { ok: true };
      },

      async inviteLink(pid) {
        const { p, role } = await access(pid);
        if (!role || (await headOf(pid, p.head)).deleted) return { ok: false, error: 'not-found' };
        if (role !== 'owner') return { ok: false, error: 'forbidden' };
        await db.prepare('INSERT INTO join_links (id, project, created_at) VALUES (?, ?, ?) ON CONFLICT (project) DO NOTHING')
          .bind(makeShareId(), pid, now()).run();
        const j = await db.prepare('SELECT id FROM join_links WHERE project = ?').bind(pid).first();
        return j ? { ok: true, id: j.id } : { ok: false, error: 'not-found' };
      },

      async revokeInviteLink(pid) {
        if ((await access(pid)).role === 'owner') await db.prepare('DELETE FROM join_links WHERE project = ?').bind(pid).run();
        return { ok: true };
      },

      async join(id) {
        const j = isShareId(id) ? await db.prepare('SELECT project FROM join_links WHERE id = ?').bind(id).first() : null;
        const { p, role } = j ? await access(j.project) : { p: null, role: null };
        if (!p || (await headOf(j.project, p.head)).deleted) return { ok: false, error: 'not-found' };
        if (role) return { ok: true, pid: j.project };
        if ((await headcount(j.project)) >= memberLimit) return { ok: false, error: 'too-many' };
        const mine = normalizeHandle(await handleOf(account));
        await db.batch([
          db.prepare('INSERT INTO members (project, account, since) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(j.project, account, now()),
          // An invitation by handle, if there was one, is this membership now.
          db.prepare('DELETE FROM invites WHERE project = ? AND handle = ?').bind(j.project, mine || ''),
        ]);
        return { ok: true, pid: j.project };
      },

      /**
       * The owner gives the project to a member (before deleting the account, §5.13):
       * the texts its versions name are copied into the new owner's pool, the
       * project and its links become theirs, and the old owner stays on it as a member.
       */
      async handOver(pid, handle) {
        const { p, role } = await access(pid);
        if (role !== 'owner') return { ok: false, error: 'not-found' };
        const to = await accountOf(normalizeHandle(handle));
        const member = to ? await db.prepare('SELECT 1 AS x FROM members WHERE project = ? AND account = ?').bind(pid, to).first() : null;
        if (!member) return { ok: false, error: 'not-a-member' };
        const rows = await db.prepare('SELECT manifest FROM versions WHERE project = ? AND deleted = 0').bind(pid).all();
        const named = new Set();
        for (const r of rows.results) for (const f of JSON.parse(r.manifest).files) named.add(f.hash);
        const entries = [];
        for (const h of named) {
          const obj = await r2.get(textKey(account, h));
          if (obj) entries.push([h, await obj.text()]);
        }
        const kept = await keep(to, entries);
        if (!kept.ok) return kept;
        const live = !(await headOf(pid, p.head)).deleted;
        await db.batch([
          db.prepare('UPDATE projects SET owner = ? WHERE id = ? AND owner = ?').bind(to, pid, account),
          db.prepare('DELETE FROM members WHERE project = ? AND account = ?').bind(pid, to),
          db.prepare('INSERT INTO members (project, account, since) VALUES (?, ?, ?) ON CONFLICT DO NOTHING').bind(pid, account, now()),
          db.prepare('UPDATE shares SET owner = ? WHERE project = ?').bind(to, pid),
          ...(live ? [
            db.prepare('UPDATE usage SET projects = MAX(0, projects - 1) WHERE account = ?').bind(account),
            db.prepare('INSERT INTO usage (account, projects, text_bytes) VALUES (?, 1, 0) '
              + 'ON CONFLICT (account) DO UPDATE SET projects = usage.projects + 1').bind(to),
          ] : []),
        ]);
        return { ok: true };
      },


      async submit(pid, o) {
        const { p, role } = await access(pid);
        if (!role) return { ok: false, error: 'not-found' };
        const asked = o && o.version != null ? o.version : 0;
        if (!Number.isInteger(asked) || asked < 0) return { ok: false, error: 'no-version' };
        const v = await db.prepare('SELECT version, deleted FROM versions WHERE project = ? AND version = ?').bind(pid, asked || p.head).first();
        if (!v) return { ok: false, error: 'no-version' };
        if (v.deleted) return { ok: false, error: 'deleted' };
        // One per project and version: a second ask answers the one there is.
        await db.prepare('INSERT INTO submissions (id, project, owner, version, created_at, state) VALUES (?, ?, ?, ?, ?, \'waiting\') '
          + 'ON CONFLICT (project, version) DO NOTHING').bind(makeShareId(), pid, p.owner, v.version, now()).run();
        const row = await db.prepare('SELECT id, version, state FROM submissions WHERE project = ? AND version = ?').bind(pid, v.version).first();
        return row ? { ok: true, id: row.id, version: row.version, state: row.state } : { ok: false, error: 'no-version' };
      },

      async submissions(pid) {
        if (!(await access(pid)).role) return [];
        const rows = await db.prepare('SELECT id, version, state, created_at, checked_at, verdict FROM submissions WHERE project = ? ORDER BY version DESC')
          .bind(pid).all();
        return rows.results.map((r) => submissionView({
          id: r.id, version: r.version, state: r.state, createdAt: r.created_at, checkedAt: r.checked_at,
          verdict: r.verdict ? JSON.parse(r.verdict) : null,
        }));
      },


      async publish(pid, o) {
        const { p, role } = await access(pid);
        if (!role) return { ok: false, error: 'not-found' };
        if (role !== 'owner') return { ok: false, error: 'forbidden' };
        if ((await headOf(pid, p.head)).deleted) return { ok: false, error: 'deleted' };
        const words = normalizeListing(o);
        if (words.error) return { ok: false, error: words.error };
        const at = now();
        await db.prepare('INSERT INTO listings (id, project, title, summary, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) '
          + 'ON CONFLICT (project) DO UPDATE SET title = excluded.title, summary = excluded.summary, tags = excluded.tags, updated_at = excluded.updated_at')
          .bind(makeShareId(), pid, words.title, words.summary, JSON.stringify(words.tags), at, at).run();
        // Publishing sends the project as it is now to be checked.
        await api.submit(pid, {});
        return { ok: true, listing: await api.listing(pid) };
      },

      async unpublish(pid) {
        if ((await access(pid)).role === 'owner') await db.prepare('DELETE FROM listings WHERE project = ?').bind(pid).run();
        return { ok: true };
      },

      async listing(pid) {
        if (!(await access(pid)).role) return null;
        const row = await db.prepare('SELECT id, title, summary, tags, created_at, updated_at FROM listings WHERE project = ?').bind(pid).first();
        if (!row) return null;
        return listingView({
          id: row.id, title: row.title, summary: row.summary, tags: JSON.parse(row.tags), createdAt: row.created_at, updatedAt: row.updated_at,
        }, await api.submissions(pid));
      },

      async notices() {
        const rows = await db.prepare('SELECT id, project, facts, created_at, read_at FROM notices WHERE account = ? ORDER BY created_at DESC, id LIMIT ?')
          .bind(account, NOTICE_LIMIT).all();
        return rows.results.map((r) => noticeView({ id: r.id, project: r.project, facts: JSON.parse(r.facts), createdAt: r.created_at, readAt: r.read_at }));
      },

      async markNotices(o) {
        const at = now();
        const stmts = [
          ...noticeIds(o, 'read').map((id) => db.prepare('UPDATE notices SET read_at = ? WHERE id = ? AND account = ? AND read_at IS NULL').bind(at, id, account)),
          ...noticeIds(o, 'dismiss').map((id) => db.prepare('DELETE FROM notices WHERE id = ? AND account = ?').bind(id, account)),
        ];
        if (stmts.length) await db.batch(stmts);
        return { ok: true };
      },

      settings: settingsHead,

      async commitSettings(req) {
        if (!validCommit(req)) return { ok: false, error: 'bad-commit' };
        const replay = async () => {
          const r = await db.prepare('SELECT version FROM settings_versions WHERE account = ? AND commit_id = ?')
            .bind(account, req.id).first();
          return r ? r.version : 0;
        };
        const seen = await replay();
        if (seen) return { ok: true, version: seen, replay: true };
        const current = await settingsHead();
        if (req.base !== (current ? current.version : 0)) return { ok: false, head: current };
        if (!req.values || typeof req.values !== 'object' || Array.isArray(req.values)) return { ok: false, error: 'bad-settings' };
        const json = JSON.stringify(req.values);
        if (bytes(json) > LIMITS.settingsBytes) return { ok: false, error: 'bad-settings' };
        let moved = false;
        try {
          moved = await advance('settings_heads', 'account', account, null, req.base,
            db.prepare('INSERT INTO settings_versions (account, version, commit_id, vals, created_at) '
              + 'SELECT ?, ?, ?, ?, ? WHERE changes() = 1')
              .bind(account, req.base + 1, req.id, json, now()),
            req.base === 0 ? db.prepare('INSERT INTO settings_heads (account, head) VALUES (?, 0) ON CONFLICT (account) DO NOTHING').bind(account) : null);
        } catch (_) {
          moved = false;
        }
        if (moved) return { ok: true, version: req.base + 1 };
        const again = await replay();
        if (again) return { ok: true, version: again, replay: true };
        return { ok: false, head: await settingsHead() };
      },
    };
    return api;
  }

  /**
   * What a link shows, to anyone (protocol.mjs `readShare`): null when there is
   * no such link, or what it names is gone; { error: 'too-large' } past the limit.
   * ⛔ Only the version the link names, and only the texts its manifest names,
   * from its owner's pool.
   */
  async function readShare(id) {
    if (!isShareId(id)) return null;
    const s = await db.prepare('SELECT s.owner AS owner, s.version AS fixed, p.head AS head, u.handle AS handle FROM shares s '
      + 'JOIN projects p ON p.id = s.project AND p.owner = s.owner LEFT JOIN users u ON u.id = s.owner WHERE s.id = ?').bind(id).first();
    if (!s) return null;
    const v = await db.prepare('SELECT version, deleted, manifest, created_at FROM versions WHERE project = (SELECT project FROM shares WHERE id = ?) AND version = ?')
      .bind(id, s.fixed || s.head).first();
    if (!v || v.deleted) return null;
    const manifest = JSON.parse(v.manifest);
    const hashes = [...new Set(manifest.files.map((f) => f.hash))];
    let size = 0;
    for (let i = 0; i < hashes.length; i += IN_CHUNK) {
      const chunk = hashes.slice(i, i + IN_CHUNK);
      const rows = await db.prepare(`SELECT size FROM texts WHERE account = ? AND hash IN (${chunk.map(() => '?').join(',')})`)
        .bind(s.owner, ...chunk).all();
      for (const r of rows.results) size += r.size;
    }
    if (size > shareBytes) return { error: 'too-large' };
    const texts = {};
    await Promise.all(hashes.map(async (h) => {
      const obj = await r2.get(textKey(s.owner, h));
      if (obj) texts[h] = await obj.text();
    }));
    return shareView({ manifest, version: v.version, createdAt: v.created_at, follows: !s.fixed, by: s.handle || null }, texts);
  }

  /**
   * The Library's entries for these listing rows (docs/LIBRARY.md §6): each
   * row's listed version (listingView's rule), that version's manifest, and
   * its people, in three reads whatever the count. [{ row, owner, entry }]
   * in the rows' order, a row with nothing listed left out.
   */
  async function entriesFor(rows) {
    if (!rows.length) return [];
    const pids = rows.map((r) => r.project);
    const subs = new Map(pids.map((p) => [p, []]));
    const people = new Map(pids.map((p) => [p, []]));
    for (let i = 0; i < pids.length; i += IN_CHUNK) {
      const chunk = pids.slice(i, i + IN_CHUNK);
      const marks = chunk.map(() => '?').join(',');
      const s = await db.prepare(`SELECT project, id, version, state, created_at, checked_at, verdict FROM submissions WHERE project IN (${marks}) ORDER BY version DESC`)
        .bind(...chunk).all();
      for (const r of s.results) {
        subs.get(r.project).push(submissionView({
          id: r.id, version: r.version, state: r.state, createdAt: r.created_at, checkedAt: r.checked_at,
          verdict: r.verdict ? JSON.parse(r.verdict) : null,
        }));
      }
      const m = await db.prepare(`SELECT m.project AS project, u.handle AS handle FROM members m JOIN users u ON u.id = m.account WHERE m.project IN (${marks}) ORDER BY m.since`)
        .bind(...chunk).all();
      for (const r of m.results) people.get(r.project).push(r.handle);
    }
    const shown = new Map();
    for (const r of rows) {
      const view = listingView({ id: r.id, title: r.title, summary: r.summary, tags: [], createdAt: r.created_at }, subs.get(r.project));
      if (view.shown) shown.set(r.project, view.shown);
    }
    const listed = rows.filter((r) => shown.has(r.project));
    const manifests = new Map();
    for (let i = 0; i < listed.length; i += IN_CHUNK / 2) {
      const chunk = listed.slice(i, i + IN_CHUNK / 2);
      const where = chunk.map(() => '(project = ? AND version = ?)').join(' OR ');
      const v = await db.prepare(`SELECT project, version, deleted, manifest FROM versions WHERE ${where}`)
        .bind(...chunk.flatMap((r) => [r.project, shown.get(r.project).version])).all();
      for (const x of v.results) if (!x.deleted && x.manifest) manifests.set(x.project, JSON.parse(x.manifest));
    }
    const out = [];
    for (const r of listed) {
      const manifest = manifests.get(r.project);
      if (!manifest) continue;
      const row = { id: r.id, title: r.title, summary: r.summary, tags: JSON.parse(r.tags), createdAt: r.created_at };
      const parts = { row, shown: shown.get(r.project), handles: [r.handle].concat(people.get(r.project)), manifest };
      out.push({ r, parts });
    }
    return out;
  }

  const LISTING_ROWS = 'SELECT l.id AS id, l.project AS project, l.title AS title, l.summary AS summary, l.tags AS tags, l.created_at AS created_at, '
    + 'p.owner AS owner, u.handle AS handle FROM listings l JOIN projects p ON p.id = l.project LEFT JOIN users u ON u.id = p.owner';

  /** Every listed project, to anyone (docs/LIBRARY.md §6): newest first, a draft never. */
  async function readLibrary() {
    const rows = await db.prepare(LISTING_ROWS + ' ORDER BY l.created_at DESC LIMIT ?').bind(LIBRARY_LIMIT).all();
    return (await entriesFor(rows.results)).map(({ parts }) => libraryEntry(parts)).filter(Boolean);
  }

  /**
   * One listed project with its files, to anyone: null when it is not listed;
   * { error: 'too-large' } past the limit a link has. ⛔ Only the texts its
   * listed version names, from its owner's pool.
   */
  async function readListing(id) {
    if (!isShareId(id)) return null;
    const row = await db.prepare(LISTING_ROWS + ' WHERE l.id = ?').bind(id).first();
    if (!row) return null;
    const [got] = await entriesFor([row]);
    if (!got) return null;
    const hashes = [...new Set(got.parts.manifest.files.map((f) => f.hash))];
    let size = 0;
    for (let i = 0; i < hashes.length; i += IN_CHUNK) {
      const chunk = hashes.slice(i, i + IN_CHUNK);
      const sizes = await db.prepare(`SELECT size FROM texts WHERE account = ? AND hash IN (${chunk.map(() => '?').join(',')})`)
        .bind(row.owner, ...chunk).all();
      for (const r of sizes.results) size += r.size;
    }
    if (size > shareBytes) return { error: 'too-large' };
    const texts = {};
    await Promise.all(hashes.map(async (h) => {
      const obj = await r2.get(textKey(row.owner, h));
      if (obj) texts[h] = await obj.text();
    }));
    return libraryEntry(got.parts, texts);
  }

  return { transport, readShare, readLibrary, readListing };
}
