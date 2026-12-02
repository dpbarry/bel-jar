// Stage 5 of docs/PERSIST.md, in a real browser with two real tabs on one
// file: a change from the other tab appears live; unsaved edits that do not
// touch it merge and both survive; edits to the same line are kept both ways,
// marked in the strip and settled in Review differences; a newer BelJar stamping
// the storage stops this tab writing.
import { openProbe } from '../probe-harness.mjs';

const PORT = Number(process.env.PROBE_PORT || 8884);
const ready = () => window.Persist && window.CurrentEditor && window.Frame && window.Frame.isMounted();
const { page: A, browser, check, errors, finish } = await openProbe({ port: PORT, waitFor: ready });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const text = (p) => p.evaluate(() => CurrentEditor.getView().state.doc.toString());
const stored = (p) => p.evaluate(() => Persist.getFileText(Persist.getActiveFileId()));
const save = (p) => p.evaluate(() => Commands.run('file.save'));
// Edit through the editor, as typing would, without needing focus.
const editAt = (p, find, insert) => p.evaluate(([f, ins]) => {
  const view = CurrentEditor.getView();
  const doc = view.state.doc.toString();
  const at = f === null ? doc.length : doc.indexOf(f);
  if (at < 0) throw new Error('not found: ' + f);
  view.dispatch({ changes: { from: at, to: f === null ? at : at + f.length, insert: ins } });
}, [find, insert]);
const until = async (p, fn, arg, what) => {
  try {
    await p.waitForFunction(fn, { timeout: 6000 }, arg);
    return true;
  } catch (_) {
    console.log('  timed out waiting for: ' + what);
    return false;
  }
};

let crash = null;
try {
  await A.evaluate(() => Persist.setFileText(Persist.getActiveFileId(), 'line 1\nline 2\n'));
  await until(A, () => CurrentEditor.getView().state.doc.toString() === 'line 1\nline 2\n', null, 'A to show the seed');

  const B = await browser.newPage();
  // The second tab opens the same project's editor: A's own address (edit.html?p=ID), since
  // index.html is home (PERSIST §5.11).
  await B.goto(A.url(), { waitUntil: 'domcontentloaded' });
  await B.waitForFunction(ready, { timeout: 60000 });
  check((await text(B)) === 'line 1\nline 2\n', 'tab B opens the same file');

  // ── a change from the other tab appears live ─────────────────────────────
  await editAt(B, null, 'from B\n');
  await save(B);
  const live = await until(A, () => CurrentEditor.getView().state.doc.toString().includes('from B'), null, "B's line in A");
  check(live, "tab A shows tab B's saved change without a reload");

  // ── unsaved edits that do not touch theirs: merged, both survive ─────────
  await editAt(A, 'line 1', 'line one (A)');
  await editAt(B, null, 'more from B\n');
  await save(B);
  await until(A, () => CurrentEditor.getView().state.doc.toString().includes('more from B'), null, 'the merge in A');
  const merged = await text(A);
  console.log('  A after merge:', JSON.stringify(merged));
  check(merged.includes('line one (A)') && merged.includes('more from B'), "A's unsaved edit and B's new line are both in A's editor");
  await save(A);
  const both = await stored(A);
  check(both.includes('line one (A)') && both.includes('more from B'), 'and both are in storage once A saves');
  const bSees = await until(B, () => CurrentEditor.getView().state.doc.toString().includes('line one (A)'), null, "A's edit in B");
  check(bSees, "and B, which had nothing unsaved, shows A's edit");

  // ── the same line on both sides: asked, and Keep both keeps both ────────
  await editAt(A, 'line 2', 'line 2 as A has it');
  await editAt(B, 'line 2', 'line 2 as B has it');
  await save(B);
  await A.bringToFront();
  // Nothing interrupts (PERSIST §4.4): both versions are kept, the strip says a file needs
  // review, and Review differences asks when opened.
  const marked = await until(A, () => Persist.listConflicts().length === 1, null, 'the conflict to be recorded');
  check(marked, 'A records the conflict');
  check(!(await A.$('.jar-prompt-dialog')), 'and nothing interrupts');
  check((await stored(A)).includes('line 2 as B has it') && (await text(A)).includes('line 2 as A has it'),
    "while it waits, storage keeps B's version and A's editor keeps A's");
  const segShown = await until(A, () => ((document.querySelector('.jar-strip__seg--sync') || {}).textContent || '').trim() === '1 file to review', null, 'the strip segment');
  check(segShown, 'the strip says what needs you (1 file to review)');
  await A.click('.jar-strip__seg--sync');
  const opened = await until(A, () => !!document.querySelector('.review__file'), null, 'Review differences');
  check(opened, 'clicking the strip opens Review differences');
  const review = await A.evaluate(() => ({
    intro: (document.querySelector('.review__intro') || {}).textContent || '',
    buttons: [...document.querySelectorAll('.review__file button')].map((b) => b.textContent.trim()),
  }));
  check(/changed here and in another tab/.test(review.intro) && review.buttons.join() === 'Use other tab,Keep mine',
    `it names the other tab and offers its version or mine (${JSON.stringify(review)})`);
  await A.click('.review__file [data-action="mine"]');
  const resolved = await until(A, () => Persist.listConflicts().length === 0 && !document.querySelector('.review__file'), null, 'the review to settle');
  check(resolved, 'Keep mine settles it, and the window closes with nothing left');
  await save(A);
  check((await stored(A)).includes('line 2 as A has it') && (await text(A)).includes('line 2 as A has it'),
    "the file keeps A's version, in the editor and in storage");
  const bTook = await until(B, () => CurrentEditor.getView().state.doc.toString().includes('line 2 as A has it'), null, "A's version in B");
  check(bTook, "and B, which had saved, shows A's version");

  // ── a newer BelJar stamps the storage: this tab stops writing ────────────
  const before = await stored(A);
  await B.evaluate(() => localStorage.setItem('beljar/schema', '999'));
  await A.bringToFront();
  const readOnly = await until(A, () => Persist.isReadOnly(), null, 'read-only in A');
  check(readOnly, 'A turns read-only the moment another tab stamps a newer version');
  const warned = await until(A, () => /updated in another tab/.test(document.body.textContent || ''), null, 'the reload prompt');
  check(warned, 'and says so, offering a reload');
  await editAt(A, null, 'typed after the upgrade\n');
  await save(A);
  check((await stored(A)) === before, 'nothing A types after that reaches storage');
  await B.close();

  check(errors.length === 0, `no page errors (${errors.join(' | ')})`);
} catch (e) {
  crash = e;
}
await finish(crash);
