/**
 * How the Library page draws a file (record-view.mjs `code`): spelled as the
 * editor spells it (the default aliases, alias-map.mjs: `|-` is ⊢), highlighted
 * with the reading page's parser and the editor's tags (share-render.mjs), and
 * outlined from that one parse. Nothing of CodeMirror.
 */
import { parse, highlightRuns, outline } from '../share/share-render.mjs';
import { ALIAS_PAIRS, expandWith } from '../editor-src/alias-map.mjs';
import { drawLines, runsByLine } from './code-lines.mjs';
import { functionCount } from '../verify/declarations.mjs';

/** Files drawn as Beluga: Beluga, and the old-style signatures beside it. */
export function readsAsBeluga(path) {
  return /\.(bel|elf|lf)$/i.test(String(path || ''));
}

export function pageCode(box, { path, text }) {
  if (!readsAsBeluga(path)) {
    drawLines(box, runsByLine([{ text: String(text || ''), cls: '' }]), { plain: true });
    return null;
  }
  const shown = expandWith(ALIAS_PAIRS, text);
  const tree = parse(shown);
  drawLines(box, runsByLine(highlightRuns(shown, tree)), { plain: !tree });
  if (!tree || !/\.bel$/i.test(path)) return null;
  return outline(shown, tree).items.map((it) => [it.name, it.line]);
}

/** How many functions Beluga is asked about in a file (js/verify/checks.mjs): a published record's page counts them. */
export function pageFunctions(path, text) {
  if (!/\.bel$/i.test(String(path || ''))) return 0;
  const tree = parse(String(text || ''));
  return tree ? functionCount(tree, String(text || '')) : 0;
}
