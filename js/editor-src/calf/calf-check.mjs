// Checking a .calf file as it is written (calf/editor-plan.md step 4). Calf writes, Beluga
// decides (calf/contract.md §0): the elaborator runs first, here, and a refusal of its own is a
// problem at its line; what it accepts goes to Beluga on the worker, and Beluga's verdict comes
// back at the .calf line in Calf's words (D10). Both stop at the first problem, so there is one.
//
// The editor's half is CodeMirror's linter: it runs after a pause, maps what it shows through
// edits, and drops a result for text that has since changed.
import { linter, forEachDiagnostic } from '@codemirror/lint';
import { hoverTooltip } from '@codemirror/view';
import { Decline, explain, translate } from './elaborator.mjs';
import { isBlankCalf } from './reading-model.mjs';
import { buildDiagnosticTip } from '../ide/hover.mjs';

/**
 * One check of a .calf text. `checkBel(bel)` answers { ok, output }, now or later.
 * { status, problems: [{ line, message, by }], tr }, where status is
 *   'empty'      nothing but comments and space: nothing to check, and nothing wrong (a new
 *                file is not an error before its first word)
 *   'declined'   Calf refused it at a line; Beluga never saw it
 *   'accepted'   Beluga accepted what Calf wrote
 *   'refused'    Beluga refused it, reworded at the .calf line
 *   'unchecked'  Calf wrote it, and Beluga gave no verdict (the check was cancelled or failed):
 *                a warning at line 1, so nothing on screen says the file was checked
 *   'failed'     Calf itself stopped, which is a defect in Calf (R3), shown at line 1
 */
export async function checkCalfText(text, checkBel) {
  if (isBlankCalf(text)) return { status: 'empty', problems: [], tr: null };
  let tr;
  try {
    tr = translate(text);
  } catch (e) {
    if (e instanceof Decline) return { status: 'declined', problems: [{ line: e.line, message: e.message, by: 'calf' }], tr: null };
    return { status: 'failed', problems: [{ line: 1, message: `Calf stopped: ${e && e.message}`, by: 'calf' }], tr: null, error: e };
  }
  let r;
  try {
    r = await checkBel(tr.bel);
  } catch (e) {
    const why = e && e.message ? ` (${e.message})` : '';
    return {
      status: 'unchecked',
      problems: [{ line: 1, message: `Not checked: Beluga did not answer${why}.`, by: 'beluga', severity: 'warning' }],
      tr,
      error: e,
    };
  }
  if (r && r.ok) return { status: 'accepted', problems: [], tr };
  const said = explain(String(r && r.output), tr);
  return { status: 'refused', problems: [{ line: said.line || 1, message: said.message, by: 'beluga' }], tr, raw: String(r && r.output) };
}

/** A problem at a .calf line, as an editor diagnostic over that line's text. */
export function diagnosticAt(doc, problem) {
  const n = Math.min(Math.max(1, problem.line || 1), doc.lines);
  const line = doc.line(n);
  const from = line.from + (line.text.length - line.text.trimStart().length);
  return {
    from,
    to: Math.max(from, line.to),
    severity: problem.severity || 'error',
    source: problem.by === 'beluga' ? 'Beluga' : 'Calf',
    message: problem.message,
  };
}

/**
 * The problem under the pointer, in the frame the Beluga and suite editors use for theirs
 * (hover.mjs `buildDiagnosticTip`): a .calf file's one message is read where it is marked, not
 * only in the gutter and the strip.
 */
export function calfDiagnosticHover() {
  return hoverTooltip((view, pos, side) => {
    const hits = [];
    let from = pos;
    let to = pos;
    forEachDiagnostic(view.state, (d, dFrom, dTo) => {
      if (pos < dFrom || pos > dTo || (pos === dFrom && side < 0) || (pos === dTo && side > 0)) return;
      hits.push(d);
      from = Math.min(from, dFrom);
      to = Math.max(to, dTo);
    });
    if (!hits.length) return null;
    return {
      pos: from,
      end: to,
      above: true,
      create() {
        const stack = document.createElement('div');
        stack.className = 'jar-hover-stack';
        for (const d of hits) {
          const tip = buildDiagnosticTip(d);
          tip.classList.add('beljar-tip');
          stack.appendChild(tip);
        }
        return { dom: stack };
      },
    };
  }, { hoverTime: 280, hideOnChange: true });
}

/** Was the check cancelled under it (the worker reset as files switched), not refused? */
export const wasCancelled = (result) =>
  result.status === 'unchecked' && !!(result.error && result.error.isBelugaCancelled);

/**
 * The live check. `onState({ pending, text, result })` hears each run start (pending) and end;
 * a run whose text is no longer the document's is the caller's to ignore. A check cancelled under
 * the text is asked once more; a second cancellation stands, as `checkCalfText`'s warning.
 */
export function calfLinter({ checkBel, onState = () => {}, delay = 450, options = {} }) {
  return linter(async (view) => {
    const doc = view.state.doc;
    const text = doc.toString();
    onState({ pending: true, text, result: null });
    let result = await checkCalfText(text, checkBel);
    if (wasCancelled(result) && view.state.doc.toString() === text) result = await checkCalfText(text, checkBel);
    onState({ pending: false, text, result });
    return result.problems.map((p) => diagnosticAt(doc, p));
  }, { ...options, delay });
}
