// node tip-excursion.test.mjs : proof-1202 c3 Cause #4: the chain tip's sustained excursion saturates smoothly in tokens, 20k <= .75 R. Pure Node.
import assert from 'assert';
import { WaveEngine, setTruth, axisOf, EPI } from './waves.js';
import { chainGeom } from './chain3d.js';
import { REST } from './dots.js';
setTruth(true);
const S0 = axisOf(23, 66), reach = 0.79;
const mk = () => { const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; const N = 34470; E.layerTok = { core: 0.5 * N, mantle: 0.3 * N, crust: 0.2 * N, ref: 0.5 * N }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...EPI }; return E; };
// peak tip radius beyond the rest radius (reach x R), in R units, in final world space (page options: cap 2.2, gmax 4, pole)
const excursion = (kind, N, dur) => { const E = mk(), bas = {}, o = { rest: REST, edgeAt: () => REST * 0.97, reach, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1, sat: 1 } };
  for (let i = 0; i < 120; i++) { E.advance(1 / 60); chainGeom(E, S0, bas, o); } E.push(kind, E.t, N, dur); let mx = 0;
  for (let i = 0; i < dur * 60 + 60; i++) { E.advance(1 / 60); const g = chainGeom(E, S0, bas, o); mx = Math.max(mx, Math.hypot(...g.tip) / REST - reach); } return mx; };
const toks = [100, 1000, 10000, 20000];
for (const [kind, dur] of [['W', 3], ['W', 6], ['R', 3]]) { const x = toks.map((N) => excursion(kind, N, dur)); console.log(kind, dur, x.map((v) => v.toFixed(3)).join(' '));
  for (let i = 1; i < 4; i++) assert(x[i] > x[i - 1] + 0.02, `${kind} ${dur}s: ${toks[i]} visibly larger than ${toks[i - 1]}: ${x[i].toFixed(3)} vs ${x[i - 1].toFixed(3)}`);
  assert(x[3] <= 0.75, `${kind} ${dur}s 20k excursion ${x[3].toFixed(3)} <= .75 R`); if (kind === 'W') assert(x[3] >= 0.55, `W ${dur}s 20k still dramatic: ${x[3].toFixed(3)} >= .55 R`); }
console.log('tip-excursion ok');
