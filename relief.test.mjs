// node lab11/relief.test.mjs : pure-Node tests of the relief lighting (lab11/relief.js, S15 11-20, REVIEW2 F-c = workbench/shots/s28-review2/REVIEW2.md). The JS twin of the draw shader's relief block against the SH surface (lab11/surface-sh.js), no browser.
//   (a) a flat skin: ubar 0, rel exactly 1   (b) u is ODD in the tilt, the saturated rel too   (c) the soft limit: the tilt stays under 50 deg, the small tilt is untouched   (d) a swell is zero-mean: 9000-token burst / 5-s read / the hybrid at the front, the key-facing and the away limb, the top and the bottom: the mean rel over the dots of the cap is 1 +- .12 (the S12 ratio gave .59 .. 1.52), a face turned to the key has rel > 1 and one turned away rel < 1
import { createSurface, BIG, waveLaw } from './surface-sh.js';
import { NA, NP, RHO3, LIGHT, REL, maskOf, tiltOf, reliefU, reliefRel, reliefMean } from './relief.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], nrm = (v) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); }, I3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const mulberry = (s) => () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// (a)
{ const z = new Float32Array(4 * NA * NP), ub = reliefMean(z, z, z, I3); ok(ub.every((x) => x === 0) && reliefRel(0, 0, 0) === 1 && reliefRel(0, 0, 0.3) === 1 && maskOf(0) === 0 && maskOf(0.02) === 0, '(a) a flat skin: ubar = 0 for every depth, rel = 1 exactly where the mask is 0'); }
// (b) + (c)
{ const r = mulberry(7), unit = () => nrm([r() - 0.5, r() - 0.5, r() - 0.5]); let oddErr = 0, relErr = 0, maxAng = 0, smallErr = 0;
  for (let i = 0; i < 2000; i++) { const d0 = unit(), tg = nrm([r() - 0.5, r() - 0.5, r() - 0.5]), t = tg.map((x) => x * 10 * r() ** 2), tl = tiltOf(t, 1, 0.9, 0.1, REL), tv = (t0) => t0.map((x) => x * 0.8), dv = d0;   // tvV need not be tangent for the algebra
    const u1 = reliefU(dv, tv(t)), u2 = reliefU(dv, tv(t).map((x) => -x)); oddErr = Math.max(oddErr, Math.abs(u1 + u2)); relErr = Math.max(relErr, Math.abs((reliefRel(u1, 1, 0) - 1) + (reliefRel(u2, 1, 0) - 1)));
    const ang = Math.atan(Math.hypot(...tl)) * 180 / Math.PI; maxAng = Math.max(maxAng, ang); const tiny = tg.map((x) => x * 1e-3), tt = tiltOf(tiny, 1, 0.9, 0, REL), ref = tiny.map((x) => x * REL.k / 0.9); smallErr = Math.max(smallErr, Math.hypot(tt[0] - ref[0], tt[1] - ref[1], tt[2] - ref[2]) / Math.hypot(...ref)); }
  ok(oddErr < 1e-12 && relErr < 1e-12, `(b) u is odd in the tilt (max |u(t) + u(-t)| ${oddErr.toExponential(1)}) and so is the saturated rel (${relErr.toExponential(1)}); a turned-to-key face has u > 0: ${reliefU([0, 0, 1], [0.1, 0, 0], REL, [1, 0, 0]) < 0} (tilt toward +x, key +x: u = ${reliefU([0, 0, 1], [-0.1, 0, 0], REL, [1, 0, 0]).toFixed(3)} for the normal turning to +x)`);
  ok(maxAng < 50.2 && maxAng > 45 && smallErr < 1e-2 && Math.abs(reliefRel(50, 1, 0) - (1 + REL.rr)) < 1e-9 && Math.abs(reliefRel(-50, 1, 0) - (1 - REL.rr)) < 1e-9, `(c) the soft limit: the largest tilt over 2000 random gradients up to 10 is ${maxAng.toFixed(1)} deg (< atan 1.2 = 50.2), a tilt of 1e-3 is kept within ${(100 * smallErr).toFixed(2)} %; rel saturates at 1 +- ${REL.rr}`); }
// (d)
const bake = (surf) => {   // = uploadWaves + bakeRelief (FAST, relief on) of fluid-gpu.js, in plain JS: heights at depth 1 / .75 / .5 and the slopes of the local relief (l >= 3)
  const gH = [0, 1, 2].map(() => new Float32Array(NA * NP)), gL = [0, 1, 2].map(() => new Float32Array(NA * NP)), h3 = [0, 0, 0], r3 = [0, 0, 0];
  for (let ia = 0; ia < NA; ia++) { const az = 2 * Math.PI * (ia + 0.5) / NA, ca = Math.cos(az), sa = Math.sin(az); for (let ip = 0; ip < NP; ip++) { const th = Math.PI * (ip + 0.5) / NP, st = Math.sin(th), i = ia * NP + ip; surf.bakeAt([st * ca, Math.cos(th), st * sa], RHO3, h3, r3, 3, 0); for (let l = 0; l < 3; l++) { gH[l][i] = h3[l]; gL[l][i] = r3[l]; } } }
  const wH = new Float32Array(4 * NA * NP), wA = new Float32Array(4 * NA * NP), wT = new Float32Array(4 * NA * NP);
  for (let l = 0; l < 3; l++) { const H = gL[l]; for (let ia = 0; ia < NA; ia++) for (let ip = 0; ip < NP; ip++) { const o = 4 * (ip * NA + ia), th = Math.PI * (ip + 0.5) / NP; wH[o + l] = gH[l][ia * NP + ip];
    wA[o + l] = (H[((ia + 1) % NA) * NP + ip] - H[((ia + NA - 1) % NA) * NP + ip]) / (2 * 2 * Math.PI / NA) / Math.max(0.2, Math.sin(th)); wT[o + l] = (H[ia * NP + Math.min(NP - 1, ip + 1)] - H[ia * NP + Math.max(0, ip - 1)]) / ((Math.min(NP - 1, ip + 1) - Math.max(0, ip - 1)) * Math.PI / NP); } }
  return { wH, wA, wT, ubar: reliefMean(wH, wA, wT, I3) };
};
const bil = (data, d) => { const th = Math.acos(clamp(d[1], -1, 1)); let az = Math.atan2(d[2], d[0] + 1e-7); if (az < 0) az += 6.2831853; const u0 = az / 6.2831853 * 96 - 0.5, u1 = th / 3.14159265 * 48 - 0.5, i0 = Math.floor(u0), j0 = Math.floor(u1), fx = u0 - i0, fy = u1 - j0, wr = (x) => ((x % 96) + 96) % 96, cl = (y) => clamp(y, 0, 47), t = (x, y, c) => data[4 * (y * 96 + x) + c];
  return [0, 1, 2].map((c) => mix(mix(t(wr(i0), cl(j0), c), t(wr(i0 + 1), cl(j0), c), fx), mix(t(wr(i0), cl(j0 + 1), c), t(wr(i0 + 1), cl(j0 + 1), c), fx), fy)); };
const dotRel = (P, tex) => {   // the draw shader's relief block for a dot at P (units of R) in the identity view
  const dn = nrm(P), hh = bil(tex.wH, dn), sA = bil(tex.wA, dn), sT = bil(tex.wT, dn), th = Math.acos(clamp(dn[1], -1, 1)), az = Math.atan2(dn[2], dn[0] + 1e-7), rr = Math.hypot(...P); let rho = rr;
  const Hwf = (q) => { const q1 = clamp((q - 0.75) / 0.25, 0, 1), q2 = clamp((q - 0.5) / 0.25, 0, 1); return [q1, (1 - q1) * q2, (1 - q2) * sst(0.2, 0.5, q)]; }; for (let i = 0; i < 2; i++) rho = rr - dot(Hwf(rho), hh);
  const Hw = Hwf(rho), eA = [-Math.sin(az), 0, Math.cos(az)], eT = [Math.cos(th) * Math.cos(az), -Math.sin(th), Math.cos(th) * Math.sin(az)], aS = dot(Hw, sA), tS = dot(Hw, sT), gs = [0, 1, 2].map((i) => tS * eT[i] + aS * eA[i]), hS = dot(Hw, hh), m = maskOf(hS, REL);
  if (!(dot(gs, gs) > 1e-10)) return { rel: 1, u: 0 }; const tv = tiltOf(gs, m, rho, hS, REL), u = reliefU(dn, tv, REL); return { rel: reliefRel(u, m, dot(Hw, tex.ubar), REL), u };
};
const cap = (surf, centre, N = 6000) => {   // dots on the skin within 57 deg of the swell centre, front hemisphere (the emulator of REVIEW2: workbench/shots/s28-review2/lightemu.mjs)
  const tex = bake(surf), c = nrm(centre), r = mulberry(5), res = { n: 0, sum: 0, lt: 0, gt: 0, litN: 0, litS: 0, shN: 0, shS: 0 };
  for (let i = 0; i < N; i++) { const d = nrm([r() - 0.5, r() - 0.5, r() - 0.5]); if (dot(d, c) < Math.cos(1.0)) continue; const hd = bil(tex.wH, d)[0], P = d.map((x) => x * (1 + hd)); if (P[2] < -0.2) continue; const q = dotRel(P, tex); res.n++; res.sum += q.rel; if (q.rel < 0.85) res.lt++; if (q.rel > 1.15) res.gt++; if (q.u > 0.05) { res.litN++; res.litS += q.rel; } else if (q.u < -0.05) { res.shN++; res.shS += q.rel; } }
  return { mean: res.sum / res.n, lt: res.lt / res.n, gt: res.gt / res.n, lit: res.litS / Math.max(1, res.litN), sh: res.shS / Math.max(1, res.shN), n: res.n, litN: res.litN, shN: res.shN, ubar: tex.ubar };
};
{ const pos = [['front (0,0,1)', [0, 0.001, 1]], ['key-facing limb (-1,.3,.3)', [-1, 0.3, 0.3]], ['away limb (1,-.3,.3)', [1, -0.3, 0.3]], ['top (0,1,.3)', [0, 1, 0.3]], ['bottom (0,-1,.3)', [0, -1, 0.3]]], rows = [], mk = (law) => createSurface({ R: 1, ...law, L: 6 });
  for (const [name, c] of pos) { const S = mk(BIG); S.push('R', 9000, nrm(c), undefined, 0.5); for (let i = 0; i < 40; i++) S.step(1 / 60); rows.push(['burst ' + name, cap(S, c)]); }
  for (const [name, c] of pos.slice(0, 3)) { const S = mk(BIG); S.push('R', 9000, nrm(c), undefined, 5); for (let i = 0; i < 300; i++) S.step(1 / 60); rows.push(['5-s read +5 s ' + name, cap(S, c)]); }
  { const S = mk({ ...BIG, ...waveLaw(4), wave: 4 }); S.push('R', 9000, [0, 0.001, 1], undefined, 0.5); for (let i = 0; i < 90; i++) S.step(1 / 60); rows.push(['hybrid +1.5 s front', cap(S, [0, 0.001, 1])]); }
  for (const [name, q] of rows) console.log(`     ${name.padEnd(34)} ${q.n} dots: mean rel ${q.mean.toFixed(2)}, darker (<.85) ${(100 * q.lt).toFixed(0)} %, brighter (>1.15) ${(100 * q.gt).toFixed(0)} %, lit faces ${q.litN} rel ${q.lit.toFixed(2)}, shaded faces ${q.shN} rel ${q.sh.toFixed(2)}; ubar ${q.ubar.map((x) => x.toFixed(3)).join(' ')}`);
  ok(rows.every(([, q]) => Math.abs(q.mean - 1) < 0.12), `(d) the mean rel over the dots of the cap is within .12 of 1 for all ${rows.length} swells (${rows.map(([, q]) => q.mean.toFixed(2)).join(' ')}); the S12 ratio gave .77 .59 1.52 .61 1.51 for the five burst positions`);
  ok(rows.every(([, q]) => q.lit > 1.1 && q.sh < 0.95 && q.lt > 0.05 && q.gt > 0.05), '(d) a face turned to the key has rel > 1.1 and one turned away rel < .95 on average, and both kinds are present (> 5 % of the dots each way): a flank pair, not a patch-wide dim or brighten');
  const S2 = mk(BIG); S2.push('R', 9000, [0, 0.001, 1], undefined, 0.5); for (let i = 0; i < 40; i++) S2.step(1 / 60); const t2 = bake(S2); let nz = 0; for (let k = 0; k < 4 * NA * NP; k += 4) nz += t2.wH[k] !== 0 ? 1 : 0; const S3 = mk(BIG), t3 = bake(S3);
  ok(t3.ubar.every((x) => x === 0) && nz > 1000, '(d) an idle surface (nothing pushed) bakes ubar = 0'); }
console.log(bad ? `RELIEF TESTS FAILED (${bad})` : 'relief tests ok'); if (bad) process.exit(1);
