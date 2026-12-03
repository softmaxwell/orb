// node lab11/causal.test.mjs : proof-1202 c2 Codex #5: cause rows use the REAL contributors (epiU response, playing writes) with shares; rows without an exact link are marked heuristic.
import assert from 'node:assert'; import { WaveEngine, setTruth } from './waves.js'; import { assemble } from './debugstate.js';
setTruth(true); const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; E.p.epi = { gain: 0.17, gr: 2.35, gw: 1, tokp: 1.5, rate: 2, endr: 1, endw: 4, swing: 2.5 };
const a = E.push('W', E.t, 20000, 8), b = E.push('W', E.t + 0.0, 100, 8), c = E.push('R', E.t, 100, 0.5); for (let i = 0; i < 180; i++) E.advance(1 / 60);
const ct = E.epiContrib(E.t, 'crust'); assert(ct && ct.length >= 2 && Math.abs(ct.reduce((s, o) => s + o.share, 0) - 1) < 1e-9, 'shares sum to 1'); assert(ct[0].e === a && ct[0].share > 0.8, 'the 20k write dominates: ' + ct[0].share.toFixed(2));
for (let i = 0; i < 60 * 60; i++) E.advance(1 / 60); assert.deepStrictEqual(E.epiContrib(E.t, 'crust'), [], 'long after, nothing contributes');
const E2 = new WaveEngine(); E2.p.epi = E.p.epi; E2.p.omegaIdle = 0; const x = E2.push('W', E2.t, 20000, 8), y = E2.push('R', E2.t, 50, 2); for (let i = 0; i < 120; i++) E2.advance(1 / 60);
const s = assemble({ orb: { stats: () => ({ t: E2.t }) }, E: E2 }), by = Object.fromEntries(s.causes.map((r) => [r.id, r]));
assert(by.push.drivers && by.push.drivers[0].tokens === 20000 && by.push.share > 0.8 && by.push.heur === false, 'push row: exact driver + share'); assert(by.swirl.drivers && by.swirl.drivers.length === 1 && by.swirl.drivers[0].tokens === 20000 && by.swirl.share === 1, 'swirl: only the PLAYING write drives it (reads inject nothing)');
assert(by.swell.heur === true && by.dots.heur === true, 'rows with no exact link are heuristic'); assert.strictEqual(s.surface.rings.n, null, 'no ring state -> no ring count'); assert(!('_contrib' in s));
console.log('ok   causal rows: exact contributors with shares');
