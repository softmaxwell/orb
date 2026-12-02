// lab10/sd.js: same-direction read/write orb, the pure layer (research/ARGON-SAME-DIRECTION.md, cogent-blob-lab ddcbc232).
// Read and write shells travel the SAME way from one source pole; identity-pure shell colours; the read share rides a CVD-safe ramp
// on a core glow and rim; resident tokens keep immutable read/write tags. Everything here is a pure function or a small state object (no DOM, no clock).

export const C_MIN = 1.3988;            // rad/s, c at fill 1: c = 1.5/sqrt(0.75+0.4 fill)
export const DELTA = 0.30;              // rad, least gap between a read crest and a write crest
export const TAU_SEP = DELTA / C_MIN;   // 0.2145 s, the cross-family guard
export const F_CAP = 1.5;               // Hz, MATH.md f_vis cap
export const RATE_TO_F = 1 / 60;        // LAB CONSTANT (not MATH.md): true f in Hz per tok/s, so 200 tok/s -> 3.3 Hz -> f_vis 1.04 Hz
export const TOK_CAP = 200;             // tok/s label cap
export const READ_HEX = '#3ddfff', WRITE_HEX = '#ff3ddf';
export const fVis = (f) => f / (1 + f / F_CAP);
export const crestSpeed = (fill) => 1.5 / Math.sqrt(0.75 + 0.4 * fill);

// ---------- colour: share -> OKLCH ramp (Argon cubic, s = 0 write/red .. 1 read/blue) ----------
const s2l = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const l2s = (c) => { c = Math.min(1, Math.max(0, c)); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
export const hexToLin = (h) => [1, 3, 5].map((i) => s2l(parseInt(h.slice(i, i + 2), 16) / 255));
const M1 = [[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]];
const M2 = [[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]];
const mv = (M, v) => M.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const inv3 = (m) => { const [[a, b, c], [d, e, f], [g, h, i]] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]]; };
const M1i = inv3(M1), M2i = inv3(M2);
export const linToLab = (x) => mv(M2, mv(M1, x).map(Math.cbrt));
export const labToLin = (L) => mv(M1i, mv(M2i, L).map((v) => v ** 3));
export const lchToLab = (L, C, h) => [L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)];
export const labDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export function rampLCH(s) {
  s = Math.min(1, Math.max(0, s));
  return [0.5346 - 0.1774 * s + 0.2553 * s * s + 0.0072 * s ** 3, 0.1659 - 0.1367 * s + 0.2663 * s * s - 0.0910 * s ** 3, (((36.0 - 142.75 * s + 8.75 * s * s) % 360) + 360) % 360];
}
export const linToHex = (lin) => '#' + lin.map((v) => Math.round(l2s(v) * 255).toString(16).padStart(2, '0')).join('');
export const rampLin = (s) => labToLin(lchToLab(...rampLCH(s)));
export const rampHex = (s) => linToHex(rampLin(s));
export const rampRGB = (s) => rampLin(s).map((v) => Math.round(l2s(v) * 255));
// Machado 2009, severity 1.0, on linear sRGB
export const CVD = {
  prot: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deut: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  trit: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};

// ---------- the share indicator: EMA (tau 0.5 s) of the TRUE read and write rates ----------
export class ShareEMA {
  constructor(tau = 0.5) { this.tau = tau; this.r = 0; this.w = 0; }
  step(dt, r, w) { const a = 1 - Math.exp(-dt / this.tau); this.r += a * (r - this.r); this.w += a * (w - this.w); return this.share(); }
  share() { const t = this.r + this.w; return t > 1e-9 ? this.r / t : 0.5; }
  total() { return this.r + this.w; }
}

// ---------- shell profile: fixed by family identity, never by share ----------
export const SHELL_HALF = 0.28;                       // rad, support half-width (< DELTA)
export function shellProfile(fam, x) {                // x = theta - theta_shell; read broad cos^2, write sharp cos^8
  const u = Math.max(-1, Math.min(1, x / SHELL_HALF)), c = Math.cos((Math.PI / 2) * u);
  return fam === 'R' ? c * c : c ** 8;
}

// ---------- Scheme B2: event-scheduled crests (two floats of state per family) ----------
export class Scheduler {
  constructor(seed = 1, pR0 = 0.5, pW0 = 0.5) {
    this.uR = pR0 - 1; this.uW = pW0 - 1; this.tLR = -1e9; this.tLW = -1e9; this.t = 0;
    this.lock = false;
    this.rng = seed;   // only used by the helper below
  }
  // next crest for the current true shown rates fR, fW (Hz, f_vis). Returns { fam, t } (absolute) or null if neither family can fire.
  next(fR, fW) {
    const okR = fR > 1e-3, okW = fW > 1e-3;
    if (!okR && !okW) return null;
    let feR = fR, feW = fW, lk = false, wR = 0.5, wW = 0.5;
    if (okR && okW) {
      const TR = 1 / fR, TW = 1 / fW, TF = Math.min(TR, TW), TS = Math.max(TR, TW);
      const l11 = TS - TF < TAU_SEP, l12 = !l11 && Math.abs(TS - 2 * TF) < 0.45 * TAU_SEP;
      if (l11) { feR = feW = 0.5 * (fR + fW); lk = true; }
      else if (l12) { const Tb = 0.25 * (2 * TF + TS); [feR, feW] = TR < TW ? [1 / Tb, 0.5 / Tb] : [0.5 / Tb, 1 / Tb]; lk = true; }
      const TFe = Math.min(1.65 * TF, Math.max(TF, TS - 1.4 * TAU_SEP));
      wR = TR <= TW ? TFe / (TFe + TW) : TR / (TFe + TR); wW = 1 - wR;
    }
    this.lock = lk;
    const eR = okR ? -this.uR / feR : Infinity, eW = okW ? -this.uW / feW : Infinity;
    let dcR = eR, dcW = eW;
    if (okR && okW) {
      if (eR <= eW) { if (eW - eR < TAU_SEP) dcR = eR - wR * (TAU_SEP - (eW - eR)); }
      else if (eR - eW < TAU_SEP) dcW = eW - wW * (TAU_SEP - (eR - eW));
    }
    const dfR = okR ? Math.max(0, dcR, this.tLW + TAU_SEP - this.t) : Infinity;
    const dfW = okW ? Math.max(0, dcW, this.tLR + TAU_SEP - this.t) : Infinity;
    return dfR <= dfW ? { fam: 'R', dt: dfR, feR, feW, lk } : { fam: 'W', dt: dfW, feR, feW, lk };
  }
  commit(ev) {
    this.t += ev.dt;
    if (ev.fam === 'R') { this.uR = ev.lk ? -1 : this.uR + ev.feR * ev.dt - 1; this.uW += ev.feW * ev.dt; this.tLR = this.t; }
    else { this.uR += ev.feR * ev.dt; this.uW = ev.lk ? -1 : this.uW + ev.feW * ev.dt - 1; this.tLW = this.t; }
    return { fam: ev.fam, t: this.t };
  }
  // run until time `until`, with rate functions rateR(t), rateW(t) giving shown Hz. Returns the crests emitted (absolute times).
  run(until, rateR, rateW) {
    const out = [];
    for (;;) {
      const ev = this.next(rateR(this.t), rateW(this.t));
      if (!ev) { this.t = Math.max(this.t, until); break; }   // both silent: the clock runs on, phases wait
      if (this.t + ev.dt > until) break;
      out.push(this.commit(ev));
    }
    return out;
  }
}

// ---------- the live orb state: crest events in flight + indicator ----------
export class SameDirOrb {
  constructor(opts = {}) {
    this.sched = new Scheduler(opts.seed || 1, opts.pR0 ?? 0.37, opts.pW0 ?? 0.81);
    this.ema = new ShareEMA(0.5); this.fill = opts.fill ?? 0.5;
    this.crests = []; this.now = 0; this.NR = 0; this.NW = 0;
  }
  // advance by dt with true rates r, w (tok/s); the lab maps true rate -> f -> f_vis
  step(dt, r, w, dNR = 0, dNW = 0) {
    const fr = fVis(Math.min(r, TOK_CAP * 100) * RATE_TO_F), fw = fVis(Math.min(w, TOK_CAP * 100) * RATE_TO_F);
    const until = this.now + dt;
    for (const e of this.sched.run(until, () => fr, () => fw)) this.crests.push(e);
    this.now = until; this.NR += dNR; this.NW += dNW;
    this.ema.step(dt, r, w);
    const c = crestSpeed(this.fill), limit = Math.PI / c + 0.1;   // transit pole to pole
    this.crests = this.crests.filter((e) => this.now - e.t < limit);
  }
  shells() { const c = crestSpeed(this.fill); return this.crests.map((e) => ({ fam: e.fam, theta: c * (this.now - e.t) })); }
  share() { return this.ema.share(); }
}

// ---------- resident tokens: count mapping, immutable tags, bi-ended anchor table ----------
export const N0 = 100, N_MAX = 200000;
export function kTot(N, Kmax) {
  if (N <= 0) return 0;
  if (N <= 100) return Math.min(N, Kmax);
  return Math.max(0, Math.min(Kmax, Math.floor(Kmax * Math.log(1 + N / N0) / Math.log(1 + N_MAX / N0))));
}
export function kSplit(NR, NW, Kmax) {
  const N = NR + NW, K = kTot(N, Kmax);
  let KR = Math.floor((N > 0 ? NR / N : 0) * K + 0.5);
  if (NR >= 1 && KR < 1 && K >= 1) KR = 1;
  if (NW >= 1 && K - KR < 1 && K >= 2) KR = K - 1;
  return { K, KR, KW: K - KR };
}
// plastic-constant (R3 Roberts) points in the unit ball; even steps -> front list, odd steps -> back list; A = front ++ reverse(back)
export function anchorTable(Kmax) {
  const g = 1.2207440846057596, a = [1 / g, 1 / g ** 2, 1 / g ** 3], front = [], back = [];
  for (let n = 0; n < Kmax; n++) {
    const u = a.map((x) => (0.5 + (n + 1) * x) % 1), z = 2 * u[1] - 1, ph = 2 * Math.PI * u[2], rr = Math.cbrt(u[0]), q = Math.sqrt(1 - z * z);
    (n % 2 ? back : front).push([rr * q * Math.cos(ph), rr * z, rr * q * Math.sin(ph)]);
  }
  return front.concat(back.reverse());
}
// tag j of the read family sits at A[j]; tag j of the write family sits at A[Kmax-1-j]. Neither slot nor tag changes when K grows.
export const readAnchor = (A, j) => A[j];
export const writeAnchor = (A, j) => A[A.length - 1 - j];
export function residents(A, KR, KW) {
  const out = [];
  for (let j = 0; j < KR; j++) out.push({ tag: 'R', j, p: readAnchor(A, j) });
  for (let j = 0; j < KW; j++) out.push({ tag: 'W', j, p: writeAnchor(A, j) });
  return out;
}
