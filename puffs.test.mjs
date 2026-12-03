// node lab11/puffs.test.mjs : proof-1202 final audit #1: after the 64-puff cap every emission still adds dye (no newborn discarded) and the total mass is conserved through merges. Drives the cc_42 default window (60 s) through the page's emission law (fluid-gpu.js addCall / jadeDecay).
import fs from 'fs'; import { buildPlan } from './replay.js'; import { mergePuff } from './puffs.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const calls = JSON.parse(fs.readFileSync(new URL('./traces/cc_42.json', import.meta.url), 'utf8')).calls, { plan } = buildPlan(calls, true, { from: 1595, len: 180 });
const TAU = 10, DYE_DT = 0.08, A = 1.2, P = 0.4, dt = 1 / 60, pf = [], em = [], mass = (q, now) => q.a * Math.exp(-(now - q.t0) / TAU);
let now = 0, pi = 0, emitted = 0, lost = 0, hist = 0, merges = 0, maxPf = 0, seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
for (let i = 0; i < 60 * 60; i++) {
  now = i * dt; while (pi < plan.length && plan[pi].at <= now) { const e = plan[pi++], d1 = Math.max(0.2, e.dur || 1), edt = Math.max(DYE_DT, d1 / 40), np = Math.max(1, Math.round(d1 / edt)); em.push({ k: e.k === 'R' ? 0 : 1, until: now + d1, acc: edt, dt: edt, left: np, a: A * Math.pow(e.tok / 20000, P) / np, w: 0.3 }); }
  for (const e of em) { e.acc += dt; while (e.acc >= e.dt && e.left > 0) { e.acc -= e.dt; e.left--; const th = rnd() * 6.28, z = rnd() * 2 - 1, s = Math.sqrt(1 - z * z), q = { d: [s * Math.cos(th), z, s * Math.sin(th)], k: e.k, a: e.a, w: e.w, t0: now }; pf.push(q); emitted++; hist += e.a * 1;
    if (pf.length > 64) { const n0 = pf.length; mergePuff(pf, now, TAU); merges++; if (!pf.includes(q) || q.a !== e.a || q.t0 !== now) lost++; if (pf.length !== n0 - 1) lost += 100; } maxPf = Math.max(maxPf, pf.length); } }
  for (let j = pf.length - 1; j >= 0; j--) if (now - pf[j].t0 >= 4 * TAU) { pf.splice(j, 1); }   // the page's expiry (4 tau: e^-4 = 1.8 % of the mass: ignored below)
}
// mass: every emitted puff's mass at `now` = sum a exp(-(now-t)/TAU); recompute by a second run without a cap
{ let seed2 = 7; const r2 = () => (seed2 = (seed2 * 1664525 + 1013904223) >>> 0) / 4294967296; const ref = []; let n2 = 0, now2 = 0; const em2 = []; let pj = 0;
  for (let i = 0; i < 60 * 60; i++) { now2 = i * dt; while (pj < plan.length && plan[pj].at <= now2) { const e = plan[pj++], d1 = Math.max(0.2, e.dur || 1), edt = Math.max(DYE_DT, d1 / 40), np = Math.max(1, Math.round(d1 / edt)); em2.push({ acc: edt, dt: edt, left: np, a: A * Math.pow(e.tok / 20000, P) / np }); } for (const e of em2) { e.acc += dt; while (e.acc >= e.dt && e.left > 0) { e.acc -= e.dt; e.left--; ref.push({ a: e.a, t0: now2 }); r2(); r2(); } } }
  const mr = ref.reduce((s, q) => s + mass(q, now), 0), mp = pf.reduce((s, q) => s + mass(q, now), 0); ok(Math.abs(mr - mp) / mr < 0.03, `mass conserved through ${merges} merges: capped ${mp.toFixed(3)} vs uncapped ${mr.toFixed(3)} (the 3 % is the 4-tau expiry)`); }
ok(emitted > 200 && merges > 100, `${emitted} emissions in 60 s, ${merges} past the 64-puff cap (the cap is reached)`);
ok(lost === 0, `no emission discarded or merged away at birth (${lost} lost)`); ok(maxPf <= 65, `the puff list stays capped (max ${maxPf})`);
console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
