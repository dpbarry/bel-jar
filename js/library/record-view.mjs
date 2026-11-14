/**
 * A record's page (docs/LIBRARY.md §4): its title, the people and the source,
 * its verdict and tags, the summary, then its files as a tree beside the open
 * one's code. On home's Library and inside the editor's Library window, drawn
 * the same; what a file or a folder offers (a right-click, the editor's +) is
 * the caller's.
 */
import { iconSvg } from './library-icons.mjs';
import { fetchFile, openingFile, peopleOf, filesWords, linesWords } from './records.mjs';
import { drawFileTree } from './file-tree.mjs';
import { bindRowMenus } from './library-menu.mjs';
import { checksOf, checksSentence, notesSentence, whyWords } from '../verify/checks.mjs';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/** What a verdict says on a record's page, beside its label. */
export function verdictWords(verdict) {
  if (!verdict) return '';
  if (verdict.level === 'checked') return 'Beluga checked types, coverage and termination for every theorem.';
  if (verdict.level === 'types') return 'Beluga accepts it, and some of what it proves was not checked for coverage or termination.';
  return '';
}

/**
 * Draw `record` into `root`. `opts`:
 *   where     'page' | 'window'
 *   back      { href?, label, run? }   the way back to the catalogue
 *   actions   [{ id, label, icon, primary?, run(btn) }]   beside the title
 *   linkUrl   the address to copy (the link button), or null for none
 *   code      (box, { path, text }) → draws the text
 *   ready     a promise the first drawing waits for (the drawer's script)
 *   file      the file to open on (else the record's own choice)
 *   onFile    path → the caller keeps it (the address's #)
 *   copyText  text → Promise (the code bar's copy button)
 *   partMenu  node → menu items for a file or folder (file-tree.mjs's node)
 *   partAdd   (node, button) → a file's or folder's + (none without it)
 *   countFunctions  (path, text) → how many functions, or null: a published
 *             record's page counts them, its verdict's reasons in hand
 *   onTag     tag → the catalogue, narrowed to it
 *   onPerson  query → the catalogue, searching for that person's work
 */
export function drawRecord(root, record, opts) {
  root.classList.add('lib-rec');
  root.dataset.where = opts.where || 'page';
  root.dataset.record = record.id;
  root.replaceChildren();
  bindRowMenus(root);

  if (opts.back) {
    const back = el(opts.back.href ? 'a' : 'button', 'lib-back');
    if (opts.back.href) back.href = opts.back.href;
    else back.type = 'button';
    back.innerHTML = iconSvg('back');
    back.appendChild(document.createTextNode(opts.back.label || 'Library'));
    back.addEventListener('click', (e) => {
      if (typeof opts.back.run !== 'function') return;
      if (opts.back.href && (e.metaKey || e.ctrlKey || e.shiftKey)) return;
      e.preventDefault();
      opts.back.run();
    });
    root.appendChild(back);
  }

  const top = el('div', 'lib-rec__top');
  const heading = el('div', 'lib-rec__heading');
  heading.appendChild(el('h1', 'lib-rec__title', record.title));
  // Who, each a way into the catalogue: their other work (docs/LIBRARY.md §4, m6).
  const people = peopleOf(record);
  if (people.length || record.source) {
    const p = el('p', 'lib-rec__by');
    const byHandle = !!(record.handles && record.handles.length);
    people.forEach((who, i) => {
      if (i) p.appendChild(document.createTextNode(i === people.length - 1 ? ' and ' : ', '));
      const n = el(typeof opts.onPerson === 'function' ? 'button' : 'span', 'lib-rec__who' + (byHandle ? ' is-handle' : ''), who.label);
      if (n.tagName === 'BUTTON') {
        n.type = 'button';
        n.dataset.tooltip = 'More by ' + who.label;
        n.addEventListener('click', () => opts.onPerson(who.query));
      }
      p.appendChild(n);
    });
    if (people.length && record.source) p.appendChild(el('span', 'lib-rec__dot', ' · '));
    if (record.source) p.appendChild(document.createTextNode(record.source));
    heading.appendChild(p);
  }
  top.appendChild(heading);

  const acts = el('div', 'lib-rec__acts');
  if (opts.linkUrl) {
    const link = el('button', 'lib-iconbtn');
    link.type = 'button';
    link.setAttribute('aria-label', 'Copy link');
    link.dataset.tooltip = 'Copy link';
    link.dataset.action = 'link';
    link.innerHTML = iconSvg('link');
    link.addEventListener('click', () => {
      Promise.resolve(opts.copyText ? opts.copyText(opts.linkUrl) : navigator.clipboard.writeText(opts.linkUrl)).then(() => {
        link.innerHTML = iconSvg('check');
        link.classList.add('is-done');
        setTimeout(() => {
          link.innerHTML = iconSvg('link');
          link.classList.remove('is-done');
        }, 1400);
      }, () => {});
    });
    acts.appendChild(link);
  }
  for (const a of opts.actions || []) {
    const b = el('button', 'lib-btn' + (a.primary ? ' lib-btn--primary' : ''));
    b.type = 'button';
    b.dataset.action = a.id;
    b.innerHTML = iconSvg(a.icon);
    b.appendChild(el('span', null, a.label));
    b.addEventListener('click', () => a.run(b));
    acts.appendChild(b);
  }
  top.appendChild(acts);
  root.appendChild(top);

  const facts = el('div', 'lib-rec__facts');
  if (record.verdict) {
    const pill = el('span', 'lib-verdict');
    pill.dataset.level = record.verdict.level;
    pill.dataset.tooltip = verdictWords(record.verdict);
    pill.innerHTML = iconSvg(record.verdict.level === 'checked' ? 'badge-check' : 'badge-alert');
    pill.appendChild(document.createTextNode(record.verdict.label));
    facts.appendChild(pill);
  }
  // A tag, a way into the catalogue: everything with it.
  for (const t of record.tags || []) {
    const chip = el(typeof opts.onTag === 'function' ? 'button' : 'span', 'lib-chip', t);
    if (chip.tagName === 'BUTTON') {
      chip.type = 'button';
      chip.dataset.tooltip = 'Everything tagged ' + t;
      chip.addEventListener('click', () => opts.onTag(t));
    }
    facts.appendChild(chip);
  }
  if (facts.childNodes.length) root.appendChild(facts);

  if (record.summary) root.appendChild(el('p', 'lib-rec__sum', record.summary));

  // What Beluga checked, function by function (docs/LIBRARY.md §4): a sentence, and the
  // ones it did not check on request, each going to its line. No verdict, nothing said.
  const checksBox = el('section', 'lib-checks');
  checksBox.setAttribute('aria-label', 'What Beluga checked');
  checksBox.hidden = true;
  root.appendChild(checksBox);

  const main = el('div', 'lib-rec__body');
  const nav = el('nav', 'lib-toc');
  nav.setAttribute('aria-label', 'Files');
  const tocHead = el('div', 'lib-toc__head');
  tocHead.appendChild(el('b', null, filesWords((record.files || []).length)));
  tocHead.appendChild(el('span', null, linesWords(record.lines || 0)));
  nav.appendChild(tocHead);
  const toc = el('ul', 'lib-toc__list');
  nav.appendChild(toc);
  main.appendChild(nav);

  const pane = el('section', 'lib-code');
  const bar = el('div', 'lib-code__bar');
  const barName = el('span', 'lib-code__name');
  bar.appendChild(barName);
  const copyBtn = el('button', 'lib-code__copy');
  copyBtn.type = 'button';
  copyBtn.setAttribute('aria-label', 'Copy this file');
  copyBtn.dataset.tooltip = 'Copy this file';
  copyBtn.innerHTML = iconSvg('copy');
  bar.appendChild(copyBtn);
  pane.appendChild(bar);
  const box = el('div', 'lib-code__box');
  box.tabIndex = 0;
  pane.appendChild(box);
  main.appendChild(pane);
  root.appendChild(main);

  let current = null;
  let currentText = '';
  let token = 0;

  const tree = drawFileTree(toc, record, {
    current: null,
    onFile: (path) => choose(path),
    add: typeof opts.partAdd === 'function' ? opts.partAdd : null,
    menu: typeof opts.partMenu === 'function' ? opts.partMenu : null,
  });

  function goToLine(n) {
    const line = n && box.querySelector('[data-line="' + n + '"]');
    for (const was of box.querySelectorAll('.is-target')) was.classList.remove('is-target');
    if (typeof pane.scrollIntoView === 'function') pane.scrollIntoView({ block: 'nearest' });
    if (!line) return;
    line.classList.add('is-target');
    // Measured on screen: the line's offset parent is not the box.
    const at = line.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, at - box.clientHeight / 3) });
  }

  function drawChecks(c) {
    if (!c || !record.verdict) return;
    checksBox.replaceChildren();
    const line = el('p', 'lib-checks__line');
    line.appendChild(el('span', null, checksSentence(c, record.verdict.level)));
    const more = notesSentence(c);
    if (more) line.appendChild(el('span', null, ' ' + more));
    checksBox.appendChild(line);
    const rows = c.unchecked.map(([file, at, name, why]) => ({ file, at, name, why: whyWords(why) }))
      .concat(c.notes.map(([file, at, words]) => ({ file, at, name: null, why: words })));
    if (rows.length) {
      const toggle = el('button', 'lib-checks__toggle');
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', 'false');
      toggle.innerHTML = iconSvg('chevron-right');
      toggle.appendChild(el('span', null, 'What wasn’t checked'));
      checksBox.appendChild(toggle);
      const list = el('ul', 'lib-checks__list');
      list.hidden = true;
      for (const r of rows) {
        const li = el('li');
        const b = el('button', 'lib-checks__item');
        b.type = 'button';
        if (r.file) b.dataset.file = r.file;
        if (r.at) b.dataset.line = String(r.at);
        b.appendChild(el('span', 'lib-checks__name' + (r.name ? '' : ' is-note'), r.name || r.why));
        if (r.name) b.appendChild(el('span', 'lib-checks__why', r.why));
        b.appendChild(el('span', 'lib-checks__at', r.file ? r.file.slice(r.file.lastIndexOf('/') + 1) + (r.at ? ':' + r.at : '') : ''));
        if (r.file) {
          b.addEventListener('click', async () => {
            if (current !== r.file) await choose(r.file);
            goToLine(r.at);
          });
        } else b.disabled = true;
        li.appendChild(b);
        list.appendChild(li);
      }
      toggle.addEventListener('click', () => {
        list.hidden = !list.hidden;
        toggle.setAttribute('aria-expanded', list.hidden ? 'false' : 'true');
      });
      checksBox.appendChild(list);
    }
    checksBox.hidden = false;
  }

  if (record.checks) drawChecks(record.checks);
  else if (record.verdict && Array.isArray(record.reasons) && typeof opts.countFunctions === 'function') {
    // A published record: its functions counted once the parser has come.
    Promise.resolve(opts.ready).then(() => {
      let n = 0;
      for (const f of record.files || []) {
        const k = opts.countFunctions(f.path, f.text || '');
        if (k == null) return;
        n += k;
      }
      drawChecks(checksOf(n, record.reasons));
    });
  }

  async function choose(path, quiet) {
    const f = (record.files || []).find((x) => x.path === path);
    if (!f) return;
    const mine = ++token;
    current = path;
    barName.textContent = path;
    tree.setCurrent(path);
    box.replaceChildren(el('p', 'lib-code__wait', 'Loading…'));
    let text;
    try {
      text = await fetchFile(record, path);
    } catch (_) {
      if (mine !== token) return;
      box.replaceChildren(el('p', 'lib-code__wait', 'Couldn’t load this file.'));
      return;
    }
    if (mine !== token) return;
    if (opts.ready) await opts.ready;
    if (mine !== token) return;
    currentText = text;
    opts.code(box, { path, text });
    box.scrollTop = 0;
    box.scrollLeft = 0;
    if (!quiet && typeof opts.onFile === 'function') opts.onFile(path);
    const cur = toc.querySelector('[aria-current="true"]');
    if (cur && typeof cur.scrollIntoView === 'function' && nav.scrollHeight > nav.clientHeight) cur.scrollIntoView({ block: 'nearest' });
  }

  copyBtn.addEventListener('click', () => {
    Promise.resolve(opts.copyText ? opts.copyText(currentText) : navigator.clipboard.writeText(currentText)).then(() => {
      copyBtn.innerHTML = iconSvg('check');
      setTimeout(() => { copyBtn.innerHTML = iconSvg('copy'); }, 1400);
    }, () => {});
  });

  const first = (opts.file && (record.files || []).some((f) => f.path === opts.file)) ? opts.file : openingFile(record);
  choose(first, true);

  return {
    choose,
    current: () => current,
    focus() {
      const primary = root.querySelector('.lib-btn--primary') || root.querySelector('.lib-back');
      if (primary) primary.focus();
    },
  };
}
