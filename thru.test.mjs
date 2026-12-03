// node lab11/thru.test.mjs : proof-1202 c2 Codex #4: throughput integrates over duration; queue counts events (not particles); vectors validated.
import assert from 'node:assert'; import { assemble } from './debugstate.js';
const orb = (st = {}) => ({ stats: () => ({ t: 10, queued: 7, dots: 5, cap: 9, ...st }) });
const ev = (kind, ta, dur, tok) => ({ kind, ta, dur, tok });
// one 1000-token event over 10 s, now at t=10: 100 tok/s over the last 1 s and the last 10 s (the old code: 1000 / 10 = 100 at 10 s, 0 at 1 s once ta > 1 s old)
{ const d = assemble({ orb: orb(), E: { t: 10, events: [ev('W', 0, 10, 1000)] } }); assert(Math.abs(d.agent.rate.tokPerS1 - 100) < 1e-9 && Math.abs(d.agent.rate.tokPerS10 - 100) < 1e-9, `${d.agent.rate.tokPerS1} ${d.agent.rate.tokPerS10}`); }
{ const d = assemble({ orb: orb(), E: { t: 5, events: [ev('W', 0, 10, 1000)] } }); assert(Math.abs(d.agent.rate.tokPerS10 - 50) < 1e-9, 'half played = 500 tokens in the 10 s window'); }
{ const d = assemble({ orb: orb(), E: { t: 10, events: [ev('R', 9.5, 0, 300)] } }); assert(d.agent.rate.tokPerS1 === 300, 'an instantaneous event lands at its start'); }
// queue: events not yet started, NOT dot particles (stats.queued 7)
{ const d = assemble({ orb: orb(), E: { t: 10, events: [ev('W', 12, 1, 5), ev('W', 15, 1, 5), ev('W', 1, 1, 5)] } }); assert.deepStrictEqual(d.agent.queue, { n: 2, nextInS: 2 }); assert.strictEqual(d.perf.dots.queued, 7, 'particles stay under perf.dots.queued'); }
// vectors
{ const d = assemble({ orb: orb({ tip: [1, NaN, 2], axis: [0, 1, 0.5] }), E: { t: 10, events: [] } }); assert.strictEqual(d.chain.tip, null, 'a vector with a NaN component is null'); assert.strictEqual(d.chain.axis, null, 'a non-unit axis is not shown'); }
{ const d = assemble({ orb: orb({ tip: [1, 0, 2], axis: [0, 1, 0] }), E: { t: 10, events: [] } }); assert.deepStrictEqual(d.chain.tip, [1, 0, 2]); assert.deepStrictEqual(d.chain.axis, [0, 1, 0]); }
console.log('ok   throughput / queue / vectors');
