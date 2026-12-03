// node lab11/endcircle-basis.test.mjs : proof-1202 c3 Codex #3: the end circle + its read/write axes use the SAME physical basis (qu, qv) as the inner circles. Pure Node.
import assert from 'assert'; import fs from 'fs';
import { WaveEngine, setTruth, axisOf, EPI } from './waves.js'; import { chainGeom } from './chain3d.js'; import { REST } from './dots.js';
const src = fs.readFileSync(new URL('./dash.js', import.meta.url), 'utf8'); assert(!/A1 = rf\.A1/.test(src) && /const A1 = wq\(l\.qu\), A2 = wq\(l\.qv\)/.test(src), 'dash.js: the end circle takes (qu, qv) unconditionally');
setTruth(true); const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; const N = 34470; E.layerTok = { core: 0.5 * N, mantle: 0.3 * N, crust: 0.2 * N, ref: 0.5 * N }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...EPI };
E.push('W', E.t, 4000, 6); const bas = {}; let g, maxOff = 0, maxDot = 0;
for (let i = 0; i < 90; i++) { E.advance(1 / 60); g = chainGeom(E, axisOf(23, 66), bas, { rest: REST, edgeAt: () => REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1 } });
  const l = g.J[g.J.length - 1], dd = [l.x - l.cx, l.y - l.cy, l.z - l.cz], nrm = [l.qu[1] * l.qv[2] - l.qu[2] * l.qv[1], l.qu[2] * l.qv[0] - l.qu[0] * l.qv[2], l.qu[0] * l.qv[1] - l.qu[1] * l.qv[0]], len = Math.hypot(...dd) || 1;
  maxOff = Math.max(maxOff, Math.abs(dd[0] * nrm[0] + dd[1] * nrm[1] + dd[2] * nrm[2]) / len);
  const b = l.psi + l.beta, r = [0, 1, 2].map((k) => Math.cos(b) * l.qu[k] + Math.sin(b) * l.qv[k]), w = [0, 1, 2].map((k) => -Math.sin(b) * l.qu[k] + Math.cos(b) * l.qv[k]); maxDot = Math.max(maxDot, Math.abs(r[0] * w[0] + r[1] * w[1] + r[2] * w[2])); }
assert(maxOff < 1e-9, `the end arm lies in the (qu, qv) plane (off-plane ${maxOff.toExponential(1)})`); assert(maxDot < 1e-9, 'read and write axes are perpendicular in that plane');
console.log('ok   end circle basis = physical (qu, qv)');
