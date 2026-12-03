// node lab11/replay-carry.test.mjs : proof-1202 c3 Codex #9: a skipped leading call that is still active at the opening is carried in with its remaining duration.
import assert from 'node:assert'; import fs from 'node:fs'; import { buildPlan } from './replay.js';
{ const calls = [{ t: 0, dur_ms: 100000, output: 1000 }, { t: 20000, dur_ms: 1000, output: 50 }, { t: 21000, dur_ms: 1000, output: 50 }], { plan, idle } = buildPlan(calls);
  const c = plan.find((p) => p.carry); assert(c && idle.skipped === 1 && idle.carried === 1, 'the 100 s call is skipped as an opener but carried in'); assert(Math.abs(c.dur - (100.3 - 20)) < 1e-9 && c.at === 0 && c.tok === Math.round(1000 * c.dur / 100), `carried remaining duration ${c.dur}, token rate kept`); }
{ const calls = [{ t: 0, dur_ms: 2000, output: 1000 }, { t: 20000, dur_ms: 1000, output: 50 }], { plan } = buildPlan(calls); assert(!plan.some((p) => p.carry), 'a finished leading call is not carried'); }
const calls = JSON.parse(fs.readFileSync(new URL('./traces/cc_04.json', import.meta.url))).calls, { plan, idle } = buildPlan(calls);
const long = plan.filter((p) => p.carry && p.dur > 100); console.log('cc_04 carried', idle.carried, 'long', long.map((p) => p.dur.toFixed(1)));
assert(long.length >= 1, 'cc_04: the 341.9 s call overlapping the opening is kept (remaining duration)');
console.log('ok   replay carry-in');
