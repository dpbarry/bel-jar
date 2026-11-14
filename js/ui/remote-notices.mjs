/**
 * Notices the server makes, in the bell (plan 06 m5, docs/MARKETPLACE.md §5).
 * A verdict reaches everyone on the project when the verifier posts it,
 * signed in or not; this puts the account's notices in the bell when the page
 * loads, and again whenever it comes back into view, and sends back what is
 * read or dismissed here, so it is read or gone on every device.
 *
 * The server keeps the facts (protocol.mjs `verdictFacts`); the words are
 * here, in `noticeRecord`, so the bell says them as it says its own.
 */
const g = typeof window !== 'undefined' ? window : globalThis;

/** Pulls closer together than this are one (focus and visibility often fire together). */
export const PULL_GAP_MS = 5000;

function versionWords(n) {
  return n ? 'Version ' + n : 'The version sent';
}

/**
 * A notice as a bell record: what it says, and the kind of card. `nameOf(pid)`
 * is the project's name in this browser, used when it is not published.
 */
export function noticeRecord(n, nameOf = () => null) {
  if (!n || n.kind !== 'verdict') return null;
  const name = n.title || nameOf(n.project) || 'A project';
  const listed = !!n.title && (n.level === 'checked' || n.level === 'types');
  const where = listed ? ' It’s in the Library.' : '';
  let title;
  let body;
  let kind;
  if (n.level === 'checked') {
    title = name + ' is Checked';
    body = versionWords(n.version) + ': Beluga checked types, coverage and termination.' + where;
    kind = 'success';
  } else if (n.level === 'types') {
    title = name + ' is Types only';
    body = versionWords(n.version) + ': ' + (n.reason || 'something it proves was not checked.') + where;
    kind = 'info';
  } else {
    title = 'Beluga refused ' + name;
    body = versionWords(n.version) + ': ' + (n.reason || 'Beluga refused it.');
    kind = 'error';
  }
  return {
    id: 'remote-' + n.id,
    origin: 'remote',
    remoteId: n.id,
    category: 'remote',
    source: 'verifier',
    kind,
    title,
    body,
    createdAt: n.at,
    readAt: n.readAt || null,
  };
}

/**
 * Keep the bell in step with the server. `opts` (all for tests; the page's own
 * by default): persist (Persist: notices, markNotices, projects), store (the
 * bell's store), signedIn () → bool, now.
 * Returns { pull(force), stop }.
 */
export function startRemoteNotices(opts = {}) {
  const P = opts.persist || g.Persist;
  const store = opts.store || (g.Notifications && g.Notifications.store);
  const signedIn = opts.signedIn || (() => !!(g.Account && typeof g.Account.user === 'function' && g.Account.user()));
  const now = opts.now || (() => Date.now());
  if (!P || !store || typeof P.notices !== 'function') return { pull: () => Promise.resolve(false), stop() {} };

  // What was read or dismissed here and not yet taken by the server: sent first at the next pull.
  const pending = { read: new Set(), dismiss: new Set() };
  let last = 0;
  let running = null;

  function nameOf(pid) {
    try {
      const p = (P.projects ? P.projects() : []).find((x) => x.id === pid);
      return p ? p.name : null;
    } catch (_) {
      return null;
    }
  }

  async function flush() {
    if (!pending.read.size && !pending.dismiss.size) return true;
    const o = { read: [...pending.read], dismiss: [...pending.dismiss] };
    try {
      const r = await P.markNotices(o);
      if (!r) return false;
      for (const id of o.read) pending.read.delete(id);
      for (const id of o.dismiss) pending.dismiss.delete(id);
      return true;
    } catch (_) {
      return false;
    }
  }

  const off = store.onRemote(({ read, dismiss }) => {
    for (const id of read) pending.read.add(id);
    for (const id of dismiss) {
      pending.dismiss.add(id);
      pending.read.delete(id);
    }
    flush();
  });

  async function pullNow() {
    if (!signedIn()) {
      store.applyRemote(null);
      return false;
    }
    await flush();
    let list;
    try {
      list = await P.notices();
    } catch (_) {
      return false;
    }
    // No server to ask (sync not started yet): nothing is known, so nothing changes.
    if (!Array.isArray(list)) return false;
    // One dismissed here and not yet taken stays gone; one read here stays read.
    const recs = list.filter((n) => !pending.dismiss.has(n.id)).map((n) => noticeRecord(n, nameOf)).filter(Boolean)
      .map((r) => (pending.read.has(r.remoteId) && !r.readAt ? Object.assign(r, { readAt: now() }) : r));
    store.applyRemote(recs);
    // The server answered: from here on, loading and coming back into view are when to ask, not sync's rounds.
    stopFollowingSync();
    return true;
  }

  function pull(force) {
    if (running) return running;
    if (!force && now() - last < PULL_GAP_MS) return Promise.resolve(false);
    last = now();
    running = pullNow().finally(() => { running = null; });
    return running;
  }

  const onVisible = () => { if (typeof document === 'undefined' || document.visibilityState === 'visible') pull(false); };
  const onAccount = () => pull(true);
  const listen = typeof g.addEventListener === 'function';
  if (listen) {
    g.addEventListener('beljar:account', onAccount);
    g.addEventListener('focus', onVisible);
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
  // Sync starting is when the server can first be asked: the summary changes then. Followed
  // only until the first answer, so a round of sync never costs a request of its own.
  let offSync = typeof P.onSyncSummary === 'function' ? P.onSyncSummary(() => pull(false)) : null;
  function stopFollowingSync() {
    if (typeof offSync === 'function') offSync();
    offSync = null;
  }

  return {
    pull,
    stop() {
      off();
      stopFollowingSync();
      if (listen) {
        g.removeEventListener('beljar:account', onAccount);
        g.removeEventListener('focus', onVisible);
      }
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
