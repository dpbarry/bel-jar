// Does writing a screenshot into the repository make wrangler dev (which serves
// the repository as the site's assets, and watches it) stop answering for a
// moment? The account probe shoots into scripts/.shots and then syncs.
import fs from 'node:fs';
import path from 'node:path';
import { startWorker, ROOT } from '../../tests/_worker-env.mjs';

const dev = await startWorker({ site: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const seen = [];
let stop = false;
const t0 = Date.now();
const pump = (async () => {
  while (!stop) {
    const at = Date.now() - t0;
    try {
      const r = await fetch(dev.url + '/api/auth/me', { signal: AbortSignal.timeout(8000) });
      seen.push({ at, ms: Date.now() - t0 - at, status: r.status });
    } catch (e) {
      seen.push({ at, ms: Date.now() - t0 - at, status: 'ERR ' + (e.cause && e.cause.code || e.name) });
    }
    await wait(25);
  }
})();
await wait(1500);
const wrote = [];
for (let i = 0; i < 2; i++) {
  const p = path.join(ROOT, 'scripts', '.shots', `__hiccup-${i}.png`);
  fs.writeFileSync(p, Buffer.alloc(120000, i));
  wrote.push(Date.now() - t0);
  await wait(400);
}
await wait(6000);
stop = true;
await pump;
for (let i = 0; i < 2; i++) fs.rmSync(path.join(ROOT, 'scripts', '.shots', `__hiccup-${i}.png`), { force: true });
const bad = seen.filter((s) => s.status !== 200 || s.ms > 300);
console.log('requests', seen.length, 'wrote at', wrote.join(', '), 'ms');
console.log('not 200 or slower than 300 ms:', bad.length ? JSON.stringify(bad) : 'none');
console.log('slowest', Math.max(...seen.map((s) => s.ms)), 'ms');
console.log((dev.logs().match(/reload|Reloading|updated|changed|assets/gi) || []).slice(0, 12).join(' | '));
dev.stop();
