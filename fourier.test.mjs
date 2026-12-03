// node lab11/fourier.test.mjs : DFT / epicycle reconstruction of a known closed curve
import { dft, sortTerms, sortByFreq, point, chain, lift, circle3 } from './fourier.js';
import { viewMat, project, PLANES } from './view.js';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const M = 64, re = [], im = [];
// known curve: z(t) = 3 e^{i2pi t} + 0.8 e^{-i2pi 3t} + 0.3 e^{i2pi 5t} + (0.5 - 0.2i)
for (let n = 0; n < M; n++) { const t = n / M, a = 2 * Math.PI * t;
  re.push(3 * Math.cos(a) + 0.8 * Math.cos(3 * a) + 0.3 * Math.cos(5 * a) + 0.5);
  im.push(3 * Math.sin(a) - 0.8 * Math.sin(3 * a) + 0.3 * Math.sin(5 * a) - 0.2); }
const X = dft(re, im), S = sortTerms(X);
const get = (k) => X.find((t) => t.k === k);
ok(Math.abs(get(1).amp - 3) < 1e-9 && Math.abs(get(-3).amp - 0.8) < 1e-9 && Math.abs(get(5).amp - 0.3) < 1e-9, 'coefficients recovered (k=1:3, k=-3:0.8, k=5:0.3)');
ok(Math.abs(get(0).re - 0.5) < 1e-9 && Math.abs(get(0).im + 0.2) < 1e-9, 'DC term = (0.5, -0.2)');
ok(S[0].k === 0 && S[1].k === 1 && S[2].k === -3 && S[3].k === 5, 'sorted by amplitude: DC, 1, -3, 5');
let e3 = 0, eAll = 0, e1 = 0;
for (let n = 0; n < M; n++) { const t = n / M;
  const p3 = point(S, 3, t), pa = point(S, M, t), p1 = point(S, 1, t);
  e3 = Math.max(e3, Math.hypot(p3[0] - re[n], p3[1] - im[n])); eAll = Math.max(eAll, Math.hypot(pa[0] - re[n], pa[1] - im[n])); e1 = Math.max(e1, Math.hypot(p1[0] - re[n], p1[1] - im[n])); }
ok(e3 < 1e-9, `top-3 epicycles reconstruct the curve exactly (max err ${e3.toExponential(1)})`);
ok(eAll < 1e-9, `all terms reconstruct (max err ${eAll.toExponential(1)})`);
ok(e1 > 0.5, `1 epicycle alone is a poor fit (max err ${e1.toFixed(2)}), so N matters`);
const c = chain(S, 3, 0.2); ok(c.length === 4 && Math.abs(c[1].r - 3) < 1e-9, 'chain: 3 circles, first radius 3');
// a noisy off-grid curve: truncation error shrinks monotonically with N
const re2 = [], im2 = []; for (let n = 0; n < M; n++) { const a = 2 * Math.PI * n / M, r = 2 + 0.4 * Math.cos(4 * a) + 0.1 * Math.sin(7 * a); re2.push(r * Math.cos(a)); im2.push(r * Math.sin(a)); }
const S2 = sortTerms(dft(re2, im2)); const err = (n) => { let m = 0; for (let i = 0; i < M; i++) { const p = point(S2, n, i / M); m = Math.max(m, Math.hypot(p[0] - re2[i], p[1] - im2[i])); } return m; };
ok(err(2) >= err(4) && err(4) >= err(8) && err(8) < 1e-9, `wobbly ring: error falls with N (${err(2).toFixed(3)} > ${err(4).toFixed(3)} > ${err(8).toExponential(0)})`);
{ // nucleus-pinned, frequency-ordered chain
  const F = sortByFreq(X), c0 = chain(F, 5, 0.37);
  ok(c0[0].x === 0 && c0[0].y === 0 && c0[1].cx === 0 && c0[1].cy === 0, 'chain origin = the nucleus (0,0), DC dropped');
  const ks = F.slice(1).map((t) => Math.abs(t.k)); ok(ks.every((k, i) => i === 0 || k >= ks[i - 1]) && F[1].k === 1, 'terms in ascending |k| (first link is k=1, the big slow circle)');
  ok(Math.abs(c0[1].r - 3) < 1e-9 && c0[1].r > c0[2].r, 'first circle radius = ring radius, next is smaller');
  const full = chain(F, M, 0.25), e = full[full.length - 1], zr = re.at(16) - 0.5, zi = im.at(16) + 0.2;   // t = 16/64
  ok(Math.hypot(e.x - zr, e.y - zi) < 1e-9, 'all terms: pen lands on the curve minus its DC offset (the surface contour)');
  // true relative speed: term k advances k times as fast as k=1
  const ix = F.findIndex((q) => q.k === -3), a = chain(F, ix, 0.1), b = chain(F, ix, 0.2), ang = (c, i) => Math.atan2(c[i].y - c[i].cy, c[i].x - c[i].cx), d1 = ang(b, 1) - ang(a, 1), d3 = ang(b, ix) - ang(a, ix);
  const w = (x) => Math.atan2(Math.sin(x), Math.cos(x)); ok(Math.abs(w(d1) - 2 * Math.PI * 0.1) < 1e-9 && Math.abs(w(d3 + 3 * d1)) < 1e-9, 'k=-3 turns 3x as fast as k=1 (opposite way)');
}
{ // connectivity: for any phase and any N, circle i+1 is centred exactly on the tip of arm i; first centre = origin; tip of the last = point()
  const F = sortByFreq(X); let worst = 0, worstP = 0;
  for (const n of [1, 2, 5, 9, 24]) for (let q = 0; q < 50; q++) { const tt = q / 50 * 1.37, c = chain(F, n, tt);
    worst = Math.max(worst, Math.hypot(c[0].x, c[0].y), Math.hypot(c[1].cx, c[1].cy));
    for (let i = 1; i < c.length - 1; i++) worst = Math.max(worst, Math.hypot(c[i + 1].cx - c[i].x, c[i + 1].cy - c[i].y));
    for (let i = 1; i < c.length; i++) worst = Math.max(worst, Math.abs(Math.hypot(c[i].x - c[i].cx, c[i].y - c[i].cy) - c[i].r));
    const pt = point(F, n, tt), e = c[c.length - 1]; worstP = Math.max(worstP, Math.hypot(pt[0] - e.x, pt[1] - e.y)); }
  ok(worst < 1e-9 && worstP < 1e-9, `chain is one connected chain at every phase/N (max joint gap ${worst.toExponential(1)}, arm length = radius)`);
}
{ // 3D: the lifted chain stays connected under any view; an equatorial-in-xy circle turns into a line edge-on
  const F = sortByFreq(X); let g3 = 0, gp = 0;
  for (const pl of Object.values(PLANES)) for (const [tl, yw, rl] of [[20, 0, 0], [35, 50, -25], [-60, 170, 90], [0, 90, 0]]) { const M = viewMat(tl, yw, rl);
    for (let q = 0; q < 20; q++) { const L = lift(chain(F, 9, q / 20), pl.u, pl.v);
      for (let i = 1; i < L.length - 1; i++) { g3 = Math.max(g3, Math.hypot(...L[i + 1].c.map((v, k) => v - L[i].t[k]))); const a = project(M, L[i + 1].c, 300, 0, 0), b = project(M, L[i].t, 300, 0, 0); gp = Math.max(gp, Math.hypot(a[0] - b[0], a[1] - b[1])); }
    } }
  ok(g3 < 1e-6 && gp < 0.5, `3D chain: |centre[i+1] - tip[i]| = ${g3.toExponential(1)} (orb) / ${gp.toExponential(1)} px, over 3 planes x 4 views`);
  const L0 = lift(chain(F, 1, 0), PLANES['xy (face-on at start)'].u, PLANES['xy (face-on at start)'].v); ok(L0[0].c.every((v) => v === 0) && L0[0].t.every((v) => v === 0), '3D chain origin = the nucleus (0,0,0)');
  const extent = (M) => { const ps = circle3([0, 0, 0], 1, [1, 0, 0], [0, 1, 0], 96).map((p) => project(M, p, 300, 0, 0)), w = Math.max(...ps.map((p) => p[0])) - Math.min(...ps.map((p) => p[0])), h = Math.max(...ps.map((p) => p[1])) - Math.min(...ps.map((p) => p[1])); return [w, h]; };
  const face = extent(viewMat(0, 0, 0)), edge = extent(viewMat(0, 90, 0));
  ok(Math.min(...face) / Math.max(...face) > 0.95, `xy circle viewed face-on is round (${face.map((v) => v.toFixed(0))})`);
  ok(Math.min(...edge) / Math.max(...edge) < 0.02, `after 90 deg yaw it is a line: minor/major = ${(Math.min(...edge) / Math.max(...edge)).toExponential(1)} (< 2%)`);
}
console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
