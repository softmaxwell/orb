// node lab11/speed-fix.test.mjs : proof-1202 c3 Codex #1 + #5. (1) speed scaling: the final chain tip and every arm angle at speed 4 match speed 1 at the same EVENT-relative time.
// (2) the actual arm rate (wAct) includes the phasor-angle derivative, checked against finite differences of the measured arm angle. Pure Node.
import assert from 'assert';
import { WaveEngine, setTruth, axisOf, EPI } from './waves.js';
import { chainGeom } from './chain3d.js';
import { REST } from './dots.js';
setTruth(true);
const S0 = axisOf(23, 66), mk = () => { const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; const N = 34470; E.layerTok = { core: 0.5 * N, mantle: 0.3 * N, crust: 0.2 * N, ref: 0.5 * N }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...EPI }; return E; };
const o = { rest: REST, edgeAt: () => REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1, sat: 1 } };
const PRE = 12;   // real seconds of idle pre-roll: longer than chain3d's warm-in calibration, so both speeds start from the same calibrated geometry
// run an event of 3 s (event time) at replay speed sp, step = 1/60 s of EVENT time; returns samples at event-relative times
const run = (sp, kind, tok) => { const E = mk(), bas = {}, dt = 1 / 60 / sp; E.evSpeed = sp; for (let i = 0; i < Math.round(PRE / dt); i++) { E.advance(dt); chainGeom(E, S0, bas, o); }
  const t0 = E.t; E.push(kind, t0, tok, 3 / sp); const out = []; for (let i = 1; i <= 60 * 8; i++) { E.advance(dt); const g = chainGeom(E, S0, bas, o); if (i % 30 === 0) out.push({ tip: g.tip.slice(), th: E.terms().map((q) => q.psi) }); } return out; };
for (const [kind, tok] of [['W', 200], ['W', 4000], ['R', 2000]]) {
  const a = run(1, kind, tok), b = run(4, kind, tok); let worst = 0;
  a.forEach((s, i) => { if (process.env.DBG) console.log(i, s.tip.map((v) => (v / REST).toFixed(3)).join(','), b[i].tip.map((v) => (v / REST).toFixed(3)).join(',')); const d = Math.hypot(s.tip[0] - b[i].tip[0], s.tip[1] - b[i].tip[1], s.tip[2] - b[i].tip[2]) / REST; worst = Math.max(worst, d); s.th.forEach((p, j) => assert(Math.abs(p - b[i].th[j]) < 0.05 + 0.02 * Math.abs(p), `${kind}${tok} arm ${j} angle at event t ${(i + 1) * 0.5}s: speed 1 ${p.toFixed(3)} vs speed 4 ${b[i].th[j].toFixed(3)}`)); });
  assert(worst < 0.02, `${kind}${tok}: final tip at speed 4 matches speed 1 at event-relative times (worst ${worst.toFixed(4)} R)`); console.log(`ok   ${kind}${tok} speed 1 vs 4 worst tip diff ${worst.toFixed(4)} R`); }
// (2) wAct vs finite differences of the measured arm angle (angle of the arm vector at chain angle 0)
{ const E = mk(), dt = 1 / 240; for (let i = 0; i < 120; i++) E.advance(dt); E.push('W', E.t, 4000, 3); const ang = () => E.chain(0, E.terms()).map((j) => j.ang); E.terms(); let prev = ang(), maxRel = 0, big = 0;
  for (let i = 0; i < 480; i++) { E.advance(dt); const T = E.terms(), cur = ang(); T.forEach((q, j) => { const fd = Math.atan2(Math.sin(cur[j] - prev[j]), Math.cos(cur[j] - prev[j])) / dt; if (Math.abs(fd) > 1) big++; maxRel = Math.max(maxRel, Math.abs(q.wAct - fd) / Math.max(1, Math.abs(fd))); }); prev = cur; }
  assert(maxRel < 0.1, `wAct matches the finite-difference arm angle rate (worst relative ${maxRel.toFixed(3)})`); assert(big > 20, 'the test saw real rotation above 1 rad/s'); console.log(`ok   wAct vs finite differences worst rel ${maxRel.toFixed(3)} (${big} samples > 1 rad/s)`); }
console.log('speed-fix ok');
