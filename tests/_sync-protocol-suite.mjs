// The sync server's rules, as a suite any server is held to: the reference
// server in memory (tests/test-sync-protocol.mjs) and the Worker on D1 and R2
// (tests/test-sync-worker.mjs). Only the protocol's own methods are used, so
// what passes here is what a device can rely on (docs/PERSIST.md §5.7).
//
// `dean` and `other` are transports for two accounts on one fresh server.
import { sha256Now } from './_sync-env.mjs';

const h = (t) => sha256Now(t);

export async function serverRules({ dean, other }, expect) {
  const manifest = (files, name = 'P') => ({ v: 1, name, createdAt: 1, files, folders: [], suites: {} });
  const fa = { id: 'f1', path: 'a.bel', hash: h('alpha') };

  expect(JSON.stringify(await dean.missing('p1', [h('alpha'), h('alpha')])) === JSON.stringify([h('alpha')]), 'missing names each absent text once');
  let r = await dean.commit('p1', { id: 'c1', base: 0, manifest: manifest([fa]) });
  expect(!r.ok && JSON.stringify(r.missing) === JSON.stringify([h('alpha')]), 'a manifest may only name texts the server has');
  r = await dean.putBlobs('p1', { [h('alpha')]: 'not alpha' });
  expect(!r.ok && r.error === 'bad-text', 'a text that does not hash to its name is refused');
  r = await dean.putBlobs('p1', { [h('alpha')]: 'alpha' });
  expect(r.ok, 'a text that hashes to its name is taken');
  r = await dean.commit('p1', { id: 'c1', base: 0, manifest: manifest([fa]) });
  expect(r.ok && r.version === 1, 'the first commit makes version 1');
  r = await dean.commit('p1', { id: 'c1', base: 0, manifest: manifest([fa]) });
  expect(r.ok && r.version === 1 && r.replay, 'the same commit again answers with the version it made: nothing is committed twice');
  r = await dean.commit('p1', { id: 'c2', base: 0, manifest: manifest([fa], 'Q') });
  expect(!r.ok && r.head && r.head.version === 1 && r.head.manifest.name === 'P', 'a commit over a version that is no longer the head is refused, with the head');
  r = await dean.commit('p1', { id: 'c3', base: 1, manifest: manifest([fa], 'Q') });
  expect(r.ok && r.version === 2, 'over the head, it lands');
  r = await dean.commit('p1', { id: 'c4', base: 2, manifest: { v: 1, name: 'P', files: [fa, { ...fa, id: 'f2' }] } });
  expect(!r.ok && r.error === 'bad-manifest', 'a malformed manifest is refused');
  const head = await dean.head('p1');
  expect(head.version === 2 && !head.deleted && head.manifest.name === 'Q' && head.commit === 'c3', 'the head carries its version, manifest and the commit that made it');
  head.manifest.name = 'mutated';
  expect((await dean.head('p1')).manifest.name === 'Q', 'answers are copies: a client cannot reach into the server');
  expect(JSON.stringify(await dean.heads()) === JSON.stringify([{ id: 'p1', version: 2, deleted: false }]), 'heads lists the account\'s projects');
  const withSettings = await dean.heads({ settings: true });
  expect(JSON.stringify(withSettings) === JSON.stringify({ projects: [{ id: 'p1', version: 2, deleted: false }], settings: 0 }),
    `asked, the list says where the settings are too (0: none yet), so an idle round is one request (${JSON.stringify(withSettings)})`);
  expect((await dean.blobs('p1', [h('alpha'), h('nothing')]))[h('alpha')] === 'alpha', 'texts come back by hash; unknown ones are absent');

  // Another account can neither see nor touch it.
  expect((await other.head('p1')) === null, 'another account cannot learn the project exists');
  expect(!(await other.heads()).length, 'nor list it');
  expect(!Object.keys(await other.blobs('p1', [h('alpha')])).length, 'nor read its texts');
  r = await other.commit('p1', { id: 'x1', base: 2, manifest: manifest([]) });
  expect(!r.ok && r.error === 'forbidden', 'nor commit to it');
  r = await other.remove('p1', { id: 'x2', base: 2 });
  expect(!r.ok && r.error === 'forbidden', 'nor delete it');
  r = await other.putBlobs('p1', { [h('beta')]: 'beta' });
  expect(!r.ok && r.error === 'forbidden', 'nor add texts under it');
  expect(JSON.stringify(await other.missing('p2', [h('alpha')])) === JSON.stringify([h('alpha')]),
    'texts are pooled per account: another account holding the same file learns nothing');

  // Deleting is a version too.
  r = await dean.remove('p1', { id: 'd1', base: 1 });
  expect(!r.ok && r.head.version === 2, 'a delete over an old version is refused');
  r = await dean.remove('p1', { id: 'd1', base: 2 });
  expect(r.ok && r.version === 3, 'a delete over the head makes a version');
  r = await dean.remove('p1', { id: 'd1', base: 2 });
  expect(r.ok && r.version === 3 && r.replay, 'and is answered the same way twice');
  const gone = await dean.head('p1');
  expect(gone.deleted && gone.manifest === null && gone.version === 3, 'the head says it was deleted');
  expect(JSON.stringify(await dean.heads()) === JSON.stringify([{ id: 'p1', version: 3, deleted: true }]), 'heads says so too, so other devices learn it');
  r = await dean.commit('p1', { id: 'c5', base: 3, manifest: manifest([fa], 'Back') });
  expect(r.ok && r.version === 4, 'a commit over the deletion brings it back (an edit beats a delete)');

  // Settings.
  expect((await dean.settings()) === null, 'no settings until some are committed');
  r = await dean.commitSettings({ id: 's1', base: 0, values: { theme: 'light' } });
  expect(r.ok && r.version === 1, 'settings commit like projects');
  r = await dean.commitSettings({ id: 's1', base: 0, values: { theme: 'light' } });
  expect(r.ok && r.version === 1 && r.replay, 'and replay like them');
  r = await dean.commitSettings({ id: 's2', base: 0, values: { theme: 'dark' } });
  expect(!r.ok && r.head.version === 1 && r.head.values.theme === 'light', 'and are compare-and-swapped like them');
  expect((await other.settings()) === null, 'settings are per account');
  expect((await dean.heads({ settings: true })).settings === 1 && (await other.heads({ settings: true })).settings === 0,
    'and the list carries the account\'s own settings version, nobody else\'s');

  // A push is one request: the texts travel with the commit (protocol.mjs).
  const fb = { id: 'f1', path: 'b.bel', hash: h('bravo') };
  const fc = { id: 'f2', path: 'c.bel', hash: h('charlie') };
  const fd = { id: 'f3', path: 'd.bel', hash: h('delta') };
  r = await dean.commit('p3', { id: 't1', base: 0, manifest: manifest([fb]), texts: { [h('bravo')]: 'bravo' } });
  expect(r.ok && r.version === 1, 'a commit that carries the texts it names lands in one request');
  expect((await dean.blobs('p3', [h('bravo')]))[h('bravo')] === 'bravo', 'and the texts it carried are stored');
  r = await dean.commit('p3', { id: 't2', base: 1, manifest: manifest([fb, fc]), texts: { [h('charlie')]: 'not charlie' } });
  expect(!r.ok && r.error === 'bad-text' && (await dean.head('p3')).version === 1, 'a carried text that does not hash to its name refuses the commit, and nothing moves');
  r = await dean.commit('p3', { id: 't3', base: 1, manifest: manifest([fb, fc, fd]), texts: { [h('charlie')]: 'charlie' } });
  expect(!r.ok && JSON.stringify(r.missing) === JSON.stringify([h('delta')]), 'what it still lacks, it was not sent, is answered as missing');
  expect(JSON.stringify(await dean.missing('p3', [h('charlie')])) === '[]', 'and the texts it did carry are kept for the next try');
  r = await dean.commit('p3', { id: 't3', base: 1, manifest: manifest([fb, fc, fd]), texts: { [h('delta')]: 'delta' } });
  expect(r.ok && r.version === 2, 'sent again with the rest, it lands');
  r = await dean.commit('p3', { id: 't3', base: 1, manifest: manifest([fb, fc, fd]), texts: { [h('foxtrot')]: 'not foxtrot' } });
  expect(r.ok && r.version === 2 && r.replay, 'a commit seen before is answered as before, whatever it carries');
  r = await dean.commit('p3', { id: 't4', base: 2, manifest: manifest([fb]), texts: { [h('echo')]: 'echo' } });
  expect(r.ok && JSON.stringify(await dean.missing('p3', [h('echo')])) === JSON.stringify([h('echo')]), 'a carried text the manifest does not name is not kept');
  r = await other.commit('p3', { id: 'x3', base: 3, manifest: manifest([fb]), texts: { [h('golf')]: 'golf' } });
  expect(!r.ok && r.error === 'forbidden' && JSON.stringify(await other.missing('p9', [h('golf')])) === JSON.stringify([h('golf')]),
    'and another account can carry nothing into it');

  // Version history: every version is read back, newest first (plan v6 c6).
  const hist = await dean.versions('p1');
  expect(JSON.stringify(hist.map((v) => [v.version, v.deleted, v.name, v.files])) === JSON.stringify([[4, false, 'Back', 1], [3, true, null, 0], [2, false, 'Q', 1], [1, false, 'P', 1]]),
    `the history lists every version, newest first, deletions too (${JSON.stringify(hist)})`);
  expect(hist.every((v) => Number.isFinite(v.createdAt) && v.createdAt > 0) && hist[0].createdAt >= hist[3].createdAt,
    'each with when it was made');
  const page = await dean.versions('p1', { before: 4, limit: 2 });
  expect(JSON.stringify(page.map((v) => v.version)) === '[3,2]', 'a page at a time: the ones below `before`, as many as asked');
  expect((await dean.versions('p1', { limit: 1000 })).length === 4 && (await dean.versions('p1', { limit: -3 })).length === 4,
    'a page size out of bounds is held to its bounds');
  const old = await dean.version('p1', 2);
  expect(old && old.version === 2 && !old.deleted && old.manifest.name === 'Q' && old.manifest.files[0].hash === h('alpha'),
    'one version reads back whole');
  expect((await dean.blobs('p1', [old.manifest.files[0].hash]))[h('alpha')] === 'alpha', 'and its texts are still there to read');
  const was = await dean.version('p1', 3);
  expect(was.deleted && was.manifest === null, 'a deletion reads as one');
  expect((await dean.version('p1', 9)) === null && (await dean.version('p1', 'x')) === null, 'a version that never was is null');
  old.manifest.name = 'mutated';
  expect((await dean.version('p1', 2)).manifest.name === 'Q', 'and is a copy');
  expect(!(await other.versions('p1')).length && (await other.version('p1', 1)) === null,
    'another account can read none of it, nor learn there is any');

}

/**
 * What an account may hold (plan v6 c10), on a server made with small limits:
 * { projects: 2, textBytes: 20 }. `dean` and `other` are two accounts on it.
 */
export async function quotaRules({ dean, other }, expect) {
  const manifest = (files, name = 'Q') => ({ v: 1, name, createdAt: 1, files, folders: [], suites: {} });
  let r = await dean.commit('q1', { id: 'q1-1', base: 0, manifest: manifest([]) });
  expect(r.ok, 'a first project');
  r = await dean.commit('q2', { id: 'q2-1', base: 0, manifest: manifest([]) });
  expect(r.ok, 'a second, the most this account may have');
  r = await dean.commit('q3', { id: 'q3-1', base: 0, manifest: manifest([]) });
  expect(!r.ok && r.error === 'quota-projects' && (await dean.head('q3')) === null, 'a third is refused, and said why: nothing is made');
  r = await dean.commit('q2', { id: 'q2-2', base: 1, manifest: manifest([], 'edited') });
  expect(r.ok, 'a project already there goes on: the limit is on making one');
  r = await dean.remove('q1', { id: 'q1-d', base: 1 });
  expect(r.ok, 'deleting one');
  r = await dean.commit('q3', { id: 'q3-1', base: 0, manifest: manifest([]) });
  expect(r.ok, 'frees its place: the new one is taken now');
  r = await dean.commit('q4', { id: 'q4-1', base: 0, manifest: manifest([]) });
  expect(!r.ok && r.error === 'quota-projects', 'and the next is refused again');
  r = await other.commit('q9', { id: 'q9-1', base: 0, manifest: manifest([]) });
  expect(r.ok, 'another account counts its own');

  const ten = 'a'.repeat(10);
  const eleven = 'b'.repeat(11);
  r = await dean.putBlobs('q2', { [h(ten)]: ten });
  expect(r.ok, 'ten bytes of text, under the twenty this account may store');
  r = await dean.putBlobs('q2', { [h(ten)]: ten });
  expect(r.ok, 'the same text again is not counted twice: it is held once');
  r = await dean.putBlobs('q2', { [h(eleven)]: eleven });
  expect(!r.ok && r.error === 'quota-texts' && JSON.stringify(await dean.missing('q2', [h(eleven)])) === JSON.stringify([h(eleven)]),
    'eleven more would pass the limit: refused, said why, and nothing of it kept');
  r = await dean.commit('q2', {
    id: 'q2-3', base: 2, texts: { [h(eleven)]: eleven },
    manifest: manifest([{ id: 'f', path: 'f.bel', hash: h(eleven) }]),
  });
  expect(!r.ok && r.error === 'quota-texts' && (await dean.head('q2')).version === 2, 'a commit carrying them is refused the same way, and its head stays');
  r = await other.putBlobs('q9', { [h(eleven)]: eleven });
  expect(r.ok, 'while another account stores them under its own limit');
}

/**
 * Links anyone can read (docs/PERSIST.md §5.12). `read(id)` is the public
 * read: what the link shows, or null. `dean` and `other` are two accounts.
 */
export async function shareRules({ dean, other, read }, expect, isShareId) {
  const manifest = (files, name = 'Shared') => ({ v: 1, name, createdAt: 1, files, folders: ['empty'], suites: {} });
  const fa = (t) => ({ id: 'fa', path: 'a.bel', hash: h(t) });
  const fb = { id: 'fb', path: 'lib/b.bel', hash: h('bee') };
  let r = await dean.commit('s1', { id: 's1-1', base: 0, manifest: manifest([fa('one')]), texts: { [h('one')]: 'one' } });
  expect(r.ok && r.version === 1, 'a project to share');
  r = await dean.commit('s1', { id: 's1-2', base: 1, manifest: manifest([fa('two'), fb]), texts: { [h('two')]: 'two', [h('bee')]: 'bee' } });
  expect(r.ok && r.version === 2, 'and its second version');
  // A text the account holds that no version of s1 names: never reachable through a link of s1.
  r = await dean.commit('s9', { id: 's9-1', base: 0, manifest: manifest([{ id: 'x', path: 'secret.bel', hash: h('secret') }], 'Private'), texts: { [h('secret')]: 'secret' } });
  expect(r.ok, 'and another project of the same account');

  const link = await dean.share('s1', {});
  expect(link.ok && isShareId(link.id) && link.version === 0 && link.createdAt > 0, `the project link: an address of 22 characters (${JSON.stringify(link)})`);
  const again = await dean.share('s1', { version: 0 });
  expect(again.ok && again.id === link.id, 'asked again, the same link: a retry never makes two');
  let seen = await read(link.id);
  expect(seen && JSON.stringify(Object.keys(seen).sort()) === JSON.stringify(['by', 'files', 'folders', 'follows', 'name', 'suites', 'updatedAt', 'version']),
    `a reader gets the name, who shared it, the version, when, the files and the active suites: no project id, no account (${seen && Object.keys(seen)})`);
  expect(seen.name === 'Shared' && seen.version === 2 && seen.follows === true && seen.updatedAt > 0
    && JSON.stringify(seen.files) === JSON.stringify([{ path: 'a.bel', text: 'two' }, { path: 'lib/b.bel', text: 'bee' }])
    && JSON.stringify(seen.folders) === '["empty"]',
    `the project link shows the head, its files in order with their texts (${JSON.stringify(seen)})`);
  expect(!JSON.stringify(seen).includes('secret') && !JSON.stringify(seen).includes('u_dean'), 'and nothing of another project, nor the account id');

  const fixed = await dean.share('s1', { version: 1 });
  expect(fixed.ok && isShareId(fixed.id) && fixed.id !== link.id && fixed.version === 1, 'a version link is a link of its own');
  const v1 = (await dean.versions('s1')).find((v) => v.version === 1);
  expect(fixed.versionAt === v1.createdAt && link.versionAt === 0, `it says when its version was made (${fixed.versionAt}, ${v1.createdAt})`);
  expect((await dean.share('s1', { version: 1 })).id === fixed.id, 'one per version');
  seen = await read(fixed.id);
  expect(seen && seen.version === 1 && seen.follows === false && JSON.stringify(seen.files) === JSON.stringify([{ path: 'a.bel', text: 'one' }]),
    'it shows that version, and only its files');
  const list = await dean.shares('s1');
  expect(JSON.stringify(list.map((l) => [l.id, l.version])) === JSON.stringify([[link.id, 0], [fixed.id, 1]]) && list.every((l) => l.createdAt > 0) && list[1].versionAt === v1.createdAt,
    `the project's links: the project link first (${JSON.stringify(list)})`);

  r = await dean.commit('s1', { id: 's1-3', base: 2, manifest: manifest([fa('three'), fb]), texts: { [h('three')]: 'three' } });
  expect(r.ok && r.version === 3, 'an edit');
  seen = await read(link.id);
  expect(seen.version === 3 && seen.files[0].text === 'three', 'the project link follows it');
  expect((await read(fixed.id)).files[0].text === 'one', 'the version link does not');

  expect((await dean.share('s1', { version: 99 })).error === 'no-version' && (await dean.share('s1', { version: -1 })).error === 'no-version'
    && (await dean.share('s1', { version: 'x' })).error === 'no-version', 'a version that never was cannot be shared');
  expect((await dean.share('nothing', {})).error === 'not-found', 'nor a project the cloud does not have');
  expect(!(await other.shares('s1')).length, 'another account cannot list the links');
  r = await other.share('s1', {});
  expect(!r.ok && r.error === 'not-found', 'nor make one: the project reads as not there');
  expect((await other.unshare('s1', link.id)).ok && (await read(link.id)) && (await dean.shares('s1')).length === 2, 'nor revoke one');
  const flipped = link.id.replace(/[A-Za-z]/, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
  expect((await read('nope')) === null && (await read('A'.repeat(22))) === null && (flipped === link.id || (await read(flipped)) === null),
    'an address that is no link reads as nothing');

  expect((await dean.unshare('s1', link.id)).ok && (await read(link.id)) === null, 'revoked, the link shows nothing at once');
  expect((await dean.unshare('s1', link.id)).ok, 'and revoking again is fine');
  expect(JSON.stringify((await dean.shares('s1')).map((l) => l.id)) === JSON.stringify([fixed.id]), 'the version link stays');
  const fresh = await dean.share('s1', {});
  expect(fresh.ok && fresh.id !== link.id && (await read(link.id)) === null && (await read(fresh.id)).version === 3,
    'a new project link is a new address: the revoked one stays dead');

  r = await dean.remove('s1', { id: 's1-d', base: 3 });
  expect(r.ok && r.version === 4, 'the project deleted');
  expect((await read(fresh.id)) === null && (await read(fixed.id)) === null && !(await dean.shares('s1')).length, 'takes its links with it');
  expect((await dean.share('s1', {})).error === 'deleted' && (await dean.share('s1', { version: 4 })).error === 'deleted', 'and a deletion cannot be shared');
  r = await dean.commit('s1', { id: 's1-5', base: 4, manifest: manifest([fa('three')]) });
  expect(r.ok && !(await dean.shares('s1')).length && (await read(fixed.id)) === null, 'brought back, it has no links until one is made');
  const back = await dean.share('s1', { version: 2 });
  expect(back.ok && (await read(back.id)).files.length === 2, 'an old version can be shared again');
}

/**
 * The limits on links, on a server made with { shareLimit: 3, shareBytes: 10 }.
 */
export async function shareLimitRules({ dean, read }, expect) {
  const manifest = (files) => ({ v: 1, name: 'L', createdAt: 1, files, folders: [], suites: {} });
  const nine = 'n'.repeat(9);
  const eleven = 'e'.repeat(11);
  const f = { id: 'f', path: 'f.bel', hash: h(nine) };
  let r = await dean.commit('l1', { id: 'l1-1', base: 0, manifest: manifest([f]), texts: { [h(nine)]: nine } });
  for (let v = 2; v <= 4 && r.ok; v++) r = await dean.commit('l1', { id: 'l1-' + v, base: v - 1, manifest: manifest([f, { id: 'g' + v, path: v + '.bel', hash: h(nine) }]) });
  expect(r.ok, 'a project with four versions');
  const ids = [];
  for (const version of [0, 1, 2]) ids.push((await dean.share('l1', { version })).id);
  expect(ids.every(Boolean), 'three links, the most one project may have');
  r = await dean.share('l1', { version: 3 });
  expect(!r.ok && r.error === 'too-many', 'a fourth is refused, and said why');
  expect((await dean.share('l1', { version: 1 })).id === ids[1], 'one already there is still answered');
  expect((await read(ids[1])).files.length === 1, 'nine bytes of text: shown');
  expect((await read(ids[0])).files.length === 2, 'the same text in two files is counted once');
  r = await dean.commit('l1', { id: 'l1-5', base: 4, manifest: manifest([{ id: 'f', path: 'f.bel', hash: h(eleven) }]), texts: { [h(eleven)]: eleven } });
  const big = await read(ids[0]);
  expect(r.ok && big && big.error === 'too-large', `eleven bytes, over the ten a read may carry: said, not served (${JSON.stringify(big)})`);
}

/**
 * Collaborators (docs/PERSIST.md §5.13). `dean` (handle dean) owns, `other`
 * (handle other) is invited, `newbie` has no account until `signUp()` makes
 * one with the handle newbie, which an invitation is already waiting for.
 */
export async function memberRules({ dean, other, newbie, signUp }, expect, isShareId) {
  // Handles are shown as GitHub spells them and compared without case.
  const lc = (x) => String(x || '').toLowerCase();
  const manifest = (files, name = 'Together') => ({ v: 1, name, createdAt: 1, files, folders: [], suites: {} });
  const f = (t, id = 'f') => ({ id, path: id + '.bel', hash: h(t) });
  let r = await dean.commit('m1', { id: 'm1-1', base: 0, manifest: manifest([f('ours')]), texts: { [h('ours')]: 'ours' } });
  expect(r.ok, 'a project to share with people');
  expect(!(await other.heads()).some((p) => p.id === 'm1') && (await other.head('m1')) === null, 'before an invitation, nobody else can see it');

  r = await other.invite('m1', 'dean');
  expect(!r.ok && r.error === 'not-found', 'a stranger cannot invite to it either: to them it is not there');
  expect((await dean.invite('m1', 'not a handle!')).error === 'bad-handle', 'a handle GitHub could not have is refused');
  expect((await dean.invite('m1', '@Dean')).error === 'self', 'nor can the owner invite themselves (an @ and any case read as the handle)');
  r = await dean.invite('m1', '@Other');
  expect(r.ok && (await dean.invite('m1', 'other')).ok, 'the owner invites by handle; asking twice is the same invitation');

  const listed = (await other.heads()).find((p) => p.id === 'm1');
  expect(listed && listed.version === 1 && lc(listed.owner) === 'dean', `the project is on the invited account's list, saying whose it is (${JSON.stringify(listed)})`);
  expect(!(await dean.heads()).find((p) => p.id === 'm1').owner, "and on the owner's own list, it is simply theirs");
  expect((await other.head('m1')).manifest.name === 'Together' && (await other.blobs('m1', [h('ours')]))[h('ours')] === 'ours',
    'a member reads the project and its texts');
  r = await other.commit('m1', { id: 'm1-2', base: 1, manifest: manifest([f('ours'), f('mine', 'g')]), texts: { [h('mine')]: 'mine' } });
  expect(r.ok && r.version === 2, 'a member commits to it, texts and all');
  expect((await dean.blobs('m1', [h('mine')]))[h('mine')] === 'mine', "what a member wrote is in the owner's pool");
  expect(JSON.stringify(await other.missing('own', [h('mine')])) === JSON.stringify([h('mine')]), "and not in the member's own");
  r = await other.remove('m1', { id: 'm1-x', base: 2 });
  expect(!r.ok && r.error === 'forbidden', 'a member cannot delete the project');
  expect((await other.invite('m1', 'newbie')).error === 'forbidden' && (await other.inviteLink('m1')).error === 'forbidden',
    'nor invite anyone, by handle or by link');
  const vs = await other.versions('m1');
  expect(vs.length === 2 && (await other.version('m1', 1)).manifest.files.length === 1, 'a member sees its history');
  const link = await other.share('m1', {});
  expect(link.ok && isShareId(link.id) && (await dean.shares('m1')).some((l) => l.id === link.id), 'and makes links, which are the project\'s');

  // An invitation to a handle that has no account yet.
  expect((await dean.invite('m1', 'newbie')).ok, 'a handle never seen can be invited');
  let people = await other.members('m1');
  expect(people && lc(people.owner) === 'dean' && people.members.map((m) => m.handle).join() === 'other' && people.invited.map((i) => i.handle).join() === 'newbie',
    `everyone on it sees who is: the owner, the members, the invitations waiting (${JSON.stringify(people)})`);
  await signUp('u_newbie', 'newbie');
  const theirs = (await newbie.heads()).find((p) => p.id === 'm1');
  expect(theirs && lc(theirs.owner) === 'dean', 'signed up, the invitation is a membership: the project is on their list');
  people = await dean.members('m1');
  expect(people.members.map((m) => m.handle).sort().join() === 'newbie,other' && !people.invited.length, 'and no longer waiting');
  expect((await dean.uninvite('m1', 'newbie')).ok && !(await newbie.heads()).some((p) => p.id === 'm1') && (await newbie.head('m1')) === null,
    'the owner removes someone: the project is gone from their list, and from their reach');
  await other.uninvite('m1', 'dean');
  expect((await dean.head('m1')) !== null, 'a member cannot remove the owner');

  // The invite link.
  expect((await dean.members('m1')).link === null, 'before one is made, the owner sees no invite link (looking makes none)');
  const inv = await dean.inviteLink('m1');
  expect(inv.ok && isShareId(inv.id) && (await dean.inviteLink('m1')).id === inv.id, 'one invite link per project, the same when asked again');
  expect((await dean.members('m1')).link === inv.id && (await other.members('m1')).link === null, 'the owner sees it with the people; a member does not');
  r = await newbie.join(inv.id);
  expect(r.ok && r.pid === 'm1' && (await newbie.heads()).some((p) => p.id === 'm1'), 'following it signed in adds you, and answers which project to open');
  expect((await newbie.join(inv.id)).pid === 'm1' && (await dean.join(inv.id)).pid === 'm1', 'following it again, or as the owner, just answers the project');
  expect((await newbie.leave('m1')).ok && !(await newbie.heads()).some((p) => p.id === 'm1'), 'a member leaves');
  await dean.revokeInviteLink('m1');
  expect((await newbie.join(inv.id)).error === 'not-found' && (await newbie.join('x'.repeat(22))).error === 'not-found', 'a revoked link adds nobody');
  expect((await dean.inviteLink('m1')).id !== inv.id, 'and a new one is a new address');

  // Handing the project over (before deleting the account).
  expect((await dean.handOver('m1', 'newbie')).error === 'not-a-member', 'only to someone on it');
  r = await dean.handOver('m1', 'other');
  expect(r.ok && !(await other.heads()).find((p) => p.id === 'm1').owner && lc((await dean.heads()).find((p) => p.id === 'm1').owner) === 'other',
    'handed over, it is the new owner\'s, and the old owner is on it as a member');
  expect((await other.blobs('m1', [h('ours'), h('mine')]))[h('ours')] === 'ours', "its texts are in the new owner's pool");
  expect((await dean.invite('m1', 'newbie')).error === 'forbidden' && (await other.invite('m1', 'newbie')).ok, 'the new owner manages its people');

  // Deleting it takes its people with it.
  r = await other.remove('m1', { id: 'm1-d', base: 2 });
  expect(r.ok && !(await dean.heads()).some((p) => p.id === 'm1') && (await dean.members('m1')) === null, 'deleted by its owner, it leaves every member\'s list');
}

/**
 * Submissions (docs/MARKETPLACE.md §2): one version sent to be checked, one per
 * project and version; the verifier's side is server/verifier.mjs.
 */
export async function submitRules({ dean, other }, expect) {
  const manifest = (files, name = 'Checked') => ({ v: 1, name, createdAt: 1, files, folders: [], suites: {} });
  const f = (t) => ({ id: 'f', path: 'a.bel', hash: h(t) });
  let r = await dean.commit('v1', { id: 'v1-1', base: 0, manifest: manifest([f('one')]), texts: { [h('one')]: 'one' } });
  r = r.ok && await dean.commit('v1', { id: 'v1-2', base: 1, manifest: manifest([f('two')]), texts: { [h('two')]: 'two' } });
  expect(r && r.ok, 'a project with two versions');
  const head = await dean.submit('v1', {});
  expect(head.ok && typeof head.id === 'string' && head.version === 2 && head.state === 'waiting', `version 0 sends the head, as it is now, to wait (${JSON.stringify(head)})`);
  expect((await dean.submit('v1', { version: 2 })).id === head.id, 'one per project and version: asking again answers the one there is');
  const first = await dean.submit('v1', { version: 1 });
  expect(first.ok && first.version === 1 && first.id !== head.id, 'an earlier version is a submission of its own');
  expect((await dean.submit('v1', { version: 9 })).error === 'no-version' && (await dean.submit('v1', { version: -1 })).error === 'no-version', 'a version that is not there is said so');
  expect((await other.submit('v1', {})).error === 'not-found' && !(await other.submissions('v1')).length, 'another account cannot send it, nor see what was sent');
  const listed = await dean.submissions('v1');
  expect(listed.map((x) => x.version + ':' + x.state + ':' + x.level).join() === '2:waiting:null,1:waiting:null', `listed newest first, waiting, with no level yet (${JSON.stringify(listed)})`);
  r = await dean.remove('v1', { id: 'v1-d', base: 2 });
  expect(r.ok && (await dean.submit('v1', {})).error === 'deleted' && !(await dean.submissions('v1')).length, 'deleting the project takes its submissions, and a deleted one cannot be sent');
}

/**
 * Publishing (docs/MARKETPLACE.md §3). `postVerdict(id, verdict)` is the
 * verifier, as each server has it (the queue on D1, a hook in memory).
 */
export async function publishRules({ dean, other, postVerdict, library }, expect) {
  // What anyone reads of the Library (docs/LIBRARY.md §6), checked as publishing goes.
  const listed = async () => (library ? (await library.readLibrary()).filter((e) => e.title === 'SN' || e.title === 'Strong normalization') : []);
  const manifest = (t) => ({ v: 1, name: 'SN', createdAt: 1, files: [{ id: 'f', path: 'a.bel', hash: h(t) }], folders: [], suites: {} });
  const commit = (n) => dean.commit('pub', { id: 'pub-' + n, base: n - 1, manifest: manifest('v' + n), texts: { [h('v' + n)]: 'v' + n } });
  const verdict = (level) => ({ level, label: level === 'checked' ? 'Checked' : level === 'types' ? 'Types only' : 'Failed', reasons: [], runtime: { build: 't' }, at: 1, log: '' });
  expect((await commit(1)).ok, 'a project to publish');
  expect((await other.publish('pub', { title: 'Mine' })).error === 'not-found', 'another account cannot publish it: to them it is not there');
  expect((await dean.publish('pub', { title: '   ' })).error === 'bad-title', 'a listing needs a title');
  expect((await dean.publish('pub', { title: 'SN', summary: 'x'.repeat(281) })).error === 'bad-summary', 'a summary of up to 280 characters');
  expect((await dean.publish('pub', { title: 'SN', tags: ['a', 'b', 'c', 'd', 'e', 'f'] })).error === 'bad-tags', 'and up to five tags');
  let r = await dean.publish('pub', { title: ' Strong  normalization ', summary: 'For the simply typed calculus.', tags: ['Logic', 'LF', 'logic'] });
  const first = r.listing;
  expect(r.ok && first.title === 'Strong normalization' && JSON.stringify(first.tags) === '["logic","lf"]' && first.state === 'draft' && !first.shown
    && first.latest.version === 1 && first.latest.state === 'waiting',
    `published: a draft, its version sent to be checked, the words as typed and the tags each said once (${JSON.stringify(first)})`);
  expect((await other.listing('pub')) === null, 'nobody else on it sees it yet');
  if (library) {
    expect((await listed()).length === 0 && (await library.readListing(first.id)) === null, 'a draft is not in the Library, and its address reads nothing');
  }

  const subs = async () => dean.submissions('pub');
  await postVerdict((await subs())[0].id, verdict('failed'));
  let l = await dean.listing('pub');
  expect(l.state === 'draft' && !l.shown && l.latest.level === 'failed', 'a Failed verdict lists nothing: still a draft, and its people see why');

  expect((await commit(2)).ok, 'a second version');
  r = await dean.publish('pub', { title: 'SN', summary: 'Better.', tags: [] });
  expect(r.ok && r.listing.id === first.id && r.listing.title === 'SN' && r.listing.latest.version === 2 && r.listing.latest.state === 'waiting',
    'publishing again sends the newer version, under the same listing, with the words as they are now');
  const why = { file: 'a.bel', line: 3, theorem: 'f', words: 'f has no totality declaration, so Beluga does not check that it terminates.' };
  await postVerdict((await subs())[0].id, Object.assign(verdict('types'), { reasons: [why] }));
  l = await dean.listing('pub');
  expect(l.state === 'listed' && l.shown.version === 2 && l.shown.level === 'types', `Types only lists it, at its level (${JSON.stringify(l.shown)})`);
  if (library) {
    const [e] = await listed();
    expect(e && e.id === first.id && e.title === 'SN' && e.summary === 'Better.' && e.version === 2 && e.verdict.level === 'types' && e.verdict.label === 'Types only'
      && JSON.stringify(e.files) === '[{"path":"a.bel"}]' && Array.isArray(e.handles) && e.at > 0 && !('reasons' in e.verdict),
      `listed, the Library has it: its words, the verdict and version it shows, its files by path (${JSON.stringify(e)})`);
    const one = await library.readListing(first.id);
    expect(one && one.files.length === 1 && one.files[0].text === 'v2' && one.suites && typeof one.suites === 'object',
      'and its address reads that version\'s texts');
    expect(one && JSON.stringify(one.verdict.reasons) === JSON.stringify([why]),
      'and what Beluga did not check in it, for its page to list (docs/LIBRARY.md §4)');
  }

  // The verdicts reach the people on the project (docs/MARKETPLACE.md §5), newest first.
  // (Two verdicts in one millisecond have no order: they are found by version.)
  const byVersion = (list) => [2, 1].map((v) => list.find((x) => x.version === v));
  let ns = byVersion(await dean.notices());
  expect(ns[0] && ns[1] && ns[0].kind === 'verdict' && ns[0].level === 'types' && ns[0].title === 'SN'
    && ns[0].reason === why.words && ns[0].project === 'pub' && !ns[0].readAt && ns[1].level === 'failed',
    `each verdict is a notice for its owner: the level, the version, the listing's title, the first reason (${JSON.stringify(ns)})`);
  expect((await other.notices()).length === 0, 'and none for someone not on the project');
  expect((await other.markNotices({ read: [ns[0].id], dismiss: [ns[0].id] })).ok, 'another account naming them changes nothing');
  expect((await dean.notices()).length === 2 && (await dean.notices()).every((x) => !x.readAt), 'they are still there, unread');
  expect((await dean.markNotices({ read: [ns[0].id] })).ok, 'read on one device');
  ns = byVersion(await dean.notices());
  expect(ns[0].readAt > 0 && !ns[1].readAt, 'is read everywhere: the read state is the server’s');
  expect((await dean.markNotices({ dismiss: [ns[1].id], read: [42, null, 'x'.repeat(80)] })).ok, 'dismissed (and ids that are not ids ignored)');
  ns = await dean.notices();
  expect(ns.length === 1 && ns[0].level === 'types', 'is gone from every device');
  expect((await commit(3)).ok && (await dean.publish('pub', { title: 'SN' })).ok, 'a third version, published');
  l = await dean.listing('pub');
  expect(l.state === 'listed' && l.shown.version === 2 && l.latest.version === 3 && l.latest.state === 'waiting',
    'while it waits, the listing goes on showing the last version with a verdict');
  if (library) {
    const one = await library.readListing(l.id);
    expect(one && one.version === 2 && one.files[0].text === 'v2', 'and so does the Library, version 2 while 3 waits');
    expect((await library.readListing('not-an-id')) === null && (await library.readListing('A'.repeat(22))) === null, 'an address that names no listing reads nothing');
  }

  expect((await dean.unpublish('pub')).ok && (await dean.listing('pub')) === null && (await subs()).length === 3,
    'unpublished: the listing is gone, the verdicts stay as the project\'s history');
  if (library) {
    expect((await listed()).length === 0 && (await library.readListing(l.id)) === null, 'and the Library has it no more, at once');
  }
  r = await dean.remove('pub', { id: 'pub-d', base: 3 });
  expect(r.ok && (await dean.publish('pub', { title: 'SN' })).error === 'deleted', 'a deleted project cannot be published');
}
