/**
 * The catalogue (docs/LIBRARY.md §3): the Library page (library.html), and the
 * same page inside the editor's Library window. One search; the Fundamentals,
 * a short shelf in their order; then Everything, every record, one row each, with
 * a tag to narrow it by and an order to put it in.
 *
 * Draws into `root` and keeps its own state (the query, the tag, the order, how
 * much is shown). What opening a record does is the caller's: the page follows
 * a link, the window draws the record in place.
 */
import { iconSvg } from './library-icons.mjs';
import { bindRowMenus } from './library-menu.mjs';
import {
  SORTS, searchRecords, sortRecords, tagCounts, withTag, whoShort, filesWords, markRuns, queryWords,
} from './records.mjs';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function iconButton(cls, label, name) {
  const b = el('button', cls);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.dataset.tooltip = label;
  b.innerHTML = iconSvg(name);
  return b;
}

/** Text with the query's matches marked. */
function marked(tag, cls, text, words) {
  const n = el(tag, cls);
  for (const r of markRuns(text, words)) n.appendChild(r.mark ? el('mark', null, r.text) : document.createTextNode(r.text));
  return n;
}

/** A small list under a button, for the tags and the order. Closes on a choice, Escape, or a click away. */
export function openChoices(anchor, items, onPick) {
  const host = anchor.closest('.lib-cat__head, .lib-panel__sec') || anchor.parentNode;
  const old = host.querySelector('.lib-choices');
  if (old) {
    old.remove();
    anchor.setAttribute('aria-expanded', 'false');
    return;
  }
  const list = el('div', 'lib-choices');
  list.setAttribute('role', 'menu');
  for (const it of items) {
    const b = el('button', 'lib-choices__item' + (it.on ? ' is-on' : ''));
    b.type = 'button';
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', it.on ? 'true' : 'false');
    b.appendChild(el('span', 'lib-choices__label', it.label));
    if (it.count != null) b.appendChild(el('span', 'lib-choices__count', String(it.count)));
    b.addEventListener('click', () => close(it));
    list.appendChild(b);
  }
  const box = anchor.getBoundingClientRect();
  const hostBox = host.getBoundingClientRect();
  list.style.setProperty('--lib-choices-right', Math.max(0, hostBox.right - box.right) + 'px');
  host.appendChild(list);
  anchor.setAttribute('aria-expanded', 'true');
  const first = list.querySelector('.is-on') || list.firstChild;
  if (first) first.focus();
  function onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(null);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const all = [...list.querySelectorAll('.lib-choices__item')];
      const i = all.indexOf(document.activeElement);
      const next = all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length];
      if (next) next.focus();
    }
  }
  function onAway(e) {
    if (!list.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) close(null);
  }
  function close(it) {
    list.remove();
    anchor.setAttribute('aria-expanded', 'false');
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onAway, true);
    if (it) onPick(it);
    else anchor.focus();
  }
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onAway, true);
}

/**
 * Draw the catalogue. `opts`:
 *   data     { fundamentals, records }
 *   where    'page' (the Library page) | 'window' (the editor's window)
 *   href     record → its address (the page: rows are links), or null
 *   onOpen   (record, event) → opening it in place (the window)
 *   state    { query, tag, sort, all } to start from
 *   onState  state → the caller keeps it (the address, a later reopening)
 *   menu     record → the items a right-click on it offers (library-menu.mjs)
 */
export function drawCatalogue(root, opts) {
  const state = Object.assign({ query: '', tag: null, sort: 'added' }, opts.state || {});
  let data = opts.data || { fundamentals: [], records: [] };
  root.classList.add('lib-cat');
  root.dataset.where = opts.where || 'page';
  root.replaceChildren();
  bindRowMenus(root);

  if (opts.where !== 'window') root.appendChild(el('h1', 'lib-cat__title', 'Library'));

  const search = el('label', 'lib-search');
  search.innerHTML = iconSvg('search');
  const input = el('input', 'lib-search__input');
  input.type = 'search';
  input.setAttribute('aria-label', 'Search the library');
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.value = state.query;
  search.appendChild(input);
  const clear = iconButton('lib-search__clear', 'Clear', 'x');
  search.appendChild(clear);
  // "/" finds on the Library page (home-library.mjs); in the window the search already has the keyboard.
  if (opts.where !== 'window') {
    const kbd = el('kbd', 'lib-search__key', '/');
    kbd.setAttribute('aria-hidden', 'true');
    search.appendChild(kbd);
  }
  root.appendChild(search);

  const body = el('div', 'lib-cat__body');
  root.appendChild(body);

  function changed() {
    if (typeof opts.onState === 'function') opts.onState(Object.assign({}, state));
  }

  function open(record, e) {
    if (typeof opts.onOpen === 'function') opts.onOpen(record, e);
  }

  /** A record as a link (the page) or a button (the window). */
  function holder(cls, record) {
    const href = typeof opts.href === 'function' ? opts.href(record) : null;
    const n = el(href ? 'a' : 'button', cls);
    if (href) n.href = href;
    else n.type = 'button';
    n.dataset.record = record.id;
    if (typeof opts.menu === 'function') n.libraryMenu = () => opts.menu(record);
    n.addEventListener('click', (e) => {
      if (href && (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)) return;
      if (typeof opts.onOpen !== 'function') return;
      e.preventDefault();
      open(record, e);
    });
    return n;
  }

  function row(record, words, hit, fundamental) {
    const li = el('li');
    const a = holder('lib-row', record);
    const title = el('span', 'lib-row__title');
    title.appendChild(marked('span', 'lib-row__name', record.title, words));
    if (fundamental) title.appendChild(el('span', 'lib-row__kind', 'Fundamental'));
    a.appendChild(title);
    const who = el('span', 'lib-row__who' + (record.handles && record.handles.length ? ' is-handle' : ''), whoShort(record) || record.source || '');
    a.appendChild(who);
    a.appendChild(marked('span', 'lib-row__sum', record.summary, words));
    a.appendChild(el('span', 'lib-row__size', filesWords((record.files || []).length)));
    if (hit) {
      const h = el('span', 'lib-row__hit');
      h.innerHTML = iconSvg('file');
      h.appendChild(document.createTextNode(hit.path + (hit.name ? ' · ' : '')));
      if (hit.name) h.appendChild(marked('span', 'lib-row__thm', hit.name, words));
      a.appendChild(h);
    }
    li.appendChild(a);
    return li;
  }

  function head(label, count) {
    const h = el('div', 'lib-cat__head');
    const h2 = el('h2', 'lib-cat__h', label);
    h.appendChild(h2);
    if (count != null) h.appendChild(el('span', 'lib-cat__count', String(count)));
    return h;
  }

  function toolButton(label, name, cls) {
    const b = el('button', 'lib-tool' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    b.setAttribute('aria-haspopup', 'menu');
    b.setAttribute('aria-expanded', 'false');
    b.innerHTML = iconSvg(name);
    b.appendChild(el('span', 'lib-tool__label', label));
    return b;
  }

  function drawResults() {
    const words = queryWords(state.query);
    const found = searchRecords(data.records, state.query);
    const fund = new Set(data.fundamentals.map((r) => r.id));
    const h = head(found.length === 1 ? '1 result' : found.length + ' results');
    body.appendChild(h);
    if (!found.length) {
      body.appendChild(el('p', 'lib-cat__none', 'Nothing in the library matches “' + state.query.trim() + '”.'));
      return;
    }
    const ul = el('ul', 'lib-rows');
    for (const { record, hit } of found) ul.appendChild(row(record, words, hit, fund.has(record.id)));
    body.appendChild(ul);
  }

  function drawShelf() {
    body.appendChild(head('Fundamentals', data.fundamentals.length));
    const ol = el('ol', 'lib-fund');
    data.fundamentals.forEach((record, i) => {
      const li = el('li');
      const a = holder('lib-fund__item', record);
      a.appendChild(el('span', 'lib-fund__n', String(i + 1).padStart(2, '0')));
      const t = el('span', 'lib-fund__title', record.title);
      a.appendChild(t);
      a.appendChild(el('span', 'lib-fund__sum', record.summary));
      li.appendChild(a);
      ol.appendChild(li);
    });
    body.appendChild(ol);
  }

  function drawEverything() {
    const narrowed = withTag(data.records, state.tag);
    const sorted = sortRecords(narrowed, state.sort);
    const h = head('Everything', narrowed.length);
    const tools = el('div', 'lib-cat__tools');
    const tagBtn = toolButton(state.tag || 'Tags', 'tag', state.tag ? 'is-on' : '');
    tagBtn.dataset.tool = 'tags';
    tagBtn.addEventListener('click', () => {
      const tags = tagCounts(data.records);
      openChoices(tagBtn, [{ label: 'All', value: null, on: !state.tag }].concat(tags.map((t) => ({ label: t.tag, value: t.tag, count: t.count, on: t.tag === state.tag }))), (it) => {
        state.tag = it.value;
        changed();
        draw();
        const again = body.querySelector('[data-tool="tags"]');
        if (again) again.focus();
      });
    });
    const sortBtn = toolButton((SORTS.find((s) => s.id === state.sort) || SORTS[0]).label, 'sort');
    sortBtn.dataset.tool = 'sort';
    sortBtn.addEventListener('click', () => {
      openChoices(sortBtn, SORTS.map((s) => ({ label: s.label, value: s.id, on: s.id === state.sort })), (it) => {
        state.sort = it.value;
        changed();
        draw();
        const again = body.querySelector('[data-tool="sort"]');
        if (again) again.focus();
      });
    });
    tools.appendChild(tagBtn);
    tools.appendChild(sortBtn);
    h.appendChild(tools);
    body.appendChild(h);
    // All of it, always: no "Show more" (Dean, 13 November).
    const ul = el('ul', 'lib-rows');
    for (const r of sorted) ul.appendChild(row(r, [], null, false));
    body.appendChild(ul);
  }

  function draw() {
    body.replaceChildren();
    search.classList.toggle('has-text', !!state.query);
    if (state.query.trim()) drawResults();
    else {
      drawShelf();
      drawEverything();
    }
  }

  let timer = null;
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.query = input.value;
      changed();
      draw();
    }, 80);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) {
      e.preventDefault();
      e.stopPropagation();
      input.value = '';
      state.query = '';
      changed();
      draw();
    } else if (e.key === 'ArrowDown') {
      const first = body.querySelector('.lib-row, .lib-fund__item');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    } else if (e.key === 'Enter') {
      const first = body.querySelector('.lib-row');
      if (first && state.query.trim()) {
        e.preventDefault();
        first.click();
      }
    }
  });
  clear.addEventListener('click', () => {
    input.value = '';
    state.query = '';
    changed();
    draw();
    input.focus();
  });

  // Up and down move through the records; up from the first goes back to the search.
  body.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = [...body.querySelectorAll('.lib-fund__item, .lib-row')];
    const i = all.indexOf(document.activeElement);
    if (i === -1) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && i === 0) input.focus();
    else {
      const next = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) next.focus();
    }
  });

  draw();

  return {
    input,
    focusSearch() {
      input.focus();
      try { input.select(); } catch (_) { /* a search box that cannot select is still focused */ }
    },
    setData(next) {
      data = next;
      draw();
    },
    state: () => Object.assign({}, state),
  };
}
