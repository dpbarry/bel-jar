// The sync engine, scenario by scenario (js/persist/sync/engine.mjs,
// docs/PERSIST.md §5): devices with their own storage, one memory server,
// and the network made to fail at exactly the wrong moment.
import { createMemoryServer } from '../js/persist/sync/memory-server.mjs';
import { createDocuments } from '../js/persist/document.mjs';
import { syncKey, SETTINGS_SYNC_KEY, TOMBSTONES_KEY } from '../js/persist/keys.mjs';
import {
  makeDevice, signIn, syncHash, accountState, projectState, addFile, renameFile, deleteFile, fileId,
} from './_sync-env.mjs';

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const statusOf = (res, pid) => res.projects[pid] && res.projects[pid].status;

/** A transport that behaves like `real`, except where `over` says otherwise. */
function wrap(real, over) {
  const t = {};
  for (const k of Object.keys(real)) t[k] = over[k] ? (...a) => over[k](real[k], ...a) : real[k];
  return t;
}

function world() {
  const server = createMemoryServer({ hash: syncHash });
  return { server, a: makeDevice(server, { name: 'A' }), b: makeDevice(server, { name: 'B' }) };
}

// ── 1. the first push, a download, and a round with nothing to do ────────────
{
  const { server, a, b } = world();
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  a.work.setText(main, 'rec nat : type.\n', pid);
  let res = await a.engine.syncAll();
  expect(statusOf(res, pid) === 'pushed', 'a new project goes up whole');
  res = await b.engine.syncAll();
  expect(statusOf(res, pid) === 'downloaded', 'and comes down whole');
  expect(same(projectState(b.work, pid), projectState(a.work, pid)), 'the same project on both devices');
  expect(b.work.getProject(pid).owner === 'u_dean', 'owned by the account it came from');
  expect(b.work.listProjects().some((p) => p.id === pid), 'and listed');
  const versions = server.history(pid).versions.length;
  res = await a.engine.syncAll();
  expect(statusOf(res, pid) === 'clean' && server.history(pid).versions.length === versions, 'nothing changed: no version is made');
  a.work.setText(main, 'rec nat : type.\n', pid);
  res = await a.engine.syncAll();
  expect(statusOf(res, pid) === 'clean', 'saving the same text again is not a change (dirty is by content, not by clock)');
}

// ── 2. pulls and merges ──────────────────────────────────────────────────────
{
  const { server, a, b } = world();
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  a.work.setText(main, 'one\ntwo\nthree\nfour\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();

  a.work.setText(main, 'ONE\ntwo\nthree\nfour\n', pid);
  await a.engine.syncAll();
  let res = await b.engine.syncAll();
  expect(b.work.getText(main, pid) === 'ONE\ntwo\nthree\nfour\n' && statusOf(res, pid) === 'clean', 'nothing changed here: the other side is taken as it is');

  a.work.setText(main, 'ONE!\ntwo\nthree\nfour\n', pid);
  b.work.setText(main, 'ONE\ntwo\nthree\nFOUR\n', pid);
  const lemma = addFile(b.work, pid, 'lemma.bel', 'lemma\n');
  await a.engine.syncAll();
  res = await b.engine.syncAll();
  expect(statusOf(res, pid) === 'pushed', 'changes on both sides: merged here, then pushed');
  await a.engine.syncAll();
  expect(a.work.getText(main, pid) === 'ONE!\ntwo\nthree\nFOUR\n' && b.work.getText(main, pid) === 'ONE!\ntwo\nthree\nFOUR\n',
    'different lines of one file merge without asking');
  expect(a.work.getText(lemma, pid) === 'lemma\n', 'a file made on one side arrives on the other');
  expect(!a.work.readConflict(main, pid) && !b.work.readConflict(main, pid), 'nobody was asked anything');
  expect(same(accountState(a), accountState(b)), 'both devices converge');
  const hist = server.history(pid).versions;
  expect(hist.every((v, i) => v.version === i + 1 && v.base === i), 'the server\'s history is a line');

  // Renamed here, edited there: one file, both changes.
  renameFile(a.work, pid, lemma, 'proofs/lemma.bel');
  b.work.setText(lemma, 'lemma, proved\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  await a.engine.syncAll();
  expect(same(projectState(a.work, pid), projectState(b.work, pid)) && projectState(a.work, pid).files.some((f) => f.path === 'proofs/lemma.bel' && f.text === 'lemma, proved\n'),
    'a rename on one side and an edit on the other are one file with both');

  // The project's name.
  a.work.renameProject(pid, 'Lambda');
  await a.engine.syncAll();
  await b.engine.syncAll();
  expect(b.work.getProject(pid).name === 'Lambda', 'a renamed project is renamed everywhere');
}

// ── 3. the same lines on both sides: kept, and asked ─────────────────────────
{
  const { a, b } = world();
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  a.work.setText(main, 'theorem\nproof\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  a.work.setText(main, 'theorem by A\nproof\n', pid);
  b.work.setText(main, 'theorem by B\nproof\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  const rec = b.work.readConflict(main, pid);
  expect(rec && rec.mine === 'theorem by B\nproof\n' && rec.theirs === 'theorem by A\nproof\n' && rec.base === 'theorem\nproof\n',
    'the second device to sync keeps both: mine in the record, with the base');
  expect(rec.source === 'device', 'the record says the other side came from another device');
  expect(b.work.getText(main, pid) === 'theorem by A\nproof\n', 'storage takes theirs, so nothing of mine is pushed over it');
  expect(b.notices.some((x) => x.kind === 'conflict' && x.path === 'main.bel' && x.pid === pid), 'a person is told');
  let res = await b.engine.syncAll();
  expect(statusOf(res, pid) === 'clean', 'while it waits, nothing is pushed');
  // Keep mine.
  b.work.setText(main, rec.mine, pid);
  b.work.removeConflict(main, pid);
  res = await b.engine.syncAll();
  expect(statusOf(res, pid) === 'pushed', 'the choice is an edit like any other, and goes up');
  await a.engine.syncAll();
  expect(a.work.getText(main, pid) === 'theorem by B\nproof\n', 'and reaches the other device');
}

// ── 4. deletes: an edit beats a delete, everywhere ───────────────────────────
{
  const { a, b } = world();
  const pid = a.work.projectId();
  const extra = addFile(a.work, pid, 'extra.bel', 'x\n');
  await a.engine.syncAll();
  await b.engine.syncAll();

  deleteFile(a.work, pid, extra);
  b.work.setText(extra, 'x, edited\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  await a.engine.syncAll();
  expect(a.work.getText(extra, pid) === 'x, edited\n' && b.work.getText(extra, pid) === 'x, edited\n', 'a file deleted on one device and edited on the other is kept, with the edit');
  expect(b.notices.some((x) => x.kind === 'kept' && x.path === 'extra.bel'), 'and the device that kept it says why');

  deleteFile(a.work, pid, extra);
  await a.engine.syncAll();
  await b.engine.syncAll();
  expect(!b.work.hasFile(extra, pid), 'deleted on one side, untouched on the other: gone everywhere');
}
{
  // A whole project deleted where the other device has not touched it.
  const { server, a, b } = world();
  const keep = a.work.projectId();
  const doomed = a.work.createProject('Doomed');
  await a.engine.syncAll();
  await b.engine.syncAll();
  expect(b.work.getProject(doomed), 'both devices have it');
  expect(a.work.deleteProject(doomed) === keep, 'deleted on A');
  expect(a.work.readTombstones()[doomed] && a.work.readTombstones()[doomed].version === 1, 'A remembers to tell the server');
  let res = await a.engine.syncAll();
  expect(statusOf(res, doomed) === 'deleted' && !a.work.readTombstones()[doomed], 'the server is told, and A forgets the tombstone');
  expect(server.history(doomed).versions.at(-1).deleted, 'the server records the deletion as a version');
  res = await b.engine.syncAll();
  expect(statusOf(res, doomed) === 'forgot' && !b.work.getProject(doomed), 'B, which had not touched it, lets it go');
  expect(b.notices.some((x) => x.kind === 'project-deleted' && x.project === 'Doomed'), 'and says so');
  expect(!b.store.keys('beljar/p/' + doomed + '/').length, 'nothing of it is left on B');
}
{
  // Deleted on A, edited on B, and B synced first: A gets it back.
  const { a, b } = world();
  a.work.projectId();
  const pid = a.work.createProject('Contested');
  await a.engine.syncAll();
  await b.engine.syncAll();
  const main = fileId(b.work, pid, 'main.bel');
  a.work.deleteProject(pid);
  b.work.setText(main, 'worked on it\n', pid);
  await b.engine.syncAll();
  const res = await a.engine.syncAll();
  expect(statusOf(res, pid) === 'downloaded' && a.work.getText(main, pid) === 'worked on it\n', 'deleted here but changed there since: it comes back, changed');
  expect(a.notices.some((x) => x.kind === 'project-restored' && x.project === 'Contested'), 'and a person is told why');
  expect(!a.work.readTombstones()[pid], 'the tombstone is gone');
}
{
  // Deleted on A and synced; B had unsynced edits: B keeps it, and it comes back.
  const { a, b } = world();
  a.work.projectId();
  const pid = a.work.createProject('Mine still');
  await a.engine.syncAll();
  await b.engine.syncAll();
  const main = fileId(b.work, pid, 'main.bel');
  a.work.deleteProject(pid);
  await a.engine.syncAll();
  b.work.setText(main, 'unsynced work\n', pid);
  let res = await b.engine.syncAll();
  expect(statusOf(res, pid) === 'restored' && b.work.getText(main, pid) === 'unsynced work\n', 'deleted there, changed here: kept, and pushed back over the deletion');
  expect(b.notices.some((x) => x.kind === 'project-kept'), 'and a person is told');
  res = await a.engine.syncAll();
  expect(statusOf(res, pid) === 'downloaded' && a.work.getText(main, pid) === 'unsynced work\n', 'the device that deleted it gets it back with the work');
}

// ── 5. whose projects ────────────────────────────────────────────────────────
{
  const server = createMemoryServer({ hash: syncHash });
  const a = makeDevice(server, { name: 'A', account: null });
  const local = a.work.projectId();
  expect(a.work.getProject(local).owner === null, 'signed out, a project belongs to this device');
  const engineA = signIn(a, server, 'u_dean');
  const owned = a.work.createProject('Owned');
  expect(a.work.getProject(owned).owner === 'u_dean', 'signed in, a new project belongs to the account');
  let res = await engineA.syncAll();
  expect(statusOf(res, owned) === 'pushed' && !(local in res.projects), 'only the account\'s projects sync; this device\'s own stay here');
  expect(a.work.claimProject(local) && a.work.getProject(local).owner === 'u_dean', 'claiming a project makes it the account\'s');
  res = await engineA.syncAll();
  expect(statusOf(res, local) === 'pushed', 'and it syncs from then on');

  // Someone else signs in on the same computer.
  a.work.setAccount('u_guest');
  const shown = a.work.listProjects().map((p) => p.id);
  expect(!shown.includes(owned) && !shown.includes(local), 'another account never sees them');
  a.work.setAccount(null);
  expect(!a.work.listProjects().some((p) => p.owner === 'u_dean'), 'signed out, only this device\'s own projects are listed');
  expect(a.work.removeAccountProjects('u_dean') === 2, 'signing out can remove the account\'s projects from the device');
  expect(!a.work.allProjects().some((p) => p.owner === 'u_dean'), 'and they are gone');
  res = await signIn(a, server, 'u_dean').syncAll();
  expect(statusOf(res, owned) === 'downloaded' && statusOf(res, local) === 'downloaded', 'signing in again brings them back from the server');
}

// ── 6. lost answers: nothing twice, no conflict with oneself ─────────────────
{
  const server = createMemoryServer({ hash: syncHash });
  let lose = 0;
  const transport = wrap(server.transport('u_dean'), {
    commit: async (real, ...args) => {
      const res = await real(...args);
      if (lose > 0) { lose -= 1; throw new Error('the answer was lost'); }
      return res;
    },
  });
  const a = makeDevice(server, { name: 'A', transport });
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  a.work.setText(main, 'line one\nline two\n', pid);
  lose = 1;
  let failed = null;
  try { await a.engine.syncAll(); } catch (err) { failed = err; }
  expect(failed && failed.offline, 'a lost answer ends the round as a network failure');
  expect(a.store.get(syncKey(pid)).pending, 'the commit is remembered as pending');
  expect(server.history(pid).versions.length === 1, 'the server made the version');
  a.work.setText(main, 'line one, more\nline two\n', pid);
  const res = await a.engine.syncAll();
  expect(statusOf(res, pid) === 'pushed', 'next round: the pending commit is settled, then the new edit goes up');
  expect(server.history(pid).versions.length === 2, 'no version was made twice');
  expect(!a.work.readConflict(main, pid), 'and the device never conflicted with its own lost commit');
  expect(!a.store.get(syncKey(pid)).pending, 'nothing is left pending');
}
{
  const server = createMemoryServer({ hash: syncHash });
  let drop = 1;
  const transport = wrap(server.transport('u_dean'), {
    commit: async (real, ...args) => {
      if (drop > 0) { drop -= 1; throw new Error('the request never arrived'); }
      return real(...args);
    },
  });
  const a = makeDevice(server, { name: 'A', transport });
  const pid = a.work.projectId();
  try { await a.engine.syncAll(); } catch (_) { /* dropped */ }
  expect(!server.history(pid), 'a dropped request made nothing');
  await a.engine.syncAll();
  expect(server.history(pid).versions.length === 1, 'sent again, it lands once');
}
{
  // The first push's answer is lost, and then the project is deleted here.
  const server = createMemoryServer({ hash: syncHash });
  let lose = 0;
  const transport = wrap(server.transport('u_dean'), {
    commit: async (real, ...args) => {
      const res = await real(...args);
      if (lose > 0) { lose -= 1; throw new Error('lost'); }
      return res;
    },
  });
  const a = makeDevice(server, { name: 'A', transport });
  a.work.projectId();
  await a.engine.syncAll();
  const pid = a.work.createProject('Short-lived');
  lose = 1;
  try { await a.engine.syncAll(); } catch (_) { /* lost */ }
  expect(a.store.get(syncKey(pid)).pending && !a.store.get(syncKey(pid)).version, 'its first commit is pending, never answered');
  a.work.deleteProject(pid);
  expect(a.work.readTombstones()[pid] && a.work.readTombstones()[pid].pending, 'the tombstone remembers the unanswered commit');
  const res = await a.engine.syncAll();
  expect(statusOf(res, pid) === 'deleted' && server.history(pid).versions.at(-1).deleted,
    'the head is that commit, so the delete stands (it is not mistaken for another device\'s change)');
}
{
  // A delete whose answer is lost.
  const server = createMemoryServer({ hash: syncHash });
  let lose = 0;
  const transport = wrap(server.transport('u_dean'), {
    remove: async (real, ...args) => {
      const res = await real(...args);
      if (lose > 0) { lose -= 1; throw new Error('lost'); }
      return res;
    },
  });
  const a = makeDevice(server, { name: 'A', transport });
  a.work.projectId();
  const pid = a.work.createProject('Gone');
  await a.engine.syncAll();
  a.work.deleteProject(pid);
  lose = 1;
  try { await a.engine.syncAll(); } catch (_) { /* lost */ }
  expect(a.work.readTombstones()[pid], 'the tombstone stays while the answer is unknown');
  const res = await a.engine.syncAll();
  expect(statusOf(res, pid) === 'deleted' && !a.work.readTombstones()[pid], 'the next round sees the deletion and lets the tombstone go');
  expect(server.history(pid).versions.filter((v) => v.deleted).length === 1, 'deleted once');
}

// ── 7. offline, and a server that sends something wrong ──────────────────────
{
  const server = createMemoryServer({ hash: syncHash });
  const offline = wrap(server.transport('u_dean'), { heads: async () => { throw new Error('no network'); } });
  const a = makeDevice(server, { name: 'A', transport: offline });
  const pid = a.work.projectId();
  const before = JSON.stringify(accountState(a));
  let failed = null;
  try { await a.engine.syncAll(); } catch (err) { failed = err; }
  expect(failed && failed.offline, 'unreachable: the round fails as offline');
  expect(JSON.stringify(accountState(a)) === before && !a.store.get(syncKey(pid)), 'and nothing here changed');
}
{
  const server = createMemoryServer({ hash: syncHash });
  const a = makeDevice(server, { name: 'A' });
  const pid = a.work.projectId();
  const other = a.work.createProject('Other');
  await a.engine.syncAll();
  const damaged = wrap(server.transport('u_dean'), {
    blobs: async (real, p, hashes) => {
      const res = await real(p, hashes);
      if (p === pid) for (const h of Object.keys(res)) res[h] += ' tampered';
      return res;
    },
  });
  const b = makeDevice(server, { name: 'B', transport: damaged });
  const res = await b.engine.syncAll();
  expect(statusOf(res, pid) === 'error' && /damaged/.test(res.projects[pid].message), 'a text that does not match its hash is refused');
  expect(!b.work.getProject(pid), 'and nothing of that project is written');
  expect(statusOf(res, other) === 'downloaded', 'the other projects go on');
}

// ── 8. this device moves while the engine waits ──────────────────────────────
{
  const { server, a } = world();
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  const side = addFile(a.work, pid, 'side.bel', 'side\n');
  a.work.setText(main, 'one\ntwo\n', pid);
  await a.engine.syncAll();
  let typing = null;
  const b = makeDevice(server, {
    name: 'B',
    transport: wrap(server.transport('u_dean'), {
      blobs: async (real, ...args) => {
        const res = await real(...args);
        if (typing) { typing(); typing = null; }
        return res;
      },
    }),
  });
  await b.engine.syncAll();
  a.work.setText(main, 'one\ntwo\nthree from A\n', pid);
  await a.engine.syncAll();
  // B pulls; while the texts are on their way, B saves an edit to another file.
  typing = () => b.work.setText(side, 'side, typed during the sync\n', pid);
  await b.engine.syncAll();
  expect(b.work.getText(side, pid) === 'side, typed during the sync\n', 'an edit saved while the engine waited is never overwritten');
  expect(b.work.getText(main, pid) === 'one\ntwo\nthree from A\n', 'and the pull still lands');
  await a.engine.syncAll();
  expect(a.work.getText(side, pid) === 'side, typed during the sync\n', 'the edit reaches the other device');
}

// ── 9. an open editor ────────────────────────────────────────────────────────
{
  globalThis.window = new EventTarget();
  const events = [];
  window.addEventListener('beljar:text-conflict', (e) => events.push(e.detail));
  const { a, b } = world();
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  a.work.setText(main, 'first\nsecond\nthird\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  b.work.setActiveProject(pid);

  const docs = createDocuments({ work: b.work, settings: b.settings, files: b.files });
  const doc = docs.createPersist({ documentId: main, debounceMs: 1e9 });
  let buffer = doc.getEditorText();
  doc.setCheckpointProviders({
    getText: () => buffer,
    peekText: () => buffer,
    applyExternalText: (t) => { buffer = t; },
  });

  // Unsaved typing here on one line; another device changed another.
  buffer = 'first\nsecond\nthird, typing\n';
  a.work.setText(main, 'first, from A\nsecond\nthird\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  await Promise.resolve();
  expect(buffer === 'first, from A\nsecond\nthird, typing\n', 'the open editor shows the other device\'s line beside the unsaved typing');
  doc.flushCheckpoint();
  await b.engine.syncAll();
  await a.engine.syncAll();
  expect(a.work.getText(main, pid) === 'first, from A\nsecond\nthird, typing\n', 'the typing is saved and reaches the other device');

  // Unsaved typing on the same line another device changed.
  buffer = 'first, from A\nsecond, B typing\nthird, typing\n';
  a.work.setText(main, 'first, from A\nsecond, A\nthird, typing\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  await Promise.resolve();
  const c = doc.getConflict();
  expect(c && c.source === 'device', 'the open file is in conflict, from another device');
  expect(c.mine === 'first, from A\nsecond, B typing\nthird, typing\n', 'mine is the editor as it stands, unsaved typing included');
  expect(c.theirs === 'first, from A\nsecond, A\nthird, typing\n', 'theirs is what the other device saved');
  expect(buffer === c.mine, 'the editor keeps showing mine');
  expect(events.some((d) => d.fileId === main && d.source === 'device'), 'and the dialog is asked for, saying where theirs came from');
  expect(b.work.readConflict(main, pid).mine === buffer, 'the record holds the unsaved typing, not the older save');
  const r = doc.resolveConflict('mine');
  expect(r.ok && b.work.getText(main, pid) === buffer && !b.work.readConflict(main, pid), 'keep mine: saved, and the record goes');
  await b.engine.syncAll();
  await a.engine.syncAll();
  expect(a.work.getText(main, pid) === 'first, from A\nsecond, B typing\nthird, typing\n', 'and the choice reaches the other device');

  // Saved here but not yet synced, and the same line changed there: the
  // engine records the conflict, and the open document takes it up.
  events.length = 0;
  buffer = 'first, B saved\nsecond, B typing\nthird, typing\n';
  doc.flushCheckpoint();
  buffer = 'first, B saved\nsecond, B typing\nthird, typing more\n';
  a.work.setText(main, 'first, A again\nsecond, B typing\nthird, typing\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  await Promise.resolve();
  const d = doc.getConflict();
  expect(d && d.source === 'device' && d.theirs === 'first, A again\nsecond, B typing\nthird, typing\n',
    'a conflict the engine recorded is taken up by the open document');
  expect(d.mine === 'first, B saved\nsecond, B typing\nthird, typing more\n' && buffer === d.mine,
    'with the editor as it stands as mine: the save and the typing after it');
  expect(b.work.readConflict(main, pid).mine === d.mine && d.base === 'first, from A\nsecond, B typing\nthird, typing\n',
    'the record holds that, over the version both started from');
  expect(events.length === 1 && events[0].source === 'device', 'the dialog is asked for once, naming another device');
  expect(doc.resolveConflict('both').ok, 'keep both');
  await b.engine.syncAll();
  await a.engine.syncAll();
  const names = projectState(a.work, pid).files.map((f) => f.path);
  expect(names.includes('main (conflicted copy).bel') && a.work.getText(main, pid) === d.mine,
    'both versions reach the other device: mine in the file, theirs beside it');
  doc.dispose();
  delete globalThis.window;
}

// ── 10. settings ─────────────────────────────────────────────────────────────
{
  const { server, a, b } = world();
  a.work.projectId();
  a.settings.set('theme', 'light');
  a.settings.set('keymapStyle', 'vim');
  a.settings.set('belugaMode', 'stable');
  let res = await a.engine.syncAll();
  expect(res.settings.status === 'pushed', 'changed settings go up');
  expect(!('belugaMode' in server.settingsHistory('u_dean').at(-1).values), 'a setting that belongs to one device never leaves it');
  const seen = [];
  b.settings.subscribe((e) => seen.push(e));
  b.settings.set('editorFontSize', 'lg');
  res = await b.engine.syncAll();
  expect(b.settings.get('theme') === 'light' && b.settings.get('keymapStyle') === 'vim', 'another device takes them');
  expect(b.settings.get('belugaMode') === 'wasm-cps', 'but not the one that stays on its device');
  expect(b.settings.get('editorFontSize') === 'lg', 'and keeps what it changed itself');
  expect(seen.some((e) => e.origin === 'remote' && e.ids.includes('theme')), 'the page hears about it as a change from elsewhere');
  res = await a.engine.syncAll();
  expect(a.settings.get('editorFontSize') === 'lg' && a.settings.get('belugaMode') === 'stable', 'different settings changed on two devices: both kept');

  a.settings.set('editorFontSize', 'sm');
  b.settings.set('editorFontSize', 'xl');
  b.settings.set('keymapStyle', 'emacs');
  await a.engine.syncAll();
  await b.engine.syncAll();
  await a.engine.syncAll();
  expect(a.settings.get('editorFontSize') === 'xl' && b.settings.get('editorFontSize') === 'xl', 'one setting changed on both: the later change wins, everywhere');
  expect(a.settings.get('keymapStyle') === 'emacs', 'and the rest still merge');

  b.settings.set('syncSettings', false);
  b.settings.set('theme', 'dark');
  res = await b.engine.syncAll();
  expect(res.settings.status === 'off' && a.settings.get('theme') === 'light', 'settings sync off: this device keeps its own');
  await a.engine.syncAll();
  const hist = server.settingsHistory('u_dean').length;
  a.settings.set('uiFontSize', 'lg');
  await a.engine.syncAll();
  await b.engine.syncAll();
  expect(b.settings.get('uiFontSize') === 'md' && server.settingsHistory('u_dean').length === hist + 1, 'and takes nothing from elsewhere');

  // A new device takes the account's settings as they are.
  const c = makeDevice(server, { name: 'C' });
  await c.engine.syncAll();
  expect(c.settings.get('theme') === 'light' && c.settings.get('uiFontSize') === 'lg', 'a fresh device adopts the account\'s settings');
  expect(c.store.get(SETTINGS_SYNC_KEY).account === 'u_dean', 'and remembers whose they were');
}

// ── 11. bookkeeping stays with its account ──────────────────────────────────
{
  const { a } = world();
  a.work.projectId();
  const pid = a.work.createProject('Tomb');
  await a.engine.syncAll();
  a.work.deleteProject(pid);
  a.store.set(SETTINGS_SYNC_KEY, { account: 'u_dean', version: 3, values: {} });
  expect(a.store.get(TOMBSTONES_KEY)[pid], 'a tombstone is waiting');
  a.device.set('syncHeldFor', 'u_dean');
  a.device.set('keptAccounts', ['u_other', 'u_dean']);
  a.work.removeAccountProjects('u_dean');
  expect(a.device.get('syncHeldFor') === '', 'removing them lets go of the hold on their offline edits');
  expect(JSON.stringify(a.device.get('keptAccounts')) === '["u_other"]', 'and of their place on the kept list, not another account\'s');
  expect(!a.store.get(TOMBSTONES_KEY) && !a.store.get(SETTINGS_SYNC_KEY), 'removing an account\'s projects takes its tombstones and settings bookkeeping too');
}

// ── 12. "Changed in two places: Ask about every file" ───────────────────────
{
  const { a, b } = world();
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  a.work.setText(main, 'one\ntwo\nthree\nfour\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  b.settings.set('syncBothChanged', 'ask');
  a.work.setText(main, 'one by A\ntwo\nthree\nfour\n', pid);
  b.work.setText(main, 'one\ntwo\nthree\nfour by B\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  const rec = b.work.readConflict(main, pid);
  expect(rec && rec.mine === 'one\ntwo\nthree\nfour by B\n' && rec.theirs === 'one by A\ntwo\nthree\nfour\n',
    'edits in different lines that would merge wait for the person instead');
  expect(b.work.getText(main, pid) === 'one by A\ntwo\nthree\nfour\n', 'and storage holds theirs meanwhile, as for an overlap');
  b.work.removeConflict(main, pid);
  a.work.setText(main, 'same\n', pid);
  b.work.setText(main, 'same\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  expect(!b.work.readConflict(main, pid) && b.work.getText(main, pid) === 'same\n', 'the same change on both sides has nothing to ask');
  b.settings.set('syncBothChanged', 'merge');
  a.work.setText(main, 'x by A\nsame\n', pid);
  b.work.setText(main, 'same\ny by B\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  expect(!b.work.readConflict(main, pid) && b.work.getText(main, pid) === 'x by A\nsame\ny by B\n', 'the default merges them quietly');
}

// ── 13. "Signing out: Keep in this browser" ─────────────────────────────────
{
  const server = createMemoryServer({ hash: syncHash });
  const a = makeDevice(server, { name: 'A', account: null });
  a.work.projectId();
  const engineA = signIn(a, server, 'u_dean');
  const mine = a.work.createProject('Kept');
  await engineA.syncAll();
  const v1 = server.history(mine).versions.length;
  a.work.keepAccountProjects('u_dean');
  a.work.setAccount(null);
  const shown = () => a.work.listProjects().map((p) => p.id);
  expect(shown().includes(mine), 'signed out, the kept account\'s projects are still listed');
  const kept = fileId(a.work, mine, 'main.bel');
  a.work.setText(kept, 'worked on signed out\n', mine);
  expect(a.work.getProject(mine).owner === 'u_dean', 'and stay the account\'s: nobody else adopts them');
  a.work.setAccount('u_guest');
  expect(!shown().includes(mine), 'another account signed in does not see them');
  a.work.keepAccountProjects('u_guest');
  a.work.setAccount(null);
  expect(shown().includes(mine), 'and a second account keeping its own does not hide the first\'s');
  const res = await signIn(a, server, 'u_dean').syncAll();
  expect(statusOf(res, mine) === 'pushed' && server.history(mine).versions.length === v1 + 1,
    'the same account signing in again takes them back, and what was done signed out goes up');
  const list = a.device.get('keptAccounts');
  expect(!list.includes('u_dean') && list.includes('u_guest'), `it leaves the kept list; the other account stays on it (${JSON.stringify(list)})`);
  a.work.setAccount(null);
  expect(!shown().includes(mine), 'signed out again without keeping: not listed');
}

// ── 14. edits made offline: what they are, the cloud's side, the cloud's version ──
{
  const { server, a, b } = world();
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  a.work.setText(main, 'rec nat : type.\n', pid);
  const extra = addFile(a.work, pid, 'extra.bel', 'x\n');
  const gone = a.work.createProject('Gone');
  const cut = a.work.createProject('Cut there');
  await a.engine.syncAll();
  await b.engine.syncAll();
  const name0 = a.work.getProject(pid).name;
  expect(same(await a.engine.localChanges(), []), 'synced: nothing of this device\'s waits');

  // Offline on A.
  a.work.setText(main, 'rec nat : type.\nz : nat.\n', pid);
  const notes = addFile(a.work, pid, 'notes.bel', 'n\n');
  renameFile(a.work, pid, extra, 'extra2.bel');
  a.work.renameProject(pid, 'Renamed');
  const fresh = a.work.createProject('Fresh');
  a.work.deleteProject(gone);
  const cutMain = fileId(a.work, cut, 'main.bel');
  a.work.setText(cutMain, 'edited offline\n', cut);
  // Meanwhile B deletes "Cut there".
  b.work.deleteProject(cut);
  await b.engine.syncAll();

  const list = await a.engine.localChanges();
  const byId = Object.fromEntries(list.map((p) => [p.pid, p]));
  const changeOf = (p, fid) => (p.files.find((f) => f.fid === fid) || {}).change;
  expect(list.length === 4, `four projects changed here (${list.map((p) => p.name).join(', ')})`);
  expect(byId[pid] && byId[pid].name === 'Renamed' && byId[pid].renamed && !byId[pid].isNew, 'a changed project is listed, and says it was renamed');
  expect(changeOf(byId[pid], main) === 'edited' && changeOf(byId[pid], notes) === 'added' && changeOf(byId[pid], extra) === 'renamed',
    'each file says how it changed');
  expect(byId[fresh] && byId[fresh].isNew, 'a project made offline is new');
  expect(byId[gone] && byId[gone].deleted && byId[gone].name === 'Gone', 'a project deleted offline is listed by the name it had');
  expect(byId[cut] && changeOf(byId[cut], cutMain) === 'edited', 'and one edited here');

  const side = await a.engine.cloudSide(pid, [main, notes]);
  expect(side.state === 'present' && side.name === name0, `the cloud's side of it, by the cloud's name (${side.state}, ${side.name})`);
  expect(side.texts[main] === 'rec nat : type.\n' && side.texts[notes] === null, 'with the cloud\'s text of each file, null where it has none');
  expect((await a.engine.cloudSide(fresh)).state === 'absent', 'the cloud never had the new one');
  expect((await a.engine.cloudSide(cut)).state === 'deleted', 'and deleted the other');

  // "Use the cloud’s", project by project.
  const versions = server.history(pid).versions.length;
  expect(await a.engine.useCloud(pid), 'the cloud\'s version is taken');
  expect(same(projectState(a.work, pid), projectState(b.work, pid)), 'the project is the cloud\'s again: texts, tree and name');
  expect(!(await a.engine.localChanges()).some((p) => p.pid === pid), 'and nothing of it waits');
  expect(await a.engine.useCloud(gone) && a.work.getProject(gone) && !a.work.readTombstones()[gone], 'a project deleted here comes back, and its tombstone goes');
  expect(await a.engine.useCloud(cut) && !a.work.getProject(cut) && !a.work.readTombstones()[cut], 'one the cloud deleted goes here too');
  expect((await a.engine.useCloud(fresh)) === false && a.work.getProject(fresh), 'the new one has no cloud version: nothing is taken, nothing lost');
  const res = await a.engine.syncAll();
  expect(statusOf(res, pid) === 'clean' && server.history(pid).versions.length === versions, 'the next round sends nothing for it');
  expect(statusOf(res, gone) === 'clean', 'nor for the one brought back');
  expect(!(cut in res.projects) && !a.work.getProject(cut), 'and does not bring back the one the cloud deleted');
  expect(statusOf(res, fresh) === 'pushed', 'the new one goes up as ever');
}
{
  // Taking the cloud's version settles files waiting for review.
  const { a, b } = world();
  const pid = a.work.projectId();
  const main = fileId(a.work, pid, 'main.bel');
  a.work.setText(main, 'theorem\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  a.work.setText(main, 'theorem by A\n', pid);
  b.work.setText(main, 'theorem by B\n', pid);
  await a.engine.syncAll();
  await b.engine.syncAll();
  expect(b.work.readConflict(main, pid), 'a file waits for review');
  addFile(b.work, pid, 'more.bel', 'more\n');
  expect(await b.engine.useCloud(pid) && !b.work.readConflict(main, pid), 'the cloud\'s version: nothing waits for review any more');
  expect(b.work.getText(main, pid) === 'theorem by A\n' && !fileId(b.work, pid, 'more.bel'), 'and the project is exactly the cloud\'s');
}

// ── 15. signing out and in again: no ghost, and back to the work ────────────
{
  // A blank placeholder: what BelJar makes so the list is never empty.
  const server = createMemoryServer({ hash: syncHash });
  const a = makeDevice(server, { name: 'A', account: null });
  const blank = a.work.projectId();
  expect(a.work.isBlankProject(blank), 'the project a fresh browser starts with is a blank placeholder');
  const main = fileId(a.work, blank, 'main.bel');
  a.work.setText(main, 'x', blank);
  expect(!a.work.isBlankProject(blank), 'a character in it makes it work');
  a.work.setText(main, '', blank);
  expect(a.work.isBlankProject(blank), 'emptied again, it is blank again: nothing in it to lose');
  a.work.renameProject(blank, 'Lemmas');
  expect(!a.work.isBlankProject(blank), 'renamed, it is the person’s');
  a.work.renameProject(blank, 'Untitled Project');
  expect(a.work.isBlankProject(blank), 'the default name before 2026-10-06 still marks a placeholder');
  a.work.renameProject(blank, 'Untitled project');
  addFile(a.work, blank, 'more.bel', '');
  expect(!a.work.isBlankProject(blank), 'with a second file, too');
  signIn(a, server, 'u_dean');
  const theirs = a.work.createProject('Untitled project');
  expect(!a.work.isBlankProject(theirs), 'an account’s own empty project is never a placeholder to drop');
}
{
  // ⛔ Why signing out signs out BEFORE removing: reading the project list
  // creates a project when none is visible, for whoever is signed in. A live
  // page reads it on every file event (the adoption listener did).
  const server = createMemoryServer({ hash: syncHash });
  const ghostly = (order) => {
    const a = makeDevice(server, { name: 'G' + order, account: 'u_dean' });
    const pid = a.work.projectId();
    a.work.setText(fileId(a.work, pid, 'main.bel'), 'work\n', pid);
    const off = a.work.onFileChange(() => a.work.listProjects()); // as the adoption listener does
    if (order === 'remove-first') {
      a.work.removeAccountProjects('u_dean');
      a.work.setAccount(null);
    } else {
      a.work.setAccount(null);
      a.work.removeAccountProjects('u_dean');
    }
    off();
    return a.work.allProjects();
  };
  const old = ghostly('remove-first');
  expect(old.some((p) => p.owner === 'u_dean'), 'removing while still signed in reads a new project into being, for the account: the ghost');
  const now = ghostly('sign-out-first');
  expect(!now.some((p) => p.owner === 'u_dean') && now.length === 1 && now[0].owner === null,
    `signed out first, the only project made is this browser's own placeholder (${JSON.stringify(now.map((p) => p.owner))})`);
}
{
  // What the account had open is remembered, and handed back once.
  const server = createMemoryServer({ hash: syncHash });
  const a = makeDevice(server, { name: 'A', account: null });
  a.work.projectId();
  signIn(a, server, 'u_dean');
  expect(JSON.stringify(a.work.resumeFor('u_dean')) === '{"project":""}', 'a fresh sign-in: back to the account’s work, its newest');
  const thesis = a.work.createProject('Thesis');
  a.work.setActiveProject(thesis);
  a.work.setAccount(null);
  a.work.removeAccountProjects('u_dean');
  expect(a.work.resumeFor('u_dean').project === thesis, 'signing out with Thesis open remembers it');
  a.work.setAccount('u_dean');
  expect(a.work.resumeFor('u_dean').project === thesis, 'signing in again keeps it');
  expect(a.work.resumeFor('u_other') === null, 'for that account only');
  a.work.clearResume();
  expect(a.work.resumeFor('u_dean') === null, 'and once back, it is forgotten');
  a.work.setAccount(null);
  a.work.setAccount('u_other');
  expect(a.work.resumeFor('u_other').project === '' && a.work.resumeFor('u_dean') === null, 'another account signing in gets its own');
}

// ── collaborators: two accounts on one project (docs/PERSIST.md §5.13) ───────
{
  const handles = { u_dean: 'dean', u_other: 'other' };
  const server = createMemoryServer({
    hash: syncHash,
    handleOf: (a) => handles[a] || null,
    accountOf: (h) => Object.keys(handles).find((a) => handles[a] === h) || null,
  });
  const mine = makeDevice(server, { name: 'Dean', account: 'u_dean' });
  const theirs = makeDevice(server, { name: 'Other', account: 'u_other' });
  const pid = mine.work.projectId();
  const main = fileId(mine.work, pid, 'main.bel');
  mine.work.setText(main, 'one\ntwo\nthree\n', pid);
  await mine.engine.syncAll();
  expect((await server.transport('u_dean').invite(pid, 'other')).ok, 'the owner invites a collaborator');

  let res = await theirs.engine.syncAll();
  const there = theirs.work.getProject(pid);
  expect(statusOf(res, pid) === 'downloaded' && there.owner === 'u_other' && there.sharedBy === 'dean',
    `the project comes down to the collaborator, carried by their account's sync, saying whose it is (${JSON.stringify(there)})`);
  expect(!mine.work.getProject(pid).sharedBy, "on the owner's device it is simply theirs");

  theirs.work.setText(main, 'one\ntwo\nTHREE\n', pid);
  res = await theirs.engine.syncAll();
  expect(statusOf(res, pid) === 'pushed', 'the collaborator edits and it goes up');
  mine.work.setText(main, 'ONE\ntwo\nthree\n', pid);
  await mine.engine.syncAll();
  await theirs.engine.syncAll();
  expect(mine.work.getText(main, pid) === 'ONE\ntwo\nTHREE\n' && theirs.work.getText(main, pid) === 'ONE\ntwo\nTHREE\n',
    'edits from both accounts merge as two devices\' do');

  // Removed with nothing changed here: it goes, and says so.
  await server.transport('u_dean').uninvite(pid, 'other');
  res = await theirs.engine.syncAll();
  expect(statusOf(res, pid) === 'gone' && !theirs.work.getProject(pid), 'removed, the project leaves the collaborator\'s browser');
  expect(theirs.notices.some((x) => x.kind === 'project-gone' && x.pid === pid), 'with a notice that they are no longer on it');
  expect(server.history(pid).versions.length >= 3 && !server.history(pid).versions.some((v) => v.deleted), 'and nothing happens to the project itself');

  // Removed with changes here: they are kept, in a copy of their own.
  await server.transport('u_dean').invite(pid, 'other');
  await theirs.engine.syncAll();
  theirs.work.setText(main, 'mine alone\n', pid);
  await server.transport('u_dean').uninvite(pid, 'other');
  res = await theirs.engine.syncAll();
  const copied = theirs.notices.find((x) => x.kind === 'project-copied');
  const copy = copied && theirs.work.getProject(copied.pid);
  expect(statusOf(res, pid) === 'gone' && !theirs.work.getProject(pid) && copy && copy.owner === 'u_other' && !copy.sharedBy
    && theirs.work.readTree(copied.pid).files.some((f) => theirs.work.getText(f.id, copied.pid) === 'mine alone\n'),
    'removed with changes made here, the changes are kept in a project of their own: an edit is never lost to a removal');
  res = await theirs.engine.syncAll();
  expect(statusOf(res, copied.pid) === 'pushed', 'and that copy is theirs to sync');

  // Deleted here by a collaborator: they leave it, and the project stays.
  await server.transport('u_dean').invite(pid, 'other');
  await theirs.engine.syncAll();
  expect(theirs.work.getProject(pid) && theirs.work.removeProject(pid), 'a collaborator deletes a shared project in their browser');
  res = await theirs.engine.syncAll();
  expect(statusOf(res, pid) === 'left' && !(await server.transport('u_other').heads()).some((h) => h.id === pid)
    && !server.history(pid).versions.some((v) => v.deleted), 'which is leaving it: the project is untouched, and no longer theirs to see');
}

console.log(`OK sync engine (${n} checks: push, pull, merge, conflict, deletes both ways, owners, lost answers, offline, damage, moving targets, an open editor, settings, ask about every file, kept on sign-out, offline changes and the cloud's version, signing out and back, collaborators)`);
