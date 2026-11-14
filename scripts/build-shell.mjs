/**
 * Shell ESM → classic IIFE shipping.
 * Leaf entries remain for focused tests; `shell.mjs` is the product boot assembly.
 * Edit `.mjs` sources; run `npm run build:shell` (also part of `npm run build`).
 */
import * as esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const jsRoot = join(root, 'js');

/** Authored ESM path → same path with .js (generated). */
const SHELL_ENTRIES = [
  'ui/tooltips.mjs',
  'ui/dialogs.mjs',
  'workspace/workspace.mjs',
  'persist/persist.mjs',
  'explorer/explorer.mjs',
  'library/library.mjs',
  'beluga/beluga-text.mjs',
  'beluga/beluga-run-boot.mjs',
  'harpoon/harpoon-ui.mjs',
  'app/app.mjs',
  // Focused UI/repl leaves still loaded by unit tests:
  'commands/command-registry.mjs',
  'ui/double-tap.mjs',
  'status-strip/status-strip-view.mjs',
  'ui/keybindings.mjs',
  'ui/command-palette.mjs',
  'ui/scroll-fade.mjs',
  'ui/toasts.mjs',
  // The shared chrome, loadable on its own by a page with no editor:
  'frame/frame.mjs',
  'ui/name-conflicts.mjs',
  'repl/repl-output.mjs',
  // index.html head / inline boot (classic IIFE, not shell graph):
  'boot/early-boot.mjs',
  'boot/panel-restore.mjs',
  'boot/error-hook.mjs',
  // Product boot: the editor (edit.html), and home (index.html):
  'shell.mjs',
  'home.mjs',
  // The reading page of a link (share.html): the parser and the highlighter, no editor.
  'share.mjs',
  // A record's code on the Library (home, and the editor's window): the parser, loaded when first needed.
  'library-code.mjs',
];

const entryPoints = SHELL_ENTRIES.map((rel) => join(jsRoot, rel));

await esbuild.build({
  entryPoints,
  bundle: true,
  format: 'iife',
  outdir: jsRoot,
  outbase: jsRoot,
  platform: 'browser',
  legalComments: 'none',
});

for (const rel of SHELL_ENTRIES) {
  console.log(`Wrote js/${rel.replace(/\.mjs$/, '.js')}`);
}
