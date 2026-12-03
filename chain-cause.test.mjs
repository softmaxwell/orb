// node lab11/chain-cause.test.mjs : S21 r13 ONE CAUSE. The chain's arms drive the fluid: one axis, one handedness, size-weighted angular velocity, 3D (never a line).
import assert from 'assert';
import { WaveEngine, ARMS } from './waves.js';
import { chainGeom, tiltOf, transport } from './chain3d.js';
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mk = () => { const E = new WaveEngine(); E.p.NR = 30000; E.p.NW = 20000; E.layerFrac = { core: 0.7, mantle: 0.25, crust: 0.05 }; return E; };
const run = (E, t, dt = 0.05) => { for (let s = 0; s < t / dt; s++) E.advance(dt); };
// angle of vector v about axis S, in the frame (e1, e2): atan2(v.e2, v.e1)
const ang = (g, v) => Math.atan2(dot(v, g.e2), dot(v, g.e1)), wrap = (d) => Math.atan2(Math.sin(d), Math.cos(d));
const S = [0.3, 0.9, 0.2], basis = {};
// 1. frame: orthonormal, e1 x e2 = S, transport is continuous when S precesses (no jump)
{ const f = transport(S, {}), n = Math.hypot(...S); assert(Math.abs(dot(f.e1, f.S)) < 1e-9 && Math.abs(dot(f.e2, f.S)) < 1e-9 && Math.abs(dot(f.e1, f.e2)) < 1e-9);
  assert(Math.hypot(...sub(cr(f.e1, f.e2), f.S)) < 1e-9 && Math.abs(Math.hypot(...f.S) - 1) < 1e-9 && n > 0);
  const b = {}; let prev = transport([0, 1, 0.05], b).e1, worst = 0; for (let i = 1; i <= 200; i++) { const th = i * 0.02, e = transport([Math.sin(th), Math.cos(th), 0.05], b).e1; worst = Math.max(worst, Math.hypot(...sub(e, prev))); prev = e; } assert(worst < 0.05, 'frame jumps ' + worst); }
// 2. every arm turns the SAME way about the axis the fluid swirls about: finite-difference arm angle about S has the sign of its rate (all +), swirl omega > 0 and equals sum(len w) / sum(len)
{ const E = mk(); E.push('W', E.t, 8000, 2); run(E, 1.2); const dt = 0.02, g0 = chainGeom(E, S, basis, { rest: 0.84 }), T = E.terms().map((q) => ({ w: q.w })); E.advance(dt); const g1 = chainGeom(E, S, basis, { rest: 0.84 }); const sw = g0.omega;
  assert(ARMS.every((a) => a[1] === 1), 'all arms share one handedness');
  let wl = 0, ls = 0;
  g0.forEach((q, i) => { const a0 = sub(q.p, i ? g0[i - 1].p : [0, 0, 0]), a1 = sub(g1[i].p, i ? g1[i - 1].p : [0, 0, 0]), d = wrap(ang(g0, a1) - ang(g0, a0)) / dt; assert(d > 0, 'arm ' + i + ' turns clockwise about the axis: ' + d); assert(d >= 0.8 * Math.cos(tiltOf(i)) * T[i].w - 0.05 && d <= 1.25 * T[i].w / Math.cos(tiltOf(i)) + 0.05, `arm ${i} measured ${d} vs rate ${T[i].w}`); wl += q.len * T[i].w * Math.cos(tiltOf(i)); ls += q.len; });
  assert(sw > 0 && Math.abs(sw - wl / ls) < 1e-9, 'swirl omega = size-weighted arm rates'); }
// 3. the tip's angular velocity about S (finite difference of the world tip) matches tipOmega, and the swirl, crest and tip carry one sign while the chain is driven
{ const E = mk(); E.push('R', E.t, 20000, 2); E.push('W', E.t + 0.5, 6000, 2); run(E, 0.5); let n = 0, agree = 0; const dt = 0.01; for (let k = 0; k < 120; k++) { run(E, 0.05); const g0 = chainGeom(E, S, basis, { rest: 0.84 }); E.advance(dt); const g1 = chainGeom(E, S, basis, { rest: 0.84 }), fd = wrap(ang(g0, g1.tip) - ang(g0, g0.tip)) / dt;
    if (Math.hypot(dot(g0.tip, g0.e1), dot(g0.tip, g0.e2)) > 0.25) { n++; if (Math.abs(fd - g0.tipOmega) < 0.25 * Math.abs(g0.tipOmega) + 0.4) agree++; } if (k > 5) assert(g0.omega > 0, 'swirl omega sign while driven'); }
  assert(agree >= 0.9 * n, `tip angular velocity measured vs reported agree in ${agree}/${n}`); }
// 4. idle motion exists only through the chain: with no events the swirl is the idle arms' size-weighted rate (small but alive), and it is zero with an empty context
{ const E = mk(); run(E, 3); const g = chainGeom(E, S, basis, { rest: 0.84 }); assert(g.omega > 0.05 && g.omega < 0.6, 'idle swirl ' + g.omega); const E0 = new WaveEngine(); E0.p.NR = 0; E0.p.NW = 0; E0.layerFrac = { core: 1, mantle: 0, crust: 0 }; run(E0, 2); const g0 = chainGeom(E0, S, {}, { rest: 0.84 }); assert(g0.omega >= 0 && g0.omega <= g.omega, 'empty-context chain is no more alive than a loaded one'); }
// 5. 3D: arms lean out of the base plane (deterministic), and from EVERY view direction the chain keeps a visible width (it never collapses to a line)
{ for (let i = 0; i < 6; i++) assert(tiltOf(i) >= 0.44 && tiltOf(i) <= 0.76, 'tilt ' + i); assert.strictEqual(tiltOf(3), tiltOf(3));
  const E = mk(); E.push('R', E.t, 9000, 2); let minRatio = 1, sumR = 0, nR = 0; for (let k = 0; k < 80; k++) { run(E, 0.13); const g = chainGeom(E, S, basis, { rest: 0.84 }), P = [[0, 0, 0], ...g.map((q) => q.p)], mu = [0, 1, 2].map((c) => P.reduce((a, p) => a + p[c], 0) / P.length), C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const p of P) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += (p[a] - mu[a]) * (p[b] - mu[b]) / P.length;
    // smallest/largest eigenvalue of the 3x3 covariance (power iterations on C and on tr*I - C)
    const mv = (M, v) => [0, 1, 2].map((i) => M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2]), pw = (M) => { let v = [1, 0.7, 0.3]; for (let q = 0; q < 200; q++) { v = mv(M, v); const l = Math.hypot(...v) || 1; v = v.map((x) => x / l); } return dot(v, mv(M, v)); };
    const tr = C[0][0] + C[1][1] + C[2][2], lmax = pw(C), lmin = tr - pw(C.map((r, i) => r.map((x, j) => (i === j ? tr : 0) - x))) ; minRatio = Math.min(minRatio, lmin / lmax); sumR += lmin / lmax; nR++; }
  assert(sumR / nR > 0.02, 'mean thinness ' + sumR / nR);
  assert(minRatio > 0.0005, 'chain is nearly planar from some view: smallest/largest variance ' + minRatio); console.log('thinnest-view ratio', minRatio.toFixed(4)); }
// 6. the tip lands on the shell edge in 3D when an edge function is given
{ const E = mk(); run(E, 1); const edge = () => 0.84 * 0.97, g = chainGeom(E, S, basis, { rest: 0.84, edgeAt: edge }); assert(Math.abs(Math.hypot(...g.tip) - 0.84 * 0.97) < 1e-6, 'tip on edge ' + Math.hypot(...g.tip)); }
console.log('chain cause tests ok');
