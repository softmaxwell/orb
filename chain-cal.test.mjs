// node lab11/chain-cal.test.mjs : proof-1202 c2 Codex #8 (chain part): calibration runs on simulated time; repeated geometry calls at a fixed engine time leave the tip identical.
import assert from 'node:assert'; import { WaveEngine, setTruth } from './waves.js'; import { chainGeom, CAL_S } from './chain3d.js'; import { REST } from './dots.js';
setTruth(true); const mk = () => { const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; E.layerTok = { core: 17235, mantle: 10341, crust: 6894, ref: 17235 }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { gain: 0.17, gr: 2.35, gw: 1, tokp: 1.5, rate: 2, endr: 1, endw: 4, swing: 2.5 }; return E; };
const geo = (E, basis) => chainGeom(E, [0, 0.94, 0.34], basis, { rest: REST, edgeAt: () => REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1 } });
const E = mk(), basis = {}; for (let i = 0; i < 10; i++) { if (i === 3) E.push('W', E.t, 8000, 4); E.advance(1 / 60); geo(E, basis); }
const tip0 = geo(E, basis).tip.slice(), kd0 = basis.kdRef; for (let i = 0; i < 60; i++) geo(E, basis);
assert.deepStrictEqual(geo(E, basis).tip, tip0, '60 calls at a fixed engine time leave the tip identical'); assert.strictEqual(basis.kdRef, kd0, 'kdRef unchanged by repeat calls');
// the same sim run with 1 vs 5 geometry calls per step ends in the same calibration and tip
const run = (calls) => { const Ex = mk(), b = {}; for (let i = 0; i < 200; i++) { if (i === 30) Ex.push('W', Ex.t, 8000, 4); Ex.advance(1 / 60); for (let k = 0; k < calls; k++) geo(Ex, b); } return { tip: geo(Ex, b).tip.slice(), kd: b.kdRef }; };
const a = run(1), b5 = run(5); assert.deepStrictEqual(b5.tip, a.tip, 'tip independent of how many geometry calls per step'); assert.strictEqual(b5.kd, a.kd);
// the calibration ends after CAL_S sim seconds
{ const Ex = mk(), b = {}; for (let i = 0; i < Math.round((CAL_S + 0.5) * 60); i++) { Ex.advance(1 / 60); geo(Ex, b); } const k1 = b.kdRef; for (let i = 0; i < 60; i++) { Ex.advance(1 / 60); geo(Ex, b); } assert.strictEqual(b.kdRef, k1, 'frozen after ' + CAL_S + ' s'); }
console.log('ok   chain calibration on simulated time');
