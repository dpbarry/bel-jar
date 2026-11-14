/**
 * A sync server in memory: the reference for what a real one must do
 * (protocol.mjs), and what the tests and the simulator run against.
 *
 * Its rules are the server's rules, whatever runs them:
 *   - a commit moves a project's head only if the head is still its `base`
 *     (compare-and-swap); versions count up by one, so history is a line;
 *   - a commit id seen before answers with the version it made (a retry
 *     after a lost response never commits twice);
 *   - a manifest may only name texts the server has; every text is checked
 *     against its hash on the way in;
 *   - a project belongs to the account that first committed it; its members
 *     (docs/PERSIST.md §5.13) read and write it as the owner does, and no other
 *     account can read, write or learn that it exists;
 *   - texts are pooled per account, never across accounts (a shared pool would
 *     tell one account that another holds the same file); a project's texts are
 *     in its OWNER's pool, whoever wrote them, and count against the owner;
 *   - only the owner manages people: invites, removes, makes the invite link,
 *     deletes the project, hands it over;
 *   - an account may hold so many projects that are not deleted, and so much
 *     text (protocol.mjs QUOTA): past either, the server refuses, and says which;
 *   - a link (docs/PERSIST.md §5.12) shows the one version it names, the head's
 *     for the project link, to anyone; nothing else is reachable through it, and
 *     deleting the project deletes its links, its members and its invite link.
 */
import {
  sha256, normalizeManifest, isHash, versionsLimit, versionSummary, QUOTA,
  SHARE_LIMIT, SHARE_BYTES, isShareId, newShareId, shareVersion, shareOrder, shareView,
  MEMBER_LIMIT, normalizeHandle, checkVerdict, submissionView, normalizeListing, listingView, libraryEntry, LIBRARY_LIMIT,
  NOTICE_LIMIT, verdictFacts, noticeView, noticeIds,
} from './protocol.mjs';

const copy = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

/**
 * @param {{ hash?: (text: string) => Promise<string>, now?: () => number, quota?: object,
 *   handleOf?: (account: string) => string | null, accountOf?: (handle: string) => string | null,
 *   shareId?: () => string, shareBytes?: number, shareLimit?: number, memberLimit?: number }} [opts]
 */
export function createMemoryServer(opts = {}) {
  const hash = opts.hash || sha256;
  const now = opts.now || (() => Date.now());
  const quota = Object.assign({}, QUOTA, opts.quota || {});
  const usage = new Map(); // account → { projects, textBytes }
  const bytes = (s) => new TextEncoder().encode(s).length;

  function used(account) {
    if (!usage.has(account)) usage.set(account, { projects: 0, textBytes: 0 });
    return usage.get(account);
  }

  /** Keep checked texts the account lacks, counted; false (keeping none) past its limit. */
  function keep(account, entries) {
    const b = pool(account);
    const fresh = entries.filter(([h]) => !b.has(h));
    const adding = fresh.reduce((sum, [, t]) => sum + bytes(t), 0);
    if (used(account).textBytes + adding > quota.textBytes) return false;
    for (const [h, text] of fresh) b.set(h, text);
    used(account).textBytes += adding;
    return true;
  }
  const projects = new Map(); // pid → { owner, versions: [{ version, deleted, manifest, commit, base }], commits: Map }
  const pools = new Map(); // account → Map(hash → text)
  const settings = new Map(); // account → { versions: [{ version, values, commit }], commits: Map }
  const shares = new Map(); // id → { project, owner, version, createdAt }
  const members = new Map(); // pid → Map(account → since)
  const invited = new Map(); // pid → Map(handle, lower case → since)
  const joinLinks = new Map(); // id → { project, createdAt }
  const submissions = new Map(); // id → { project, version, state, createdAt, checkedAt, verdict }
  const listings = new Map(); // pid → { id, title, summary, tags, createdAt, updatedAt }
  const notices = new Map(); // id → { account, project, facts, createdAt, readAt }
  const handleOf = opts.handleOf || (() => null);
  const accountOf = opts.accountOf || (() => null);
  const makeShareId = opts.shareId || newShareId;
  const shareBytes = opts.shareBytes || SHARE_BYTES;
  const shareLimit = opts.shareLimit || SHARE_LIMIT;
  const memberLimit = opts.memberLimit || MEMBER_LIMIT;

  function linksOf(pid) {
    const out = [];
    const p = projects.get(pid);
    for (const [id, s] of shares) {
      if (s.project !== pid) continue;
      const v = s.version && p ? p.versions.find((x) => x.version === s.version) : null;
      out.push({ id, version: s.version, createdAt: s.createdAt, versionAt: v ? v.createdAt : 0 });
    }
    return out.sort(shareOrder);
  }

  function pool(account) {
    if (!pools.has(account)) pools.set(account, new Map());
    return pools.get(account);
  }

  function top(p) {
    return p.versions[p.versions.length - 1];
  }

  function headOf(p) {
    if (!p) return null;
    const h = top(p);
    return { version: h.version, deleted: h.deleted, manifest: h.deleted ? null : copy(h.manifest), commit: h.commit };
  }

  const membersOf = (pid) => members.get(pid) || new Map();
  const invitedOf = (pid) => invited.get(pid) || new Map();

  /** 'owner', 'member', or null: what this account is to the project. */
  function role(pid, account) {
    const p = projects.get(pid);
    if (!p) return null;
    if (p.owner === account) return 'owner';
    return membersOf(pid).has(account) ? 'member' : null;
  }

  /** Nobody else's: unknown yet, or this account's to read and write. */
  function mayWrite(pid, account) {
    return !projects.has(pid) || role(pid, account) != null;
  }

  /** Whose pool a project's texts are in: its owner's, or the asking account's for a new one. */
  function poolOwner(pid, account) {
    const p = projects.get(pid);
    return p ? p.owner : account;
  }

  /** People on a project, the owner included, and invitations still waiting. */
  function headcount(pid) {
    return 1 + membersOf(pid).size + invitedOf(pid).size;
  }

  function addMember(pid, account) {
    if (!members.has(pid)) members.set(pid, new Map());
    if (!members.get(pid).has(account)) members.get(pid).set(account, now());
  }

  /** Invitations waiting for this account's handle become memberships. */
  function claim(account) {
    const handle = normalizeHandle(handleOf(account));
    if (!handle) return;
    for (const [pid, waiting] of invited) {
      if (!waiting.has(handle)) continue;
      waiting.delete(handle);
      const p = projects.get(pid);
      if (p && p.owner !== account) addMember(pid, account);
    }
  }

  /** Everything about people on a project goes with it. */
  function forgetPeople(pid) {
    members.delete(pid);
    invited.delete(pid);
    for (const [id, j] of joinLinks) if (j.project === pid) joinLinks.delete(id);
  }

  function transport(account) {
    if (!account) throw new Error('memory server: a transport speaks for one account');
    const api = {
      async heads(o) {
        claim(account);
        const out = [];
        for (const [id, p] of projects) {
          const r = role(id, account);
          if (!r) continue;
          const h = top(p);
          const row = { id, version: h.version, deleted: h.deleted };
          if (r === 'member') row.owner = handleOf(p.owner);
          out.push(row);
        }
        if (!(o && o.settings === true)) return out;
        const s = settings.get(account);
        return { projects: out, settings: s && s.versions.length ? s.versions[s.versions.length - 1].version : 0 };
      },

      async head(pid) {
        return role(pid, account) ? headOf(projects.get(pid)) : null;
      },

      async blobs(pid, hashes) {
        const out = {};
        if (!mayWrite(pid, account)) return out;
        const b = pool(poolOwner(pid, account));
        for (const h of hashes || []) if (b.has(h)) out[h] = b.get(h);
        return out;
      },

      async missing(pid, hashes) {
        if (!mayWrite(pid, account)) return [...new Set(hashes || [])];
        const b = pool(poolOwner(pid, account));
        return [...new Set(hashes || [])].filter((h) => !b.has(h));
      },

      async putBlobs(pid, texts) {
        if (!mayWrite(pid, account)) return { ok: false, error: 'forbidden' };
        const entries = Object.entries(texts || {});
        for (const [h, text] of entries) {
          if (!isHash(h) || typeof text !== 'string' || (await hash(text)) !== h) return { ok: false, error: 'bad-text' };
        }
        return keep(poolOwner(pid, account), entries) ? { ok: true } : { ok: false, error: 'quota-texts' };
      },

      async commit(pid, req) {
        const p = projects.get(pid);
        if (p && !role(pid, account)) return { ok: false, error: 'forbidden' };
        if (!req || typeof req.id !== 'string' || !req.id) return { ok: false, error: 'bad-commit' };
        if (p && p.commits.has(req.id)) return { ok: true, version: p.commits.get(req.id), replay: true };
        const current = p ? top(p).version : 0;
        if (req.base !== current) return { ok: false, head: headOf(p) };
        const manifest = normalizeManifest(req.manifest);
        if (!manifest) return { ok: false, error: 'bad-manifest' };
        const owner = poolOwner(pid, account);
        const b = pool(owner);
        const named = new Set(manifest.files.map((f) => f.hash));
        if (!p && used(owner).projects >= quota.projects) return { ok: false, error: 'quota-projects' };
        // The texts that came with it: checked against their hashes, kept only if named.
        const sent = req.texts && typeof req.texts === 'object' && !Array.isArray(req.texts) ? Object.entries(req.texts) : [];
        for (const [h, text] of sent) {
          if (!isHash(h) || typeof text !== 'string' || (await hash(text)) !== h) return { ok: false, error: 'bad-text' };
        }
        if (!keep(owner, sent.filter(([h]) => named.has(h)))) return { ok: false, error: 'quota-texts' };
        const missing = [...named].filter((h) => !b.has(h));
        if (missing.length) return { ok: false, missing };
        const entry = p || { owner, versions: [], commits: new Map() };
        if (!p) projects.set(pid, entry);
        // A project counts from its first version, and again once a deleted one comes back.
        if (!p || top(p).deleted) used(owner).projects += 1;
        const version = current + 1;
        entry.versions.push({ version, deleted: false, manifest, commit: req.id, base: req.base, createdAt: now() });
        entry.commits.set(req.id, version);
        return { ok: true, version };
      },

      async remove(pid, req) {
        const p = projects.get(pid);
        if (!p) return { ok: false, head: null };
        // Only the owner deletes a project; a member leaves it.
        if (role(pid, account) !== 'owner') return { ok: false, error: 'forbidden' };
        if (!req || typeof req.id !== 'string' || !req.id) return { ok: false, error: 'bad-commit' };
        if (p.commits.has(req.id)) return { ok: true, version: p.commits.get(req.id), replay: true };
        const current = top(p).version;
        if (req.base !== current) return { ok: false, head: headOf(p) };
        const version = current + 1;
        if (!top(p).deleted) used(account).projects = Math.max(0, used(account).projects - 1);
        p.versions.push({ version, deleted: true, manifest: null, commit: req.id, base: req.base, createdAt: now() });
        p.commits.set(req.id, version);
        // Deleting the project deletes its links and everything about its people, with the deletion.
        for (const l of linksOf(pid)) shares.delete(l.id);
        forgetPeople(pid);
        for (const [id, sub] of submissions) if (sub.project === pid) submissions.delete(id);
        listings.delete(pid);
        for (const [id, n] of notices) if (n.project === pid) notices.delete(id);
        return { ok: true, version };
      },

      async shares(pid) {
        return role(pid, account) ? linksOf(pid) : [];
      },

      async share(pid, o) {
        const p = projects.get(pid);
        if (!p || !role(pid, account)) return { ok: false, error: 'not-found' };
        const version = shareVersion(o);
        if (version == null) return { ok: false, error: 'no-version' };
        const v = version ? p.versions.find((x) => x.version === version) : top(p);
        if (!v) return { ok: false, error: 'no-version' };
        if (v.deleted) return { ok: false, error: 'deleted' };
        const links = linksOf(pid);
        const there = links.find((l) => l.version === version);
        if (there) return { ok: true, ...there };
        if (links.length >= shareLimit) return { ok: false, error: 'too-many' };
        const id = makeShareId();
        const createdAt = now();
        // A link is the project's: kept under its owner, whoever on it made it.
        shares.set(id, { project: pid, owner: p.owner, version, createdAt });
        return { ok: true, id, version, createdAt, versionAt: version ? v.createdAt : 0 };
      },

      async unshare(pid, id) {
        const s = shares.get(id);
        if (s && s.project === pid && role(pid, account)) shares.delete(id);
        return { ok: true };
      },

      async versions(pid, o) {
        const p = projects.get(pid);
        if (!p || !role(pid, account)) return [];
        const before = o && Number.isInteger(o.before) ? o.before : Infinity;
        return p.versions.filter((v) => v.version < before).slice(-versionsLimit(o && o.limit)).reverse()
          .map((v) => versionSummary(v, v.createdAt));
      },

      async version(pid, n) {
        const p = projects.get(pid);
        if (!p || !role(pid, account) || !Number.isInteger(n)) return null;
        const v = p.versions.find((x) => x.version === n);
        return v ? { version: v.version, createdAt: v.createdAt, deleted: v.deleted, manifest: v.deleted ? null : copy(v.manifest) } : null;
      },

      async members(pid) {
        const p = projects.get(pid);
        const r = role(pid, account);
        if (!p || !r) return null;
        // The invite link is the owner's to see: asking for it would make one.
        let link = null;
        if (r === 'owner') for (const [id, j] of joinLinks) if (j.project === pid) link = id;
        return {
          owner: handleOf(p.owner),
          link,
          members: [...membersOf(pid)].map(([a, since]) => ({ handle: handleOf(a), since })).sort((x, y) => x.since - y.since),
          invited: [...invitedOf(pid)].map(([handle, since]) => ({ handle, since })).sort((x, y) => x.since - y.since),
        };
      },

      async invite(pid, handle) {
        const p = projects.get(pid);
        const r = role(pid, account);
        if (!p || !r || top(p).deleted) return { ok: false, error: 'not-found' };
        if (r !== 'owner') return { ok: false, error: 'forbidden' };
        const h = normalizeHandle(handle);
        if (!h) return { ok: false, error: 'bad-handle' };
        const who = accountOf(h);
        if (who === account) return { ok: false, error: 'self' };
        if (who ? membersOf(pid).has(who) : invitedOf(pid).has(h)) return { ok: true };
        if (headcount(pid) >= memberLimit) return { ok: false, error: 'too-many' };
        if (who) addMember(pid, who);
        else {
          if (!invited.has(pid)) invited.set(pid, new Map());
          invited.get(pid).set(h, now());
        }
        return { ok: true };
      },

      async uninvite(pid, handle) {
        if (role(pid, account) !== 'owner') return { ok: true };
        const h = normalizeHandle(handle);
        if (!h) return { ok: true };
        const who = accountOf(h);
        if (who) membersOf(pid).delete(who);
        invitedOf(pid).delete(h);
        return { ok: true };
      },

      async leave(pid) {
        if (role(pid, account) === 'member') membersOf(pid).delete(account);
        return { ok: true };
      },

      async inviteLink(pid) {
        const p = projects.get(pid);
        const r = role(pid, account);
        if (!p || !r || top(p).deleted) return { ok: false, error: 'not-found' };
        if (r !== 'owner') return { ok: false, error: 'forbidden' };
        for (const [id, j] of joinLinks) if (j.project === pid) return { ok: true, id };
        const id = makeShareId();
        joinLinks.set(id, { project: pid, createdAt: now() });
        return { ok: true, id };
      },

      async revokeInviteLink(pid) {
        if (role(pid, account) === 'owner') for (const [id, j] of joinLinks) if (j.project === pid) joinLinks.delete(id);
        return { ok: true };
      },

      async join(id) {
        const j = isShareId(id) ? joinLinks.get(id) : null;
        const p = j ? projects.get(j.project) : null;
        if (!p || top(p).deleted) return { ok: false, error: 'not-found' };
        if (role(j.project, account)) return { ok: true, pid: j.project };
        if (headcount(j.project) >= memberLimit) return { ok: false, error: 'too-many' };
        addMember(j.project, account);
        // An invitation by handle, if there was one, is this membership now.
        invitedOf(j.project).delete(normalizeHandle(handleOf(account)));
        return { ok: true, pid: j.project };
      },

      /**
       * The owner gives the project to a member (before deleting the account, §5.13):
       * the texts its versions name are copied into the new owner's pool, the
       * project and its links become theirs, and the old owner stays on it as a member.
       */
      async handOver(pid, handle) {
        const p = projects.get(pid);
        if (!p || role(pid, account) !== 'owner') return { ok: false, error: 'not-found' };
        const to = accountOf(normalizeHandle(handle));
        if (!to || !membersOf(pid).has(to)) return { ok: false, error: 'not-a-member' };
        const from = pool(account);
        const named = new Set();
        for (const v of p.versions) if (v.manifest) for (const f of v.manifest.files) named.add(f.hash);
        if (!keep(to, [...named].filter((h) => from.has(h)).map((h) => [h, from.get(h)]))) return { ok: false, error: 'quota-texts' };
        if (!top(p).deleted) {
          used(account).projects = Math.max(0, used(account).projects - 1);
          used(to).projects += 1;
        }
        p.owner = to;
        membersOf(pid).delete(to);
        addMember(pid, account);
        for (const s of shares.values()) if (s.project === pid) s.owner = to;
        return { ok: true };
      },

      async submit(pid, o) {
        const p = projects.get(pid);
        if (!p || !role(pid, account)) return { ok: false, error: 'not-found' };
        const asked = o && o.version != null ? o.version : 0;
        if (!Number.isInteger(asked) || asked < 0) return { ok: false, error: 'no-version' };
        const v = asked ? p.versions.find((x) => x.version === asked) : top(p);
        if (!v) return { ok: false, error: 'no-version' };
        if (v.deleted) return { ok: false, error: 'deleted' };
        for (const [id, sub] of submissions) {
          if (sub.project === pid && sub.version === v.version) return { ok: true, id, version: v.version, state: sub.state };
        }
        const id = makeShareId();
        submissions.set(id, { project: pid, version: v.version, state: 'waiting', createdAt: now(), checkedAt: null, verdict: null });
        return { ok: true, id, version: v.version, state: 'waiting' };
      },

      async submissions(pid) {
        if (!role(pid, account)) return [];
        return [...submissions].filter(([, sub]) => sub.project === pid)
          .map(([id, sub]) => submissionView({ id, ...sub }))
          .sort((a, b) => b.version - a.version);
      },

      async publish(pid, o) {
        const p = projects.get(pid);
        const r = role(pid, account);
        if (!p || !r) return { ok: false, error: 'not-found' };
        if (r !== 'owner') return { ok: false, error: 'forbidden' };
        if (top(p).deleted) return { ok: false, error: 'deleted' };
        const words = normalizeListing(o);
        if (words.error) return { ok: false, error: words.error };
        const at = now();
        const was = listings.get(pid);
        listings.set(pid, { id: was ? was.id : makeShareId(), ...words, createdAt: was ? was.createdAt : at, updatedAt: at });
        // Publishing sends the project as it is now to be checked.
        await api.submit(pid, {});
        return { ok: true, listing: await api.listing(pid) };
      },

      async unpublish(pid) {
        if (role(pid, account) === 'owner') listings.delete(pid);
        return { ok: true };
      },

      async listing(pid) {
        const row = listings.get(pid);
        if (!row || !role(pid, account)) return null;
        return listingView(row, await api.submissions(pid));
      },

      async notices() {
        // Newest first; made in the same moment, the one made later first.
        return [...notices].filter(([, n]) => n.account === account).reverse().sort((a, b) => b[1].createdAt - a[1].createdAt)
          .slice(0, NOTICE_LIMIT).map(([id, n]) => noticeView({ id, project: n.project, facts: copy(n.facts), createdAt: n.createdAt, readAt: n.readAt }));
      },

      async markNotices(o) {
        const at = now();
        for (const id of noticeIds(o, 'read')) {
          const n = notices.get(id);
          if (n && n.account === account && !n.readAt) n.readAt = at;
        }
        for (const id of noticeIds(o, 'dismiss')) {
          const n = notices.get(id);
          if (n && n.account === account) notices.delete(id);
        }
        return { ok: true };
      },

      async settings() {
        const s = settings.get(account);
        if (!s) return null;
        const h = s.versions[s.versions.length - 1];
        return { version: h.version, values: copy(h.values) };
      },

      async commitSettings(req) {
        if (!req || typeof req.id !== 'string' || !req.id) return { ok: false, error: 'bad-commit' };
        const s = settings.get(account) || { versions: [], commits: new Map() };
        if (s.commits.has(req.id)) return { ok: true, version: s.commits.get(req.id), replay: true };
        const current = s.versions.length ? s.versions[s.versions.length - 1].version : 0;
        if (req.base !== current) {
          const h = s.versions[s.versions.length - 1];
          return { ok: false, head: h ? { version: h.version, values: copy(h.values) } : null };
        }
        if (!req.values || typeof req.values !== 'object' || Array.isArray(req.values)) return { ok: false, error: 'bad-settings' };
        if (!settings.has(account)) settings.set(account, s);
        const version = current + 1;
        s.versions.push({ version, values: copy(req.values), commit: req.id });
        s.commits.set(req.id, version);
        return { ok: true, version };
      },
    };
    return api;
  }

  /** What a link shows, to anyone (protocol.mjs `readShare`): null when there is no such link. */
  async function readShare(id) {
    if (!isShareId(id)) return null;
    const s = shares.get(id);
    if (!s) return null;
    const p = projects.get(s.project);
    if (!p || p.owner !== s.owner) return null;
    const v = s.version ? p.versions.find((x) => x.version === s.version) : top(p);
    if (!v || v.deleted) return null;
    const b = pool(s.owner);
    const texts = {};
    let size = 0;
    for (const f of v.manifest.files) {
      if (texts[f.hash] != null || !b.has(f.hash)) continue;
      texts[f.hash] = b.get(f.hash);
      size += bytes(texts[f.hash]);
    }
    if (size > shareBytes) return { error: 'too-large' };
    return shareView({ manifest: v.manifest, version: v.version, createdAt: v.createdAt, follows: !s.version, by: handleOf(s.owner) }, texts);
  }

  /** One listing as the Library reads it (protocol.mjs `libraryEntry`), the texts of its version when `withTexts`. */
  function entryOf(pid, row, withTexts) {
    const p = projects.get(pid);
    if (!p) return null;
    const subs = [...submissions].filter(([, sub]) => sub.project === pid)
      .map(([id, sub]) => submissionView({ id, ...sub })).sort((a, b) => b.version - a.version);
    const shown = listingView(row, subs).shown;
    if (!shown) return null;
    const v = p.versions.find((x) => x.version === shown.version);
    if (!v || v.deleted) return null;
    const handles = [handleOf(p.owner)].concat([...membersOf(pid)].sort((a, b) => a[1] - b[1]).map(([a]) => handleOf(a)));
    if (!withTexts) return libraryEntry({ row, shown, handles, manifest: v.manifest });
    const b = pool(p.owner);
    const texts = {};
    let size = 0;
    for (const f of v.manifest.files) {
      if (texts[f.hash] != null || !b.has(f.hash)) continue;
      texts[f.hash] = b.get(f.hash);
      size += bytes(texts[f.hash]);
    }
    if (size > shareBytes) return { error: 'too-large' };
    return libraryEntry({ row, shown, handles, manifest: v.manifest }, texts);
  }

  /**
   * A verdict reaches everyone on its project (docs/MARKETPLACE.md §5): one notice
   * each, the owner and the members; each keeps its newest NOTICE_LIMIT.
   */
  function noticeVerdict(sub, verdict) {
    const p = projects.get(sub.project);
    if (!p) return;
    const row = listings.get(sub.project);
    const facts = verdictFacts({ version: sub.version, verdict, title: row ? row.title : null });
    const people = [p.owner, ...[...membersOf(sub.project)].map(([a]) => a)];
    const at = now();
    for (const account of new Set(people)) {
      notices.set(makeShareId(), { account, project: sub.project, facts: copy(facts), createdAt: at, readAt: null });
      const mine = [...notices].filter(([, n]) => n.account === account).sort((a, b) => b[1].createdAt - a[1].createdAt);
      for (const [id] of mine.slice(NOTICE_LIMIT)) notices.delete(id);
    }
  }

  /** Every listed project, to anyone (docs/LIBRARY.md §6): newest first, a draft never. */
  async function readLibrary() {
    return [...listings].sort((a, b) => b[1].createdAt - a[1].createdAt)
      .map(([pid, row]) => entryOf(pid, row, false)).filter(Boolean).slice(0, LIBRARY_LIMIT);
  }

  /** One listed project with its files, to anyone: null when it is not listed. */
  async function readListing(id) {
    if (!isShareId(id)) return null;
    for (const [pid, row] of listings) if (row.id === id) return entryOf(pid, row, true);
    return null;
  }

  return {
    transport,
    readShare,
    readLibrary,
    readListing,

    /** For tests: a verdict posted for a submission, as the verifier would. False when it is not one. */
    postVerdict(id, verdict) {
      const sub = submissions.get(id);
      const v = checkVerdict(verdict);
      if (!sub || !v) return false;
      Object.assign(sub, { state: 'done', checkedAt: now(), verdict: v });
      noticeVerdict(sub, v);
      return true;
    },

    /** For tests: every version of a project, oldest first (copies), and who owns it. */
    history(pid) {
      const p = projects.get(pid);
      return p ? { owner: p.owner, versions: copy(p.versions) } : null;
    },

    /** For tests: every project id the server has, whoever owns it. */
    projectIds() {
      return [...projects.keys()].sort();
    },

    /** For tests: a text by hash from an account's pool. */
    text(account, h) {
      return pool(account).get(h);
    },

    /** For tests: a text the server no longer has, as pruning would leave it (docs/PERSIST.md §5.7). */
    forget(account, h) {
      pool(account).delete(h);
    },

    /** For tests: what an account holds, counted ({ projects, textBytes }). */
    usage(account) {
      return copy(used(account));
    },

    /** For tests: every settings version an account committed. */
    settingsHistory(account) {
      const s = settings.get(account);
      return s ? copy(s.versions) : [];
    },
  };
}
