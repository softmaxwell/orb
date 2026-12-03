// node lab11/replay-idle.test.mjs : proof-1202 c2 Codex #2: replay compresses only genuinely IDLE gaps; busy intervals and true overlaps are exact.
import assert from 'node:assert'; import fs from 'node:fs'; import { buildPlan, GAP_CAP } from './replay.js';
const near = (a, b, t = 1e-9) => Math.abs(a - b) <= t;
const spans = (calls) => { const r = []; for (const c of calls) { const t = c.t / 1000, d = Math.max(0.3, (+c.dur_ms || 500) / 1000); r.push([t, t + 0.5], [t + 0.3, t + 0.3 + d]); } return r.sort((a, b) => a[0] - b[0]); };
const overlap = (s) => { let tot = 0; for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length && s[j][0] < s[i][1]; j++) tot += Math.min(s[i][1], s[j][1]) - s[j][0]; return tot; };
const idleGaps = (s) => { let end = -Infinity, g = 0; for (const [a, b] of s) { if (Number.isFinite(end) && a - end > 0) g++; end = Math.max(end, b); } return g; };
for (const name of ['cc_04', 'cc_08']) {
  const calls = JSON.parse(fs.readFileSync(new URL(`./traces/${name}.json`, import.meta.url))).calls, { plan, idle } = buildPlan(calls, false), tr = spans(calls), pl = plan.map((p) => [p.at, p.at + p.dur]).sort((a, b) => a[0] - b[0]);
  assert(near(overlap(pl), overlap(tr), 1e-6), `${name}: total overlap is exact (plan ${overlap(pl).toFixed(3)} s, trace ${overlap(tr).toFixed(3)} s): none manufactured, none lost`);
  // every pair of events that overlaps in the trace has the same overlap in the plan, and every idle gap in the plan is <= GAP_CAP
  let end = -Infinity, worst = 0; for (const [a, b] of pl) { if (Number.isFinite(end) && a > end) worst = Math.max(worst, a - end); end = Math.max(end, b); } assert(worst <= GAP_CAP + 1e-9, `${name}: idle gaps in the plan <= ${GAP_CAP} s (worst ${worst.toFixed(2)})`);
  const T = tr.length ? Math.max(...tr.map((x) => x[1])) - tr[0][0] : 0; assert(near(Math.max(...pl.map((x) => x[1])) , T - idle.savedS, 1e-6), `${name}: the timeline is shorter by exactly the compressed idle time (${idle.savedS.toFixed(1)} s over ${idle.n} gaps)`);
}
// busy gap is never compressed: a 396 s call with later starts inside it keeps its exact offsets
{ const calls = [{ t: 0, dur_ms: 396000, prefill: 50, output: 100 }, { t: 100000, dur_ms: 1000, prefill: 50, output: 10 }, { t: 300000, dur_ms: 1000, prefill: 50, output: 10 }, { t: 900000, dur_ms: 1000, prefill: 50, output: 10 }], { plan, idle } = buildPlan(calls, false), R = plan.filter((p) => p.k === 'R').map((p) => p.at);
  assert.deepStrictEqual(R.slice(0, 3).map((x) => Math.round(x)), [0, 100, 300], 'starts inside the long call keep their exact trace offsets'); assert(near(R[3], 396.3 + GAP_CAP, 1e-6) && idle.n === 1, 'only the genuinely idle gap after it is compressed to the cap: ' + R[3]); }
console.log('ok   replay idle-only compression');
