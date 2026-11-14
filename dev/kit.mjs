/**
 * The kit page (dev/kit.html): BelJar's components, drawn by the app's own
 * modules, on one page.
 *
 * ⛔ Nothing here is a copy of a component. A row is `rowNode`, a button is
 * `actionButton`, the cloud is `cloudSvg`, a menu is `Menu.open`, the two
 * headers are read out of the two documents. A specimen retyped here would
 * show what the kit thinks ships, which is the one thing a kit is for avoiding.
 *
 * The app's sources are loaded as they are written (native modules, no build):
 * a change to a component shows here on reload. The page has no store behind
 * it, so what a specimen DOES is not on show, only how it looks; the parts that
 * would reach for a project are inert.
 */
import { settingRow } from '../js/persist/settings-schema.mjs';

// The few modules that read a setting as they load get the settings' own defaults.
window.Settings = {
  get: (id) => { const row = settingRow(id); return row ? row.default : undefined; },
  set: () => true,
  reset: () => true,
  revision: () => 0,
  values: () => ({}),
  subscribe: () => () => {},
};

const { Routes } = await import('../js/frame/routes.mjs');
await import('../js/ui/tooltips.mjs');
await import('../js/ui/menu.mjs');
await import('../js/ui/toasts.mjs');
const { actionButton, buildActions, el, PromptDialog } = await import('../js/ui/prompt-dialog.mjs');
const { cloudLook, cloudSvg } = await import('../js/account/cloud-glyphs.mjs');
const home = await import('../js/home/home.mjs');
const homeLibrary = await import('../js/home/home-library.mjs');

const kit = document.getElementById('kit');

function section(title, about) {
  const sec = el('section', 'kit-section');
  sec.appendChild(el('h2', 'kit-section__title', title));
  if (about) sec.appendChild(el('p', 'kit-section__about', about));
  const list = el('div', 'kit-specimens');
  sec.appendChild(list);
  kit.appendChild(sec);
  return list;
}

/** Two frames: long enough for a component to have opened and taken its shown state. */
const settled = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 250))));

/**
 * A component that floats over the app (a menu, a toast), in the page instead:
 * the nodes the component itself made, cloned as they are once shown, and set
 * in the frame. The look is the component's; only where it sits is the kit's.
 */
function inFlow(frame, nodes) {
  for (const node of nodes) {
    const copy = node.cloneNode(true);
    copy.style.left = '';
    copy.style.top = '';
    copy.style.right = '';
    copy.style.bottom = '';
    // Where it sits is the kit's: a component that centres itself on the screen
    // (the palette) is set in its frame instead.
    copy.style.transform = 'none';
    copy.style.margin = '0';
    copy.classList.add('kit-inflow');
    // A picture of the component: its ids belong to the live one.
    for (const n of [copy, ...copy.querySelectorAll('[id]')]) n.removeAttribute('id');
    frame.appendChild(copy);
  }
}

/**
 * A specimen that could not be drawn says so in its frame, by name, instead of
 * taking the page down with it (probe-kit fails on any).
 */
async function drawn(frame, draw) {
  try {
    await draw();
  } catch (e) {
    frame.appendChild(el('p', 'kit-missing kit-failed', 'Could not draw this here: ' + String(e && e.message || e)));
  }
}

/** One button, in the row a dialog would set it in (so it takes its own width). */
function loneButton(frame, label, action) {
  const row = buildActions([{ action, label, variant: 'secondary' }], 'row');
  frame.appendChild(row);
  return row.querySelector('button');
}

function specimen(list, label, frameClass) {
  const wrap = el('div', 'kit-specimen');
  wrap.appendChild(el('p', 'kit-specimen__label', label));
  const frame = el('div', 'kit-frame' + (frameClass ? ' ' + frameClass : ''));
  wrap.appendChild(frame);
  list.appendChild(wrap);
  return frame;
}

async function documentOf(file) {
  const res = await fetch(new URL('../' + file, import.meta.url));
  return new DOMParser().parseFromString(await res.text(), 'text/html');
}

/** A header as its document ships it; `signedIn` shows the cloud and the avatar it gains. */
function headerOf(doc, signedIn) {
  const header = doc.querySelector('body > header').cloneNode(true);
  // Home's two views, drawn by home's own builder (js/home/home-library.mjs), Projects here; the id is the live page's.
  const nav = header.querySelector('#home-nav');
  if (nav) {
    nav.removeAttribute('id');
    nav.append(...homeLibrary.navNodes('projects'));
  }
  for (const a of header.querySelectorAll('a[href]')) a.addEventListener('click', (e) => e.preventDefault());
  if (signedIn) {
    const cloud = header.querySelector('#btn-sync');
    if (cloud) {
      cloud.hidden = false;
      cloud.dataset.state = 'synced';
      cloud.innerHTML = cloudSvg(cloudLook('synced'));
    }
    const account = header.querySelector('#btn-account');
    if (account) {
      account.hidden = false;
      account.classList.add('is-signed-in');
      account.replaceChildren(el('span', 'account-avatar account-initial', 'D'));
    }
  }
  // Signed out, the account button is as the page ships it: its placeholder.
  const name = header.querySelector('#header-context-name');
  if (name) name.textContent = 'Lecture notes';
  return header;
}

// ── headers ─────────────────────────────────────────────────────────────────
{
  const [homeDoc, editDoc] = await Promise.all([documentOf('index.html'), documentOf('edit.html')]);
  const list = section('Headers', 'Read out of index.html and edit.html. Signed in, a header gains the cloud and the avatar. Signed out on home, the sign-in box sits under the account button, once.');
  const signedOut = specimen(list, 'Home, signed out', 'kit-frame--flush');
  const signedOutHeader = headerOf(homeDoc, false);
  signedOut.appendChild(signedOutHeader);
  await import('../js/ui/hint.mjs');
  const account = signedOutHeader.querySelector('#btn-account');
  window.Hint.show({
    anchor: account,
    text: home.SIGN_IN_HINT_TEXT,
    side: 'below',
    align: 'end',
    once: false,
    onClick: () => {},
  });
  const liveHint = document.getElementById('hint-root');
  const hintCopy = liveHint.cloneNode(true);
  hintCopy.removeAttribute('id');
  hintCopy.classList.add('kit-inflow');
  hintCopy.hidden = false;
  hintCopy.style.left = '';
  hintCopy.style.top = '';
  hintCopy.style.visibility = '';
  hintCopy.style.opacity = '';
  hintCopy.style.pointerEvents = '';
  const inset = signedOutHeader.getBoundingClientRect().right - account.getBoundingClientRect().right;
  hintCopy.style.marginLeft = 'auto';
  hintCopy.style.marginRight = inset + 'px';
  hintCopy.style.marginTop = getComputedStyle(signedOutHeader).getPropertyValue('--header-menu-gap').trim() || '0.3rem';
  hintCopy.style.marginBottom = '0.75rem';
  signedOut.appendChild(hintCopy);
  const arrowX = hintCopy.offsetWidth - account.offsetWidth / 2;
  hintCopy.style.setProperty('--hint-arrow-x', Math.max(12, Math.min(hintCopy.offsetWidth - 12, arrowX)) + 'px');
  window.Hint.dismiss();
  liveHint.hidden = true;
  liveHint.classList.remove('is-visible', 'is-leaving');
  specimen(list, 'Home, signed in', 'kit-frame--flush').appendChild(headerOf(homeDoc, true));
  specimen(list, 'The editor, signed out', 'kit-frame--flush').appendChild(headerOf(editDoc, false));
  specimen(list, 'The editor, signed in', 'kit-frame--flush').appendChild(headerOf(editDoc, true));
  window.__kitHomeDoc = homeDoc;
}

// ── panel headers ───────────────────────────────────────────────────────────
{
  const editDoc = await documentOf('edit.html');
  const list = section('Panel headers', 'Read out of edit.html, each in its panel, open as the workspace opens it: the label first, the controls at the end.');
  for (const [id, label] of [['explorer', 'Explorer'], ['inspector', 'Inspector'], ['library', 'Library'], ['harpoon', 'Harpoon']]) {
    const panel = editDoc.getElementById(id + '-panel');
    if (!panel) continue;
    const workspace = el('div', 'workspace is-' + id + '-open kit-inflow');
    const shell = el('div', panel.className);
    const header = panel.querySelector('.panel-header').cloneNode(true);
    // Ids belong to the editor's one copy; these are pictures of it.
    for (const n of [header, ...header.querySelectorAll('[id]')]) n.removeAttribute('id');
    shell.appendChild(header);
    workspace.appendChild(shell);
    specimen(list, label, 'kit-frame--flush kit-frame--panel').appendChild(workspace);
  }
}

// ── buttons ─────────────────────────────────────────────────────────────────
{
  const list = section('Buttons', 'actionButton (js/ui/prompt-dialog.mjs): the one text button, in its four weights.');
  const variants = ['primary', 'secondary', 'danger', 'ghost'].map((v) => ({ action: v, label: v.charAt(0).toUpperCase() + v.slice(1), variant: v }));
  specimen(list, 'Primary, secondary, danger, ghost: in a row, as a dialog sets them').appendChild(buildActions(variants, 'row'));
  const off = buildActions(variants, 'row');
  for (const b of off.querySelectorAll('button')) b.disabled = true;
  specimen(list, 'Each one disabled').appendChild(off);
  specimen(list, 'Stacked, as a dialog with long answers sets them').appendChild(buildActions(variants.slice(0, 2)));
}

// ── the cloud ───────────────────────────────────────────────────────────────
{
  const list = section('The cloud', 'cloudSvg (js/account/cloud-glyphs.mjs): one indicator for sync, in every state the summary has.');
  const row = specimen(list, 'Each state of the sync summary, and the look it takes', 'kit-frame--row');
  for (const state of ['synced', 'pending', 'syncing', 'offline', 'differs', 'held', 'error']) {
    const cell = el('span', 'kit-cloud');
    const btn = el('button', 'icon-btn sync-cloud');
    btn.type = 'button';
    btn.dataset.state = state;
    btn.setAttribute('aria-label', state);
    btn.innerHTML = cloudSvg(cloudLook(state));
    cell.append(btn, el('span', null, state));
    row.appendChild(cell);
  }
}

// ── a menu ──────────────────────────────────────────────────────────────────
{
  const list = section('Menus', 'Menu (js/ui/menu.mjs), opened as the app opens it: a status row, a section, items, a separator.');
  const anchor = loneButton(specimen(list, 'The live one: press it'), 'Open the menu', 'menu');
  const frame = specimen(list, 'A popover: state first, then what you can do');
  const items = () => [
    { type: 'status', title: 'All changes synced', detail: 'Synced 2 minutes ago' },
    { type: 'separator' },
    { label: 'Sync now', onSelect() {} },
    { label: 'Review differences', onSelect() {}, disabled: true },
    { type: 'section', label: 'Project' },
    { label: 'Rename…', onSelect() {}, shortcut: 'F2' },
    { label: 'Download', onSelect() {} },
    { type: 'separator' },
    { label: 'Delete…', onSelect() {} },
  ];
  const open = () => window.Menu.open({ anchor, items: items(), side: 'bottom', align: 'start' });
  anchor.addEventListener('click', open);
  open();
  await settled();
  inFlow(frame, document.querySelectorAll('#menu-root .menu'));
  window.Menu.closeAll();
}

// ── dialog cards ────────────────────────────────────────────────────────────
{
  const list = section('Dialogs', 'PromptDialog (js/ui/prompt-dialog.mjs), opened as the app opens it and then set in the page instead of over it.');
  const card = async (label, opts) => {
    const frame = specimen(list, label);
    const answered = PromptDialog.open(opts);
    await settled();
    // The one over the page: an earlier specimen is an open dialog too, in its frame.
    const real = document.querySelector('dialog.jar-dialog:modal');
    if (!real) return;
    inFlow(frame, [real]);
    real.querySelector('button[data-action]').click();
    await answered;
    await settled();
  };
  await card('A choice only a person can make: the message, one note, two buttons in a row', {
    message: 'Not everything is in the cloud yet',
    note: 'Signing out removes your projects from this browser, with what hasn’t synced.',
    layout: 'row',
    buttons: [
      { action: 'out', label: 'Sign out anyway', variant: 'secondary' },
      { action: 'stay', label: 'Stay signed in', variant: 'primary' },
    ],
  });
  await card('About one thing, named: the subject in mono, a destructive answer', {
    subject: 'Lecture notes',
    message: 'Delete this project and its 4 files?',
    layout: 'row',
    buttons: [
      { action: 'no', label: 'Cancel', variant: 'secondary' },
      { action: 'yes', label: 'Delete', variant: 'danger' },
    ],
  });
}

// ── sharing ─────────────────────────────────────────────────────────────────
{
  const list = section('Sharing', 'The Share window (js/ui/share-window.mjs), opened as the app opens it over a stand-in cloud, in each state it has; then a link as Version history shows it.');
  const { openShareWindow, shareVersion } = await import('../js/ui/share-window.mjs');
  const now = Date.now();
  const HOUR = 3600 * 1000;
  // A cloud that answers at once: the links it is given, and a link when one is made.
  const cloud = (links, synced = true, people = null) => ({
    getActiveProjectId: () => 'kit',
    projects: () => [{ id: 'kit', name: 'Calf work' }],
    getProjectName: () => 'Calf work',
    confirmSynced: async () => ({ ok: synced }),
    shareLinks: async () => links,
    makeShare: async (pid, version) => ({ ok: true, id: 'EwHUoT5YHnUZ4FppighmVA', version, createdAt: now, versionAt: now - 2 * HOUR }),
    revokeShare: async () => ({ ok: true }),
    // People (docs/PERSIST.md §5.13): who is on it, as the server would answer.
    projectPeople: async () => people,
    invitePerson: async () => ({ ok: true }),
    removePerson: async () => ({ ok: true }),
    inviteLink: async () => ({ ok: true, id: 'Jq4mT8vRz2KwNcX7bY1aLp' }),
    revokeInviteLink: async () => ({ ok: true }),
    leaveProject: async () => ({ ok: true }),
  });
  const signedIn = { user: () => ({ login: 'dean-b', handle: 'dean-b' }), available: () => true, signIn() {} };
  const signedOut = { user: () => null, available: () => true, signIn() {} };
  const standIn = async (persist, account, draw) => {
    const was = [window.Persist, window.Account];
    window.Persist = persist;
    window.Account = account;
    try {
      await draw();
    } finally {
      [window.Persist, window.Account] = was;
    }
  };
  const shareCard = (label, persist, account) => {
    const frame = specimen(list, label);
    return drawn(frame, () => standIn(persist, account, async () => {
      await openShareWindow('kit', 'Calf work');
      await settled();
      // The live window (a body's child), not a picture of one already in a frame.
      const real = document.querySelector('body > dialog.share-window-wrap[open]:not(.is-leaving)');
      if (!real) throw new Error('the window did not open');
      inFlow(frame, [real]);
      real.querySelector('.jar-dialog__close').click();
      // Gone before the next one opens, so each specimen is its own window.
      for (let i = 0; i < 40 && real.isConnected; i += 1) await settled();
    }));
  };
  await shareCard('No link yet: who can read it, and Copy link', cloud([]), signedIn);
  await shareCard('A link, with changes not in the cloud yet, and links to single versions', cloud([
    { id: 'wXn8I_iEGU4FppighmVA2k', version: 0, createdAt: now, versionAt: 0 },
    { id: 'EwHUoT5YHnUZ4FppighmVA', version: 7, createdAt: now - HOUR, versionAt: now - 2 * HOUR },
    { id: 'Q9a2LmZr7TvKc3NpXy0bWe', version: 3, createdAt: now - 72 * HOUR, versionAt: now - 72 * HOUR },
  ], false), signedIn);
  await shareCard('Links to single versions, and none to the project', cloud([
    { id: 'EwHUoT5YHnUZ4FppighmVA', version: 7, createdAt: now - HOUR, versionAt: now - 2 * HOUR },
  ]), signedIn);
  await shareCard('Signed out', cloud([]), signedOut);
  const DAY = 24 * HOUR;
  await shareCard('People, as the owner sees them: two on it, one invited, and the invite link', cloud([
    { id: 'wXn8I_iEGU4FppighmVA2k', version: 0, createdAt: now, versionAt: 0 },
  ], true, {
    owner: 'dean-b',
    link: 'Jq4mT8vRz2KwNcX7bY1aLp',
    members: [{ handle: 'brigitte-p', since: now - 3 * DAY }, { handle: 'kai-l', since: now - DAY }],
    invited: [{ handle: 'sam-osei', since: now - HOUR }],
  }), signedIn);
  await shareCard('People before anyone is invited: the field, and Copy invite link', cloud([], true, {
    owner: 'dean-b', link: null, members: [], invited: [],
  }), signedIn);
  await shareCard('People, as a collaborator sees them: who is on it, and Leave', cloud([], true, {
    owner: 'brigitte-p', link: null,
    members: [{ handle: 'dean-b', since: now - 3 * DAY }, { handle: 'kai-l', since: now - DAY }],
    invited: [],
  }), signedIn);
  const frame = specimen(list, 'A link to one version, made from Version history', 'kit-frame--panel');
  await drawn(frame, () => standIn(cloud([]), signedIn, async () => {
    const into = el('div', 'history__shared kit-share-inline');
    frame.appendChild(into);
    await shareVersion('kit', 7, now - 2 * HOUR, into);
  }));
}

// ── publishing ──────────────────────────────────────────────────────────────
{
  const list = section('Publishing', 'The Publish window (js/ui/publish-window.mjs), opened as the app opens it over a stand-in cloud, in each state a listing has.');
  const { openPublishWindow } = await import('../js/ui/publish-window.mjs');
  const now = Date.now();
  const HOUR = 3600 * 1000;
  const words = { id: 'Lq4mT8vRz2KwNcX7bY1aLp', title: 'Strong normalization', summary: 'Tait’s method for the simply typed lambda calculus, with products.', tags: ['logical relations', 'normalization'], createdAt: now - 48 * HOUR, updatedAt: now - HOUR };
  const sub = (version, state, level, reasons = []) => ({
    version, state, level, label: level ? { checked: 'Checked', types: 'Types only', failed: 'Failed' }[level] : null, reasons, checkedAt: state === 'done' ? now - 2 * HOUR : null,
  });
  const NO_TOTALITY = [{ file: 'sn.bel', line: 41, theorem: 'reduce', words: 'reduce has no totality declaration, so Beluga does not check that it terminates.' }];
  const FAILURE = [{ file: 'sn.bel', line: 18, theorem: null, words: 'Beluga refused it: Error: Ill-typed expression. Expected type [⊢ tm A] but found [⊢ tm B].' }];
  const cloud = (listing, sharedBy = null) => ({
    getActiveProjectId: () => 'kit',
    projects: () => [{ id: 'kit', name: 'Strong normalization', sharedBy }],
    getProjectName: () => 'Strong normalization',
    projectStats: () => ({ files: 4, size: 18240, editedAt: now - HOUR }),
    confirmSynced: async () => ({ ok: true }),
    projectListing: async () => listing,
    publishProject: async () => ({ ok: true, listing }),
    unpublishProject: async () => ({ ok: true }),
  });
  const signedIn = { user: () => ({ login: 'dean-b', handle: 'dean-b' }), available: () => true, signIn() {} };
  const signedOut = { user: () => null, available: () => true, signIn() {} };
  const card = (label, persist, account) => {
    const frame = specimen(list, label);
    return drawn(frame, async () => {
      const was = [window.Persist, window.Account];
      window.Persist = persist;
      window.Account = account;
      try {
        await openPublishWindow('kit', 'Strong normalization');
        await settled();
        const real = document.querySelector('body > dialog.publish-window-wrap[open]:not(.is-leaving)');
        if (!real) throw new Error('the window did not open');
        inFlow(frame, [real]);
        real.querySelector('.jar-dialog__close').click();
        for (let i = 0; i < 40 && real.isConnected; i += 1) await settled();
      } finally {
        [window.Persist, window.Account] = was;
      }
    });
  };
  const listed = (shown, latest) => Object.assign({}, words, { state: shown ? 'listed' : 'draft', shown, latest });
  await card('Not published: the listing\'s words, and Publish', cloud(null), signedIn);
  await card('A draft, waiting for the verifier', cloud(listed(null, sub(1, 'waiting', null))), signedIn);
  await card('Not listed: the version failed, with its reasons', cloud(listed(null, sub(1, 'done', 'failed', FAILURE))), signedIn);
  await card('Listed, Checked', cloud(listed(sub(2, 'done', 'checked'), sub(2, 'done', 'checked'))), signedIn);
  await card('Listed, Types only, with why, and a newer version waiting', cloud(listed(sub(2, 'done', 'types', NO_TOTALITY), sub(3, 'waiting', null))), signedIn);
  await card('As a collaborator sees it: how it stands, and that the owner publishes', cloud(listed(sub(2, 'done', 'checked'), sub(2, 'done', 'checked')), 'brigitte-p'), signedIn);
  await card('Signed out', cloud(null), signedOut);
}

// ── home ────────────────────────────────────────────────────────────────────
{
  const list = section('Home', 'The page\'s own column, read out of index.html and filled by home\'s own builders (js/home/home.mjs): rowNode, startNodes, linkNodes, findNodes.');
  const now = Date.now();
  const rows = [
    [{ id: 'p_01m3xq1ph808nx8xjd4jj1rhca', name: 'Lecture notes' }, { editedAt: now - 2 * 60 * 1000 }, 0],
    [{ id: 'p_01m3xq1ph808nx8xjd4jj1rhcb', name: 'Assignment 3' }, { editedAt: now - 3 * 3600 * 1000 }, 0],
    [{ id: 'p_01m3xq1ph808nx8xjd4jj1rhcc', name: 'Thesis' }, { editedAt: now - 30 * 3600 * 1000 }, 2],
    [{ id: 'p_01m3xq1ph808nx8xjd4jj1rhcd', name: 'A project with a name long enough that it has to be cut short somewhere before its date' }, { editedAt: now - 9 * 86400 * 1000 }, 0],
    [{ id: 'p_01m3xq1ph808nx8xjd4jj1rhce', name: 'Scratch' }, { editedAt: now - 400 * 86400 * 1000 }, 0],
  ];
  /** Home's `<main>`, as its document ships it, in a frame: inert, since its actions need a store. */
  const page = (label, mode) => {
    const frame = specimen(list, label, 'kit-frame--flush kit-frame--home');
    frame.inert = true;
    const main = window.__kitHomeDoc.querySelector('main.home').cloneNode(true);
    main.dataset.mode = mode;
    frame.appendChild(main);
    const part = (id) => main.querySelector('#' + id);
    part('home-actions').append(...home.startNodes());
    part('home-links').append(...home.linkNodes());
    return { main, part };
  };

  // Coming back: the ways to start, then the projects (one with files to review, one being opened).
  const back = page('Coming back: the ways to start, the projects (one with files to review, one being opened)', 'returning');
  back.part('home-projects-section').hidden = false;
  back.part('home-find').hidden = false;
  back.part('home-find').append(...home.findNodes('Ctrl+K'));
  for (const [p, stats, review] of rows) back.part('home-list').appendChild(home.rowNode(p, stats, review));
  back.part('home-list').children[1].setAttribute('data-opening', '');

  // No project: the list stays, and says so where the first row would be.
  const none = page('No project: the list stays, and says so', 'first');
  none.part('home-projects-section').hidden = false;
  none.part('home-find').hidden = false;
  none.part('home-find').append(...home.findNodes('Ctrl+K'));
  none.part('home-list').appendChild(home.emptyRow());

  // The quiet lines.
  const lines = page('The quiet lines: a project that is not here, news in passing, Safari\'s seven days', 'first');
  for (const [id, text] of [
    ['home-waiting', 'That project isn’t in this browser.'],
    ['home-news', 'Start page: Last project'],
    ['home-risk', 'Safari deletes this site’s data after 7 days without a visit. Sign in, or download your projects, to keep them.'],
  ]) {
    lines.part(id).hidden = false;
    lines.part(id).textContent = text;
  }
  // One document, one of each id: the specimens keep their classes and give up their ids.
  for (const node of document.querySelectorAll('.kit-frame--home [id]')) node.removeAttribute('id');
}

// ── the Library ─────────────────────────────────────────────────────────────
{
  const list = section('The Library', 'The catalogue (js/library/catalogue-view.mjs), a record (record-view.mjs) and the editor\'s panel (panel-view.mjs), drawn by their own modules from library/records.json (docs/LIBRARY.md).');
  const R = await import('../js/library/records.mjs');
  const { drawCatalogue } = await import('../js/library/catalogue-view.mjs');
  const { drawRecord } = await import('../js/library/record-view.mjs');
  const { drawPanel } = await import('../js/library/panel-view.mjs');
  const { loadCodeDrawer, drawCode } = await import('../js/library/code-loader.mjs');
  const data = await R.loadRecords();
  const pub = R.publishedRecord({
    id: 'AbCdEfGhIjKlMnOpQrStUv', title: 'Strong normalization', summary: 'Tait’s method for the simply typed λ-calculus, with products.',
    tags: ['normalization', 'STLC'], handles: ['dean-b', 'brigitte-p'], verdict: { level: 'checked', label: 'Checked' }, version: 3, at: Date.now(),
    files: [{ path: 'sn.bel' }, { path: 'lemmas.bel' }, { path: 'sources.cfg' }],
  });
  const withPub = R.withPublished(data, [pub]);
  const frameOf = (label, cls) => {
    const frame = specimen(list, label, 'kit-frame--library' + (cls ? ' ' + cls : ''));
    const box = el('div');
    frame.appendChild(box);
    return { frame, box };
  };
  await drawn(list, async () => {
    const a = frameOf('Home’s Library: the Fundamentals, then Everything (a published project first)');
    drawCatalogue(a.box, { data: withPub, where: 'page', href: (r) => '#' + r.id, onOpen: () => {} });
    const b = frameOf('Searching: one list, the matches marked, a theorem found inside a record');
    drawCatalogue(b.box, { data, where: 'window', href: null, onOpen: () => {}, state: { query: 'normal' } });
    const c = frameOf('A record in the editor’s window: its files as a tree beside the code, a file pointed at offering its +');
    drawRecord(c.box, data.byId.get('compile'), {
      where: 'window', back: { label: 'Library', run: () => {} }, linkUrl: 'https://beljar.deanbarry.com/library/compile',
      actions: [{ id: 'add', label: 'Add to this project', icon: 'plus', run: () => {} }, { id: 'copy', label: 'Open a copy', icon: 'copy-plus', primary: true, run: () => {} }],
      ready: loadCodeDrawer(), code: drawCode, partAdd: () => {}, partMenu: () => [],
    });
    const fileRow = c.box.querySelector('.lib-tree__item[data-path="cls/complete.bel"]');
    if (fileRow) fileRow.parentElement.classList.add('is-kit-hover');
    const d = frameOf('The editor’s panel: records, a row pointed at lighting up', 'kit-frame--lib-panel');
    drawPanel(d.box, { data, query: '', tag: null, onTag: () => {}, onOpen: () => {}, onAdd: () => {} });
    const hovered = d.box.querySelector('.lib-prow[data-record="logrel"] .lib-prow__head');
    if (hovered) hovered.classList.add('is-kit-hover');
    const e = frameOf('The panel searching', 'kit-frame--lib-panel');
    drawPanel(e.box, { data, query: 'normal', tag: null, onTag: () => {}, onOpen: () => {}, onAdd: () => {} });
    await settled();
  });
}

// ── toasts ──────────────────────────────────────────────────────────────────
{
  const list = section('Toasts', 'Toasts (js/ui/toasts.mjs), in their own corner of the page: a failure, a warning, a note. Never for something that went right.');
  const again = loneButton(specimen(list, 'The live ones, where the app shows them: press it'), 'Show them', 'toasts');
  const show = (ms) => {
    window.Toasts.dismissAll();
    window.Toasts.error('Couldn’t sign in with GitHub. The reason is in the notifications.', { duration: ms, notify: false });
    window.Toasts.warn('BelJar was updated in another tab. Reload to keep editing.', { duration: ms, notify: false });
    window.Toasts.info('Sign-in was cancelled.', { duration: ms, notify: false });
  };
  again.addEventListener('click', () => show(6000));
  const frame = specimen(list, 'An error, a warning, a note');
  show(0);
  await settled();
  inFlow(frame, document.querySelectorAll('#toast-stack .toast'));
  window.Toasts.dismissAll();
}

// ── notifications ───────────────────────────────────────────────────────────
{
  const list = section('Notifications', 'The panel (js/ui/notifications.mjs), read out of edit.html and filled by its own view: one card of each kind, newest first.');
  const frame = specimen(list, 'A success, an error, a warning, a note', 'kit-frame--panel');
  await drawn(frame, async () => {
    const editDoc = await documentOf('edit.html');
    const panel = editDoc.getElementById('notif-panel').cloneNode(true);
    document.body.appendChild(panel);
    await import('../js/ui/scroll-fade.mjs');
    await import('../js/ui/notifications.mjs');
    window.Notifications.init();
    window.Notifications.clear();
    window.Notifications.emit({ kind: 'info', category: 'ops', source: 'kit', title: 'Checked main.bel', body: 'No errors, with holes left to fill.' });
    window.Notifications.emit({ kind: 'warn', category: 'ops', source: 'kit', title: 'Orca gave up on plus_zero', body: 'Harpoon shows how far it got.' });
    window.Notifications.emit({ kind: 'error', category: 'ops', source: 'kit', title: 'Errors in lemmas.bel', body: 'The first is in lemmas.bel, line 12.' });
    window.Notifications.emit({ kind: 'success', category: 'ops', source: 'kit', title: 'Suite nat checks again', body: 'main.bel was the last to be fixed.' });
    window.Notifications.toggle();
    await settled();
    inFlow(frame, [panel]);
    window.Notifications.toggle();
    window.Notifications.clear();
    window.Notifications.dispose();
    panel.remove();
  });
}

// ── the strip ───────────────────────────────────────────────────────────────
{
  const list = section('The strip', 'StatusStrip (js/status-strip/status-strip-view.mjs), fed the states an open file gives it.');
  const states = [
    ['Checked, the caret in a file', { style: 'standard', hasFile: true, line: 12, col: 4, holes: 2 }, { errors: 0, warnings: 0, checking: false }],
    ['Checking', { style: 'standard', hasFile: true, line: 30, col: 1, holes: 0 }, { errors: 0, warnings: 0, checking: true }],
    ['Errors, in Vim', { style: 'vim', mode: 'normal', hasFile: true, line: 7, col: 18, holes: 1 }, { errors: 2, warnings: 1, checking: false }],
  ];
  for (const [label, editor, diagnostics] of states) {
    const frame = specimen(list, label, 'kit-frame--flush');
    await drawn(frame, async () => {
      await import('../js/status-strip/status-strip-view.mjs');
      window.StatusStrip.init();
      window.StatusStrip.setEditorState(editor);
      window.StatusStrip.setDiagnostics(diagnostics);
      await settled();
      const live = document.querySelector('body > .jar-strip');
      if (!live) throw new Error('the strip did not mount');
      inFlow(frame, [live]);
    });
  }
  const live = document.querySelector('body > .jar-strip');
  if (live) live.hidden = true;
}

// ── a floating window ───────────────────────────────────────────────────────
{
  const list = section('A floating window', 'FloatingWindow (js/ui/floating-window.mjs): Available Keys, the trees and Harpoon open in one of these.');
  const frame = specimen(list, 'Its bar, its close button, its body', 'kit-frame--panel');
  await drawn(frame, async () => {
    await import('../js/ui/floating-window.mjs');
    const body = el('div', 'kit-window-body');
    body.appendChild(el('p', 'kit-section__about', 'What the window holds is its owner’s.'));
    window.FloatingWindow.open({ title: 'Available Keys', content: body, width: 320, height: 160 });
    await settled();
    const live = [...document.querySelectorAll('.floating-window')].pop();
    if (!live) throw new Error('no window opened');
    inFlow(frame, [live]);
    window.FloatingWindow.closeAll();
  });
}

// ── version history ─────────────────────────────────────────────────────────
/**
 * Version history open on a stand-in cloud: forty versions, and the one before
 * the current three files edited away from the project now, one deleted since
 * and one added. Resolves to a
 * function that closes the window and puts back what Persist and Account were.
 * probe-kit opens it live through Kit.openHistory.
 */
async function openHistory() {
  await import('../js/ui/scroll-fade.mjs');
  await import('../js/ui/floating-window.mjs');
  const { openVersionHistory } = await import('../js/ui/version-history.mjs');
  const lf = ['nat : type.', 'z : nat.', 's : nat → nat.', '', 'plus : nat → nat → nat → type.', 'plus/z : plus z N N.', 'plus/s : plus N M P → plus (s N) M (s P).', ''];
  const lines = (n) => Array.from({ length: n }, (_, i) => lf[i % lf.length]);
  const sumHead = ['rec sum : (N : [ ⊢ nat ]) → [ ⊢ sum N ] =', '  mlam N ⇒ case [ ⊢ N ] of % by induction on N'];
  const files = [
    ['sum.bel', lines(26).concat(sumHead, [
      '  | [ ⊢ z ] ⇒ [ ⊢ sum-z ]',
      '  | [ ⊢ s X ] ⇒',
      '    let [ ⊢ R ] = plus1 [ ⊢ X ] in',
      '    [ ⊢ sum-s R ] % z + (s z) = (s z) by rule sum-z, then the rest by the induction hypothesis',
      ';',
    ]), lines(26).concat(sumHead, ['  | [ ⊢ z ] ⇒ [ ⊢ sum-z ] % z + (s z) = (s z) by rule sum-z', ';'])],
    ['lam.bel', lines(22).concat(['rec val-sound : [ ⊢ eval E V ] → [ ⊢ value V ] =', '  / total d (val-sound _ _ d) /'], lines(6)),
      lines(22).concat(['rec val-sound : [ ⊢ E eval V ] → [ ⊢ value V ] =', '  / total d (val-sound _ _ d) /'], lines(6))],
    ['plus.bel', lines(12).concat(['rec plus1 : (N : [ ⊢ nat ]) → [ ⊢ plus N (s z) (s N) ] =', '  mlam N ⇒ ?', ';'], lines(9)),
      lines(12).concat(['rec plus1 : (N : [ ⊢ nat ]) → [ ⊢ plus N (s z) (s N) ] = ?', ';'], lines(9))],
    // In the version only, and in the project now only.
    ['scratch.bel', null, lines(4)],
    ['notes.bel', lines(3), null],
  ];
  const now = Date.now();
  const MIN = 60 * 1000;
  // Every 2 h 17 min back, over several days; versions 96 to 94 in one minute,
  // as a burst of syncs makes them; 70 is the project deleted, and brought back.
  const burst = Math.floor((now - (4 * 137 + 3) * MIN) / MIN) * MIN;
  const versions = Array.from({ length: 40 }, (_, i) => {
    const v = 100 - i;
    const createdAt = v >= 94 && v <= 96 ? burst + (96 - v) * -15000 + 50000 : now - (i * 137 + 3) * MIN;
    const deleted = v === 70;
    return { version: v, createdAt, files: deleted ? 0 : files.length, deleted, name: deleted ? null : 'Calf work' };
  });
  const was = [window.Persist, window.Account];
  window.Persist = {
    getActiveProjectId: () => 'kit',
    projects: () => [{ id: 'kit', name: 'Calf work', owner: 'a' }],
    getAccount: () => 'a',
    getProjectName: () => 'Calf work',
    confirmSynced: async () => ({ ok: true }),
    shareLinks: async () => [],
    listFiles: () => files.map(([name, now], i) => now && { id: 'f' + i, name }).filter(Boolean),
    getFileText: (id) => files[Number(id.slice(1))][1].join('\n'),
    projectHistory: async () => versions,
    readVersion: async (_pid, n) => {
      const v = versions.find((x) => x.version === n);
      if (v.deleted) return { version: n, createdAt: v.createdAt, deleted: true, files: [] };
      return { version: n, createdAt: v.createdAt, files: files.map(([path, , then], i) => then && { id: 'f' + i, path, text: then.join('\n') }).filter(Boolean) };
    },
  };
  window.Account = { user: () => ({ login: 'dean-b' }), available: () => true, signIn() {} };
  await openVersionHistory();
  await settled();
  return () => {
    window.FloatingWindow.closeAll();
    [window.Persist, window.Account] = was;
  };
}

{
  const list = section('Version history', 'The window (js/ui/version-history.mjs) on a stand-in cloud: the versions under their days, three of them in one minute, one a deletion. The list and the version fade where they run on; the diffs are review-differences.mjs’s, as Review differences and Changes made offline draw them.');
  const frame = specimen(list, 'Forty versions; the one before the current, three files edited since, one deleted and one added', 'kit-frame--panel');
  await drawn(frame, async () => {
    const close = await openHistory();
    const live = [...document.querySelectorAll('.floating-window')].pop();
    if (!live || !live.querySelector('.history__head')) throw new Error('the window did not open on a version');
    inFlow(frame, [live]);
    close();
  });
}

// ── the palette ─────────────────────────────────────────────────────────────
{
  const list = section('The palette', 'CommandPalette (js/ui/command-palette.mjs) over the one command registry, as it opens before anything is typed.');
  const frame = specimen(list, 'Commands, nothing typed yet', 'kit-frame--panel');
  await drawn(frame, async () => {
    const { Commands } = await import('../js/commands/command-registry.mjs');
    const { CATALOG } = await import('../js/commands/command-catalog.mjs');
    // Every command can run here, doing nothing: the palette orders the whole
    // catalogue as it does in the editor, before anything is typed.
    for (const c of CATALOG) Commands.attach(c.id, { run: () => true });
    await import('../js/ui/command-palette.mjs');
    window.CommandPalette.open({ mode: 'commands' });
    await settled();
    const live = document.querySelector('.jar-palette');
    if (!live) throw new Error('the palette did not open');
    inFlow(frame, [live]);
    window.CommandPalette.close();
  });
}

// ── what is not here ────────────────────────────────────────────────────────
{
  const list = section('Not on this page yet', '');
  const frame = specimen(list, 'These draw themselves from an open project, and the kit has none.');
  frame.appendChild(el('p', 'kit-missing', 'Explorer rows, the side panels below their headers, the Settings dialog, the name prompt.'));
}

// ── themes ──────────────────────────────────────────────────────────────────
function setTheme(theme) {
  document.documentElement.classList.toggle('light', theme === 'light');
  for (const b of document.querySelectorAll('[data-kit-theme]')) b.setAttribute('aria-pressed', String(b.dataset.kitTheme === theme));
}
for (const b of document.querySelectorAll('[data-kit-theme]')) b.addEventListener('click', () => setTheme(b.dataset.kitTheme));
setTheme('dark');

window.Kit = {
  setTheme,
  sections: () => [...document.querySelectorAll('.kit-section__title')].map((h) => h.textContent),
  specimens: () => document.querySelectorAll('.kit-specimen').length,
  routes: Routes,
  openHistory,
};
window.KitReady = true;
