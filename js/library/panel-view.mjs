/**
 * The editor's Library panel (docs/LIBRARY.md §5): the catalogue, small. The
 * Fundamentals, then Everything with a tag to narrow it by; or, while the
 * panel's search has words, one list of what they found. A row is a record: a
 * click opens it in the Library window, where its files are (no dropdown here:
 * Dean, 13 November). Pointed at, a row only lights up: no buttons over it
 * ("too clashy"); what else it can do is its right-click.
 */
import { iconSvg } from './library-icons.mjs';
import { openChoices } from './catalogue-view.mjs';
import { bindRowMenus } from './library-menu.mjs';
import { searchRecords, tagCounts, withTag, markRuns, queryWords } from './records.mjs';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function marked(cls, text, words) {
  const n = el('span', cls);
  for (const r of markRuns(text, words)) n.appendChild(r.mark ? el('mark', null, r.text) : document.createTextNode(r.text));
  return n;
}

function smallButton(cls, label, name) {
  const b = el('button', cls);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.dataset.tooltip = label;
  b.innerHTML = iconSvg(name);
  return b;
}

/**
 * Draw the panel into `root`. `opts`:
 *   data      { fundamentals, records }
 *   query     the search's words
 *   tag       the tag Everything is narrowed to, or null
 *   onTag     tag → the caller keeps it, and draws again
 *   onOpen    record → open it in the Library window
 *   rowMenu   record → a right-click's items on its row (Add to this project among them)
 */
export function drawPanel(root, opts) {
  const data = opts.data || { fundamentals: [], records: [] };
  const words = queryWords(opts.query || '');
  root.classList.add('lib-panel');
  root.replaceChildren();
  bindRowMenus(root);

  function row(record, hit, fundamental) {
    const li = el('li', 'lib-prow');
    li.dataset.record = record.id;
    const head = el('div', 'lib-prow__head');
    if (typeof opts.rowMenu === 'function') head.libraryMenu = () => opts.rowMenu(record);
    const main = el('button', 'lib-prow__main');
    main.type = 'button';
    const title = el('span', 'lib-prow__title');
    title.appendChild(marked('lib-prow__name', record.title, words));
    if (fundamental) title.appendChild(el('span', 'lib-prow__kind', 'Fundamental'));
    main.appendChild(title);
    main.appendChild(marked('lib-prow__sum', record.summary, words));
    if (hit) {
      const h = el('span', 'lib-prow__hit');
      h.innerHTML = iconSvg('file');
      h.appendChild(document.createTextNode(hit.path.slice(hit.path.lastIndexOf('/') + 1) + (hit.name ? ' · ' : '')));
      if (hit.name) h.appendChild(marked('', hit.name, words));
      main.appendChild(h);
    }
    main.addEventListener('click', () => opts.onOpen(record));
    head.appendChild(main);
    li.appendChild(head);
    return li;
  }

  function section(label, tool) {
    const h = el('div', 'lib-panel__sec');
    h.appendChild(el('span', 'library-section-label lib-panel__label', label));
    if (tool) h.appendChild(tool);
    root.appendChild(h);
  }

  function list(items) {
    const ul = el('ul', 'lib-panel__list');
    for (const it of items) ul.appendChild(it);
    root.appendChild(ul);
  }

  if (words.length) {
    const fund = new Set(data.fundamentals.map((r) => r.id));
    const found = searchRecords(data.records, opts.query);
    section(found.length === 1 ? '1 result' : found.length + ' results');
    if (!found.length) root.appendChild(el('p', 'lib-panel__none', 'Nothing in the library matches.'));
    else list(found.map(({ record, hit }) => row(record, hit, fund.has(record.id))));
    return;
  }

  section('Fundamentals');
  list(data.fundamentals.map((r) => row(r, null, false)));

  const narrowed = withTag(data.records, opts.tag);
  const tagBtn = smallButton('lib-panel__tool' + (opts.tag ? ' is-on' : ''), opts.tag ? 'Tag: ' + opts.tag : 'Tags', 'tag');
  tagBtn.setAttribute('aria-haspopup', 'menu');
  tagBtn.setAttribute('aria-expanded', 'false');
  tagBtn.addEventListener('click', () => {
    const tags = tagCounts(data.records);
    openChoices(tagBtn, [{ label: 'All', value: null, on: !opts.tag }].concat(tags.map((t) => ({ label: t.tag, value: t.tag, count: t.count, on: t.tag === opts.tag }))), (it) => {
      opts.onTag(it.value);
    });
  });
  // No count here: the panel is small, and the list says how long it is (Dean, 13 November).
  section(opts.tag ? opts.tag : 'Everything', tagBtn);
  list(narrowed.map((r) => row(r, null, false)));
}
