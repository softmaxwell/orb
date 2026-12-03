// lab11/relief.js: the RELIEF LIGHTING of the swell (S15, 11-20; REVIEW2 F-c). Pure functions (no DOM, no GL): the JS twin of the draw shader's relief block (fluid-gpu.js VS / SKIN_VS, GLSL `reliefOf`) and the per-frame mean the page feeds it (reliefMean).
// Why: the S12 relief was rel = (L(n) / L(d))^1.5 with the raw tilt, a RATIO against the light of the dot's own position: a swell facing the key was a patch-wide DIM (a 9000-token burst at the front: mean rel .77, key limb .59) and one facing away a patch-wide BRIGHTEN (away limb 1.52), the tilt (median 51-65 deg for bursts) pinned rel at .3 or 2, and the two did not balance.
// Now: (1) the tilt tv (the tangent vector k m grad h / (rho + h), m = the height mask, |tv| = tan of the tilt angle) is SOFT-LIMITED: tv / (1 + |tv| / soft), soft 1.2 (the angle stays under 50 deg, linear up to ~30);
//      (2) u = the FIRST-ORDER relative change of the dot's light when its normal turns from d0 to d0 - tv: u = -(1 - amb) P'(x0) (tv . Le) / L(d0), x0 = d0 . Le, L = amb + (1 - amb) P(x), P(x) = ((1 + x) / 2)^p, Le = mix(key, eye, v): ODD in the tilt, so a face turned to the key has u > 0 and one turned away u < 0, whatever the position of the swell;
//      (3) a swell is a DOME: every flank of a swell that faces the key turns away from it (the first harmonic of the sphere's own geometry: the mean of radial . Le over a ring of radius r about the crest c is -sin r (Le . c)), so u has a patch-wide offset: its mean per unit mask over the visible skin, ubar (reliefMean, once per frame), is subtracted: the relief is ZERO-MEAN over the swell and a lit flank > 1 balances a shaded flank < 1;
//      (4) rel = 1 + rr tanh(g (u - m ubar) / rr): odd and saturating symmetrically in [1 - rr, 1 + rr] (rr .7: the old clamp .3 .. 2 was asymmetric). m = 0 (a flat skin) gives exactly rel = 1.
// The mask m = smoothstep(m0, m1, |h|): |h|, not h: a ring's TROUGH is geometry too.
export const NA = 96, NP = 48, RHO3 = [1, 0.75, 0.5], LIGHT = [-0.55, 0.65, 0.5];
export const REL = { k: 8, soft: 1.2, rr: 0.7, g: 1.5, amb: 0.1, p: 2.5, v: 0, m0: 0.03, m1: 0.12 };   // shlitk, the soft limit of tan(tilt), the saturation range, shlitg, shlitamb, shlitp, shlitv, shlitm0, shlitm1
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit3 = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
export const maskOf = (h, P = REL) => sst(P.m0, P.m1, Math.abs(h));
export function tiltOf(gs, msk, rho, hS, P = REL) {   // the soft-limited tilt vector (model space, tangent): k m grad h / max(.3, rho + h), then / (1 + |tv| / soft)
  const f = P.k * msk / Math.max(0.3, rho + hS); let t = [gs[0] * f, gs[1] * f, gs[2] * f]; const l = Math.hypot(t[0], t[1], t[2]), s = 1 / (1 + l / P.soft); return [t[0] * s, t[1] * s, t[2] * s];
}
export function reliefUL(d0v, tvV, P, Le) {   // u for a given effective light Le = mix(key, eye, v)
  const a = clamp(0.5 + 0.5 * dot3(d0v, Le), 0, 1), Pp = P.p * 0.5 * Math.pow(a, P.p - 1), L0 = Math.max(P.amb + (1 - P.amb) * Math.pow(a, P.p), 0.05); return -(1 - P.amb) * Pp * dot3(tvV, Le) / L0;
}
export function reliefU(d0v, tvV, P = REL, key = LIGHT) {   // u at the view-space unit direction d0v for the view-space tilt tvV (> 0: turned to the key)
  const k = unit3(key); return reliefUL(d0v, tvV, P, [k[0] + (0 - k[0]) * P.v, k[1] + (0 - k[1]) * P.v, k[2] + (1 - k[2]) * P.v]);
}
export const reliefRel = (u, msk, ubar, P = REL) => 1 + P.rr * Math.tanh(P.g * (u - msk * ubar) / P.rr);
// the per-cell geometry of the 96 x 48 grid (direction d, tangent frame eA / eT, area sin th) never changes: built once; reliefMean samples every STRIDE-th cell of both axes (the mean is a smooth global quantity: 2 x 2 of the 4608 cells give it to < 1 %, 4x cheaper)
const STRIDE = 2, GEO = (() => { const g = []; for (let ip = 0; ip < NP; ip += STRIDE) { const th = Math.PI * (ip + 0.5) / NP, st = Math.sin(th), ct = Math.cos(th); for (let ia = 0; ia < NA; ia += STRIDE) { const az = 2 * Math.PI * (ia + 0.5) / NA, ca = Math.cos(az), sa = Math.sin(az); g.push({ o: 4 * (ip * NA + ia), d: [st * ca, ct, st * sa], eA: [-sa, 0, ca], eT: [ct * ca, -st, ct * sa], st }); } } return g; })();
export function reliefMean(wH, wA, wT, M, P = REL, out = [0, 0, 0], key = LIGHT) {   // ubar per depth channel (1, .75, .5): sum(w u) / sum(w m) over the sampled cells, w = area (sin th) x visibility (the back hemisphere is dimmed to ~.2 in the draw shader); wH = baked heights, wA / wT = the (relief) slope textures, all Float32Array(4 NA NP), texel o = 4 (ip NA + ia); 0 for a flat skin
  const su = [0, 0, 0], sm = [0, 0, 0], m = [0, 0, 0], k = unit3(key), Le = [k[0] + (0 - k[0]) * P.v, k[1] + (0 - k[1]) * P.v, k[2] + (1 - k[2]) * P.v], lo = P.m0;
  for (let gi = 0; gi < GEO.length; gi++) { const c = GEO[gi], o = c.o;
    const h0 = wH[o], h1 = wH[o + 1], h2 = wH[o + 2]; if (Math.abs(h0) <= lo && Math.abs(h1) <= lo && Math.abs(h2) <= lo) continue;   // the mask is 0 at every depth: no relief, no weight
    const d = c.d, dz = M[2][0] * d[0] + M[2][1] * d[1] + M[2][2] * d[2], dv = [M[0][0] * d[0] + M[0][1] * d[1] + M[0][2] * d[2], M[1][0] * d[0] + M[1][1] * d[1] + M[1][2] * d[2], dz], w = c.st * (0.2 + 0.8 * sst(-0.3, 0.3, dz));
    for (let ch = 0; ch < 3; ch++) { const h = wH[o + ch], mk = maskOf(h, P); if (mk === 0) continue; const a = wA[o + ch], t = wT[o + ch], gs = [t * c.eT[0] + a * c.eA[0], t * c.eT[1] + a * c.eA[1], t * c.eT[2] + a * c.eA[2]], tv = tiltOf(gs, mk, RHO3[ch], h, P),
        tvV = [M[0][0] * tv[0] + M[0][1] * tv[1] + M[0][2] * tv[2], M[1][0] * tv[0] + M[1][1] * tv[1] + M[1][2] * tv[2], M[2][0] * tv[0] + M[2][1] * tv[1] + M[2][2] * tv[2]]; su[ch] += w * reliefUL(dv, tvV, P, Le); sm[ch] += w * mk; } }
  for (let ch = 0; ch < 3; ch++) out[ch] = sm[ch] > 1e-9 ? su[ch] / sm[ch] : 0; return out;
}
