// What sync says to the server, and what the server must do with it
// (js/persist/sync/protocol.mjs, js/persist/sync/memory-server.mjs,
// docs/PERSIST.md §5). The memory server is the reference a real server is
// held to, so its rules are pinned here one by one.
import {
  canonicalJson, sha256, isHash, emptyManifest, normalizeManifest, manifestOf, sameManifest, versionsLimit, VERSIONS_PAGE, VERSIONS_MAX,
} from '../js/persist/sync/protocol.mjs';
import fs from 'node:fs';
import { createMemoryServer } from '../js/persist/sync/memory-server.mjs';
import { sha256Now } from './_sync-env.mjs';
import { serverRules, quotaRules, shareRules, shareLimitRules, memberRules, submitRules, publishRules } from './_sync-protocol-suite.mjs';
import { isShareId, newShareId, shareVersion, SHARE_ID, MEMBER_LIMIT, normalizeHandle } from '../js/persist/sync/protocol.mjs';

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}

// ── canonical JSON, hashes ───────────────────────────────────────────────────
expect(canonicalJson({ b: 1, a: [2, { d: 3, c: 4 }] }) === '{"a":[2,{"c":4,"d":3}],"b":1}', 'keys are sorted at every depth; arrays keep their order');
expect(canonicalJson({ a: undefined, b: null }) === '{"b":null}', 'undefined is absent, as in JSON');
expect((await sha256('λ proof\n')) === sha256Now('λ proof\n'), 'the browser hash is SHA-256 of the UTF-8 bytes');
expect((await sha256('')) === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'the empty text has the well-known hash');
expect(isHash(sha256Now('x')) && !isHash('ABC') && !isHash(sha256Now('x').toUpperCase()), 'a hash is 64 lowercase hex digits');

// ── manifests ────────────────────────────────────────────────────────────────
const h = (t) => sha256Now(t);
const good = { v: 1, name: 'P', createdAt: 5, files: [{ id: 'f1', path: 'a.bel', hash: h('a') }], folders: ['z', 'a'], suites: { '': ['x.cfg'], lib: [] } };
const m = normalizeManifest(good);
expect(m && JSON.stringify(m.folders) === '["a","z"]', 'folders are sorted: their order means nothing');
expect(m && !('lib' in m.suites), 'an empty suite list is no entry');
expect(normalizeManifest({ ...good, v: 2 }) === null, 'another manifest version is refused, not guessed at');
expect(normalizeManifest({ ...good, files: [...good.files, { id: 'f1', path: 'b.bel', hash: h('b') }] }) === null, 'two entries with one id: refused whole');
expect(normalizeManifest({ ...good, files: [...good.files, { id: 'f2', path: 'a.bel', hash: h('b') }] }) === null, 'two files at one path: refused whole');
expect(normalizeManifest({ ...good, files: [{ id: 'f1', path: 'a.bel', hash: 'nope' }] }) === null, 'a file without a real hash: refused whole');
expect(normalizeManifest(null) === null && normalizeManifest({}) === null, 'not a manifest at all: refused');
const local = manifestOf({ name: 'P', createdAt: 5 }, { files: [{ id: 'f1', name: 'a.bel' }], folders: ['z', 'a'], suites: { '': ['x.cfg'] } }, { f1: h('a') });
expect(sameManifest(local, m), 'a project as it stands locally hashes to the same manifest as the one sent');
expect(!sameManifest(local, { ...m, name: 'Q' }), 'a different name is a different manifest');
expect(sameManifest(emptyManifest(), normalizeManifest(emptyManifest())), 'the empty manifest is a manifest');

// ── the server's rules (shared with the Worker: tests/_sync-protocol-suite.mjs) ──
const server = createMemoryServer({ hash: (t) => Promise.resolve(sha256Now(t)) });
await serverRules({ dean: server.transport('u_dean'), other: server.transport('u_other') }, expect);
const hist = server.history('p1');
expect(hist.owner === 'u_dean' && hist.versions.map((v) => `${v.version}/${v.base}`).join() === '1/0,2/1,3/2,4/3', 'history is a line');

// Links anyone can read (docs/PERSIST.md §5.12), on the reference server.
{
  const ids = new Set();
  for (let i = 0; i < 2000; i++) ids.add(newShareId());
  expect(ids.size === 2000 && [...ids].every((id) => SHARE_ID.test(id) && isShareId(id)), 'a link address is 22 base64url characters, new every time');
  expect(!isShareId('a'.repeat(21)) && !isShareId('a'.repeat(23)) && !isShareId('a'.repeat(21) + '=') && !isShareId(null), 'and nothing else is one');
  expect(shareVersion({}) === 0 && shareVersion({ version: 3 }) === 3 && shareVersion({ version: -1 }) === null && shareVersion({ version: 1.5 }) === null,
    'version 0 is the project link');
  const handles = { u_dean: 'dean' };
  const linked = createMemoryServer({ hash: (t) => Promise.resolve(sha256Now(t)), handleOf: (a) => handles[a] || null });
  await shareRules({ dean: linked.transport('u_dean'), other: linked.transport('u_other'), read: linked.readShare }, expect, isShareId);
  const limited = createMemoryServer({ hash: (t) => Promise.resolve(sha256Now(t)), shareLimit: 3, shareBytes: 10 });
  await shareLimitRules({ dean: limited.transport('u_dean'), read: limited.readShare }, expect);
  const one = await linked.transport('u_dean').share('s1', { version: 2 });
  expect((await linked.readShare(one.id)).by === 'dean', 'a link says who shared it, by handle');
}

// Collaborators (docs/PERSIST.md §5.13), on the reference server.
{
  const handles = { u_dean: 'dean', u_other: 'other' };
  const opts = {
    hash: (t) => Promise.resolve(sha256Now(t)),
    handleOf: (a) => handles[a] || null,
    accountOf: (h) => Object.keys(handles).find((a) => handles[a] === h) || null,
  };
  const shared = createMemoryServer(opts);
  await memberRules({
    dean: shared.transport('u_dean'), other: shared.transport('u_other'), newbie: shared.transport('u_newbie'),
    signUp: async (account, handle) => { handles[account] = handle; },
  }, expect, isShareId);
  expect(shared.history('m1').owner === 'u_other', 'handed over, the server records the new owner');

  // Ten people at most, the owner and invitations waiting included.
  const small = createMemoryServer({ ...opts, memberLimit: 3 });
  const d = small.transport('u_dean');
  await d.commit('q', { id: 'q1', base: 0, manifest: { v: 1, name: 'Q', createdAt: 1, files: [], folders: [], suites: {} } });
  const asked = [await d.invite('q', 'other'), await d.invite('q', 'someone'), await d.invite('q', 'anyone')];
  expect(asked[0].ok && asked[1].ok && asked[2].error === 'too-many', `the owner and two more, then too many (${JSON.stringify(asked)})`);
  const join = await d.inviteLink('q');
  expect((await small.transport('u_late').join(join.id)).error === 'too-many', 'an invite link counts against the limit too');
  expect(MEMBER_LIMIT === 10 && normalizeHandle('@Dean-B') === 'dean-b' && normalizeHandle('-x') === null
    && normalizeHandle('a--b') === null && normalizeHandle('a'.repeat(40)) === null, 'ten people; handles read as GitHub writes them');
}

// Submissions (docs/MARKETPLACE.md §2), on the reference server, and a verdict as the verifier posts one.
{
  const checked = createMemoryServer({ hash: (t) => Promise.resolve(sha256Now(t)) });
  const dean = checked.transport('u_dean');
  await submitRules({ dean, other: checked.transport('u_other') }, expect);
  await dean.commit('w1', { id: 'w1-1', base: 0, manifest: { v: 1, name: 'W', createdAt: 1, files: [], folders: [], suites: {} } });
  const s = await dean.submit('w1', {});
  expect(!checked.postVerdict(s.id, { level: 'proved', label: 'Proved', reasons: [] }), 'a verdict of a level there is not is refused');
  expect(checked.postVerdict(s.id, { level: 'types', label: 'Types only', reasons: [{ words: 'x has no totality declaration.' }], runtime: { build: 'wasm-cps' }, at: 5, log: 'ok' }),
    'a verdict as js/verify/verdict.mjs makes one is kept');
  const got = (await dean.submissions('w1'))[0];
  expect(got.state === 'done' && got.level === 'types' && got.label === 'Types only' && got.reasons[0].words === 'x has no totality declaration.' && got.checkedAt > 0,
    `and the submission is done, with its level and reasons (${JSON.stringify(got)})`);
}

// A verdict reaches everyone on the project (docs/MARKETPLACE.md §5): the owner and a member, not a stranger.
{
  const handles = { u_dean: 'dean', u_mia: 'mia' };
  const team = createMemoryServer({
    hash: (t) => Promise.resolve(sha256Now(t)),
    handleOf: (a) => handles[a] || null,
    accountOf: (h) => Object.keys(handles).find((a) => handles[a] === h) || null,
  });
  const dean = team.transport('u_dean');
  await dean.commit('t1', { id: 't1-1', base: 0, manifest: { v: 1, name: 'T', createdAt: 1, files: [], folders: [], suites: {} } });
  expect((await dean.invite('t1', 'mia')).ok, 'a member');
  const s = await dean.submit('t1', {});
  team.postVerdict(s.id, { level: 'checked', label: 'Checked', reasons: [], runtime: null, at: 1, log: '' });
  const mine = await dean.notices();
  const hers = await team.transport('u_mia').notices();
  expect(mine.length === 1 && hers.length === 1 && hers[0].level === 'checked' && hers[0].title === null && mine[0].id !== hers[0].id,
    'the owner and the member each have the verdict, as notices of their own (no listing: no title)');
  expect((await team.transport('u_stranger').notices()).length === 0, 'and nobody else');
  await team.transport('u_mia').markNotices({ dismiss: [hers[0].id] });
  expect((await dean.notices()).length === 1, 'dismissing hers leaves his');
}

// Publishing (docs/MARKETPLACE.md §3), on the reference server.
{
  const pub = createMemoryServer({ hash: (t) => Promise.resolve(sha256Now(t)) });
  await publishRules({ dean: pub.transport('u_dean'), other: pub.transport('u_other'), postVerdict: async (id, v) => pub.postVerdict(id, v), library: pub }, expect);
}

// What an account may hold, on a server made with small limits (plan v6 c10).
{
  const small = createMemoryServer({ hash: (t) => Promise.resolve(sha256Now(t)), quota: { projects: 2, textBytes: 20 } });
  await quotaRules({ dean: small.transport('u_dean'), other: small.transport('u_other') }, expect);
  const u = small.usage('u_dean');
  expect(u.projects === 2 && u.textBytes === 10, `and the count is what the account holds: two projects, ten bytes (${JSON.stringify(u)})`);
}

// A history page is bounded, whatever a client asks (Version history, plan v6 c6),
// and both servers ask the one rule for it.
expect(VERSIONS_PAGE === 50 && VERSIONS_MAX === 200 && versionsLimit(undefined) === 50 && versionsLimit(-3) === 50 && versionsLimit(1.5) === 50
  && versionsLimit(7) === 7 && versionsLimit(1000) === 200, 'a page of history is 50 by default, never more than 200');
for (const f of ['js/persist/sync/memory-server.mjs', 'server/sync-store.mjs']) {
  const src = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const at = src.indexOf('async versions(');
  expect(at > 0 && src.slice(at, at + 1200).includes('versionsLimit(o && o.limit)'), `${f} bounds its pages by that rule`);
}

console.log(`OK sync protocol (${n} checks: canonical JSON, hashes, manifests, and every server rule)`);
