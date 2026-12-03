// lab11/termview.js: pure helpers behind the alt views (spectrum, per-term timeline, step/replay, crest leader). No DOM. Every number is the engine's.
//   Amplitude of term j = the amplitude of its ripple arm(): x_j (read, blue) = wr (dR0+amp) cos(phi) - wr dR1 sin(phi);  y_j (write, red) = ww dW0 cos(phi) + ww (amp - dW1) sin(phi).
//   So read amplitude = wr hypot(dR0+amp, dR1), write amplitude = ww hypot(dW0, amp - dW1)  (dimensionless arm stretch / swing, multiplied by the arm's radius rho on the orb).
export const TERM_COLORS = ['#ffc446', '#4fd1a5', '#c58bff', '#ff9ad5', '#ff9a3c', '#b6e354', '#5ad0e6', '#e0c9a0', '#9fb0ff', '#f2f2a0'];
export const termColor = (idx) => TERM_COLORS[((idx % TERM_COLORS.length) + TERM_COLORS.length) % TERM_COLORS.length];
// coefficients of the terms with every event evaluated at time t (the engine's terms() uses this.t; this lets the timeline ask the past exactly)
export function termsAt(E, t) { const s = E.t; E.t = t; try { return E.terms(); } finally { E.t = s; } }
export function termAmp(q) { return { read: q.wr * Math.abs(q.dR[0] + q.amp), write: q.ww * Math.abs(q.dW[0] + q.amp) }; }
// one bar per term: [{idx, band, k, rho, read, write, total}]
export function spectrum(E, t = E.t) { return termsAt(E, t).map((q) => { const a = termAmp(q); return { idx: q.idx, band: q.band, k: q.k, rho: q.rho, read: a.read, write: a.write, total: a.read + a.write }; }); }
// per-band amplitude (summed over the band's terms) over [t - span, t]: {t:[], core:[{read,write}], mantle:[...], crust:[...]}
export function timeline(E, t = E.t, span = 30, n = 120) {
  const out = { t: [], core: [], mantle: [], crust: [] };
  for (let i = 0; i < n; i++) { const tt = t - span + span * i / (n - 1); out.t.push(tt); const acc = { core: { read: 0, write: 0 }, mantle: { read: 0, write: 0 }, crust: { read: 0, write: 0 } };
    for (const q of termsAt(E, tt)) { const a = termAmp(q); acc[q.band].read += a.read; acc[q.band].write += a.write; } for (const b of ['core', 'mantle', 'crust']) out[b].push(acc[b]); }
  return out;
}
// the first crest of an event's wave on band-term k: leaves the travel-axis pole at its birth and runs at w_k / k rad/s; returns the polar angle from the pole folded into 0..pi (the profile is symmetric)
export function crestAngle(E, e, k, t = E.t) { const T = termsAt(E, t), q = T.find((x) => x.k === k && x.band !== 'core') || T.find((x) => x.band !== 'core'); if (!q || t < e.ta) return 0; const th = ((q.w / q.k) * (t - e.ta)) % (2 * Math.PI); return th > Math.PI ? 2 * Math.PI - th : th; }
// fraction of the event's wave still alive on its lead band (1 at birth, -> 0 as it fades)
export const alive = (E, e, t = E.t) => { const u = E.uOf(e, t); return Math.max(u[0], u[1] * 3); };
// ---- step / replay: ACTION -> TERM -> PHYSICS -> RESULT, each stage lit in turn ----
export const STAGES = ['ACTION', 'TERM', 'PHYSICS', 'RESULT'];
export class Stepper {
  constructor() { this.rec = null; this.stage = -1; this.log = []; }
  begin(rec) { this.rec = rec; this.stage = 0; this.log.push(STAGES[0]); return STAGES[0]; }
  next() { if (!this.rec) return null; if (this.stage >= STAGES.length - 1) { this.stage = -1; this.rec = null; return null; } this.stage++; this.log.push(STAGES[this.stage]); return STAGES[this.stage]; }
  get name() { return this.stage < 0 ? null : STAGES[this.stage]; }
  get active() { return this.stage >= 0; }
  lit(s) { return this.stage >= 0 && STAGES[this.stage] === s; }
  reached(s) { return this.stage >= STAGES.indexOf(s); }
}
// advance the (paused) engine to the next action: run only its traffic generator until a new event appears (cap in simulated seconds). Returns the event or null.
export function stepToNextEvent(E, pat, readRate, writeRate, dt = 0.004, cap = 120) { const f = E.fired, t0 = E.t; if (pat === 'idle') pat = 'steady';
  while (E.t - t0 < cap) { E.traffic(dt, pat, readRate, 0); if (E.fired === f) E.traffic(dt, pat, 0, writeRate); E.advance(dt); if (E.fired > f) return E.events[E.events.length - 1]; }   // read and write generators are polled separately so a step is exactly one action
  return null; }
// ---- linked hover: ONE shared selection; every view reads it, any view can set it ----
export const LK = { idx: -1, band: null, src: null };
export const lkSet = (idx, band = null, src = null) => { LK.idx = idx; LK.band = idx >= 0 ? null : band; LK.src = src; };
export const lkClear = () => lkSet(-1, null, null);
export const lkHit = (q) => (LK.idx >= 0 ? q.idx === LK.idx : !!LK.band && q.band === LK.band);
export const lkOn = () => LK.idx >= 0 || !!LK.band;
// ---- particle streams and highlights live exactly as long as their action ----
export const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
// highlight alpha of a band flash: tracks the engine's own amplitude of the event (rise while its tokens stream, decay after), eased in over 0.15 s sim time at the start
export const flashAlpha = (E, e, band, t0, t) => { const u = E.uOf(e, t); return smooth((t - t0) / 0.15) * Math.min(1, band === 'mantle' ? 3 * u[1] : u[0]); };
// ---- the sand is fed ONLY by labelled actions: one model call per action, its colour fixed by what it carries (read = fresh prefill tokens = blue grains, write = output tokens = red grains), lasting exactly the action's duration
export const CTX_MAX = 160000;
export function callOf(kind, tok, ctx, nowMs, lastEndMs, durMs, resident = 100000) { const t = Math.round(Math.max(nowMs + 50, lastEndMs + 20)), dur_ms = Math.max(1, Math.round(durMs));
  let prefill = kind === 'R' ? ctx + tok : ctx, cached = ctx, compacted = false;
  if (prefill > CTX_MAX) { prefill = Math.round(0.45 * resident) + (kind === 'R' ? tok : 0); cached = 0; compacted = true; }   // context summarised: a LABELLED event (card 'compact'), the sand starts over smaller
  return { t, prefill, cached, output: kind === 'W' ? tok : 0, dur_ms, est: true, compacted }; }
