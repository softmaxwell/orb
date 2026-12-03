// node lab11/arm-rate.test.mjs : proof-1202 c2 Codex #6: the arm rows carry BOTH the base drive rate (w) and the ACTUAL rate (wAct) with the end arm's swing term.
import assert from 'node:assert'; import { WaveEngine, setTruth } from './waves.js'; import { chainGeom } from './chain3d.js'; import { REST } from './dots.js'; import { assemble } from './debugstate.js';
setTruth(true); const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; E.layerTok = { core: 17235, mantle: 10341, crust: 6894, ref: 17235 }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 };
E.p.epi = { gain: 0.17, gr: 2.35, gw: 1, tokp: 1.5, rate: 2, taper: 0, phasor: 1, endr: 1, endw: 4, swing: 2.5 }; E.extOm = [0.1, 0.2, 0.3, 0.4, 0.8, 2]; const basis = {};
const geo = () => chainGeom(E, [0, 0.94, 0.34], basis, { rest: REST, edgeAt: () => REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1 } });
for (let i = 0; i < 30; i++) E.advance(1 / 60); let g = geo(); assert(g.arms.every((a) => Math.abs(a.wAct - a.w) < 1e-12), 'idle: actual = drive for every arm');
E.push('W', E.t, 20000, 8); for (let i = 0; i < 90; i++) E.advance(1 / 60); g = geo(); const e = g.arms[5], o = g.arms[0];
assert(Math.abs(o.wActArm - (o.wArm + E.terms()[0].dphi)) < 1e-9 && Math.abs(e.wActArm / e.wArm) > 1.5, `end arm: actual ${e.wActArm.toFixed(2)} vs drive ${e.wArm.toFixed(2)} rad/s (x${(e.wActArm / e.wArm).toFixed(2)}), the other arms = drive + their phasor-angle rate (proof-1202 c3 Codex #5)`);
const d = assemble({ orb: { stats: () => ({ t: E.t }) }, E, geom: g }); assert(d.chain.arms[5].wAct === +e.wAct && d.chain.arms[5].w === +e.w && d.chain.omegaAct !== d.chain.omega, 'debugState exposes w (drive), wAct (actual) and omegaAct');
console.log('ok   arm rates: drive and actual both reported');
