// Notices the server makes, in the bell (plan 06 m5, docs/MARKETPLACE.md §5):
// what a verdict's notice says, the store taking the server's list as it is,
// and what is read or dismissed here going back so every device agrees.
import { createNotificationStore } from '../js/ui/notification-store.mjs';
import { noticeRecord, startRemoteNotices, PULL_GAP_MS } from '../js/ui/remote-notices.mjs';
import { itemView } from '../js/ui/notification-view.mjs';
import { createMemoryServer } from '../js/persist/sync/memory-server.mjs';
import { sha256Now } from './_sync-env.mjs';

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}

// ── the words ────────────────────────────────────────────────────────────────
const base = { id: 'a1', project: 'p', kind: 'verdict', version: 3, at: 10, readAt: null };
const checked = noticeRecord({ ...base, level: 'checked', label: 'Checked', title: 'Strong normalization', reason: null });
expect(checked.title === 'Strong normalization is Checked' && checked.kind === 'success'
  && checked.body === 'Version 3: Beluga checked types, coverage and termination. It’s in the Library.',
  `Checked, published: its title, what was checked, where it is (${checked.title} / ${checked.body})`);
const types = noticeRecord({ ...base, id: 'a2', level: 'types', label: 'Types only', title: null, reason: 'f has no totality declaration.' }, () => 'My project');
expect(types.title === 'My project is Types only' && types.body === 'Version 3: f has no totality declaration.' && types.kind === 'info',
  'Types only, not published: the project as this browser names it, and the first reason');
const failed = noticeRecord({ ...base, id: 'a3', level: 'failed', label: 'Failed', title: 'SN', reason: null });
expect(failed.title === 'Beluga refused SN' && failed.kind === 'error' && !/Library/.test(failed.body), 'Failed: never said to be in the Library');
expect(noticeRecord({ ...base, level: 'checked', title: null, reason: null }).title === 'A project is Checked', 'a project this browser does not have');
expect(noticeRecord({ kind: 'other' }) === null, 'a kind it does not know is no card');
expect(checked.origin === 'remote' && checked.remoteId === 'a1' && checked.createdAt === 10, 'a remote record, under the server\'s id, at the server\'s time');
for (const r of [checked, types, failed]) expect(!/—/.test(r.title + r.body), 'no dashes in the words');
expect(itemView(checked, 20).tag === 'publishing' && itemView({ title: 'x', category: 'teaching' }, 20).tag === 'teaching' && itemView({ title: 'x' }, 20).tag === null,
  'a verdict’s card says it is about publishing');

// ── the store takes the server's list ───────────────────────────────────────
{
  const store = createNotificationStore();
  store.upsert({ title: 'A local one', kind: 'info' });
  const sent = [];
  store.onRemote((x) => sent.push(x));
  expect(store.applyRemote([checked, types]) && store.count() === 3, 'new notices are added beside the local ones');
  expect(!store.applyRemote([checked, types]), 'the same list again changes nothing');
  expect(store.applyRemote([{ ...checked, readAt: 99 }, types]) && store.list().find((r) => r.remoteId === 'a1').readAt === 99, 'read elsewhere, read here');
  expect(store.applyRemote([checked]) && store.count() === 2 && !store.list().some((r) => r.remoteId === types.remoteId), 'gone from the server, gone here');
  expect(sent.length === 0, 'and none of that is sent back');
  store.markAllRead();
  expect(sent.length === 0, 'reading what was already read sends nothing');
  store.applyRemote([checked, { ...types, id: 'remote-b', remoteId: 'b1' }]);
  store.markAllRead();
  expect(sent.length === 1 && JSON.stringify(sent[0]) === '{"read":["b1"],"dismiss":[]}', `reading here says which (${JSON.stringify(sent)})`);
  const remoteB = store.list().find((r) => r.remoteId === 'b1');
  store.dismiss(remoteB.id);
  expect(JSON.stringify(sent[1]) === '{"read":[],"dismiss":["b1"]}', 'dismissing here says which');
  store.clear();
  expect(JSON.stringify(sent[2]) === '{"read":[],"dismiss":["a1"]}' && sent.length === 3, 'Clear all dismisses the server\'s too, never the local ones by id');
  store.applyRemote([checked]);
  expect(store.applyRemote(null) && store.count() === 0, 'signed out: the account\'s notices leave the bell');
}

// ── two devices, one account, a reference server ────────────────────────────
{
  const server = createMemoryServer({ hash: (t) => Promise.resolve(sha256Now(t)) });
  const t = server.transport('u_dean');
  await t.commit('p', { id: 'c1', base: 0, manifest: { v: 1, name: 'P', createdAt: 1, files: [], folders: [], suites: {} } });
  let clock = 1000;
  const device = () => {
    const store = createNotificationStore();
    const persist = { notices: () => t.notices(), markNotices: (o) => t.markNotices(o), projects: () => [{ id: 'p', name: 'Pea' }] };
    const r = startRemoteNotices({ persist, store, signedIn: () => true, now: () => clock });
    return { store, r };
  };
  const laptop = device();
  const desk = device();
  // Posted while nobody was looking.
  const s = await t.submit('p', {});
  server.postVerdict(s.id, { level: 'checked', label: 'Checked', reasons: [], runtime: null, at: 1, log: '' });
  expect(await laptop.r.pull(true) && laptop.store.count() === 1 && laptop.store.list()[0].title === 'Pea is Checked',
    'a verdict posted while away is in the bell when the page comes back');
  await desk.r.pull(true);
  expect(desk.store.count() === 1 && desk.store.unreadCount() === 1, 'and on the other device');
  laptop.store.markAllRead();
  await new Promise((r) => setTimeout(r, 0));
  clock += PULL_GAP_MS + 1;
  await desk.r.pull(false);
  expect(desk.store.unreadCount() === 0, 'read on one, read on the other');
  laptop.store.dismiss(laptop.store.list()[0].id);
  await new Promise((r) => setTimeout(r, 0));
  clock += PULL_GAP_MS + 1;
  await desk.r.pull(false);
  expect(desk.store.count() === 0 && (await t.notices()).length === 0, 'dismissed on one, gone from the other and from the server');
  expect(!(await desk.r.pull(false)), 'pulls closer than the gap are one');

  // Offline: a dismissal waits, and the notice does not come back meanwhile.
  const s2 = await t.submit('p', { version: 1 });
  void s2;
  await t.commit('p', { id: 'c2', base: 1, manifest: { v: 1, name: 'P', createdAt: 2, files: [], folders: [], suites: {} } });
  const s3 = await t.submit('p', {});
  server.postVerdict(s3.id, { level: 'types', label: 'Types only', reasons: [{ words: 'g has no totality declaration.' }], runtime: null, at: 1, log: '' });
  let up = false;
  const store = createNotificationStore();
  const flaky = startRemoteNotices({
    persist: {
      notices: () => t.notices(),
      markNotices: (o) => (up ? t.markNotices(o) : Promise.reject(new Error('offline'))),
      projects: () => [],
    },
    store, signedIn: () => true, now: () => clock,
  });
  await flaky.pull(true);
  store.dismiss(store.list()[0].id);
  await new Promise((r) => setTimeout(r, 0));
  await flaky.pull(true);
  expect(store.count() === 0 && (await t.notices()).length === 1, 'offline, a dismissed notice stays gone here though the server still has it');
  up = true;
  await flaky.pull(true);
  expect((await t.notices()).length === 0, 'and the dismissal reaches the server once it answers');
  flaky.stop();
  laptop.r.stop();
  desk.r.stop();
}

// ── no server to ask, or nobody signed in ───────────────────────────────────
{
  const store = createNotificationStore();
  store.applyRemote([checked]);
  const none = startRemoteNotices({ persist: { notices: () => Promise.resolve(null), markNotices: () => Promise.resolve(null) }, store, signedIn: () => true });
  expect(!(await none.pull(true)) && store.count() === 1, 'no server yet: nothing is known, so nothing changes');
  const out = startRemoteNotices({ persist: { notices: () => Promise.resolve([]), markNotices: () => Promise.resolve(null) }, store, signedIn: () => false });
  await out.pull(true);
  expect(store.count() === 0, 'signed out: the account\'s notices go');
  none.stop();
  out.stop();
}

console.log(`OK remote notices (${n} checks: the words, the store taking the server's list, read and dismissed on one device and on the other, offline)`);
