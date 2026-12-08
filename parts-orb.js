// lab11/parts-orb.js: the cogent PARTS on the orb (?parts=1). PURE (no DOM, no GL), Node-tested (parts-orb.test.mjs).
// Two halves:
//  (1) partsRows(events) / createPartsSource(rows): the event stream -> per-part signals, CAUSAL (the level at trace time tr reads only rows with t <= tr, a binary search over a window of 6 tau, so a
//      60 Hz step stays cheap). Rows are [t_s, part, w, span_s] with part 0 body, 1 fast, 2 router (the mapping is parts.js classify, justified in its header; mind and memory are NOT rows:
//      the mind is the orb's own token-driven behaviour, the memory is the existing dye / sediment; neither is invented here).
//  (2) createPartsDriver(): the orb-side state that turns the levels into motion, in the orb's own language (depth = time scale):
//      FAST   (outer skin, ~1-3 s):   small high-frequency ripples on the skin (vertex shader), amplitude AMP.fast x level.
//      ROUTER (middle depth, tens of s): a steady large-scale churn: a rotation of the veins and of the dots about a slowly wandering axis, strongest at ~0.55 R; rate OM x level.
//      BODY   (surface, < 1 s):       discrete kicks (the orb turns each into one small surface push at the chain tip, fluid-gpu.js partsKick), no state here.
//  Everything is a level (declared law below); all levels 0 -> all uniforms 0 -> the shaders take their untouched path.
import { classify } from './parts.js';
export const PART_IDX = { body: 0, fast: 1, router: 2 };
export const DROP_PART = 3;   // droplet rows [t_s, 3, w, 0]: a world-action RESULT lands on the skin; w 1 = it worked, w <= 0.5 = it failed (dropletRows below)
export const SRC_TAU = { body: 0.3, fast: 1, router: 20 };   // s (parts.js TAU)
export const SRC_GAIN = { body: 1, fast: 1, router: 0.5 };   // parts.js GAIN
export const LAW = {
  fast: { rise: 0.12, fall: 0.5, omega: 9, drop: 1 },    // ease (s) of the level; ripple clock rate (rad/s); the shader's own amplitude is AMP below
  router: { rise: 0.8, fall: 4.0, omega: 0.6, wander: 0.11, ring: 0.55, width: 0.3 },   // ease (s); churn rate (rad/s) at level 1; wander of the axis (rad/s); churn depth centre and width (R)
  body: { N: 24, dur: 0.25 },                           // a body kick = one surface event of this many token-equivalents over this many seconds (a render size: NOT tokens, never enters the ledger)
};
export const NOV = { tauS: 5, tauL: 40, base: 1.0, gain: 0.8 };   // router novelty: short window, slow baseline window (s), baseline weight, gain
export const RESP = { fast: 0.6 };   // fast level response curve: level^p (rare, so lift small levels)
export const BODY_GAP = 0.3;   // s
export const AMP = { fast: 0.016 };   // ripple height in R at level 1 (the skin's own waves are ~0.05-0.15 R)
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (v, target, tau, dt) => (tau > 0 ? target + (v - target) * Math.exp(-dt / tau) : target);

// events (parts.js input, epoch ms) -> rows. t0 = the clock anchor (ms of trace time 0); an llm_call row starts at its event time and holds for its duration.
export function partsRows(events, t0, clockS = Infinity) {
  const rows = [];
  for (const e of events) {
    const c = classify(e); if (!c || typeof e.t !== 'number') continue;
    const k = PART_IDX[c.part]; if (k === undefined) continue;
    const t = (e.t - t0) / 1000; if (!(t >= 0 && t <= clockS)) continue;
    rows.push([Math.round(t * 1000) / 1000, k, c.w, Math.round((c.span || 0) * 1000) / 1000]);
  }
  rows.sort((a, b) => a[0] - b[0]); return rows;
}

// DROPLET RESULTS (?parts=1, owner 12-04 "droplets need to be droplets"): the events whose RESULT is the world answering an action: a program result / error, a world_diff, the result of a body call that acts on the world (act / dig / place / collect / attack / craft; a failed one, ok === false, is a failed result), a death. Rows closer than DROP_GAP are one result (a call and its world_diff); a failed one wins the merge.
export const DROP_OPS = new Set(['act', 'dig', 'place', 'collect', 'attack', 'craft', 'use', 'build', 'mine']), DROP_GAP = 0.35;
export function dropletRows(events, t0, clockS = Infinity) {
  const out = [];
  for (const e of events) {
    if (typeof e.t !== 'number') continue; const ty = e.type; let w = 0;
    if (ty === 'program_result') w = e.ok === false || e.outcome === 'error' ? 0.4 : 1; else if (ty === 'program_error') w = 0.4; else if (ty === 'world_diff') w = 1; else if (ty === 'death') w = 0.4;
    else if (ty === 'body_call' && DROP_OPS.has(e.op)) w = e.ok === false ? 0.4 : 1; else continue;
    const t = (e.t - t0) / 1000; if (!(t >= 0 && t <= clockS)) continue; out.push([Math.round(t * 1000) / 1000, DROP_PART, w, 0]);
  }
  out.sort((a, b) => a[0] - b[0]); const m = [];
  for (const r of out) { const q = m[m.length - 1]; if (q && r[0] - q[0] < DROP_GAP) q[2] = Math.min(q[2], r[2]); else m.push(r); }
  return m;
}

// THE DROPLET ON THE SKIN (render + state; pure, Node-tested): a result lands at a point near the chain tip: a small dimple there and a capillary ripple that runs outward over the skin and fades. h(theta, age) in R, theta = the angle from the impact point.
//   dimple  -dep exp(-theta^2 / 2 sig^2) rise(age) exp(-age / tauD): the cavity opens in ~0.07 s and fills;  ripple  amp g(theta) exp(-age / tauR) exp(-((theta - c age) / w)^2 / 2) cos(k (theta - c age)): a short packet (a crest and a trough either side) at the front theta = c age, spreading as 1 / sqrt(1 + 3 theta).
//   a FAILED result is duller and flatter: a lower, broader dimple that is gone fast, a weak short ripple. No colour here (the skin's own light shades it), nothing but height.
export const DROP = {
  ok: { sig: 0.13, dep: 0.1, amp: 0.11, k: 12, w: 0.18, c: 1.3, tauD: 0.25, tauR: 0.55, life: 2.2, rb: 0.45, tr: 0.34, reach: 1.1 },
  bad: { sig: 0.22, dep: 0.026, amp: 0.008, k: 9, w: 0.2, c: 0.8, tauD: 0.2, tauR: 0.22, life: 1.0, rb: 0, tr: 0.2, reach: 0.5 },
  max: 10, depth: [1, 0.35, 0],   // active droplets at most; the share of the skin height the dots at rho 1 / .75 / .5 take
  off: [0.08, 0.28],   // the impact lies this far (rad) from the tip, at a direction hashed from the result's number
};
export const dropH = (P, th, a) => {
  const rise = Math.min(1, a / 0.07), dim = -P.dep * Math.exp(-th * th / (2 * P.sig * P.sig)) * rise * rise * (3 - 2 * rise) * Math.exp(-a / P.tauD) + P.rb * P.dep * Math.exp(-th * th / (2 * P.sig * P.sig)) * Math.exp(-(((a - P.tr) / 0.1) ** 2) / 2);
  const x = th - P.c * a, rip = P.amp * Math.exp(-a / P.tauR) * Math.exp(-x * x / (2 * P.w * P.w)) * Math.cos(P.k * x) * Math.min(1, th / 0.25) / Math.sqrt(1 + 3 * th) * Math.min(1, a / 0.12) * Math.exp(-((th / P.reach) ** 4));
  return dim + rip;
};
export function createDrops() {
  let L = [], n = 0;   // L: { x, y, z (unit impact direction), a (age s), b (1 = failed) }
  const hash = (k) => { let h = Math.imul(k + 1, 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  return {
    spawn(dir, w, g = 1, sl = 1) {   // dir = the unit tip direction; g / sl (12-08 soul view only, default 1 = the replay's droplet unchanged and its state format too): the height gain and the slow-down of the droplet's clock
      const l = Math.hypot(dir[0], dir[1], dir[2]) || 1, d = [dir[0] / l, dir[1] / l, dir[2] / l], r = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      let e1 = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]]; const le = Math.hypot(e1[0], e1[1], e1[2]) || 1; e1 = e1.map((v) => v / le);
      const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]], ph = 6.2831853 * hash(2 * n), off = DROP.off[0] + (DROP.off[1] - DROP.off[0]) * hash(2 * n + 1), co = Math.cos(off), si = Math.sin(off);
      n++; const x = co * d[0] + si * (Math.cos(ph) * e1[0] + Math.sin(ph) * e2[0]), y = co * d[1] + si * (Math.cos(ph) * e1[1] + Math.sin(ph) * e2[1]), z = co * d[2] + si * (Math.cos(ph) * e1[2] + Math.sin(ph) * e2[2]);
      const q = { x, y, z, a: 0, b: +w < 0.7 ? 1 : 0 }; if (g !== 1) q.g = g; if (sl !== 1) q.s = sl; L.push(q); while (L.length > DROP.max) L.shift(); return true;
    },
    step(dt) { if (!(dt > 0) || !L.length) return; for (const q of L) q.a += dt; L = L.filter((q) => q.a < (q.b ? DROP.bad : DROP.ok).life * (q.s || 1)); },
    active() { return L.length > 0; },
    at(x, y, z) { let h = 0; for (const q of L) { const c = q.x * x + q.y * y + q.z * z, th = Math.acos(c > 1 ? 1 : c < -1 ? -1 : c); h += (q.g || 1) * dropH(q.b ? DROP.bad : DROP.ok, th / (q.s ? Math.sqrt(q.s) : 1), q.a / (q.s || 1)); } return h; },
    snapshot() { return { L: L.map((q) => ({ ...q })), n }; },
    restore(s) { L = s && s.L ? s.L.map((q) => ({ ...q })) : []; n = s && s.n ? s.n : 0; },
    reset() { L = []; n = 0; },
  };
}

// rows -> source. at(tr) = { fast, router } in [0, 1]; bodyAfter(tr) = index of the first body kick with t > tr; bodyT / bodyW = the kick list.
export function createPartsSource(rows) {
  const by = [[], [], [], []];
  for (const r of rows) if (by[r[1]]) by[r[1]].push(r);
  { const m = []; for (const r of by[0]) { const q = m[m.length - 1]; if (q && r[0] - q[0] < BODY_GAP) q[2] = Math.max(q[2], r[2]); else m.push([r[0], 0, r[2], r[3]]); } by[0] = m; }   // body kicks closer than BODY_GAP merge into one (a call and its world_diff are one act): one push per act
  const T = by.map((a) => Float64Array.from(a, (r) => r[0])), W = by.map((a) => Float64Array.from(a, (r) => r[2])), S = by.map((a) => Float64Array.from(a, (r) => r[3]));
  const ub = (arr, x) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] <= x) lo = m + 1; else hi = m; } return lo; };   // first index with arr > x
  const SPAN_CAP = 120;   // s: a fixed look-back beyond 6 tau (never read from the data: a window that depended on later rows would leak the future)
  const sumAt = (k, tr, tau, span) => {
    const hi = ub(T[k], tr); let sum = 0;
    const lo = (() => { const x = tr - 6 * tau - span; let a = 0, b = hi; while (a < b) { const m = (a + b) >> 1; if (T[k][m] < x) a = m + 1; else b = m; } return a; })();
    for (let i = lo; i < hi; i++) { const end = T[k][i] + S[k][i], age = tr <= end ? 0 : tr - end; sum += W[k][i] * Math.exp(-age / tau); }
    return sum;
  };
  const level = (k, name, tr) => {
    if (name === 'router') { const sh = sumAt(k, tr, NOV.tauS, SPAN_CAP), sl = sumAt(k, tr, NOV.tauL, SPAN_CAP) * (NOV.tauS / NOV.tauL); return clamp01(1 - Math.exp(-NOV.gain * Math.max(0, sh - NOV.base * sl))); }   // router: NOVELTY (recent work above its own slow baseline), so the saturated level never reads as a constant
    return clamp01(1 - Math.exp(-sumAt(k, tr, SRC_TAU[name], SPAN_CAP) * SRC_GAIN[name]));
  };
  return {
    n: rows.length, bodyT: T[0], bodyW: W[0],
    at: (tr) => ({ fast: level(1, 'fast', tr), router: level(2, 'router', tr) }),
    bodyAfter: (tr) => ub(T[0], tr),
    dropT: T[3], dropW: W[3], dropAfter: (tr) => ub(T[3], tr),   // the droplet results (rows of part 3), by time
  };
}

// the orb-side state: eased levels and two clocks. step(dt) is called once per orb step; set({fast, router}) once per pump.
export function createPartsDriver() {
  const DR = createDrops();
  let f = 0, r = 0, fph = 0, rph = 0, tf = 0, tr = 0, ck = 0, fresh = true;   // fresh: no saved state (a new orb, a restore from a checkpoint that predates ?parts=1): the next set() puts the levels straight on their targets, so a restore does not replay the ease-in
  const axisOf = (ph) => { const a = [Math.sin(0.9 * ph + 1.0), Math.cos(0.7 * ph), 0.7 * Math.sin(0.5 * ph + 2.0)], l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  return {
    set(sig) { tf = Math.pow(clamp01(+(sig && sig.fast) || 0), RESP.fast); tr = clamp01(+(sig && sig.router) || 0); if (fresh) { f = tf; r = tr; fresh = false; } },
    step(dt) {
      if (!(dt > 0)) return;
      f = ease(f, tf, tf > f ? LAW.fast.rise : LAW.fast.fall, dt); r = ease(r, tr, tr > r ? LAW.router.rise : LAW.router.fall, dt);
      DR.step(dt);
      if (f < 1e-4) f = 0; if (r < 1e-4) r = 0;
      if (f > 0) fph += dt * LAW.fast.omega; else fph = fph % (2 * Math.PI);   // the ripple clock runs only while ripples are shown
      rph += dt * r * LAW.router.wander; if (r > 0) ck += dt;   // the axis wanders and the churn clock runs only while the churn is shown
    },
    // shader uniforms: pf = (fast level x 1, fast clock, ripple amplitude (R), 0); pr = (router level, churn clock s, churn rate rad/s at level 1, ring depth), pa = churn axis (orb frame), ch = (dots: rate rad/s now, coupling /s, depth centre, depth width)
    uniforms() {
      const w = LAW.router, ax = axisOf(rph), om = w.omega * r;
      return { pf: [f, fph, AMP.fast, 0], pr: [r, ck, w.omega, w.ring], pa: ax, ch: [om, r > 0 ? 1.2 : 0, w.ring, w.width], active: f > 0 || r > 0 };
    },
    snapshot() { return { f, r, fph, rph, tf, tr, ck, dr: DR.snapshot() }; },   // dr: the active droplets (simulation state: an exact seek must land on the same ripples)
    drops: DR,
    restore(s) { if (!s) { f = r = fph = rph = tf = tr = ck = 0; fresh = true; DR.reset(); return; } fresh = false; DR.restore(s.dr); f = s.f; r = s.r; fph = s.fph; rph = s.rph; tf = s.tf; tr = s.tr; ck = s.ck; },
    reset() { f = r = fph = rph = tf = tr = ck = 0; fresh = true; DR.reset(); },
    levels() { return { fast: f, router: r }; },
  };
}
