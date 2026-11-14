/**
 * BelJar's Worker: the static site, plus the sync API (docs/PERSIST.md §5).
 *
 *   POST /api/sync/<method>   body { args: [...] }   →   { result }
 *
 * `<method>` is one of the protocol's (js/persist/sync/protocol.mjs); the
 * answers are the reference server's, from D1 and R2 (sync-store.mjs).
 *
 * Who is asking: the session cookie of someone signed in with GitHub
 * (auth.mjs, the /api/auth/* routes). For tests and local development only,
 * where the config sets DEV_ACCOUNT_HEADER = "yes" (server/wrangler.jsonc),
 * the `X-BelJar-Account` header names the account instead. Anywhere else
 * that header means nothing, and without a session every call gets 401.
 *
 * And the one read anyone may make (docs/PERSIST.md §5.12):
 *
 *   GET /api/share/<id>   what a link shows   →   200 { ... } | 404 | 413
 *   GET /s/<id>           the reading page (share.html) that asks it
 *   GET /j/<id>           an invite link (§5.13): to home, which joins and opens the project
 *   GET /api/library      every listed project (docs/LIBRARY.md §6)   →   200 [ ... ]
 *   GET /api/library/<id> one, with its files                         →   200 { ... } | 404 | 413
 *   GET /library[/<id>]   the Library: home's document, which reads the address
 *
 * Neither is cached (a revoked link is dead on the next load) and neither is
 * to be indexed.
 *
 * ⛔ Only same-site requests. A browser always sends Origin with a POST from
 * another site, and the JSON content type forces a preflight this Worker
 * never answers, so a cookie session can never be used from elsewhere.
 */
import { createSyncStore } from './sync-store.mjs';
import { handleAuth, sessionAccount } from './auth.mjs';
import { dailySweep } from './deletion.mjs';
import { TRANSPORT_METHODS } from '../js/persist/sync/protocol.mjs';
import { handleVerifier } from './verifier.mjs';

const METHODS = new Set(TRANSPORT_METHODS);
const ACCOUNT = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_BODY = 16 * 1024 * 1024;

function json(value, status = 200, extra) {
  return new Response(JSON.stringify(value), {
    status,
    headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, extra || {}),
  });
}

const NOINDEX = { 'x-robots-tag': 'noindex, nofollow' };

/** GET /api/share/<id>: what a link shows, to anyone. */
export async function handleShareRead(request, env, id) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method' }, 405, NOINDEX);
  try {
    const view = await createSyncStore({ db: env.DB, texts: env.TEXTS }).readShare(id);
    if (!view) return json({ error: 'not-found' }, 404, NOINDEX);
    if (view.error) return json({ error: view.error }, 413, NOINDEX);
    return json(view, 200, NOINDEX);
  } catch (err) {
    console.error('share', err && err.stack || err);
    return json({ error: 'server' }, 500, NOINDEX);
  }
}

/**
 * GET /library and /library/<id>: the Library, a view of home (docs/LIBRARY.md):
 * home's document, which reads the address and shows the Library or a record.
 * The folder /library/ holds the records' files (records.json, data/); those
 * are files, and the static site serves them.
 */
export async function libraryPage(request, env) {
  if (!env.ASSETS) return new Response('Not found', { status: 404 });
  const res = await env.ASSETS.fetch(new Request(new URL('/', request.url), { method: 'GET', headers: request.headers }));
  return new Response(res.body, res);
}

/** The Library's addresses: /library, and one segment under it that names no file. */
export const LIBRARY_PATH = /^\/library(?:\/(?!data\/?$)[^/.]+)?\/?$/;

/**
 * GET /api/library: every listed project, as the Library lists them; GET
 * /api/library/<id>: one, with the files of the version it shows (docs/LIBRARY.md §6).
 * To anyone, never kept: Unpublish takes a project out at once.
 */
export async function handleLibraryRead(request, env, id) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method' }, 405);
  try {
    const store = createSyncStore({ db: env.DB, texts: env.TEXTS });
    if (id == null) return json(await store.readLibrary());
    const entry = await store.readListing(id);
    if (!entry) return json({ error: 'not-found' }, 404);
    if (entry.error) return json({ error: entry.error }, 413);
    return json(entry);
  } catch (err) {
    console.error('library', err && err.stack || err);
    return json({ error: 'server' }, 500);
  }
}

/** GET /s/<id>: the reading page, whatever the id (it says when the link is no link). */
async function sharePage(request, env) {
  if (!env.ASSETS) return new Response('Not found', { status: 404 });
  const res = await env.ASSETS.fetch(new Request(new URL('/share', request.url), { method: 'GET', headers: request.headers }));
  const out = new Response(res.body, res);
  out.headers.set('x-robots-tag', 'noindex, nofollow');
  out.headers.set('cache-control', 'no-store');
  return out;
}

async function accountOf(request, env) {
  if (env.DEV_ACCOUNT_HEADER === 'yes') {
    const a = request.headers.get('x-beljar-account');
    if (a) return ACCOUNT.test(a) ? a : null;
  }
  return sessionAccount(request, env);
}

function sameSite(request) {
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin;
}

export async function handleSync(request, env, method) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (!METHODS.has(method)) return json({ error: 'unknown-method' }, 404);
  if (!sameSite(request)) return json({ error: 'cross-site' }, 403);
  if (!/^application\/json\b/.test(request.headers.get('content-type') || '')) return json({ error: 'content-type' }, 415);
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY) return json({ error: 'too-large' }, 413);
  const account = await accountOf(request, env);
  if (!account) return json({ error: 'signed-out' }, 401);
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return json({ error: 'bad-request' }, 400);
  }
  if (!body || !Array.isArray(body.args) || body.args.length > 3) return json({ error: 'bad-request' }, 400);
  const store = createSyncStore({ db: env.DB, texts: env.TEXTS });
  try {
    const result = await store.transport(account)[method](...body.args);
    return json({ result: result === undefined ? null : result });
  } catch (err) {
    console.error('sync', method, err && err.stack || err);
    return json({ error: 'server' }, 500);
  }
}

// The Beluga runtime, the files .assetsignore keeps out of the upload (the live
// site loads them from R2): the JS build, and each Wasm build's loader and the
// .wasm in the folder beside it.
const RUNTIME = /^\/(?:beluga_web\.bc\.js|beluga_web_wasm(?:_cps)?\.bc\.wasm\.js|beluga_web_wasm(?:_cps)?\.bc\.wasm\.assets\/[\w-]+\.wasm)$/;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const m = /^\/api\/sync\/([A-Za-z]+)$/.exec(url.pathname);
    if (m) return handleSync(request, env, m[1]);
    const shared = /^\/api\/share\/([^/]*)$/.exec(url.pathname);
    if (shared) return handleShareRead(request, env, shared[1]);
    if (/^\/s\/[^/]*\/?$/.test(url.pathname)) return sharePage(request, env);
    if (url.pathname === '/api/library') return handleLibraryRead(request, env, null);
    const listed = /^\/api\/library\/([^/]*)$/.exec(url.pathname);
    if (listed) return handleLibraryRead(request, env, listed[1]);
    // An invite link (docs/PERSIST.md §5.13): home joins the project and opens it.
    const join = /^\/j\/([A-Za-z0-9_-]{22})\/?$/.exec(url.pathname);
    if (join) {
      return new Response(null, { status: 302, headers: { location: '/?join=' + join[1], 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
    }
    // The verifier asks for work (docs/MARKETPLACE.md §2): there only with VERIFIER_SECRET set.
    const verifier = /^\/api\/verifier\/(claim|verdict)$/.exec(url.pathname);
    if (verifier) return handleVerifier(request, env, verifier[1]);
    if (url.pathname.startsWith('/api/auth/')) {
      const res = await handleAuth(request, env, url.pathname, sameSite, ctx);
      if (res) return res;
    }
    if (url.pathname.startsWith('/api/')) return json({ error: 'not-found' }, 404);
    if (LIBRARY_PATH.test(url.pathname) && (request.method === 'GET' || request.method === 'HEAD')) return libraryPage(request, env);
    // Local development only (server/wrangler.jsonc): `npm run dev` serves the
    // runtime from the working tree, so Beluga checks run here as they do live.
    // Production never sets DEV_RUNTIME_ORIGIN (tests/test-deploy-config.mjs).
    if (env.DEV_RUNTIME_ORIGIN && RUNTIME.test(url.pathname)) {
      return fetch(new URL(url.pathname + url.search, env.DEV_RUNTIME_ORIGIN));
    }
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
  },

  // The daily job (wrangler.jsonc `triggers`): finishes deletions, and lets
  // go of sessions past their time (deletion.mjs).
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(dailySweep(env, controller.scheduledTime || Date.now()));
  },
};
