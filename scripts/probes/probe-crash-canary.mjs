// A probe that throws halfway must fail, however it calls finish. Run with
// CANARY=label to use finish(label, crash); otherwise finish(crash). Both
// must exit 1 with "the probe ran to completion" failed.
import { openProbe } from '../probe-harness.mjs';

const { check, finish } = await openProbe({ port: Number(process.env.PROBE_PORT || 8888), settle: 0 });
let crash = null;
try {
  check(true, 'a check before the crash');
  throw new Error('canary: thrown on purpose');
} catch (e) {
  crash = e;
}
if (process.env.CANARY === 'label') await finish('canary', crash);
else await finish(crash);
