/**
 * The verifier's side of the Worker (plan 06 m2, docs/MARKETPLACE.md §2).
 *
 * The verifier asks for work; nothing calls it. Two calls, each with the
 * secret only the Worker and the verifier hold (`VERIFIER_SECRET`):
 *
 *   POST /api/verifier/claim     {}                       → { job: null } | { job: { id, version, files, lease, leaseMs } }
 *   POST /api/verifier/verdict   { id, lease, verdict }   → { ok: true } | { ok: false, error }
 *
 * A claim takes the oldest waiting submission, or one whose lease ran out (the
 * verifier died mid-check, and the job is handed out again), in one
 * compare-and-set: two verifiers asking at once never get the same job. After
 * MAX_ATTEMPTS leases that ran out, the submission is done as Failed. A verdict
 * is kept only under the lease it was claimed with, and only once it passes
 * `checkVerdict` (protocol.mjs), and then everyone on the project has a notice of
 * it (sync-store.mjs `noticeVerdict`). Without a secret set, the routes are not there.
 */
import { LEASE_MS, MAX_ATTEMPTS, checkVerdict, stoppedVerdict, newShareId, sha256 } from '../js/persist/sync/protocol.mjs';
import { textPrefix, noticeVerdict } from './sync-store.mjs';

/**
 * @param {{ db: D1Database, texts: R2Bucket, now?: () => number, leaseMs?: number, maxAttempts?: number, newLease?: () => string }} o
 */
export function createVerifierQueue(o) {
  const db = o.db;
  const r2 = o.texts;
  const now = o.now || (() => Date.now());
  const leaseMs = o.leaseMs || LEASE_MS;
  const maxAttempts = o.maxAttempts || MAX_ATTEMPTS;
  const newLease = o.newLease || newShareId;

  async function finish(id, verdict, at) {
    await db.prepare("UPDATE submissions SET state = 'done', verdict = ?, checked_at = ?, lease = NULL WHERE id = ?")
      .bind(JSON.stringify(verdict), at, id).run();
    await noticeVerdict(db, { submission: id, verdict, at });
  }

  /** The files of one version, with their texts from the project's owner's pool; null when it is gone. */
  async function filesOf(project, version) {
    const p = await db.prepare('SELECT owner FROM projects WHERE id = ?').bind(project).first();
    const v = await db.prepare('SELECT deleted, manifest FROM versions WHERE project = ? AND version = ?').bind(project, version).first();
    if (!p || !v || v.deleted || !v.manifest) return null;
    const manifest = JSON.parse(v.manifest);
    const texts = new Map();
    await Promise.all([...new Set(manifest.files.map((f) => f.hash))].map(async (h) => {
      const obj = await r2.get(textPrefix(p.owner) + h);
      if (obj) texts.set(h, await obj.text());
    }));
    if (manifest.files.some((f) => !texts.has(f.hash))) return null;
    return manifest.files.map((f) => ({ path: f.path, text: texts.get(f.hash) }));
  }

  async function claim() {
    const at = now();
    // A submission whose leases ran out too often is done: it cannot hold the queue.
    // Its people hear so, as of any verdict (docs/MARKETPLACE.md §5).
    const stuck = await db.prepare("SELECT id FROM submissions WHERE state = 'checking' AND lease_until < ? AND attempts >= ?")
      .bind(at, maxAttempts).all();
    for (const { id } of stuck.results) {
      const r = await db.prepare("UPDATE submissions SET state = 'done', verdict = ?, checked_at = ?, lease = NULL "
        + "WHERE id = ? AND state = 'checking' AND lease_until < ? AND attempts >= ?")
        .bind(JSON.stringify(stoppedVerdict(at)), at, id, at, maxAttempts).run();
      if (r.meta.changes === 1) await noticeVerdict(db, { submission: id, verdict: stoppedVerdict(at), at });
    }
    for (let tries = 0; tries < 5; tries += 1) {
      const next = await db.prepare("SELECT id, project, version FROM submissions WHERE state = 'waiting' "
        + "OR (state = 'checking' AND lease_until < ?) ORDER BY created_at LIMIT 1").bind(at).first();
      if (!next) return null;
      const lease = newLease();
      const took = await db.prepare("UPDATE submissions SET state = 'checking', lease = ?, lease_until = ?, attempts = attempts + 1 "
        + "WHERE id = ? AND (state = 'waiting' OR (state = 'checking' AND lease_until < ?))")
        .bind(lease, at + leaseMs, next.id, at).run();
      // Another verifier took it between the two: look again.
      if (took.meta.changes !== 1) continue;
      const files = await filesOf(next.project, next.version);
      if (!files) {
        await finish(next.id, {
          level: 'failed', label: 'Failed', runtime: null, at, log: '',
          reasons: [{ file: null, line: null, theorem: null, words: 'That version is no longer there to check.' }],
        }, at);
        continue;
      }
      return { id: next.id, version: next.version, files, lease, leaseMs };
    }
    return null;
  }

  async function post(id, lease, verdict) {
    const v = checkVerdict(verdict);
    if (!v) return { ok: false, error: 'bad-verdict' };
    if (typeof id !== 'string' || typeof lease !== 'string') return { ok: false, error: 'lease' };
    const at = now();
    const r = await db.prepare("UPDATE submissions SET state = 'done', verdict = ?, checked_at = ?, lease = NULL "
      + "WHERE id = ? AND lease = ? AND state = 'checking'").bind(JSON.stringify(v), at, id, lease).run();
    if (r.meta.changes !== 1) return { ok: false, error: 'lease' };
    // The first notice the server makes (docs/MARKETPLACE.md §5): everyone on the project hears it.
    await noticeVerdict(db, { submission: id, verdict: v, at });
    return { ok: true };
  }

  return { claim, post };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

/** The secret, compared through its hash: the time taken says nothing about how much of it matched. */
async function sameSecret(given, secret) {
  if (typeof given !== 'string' || !given) return false;
  return (await sha256(given)) === (await sha256(secret));
}

/** POST /api/verifier/claim and /api/verifier/verdict. */
export async function handleVerifier(request, env, which) {
  if (!env.VERIFIER_SECRET) return json({ error: 'not-found' }, 404);
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const token = String(request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!(await sameSecret(token, env.VERIFIER_SECRET))) return json({ error: 'unauthorized' }, 401);
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ error: 'bad-request' }, 400);
  }
  const queue = createVerifierQueue({ db: env.DB, texts: env.TEXTS });
  try {
    if (which === 'claim') return json({ job: await queue.claim() });
    return json(await queue.post(body && body.id, body && body.lease, body && body.verdict));
  } catch (err) {
    console.error('verifier', which, err && err.stack || err);
    return json({ error: 'server' }, 500);
  }
}
