/**
 * Publish… (docs/MARKETPLACE.md §3): one small window for one project.
 *
 * The circle beside the title says what publishing does and where it takes the
 * project. Under it, once there is a listing, one line says how it stands: a
 * coloured label (Draft, Not listed, Checked, Types only) and a sentence. A
 * newer version waiting, or failed, is said under that, then the reasons when
 * there are any. Not published, there is nothing to say, and the window opens
 * on the form.
 *
 * The form is the owner's: a title, a summary and up to five tags, then
 * Publish, which keeps them and sends the project as it is now to be checked.
 * How many files that is sits at the footer's start. Unpublish is at the end
 * of the line that says how the listing stands. Others on the project see how
 * it stands, and that the owner publishes.
 *
 * Listings are the server's: the window asks every time it opens, and keeps nothing.
 */
import { createDialog, openDialog, requestDialogClose } from './dialog.mjs';
import { CARD_CLASS, WRAP_CLASS, actionButton, el } from './prompt-dialog.mjs';
import { glyph, glyphButton } from './share-window.mjs';
import { infoButton } from './info-popover.mjs';
import { whenWords } from './when.mjs';
import { LISTING } from '../persist/sync/protocol.mjs';

const g = typeof window !== 'undefined' ? window : globalThis;

export const WAITING_WORDS = 'Waiting for the verifier. Only the people on this project can see it until then.';
export const CHECKING_WORDS = 'Beluga is checking it now. Only the people on this project can see it until then.';
export const SIGNED_OUT_WORDS = 'Sign in to publish this project.';
export const OWNER_ONLY_WORDS = 'Only the project’s owner can publish it.';

/** What the circle beside the title says. */
export const PUBLISH_HELP = {
  aria: 'About publishing',
  paragraphs: [
    'A published project is listed in the Library. Anyone can find it there, read it and open a copy in BelJar. '
      + 'The listing shows the title, summary and tags you write here, and names you and the people on the project by GitHub handle. '
      + 'It shows the project as it was when you published it, and later edits appear only when you publish again. '
      + 'Unpublish takes it out of the Library straight away.',
  ],
};

/** Where a listing stands: the label's tone and words, and the sentence after it. Null when not published. */
export function standing(listing, now = Date.now()) {
  if (!listing) return null;
  const { shown, latest } = listing;
  if (shown) {
    return {
      state: shown.level,
      glyph: shown.level === 'checked' ? 'badge-check' : 'circle-check',
      label: shown.label,
      words: 'Version ' + shown.version + ' is in the Library. It was checked ' + whenWords(shown.checkedAt, now) + '.',
    };
  }
  if (latest && latest.state === 'done') {
    return { state: 'failed', glyph: 'alert', label: 'Not listed', words: 'Version ' + latest.version + ' failed, so it isn’t in the Library.' };
  }
  return {
    state: 'wait',
    glyph: 'clock',
    label: 'Draft',
    words: latest && latest.state === 'checking' ? CHECKING_WORDS : WAITING_WORDS,
  };
}

/** A newer version than the one listed, in a sentence, or null. */
export function newerWords(listing) {
  if (!listing || !listing.shown || !listing.latest || listing.latest.version <= listing.shown.version) return null;
  const { shown, latest } = listing;
  if (latest.state === 'done') return 'Version ' + latest.version + ' failed, so version ' + shown.version + ' still shows.';
  return 'Version ' + latest.version + ' is waiting for the verifier. Version ' + shown.version + ' shows until it has a verdict.';
}

/** Why the words could not be kept, in a sentence. */
export function publishProblem(error) {
  if (error === 'bad-title') return 'Give it a title of up to ' + LISTING.title + ' characters.';
  if (error === 'bad-summary') return 'The summary can be up to ' + LISTING.summary + ' characters.';
  if (error === 'bad-tags') return 'There can be up to ' + LISTING.tags + ' tags, and each can be up to ' + LISTING.tag + ' characters.';
  if (error === 'forbidden') return OWNER_ONLY_WORDS;
  if (error === 'deleted') return 'This project was deleted in the cloud, so it can’t be published.';
  if (error === 'not-found') return 'This project isn’t in the cloud yet. Try again once it has synced.';
  return 'Couldn’t reach the cloud. Try again.';
}

/** Tags as typed: separated by commas. */
export function tagsOf(text) {
  return String(text || '').split(',').map((t) => t.trim()).filter(Boolean);
}

/** The label, the sentence, and at the line's end what the owner can do about it (Unpublish). */
function statusLine(s, action) {
  const box = el('div', 'publish-standing');
  box.dataset.state = s.state;
  const label = el('span', 'publish-standing__label');
  label.append(glyph(s.glyph), el('span', '', s.label));
  box.append(label, el('span', 'publish-standing__words', s.words));
  if (action) box.appendChild(action);
  return box;
}

/** How many files Publish sends, in words, or null when this device can't count them. */
export function filesWords(count) {
  if (!(count >= 0)) return null;
  return count === 1 ? '1 file' : count + ' files';
}

function line(text, kind, mark = 'alert') {
  const p = el('p', 'share-line publish-window__' + kind);
  p.append(glyph(mark), el('span', '', text));
  return p;
}

/** A verdict's reasons, as many as fit, and how many more. */
function reasonsList(reasons) {
  const list = el('ul', 'publish-reasons');
  const shown = reasons.slice(0, 5);
  for (const r of shown) {
    const item = el('li', 'publish-reasons__item');
    if (r.file) item.appendChild(el('span', 'publish-reasons__where', r.file + (r.line ? ':' + r.line : '')));
    item.appendChild(el('span', 'publish-reasons__words', r.words));
    list.appendChild(item);
  }
  if (reasons.length > shown.length) list.appendChild(el('li', 'publish-reasons__more', 'and ' + (reasons.length - shown.length) + ' more'));
  return list;
}

function field(labelText, control, extra, note) {
  const box = el('label', 'publish-field');
  const head = el('span', 'publish-field__head');
  const label = el('span', 'publish-field__label', labelText);
  if (note) label.appendChild(el('span', 'publish-field__note', ' ' + note));
  head.appendChild(label);
  if (extra) head.appendChild(extra);
  box.append(head, control);
  return box;
}

let open = null;

/** Open the window for project `pid` (default: the open one). */
export async function openPublishWindow(pid, name) {
  const P = g.Persist;
  const A = g.Account;
  if (!P) return false;
  if (!pid) pid = P.getActiveProjectId();
  const here = (typeof P.projects === 'function' ? P.projects() : []).find((x) => x.id === pid) || null;
  if (!name) name = here ? here.name : P.getProjectName();
  // Someone else's project, shared with this account: its owner publishes it.
  const owner = !(here && here.sharedBy);
  if (open) requestDialogClose(open);

  const body = el('div', 'share-window publish-window');
  const dialogEl = createDialog({
    ariaLabel: 'Publish ' + name,
    title: 'Publish “' + name + '”',
    content: body,
    className: WRAP_CLASS + ' share-window-wrap publish-window-wrap',
    cardClass: CARD_CLASS + ' share-window__card',
    removeOnClose: true,
  });
  // The circle goes after the title's words. The dialog is named by the words
  // alone, not by the circle's label as well.
  const titleEl = dialogEl.querySelector('.jar-dialog__title');
  if (titleEl) {
    const words = el('span', 'publish-window__heading', titleEl.textContent);
    words.id = titleEl.id + '-words';
    dialogEl.setAttribute('aria-labelledby', words.id);
    titleEl.classList.add('publish-window__titlebar');
    titleEl.replaceChildren(words, infoButton(PUBLISH_HELP, 'publish-help'));
  }
  dialogEl.addEventListener('close', () => { if (open === dialogEl) open = null; });
  open = dialogEl;
  openDialog(dialogEl);

  let listing = null;
  let busy = false;

  /** What the window shows, for the probes: looking, signed-out, or a listing's state ('none' when there is none). */
  const showing = (state) => { body.dataset.state = state; };

  function signedOut() {
    showing('signed-out');
    const parts = [el('p', 'publish-window__signed-out', SIGNED_OUT_WORDS)];
    if (A && typeof A.signIn === 'function') {
      const sign = actionButton('Sign in with GitHub', 'sign-in', 'primary');
      sign.classList.add('share-slot');
      sign.addEventListener('click', () => { requestDialogClose(dialogEl); A.signIn(); });
      parts.push(sign);
    }
    body.replaceChildren(...parts);
  }

  function form(problem) {
    const box = el('form', 'publish-form');
    const title = el('input', 'publish-input publish-window__title');
    title.type = 'text';
    title.maxLength = LISTING.title;
    title.value = listing ? listing.title : name;
    const summary = el('textarea', 'publish-input publish-textarea publish-window__summary');
    summary.maxLength = LISTING.summary;
    summary.rows = 3;
    summary.value = listing ? listing.summary : '';
    const tags = el('input', 'publish-input publish-window__tags');
    tags.type = 'text';
    tags.value = listing ? listing.tags.join(', ') : '';
    tags.spellcheck = false;
    // How much room is left, beside the label: characters for the summary,
    // tags for the tags (the server holds both limits; these only say them).
    const counter = (input, measure, limit) => {
      const count = el('span', 'publish-field__count');
      const paint = () => {
        const n = measure(input.value);
        count.textContent = n + ' / ' + limit;
        count.classList.toggle('is-over', n > limit);
      };
      paint();
      input.addEventListener('input', paint);
      return count;
    };
    box.append(
      field('Title', title),
      field('Summary', summary, counter(summary, (v) => v.length, LISTING.summary)),
      field('Tags', tags, counter(tags, (v) => tagsOf(v).length, LISTING.tags), '(comma-separated)'),
    );
    if (problem) box.appendChild(line(problem, 'problem'));

    // What Publish sends, at the footer's start: the project's files, as they are now.
    const actions = el('div', 'publish-actions');
    let count = null;
    try { count = typeof P.projectStats === 'function' ? P.projectStats(pid).files : null; } catch (_) { count = null; }
    const sends = filesWords(count);
    if (sends) {
      const note = el('span', 'publish-actions__files');
      note.append(glyph('file-text'), el('span', '', sends));
      actions.appendChild(note);
    }
    const go = glyphButton(listing ? 'Publish again' : 'Publish', 'publish', 'primary', 'upload');
    go.type = 'submit';
    go.classList.add('publish-actions__go', 'publish-window__publish');
    actions.appendChild(go);
    box.appendChild(actions);
    box.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true;
      go.disabled = true;
      let res;
      try {
        // What was typed here goes up first: publishing sends the project as it is now.
        await P.confirmSynced();
        res = await P.publishProject(pid, { title: title.value, summary: summary.value, tags: tagsOf(tags.value) });
      } catch (_) {
        res = { ok: false, error: 'network' };
      }
      busy = false;
      if (open !== dialogEl) return;
      if (res === null) return signedOut();
      if (!res.ok) {
        draw(publishProblem(res.error), { title: title.value, summary: summary.value, tags: tags.value });
        return;
      }
      listing = res.listing;
      draw();
    });
    return box;
  }

  /** Unpublish, at the end of the line that says where the listing stands. */
  function unpublishButton() {
    const off = actionButton('Unpublish', 'unpublish', 'ghost');
    off.classList.add('publish-standing__unpublish', 'publish-window__unpublish');
    off.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      off.disabled = true;
      try {
        await P.unpublishProject(pid);
      } catch (_) {
        busy = false;
        draw(publishProblem('network'));
        return;
      }
      busy = false;
      await load(true);
    });
    return off;
  }

  function draw(problem, typed) {
    const s = standing(listing);
    showing(s ? s.state : 'none');
    const parts = [];
    if (s) {
      // How it stands, as one group: the line, a newer version, the reasons.
      const state = el('section', 'publish-state');
      state.appendChild(statusLine(s, owner ? unpublishButton() : null));
      const newer = newerWords(listing);
      // Waiting is not a problem: a clock; a newer version that failed is.
      if (newer) state.appendChild(line(newer, 'newer', listing.latest.state === 'done' ? 'alert' : 'clock'));
      // The reasons that matter now: why the latest failed, or why the shown one is Types only.
      const why = !listing.shown && listing.latest && listing.latest.state === 'done' ? listing.latest
        : listing.shown && listing.shown.level === 'types' ? listing.shown : null;
      if (why && why.reasons && why.reasons.length) {
        const box = el('div', 'publish-why');
        box.append(el('h3', 'publish-why__title', why.level === 'types' ? 'Why it isn’t Checked' : 'Why it failed'), reasonsList(why.reasons));
        state.appendChild(box);
      }
      parts.push(state);
    }
    if (owner) {
      const f = form(problem);
      if (typed) {
        f.querySelector('.publish-window__title').value = typed.title;
        f.querySelector('.publish-window__summary').value = typed.summary;
        f.querySelector('.publish-window__tags').value = typed.tags;
        f.querySelector('.publish-window__summary').dispatchEvent(new Event('input'));
      }
      const sec = el('section', 'publish-words');
      sec.appendChild(f);
      parts.push(sec);
    } else {
      parts.push(line(OWNER_ONLY_WORDS, 'owner', 'user'));
    }
    body.replaceChildren(...parts);
  }

  async function load(quiet) {
    if (!A || typeof A.user !== 'function' || !A.user()) return signedOut();
    if (!quiet) {
      showing('looking');
      body.replaceChildren(el('p', 'publish-window__looking', 'Looking…'));
    }
    try {
      listing = await P.projectListing(pid);
    } catch (_) {
      listing = null;
      if (open === dialogEl) draw(publishProblem('network'));
      return;
    }
    if (open === dialogEl) draw();
  }

  await load();
  return true;
}

/** Publish… is offered wherever there is a server (signed out, it says sign in). */
export function publishAvailable() {
  const A = g.Account;
  return !!A && typeof A.available === 'function' && A.available();
}

export const PublishWindow = { open: openPublishWindow, available: publishAvailable };
g.PublishWindow = PublishWindow;
