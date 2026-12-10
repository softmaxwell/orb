// lab11/waves.js: the truth model of the orb v2. Pure, no DOM, no GL.  (equations are in README.md, "Truth model")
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
import { deepClone } from './snapshot.js';   // exact-seek snapshot / restore (timeline ?sync=1; see WaveEngine.snapshot)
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
// S29 EPIPUSH (owner 11-20: "it doesn't feel like the fourier epicycles are pushing the waves. when a big write happens, the write axis of the end circle scales up massively causing a big movement, that is how it should be."): ?epipush=1 makes the EVENTS scale the arms.
//   The live chain (termsBands) had NO event input (dR / dW were always 0: the arm lengths follow the layers' token counts, the angles the fluid's swirl); termsDriver's phasor law (term k = rho_k (base + x + i y), x = READ input, y = WRITE input, f sat(tokens) u) was only reachable with series: 0.
//   With p.epi set, termsBands scales every arm by m = 1 + sum over the live events of  G Gkind w_i s(N)^tokp u(e, t, k_i),  s(N) = the token force of waves.js:31 WITHOUT the 1000-token cap (s(400) .75, s(1000) 1, s(4000) 1.39, s(20000) 1.84), u = the critically damped response of uOf at twice the engine's rate (p.epi.rate 2: up within ~.5 s, held while the action runs, gone ~.5 s after it ends: a 0.5 s burst of 20000 tokens already reaches .45 R, at the engine's own rate 1 only .22 R),
//   w_i = 1 - taper (1 - i / (n - 1)) (taper 0 = every circle the same: the whole chain scales and the tip's radius is exactly m x its rest radius for ANY arm angles; 1 = the scale grows linearly from none at the core arm to the full value at the END circle: the tip then moves with the geometry too, a little), Gkind = gr (reads) / gw (writes / thinking), default 1.
//   The circle's SIZE grows (|c_k| = rho_i m); the swing of the phasor (p.epi.swing = 1: writes use the y axis, c_k = rho (1 + x + i y), the engine's own phasor law) is OFF: in the live chain the arm planes are tilted, a swing of 55 deg about each arm's own normal changes the tip's length by +-35 % depending on the arm angles (measured: ratio 1.1 .. 2.5 at |m| 1.7), so the plunger would fire on the geometry, not on the event.
//   S16b (owner 11-20, "a big movement"): (endw / endr) the END circle (the last arm) scales (1 + endw) times more than the others for a write (EPI.endw 2: x3 of the common growth) and (1 + endr) times more for a read (EPI.endr 1: x2: a read does not turn it, so its extra growth only adds a little geometry), so it is the circle that grows massively; (swing) its angular rate is tied to its growth, omega_end = omega_fluid (1 + swing c) with c = the common growth of the live events (EPI.swing 2.5: a growing end circle turns 2.5-3.5 x faster, so the tip travels round the enlarged circle while the write runs; a read does not spin the fluid, so a read grows the circle without turning it); (phasor) = the engine's own swing of the phasor (writes use the y axis), the former option 'swing'.
//   Nothing else changes: p.epi unset = the old arithmetic, bit for bit.
// S31 CHAIN (owner 12-01: "the writes dont seem to be affecting the axis on the inner circles the same as it does on the outer circles; the reads might not be perfectly accurate"). Diagnosis (workbench/shots/s31-chain/PROGRESS.md): the END arm grew (1 + endw) = 5 x as much as the five inner arms (a 4k write: end 2.39 x, inner 1.28 x), and the response u was a critically damped rate-2 bump (quadratic onset, a 0.6 s floor on dur, overshoot, peak while the action still runs), so the inner circles looked still and the window did not follow dur_s.
//   inner = the share of the END circle's write boost (endw) every inner circle gets (1 + endw inner; 4k write: inner 1.84 x vs end 2.39 x; 0 = the S29 law). innerR the same for reads (0: the inner read growth was already 71 % of the end's).
//   attack > 0 = the S31 response law: u = (1 - nu) F + nu S; F = fast pulse (rise AND fall tau = attack s, so the window of the response is the event's own [ta, ta + dur_s] +- attack, onset in the first frame, real dur_s, no floor), S = the band's slow MEMORY of the same pulse (rise tauS s, fall tauMem[band] s: core holds longest). attack 0 = the S29 critically damped law (rate, durmin).
export const EPI_TAIL = 1e-4;
export const EPI = { gain: 0.17, gr: 2.35, gw: 1.0, tokp: 1.5, rate: 2, taper: 0, phasor: 1, endr: 1, endw: 4, swing: 2.5, durmin: 0.6, inner: 0.5, innerR: 0, attack: 0.04, nu: 0.3, tauS: 0.25 };
// S31: the response of an arm of `band` to an event (ta, dur) at time t: the fast pulse F plus the band's slow memory S (see EPI); pure function of time
const pulse = (tau, D, tr, tf) => (tau < D ? 1 - Math.exp(-tau / tr) : (1 - Math.exp(-D / tr)) * Math.exp(-(tau - D) / tf));   // hoisted (no closure per call)
const ES = { r: 0, w: 0 };   // epiSum's shared result: every caller reads r / w at once
// S42 MEMORY LADDER (owner 12-02: "do they work on a log time scale as designed where the inner cycle (core) is logged over time, lots more history vs the end cycle which is just the most recent work"; data: workbench/LADDER-ANALYSIS.md).
//   ONE parameter: the six circles' memory time constants in seconds, ordered END -> CORE (ladder[0] = the end circle = arm 5, ladder[5] = the core = arm 0); the last rung may be 'session'.
//   Defaults per source: work traces 5 s, 30 s, 2 min, 10 min, 1 h, session; game traces (action-sized, ?trace=game-...) 1 s, 5 s, 30 s, 3 min, 10 min, session. ?ladder=5,30,120,600,3600,session overrides (ladderOf).
//   Each arm's scale = the token energy s(N)^tokp of the events convolved with ITS OWN response:
//     end (rung 0): the event itself: the S31 law below (fast pulse, onset in the first frame, window = dur_s) whose slow part falls with ladder[0];
//     rungs 1-4: a unit-gain first-order low-pass of the event's box (rise AND fall = tau): one call barely moves it, sustained work fills it in ~tau and it remembers it ~tau;
//     session (rung 5, the core): the cumulative MEAN over the elapsed session, window max(elapsed, ladder[4]) (a time constant that grows with the session, floored at the previous rung so a fresh session never spikes). It never forgets.
//   The surface PUSH keeps its own fixed response (band 'push' / legacy 'crust': the S31 law with PUSH_MEM = .6 s), independent of the ladder: chain = WHERE, tokens = HOW MUCH (D-ORB-1202d), so the push magnitude did not change.
export const LADDERS = { work: [5, 30, 120, 600, 3600, Infinity], game: [1, 5, 30, 180, 600, Infinity] };
export const PUSH_MEM = 0.6;
export function parseLadder(v) { if (Array.isArray(v)) v = v.join(','); const a = String(v || '').split(/[,\s]+/).filter(Boolean).map((x, i, all) => (/^(session|inf|infinity)$/i.test(x) && i === all.length - 1 ? Infinity : +x));
  return a.length === 6 && a.every((x, i) => x > 0 && !Number.isNaN(x) && (i === 0 || x > a[i - 1])) && a.slice(0, 5).every(Number.isFinite) ? a : null; }
export function ladderOf(q) {   // q = a location.search string or URLSearchParams; returns { name: 'work' | 'game' | 'custom', tau: [6 rungs, end -> core] }
  const Q = typeof q === 'string' || q == null ? new URLSearchParams(q || '') : q, c = parseLadder(Q.get('ladder')); if (c) return { name: 'custom', tau: c };
  const tr = String(Q.get('trace') || Q.get('replay') || ''); return /^game-[0-9a-f]{12}$/.test(tr) ? { name: 'game', tau: LADDERS.game.slice() } : { name: 'work', tau: LADDERS.work.slice() }; }
export function memLabel(tau) { if (!Number.isFinite(tau)) return 'session'; const f = (x) => String(+x.toFixed(x < 10 ? 1 : 0)); return tau < 60 ? `${f(tau)} s` : tau < 3600 ? `${f(tau / 60)} min` : `${f(tau / 3600)} h`; }
export const rungOf = (i, n) => (n <= 1 ? 0 : n === 6 ? 5 - i : Math.round((n - 1 - i) * 5 / (n - 1)));   // arm i of n (0 = core) -> ladder rung (0 = end)
export function epiU(e, t, band, P = EPI, tauEnd) {
  const a = P.attack ?? EPI.attack, nu = P.nu ?? EPI.nu, tS = P.tauS ?? EPI.tauS, tM = band === 'end' ? (tauEnd > 0 ? tauEnd : LADDERS.work[0]) : PUSH_MEM, sp = e.sp > 0 ? e.sp : 1, tau = (t - e.ta) * sp, D = Math.max((e.dur || 0) * sp, 0.03); if (!(tau > 0)) return 0;   // proof-1202 c2 Cause #7: the response is a function of EVENT-relative time (e.sp = the replay speed, stamped by push from E.evSpeed): a trace at speed 4 draws the same amplitude, in a quarter of the time
  const rl = band !== 'end' && P.relief > 0 ? +P.relief : 0;   // ?relief=<s> (prototype): the push band's medium relaxes with this time constant: BOTH parts fall with it (the rise stays at the attack / tauS), the same law for every event; absent = unchanged
  return rl ? (1 - nu) * pulse(tau, D, a, rl) + nu * pulse(tau, D, tS, rl) : (1 - nu) * pulse(tau, D, a, a) + nu * pulse(tau, D, tS, tM);
}   // S16c calibration (page: reach .79, norm 1, pole mode): m = 1 + gain s(N)^tokp u scales the pole arms (gain .17: the tip stands out of the ball by ~.3 R at a 4000-token / 4 s write, ~.65 R at 20000 / 6 s: the owner's 'massively'), the END circle grows (1 + endw x the common growth, endw 4) to a diameter of .62-.66 R at 4000 and .75-.87 R at 20000 (S16b: .52 R at 4000, the coordinator's 'timid'); gr 2.35 = swirl (the fluid's rate) gain; endr 1 = the same factor for a read; swing 2.5 turns the end arm; S16 (gain .4, endw 0, swing 0) = ?epigain=.4&epigr=1&epiendw=0&epiendr=0&episwing=0&epipole=0
export function setTruth(on) { BAND_P.BASE = on ? 0 : 0.07; DEFAULTS.omegaIdle = on ? 0 : 0.8; }   // ?truth=1 (11-18): no idle constants; with no token flow the arms coast down to rest (momentum, not a floor)
const sat = (x) => 1 - Math.exp(-Math.max(0, x));
export const DEFAULTS = { restArms: 1, ramp: 0.15, speed: 1.1, aC: 4.95, aM: 0.72, gCore: 1, NR: 60000, NW: 40000, tauShare: 60, tokR: 300, tokW: 200, tokT0: 30, tokMode: 'varied', tokRateR: 4000, tokRateW: 500, latency: 0.4, omegaIdle: 0.8, omegaGain: 0.27, tauAct: 8, actRef: 50, coreDepth: 0.55, tMantle: 0.35, tCrust: 0.10, tone: 0 };   // tone 0 (owner 11/10): NO baseline motion, idle = the calm sphere; only a live action moves the surface (the per-term 'tone' editor field still exists). Old note:   // tone = baseline rotating phasor of every arm (its own c_k e^{ik(theta - ct)}): the epicycles always turn; tone 0 = calm sphere (tests)
export const dispK = (k) => 0.08 * Math.sin(2.399963 * Math.abs(k) + 0.6);   // golden-angle dispersion, |d_k| <= 8%: the pattern never repeats exactly
// TOKEN FORCE: an action carrying N tokens kicks with s(N) = log1p(N / t0) / log1p(1000 / t0)  (t0 = 30; s(1000) = 1, s(10) = 0.08, s(20000) = 1.84): monotonic, saturating (log), more tokens = more voluminous wave.
export const TOK_MIN = 10, TOK_MAX = 20000, TOK_REF = 1000;
export const WAVE_CAL = 0.17;   // the ONE calibration constant: overall wave size, 1 = the (aC, aM) arm amplitudes below give a 1000-token action a clear but not dominant crest (calibrated in waves.test.mjs: peak radius deviation ~ 0.1 R); the model is linear in tokens through it
export const epiTok = (n, t0 = 30) => Math.log1p(Math.max(0, n) / t0) / Math.log1p(TOK_REF / t0);   // S29: the token force s(N) of the epipush arm law: log1p(N / t0) / log1p(1000 / t0) (t0 = 30): s(1000) = 1, s(400) .75, s(4000) 1.38, s(20000) 1.83; no cap (a bigger action scales the arm more)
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
const SNAP_SKIP = new Set(['p', 'layerTok', 'layerFrac', 'evSpeed', 'histFreeze', 'freeze', 'extOm']);
export class WaveEngine {
  constructor(opt = {}) { this.p = { ...DEFAULTS, ...opt }; this.t = 0; this.events = []; this.ar = 0; this.aw = 0; this.hist = []; this.histAcc = 0; this.pen = 1.3; this.corePhase = 0; this.tokEma = 0; this.acc = { R: 0, W: 0 }; this.thr = { R: 1, W: 1 }; this.seed = 12345; this.fired = 0; this.spec = null; this.R0 = null; }
  // EXACT SEEK (timeline ?sync=1): snapshot() = a deep copy of the engine's whole simulation state (every own data field: the events, the arm / core phases, the token EMAs, the accumulators, the seed, the hist ring ...
  // AND the debug ledger of events, which shares the event objects); restore(s) puts it back in place. The page's own configuration (p, layerFrac, layerTok, evSpeed, histFreeze, freeze, extOm) is NOT state and is kept. No visual change: nothing calls these but the sync path.
  snapshot() { const f = {}; for (const k of Object.keys(this)) if (!SNAP_SKIP.has(k) && typeof this[k] !== 'function') f[k] = this[k]; const L = this.__ledger; return deepClone({ f, ledger: L ? { a: L.a, seq: L.seq } : null }); }
  restore(s) { const c = deepClone(s); for (const k of Object.keys(this)) if (!SNAP_SKIP.has(k) && typeof this[k] !== 'function' && !(k in c.f)) delete this[k]; for (const k of Object.keys(c.f)) this[k] = c.f[k]; const L = this.__ledger; if (L && c.ledger) { L.a = c.ledger.a; L.seq = c.ledger.seq; } else if (L) { L.clear(); L.seq = 0; } return this; }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }
  // CORE SPIN (owner 11/10): the core arm turns at omega_core = omega_idle + gain * log1p(A / actRef), A = smoothed token throughput (tok/s, EMA with time constant tauAct). Busy = faster, idle = decays to omega_idle. The shown chain angle = core phase (no separate pen spin).
  arrival(t = this.t) { let r = 0; for (const e of this.events) { const lat = this.p.latency, d = e.dur || 0; if (t >= e.ta + lat && t < e.ta + d) r += e.tok / Math.max(1e-6, d - lat); } return r; }   // tokens/s arriving now (all streaming actions)
  omegaCore() { return this.p.omegaIdle + this.p.omegaGain * Math.log1p((this.tokEma || 0) / this.p.actRef); }
  reset() { this._la = null; this.t0 = 0; this.everPushed = false; this._frz = null; this.corePhase = 0; this.tokEma = 0; this.events = []; this.ar = this.aw = 0; this.hist = []; this.t = 0; this.acc = { R: 0, W: 0 }; }
  // proof-1202 Steady: a non-finite or non-positive token count (or time) is REJECTED (returns null, nothing queued); tokens are clamped to TOK_MAX (the page's own ceiling); a bad duration falls back to the token law
  push(kind, t = this.t, tok, durOpt) { if (tok == null) tok = tokDraw(this.p.tokMode, this.rnd()); if (!(Number.isFinite(tok) && tok > 0) || !Number.isFinite(t)) return null; tok = Math.min(tok, TOK_MAX); if (durOpt != null && !(Number.isFinite(durOpt) && durOpt >= 0)) durOpt = null; const dur = durOpt != null ? durOpt : tokDur(kind, tok, this.p), e = { kind, ta: t, tok, dur, s: tokScale(tok), uC: 0, uM: 0 }; if (this.evSpeed > 0 && this.evSpeed !== 1) e.sp = this.evSpeed; this.events.push(e); this.everPushed = true; if (kind === 'R') this.ar++; else this.aw++; this.fired++; return e; }
  // S21 r4 DAMPED WAVE PHYSICS. Each mode k (one chain term) is a damped driven oscillator  u'' + gamma_k u' + omega_k^2 u = omega_k^2 F(t),  F = 1 while the action runs (t_a .. t_a + dur), else 0,
  // critically damped: gamma_k = 2 omega_k, omega_k = DAMP_C (1 + DAMP_DK (|k| - 1)) [1/s]. Closed form (pure function of time, so scrubbing is exact), h(tau) = 1 - (1 + w tau) e^{-w tau}:
  //   u(t) = h(t - t_a) - h(t - t_a - dur).  The force starts and stops exactly with the action (truth); the surface responds smoothly (no pop-in at the start) and, after the end, the energy stays in the travelling modes
  //   (every arm keeps turning at k w_core, so the crest keeps travelling) and decays by damping alone: k = 1 is down to 6 % after 1.5 s, k = 8 (the sharp crest detail) after 0.5 s. No fade curve, no snap.
  uOf(e, t = this.t, k = 1) { const D = e.dur || 0, w = DAMP_C * (1 + DAMP_DK * (Math.abs(k) - 1)), h = (tau) => (tau <= 0 ? 0 : 1 - (1 + w * tau) * Math.exp(-w * tau)), u = h(t - e.ta) - h(t - e.ta - D); return [u, u]; }
  // S42: the memory ladder (see LADDERS): E.setLadder('work' | 'game' | [6 rungs end -> core] | '5,30,...,session'); E.ladder = the active rungs, E.ladderName its source
  setLadder(x) { const a = Array.isArray(x) ? parseLadder(x) : LADDERS[x] ? LADDERS[x].slice() : parseLadder(x); this.ladder = a || LADDERS.work.slice(); this.ladderName = a ? (Array.isArray(x) || !LADDERS[x] ? 'custom' : x) : 'work'; this._la = null; return this; }
  lad() { return this.ladder || (this.ladder = LADDERS.work.slice()); }
  memOf(i, n = ARMS.length) { return this.lad()[rungOf(i, n)]; }   // arm i's memory time constant (s; Infinity = session)
  memName(i, n = ARMS.length) { return memLabel(this.memOf(i, n)); }   // its human label ('5 s', '2 min', '1 h', 'session')
  // FOLDING (exact): once an event has ended (event time >= D), its contribution to rung r >= 1 is a pure exponential (finite tau) or a constant integral (session), so it is added to the rung's accumulator and the event is no longer summed for that rung.
  // acc.R / acc.W[r] = the summed s(N)^tokp x response at time acc.t[r] (decays as e^{-(t - t_r) sp / tau}); session: the summed integral s(N)^tokp x D. Time is the event clock (sp = E.evSpeed). A backward jump (setTime) clamps the decay at 0 (approximate; reset() clears).
  accOf() { return this._la || (this._la = { R: new Float64Array(6), W: new Float64Array(6), t: new Float64Array(6).fill(this.t) }); }
  foldEvent(e, t) { const P = this.p.epi || EPI, L = this.lad(), A = this.accOf(), sp = e.sp > 0 ? e.sp : 1, tau = (t - e.ta) * sp, D = Math.max((e.dur || 0) * sp, 0.03), v = Math.pow(epiTok(e.tok, this.p.tokT0), P.tokp ?? 1), X = e.kind === 'R' ? A.R : A.W, g = this.evSpeed > 0 ? this.evSpeed : 1;
    for (let r = 1; r < 6; r++) { const T = L[r]; if (Number.isFinite(T)) { const k = Math.exp(-Math.max(0, t - A.t[r]) * g / T); A.R[r] *= k; A.W[r] *= k; A.t[r] = t; X[r] += v * pulse(tau, D, T, T); } else X[r] += v * D; } e.fold = 1; }
  setTime(t) { this.t = t; for (const e of this.events) { const u = this.uOf(e, t); e.uC = u[0]; e.uM = u[1]; } }
  step(dt) {
    if (!(dt >= 0 && dt < Infinity)) return;
    const p = this.p, ds = Math.exp(-dt / p.tauShare); this.tokEma = (this.tokEma || 0) + (this.arrival() - (this.tokEma || 0)) * (1 - Math.exp(-dt / p.tauAct)); if (!this.freeze) this.corePhase = (this.corePhase || 0) + this.omegaCore() * dt; this.t += dt;
    for (const e of this.events) { const u = this.uOf(e, this.t); e.uC = u[0]; e.uM = u[1]; }
    if (this.p.epi && ((this.p.epi.attack ?? EPI.attack) > 0)) for (const e of this.events) if (!e.fold && (this.t - e.ta) * (e.sp > 0 ? e.sp : 1) >= Math.max((e.dur || 0) * (e.sp > 0 ? e.sp : 1), 0.03)) this.foldEvent(e, this.t);   // S42: ended events go into the slow rungs' accumulators
    { const ev = this.events; let w = 0; for (let r = 0; r < ev.length; r++) { const e = ev[r]; if (e.ta + (e.dur || 0) > this.t || e.uC + e.uM > 2e-3 || this.epiAlive(e) || (!e.fold && this.p.epi && (this.p.epi.attack ?? EPI.attack) > 0)) ev[w++] = e; } if (w < ev.length) ev.length = w; }   // in-place compaction: no per-step array allocation (was events.filter)   // S31: the epipush memory tail (tauMem up to 3 s) outlives the old u this.ar *= ds; this.aw *= ds;
    if (this.p.restArms && this.p.series !== 0) this.bandStep(dt);
    this.pen = 0;   // S21 r5: no crest tracking: the tip is the chain at its own time, z = sum c_k e^{i k w t}, so it rides the surface curve and every joint turns at k w
  }
  // proof-1202 c1 Cause: the epipush memory tail is RETAINED until its contribution to any arm's scale is below EPI_TAIL (1e-4, i.e. 0.01 %), so removing the event never steps the scale (the old fixed +12 s window dropped it at a 0.7 % step) and a bigger event rings down longer (tied to its energy: tail = tauMem ln(amp / 1e-4)). The bound uses the largest growth factor any arm can apply (gain, gr / gw, tokens, the end-circle factor).
  epiAlive(e) {
    const P = this.p.epi; if (!(P && (P.attack ?? EPI.attack) > 0)) return false;
    const bound = (+P.gain || 0) * Math.max(P.gr ?? 1, P.gw ?? 1) * Math.pow(epiTok(e.tok, this.p.tokT0), P.tokp ?? 1) * (1 + Math.max(+P.endr || 0, +P.endw || 0, 0));
    return epiU(e, this.t, 'push', P) * bound > EPI_TAIL || epiU(e, this.t, 'end', P, this.lad()[0]) * bound > EPI_TAIL;   // S42: the slow rungs keep the event in their folded accumulators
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
  syncOm(om) { if (!om) return; this.extOm = om; const B = this.bandState(); for (let i = 0; i < B.om.length; i++) if (om[i] != null) B.om[i] = om[i]; }   // proof-1202 c2 Cause #5: the page calls this AFTER orb.step, so an event pushed this frame shows in the arm rate this frame (the rate used to appear one frame later: extOm was read before the orb had registered the event)
  bandState() { return this._bs || (this._bs = { R: { core: 0, mantle: 0, crust: 0 }, W: { core: 0, mantle: 0, crust: 0 }, th: ARMS.map((a) => a[4] * D2R), om: ARMS.map(() => 0), t: this.t }); }
  rateOf(kind, t = this.t, rel = false) { let r = 0; for (const e of this.events) { const d = e.dur || 0; if (e.kind === kind && t >= e.ta && t < e.ta + d) r += e.tok / Math.max(1e-6, rel ? d * (e.sp > 0 ? e.sp : 1) : d); } return r; }   // rel: tokens per EVENT-time second (the trace's own clock): d is the replay-scaled duration, so d * sp is the recorded one
  bandStep(dt) {   // called once per step: energies, momentum, angles
    const B = this.bandState(), sp = this.evSpeed > 0 ? this.evSpeed : 1, rr = 0, ww = this.rateOf('W', this.t, true) + this.rateOf('T', this.t, true), dir = this.p.speed < 0 ? -1 : 1;   // proof-1202 c3 Codex #1: the angular dynamics run in EVENT time (dt * sp, rates per recorded second) like the envelope, so speed 4 replays the same trajectory 4x faster instead of a 1/4-size one
    for (const b of Object.keys(BAND_CFG)) { const a = 1 - Math.exp(-dt * sp / BAND_CFG[b].tau); B.R[b] += (rr - B.R[b]) * a; B.W[b] += (ww - B.W[b]) * a; }
    const am = 1 - Math.exp(-dt * sp / BAND_P.TAU_M); const sf = ARMS.map(() => 1); ARMS.forEach(([b, d, g], i) => { const tgt = sp * dir * d * g * BAND_CFG[b].omega * (BAND_P.BASE + (1 - BAND_P.BASE) * sat(B.W[b] / BAND_CFG[b].Wref)); if (this.extOm) B.om[i] = this.extOm[i]; else B.om[i] += (tgt - B.om[i]) * am; B.th[i] += B.om[i] * dt; if (this.p.epi && this.p.epi.swing > 0 && i === ARMS.length - 1) { const sm = this.epiSum(i, ARMS.length, d * Math.round(g * (b === 'core' ? 1 : b === 'mantle' ? 2 : 4)), this.t); B.th[i] += B.om[i] * dt * this.p.epi.swing * sm.w; sf[i] = 1 + this.p.epi.swing * sm.w; } });   B.sf = sf;   // proof-1202 c2 Codex #6: sf[i] = the swing factor of THIS step: the arm's ACTUAL rate is om (1 + swing sm.w) (end arm only), the base drive rate is om   // proof-1202 c2 Cause #3: the swing takes the WRITE axis only: a read changes the read axis (dR) and nothing about the arm's turning (it was sm.r + sm.w: a read doubled the end arm's turn, 2.29 -> 4.86 rad)   // S29 epipush swing: omega_end = omega (1 + swing c): the growing end circle turns faster; S22: with the fluid core the arms turn at the rate the orb's layer paddles really give the fluid (one source)
    B.t = this.t;
  }
  // Steady #1 (proof-1202 c4): termsBands / chain write into a RING of 4 pooled results, so a caller may hold this frame's and the last frame's result (and a few more within a frame) without aliasing; the old code allocated ~18 KB per frame.
  termRing() { const r = this._tr || (this._tr = { i: 0, b: [0, 1, 2, 3].map(() => ARMS.map(() => ({ band: '', k: 0, rate: 0, w: 0, wAct: 0, rho: 0, dR: [0, 0], dW: [0, 0], psi: 0, wr: 1, ww: 1, amp: 0, base: 1, Phi: 0, idx: 0, tint: 'R', epi: undefined, dphi: 0 }))) }); return r.b[r.i = (r.i + 1) & 3]; }
  // proof-1202 c6 #6: the orb ages its context layers by itself (synthetic prehistory); (replay mode: histFreeze, set by replay.js) with NO event ever pushed that drift must not move the chain, so the layer state is latched at first sight until the first event arrives (an empty trace: no events, no motion)
  histOf() { if (!this.histFreeze || this.everPushed) { this._frz = null; return { lt: this.layerTok, lf: this.layerFrac }; } return this._frz || (this._frz = { lt: this.layerTok ? { ...this.layerTok } : null, lf: this.layerFrac ? { ...this.layerFrac } : null }); }
  termsBands() {   // one orb: arm length = that layer's token count (set by the orb: E.layerFrac), rotation = the injected token rate in the band (reads, thinking and writes alike)
    const B = this.bandState(), ctx = this.p.NR + this.p.NW > 0 ? 1 : 0, R0 = this.rho0(), out = this.termRing(), LT = this.histOf(), lf = LT.lf || { core: 0.7, mantle: 0.25, crust: 0.05 }, mx = Math.max(lf.core, lf.mantle, lf.crust, 1e-9);
    for (let i = 0; i < ARMS.length; i++) { const b = ARMS[i][0], d = ARMS[i][1], g = ARMS[i][2], share = ARMS[i][3], len = BAND_P.REACH * R0 * share * (LT.lt && LT.lt.ref > 0 ? Math.min(BAND_P.GMAX, 0.15 + 0.85 * Math.sqrt(LT.lt[b] / LT.lt.ref)) : ctx * BAND_P.FLOOR + (1 - BAND_P.FLOOR * ctx) * Math.sqrt(lf[b] / mx));   // S22: ABSOLUTE token count of the layer (sqrt, against the core's count at load): a read that fills the crust grows the crust arms and nothing else shrinks
      const q = out[i]; q.band = b; q.k = d * Math.round(g * (b === 'core' ? 1 : b === 'mantle' ? 2 : 4)); q.rate = B.om[i]; q.w = B.om[i]; q.wAct = B.om[i] * (B.sf ? B.sf[i] : 1); q.rho = len; q.dR[0] = 0; q.dR[1] = 0; q.dW[0] = 0; q.dW[1] = 0; q.psi = B.th[i]; q.wr = 1; q.ww = 1; q.amp = 0; q.base = 1; q.Phi = 0; q.idx = i; q.tint = 'R'; q.epi = undefined; q.dphi = 0; }
    if (this.p.epi) this.epiScale(out);
    // proof-1202 c3 Codex #5: the ACTUAL arm rate = base turn (om, with the end-arm swing) + the rate of change of the phasor angle arg(base + read + i write) that armVec turns by: measured as the angle's displacement between sim steps (backward difference, cached within a step)
    if (B.phiT !== this.t) { const dtp = this.t - (B.phiT ?? this.t), n = out.length, hadPhi = !!B.phi; if (!B.phi) B.phi = new Array(n); if (!B.dphi) B.dphi = new Array(n);
      for (let i = 0; i < n; i++) { const q = out[i], x = q.wr * (q.dR[0] + q.amp), y = q.ww * (q.dW[0] + q.amp), a = Math.atan2(y, q.base + x); B.dphi[i] = dtp > 1e-9 && hadPhi ? Math.atan2(Math.sin(a - B.phi[i]), Math.cos(a - B.phi[i])) / dtp : 0; B.phi[i] = a; } B.phiT = this.t; }
    for (let i = 0; i < out.length; i++) { const q = out[i]; q.dphi = B.dphi ? B.dphi[i] : 0; q.wAct += q.dphi; }
    return out;
  }
  // proof-1202 c2 Codex #5: the REAL contributors to the arms' growth at time t: every event whose epiU response in `band` is non-negligible (u > 1e-3), with its share of the summed growth c = kind gain x s(N)^tokp x u (the same terms epiSum adds). Returns null when the S31 law (attack > 0) is off: no exact link exists then.
  epiContrib(t = this.t, band = 'crust') {
    const P = this.p.epi; if (!P || !(+P.gain > 0) || !((P.attack ?? EPI.attack) > 0)) return null; const out = []; let sum = 0;
    for (const e of this.events) { const u = epiU(e, t, band, P); if (!(u > 1e-3)) continue; const c = (e.kind === 'R' ? (P.gr ?? 1) : (P.gw ?? 1)) * Math.pow(epiTok(e.tok, this.p.tokT0), P.tokp ?? 1) * u; out.push({ e, u, c, share: 0 }); sum += c; }
    for (const o of out) o.share = sum > 0 ? o.c / sum : 0; return out.sort((a, b) => b.c - a.c);
  }
  // OWNER 12-02 (?tipdrive=dir): the PUSH of the live events, kind-neutral, straight from the token law: G sum over the live events of s(N)^tokp u(e, t, crust) (the same terms epiSum adds, without the kind gains or the end circle's factor), so a 100-token call, a 1k call and a 20k write push in proportion to the token force, whatever the arms' angles. 0 when the S31 law is off.
  epiOn(t = this.t) { for (const e of this.events) { if (e.agent && e.agent.turnKind === 'breath') continue; const sp = e.sp > 0 ? e.sp : 1, tau = (t - e.ta) * sp; if (tau > 0 && tau < Math.max((e.dur || 0) * sp, 0.03)) return 1; } return 0; }   // 1 while any REAL event's own duration is running (not its tail; the idle breath is not activity): ?putty=2 counts how long activity is sustained
  epiPush(t = this.t) { const P = this.p.epi; if (!P || !(+P.gain > 0) || !((P.attack ?? EPI.attack) > 0)) return 0; let S = 0; for (const e of this.events) { const u = epiU(e, t, 'crust', P); if (u > 0) S += Math.pow(epiTok(e.tok, this.p.tokT0), P.tokp ?? 1) * u; } return +P.gain * S; }
  epiSum(i, n, k, t = this.t) {   // S29: the common growth of arm i (index i of n, mode k) at time t by kind: { r, w } = sum over the live events of G Gkind w_i s(N)^tokp u (before the end-circle factor)
    const P = this.p.epi, G = +P.gain; let r = 0, w = 0; if (!(G > 0)) { ES.r = r; ES.w = w; return ES; }
    const tp = Math.min(1, Math.max(0, +P.taper || 0)), sp = P.rate > 0 ? +P.rate : 1, wt = 1 - tp * (1 - (n > 1 ? i / (n - 1) : 1));   // sp = the response speed (P.rate; 1 = the engine's own critically damped u, EPI default 2 = twice as fast: the same response on a time axis compressed by sp)
    const DM = P.durmin != null && +P.durmin >= 0 ? +P.durmin : 0.6;   // S16d (reviewer 3, nit 7): the growth is the response to the force WHILE the action runs, so it reaches its tokens-only value only for durations >~ .5 s (the same 20000 tokens read in 50 ms grew the arm 11 % as much as over 4 s): the duration used is at least durmin (.6 s; the exporters floor dur_s at .4 s)
    if ((P.attack ?? EPI.attack) > 0) {   // S31 law (epiU)
      const L = this.lad(), rg = rungOf(i, n), T = L[rg], gR = G * (P.gr ?? 1) * wt, gW = G * (P.gw ?? 1) * wt, tp = P.tokp ?? 1;   // S42: arm i remembers on ITS rung of the ladder (rung 0 = the end circle: the S31 event response)
      if (rg === 0) { for (const e of this.events) { const u = epiU(e, t, 'end', P, T); if (!(u > 0)) continue; const v = Math.pow(epiTok(e.tok, this.p.tokT0), tp) * u; if (e.kind === 'R') r += gR * v; else w += gW * v; } ES.r = r; ES.w = w; return ES; }
      const fin = Number.isFinite(T), A = this._la, g = this.evSpeed > 0 ? this.evSpeed : 1; let sr = 0, sw = 0;
      if (A) { const k = fin ? Math.exp(-Math.max(0, t - A.t[rg]) * g / T) : 1; sr = A.R[rg] * k; sw = A.W[rg] * k; }
      for (const e of this.events) { if (e.fold) continue; const sp = e.sp > 0 ? e.sp : 1, tau = (t - e.ta) * sp; if (!(tau > 0)) continue; const D = Math.max((e.dur || 0) * sp, 0.03), v = Math.pow(epiTok(e.tok, this.p.tokT0), tp) * (fin ? pulse(tau, D, T, T) : Math.min(tau, D)); if (e.kind === 'R') sr += v; else sw += v; }
      if (!fin) { const win = Math.max((t - (this.t0 || 0)) * g, L[4]); sr /= win; sw /= win; }   // session: the cumulative mean over the elapsed session (window floored at the previous rung)
      ES.r = gR * sr; ES.w = gW * sw; return ES;
    }
    for (const e of this.events) { const dE = Math.max(e.dur || 0, DM), u = (sp === 1 ? this.uOf({ ta: e.ta, dur: dE }, t, k) : this.uOf({ ta: e.ta, dur: dE * sp }, e.ta + sp * (t - e.ta), k))[0]; if (!(u > 0)) continue; const rd = e.kind === 'R', c = G * (rd ? (P.gr ?? 1) : (P.gw ?? 1)) * wt * Math.pow(epiTok(e.tok, this.p.tokT0), P.tokp ?? 1) * u; if (rd) r += c; else w += c; }
    ES.r = r; ES.w = w; return ES;
  }
  epiScale(T, t = this.t) {   // S29 epipush: the events scale the arms (see EPI above); p.epi = { gain, gr, gw, tokp, rate, taper, phasor, endr, endw, swing }; read by termsBands only. q.epi = { r, w, m } on every scaled term (read / write growth, its scale factor)
    const P = this.p.epi; if (!(+P.gain > 0) || (!this.events.length && !this._la)) return T;   /* S42: the folded slow-rung memory outlives the event list */ const n = T.length, er = +P.endr > 0 ? +P.endr : 0, ew = +P.endw > 0 ? +P.endw : 0;
    T.forEach((q, i) => { const s = this.epiSum(i, n, q.k, t), in_ = P.inner ?? EPI.inner, inR = P.innerR ?? EPI.innerR, fr = i === n - 1 ? 1 + er : 1 + er * inR, fw = i === n - 1 ? 1 + ew : 1 + ew * in_; if (!(s.r > 0 || s.w > 0)) return;   // the END circle grows (1 + endr) x as much for a read, (1 + endw) x as much for a write
      if (P.phasor) { q.dR[0] += s.r * fr; q.dW[0] += s.w * fw; } else q.dR[0] += s.r * fr + s.w * fw; { const ep = q._e || (q._e = { r: 0, w: 0, m: 1 }); ep.r = s.r * fr; ep.w = s.w * fw; ep.m = P.phasor ? Math.hypot(1 + s.r * fr, s.w * fw) : 1 + s.r * fr + s.w * fw; q.epi = ep; }   /* m = the arm's length ratio: phasor 1 (default) a read stretches the READ axis (dR) and a write the WRITE axis (dW), |c| = rho hypot(1 + r, w); phasor 0 folds both into dR (the old law) */ });
    return T;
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
  chain(theta, T = this.terms()) { const R = this._cr || (this._cr = { i: 0, b: [[], [], [], []] }), out = R.b[R.i = (R.i + 1) & 3], n = T.length; let x = 0, y = 0; out.length = n;
    for (let i = 0; i < n; i++) { const q = T[i], ox = q.wr * (q.dR[0] + q.amp), oy = q.ww * (q.dW[0] + q.amp), mr = q.base + ox, mi = oy, bb = q.psi + q.k * (theta + q.Phi), c = Math.cos(bb), sn = Math.sin(bb), dx = q.rho * (mr * c - mi * sn), dy = q.rho * (mr * sn + mi * c);
      const j = out[i] || (out[i] = { band: '', k: 0, idx: 0, rho: 0, psi: 0, beta: 0, ox: 0, oy: 0, mx: 0, my: 0, ang: 0, cx: 0, cy: 0, r: 0, tint: undefined, x: 0, y: 0 }); j.band = q.band; j.k = q.k; j.idx = q.idx; j.rho = q.rho; j.psi = q.psi; j.beta = q.k * (theta + q.Phi); j.ox = ox; j.oy = oy; j.mx = mr; j.my = mi; j.ang = Math.atan2(dy, dx); j.cx = x; j.cy = y; j.r = Math.hypot(dx, dy); j.tint = q.tint; j.x = x + dx; j.y = y + dy; x += dx; y += dy; }
    return out; }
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
  advance(dt, sampleEvery = 1 / 30) { if (!(dt >= 0 && dt < Infinity)) return; this.step(dt); this.histAcc += dt; if (this.histAcc >= sampleEvery) { this.histAcc = 0; this.sample(); } }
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
