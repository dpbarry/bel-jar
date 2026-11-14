/**
 * The record page's code drawer (library-page-code.mjs), fetched the first time
 * a record is shown: it carries the parser, which home and the editor's shell
 * do not need until then. One script (js/library-code.js), loaded once per page.
 *
 * Until it has come, and if it never does, the code is drawn plain, numbered,
 * so a record can always be read.
 */
import { drawLines, runsByLine } from './code-lines.mjs';

const g = typeof window !== 'undefined' ? window : globalThis;

/** Where the drawer's script is, from any page. */
export const CODE_SCRIPT = '/js/library-code.js';

let loading = null;

/** The drawer, once its script has run; null when it could not load. */
export function loadCodeDrawer() {
  if (g.LibraryCode && typeof g.LibraryCode.draw === 'function') return Promise.resolve(g.LibraryCode.draw);
  if (!loading) {
    loading = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = CODE_SCRIPT;
      s.async = true;
      s.onload = () => resolve(g.LibraryCode && typeof g.LibraryCode.draw === 'function' ? g.LibraryCode.draw : null);
      s.onerror = () => {
        loading = null;
        s.remove();
        resolve(null);
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/** Draw a file plain: numbered lines, no colour. */
export function plainCode(box, { text }) {
  drawLines(box, runsByLine([{ text: String(text || ''), cls: '' }]), { plain: true });
  return null;
}

/**
 * The record view's `code` (its `ready` is `loadCodeDrawer()`): the drawer when
 * it has loaded, plain when it could not.
 */
export function drawCode(box, file) {
  const draw = g.LibraryCode && typeof g.LibraryCode.draw === 'function' ? g.LibraryCode.draw : null;
  return draw ? draw(box, file) : plainCode(box, file);
}

/** How many functions a file has (docs/LIBRARY.md §4), once the drawer has loaded; null before, or without it. */
export function countFunctions(path, text) {
  const f = g.LibraryCode && typeof g.LibraryCode.functions === 'function' ? g.LibraryCode.functions : null;
  return f ? f(path, text) : null;
}
