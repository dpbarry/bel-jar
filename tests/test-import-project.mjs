// Import folder as new project (js/workspace/import-project.mjs): which files a picked folder
// keeps, in what order, and which one opens first. Calf files are kept, after the Beluga
// files and their suite files, and a folder of Calf files alone is a project too
// (calf/editor-plan.md step 2).
import { folderAsProject, projectEntriesFromRawEntries } from '../js/workspace/import-project.mjs';

let n = 0;
function expect(cond, msg) {
  n += 1;
  if (cond) return;
  console.error('FAIL:', msg);
  process.exit(1);
}

const picked = (root, files) => Object.entries(files).map(([path, text]) => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  webkitRelativePath: `${root}/${path}`,
  text: async () => text,
}));
const names = (entries) => entries.map((e) => e.name);

// 1. a folder of both: Beluga in suite order, then the suite file, then Calf by path; notes.md is left out
{
  const raw = [
    { name: 'z.calf', text: 'syntax\n' },
    { name: 'b.bel', text: '' },
    { name: 'a.bel', text: '' },
    { name: 'sources.cfg', text: 'b.bel\na.bel\n' },
    { name: 'notes.md', text: '' },
    { name: 'sub/a.calf', text: 'syntax\n' },
  ];
  const { projectEntries, belCount, calfCount } = projectEntriesFromRawEntries(raw);
  expect(JSON.stringify(names(projectEntries)) === JSON.stringify(['b.bel', 'a.bel', 'sources.cfg', 'sub/a.calf', 'z.calf']),
    `Beluga in suite order, the suite file, then Calf by path (${names(projectEntries)})`);
  expect(belCount === 2 && calfCount === 2, `the counts (${belCount}, ${calfCount})`);
}

// 2. a picked folder: its name, every file kept but notes.md, and a Beluga file opened first
{
  const plan = await folderAsProject(picked('proofs', { 'vsound.calf': 'syntax\n', 'nat.bel': 'LF nat : type;\n', 'notes.md': '' }));
  expect(plan && plan.name === 'proofs', `named after the folder (${plan && plan.name})`);
  expect(plan && JSON.stringify(names(plan.entries)) === JSON.stringify(['nat.bel', 'vsound.calf']), `kept (${plan && names(plan.entries)})`);
  expect(plan && plan.firstBel === 'nat.bel', `a Beluga file opens first (${plan && plan.firstBel})`);
  expect(plan.entries.find((e) => e.name === 'vsound.calf').text === 'syntax\n', 'a Calf file keeps its text');
}

// 3. a folder of Calf files alone is a project, opened on its first Calf file
{
  const plan = await folderAsProject(picked('calf', { 'b.calf': 'syntax\n', 'a.calf': 'syntax\n' }));
  expect(plan && JSON.stringify(names(plan.entries)) === JSON.stringify(['a.calf', 'b.calf']) && plan.firstBel === 'a.calf',
    `Calf alone (${plan && names(plan.entries)}, opens ${plan && plan.firstBel})`);
}

// 4. a folder with neither is not a project
{
  const plan = await folderAsProject(picked('docs', { 'notes.md': '', 'x.txt': '' }));
  expect(plan === null, 'a folder with no Beluga and no Calf file is not a project');
}

console.log(`test-import-project: ${n} checks passed (Calf files kept, a Calf-only folder, the first file opened)`);
