// lab11/sessionsig.js: PURE (no DOM, no network, no text). published session-dynamics formulas applied to OUR OWN trace series (sizes and timings only).
// These are OUR signals computed with the same math; they are NOT the published metrics (those run on reply embeddings of forked prompts, ours on call sizes/timings).
// Formula sources (read, never run): docs/metrics.md (motion, spread, looping, dwelling) and docs/agent-state-metrics.md + compute-state-metrics.py (focus change,
// reshuffle noise floor, effort = launches counted once each).
// Event: {id, source, t_start, dur_s, kind: read|write|think, tokens, label}; ctx {tokens, read_share}.
// Raw trace call: {t (ms; callToEvent converts to s), prefill, cached, output, dur_ms, tool, tools:[{id,name}]}.
export const KINDS = ['read', 'write', 'think'], HB = 8, DIM = 4 + 1 + 1 + KINDS.length + HB;
const L = (x) => Math.log1p(Math.max(0, +x || 0)) / 11.5;   // log(1+x)/ln(1e5): roughly 0..1 for sizes up to 1e5
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
// seeded RNG (mulberry32): the reshuffle is deterministic
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// a raw trace call -> a normalised event (sizes and timings only; the tool NAME only enters hashed, as a histogram bin)
export function callToEvent(c, i = 0) {
  const tools = Array.isArray(c.tools) && c.tools.length ? c.tools : c.tool ? [{ id: null, name: String(c.tool) }] : [];
  const pre = +c.prefill || 0, out = +c.output || 0, ca = +c.cached || 0;
  return { id: 'c' + i + ':' + c.t, source: 'trace', t_start: (+c.t || 0) / 1000, dur_s: (+c.dur_ms || 0) / 1000, kind: tools.length ? 'write' : out > pre ? 'think' : 'read', tokens: pre + out, prefill: pre, cached: ca, output: out, tools };
}
// one event -> feature vector. prev = the previous event (gap) ; ctx = {read_share}
export function eventVec(e, ctx, prev, out) {
  const v = out || new Float64Array(DIM), k = e.kind;
  const pre = e.prefill != null ? e.prefill : k === 'read' ? e.tokens : 0, out_ = e.output != null ? e.output : k === 'read' ? 0 : e.tokens, ca = e.cached != null ? e.cached : 0;
  v.fill(0); v[0] = L(pre); v[1] = L(ca); v[2] = L(out_); v[3] = L((e.dur_s || 0) * 1000);
  v[4] = ctx && ctx.read_share != null ? +ctx.read_share : 0;
  v[5] = prev ? L(Math.max(0, e.t_start - prev.t_start) * 1000) : 0;   // gap since the previous event, same log scale (ms)
  const ki = KINDS.indexOf(k); if (ki >= 0) v[6 + ki] = 1;
  const tl = e.tools; if (tl && tl.length) { const s = 1 / tl.length; for (const t of tl) v[6 + KINDS.length + (hashStr(String(t.name || '')) % HB)] += s; }
  return v;
}
// ---- distances ----
const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); };
const meanD = (X, Y, same) => { let s = 0, n = 0; for (let i = 0; i < X.length; i++) for (let j = 0; j < Y.length; j++) { if (same && i === j) continue; s += dist(X[i], Y[j]); n++; } return n ? s / n : 0; };
// energy distance E = 2 mean_between - mean_within_x - mean_within_y ; normalised = max(E,0) / (2 mean_between). Needs >= 2 per set (else NaN), as in compute-state-metrics.py.
export function energy(X, Y) {
  if (X.length < 2 || Y.length < 2) return NaN;
  const mb = meanD(X, Y, false); if (mb === 0) return { E: 0, mb: 0, norm: 0 };
  const E = 2 * mb - meanD(X, X, true) - meanD(Y, Y, true); return { E: Math.max(E, 0), mb, norm: Math.max(E, 0) / (2 * mb) };
}
export const focusChange = (X, Y) => { const r = energy(X, Y); return r === r ? r : null; };   // returns {E, mb, norm} or null; focus = norm * 1000
export const focusValue = (r) => (r ? r.norm * 1000 : null);
// reshuffle noise floor: pool both sets, redraw random splits of the original sizes, p = share >= observed (-1e-12), deterministic seed
export function noiseP(X, Y, seed = 1, n = 200) {
  const r0 = energy(X, Y); if (r0 !== r0) return null; const rnd = rng(seed), pool = X.concat(Y), m = X.length, idx = pool.map((_, i) => i); let ge = 0, sum = 0;
  for (let it = 0; it < n; it++) {
    for (let i = idx.length - 1; i > 0; i--) { const j = (rnd() * (i + 1)) | 0, t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    const a = idx.slice(0, m).map((i) => pool[i]), b = idx.slice(m).map((i) => pool[i]), q = energy(a, b).norm; sum += q; if (q >= r0.norm - 1e-12) ge++;
  }
  return { p: ge / n, mean: sum / n };
}
// spread = mean pairwise cosine distance inside one window (vectors need not be unit: normalised here; zero vectors skipped)
export function spread(X) {
  const U = X.map((v) => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s); return s > 0 ? Array.from(v, (x) => x / s) : null; }).filter(Boolean);
  if (U.length < 2) return null; let s = 0, n = 0;
  for (let i = 0; i < U.length; i++) for (let j = i + 1; j < U.length; j++) { let d = 0; for (let k = 0; k < U[i].length; k++) d += U[i][k] * U[j][k]; s += 1 - d; n++; }
  return s / n;
}
// motion = round(100 log((E_now + .05) / (median(prev 3 E) + .05))); Es = raw (clamped) energies of consecutive window pairs, null = no valid energy for that pair (a window with < 2 events: never a fabricated 0);
// needs the LAST 4 energies all valid (= 5 consecutive windows with >= 2 events each), else null
export function motion(Es) {
  if (Es.length < 4) return null; const l4 = Es.slice(-4); if (!l4.every((x) => typeof x === 'number' && Number.isFinite(x))) return null; const now = l4[3], p = l4.slice(0, 3).sort((a, b) => a - b)[1];
  return Math.round(100 * Math.log((now + 0.05) / (p + 0.05)));
}
// effort = tool launches in a window counted ONCE each (ids deduplicated; a repeated copy of the same message carries the same ids). seen = optional Set shared across windows.
export function effort(events, seen) {
  const s = seen || new Set(); let n = 0;
  for (const e of events) {
    const tl = e.tools && e.tools.length ? e.tools : e.kind === 'think' || e.source === 'trace' ? [] : [{ id: e.id }];   // a feed event with no tools[] counts as one launch (unless it is a think); a trace call with no tool is no launch
    for (const t of tl) { const key = t.id != null ? 'i:' + t.id : 't:' + e.t_start + ':' + (t.name || ''); if (!s.has(key)) { s.add(key); n++; } }
  }
  return n;
}
// ---- recurrence (Eckmann): R[i][j] = |x_i - x_j| <= eps ; eps = quantile q of the off-diagonal distances (self-calibrated, "category thresholds" are the published ones, ours are relative)
// looping = share of recurrent points on DIAGONAL lines (len >= 2) ; dwelling = share on VERTICAL lines (len >= 2). Theiler window excludes |i-j| < 2 so adjacent windows are no 'loop' and matched sequences do not overlap.
export function recurrence(M, q = 0.3, theiler = 2, minLen = 2) {
  const n = M.length; if (M.filter(Boolean).length < 4) return null;   // proof-1202 c3 Codex #4: M keeps every window POSITION; a null row (an empty window) is MASKED: never recurrent, never a neighbour, so a quiet gap is not closed up into adjacency
  const D = [], all = []; for (let i = 0; i < n; i++) { D[i] = []; for (let j = 0; j < n; j++) { D[i][j] = M[i] && M[j] ? dist(M[i], M[j]) : Infinity; if (j > i && M[i] && M[j]) all.push(D[i][j]); } }
  all.sort((a, b) => a - b); const eps = Math.max(all[Math.min(all.length - 1, Math.floor(q * all.length))], 1e-9);
  const R = D.map((r) => r.map((d) => d <= eps)); const ok = (i, j) => i >= 0 && j >= 0 && i < n && j < n && Math.abs(i - j) >= theiler && R[i][j];
  let tot = 0, dg = 0, vt = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (!ok(i, j)) continue; tot++;
    if (ok(i - 1, j - 1) || ok(i + 1, j + 1)) dg++;   // diagonal member: a neighbour on the diagonal (line length >= 2)
    if (ok(i - 1, j) || ok(i + 1, j)) vt++; }   // (minLen fixed at 2 by the neighbour test)
  if (!tot) return { looping: 0, dwelling: 0, eps, n: 0 };
  return { looping: dg / tot, dwelling: vt / tot, eps, n: tot };
}
// ---- LOOP detector (replaces the recurrence-quantile 'looping' reading; s27 rebuild, see workbench/LOOP-DETECTOR.md).
// CAUSAL and ABSOLUTE: at time T look at the last N calls that started before T (within W seconds) and ask whether the session is repeating itself at a fixed period.
// Two calls MATCH when they use the same tool set (tool NAMES only) and their output size and fresh-input size agree within a log tolerance.
// looping = max over lags 1..4 of the share of the last N calls that match the call `lag` earlier, times a support ramp min(1, n / minN); null below minN calls.
// A random or ordinary feed scores ~0.1 median; a polling loop (check, wait, check, wait) scores 1. Cost: N x 4 comparisons per window.
export const LOOP = { N: 12, W: 600, minN: 8, maxLag: 4, outTol: 0.15, outK: 30, freshTol: 0.3, freshK: 100, minTool: 0.3, maxAge: 120 };   // minTool: at least this share of the last N calls must name a tool (a trace with no tool names, e.g. the game feeds, cannot show a repeated TOOL sequence, so sizes alone never count as a loop)
const lsig = (e) => { const tl = e.tools && e.tools.length ? e.tools.map((t) => String(t.name || '')).sort().join('+') : ''; const pre = e.prefill != null ? e.prefill : 0, ca = e.cached != null ? e.cached : 0; return { tl, out: e.output != null ? e.output : 0, fresh: Math.max(0, pre - ca), t: e.t_start || 0, d: e.dur_s || 0 }; };
const lmatch = (a, b, P) => a.tl === b.tl && Math.abs(Math.log((a.out + P.outK) / (b.out + P.outK))) < P.outTol && Math.abs(Math.log((a.fresh + P.freshK) / (b.fresh + P.freshK))) < P.freshTol;
// evs: events sorted by t_start (any superset; only t_start < T are used). returns {score, lag, n, share} or null when fewer than minN calls fall in the window.
export function loopScore(evs, T, o) {
  const P = o ? { ...LOOP, ...o } : LOOP, L = []; for (let i = evs.length - 1; i >= 0 && L.length < P.N; i--) { const e = evs[i].e || evs[i]; if (e.t_start >= T) continue; if (e.t_start < T - P.W) break; L.push(lsig(e)); }
  L.reverse(); const n = L.length; if (n < P.minN) return null; if (L.filter((x) => x.tl).length < P.minTool * n || T - L[n - 1].t > P.maxAge) return { score: 0, share: 0, lag: 0, n };   // no tool names, or the last call is old: not looping now
  let best = 0, bl = 0; for (let lag = 1; lag <= P.maxLag; lag++) { let m = 0, k = 0; for (let j = lag; j < n; j++) { k++; if (lmatch(L[j], L[j - lag], P)) m++; } const s = k ? m / k : 0; if (s > best) { best = s; bl = lag; } }
  return { score: best * Math.min(1, n / P.N), share: best, lag: bl, n };
}
// ---- the tracker: time windows over an event stream, one reading per window, with 30-sample histories for sparklines
const SPARK = '▁▂▃▄▅▆▇█';
export function spark(arr, w = 30) { const a = arr.slice(-w).map((x) => (x == null || x !== x ? null : x)), v = a.filter((x) => x != null); if (!v.length) return ' '.repeat(Math.min(w, 1)); const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1; return a.map((x) => (x == null ? ' ' : SPARK[Math.min(7, Math.floor(((x - lo) / r) * 7.999))])).join(''); }
export class SignalTracker {
  constructor(o = {}) { this.loopOpt = o.loop || null; this.winS = o.winS || 30; this.seed = o.seed || 1; this.keep = o.keep || 64; this.reset(); }
  reset() { this.events = []; this.seenIds = new Set(); this._callIds = null; this._effSeen = null; this.wins = []; this.hist = { effort: [], focus: [], motion: [], spread: [], looping: [], dwelling: [] }; this.Es = []; this.cur = {}; this.p = null; this.lastWin = null; this.lastT = null; this.minT = -Infinity; }   // everything, including the effort ids seen and the feed clock
  // add events (dedup by id)
  add(evs, ctx) { for (const e of evs) { if (e.t_start < this.minT) continue; /* older than the kept horizon: already pruned */ if (e.id != null && this.seenIds.has('e:' + e.id)) continue; if (e.id != null) this.seenIds.add('e:' + e.id); this.events.push({ e, ctx: ctx || null }); } this.events.sort((a, b) => a.e.t_start - b.e.t_start); }
  // close all finished windows up to `now` (epoch s or any clock) ; returns number of new readings
  // bounded memory: events older than (keep + 2) windows before the current one are dropped with their dedupe ids (minT = the horizon, add() ignores anything older); the effort id set is cleared when it passes 20000
  prune() { const lim = (this.lastWin - this.keep - 2) * this.winS; if (!(lim > this.minT)) return; this.minT = lim; const kept = []; for (const x of this.events) { if (x.e.t_start >= lim) kept.push(x); else if (x.e.id != null) this.seenIds.delete('e:' + x.e.id); } this.events = kept; if (this._effSeen && this._effSeen.size > 20000) this._effSeen.clear(); }
  update(now) {
    if (!this.events.length) return 0; if (this.lastWin == null) this.lastWin = Math.floor(this.events[0].e.t_start / this.winS); let made = 0;
    const effSeen = this._effSeen || (this._effSeen = new Set());
    while ((this.lastWin + 1) * this.winS <= now) {
      const lo = this.lastWin * this.winS, hi = lo + this.winS, items = this.events.filter((x) => x.e.t_start >= lo && x.e.t_start < hi); this.lastWin++;
      const prevAll = this.events.filter((x) => x.e.t_start < lo).slice(-1)[0], vecs = []; let pr = prevAll ? prevAll.e : null;
      for (const x of items) { vecs.push(eventVec(x.e, x.ctx, pr)); pr = x.e; }
      const w = { lo, vecs, effort: effort(items.map((x) => x.e), effSeen), n: items.length }; w.mean = vecs.length ? meanVec(vecs) : null; w.spread = spread(vecs);
      const prev = this.wins[this.wins.length - 1]; let fr = null, np = null;
      if (prev && prev.vecs.length > 1 && vecs.length > 1) { fr = energy(prev.vecs, vecs); np = noiseP(prev.vecs, vecs, this.seed + this.wins.length, 100); this.Es.push(fr.E); } else if (prev) this.Es.push(null);   // no valid energy (a window with < 2 events): null, never 0
      if (this.Es.length > 64) this.Es.shift();
      w.focus = fr ? fr.norm * 1000 : null; w.noiseP = np ? np.p : null; this.wins.push(w); if (this.wins.length > this.keep) this.wins.shift();
      this.prune();
      const means = this.wins.slice(-12).map((x) => x.mean), rc = means.filter(Boolean).length >= 4 ? recurrence(means) : null, mo = motion(this.Es), lp = loopScore(this.events, hi, this.loopOpt);   // looping = the causal LOOP detector at this window's end (dwelling keeps the recurrence measure)
      const H = this.hist, push = (k, v) => { H[k].push(v); if (H[k].length > 60) H[k].shift(); };
      push('effort', w.effort); push('focus', w.focus); push('motion', mo); push('spread', w.spread == null ? null : w.spread * 1000); push('looping', lp ? lp.score : null); push('dwelling', rc ? rc.dwelling : null);
      this.cur = { effort: w.effort, focus: w.focus, noiseP: w.noiseP, motion: mo, spread: w.spread == null ? null : w.spread * 1000, looping: lp ? lp.score : null, loopLag: lp ? lp.lag : null, loopCalls: lp ? lp.n : 0, dwelling: rc ? rc.dwelling : null, windows: this.wins.length, valid: means.filter(Boolean).length, n: w.n }; made++;
    }
    return made;
  }
}
const meanVec = (V) => { const m = new Float64Array(V[0].length); for (const v of V) for (let i = 0; i < m.length; i++) m[i] += v[i]; for (let i = 0; i < m.length; i++) m[i] /= V.length; return m; };
export const SIGNALS = [['effort', 'effort', 'calls/win'], ['focus', 'focus change', 'x1000'], ['motion', 'motion', 'x100 log'], ['spread', 'spread', 'x1000'], ['looping', 'looping', '0..1'], ['dwelling', 'dwelling', '0..1']];
