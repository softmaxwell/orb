// lab11/puffs.js: the dye puff cap (fluid-gpu.js keeps at most 64 puffs in its uniform arrays). proof-1202 final audit #1: the old mergePuff() ranked puffs by CURRENT amplitude (which includes the fade-in ramp), so a NEWBORN puff (ramp 0) was always the "weakest" and was merged away: after the cap, every new emission lost its dye.
// Now: rank by remaining MASS = a x exp(-age / tau) (the target amplitude with the decay, the fade-in ramp NOT counted), never merge or drop a puff younger than its fade-in (RAMP s), and merge the weakest EXISTING puff into its nearest same-kind neighbour; the sum of masses is conserved exactly (both decay with the same tau).
export const RAMP = 0.3;
export function mergePuff(pf, now, tau, ramp = RAMP) {
  const age = (q) => now - q.t0, mass = (q) => q.a * Math.exp(-age(q) / tau);
  let pool = []; for (let i = 0; i < pf.length; i++) if (age(pf[i]) >= ramp) pool.push(i);
  if (pool.length < 2) { pool = []; let ni = 0; for (let i = 1; i < pf.length; i++) if (pf[i].t0 > pf[ni].t0) ni = i; for (let i = 0; i < pf.length; i++) if (i !== ni) pool.push(i); }   // everything is young (rare): spare only the newest
  let wi = pool[0]; for (const i of pool) { const mi = mass(pf[i]), mw = mass(pf[wi]); if (mi < mw || (mi === mw && age(pf[i]) > age(pf[wi]))) wi = i; }
  const q = pf[wi]; let bi = -1, bd = -2;
  for (const cand of [pool, pf.keys()]) { for (const i of cand) { const r = pf[i]; if (i === wi || r.k !== q.k) continue; const dd = r.d[0] * q.d[0] + r.d[1] * q.d[1] + r.d[2] * q.d[2]; if (dd > bd) { bd = dd; bi = i; } } if (bi >= 0) break; }
  if (bi < 0) { pf.splice(wi, 1); return; }
  const r = pf[bi], ca = mass(q), cb = mass(r), g = (x) => age(x), ww = Math.max(q.w + 0.012 * g(q), r.w + 0.012 * g(r)), tot = ca + cb || 1e-30, m = [0, 1, 2].map((j) => (q.d[j] * ca + r.d[j] * cb) / tot), ml = Math.hypot(m[0], m[1], m[2]) || 1, K = ramp;
  r.d = m.map((v) => v / ml); r.a = tot * Math.exp(K / tau); r.w = ww - 0.012 * K; r.t0 = now - K; pf.splice(wi, 1);
}
