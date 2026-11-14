/**
 * A file's text drawn as numbered lines, for a record's page (record-view.mjs).
 * The highlighting comes in as runs, [{ text, cls }], from whichever highlighter
 * the page has: the Library page's (library-page-code.mjs) or the editor's
 * (BelEditor.highlightSourceFragment, read back into runs here).
 */

/** The runs split at line ends: one array of runs per line. */
export function runsByLine(runs) {
  const lines = [[]];
  for (const r of runs) {
    const parts = String(r.text).split('\n');
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines[lines.length - 1].push({ text: part, cls: r.cls || '' });
    });
  }
  return lines;
}

/** A highlighted fragment (spans with classes, and text) as runs. */
export function runsOfFragment(frag) {
  const runs = [];
  for (const n of frag.childNodes) {
    if (n.nodeType === 3) runs.push({ text: n.textContent, cls: '' });
    else runs.push({ text: n.textContent, cls: n.className || '' });
  }
  return runs;
}

/** Draw `lines` (runs per line) into `box`, each line numbered and findable by `data-line`. */
export function drawLines(box, all, { plain = false } = {}) {
  // A file that ends with a line break has no line after it: as many lines as the record counts.
  const lines = all.length > 1 && !all[all.length - 1].length ? all.slice(0, -1) : all;
  const pre = document.createElement('pre');
  pre.className = 'lib-lines' + (plain ? ' is-plain' : '');
  lines.forEach((runs, i) => {
    const line = document.createElement('div');
    line.className = 'lib-line';
    line.dataset.line = String(i + 1);
    const n = document.createElement('span');
    n.className = 'lib-line__n';
    n.textContent = String(i + 1);
    line.appendChild(n);
    const code = document.createElement('span');
    code.className = 'lib-line__text';
    for (const r of runs) {
      if (r.cls) {
        const s = document.createElement('span');
        s.className = r.cls;
        s.textContent = r.text;
        code.appendChild(s);
      } else code.appendChild(document.createTextNode(r.text));
    }
    if (!runs.length) code.appendChild(document.createTextNode('​'));
    line.appendChild(code);
    pre.appendChild(line);
  });
  box.replaceChildren(pre);
}
