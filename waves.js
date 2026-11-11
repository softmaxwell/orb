// waves.js: the truth model of the orb v2. Pure, no DOM, no GL.  (equations are in README.md, "Truth model")
//   TRUE FOURIER EPICYCLES (owner 11/10): term k is a phasor c_k = x_k (read input) + i y_k (write input); its arm is c_k e^{ik(theta+Phi_k)}, tip to tail; the orb surface is the closed curve the chain tip traces (see terms() / traceTab()).
//   (the older text below describes the previous collinear-arm model and is kept only for the cascade / token-force parts)
//   ONE chain of arms nested by depth (R = 1 is the rest radius): CORE arm 0 .. rc (default 0.55), MANTLE arms rc .. rc+tm (0.35, three arms, harmonics 2..4),
//   CRUST arms rc+tm .. R (0.10, four arms, harmonics 5..8). At rest every arm points the same way (angle psi) so the joints sit on the layer boundaries and |tip| = R: a sphere.
//   An action adds to each arm j a deviation rho_j (x_j + i y_j): x_j = read ripple (stretches the arm), y_j = write ripple (swings it), travelling with w_k = c k (1 + d_k):
//     x_j(theta,t) = A_band g_band sum_{read events e} u_band(e) cos(k_j theta - w_k (t - t_a)),  y_j likewise over write events.
//   Per action a two-stage leaky cascade: crust u_c' = -u_c / tau_c ; mantle u_m' = -u_m / tau_m + kappa * (-u_c')  (crust energy settles into the mantle).
//   READ and WRITE displace their OWN sand: r_read(theta) = |z with only the read (x) perturbation|, r_write(theta) = |z with only the write (y) perturbation|; both equal the rest sphere R0 when nothing moves.
//   EDITOR: E.spec (null = the live default chain) is an editable term list {band,k,rho,ph(deg),wm,wr,ww,amp,on}; see exportChain / importChain.
//   Tip z(theta,t) = sum_j rho_j (e^{i psi} + x_j + i y_j);  orb radius in direction theta:  r(theta, t) = |z(theta, t)|  = the chain length.
export const DAMP_C = 3.0, DAMP_DK = 0.25;   // damped-wave constants (see uOf): omega_1 = 3 /s (gamma_1 = 6 /s), +25 % per extra harmonic
export const MANTLE_K = [2, 3, 4], CRUST_K = [5, 6, 7, 8];
// S21 r3 CORE SPLIT: the rest circle (one k = 1 phasor of length R0) is written as FIVE co-rotating k = 1 arms of visibly different length [share of the core, bend in degrees from the rest direction]. Their phasor sum is the same single circle (the rest sand is unchanged), but the chain now reads as nested epicycles winding out from the nucleus. terms() rescales so |sum| = R0 exactly.
// S21 r5 TRUE FOURIER CORE (owner 11/10: 'glued together'): the rest chain is distinct frequencies, k = 1 (the big circle, = R0) then k = -1, 2, 3, each its own phasor turning at k omega with its own phase offset (deg).
// Rest amplitude of a small arm = CORE_A0 + CORE_A1 * (its share of the context): read share for k = 2, 3 (x), write share for k = -1 (y). So the real composition of the context sets how big the arms are; at rest the surface is the (slightly non-round) closed curve they trace.
export const CORE_TERMS = [[1, 0, 0.46, 'r'], [-1, 190, 0.20, 'w'], [2, 350, 0.14, 'r'], [3, 35, 0.11, 'r'], [-2, 210, 0.09, 'w']];   // [k, phase offset deg, share, group]: S21 r5b nested visible arms from the centre (core 0.46 > 0.20 > 0.14 > 0.11 > 0.09; phases searched so the tip is never inside the outer surface curve (no inner loop at rest), then the least lopsided: radius 0.51 to 1.61 R0); the k>0 group scales with the READ share of the context, the k<0 group with the WRITE share; fixed phases, no random
export const REST_FIT = 1.35;
// S21 r8 ONE ORB: arm length = the token count of its layer (crust = newest, mantle, core = oldest; E.layerFrac is set by the orb), arm rotation = the injected token rate of its band (read, think, write alike, damped angular momentum).
// (the S21 r7 text below described the rejected read = radius / write = propulsion split)
//   Bands: CORE (tau 300 s: the session), MANTLE (tau 45 s: minutes), CRUST (tau 3 s: recent seconds). Two nested arms per band, from the nucleus, the second turning the other way.
//   R_b, W_b = exponential averages (tau_b) of the streaming READ / WRITE token rates. Arm length = REACH R0 share (floor + (1 - floor) sat(R_b / Rref_b)): reads make it bigger, nothing else does.
//   Arm angle advances with a damped angular momentum: d omega / dt = (omega* - omega) / TAU_M, omega* = dir gain OMEGA_b (BASE + (1 - BASE) sat(W_b / Wref_b)): no writes = (almost) no turning, a write burst whips the crust, a long write stretch turns the core.
export const BAND_CFG = { core: { tau: 300, Rref: 6, Wref: 6, omega: 0.9 }, mantle: { tau: 45, Rref: 25, Wref: 25, omega: 2.4 }, crust: { tau: 3, Rref: 150, Wref: 150, omega: 7 } };
// S21 r13: every arm turns the SAME way (counter-clockwise about the chain's plane normal = the swirl axis), at its own speed; sizes (the length share) are scaled by that layer's token count, and the arms' sizes x rates ARE the fluid's swirl.
export const ARMS = [['core', 1, 1.0, 0.30, 0], ['core', 1, 1.6, 0.20, 140], ['mantle', 1, 1.0, 0.17, 80], ['mantle', 1, 1.6, 0.13, 220], ['crust', 1, 1.0, 0.12, 20], ['crust', 1, 1.6, 0.08, 300]];   // [band, direction, gain, length share of the reach, start angle deg]
export const BAND_P = { REACH: 1.4, FLOOR: 0.25, BASE: 0.07, TAU_M: 0.6, GMAX: 1.8 };
const sat = (x) => 1 - Math.exp(-Math.max(0, x));
export const DEFAULTS = { restArms: 1, ramp: 0.15, speed: 1.1, aC: 4.95, aM: 0.72, gCore: 1, NR: 60000, NW: 40000, tauShare: 60, tokR: 300, tokW: 200, tokT0: 30, tokMode: 'varied', tokRateR: 4000, tokRateW: 500, latency: 0.4, omegaIdle: 0.8, omegaGain: 0.27, tauAct: 8, actRef: 50, coreDepth: 0.55, tMantle: 0.35, tCrust: 0.10, tone: 0 };   // tone 0 (owner 11/10): NO baseline motion, idle = the calm sphere; only a live action moves the surface (the per-term 'tone' editor field still exists). Old note:   // tone = baseline rotating phasor of every arm (its own c_k e^{ik(theta - ct)}): the epicycles always turn; tone 0 = calm sphere (tests)
export const dispK = (k) => 0.08 * Math.sin(2.399963 * Math.abs(k) + 0.6);   // golden-angle dispersion, |d_k| <= 8%: the pattern never repeats exactly
// TOKEN FORCE: an action carrying N tokens kicks with s(N) = log1p(N / t0) / log1p(1000 / t0)  (t0 = 30; s(1000) = 1, s(10) = 0.08, s(20000) = 1.84): monotonic, saturating (log), more tokens = more voluminous wave.
export const TOK_MIN = 10, TOK_MAX = 20000, TOK_REF = 1000;
export const WAVE_CAL = 0.17;   // the ONE calibration constant: overall wave size, 1 = the (aC, aM) arm amplitudes below give a 1000-token action a clear but not dominant crest (calibrated in waves.test.mjs: peak radius deviation ~ 0.1 R); the model is linear in tokens through it
export const tokScale = (n) => Math.max(0, n) / TOK_REF;   // S21 truth: LINEAR in the action's true token count (no log compression, no per-kind gain); wave amplitude = WAVE_CAL * tokScale
// demo feed token sizes: 'varied' = log-uniform 10..20000; or a fixed size
export const TOK_MODES = ['varied', '10', '100', '1000', '20000'];
export const tokMean = (mode) => (mode === 'varied' ? (TOK_MAX - TOK_MIN) / Math.log(TOK_MAX / TOK_MIN) : +mode || 1000);
export const tokDraw = (mode, u) => (mode === 'varied' ? Math.round(TOK_MIN * Math.pow(TOK_MAX / TOK_MIN, u)) : +mode || 1000);
// ACTION DURATION (demo feed): latency + tokens / stream rate (reads stream fast, writes slowly). The wave forcing, the sand stream and the card all span exactly this interval.
export const tokDur = (kind, n, p = DEFAULTS) => p.latency + n / (kind === 'R' ? p.tokRateR : p.tokRateW);
export const wOf = (k, c) => c * k * (1 + dispK(k));
export const fN = (N) => Math.log1p(Math.max(0, N)) / Math.log1p(200000);                 // log-compressed token count, 0..1
// baseline rotating phasor of every arm (its own c_k e^{ik(theta - ct)}): the epicycles always turn
const TAB_M = 720, TAB_N = 1440, CORE_MOD = 0.3333, TRACE_GAIN = 0.7;   // trace table: samples of the closed curve, direction bins; core term modulation scale
const D2R = Math.PI / 180, BANDS = ['core', 'mantle', 'crust'], SMIN = 0.3, SMAX = 3;
export class WaveEngine {
  constructor(opt = {}) { this.p = { ...DEFAULTS, ...opt }; this.t = 0; this.events = []; this.ar = 0; this.aw = 0; this.hist = []; this.histAcc = 0; this.pen = 1.3; this.corePhase = 0; this.tokEma = 0; this.acc = { R: 0, W: 0 }; this.thr = { R: 1, W: 1 }; this.seed = 12345; this.fired = 0; this.spec = null; this.R0 = null; }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  // CORE SPIN (owner 11/10): the core arm turns at omega_core = omega_idle + gain * log1p(A / actRef), A = smoothed token throughput (tok/s, EMA with time constant tauAct). Busy = faster, idle = decays to omega_idle. The shown chain angle = core phase (no separate pen spin).
  arrival(t = this.t) { let r = 0; for (const e of this.events) { const lat = this.p.latency, d = e.dur || 0; if (t >= e.ta + lat && t < e.ta + d) r += e.tok / Math.max(1e-6, d - lat); } return r; }   // tokens/s arriving now (all streaming actions)
  omegaCore() { return this.p.omegaIdle + this.p.omegaGain * Math.log1p((this.tokEma || 0) / this.p.actRef); }
  reset() { this.corePhase = 0; this.tokEma = 0; this.events = []; this.ar = this.aw = 0; this.hist = []; this.t = 0; this.acc = { R: 0, W: 0 }; }
  push(kind, t = this.t, tok, durOpt) { if (tok == null) tok = tokDraw(this.p.tokMode, this.rnd()); const dur = durOpt != null ? durOpt : tokDur(kind, tok, this.p), e = { kind, ta: t, tok, dur, s: tokScale(tok), uC: 0, uM: 0 }; this.events.push(e); if (kind === 'R') this.ar++; else this.aw++; this.fired++; return e; }
  // S21 r4 DAMPED WAVE PHYSICS. Each mode k (one chain term) is a damped driven oscillator  u'' + gamma_k u' + omega_k^2 u = omega_k^2 F(t),  F = 1 while the action runs (t_a .. t_a + dur), else 0,
  // critically damped: gamma_k = 2 omega_k, omega_k = DAMP_C (1 + DAMP_DK (|k| - 1)) [1/s]. Closed form (pure function of time, so scrubbing is exact), h(tau) = 1 - (1 + w tau) e^{-w tau}:
  //   u(t) = h(t - t_a) - h(t - t_a - dur).  The force starts and stops exactly with the action (truth); the surface responds smoothly (no pop-in at the start) and, after the end, the energy stays in the travelling modes
  //   (every arm keeps turning at k w_core, so the crest keeps travelling) and decays by damping alone: k = 1 is down to 6 % after 1.5 s, k = 8 (the sharp crest detail) after 0.5 s. No fade curve, no snap.
  uOf(e, t = this.t, k = 1) { const D = e.dur || 0, w = DAMP_C * (1 + DAMP_DK * (Math.abs(k) - 1)), h = (tau) => (tau <= 0 ? 0 : 1 - (1 + w * tau) * Math.exp(-w * tau)), u = h(t - e.ta) - h(t - e.ta - D); return [u, u]; }
  setTime(t) { this.t = t; for (const e of this.events) { const u = this.uOf(e, t); e.uC = u[0]; e.uM = u[1]; } }
  step(dt) {
    const p = this.p, ds = Math.exp(-dt / p.tauShare); this.tokEma = (this.tokEma || 0) + (this.arrival() - (this.tokEma || 0)) * (1 - Math.exp(-dt / p.tauAct)); if (!this.freeze) this.corePhase = (this.corePhase || 0) + this.omegaCore() * dt; this.t += dt;
    for (const e of this.events) { const u = this.uOf(e, this.t); e.uC = u[0]; e.uM = u[1]; }
    this.events = this.events.filter((e) => e.ta + (e.dur || 0) > this.t || e.uC + e.uM > 2e-3); this.ar *= ds; this.aw *= ds;
    if (this.p.restArms && this.p.series !== 0) this.bandStep(dt);
    this.pen = 0;   // S21 r5: no crest tracking: the tip is the chain at its own time, z = sum c_k e^{i k w t}, so it rides the surface curve and every joint turns at k w
  }
  busy(t = this.t) { return this.events.some((e) => t < e.ta + (e.dur || 0)); }
  // discrete action events from the traffic pattern: token rates -> action rates
  traffic(dt, pat, readRate, writeRate) {
    if (pat === 'idle') return; const s = this.t; let m = 1, mw = 1;
    if (this.busy(s)) { for (const k of ['R', 'W']) this.acc[k] = Math.min(this.acc[k], this.thr[k]); return; }   // one agent, one call at a time: the next action can start only when the current one has finished (no queue builds up)
    if (pat === 'bursty') { const g = Math.max(0, Math.sin(s * 0.09) * Math.sin(s * 0.23 + 1)); m = 0.1 + 2.4 * g * g; mw = 0.1 + 2.4 * Math.max(0, Math.sin(s * 0.11 + 2) * Math.sin(s * 0.19)) ** 2; }
    else if (pat === 'alternating') { const a = 0.5 + 0.5 * Math.sin((2 * Math.PI * s) / 90); m = 0.1 + 1.9 * a; mw = 0.1 + 1.9 * (1 - a); }
    for (const [k, rate] of [['R', readRate * m / tokMean(this.p.tokMode)], ['W', writeRate * mw / tokMean(this.p.tokMode)]]) {
      this.acc[k] += rate * dt; if (this.acc[k] >= this.thr[k]) { this.acc[k] -= this.thr[k]; this.thr[k] = 0.5 + this.rnd(); this.push(k); }
    }
  }
  // layer depths: core reaches rc (depends on resident tokens, log-compressed, equal to coreDepth at N = 1e5), mantle to rc + tm, crust to R
  depths() { const p = this.p, f0 = fN(1e5), rc = Math.max(0.05, p.coreDepth * (1 + 0.5 * p.gCore * (fN(p.NR + p.NW) - f0))); return { rc, rm: rc + p.tMantle, R: rc + p.tMantle + p.tCrust }; }
  rho0() { return this.R0 != null ? this.R0 : this.depths().R; }   // normalising radius: the default chain's length (editor: fixed when editing starts)
  psi() { const p = this.p, v = Math.atan2(p.NW, p.NR); return Math.min(1.1, Math.max(0.45, v)); }   // rest direction in the (read, write) plane = the resident read/write balance, clamped so both channels show
  // ---- the editable term list ----
  defaultSpec() { const p = this.p, d = this.depths(), ph = this.psi() / D2R, mk = (band, k, rho) => ({ band, k, rho, ph, wm: 1, wr: 1, ww: 1, amp: band === 'core' ? 0 : p.tone, on: true });
    const tot = Math.max(1, p.NR + p.NW), rs = p.NR / tot, grp = (w) => 0.5 + (w === 'r' ? rs : 1 - rs);
    if (p.restArms) return [...CORE_TERMS.map(([k, off, sh, w]) => ({ band: 'core', k, rho: sh * grp(w), ph: ph + off, wm: 1, wr: 1, ww: 1, amp: 0, on: true })), ...MANTLE_K.map((k) => ({ band: 'mantle', k, rho: 0.02, ph, wm: 1, wr: 1, ww: 1, amp: 0, on: false })), ...CRUST_K.map((k) => ({ band: 'crust', k, rho: 0.02, ph, wm: 1, wr: 1, ww: 1, amp: 0, on: false }))];   // S21 r6 DRIVER chain: five nested core arms; mantle / crust arms exist for the editor but are off
    return [...CORE_TERMS.map(([k, off, sh, w]) => ({ ...mk('core', k, d.rc * (k === 1 ? (p.restArms ? sh : 1) : p.restArms ? sh : 0) * (p.restArms ? grp(w) : 1)), ph: ph + off })), ...MANTLE_K.map((k) => mk('mantle', k, p.tMantle / MANTLE_K.length)), ...CRUST_K.map((k) => mk('crust', k, p.tCrust / CRUST_K.length))]; }
  startEdit() { if (!this.spec) { this.spec = this.defaultSpec(); this.R0 = this.spec.reduce((s, q) => s + q.rho, 0); } return this.spec; }
  stopEdit() { this.spec = null; this.R0 = null; }
  addTerm(band, k) { this.startEdit(); const last = this.spec.filter((q) => q.band === band).pop(), ref = last || this.spec[0], q = { band, k: k ?? (band === 'core' ? 0 : band === 'mantle' ? 2 : 5), rho: band === 'crust' ? 0.02 : band === 'mantle' ? 0.05 : 0.1, ph: ref.ph, wm: 1, wr: 1, ww: 1, amp: 0, on: true };
    const at = this.spec.reduce((a, s, i) => (BANDS.indexOf(s.band) <= BANDS.indexOf(band) ? i + 1 : a), 0); this.spec.splice(at, 0, q); return q; }
  exportChain() { const s = this.spec || this.defaultSpec(), bud = { core: 0, mantle: 0, crust: 0 }; for (const q of s) if (q.on) bud[q.band] += q.rho;
    return { v: 1, R0: this.spec ? this.R0 : this.depths().R, budgets: bud, terms: s.map((q) => ({ layer: q.band, k: q.k, radius: q.rho, phaseDeg: q.ph, speed: q.wm, read: q.wr, write: q.ww, tone: q.amp, on: !!q.on })) }; }
  importChain(o) { if (!o || !Array.isArray(o.terms) || !o.terms.length) throw new Error('no terms'); const num = (v, d) => (v === undefined ? d : v), out = [];
    for (const t of o.terms) { if (!BANDS.includes(t.layer)) throw new Error('bad layer ' + t.layer); const q = { band: t.layer, k: +t.k, rho: +t.radius, ph: +t.phaseDeg, wm: +num(t.speed, 1), wr: +num(t.read, 1), ww: +num(t.write, 1), amp: +num(t.tone, 0), on: t.on !== false };
      for (const f of ['k', 'rho', 'ph', 'wm', 'wr', 'ww', 'amp']) if (!Number.isFinite(q[f])) throw new Error('bad ' + f); out.push(q); }
    this.spec = out; this.R0 = Number.isFinite(+o.R0) && +o.R0 > 0 ? +o.R0 : out.reduce((s, q) => s + (q.on ? q.rho : 0), 0); return out; }
  // ---- TRUE FOURIER EPICYCLES (owner 11/10) ----
  // Term k is its OWN phasor c_k(t) = e^{i ph_k} rho_k (base_k + x_k + i y_k): x_k driven by that term's READ inputs, y_k by its WRITE inputs (token-scaled, durations, decay as always).
  // base_k is the rest size: only CORE terms have one (R0 split by rho), mantle / crust start at 0 and grow with activity. Its arm vector at chain angle theta is  c_k e^{i k (theta + Phi_k)}  with Phi_k = g_k * corePhase:
  // every circle rotates fully at its own rate k g_k omega with its own phase; nothing forces a common angle. Arms are tip to tail (core from the nucleus, mantle from the core tip, crust from the mantle tip).
  // The orb SURFACE is the closed curve the chain tip traces over a full revolution theta = 0..2pi, z(theta) = sum_k c_k e^{i k (theta + Phi_k)} = a Fourier series; surface radius in direction alpha is |z| where arg z = alpha (traceTab).
  // terms(): core first, then mantle, then crust. dR[0] / dW[0] = the read / write input (amplitude, cascade state, token force folded in); dR[1] = dW[1] = 0 (kept for readers)
  // S21 r6: the chain is a DRIVER (dots-orb pushes the dots with its moving joints; the orb itself is a round ball). Arm j has rest length rho_j f idle(context) and grows with the actions in flight:
  //   read: x += f (1 - idle) sat(tokens) u(t, k), write: y += the same along y, u = the critically damped response (force while the action runs, damped decay after). f = R0 / sum rho: full activity reaches the ball edge.
  idleFrac() { const c = this.p.NR + this.p.NW; return 0.13 + 0.13 * Math.min(1, c / 150000); }
  // ---- the band state: R_b / W_b energies, arm angles and angular velocities ----
  bandState() { return this._bs || (this._bs = { R: { core: 0, mantle: 0, crust: 0 }, W: { core: 0, mantle: 0, crust: 0 }, th: ARMS.map((a) => a[4] * D2R), om: ARMS.map(() => 0), t: this.t }); }
  rateOf(kind, t = this.t) { let r = 0; for (const e of this.events) { const d = e.dur || 0; if (e.kind === kind && t >= e.ta && t < e.ta + d) r += e.tok / Math.max(1e-6, d); } return r; }
  bandStep(dt) {   // called once per step: energies, momentum, angles
    const B = this.bandState(), rr = 0, ww = this.rateOf('W') + this.rateOf('T'), dir = this.p.speed < 0 ? -1 : 1;
    for (const b of Object.keys(BAND_CFG)) { const a = 1 - Math.exp(-dt / BAND_CFG[b].tau); B.R[b] += (rr - B.R[b]) * a; B.W[b] += (ww - B.W[b]) * a; }
    const am = 1 - Math.exp(-dt / BAND_P.TAU_M); ARMS.forEach(([b, d, g], i) => { const tgt = dir * d * g * BAND_CFG[b].omega * (BAND_P.BASE + (1 - BAND_P.BASE) * sat(B.W[b] / BAND_CFG[b].Wref)); if (this.extOm) B.om[i] = this.extOm[i]; else B.om[i] += (tgt - B.om[i]) * am; B.th[i] += B.om[i] * dt; });   // S22: with the fluid core the arms turn at the rate the orb's layer paddles really give the fluid (one source)
    B.t = this.t;
  }
  termsBands() {   // one orb: arm length = that layer's token count (set by the orb: E.layerFrac), rotation = the injected token rate in the band (reads, thinking and writes alike)
    const B = this.bandState(), ctx = this.p.NR + this.p.NW > 0 ? 1 : 0, R0 = this.rho0(), out = [], lf = this.layerFrac || { core: 0.7, mantle: 0.25, crust: 0.05 }, mx = Math.max(lf.core, lf.mantle, lf.crust, 1e-9);
    ARMS.forEach(([b, d, g, share], i) => { const len = BAND_P.REACH * R0 * share * (this.layerTok && this.layerTok.ref > 0 ? Math.min(BAND_P.GMAX, 0.15 + 0.85 * Math.sqrt(this.layerTok[b] / this.layerTok.ref)) : ctx * BAND_P.FLOOR + (1 - BAND_P.FLOOR * ctx) * Math.sqrt(lf[b] / mx));   // S22: ABSOLUTE token count of the layer (sqrt, against the core's count at load): a read that fills the crust grows the crust arms and nothing else shrinks
      out.push({ band: b, k: d * Math.round(g * (b === 'core' ? 1 : b === 'mantle' ? 2 : 4)), rate: B.om[i], w: B.om[i], rho: len, dR: [0, 0], dW: [0, 0], psi: B.th[i], wr: 1, ww: 1, amp: 0, base: 1, Phi: 0, idx: i, tint: 'R' }); });
    return out;
  }
  termsDriver() {
    const p = this.p, S = this.spec || this.defaultSpec(), dir = p.speed < 0 ? -1 : 1, wc = this.omegaCore(), on = S.filter((s) => s.on), tot = on.reduce((a, s) => a + s.rho, 0) || 1, f = 1.4 * this.rho0() / tot, idle = this.idleFrac(), out = [];
    for (const s of on) {
      const q = { band: s.band, k: s.k, rate: dir * s.wm * wc, w: s.k * dir * s.wm * wc, rho: s.rho, dR: [0, 0], dW: [0, 0], psi: s.ph * D2R, wr: s.wr, ww: s.ww, amp: s.amp, base: f * idle, Phi: dir * s.wm * (this.corePhase || 0), idx: S.indexOf(s) };
      for (const e of this.events) { const u = this.uOf(e, this.t, q.k)[0], c = f * (1 - idle) * Math.min(1, Math.log1p(e.tok / 30) / Math.log1p(1000 / 30)) * u, t = e.kind === 'R' ? q.dR : q.dW; t[0] += c; }
      q.dR[0] = Math.min(q.dR[0], f * (1 - idle)); q.dW[0] = Math.min(q.dW[0], f * (1 - idle)); out.push(q);
    }
    return out;
  }
  terms() {
    if (this.p.restArms) return this.p.series === 0 ? this.termsDriver() : this.termsBands();
    const p = this.p, S = this.spec || this.defaultSpec(), dir = p.speed < 0 ? -1 : 1, wc = this.omegaCore(), on = S.filter((s) => s.on), coreSum = on.reduce((a, s) => a + (s.band === 'core' && s.k === 1 ? s.rho : 0), 0), out = [];
    const cores = on.filter((s) => s.band === 'core'); let coreVec = 0; for (let i = 0; i < 72; i++) { const th = 2 * Math.PI * (i + 0.5) / 72; let x = 0, y = 0; for (const s of cores) { x += s.rho * Math.cos(s.ph * D2R + s.k * th); y += s.rho * Math.sin(s.ph * D2R + s.k * th); } coreVec += Math.hypot(x, y) / 72; } const f = coreSum > 0 && coreVec > 1e-9 ? this.rho0() / (coreVec * (cores.length > 1 && cores.some((q) => q.k !== 1 && q.rho > 0) ? REST_FIT : 1)) : 0;   // REST_FIT: with distinct frequencies the traced curve reaches 1.6x its mean radius; dividing by 1.35 keeps the whole curve inside the stage (max about 1.2 R0, mean about 0.75 R0)   // S21 r3: the core arms are bent (CORE_SPLIT), so the rest radius is the length of their phasor SUM, not of their scalar sum   // core rest amplitude of term j = rho_j f (the core terms share R0)
    // S21 DIRECTION TRUTH: every term's phase Phi_k = (1 + d_k) corePhase / k, so e^{ik Phi_k} = e^{i (1+d_k) corePhase}: the whole traced curve (tip AND wave crests) turns the SAME way at omega_core (+-8 % dispersion). The old Phi_k = speed t made the crests drift the OPPOSITE way to the tip.
    // (old note) rotation: CORE terms turn with the core phase (omega_core, from activity); mantle / crust terms turn at their own rate s_k = speed (1 + d_k) wm (rad/s), so each circle k sweeps k s_k rad/s and the lobes drift against the core at s_k - omega_core
    for (const s of S) { if (!s.on) continue; const band = s.band, rate = dir * s.wm * wc, q = { band, k: s.k, rate, w: s.k * rate, rho: s.rho, dR: [0, 0], dW: [0, 0], psi: s.ph * D2R, wr: s.wr, ww: s.ww, amp: s.amp, base: band === 'core' ? f * (s.k === 1 ? 1 : 1) : 0, Phi: dir * s.wm * (this.corePhase || 0), idx: S.indexOf(s) };
      const A = TRACE_GAIN * (band === 'crust' ? p.aC : band === 'mantle' ? p.aM : CORE_MOD * p.aM), key = band === 'mantle' ? 1 : 0;   // core breathes with the fast (crust) cascade stage: it only decays once the action ends
      for (const e of this.events) { const u = this.uOf(e, this.t, q.k)[key], c = A * WAVE_CAL * u * (e.s == null ? 1 : e.s), t = e.kind === 'R' ? q.dR : q.dW; t[0] += c; }
      out.push(q); }
    return out;
  }
  // the read / write input of a term (x, y), weighted
  xy(q, which = 'RW') { return [which.includes('R') ? q.wr * (q.dR[0] + q.amp) : 0, which.includes('W') ? q.ww * (q.dW[0] + q.amp) : 0]; }
  // unit-rho phasor m_k = base + x + i y (so c_k = rho e^{i ph} m_k); the arm at chain angle theta is rho m e^{i (ph + k (theta + Phi))}
  arm(q, theta, which = 'RW') { return this.xy(q, which); }   // [x_k, y_k]: the read / write input of the term (no theta dependence any more: the rotation is in armVec)
  armVec(q, theta, which = 'RW') { const [x, y] = this.xy(q, which), mr = q.base + x, mi = y, b = q.psi + q.k * (theta + q.Phi), c = Math.cos(b), s = Math.sin(b); return { dx: q.rho * (mr * c - mi * s), dy: q.rho * (mr * s + mi * c), mr, mi, beta: b, x, y }; }
  // chain joints at chain angle theta: [{band,k,idx,rho,psi,beta,ox,oy,mx,my,cx,cy,r,x,y,ang}] in the (read, write) plane; ang = absolute arm angle = arg(c_k) + k (theta + Phi_k)
  chain(theta, T = this.terms()) { let x = 0, y = 0; return T.map((q) => { const a = this.armVec(q, theta), j = { band: q.band, k: q.k, idx: q.idx, rho: q.rho, psi: q.psi, beta: q.k * (theta + q.Phi), ox: a.x, oy: a.y, mx: a.mr, my: a.mi, ang: Math.atan2(a.dy, a.dx), cx: x, cy: y, r: Math.hypot(a.dx, a.dy), tint: q.tint, x: x + a.dx, y: y + a.dy }; x += a.dx; y += a.dy; return j; }); }
  tip(theta, T = this.terms(), which = 'RW') { let x = 0, y = 0; for (const q of T) { const a = this.armVec(q, theta, which); x += a.dx; y += a.dy; } return [x, y]; }
  // the traced curve as a polar table: tab[i] = outer radius of the closed curve z(theta) in direction alpha_i = -pi + 2pi i / M. Cached on the term list (one build per frame per variant).
  traceTab(T, which = 'RW') {
    const c = T._tab || (T._tab = {}); if (c[which]) return c[which]; const M = TAB_M, N = TAB_N, tab = new Float64Array(M).fill(NaN), TP = 2 * Math.PI, zs = [];
    for (let i = 0; i <= N; i++) zs.push(this.tip(TP * i / N, T, which));
    let prevA = Math.atan2(zs[0][1], zs[0][0]), un = prevA, pr = Math.hypot(zs[0][0], zs[0][1]); const A = [un], Rr = [pr];
    for (let i = 1; i <= N; i++) { const a = Math.atan2(zs[i][1], zs[i][0]); let d = a - prevA; d = Math.atan2(Math.sin(d), Math.cos(d)); un += d; prevA = a; A.push(un); Rr.push(Math.hypot(zs[i][0], zs[i][1])); }
    for (let i = 0; i < N; i++) { let a0 = A[i], a1 = A[i + 1], r0 = Rr[i], r1 = Rr[i + 1]; if (a1 < a0) { [a0, a1] = [a1, a0]; [r0, r1] = [r1, r0]; } const da = a1 - a0; if (da > 1) continue;
      const g0 = Math.ceil((a0 + Math.PI) / TP * M - 1e-9), g1 = Math.floor((a1 + Math.PI) / TP * M + 1e-9);
      for (let g = g0; g <= g1; g++) { const a = g * TP / M - Math.PI, r = da > 1e-12 ? r0 + (r1 - r0) * (a - a0) / da : Math.max(r0, r1), j = ((g % M) + M) % M; if (!(tab[j] >= r)) tab[j] = r; } }
    for (let i = 0; i < M; i++) if (Number.isNaN(tab[i])) { let l = 1, h = 1; while (Number.isNaN(tab[(i - l + M) % M]) && l < M) l++; while (Number.isNaN(tab[(i + h) % M]) && h < M) h++; const a = tab[(i - l + M) % M], b = tab[(i + h) % M], r = Number.isNaN(a) ? b : Number.isNaN(b) ? a : (a * h + b * l) / (l + h); tab[i] = Number.isNaN(r) ? 0 : r; }
    return (c[which] = tab);
  }
  // surface radius in chain-plane direction alpha (any angle): the closed curve the chain traces, by direction. rest = exactly the core circle.
  radiusAt(alpha, T = this.terms(), which = 'RW') { const tab = this.traceTab(T, which), M = TAB_M, u = (((alpha + Math.PI) / (2 * Math.PI)) % 1 + 1) % 1 * M, i = Math.floor(u), f = u - i, a = tab[i % M], b = tab[(i + 1) % M]; return a === b ? a : a * (1 - f) + b * f; }
  radius(alpha, T = this.terms()) { return this.radiusAt(alpha, T, 'RW'); }
  radiusR(alpha, T = this.terms()) { return this.radiusAt(alpha, T, 'R'); }   // the BLUE sand's radius: the traced curve with only the read (x) inputs
  radiusW(alpha, T = this.terms()) { return this.radiusAt(alpha, T, 'W'); }   // the RED sand's radius: the traced curve with only the write (y) inputs
  restRadius(T = this.terms()) { return Math.hypot(...this.tip(0, T, '')); }
  // the chain cut after a term group (core | mantle | crust): its traced curve shows what that group's cycles add to the orb. Cached on T so repeated radius calls share one table.
  upTo(T, band) { const c = T._up || (T._up = {}), n = BANDS.indexOf(band); return c[band] || (c[band] = T.filter((q) => BANDS.indexOf(q.band) <= n)); }
  cmag(q) { const [x, y] = this.xy(q), mr = q.base + x; return q.rho * Math.hypot(mr, y); }   // |c_k|: the size of this term's phasor
  // direction (chain-plane angle) of the chain tip when evaluated at chain angle theta
  tipDir(theta, T = this.terms()) { const z = this.tip(theta, T); return Math.atan2(z[1], z[0]); }
  // S21 r2 THE TIP IS THE CREST: the chain angle theta* whose tip is the farthest point of the traced curve (the crest of the bulge). A read stretches every arm along the rest direction, so theta* = 0 (all arms line up); a write swings the arms, and the farthest point moves to the theta* where the swung arms line up again (first order in the swing). At rest every theta ties and theta* = 0. Hysteresis: keep the previous crest while it is within 1.5 % of the best (no jumping between equal lobes).
  crestPen(T = this.terms(), prev = 0) {
    if (!this.events.some((e) => e.uC + e.uM > 1e-9)) return 0;   // nothing moving: every theta ties (calm sphere)
    const N = 180, TP = 2 * Math.PI, rr = (th) => { const z = this.tip(th, T); return z[0] * z[0] + z[1] * z[1]; }; let bi = 0, br = -1; const r0 = rr(0);
    for (let i = 0; i < N; i++) { const r = rr(TP * i / N); if (r > br) { br = r; bi = i; } }
    if (r0 >= br * 0.998) return 0;   // (squared radii: 0.998 ~ 0.1 % in radius) the tie / read case
    const refine = (c) => { let lo = c - TP / N, hi = c + TP / N; for (let k = 0; k < 30; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (rr(m1) > rr(m2)) hi = m2; else lo = m1; } return (lo + hi) / 2; };
    const best = refine(TP * bi / N), pv = refine(prev);
    return rr(pv) >= rr(best) * 0.97 ? pv : best; }
  // S21 TIP ON THE SAND: the sand surface in a direction is the OUTER envelope of the traced curve. When the curve loops over itself (a big action) the tip at chain angle theta can sit on the inner loop, inside the sand.
  // outerPen(theta) returns the chain angle theta* whose tip points the same way as the tip at theta but lies on the outer envelope (theta itself when it is already on the surface within 1e-4 R0).
  outerPen(theta, T = this.terms()) { const z0 = this.tip(theta, T), a0 = Math.atan2(z0[1], z0[0]), rs = this.radiusAt(a0, T), r0 = Math.hypot(z0[0], z0[1]); if (!(rs - r0 > 1e-4 * this.rho0())) return theta;
    const gx = rs * Math.cos(a0), gy = rs * Math.sin(a0), N = 1440, TP = 2 * Math.PI, d2 = (th) => { const z = this.tip(th, T); return (z[0] - gx) ** 2 + (z[1] - gy) ** 2; }; let bi = 0, bd = Infinity;
    for (let i = 0; i < N; i++) { const d = d2(TP * i / N); if (d < bd) { bd = d; bi = i; } }
    let lo = TP * (bi - 1) / N, hi = TP * (bi + 1) / N; for (let k = 0; k < 40; k++) { const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3; if (d2(m1) < d2(m2)) hi = m2; else lo = m1; } const th = (lo + hi) / 2; return d2(th) < d2(theta) ? ((th % TP) + TP) % TP : theta; }
  // radius / R0 at n directions 0..pi, clamped (combined chain; kept for the profile and tests)
  surface(n = 128) { const T = this.terms(), r0 = this.rho0(), a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = Math.min(SMAX, Math.max(SMIN, this.radius(Math.PI * i / (n - 1), T) / r0)); return a; }
  // the two sands: ratio r_read / R0 and r_write / R0 at n directions 0..pi (this is what the GL shader scales blue / red grains by)
  surfaces(n = 96) { const T = this.terms(), r0 = this.rho0(), R = new Float32Array(n), W = new Float32Array(n); for (let i = 0; i < n; i++) { const th = Math.PI * i / (n - 1); R[i] = Math.min(SMAX, Math.max(SMIN, this.radiusR(th, T) / r0)); W[i] = Math.min(SMAX, Math.max(SMIN, this.radiusW(th, T) / r0)); } return { R, W }; }
  // 2-D sand table over the sphere in the CHAIN frame (axis ax, in-plane unit U, V = ax x U): table[ia * NP + ip], ia = azimuth phi 0..2pi (NA samples, wraps), ip = polar angle 0..pi (NP samples).
  // Direction d = cos(th) ax + sin(th)(cos(phi) U + sin(phi) V). The chain lives in the (ax, U) plane and is evaluated at its TRUE signed angle: alpha = atan2(d.U, d.ax) in (-pi, pi]. So phi = 0 is the chain at +th, phi = pi the chain at -th (no fold, no mirror).
  // Off-plane directions take the value at their projected in-plane angle alpha, blended toward rest (1) by w = |projection onto the plane| = hypot(d.ax, d.U) (1 in the plane, 0 at +-V).
  surfaces2(NA = 128, NP = 96) {
    const T = this.terms(), r0 = this.rho0(), K = NP - 1, cl = (x) => Math.min(SMAX, Math.max(SMIN, x / r0)), lr = new Float32Array(2 * K + 1), lw = new Float32Array(2 * K + 1);   // alpha grid k*pi/K, k = -K..K
    for (let k = -K; k <= K; k++) { const a = Math.PI * k / K; lr[k + K] = cl(this.radiusR(a, T)); lw[k + K] = cl(this.radiusW(a, T)); }
    const at = (tb, a) => { const u = (a / Math.PI) * K + K, i = Math.max(0, Math.min(2 * K - 1, Math.floor(u))), f = u - i; return tb[i] * (1 - f) + tb[i + 1] * f; };
    const R = new Float32Array(NA * NP), W = new Float32Array(NA * NP);
    for (let ia = 0; ia < NA; ia++) { const cp = Math.cos(2 * Math.PI * ia / NA); for (let ip = 0; ip < NP; ip++) { const th = Math.PI * ip / K, c = Math.cos(th), a = Math.sin(th) * cp, al = Math.atan2(a, c), w = Math.hypot(c, a), j = ia * NP + ip; R[j] = 1 + (at(lr, al) - 1) * w; W[j] = 1 + (at(lw, al) - 1) * w; } }
    return { R, W, NA, NP };
  }
  sample() { const z = this.tip(this.pen); this.hist.push({ t: this.t, x: z[0], y: z[1] }); while (this.hist.length > 900) this.hist.shift(); return z; }
  advance(dt, sampleEvery = 1 / 30) { this.step(dt); this.histAcc += dt; if (this.histAcc >= sampleEvery) { this.histAcc = 0; this.sample(); } }
  // active waves: events still moving the surface
  activeWaves() { return this.events.filter((e) => e.uC + e.uM > 0.02).length; }
}
// the chain's own frame: the travel axis (the pole every wave runs away from) is set ONLY by the chain's orientation (yaw about orb y, pitch up from the xz plane). Pitch 70, yaw 0 is the old default axis (0, sin 70, cos 70).
export const axisOf = (yawDeg, pitchDeg) => { const y = yawDeg * D2R, p = pitchDeg * D2R; return [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)]; };
export const frameOf = (ax) => ({ yaw: Math.atan2(ax[0], ax[2]) / D2R, pitch: Math.asin(Math.max(-1, Math.min(1, ax[1]))) / D2R });
// in-plane unit vector of the chain frame (the orb's x axis made perpendicular to the travel axis); the chain plane = span(ax, U)
export const uOf = (ax) => { const ref = Math.abs(ax[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], d = ref[0] * ax[0] + ref[1] * ax[1] + ref[2] * ax[2], u = ref.map((x, i) => x - d * ax[i]), l = Math.hypot(...u); return u.map((x) => x / l); };
// the 2-D table sampled exactly as the shader does (bilinear in azimuth x polar, azimuth wraps)
export const fieldAt2 = (S, ax, U, d) => {
  const V = [ax[1] * U[2] - ax[2] * U[1], ax[2] * U[0] - ax[0] * U[2], ax[0] * U[1] - ax[1] * U[0]], dot = (a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2], c = Math.max(-1, Math.min(1, dot(ax))), th = Math.acos(c), ph = (Math.atan2(dot(V), dot(U)) + 2 * Math.PI) % (2 * Math.PI);
  const { NA, NP } = S, ua = ph / (2 * Math.PI) * NA, up = th / Math.PI * (NP - 1), ia = Math.floor(ua) % NA, ib = (ia + 1) % NA, fa = ua - Math.floor(ua), ip = Math.min(Math.floor(up), NP - 2), fp = up - ip, g = (T) => (T[ia * NP + ip] * (1 - fp) + T[ia * NP + ip + 1] * fp) * (1 - fa) + (T[ib * NP + ip] * (1 - fp) + T[ib * NP + ip + 1] * fp) * fa;
  return [g(S.R), g(S.W)];
};
// (legacy 1-D polar table; a surface of revolution: left = mirror of right) the displacement of a unit direction d (orb space) for the blue and red grains: the tables are functions of the polar angle from the chain's axis only
export const fieldAt = (S, ax, d) => { const th = Math.acos(Math.max(-1, Math.min(1, d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]))), u = th / Math.PI * (S.R.length - 1), i = Math.min(Math.floor(u), S.R.length - 2), f = u - i; return [S.R[i] * (1 - f) + S.R[i + 1] * f, S.W[i] * (1 - f) + S.W[i + 1] * f]; };
