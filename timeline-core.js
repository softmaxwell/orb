// lab11/timeline-core.js: the PURE logic of the session timeline (timeline.html / timeline.js), no DOM, so Node tests it (timeline.test.mjs).
// Everything here works on one bundle S (timeline-data/<id>.json, see TIMELINE-README.md) on the trace clock (seconds since the session's first call).
//   prep(S)              lo / hi, sorted errors, activity transitions, rating-state changes, idle gaps
//   interestingWindow(S) the default view: the densest window (calls + errors) that holds an activity change, never the full span
//   moments(S)           ranked candidate moments: burst, thrash, stuck, errors, idle-long (each { kind, t0, t1, score, label })
//   eventTimes(S)        sorted notable times for the [ / ] jumps; nextEvent(times, t, dir)
//   binCalls / binTools  per-pixel-bin aggregation for the zoomed-out level of detail
//   aggregates(S, a, b)  window numbers (calls, calls / min, tokens, tool mix, errors, intention mix, perceived means)
//   readoutModel(S, t)   point values at t for the readout ("no call in progress (idle N s)" in gaps; "no data" where a lane has none)
//   exportWindow(...)    the selected window as JSON, ALLOW-LISTED fields only (numbers, enums, generic tool names, ids)
//   parseHash / makeHash deep links  #s=<id>&t=<sec>&z=<span>[&v=<view start>][&A=..][&B=..][&sel=a-b][&n=<state name>]
//   sessionLabel(entry)  the honest, descriptive picker label from the index's focus + activity mix (no project names)
export const ORB = [   // key, PLAIN name (the Details default), plain sublabel, colour, gloss (the technical name and the jargon live here, in the hover and behind the lane's i button), technical name (the hover keeps it)
  ['push', 'how hard it pushes', 'how far its arm pokes the skin, in orb radii', '#ffc446', 'technical name "arm push": how far the tip of the orb\'s arm chain pushes the skin out, in orb radii (R; 1 R = the orb\'s radius)', 'arm push (R)'],
  ['dyeR', 'reading colour', 'cyan haze: how much it just read', '#3ddfff', 'technical name "read colour (pu)": how much cyan colour (the orb\'s sign for input being read) is still visible, in puff units (pu: 1 pu is about what one full-size 20,000-token read leaves); it fades with a 10 s time constant', 'read colour (pu)'],
  ['dyeW', 'writing colour', 'magenta haze: how much it just wrote', '#ff3ddf', 'technical name "write colour (pu)": how much magenta colour (the orb\'s sign for output being written) is still visible, in puff units (pu, as for the cyan row); 10 s fade', 'write colour (pu)'],
  ['surfE', 'how much the skin moves', 'swell plus ripples, in relative units', '#e2e8f0', 'technical name "skin motion (au)": how much the orb\'s skin is moving: the energy of its slow swell plus its ripples, in arbitrary units (au): only comparable within one session', 'skin motion (au)'],
  ['ring', 'ripple height', 'how tall the ripples are, in orb radii', '#93c5fd', 'technical name "ring rms (R)": typical height of the ring-shaped ripples on the skin (the root-mean-square of the ripple height), in orb radii', 'ripples (R rms)'],
  ['swirl', 'how fast it turns', 'spin, in radians per second', '#a3e635', 'technical name "swirl (rad/s)": how fast the whole orb rotates, in radians per second', 'swirl (rad/s)'],
  ['ctx', 'how much it is holding in mind', 'the size of its prompt, in tokens', '#94a3b8', 'technical name "context (tok)": how much the agent is holding in its prompt: the latest call\'s prompt size, in tokens', 'context held (tokens)'],
  ['aspect', 'how egg-shaped it is', '1 = perfectly round', '#f0abfc', 'technical name "aspect": how stretched (egg-shaped) the orb is; 1 means perfectly round', 'aspect ratio'],
];
// why a channel is 0 everywhere (the gutter label): the orb's cyan read dye is made ONLY by read events (a call's fresh input tokens, prefill - cached > 0); a game / live-play stream has actions (writes) and no reads, so it is truly 0 there, not a stale lane (proof-timeline FIX-C2).
export const zeroWhy = (S, ch) => (ch === 'dyeR' && !S.calls.some((c) => c.fresh > 0) ? 'no reads in this stream' : ch === 'dyeW' && !S.calls.some((c) => c.out > 0) ? 'no writes in this stream' : null);
export const ORB_UNIT = { push: 'radii', ring: 'radii', swirl: 'rad/s', ctx: 'tokens', dyeR: 'puffs', dyeW: 'puffs', surfE: 'units', aspect: '' };   // spelled out (pass 3): radii = orb radii, puffs = colour puffs (1 = about one full 20,000-token read), units = relative units; the technical short names are in each row's hover
// STATE band colours + the ink printed on them: every pair is >= 4.5:1 (timeline.test.mjs checks); 'split' (hatched) prints its name on a dark pill instead
export const STATE_COL = { productive: '#2f9e6a', stuck: '#c2410c', looping: '#e8590c', idle_waiting: '#4a5368', split: '#8a7a2e' };
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const inkFor = (bg) => (contrast('#ffffff', bg) >= contrast('#0a0c12', bg) ? '#ffffff' : '#0a0c12');
export const clockNote = (S) => (S.lo > 1 ? `trace time: this window opens at ${fmt(S.lo)} of its source session` : '');   // 0:00 is the first call only when the session starts at the trace's own 0 (the demo window keeps its source clock)
export const stim = (c) => ({ r0: c.t, r1: c.t + 0.5, w0: c.t + 0.3, w1: c.t + 0.3 + Math.max(0.3, Number.isFinite(+c.dur) ? +c.dur : 0.5) });   // what the orb is actually given for a call (replay.js / timeline-sim.mjs): a 0.5 s read at t, the write from t + 0.3 for max(0.3, dur) s

export const STATE_NAMES = ['exploring', 'reading_around', 'deep_write', 'grinding', 'testing', 'delegating', 'waiting', 'stuck', 'thrashing', 'looping', 'idle', 'wrapping_up', 'other'];
export const MOMENT_KINDS = { burst: 'burst of calls', thrash: 'rated thrashy', stuck: 'stuck / backtracking', errors: 'error cluster', idle: 'long idle' };
const ACT_GOOD = /^[a-z_]{1,40}$/;
export const fmt = (s) => { if (!Number.isFinite(s)) return '-'; s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = Math.floor(s % 60); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
export const fmtDur = (s) => (s >= 5400 ? (s / 3600).toFixed(1) + ' h' : s >= 3600 ? `1 h ${Math.round((s - 3600) / 60)} min` : s >= 600 ? Math.round(s / 60) + ' min' : s >= 90 ? +(Math.round(s / 30) / 2).toFixed(1) + ' min' : Math.round(s) + ' s');
export const kfmt = (n) => (!Number.isFinite(n) ? '-' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n)));
export const human = (k) => String(k || '').replace(/_/g, ' ');
const lb = (arr, x, key) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (key(arr[m]) < x) lo = m + 1; else hi = m; } return lo; };   // first index with key >= x

export function prep(S) {
  if (S.__prep) return S;
  S.lo = S.clock.t0; S.hi = S.clock.t1;
  S.calls = [...S.calls].sort((a, b) => a.t - b.t); S.tools = [...(S.tools || [])].sort((a, b) => a.t - b.t);
  if (S.actions) S.actions = [...S.actions].sort((a, b) => a.t - b.t);
  S.maxIn = Math.max(1, ...S.calls.map((c) => c.fresh)); S.maxOut = Math.max(1, ...S.calls.map((c) => c.out));
  S.errors = S.actions ? S.actions.filter((a) => a.result === 'error' || a.result === 'cancelled' || a.result === 'timeout').map((a) => a.t) : S.tools.filter((e) => e.ok === false).map((e) => e.t);
  S.transitions = [];   // { t, from, to, lane }
  if (S.activity) for (let i = 1; i < S.activity.length; i++) { const p = S.activity[i - 1], q = S.activity[i]; if (p.activity !== q.activity) S.transitions.push({ t: q.t0, from: p.activity, to: q.activity, lane: 'activity' }); }
  if (S.ratings) { let prev = null; for (const w of S.ratings) { if (!w.log) continue; if (prev && prev.log.state !== w.log.state && Math.abs(w.t0 - prev.t1) < 1) S.transitions.push({ t: w.t0, from: prev.log.state, to: w.log.state, lane: 'perceived' }); prev = w; } }
  if (S.actions) for (const a of S.actions) if (a.tier === 'deep') S.transitions.push({ t: a.t, from: 'acting', to: 'deep decision', lane: 'brain' });   // play: each deep brain decision is a re-plan point
  S.transitions.sort((a, b) => a.t - b.t);
  S.gaps = [];   // idle gaps between calls (nothing running), seconds
  let busy = -Infinity; for (const c of S.calls) { if (Number.isFinite(busy) && c.t - busy > 60) S.gaps.push({ t0: busy, t1: c.t }); busy = Math.max(busy, c.t + c.dur); }
  S.cuts = []; { const cap = S.clock.gap_cap_s; if (cap > 0) for (const g of S.gaps) if (Math.abs(g.t1 - g.t0 - cap) < 3) S.cuts.push({ t0: g.t0, t1: g.t1 }); }   // the extractor shortened every pause > cap to exactly cap: those idle gaps ARE the cut places
  // chMax.zero: true when a channel is 0 everywhere (live play has no read dye): its scale is 1 only to draw a line, and the gutter says "always 0"
  S.chMax = {}; for (const [k] of ORB) { let m = 0, lo = Infinity; for (const sp of S.orb.spans) for (const v of sp.ch[k]) { if (v > m) m = v; if (v < lo) lo = v; } for (const r of (S.orb.ff && S.orb.ff.rest) || []) for (const v of (k === 'swirl' ? r.sw : [restVal(r, k, r.t0)])) { if (v > m) m = v; if (v < lo) lo = v; } S.chMax[k] = { lo: k === 'aspect' ? Math.min(1, lo) : 0, hi: m || 1, zero: m === 0 }; }
  S.__prep = true; return S;
}
const countIn = (sorted, a, b) => lb(sorted, b, (x) => x) - lb(sorted, a, (x) => x);

export function defaultSpan(S) { const span = S.hi - S.lo; return Math.min(180, span * 0.5); }
export function interestingWindow(S) {   // the densest window (calls + 4 x errors) holding an activity / state change; never [lo, lo + span] by construction unless the data starts there
  prep(S); const W = defaultSpan(S), ts = S.calls.map((c) => c.t), tr = S.transitions.map((x) => x.t);
  let best = null;
  for (let pass = 0; pass < 2 && !best; pass++) for (const a0 of ts) {
    const a = Math.max(S.lo, Math.min(S.hi - W, a0 - W * 0.15)), b = a + W, nTr = countIn(tr, a + W * 0.1, b - W * 0.1);
    if (pass === 0 && tr.length && !nTr) continue;
    const sc = countIn(ts, a, b) + 4 * countIn(S.errors, a, b) + (nTr ? 3 : 0);
    if (!best || sc > best.sc) best = { a, b, sc, nTr };
  }
  if (!best) best = { a: S.lo + (S.hi - S.lo - W) / 2, b: S.lo + (S.hi - S.lo + W) / 2, sc: 0, nTr: 0 };
  const inTr = S.transitions.find((x) => x.t >= best.a && x.t <= best.b);
  return { a: best.a, b: best.b, t: inTr ? inTr.t : (best.a + best.b) / 2, why: inTr ? `busiest ${fmtDur(W)} with a change (${human(inTr.from)} → ${human(inTr.to)})` : `busiest ${fmtDur(W)}` };
}

const PER_KIND = 4;   // at most this many moments of one kind, so one kind never fills the ranked list
export function moments(S, max = 14) {
  prep(S); const out = [], ts = S.calls.map((c) => c.t), W = Math.min(180, (S.hi - S.lo) / 3);
  // bursts: the top non-overlapping W windows by call count, relative to the session's mean rate
  const wins = ts.map((t) => ({ t0: t, t1: t + W, n: countIn(ts, t, t + W) })).sort((a, b) => b.n - a.n), mean = ts.length / Math.max(1, S.hi - S.lo) * W;
  for (const w of wins) { if (out.filter((m) => m.kind === 'burst').length >= 3) break; if (w.n < Math.max(4, 2 * mean) || out.some((m) => m.kind === 'burst' && w.t0 < m.t1 && w.t1 > m.t0)) continue; out.push({ kind: 'burst', t0: w.t0, t1: Math.min(S.hi, w.t1), score: Math.min(1, 0.5 + w.n / Math.max(1, 6 * mean)), label: `${w.n} calls in ${fmtDur(W)} (${(w.n / W * 60).toFixed(1)}/min)` }); }
  if (!out.length && wins.length) { const w = wins[0]; out.push({ kind: 'burst', t0: w.t0, t1: Math.min(S.hi, w.t1), score: 0.5, label: `${w.n} calls in ${fmtDur(W)} (busiest stretch)` }); }
  // thrash: rated windows at 1 or 2 on the 1 (thrash) .. 7 (chill) scale (3 is mid-low, not thrash); a session with none gets its lowest-rated window as 'lowest rated'
  for (const w of S.ratings || []) for (const g of ['log', 'vision']) { const q = w[g]; if (q && q.thrash_chill != null && q.thrash_chill <= 2) out.push({ kind: 'thrash', t0: w.t0, t1: w.t1, score: 0.55 + (3.5 - q.thrash_chill) / 5, label: `${g === 'log' ? 'log' : 'vision'} raters: ${q.thrash_chill} of 7 (${human(q.state)})` }); }
  if (!out.some((m) => m.kind === 'thrash')) { let lo = null; for (const w of S.ratings || []) for (const g of ['log', 'vision']) { const q = w[g]; if (q && q.thrash_chill != null && q.thrash_chill <= 3 && (!lo || q.thrash_chill < lo.q.thrash_chill)) lo = { w, g, q }; } if (lo) out.push({ kind: 'thrash', t0: lo.w.t0, t1: lo.w.t1, score: 0.5, label: `lowest rated: ${lo.g} raters ${lo.q.thrash_chill} of 7 (${human(lo.q.state)})` }); }
  // stuck: labeler progress stuck / backtracking (adjacent segments merged), and rater states stuck / looping
  let cur = null; for (const s of S.activity || []) { const bad = s.progress === 'stuck' || s.progress === 'backtracking'; if (bad && cur && s.t0 - cur.t1 < 30) { cur.t1 = s.t1; cur.n++; } else if (bad) { cur = { t0: s.t0, t1: s.t1, n: 1, p: s.progress }; out.push(cur); } else cur = null; }
  for (const m of out) if (m.p) { Object.assign(m, { kind: 'stuck', score: Math.min(1, 0.6 + (m.t1 - m.t0) / 900), label: `labeler: ${m.p} for ${fmtDur(m.t1 - m.t0)}` }); delete m.p; delete m.n; }
  for (const w of S.ratings || []) if (w.log && (w.log.state === 'stuck' || w.log.state === 'looping')) out.push({ kind: 'stuck', t0: w.t0, t1: w.t1, score: 0.7, label: `log raters: ${w.log.state}` });
  // error clusters: 2+ errors within 60 s
  for (let i = 0; i < S.errors.length;) { let j = i; while (j + 1 < S.errors.length && S.errors[j + 1] - S.errors[j] < 60) j++; const n = j - i + 1; if (n >= 2) out.push({ kind: 'errors', t0: S.errors[i], t1: Math.max(S.errors[j], S.errors[i] + 5), score: Math.min(1, 0.45 + n / 8), label: `${n} errors in ${fmtDur(Math.max(1, S.errors[j] - S.errors[i]))}` }); i = j + 1; }
  // long idle: nothing running for over 5 min (gaps over 900 s were already shortened to 900 s in the traces)
  for (const g of S.gaps) if (g.t1 - g.t0 >= 300) out.push({ kind: 'idle', t0: g.t0, t1: g.t1, score: Math.min(0.6, 0.3 + (g.t1 - g.t0) / 3000), label: `idle ${fmtDur(g.t1 - g.t0)} (no call running)` });
  out.sort((a, b) => b.score - a.score || a.t0 - b.t0);
  const kept = []; for (const m of out) { if (kept.some((k) => k.kind === m.kind && m.t0 < k.t1 && m.t1 > k.t0) || kept.filter((k) => k.kind === m.kind).length >= PER_KIND) continue; kept.push({ ...m, score: +m.score.toFixed(3), t0: +Math.max(S.lo, m.t0).toFixed(2), t1: +Math.min(S.hi, m.t1).toFixed(2) }); if (kept.length >= max) break; }
  return kept;
}

export function eventTimes(S, ms = null) {   // [ / ] jump targets: activity / state changes, error-cluster starts, idle-gap ends, moment starts
  prep(S); const t = [...S.transitions.map((x) => x.t), ...(ms || moments(S)).map((m) => m.t0), ...S.gaps.map((g) => g.t1)];
  for (let i = 0; i < S.errors.length; i++) if (i === 0 || S.errors[i] - S.errors[i - 1] > 30) t.push(S.errors[i]);
  t.sort((a, b) => a - b); const out = []; for (const x of t) if (x >= S.lo && x <= S.hi && (!out.length || x - out.at(-1) > 1)) out.push(x); return out;
}
export const nextEvent = (times, t, dir) => (dir > 0 ? times.find((x) => x > t + 0.5) : [...times].reverse().find((x) => x < t - 0.5)) ?? null;
export const stepCall = (S, t, dir) => { const c = dir > 0 ? S.calls.find((q) => q.t > t + 0.05) : [...S.calls].reverse().find((q) => q.t < t - 0.05); return c ? c.t : null; };

export function clampView(v, lo, hi, minSpan = 5) {
  let sp = Math.max(Math.min(minSpan, hi - lo), Math.min(hi - lo, v.b - v.a)), a = v.a;
  if (a < lo) a = lo; if (a + sp > hi) a = hi - sp; return { a, b: a + sp };
}
export const zoomAt = (v, t, f, lo, hi, minSpan = 5) => { const sp = Math.max(Math.min(minSpan, hi - lo), Math.min(hi - lo, (v.b - v.a) * f)), a = t - (t - v.a) * sp / (v.b - v.a); return clampView({ a, b: a + sp }, lo, hi, minSpan); };

export function binCalls(S, a, b, n) {   // per bin: summed fresh-in and output tokens, call count (a call counts in the bin of its start)
  const fresh = new Float64Array(n), out = new Float64Array(n), cnt = new Uint32Array(n), w = (b - a) / n;
  for (let i = lb(S.calls, a - 1e-9, (c) => c.t); i < S.calls.length && S.calls[i].t < b; i++) { const c = S.calls[i], k = Math.min(n - 1, Math.floor((c.t - a) / w)); fresh[k] += c.fresh; out[k] += c.out; cnt[k]++; }
  return { fresh, out, cnt, w };
}
export function binTools(S, a, b, n) {   // per bin: count, errors, dominant name
  const cnt = new Uint32Array(n), err = new Uint32Array(n), names = Array.from({ length: n }, () => null), w = (b - a) / n, src = S.actions || S.tools;
  for (let i = lb(src, a - 1e-9, (e) => e.t); i < src.length && src[i].t < b; i++) { const e = src[i], k = Math.min(n - 1, Math.floor((e.t - a) / w)), nm = S.actions ? e.kind : e.name; cnt[k]++;
    if (S.actions ? (e.result === 'error' || e.result === 'cancelled' || e.result === 'timeout') : e.ok === false) err[k]++; (names[k] ||= {})[nm] = (names[k][nm] || 0) + 1; }
  return { cnt, err, top: names.map((m) => (m ? Object.entries(m).sort((x, y) => y[1] - x[1])[0][0] : null)), w };
}

const overlap = (s, a, b) => Math.max(0, Math.min(s.t1, b) - Math.max(s.t0, a));
export function aggregates(S, a, b) {
  prep(S); const dur = Math.max(1e-9, b - a), cs = S.calls.filter((c) => c.t >= a && c.t < b), src = S.actions || S.tools, ev = src.filter((e) => e.t >= a && e.t < b);
  const tools = {}; for (const e of ev) { const k = S.actions ? e.kind : e.name; tools[k] = (tools[k] || 0) + 1; }
  const errors = ev.filter((e) => (S.actions ? e.result === 'error' || e.result === 'cancelled' || e.result === 'timeout' : e.ok === false)).length;
  const intent = {}; let lab = 0; for (const s of S.activity || []) { const o = overlap(s, a, b); if (o > 0) { intent[s.activity] = (intent[s.activity] || 0) + o; lab += o; } }
  for (const k in intent) intent[k] = +(intent[k] / lab).toFixed(3);
  const mean = (g) => { let s = 0, w = 0; for (const r of S.ratings || []) { const q = r[g], o = overlap(r, a, b); if (q && q.thrash_chill != null && o > 0) { s += q.thrash_chill * o; w += o; } } return w ? +(s / w).toFixed(2) : null; };
  const states = {}; let ratedS = 0, ratedN = 0; for (const r of S.ratings || []) { const o = overlap(r, a, b); if (o > 0 && (r.log || r.vision)) { ratedS += o; ratedN++; } if (r.log && o > 0) states[r.log.state] = (states[r.log.state] || 0) + 1; }
  return { t0: +a.toFixed(2), t1: +b.toFixed(2), dur: +dur.toFixed(2), calls: cs.length, calls_per_min: +(cs.length / dur * 60).toFixed(2), tokens_in: cs.reduce((x, c) => x + c.fresh, 0), tokens_cached: cs.reduce((x, c) => x + (c.cached || 0), 0), tokens_out: cs.reduce((x, c) => x + c.out, 0),
    tool_calls: ev.length, errors, error_rate: ev.length ? +(errors / ev.length).toFixed(3) : 0, tools: Object.fromEntries(Object.entries(tools).sort((x, y) => y[1] - x[1])),
    intent: Object.fromEntries(Object.entries(intent).sort((x, y) => y[1] - x[1])), intent_covered: +(lab / dur).toFixed(3), rated_windows: ratedN, rated_covered: +Math.min(1, ratedS / dur).toFixed(3), perceived_log_mean: mean('log'), perceived_vision_mean: mean('vision'), log_states: states };
}

export const SLACK = 0.5;   // the 2 Hz samples and the rest intervals are rounded to the nearest half second: a lookup within one such step of an edge belongs to that edge (no false data hole at a call start)
export const restAt = (S, t) => ((S.orb.ff && S.orb.ff.rest) || []).find((r) => t >= r.t0 - SLACK && t < r.t1 + SLACK) || null;
export const restVal = (r, k, t) => { if (k === 'push' || k === 'dyeR' || k === 'dyeW') return 0; if (k !== 'swirl') return r[k] ?? null; const x = (t - r.t0) * r.hz, i = Math.floor(x), a = r.sw[Math.min(i, r.sw.length - 1)], b = r.sw[Math.min(i + 1, r.sw.length - 1)]; return a == null ? null : +(a + (b - a) * (x - i)).toFixed(4); };
export const orbVal = (S, k, t) => { const hz = S.orb.hz; for (const sp of S.orb.spans) { const i = Math.floor((t - sp.t0) * hz); if (i >= 0 && i < sp.n) return sp.ch[k][i]; } const r = restAt(S, t); if (r) return restVal(r, k, Math.max(r.t0, Math.min(r.t1, t))); for (const sp of S.orb.spans) { const i = Math.floor((t - sp.t0) * hz); if (i >= -hz * SLACK && i < sp.n + hz * SLACK) return sp.ch[k][Math.max(0, Math.min(sp.n - 1, i))]; } return null; };   // in a coasted idle stretch: the settled values (swirl interpolated at 0.1 Hz); outside any data: null = "no data"
export function readoutModel(S, t) {
  prep(S); const live = S.calls.filter((q) => t >= q.t && t < stim(q).w1), prev = [...S.calls].reverse().find((q) => stim(q).w1 <= t), next = S.calls.find((q) => q.t > t);   // a call runs over the interval the orb is given (stim): its write ends 0.3 s after the logged end, and a 0-length call still lasts 0.3 s
  const calls = live.length ? { live: live.length, call: live.at(-1) } : { live: 0, idle: prev ? t - stim(prev).w1 : null, next: next ? next.t - t : null };
  const src = S.actions || S.tools, near = src.filter((e) => e.t <= t && e.t > t - 30).slice(-8);
  const act = S.activity ? (S.activity.find((s) => t >= s.t0 && t < s.t1) || null) : undefined;
  const rate = S.ratings ? (S.ratings.filter((q) => t >= q.t0 && t < q.t1).pop() || null) : undefined;
  const orb = {}; for (const [k] of ORB) orb[k] = orbVal(S, k, t);
  return { t, calls, near, act, rate, orb, orbRest: !!restAt(S, t), orbNone: orb.push == null };
}

const pick = (o, ks) => Object.fromEntries(ks.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const pickG = (q) => (q ? pick(q, ['n', 'state', 'states', 'thrash_chill', 'focus_scatter', 'confidence_hedging']) : null);
export const EXPORT_KEYS = ['format', 'session', 'lane_class', 'focus', 'range', 'est_timing', 'state_name', 'labels', 'pins', 'aggregates', 'calls', 'tools', 'actions', 'activity', 'ratings', 'orb'];
export function exportWindow(S, a, b, meta = {}) {   // allow-listed fields only: numbers, enums, generic tool names, ids; no text
  prep(S); const inR = (t) => t >= a && t < b, ov = (s) => s.t1 > a && s.t0 < b;
  const orb = { hz: S.orb.hz, channels: ORB.map((o) => o[0]), samples: [] };
  if (b - a > 7200) orb.omitted = 'window longer than 7200 s: orb samples left out (export a shorter range)';   // never an empty array without a reason
  else {
    for (const sp of S.orb.spans) for (let i = 0; i < sp.n; i++) { const t = sp.t0 + i / S.orb.hz; if (inR(t)) orb.samples.push([+t.toFixed(2), ...ORB.map(([k]) => sp.ch[k][i])]); }
    // codex tl3 #4: the coasted idle stretches (orb at rest, ff.rest) are exported too, sampled at the same 2 Hz from their rest values (what the screen and the readout show), and listed in rest_ranges
    orb.rest_ranges = [];
    for (const q of (S.orb.ff && S.orb.ff.rest) || []) { if (q.t1 <= a || q.t0 >= b) continue; orb.rest_ranges.push([+Math.max(a, q.t0).toFixed(2), +Math.min(b, q.t1).toFixed(2)]);
      for (let t = Math.ceil(Math.max(a, q.t0) * S.orb.hz) / S.orb.hz; t < Math.min(b, q.t1) - 1e-9; t += 1 / S.orb.hz) orb.samples.push([+t.toFixed(2), ...ORB.map(([k]) => restVal(q, k, t))]); }
    orb.samples.sort((x, y) => x[0] - y[0]); }
  const name = STATE_NAMES.includes(meta.state_name) ? meta.state_name : null;
  return { format: 'orb-timeline-window/1', session: S.id, lane_class: LANE_PUBLIC[S.lane_class] || S.lane_class, focus: meta.focus && ACT_GOOD.test(meta.focus) ? meta.focus : null, range: { t0: +a.toFixed(2), t1: +b.toFixed(2) }, est_timing: !!S.clock.est_timing, state_name: name, labels: (meta.names || []).filter((x) => STATE_NAMES.includes(x.n) && x.t1 > a && x.t0 < b).slice(0, NAME_MAX).map((x) => ({ t0: +x.t0.toFixed(2), t1: +x.t1.toFixed(2), state: x.n })),
    pins: (meta.pins || []).filter((p) => Number.isFinite(p)).map((p) => +p.toFixed(2)), aggregates: aggregates(S, a, b),
    calls: S.calls.filter((c) => inR(c.t)).map((c) => pick(c, ['t', 'dur', 'fresh', 'cached', 'out', 'est'])),
    tools: S.actions ? [] : S.tools.filter((e) => inR(e.t)).map((e) => pick(e, ['t', 't_end', 'name', 'ok'])),
    actions: S.actions ? S.actions.filter((e) => inR(e.t)).map((e) => pick(e, ['t', 'dur', 'act', 'kind', 'tier', 'result', 'evidence', 'ae'])) : null,
    activity: S.activity ? S.activity.filter(ov).map((s) => pick(s, ['t0', 't1', 'activity', 'goal_kind', 'progress', 'confidence'])) : null,
    ratings: S.ratings ? S.ratings.filter(ov).map((w) => ({ i: w.i, t0: w.t0, t1: w.t1, log: pickG(w.log), vision: pickG(w.vision) })) : null, orb };
}

export const NAME_MAX = 24;
const parseNames = (v) => String(v || '').split('~').slice(0, NAME_MAX).map((x) => { const m = /^(-?[0-9.]+)-([0-9.]+):([a-z_]+)$/.exec(x); return m && STATE_NAMES.includes(m[3]) && +m[2] > +m[1] ? { t0: +m[1], t1: +m[2], n: m[3] } : null; }).filter(Boolean);
export function parseHash(h) {
  const q = new URLSearchParams(String(h || '').replace(/^#/, '')), num = (k) => (q.has(k) && q.get(k) !== '' && Number.isFinite(+q.get(k)) ? +q.get(k) : null);
  const sel = (q.get('sel') || '').split('-').map(Number); const n = q.get('n');
  return { s: /^[a-z0-9_-]{1,40}$/.test(q.get('s') || '') ? q.get('s') : null, t: num('t'), z: num('z'), v: num('v'), A: num('A'), B: num('B'), sel: sel.length === 2 && sel.every(Number.isFinite) && sel[1] > sel[0] ? sel : null, n: STATE_NAMES.includes(n) ? n : null, names: parseNames(q.get('names')) };
}
export function makeHash(o) {
  const p = [`s=${o.s}`, `t=${(+o.t).toFixed(1)}`, `z=${(+o.z).toFixed(1)}`]; if (o.v != null) p.push(`v=${(+o.v).toFixed(1)}`);
  if (o.A != null) p.push(`A=${(+o.A).toFixed(1)}`); if (o.B != null) p.push(`B=${(+o.B).toFixed(1)}`); if (o.sel) p.push(`sel=${o.sel[0].toFixed(1)}-${o.sel[1].toFixed(1)}`); if (o.n) p.push(`n=${o.n}`); if (o.names && o.names.length) p.push('names=' + o.names.slice(0, NAME_MAX).map((x) => `${x.t0.toFixed(1)}-${x.t1.toFixed(1)}:${x.n}`).join('~'));
  return '#' + p.join('&');
}

export const TYPE = { coding: 'Coding session', ops: 'Operations session', games_dev: 'Game-development session', game_blockgame_mind: 'Game agent, its own transcript', game_blockgame_play: 'Game agent, live play' };
export const LANE_PUBLIC = { game_blockgame_mind: 'game_agent_transcript', game_blockgame_play: 'game_agent_play' };   // the data's lane_class enums name a product: a file that leaves the page says it neutrally
const FOCUS = { code_work: 'mostly code work', commands: 'mostly running commands', delegation: 'mostly delegating to helpers', waiting: 'mostly waiting', web_research: 'mostly web research', play: 'directing in-world play', mixed: 'mixed work', unlabelled: 'no activity labels' };
export function sessionLabel(e) {   // { title, short, mix } from an index entry; generic words only
  const dur = fmtDur(e.t1 - e.t0), top = (e.mix || [])[0], pct = (x) => Math.round(x.share * 100) + ' % ' + human(x.activity);
  let title;
  if (e.demo) title = 'Coding demo window (the orb\'s standard 3-min demo)';
  else if (e.lane_class === 'game_blockgame_play') title = 'Game agent (a block-building game), live play: real in-game actions';
  else if (e.lane_class === 'game_blockgame_mind' && e.focus === 'code_work') title = 'Game agent\'s own transcript: working on its own code, not playing';
  else if (e.lane_class === 'game_blockgame_mind') title = 'Game agent\'s own transcript: ' + (FOCUS[e.focus] || 'mixed work');
  else title = (TYPE[e.lane_class] || 'Session') + ': ' + (FOCUS[e.focus] || 'mixed work');
  const mix = top ? (top.share >= 0.5 ? pct(top) : (e.mix || []).slice(0, 2).map(pct).join(', ')) : '';
  const cut = e.gaps_removed_s > 0 ? ` (+${fmtDur(e.gaps_removed_s)} of pauses cut)` : '';   // codex tl1 #4: upstream gap compression is part of the duration's meaning
  return { title, mix, dur, cut, short: `${title}${mix ? ' (' + mix + ')' : ''} · ${dur}${cut}` };
}

// ---------- SCRUB MODE (owner 2026-12-03: "i want to see the orb actions in real time as i scrub") ----------
// PURE drag-mode state machine. While the playhead is being dragged (scrub bar, lane click-drag, minimap, held step keys) the orb shows its REAL saved state at the nearest checkpoint at or before the playhead
// ('snap': a restore from memory, NO stepping); when the drag ends (release) or rests for REST_MS, ONE exact seek ('exact': restore + step to the playhead) runs and the orb continues live.
// The host calls move(t, nowMs) on every drag move, frame(nowMs) once per animation frame (coalesces: only the LATEST playhead is sent, intermediate positions are skipped), release() on pointer up.
export const SCRUB_REST_MS = 250;
export function createScrubber({ restMs = SCRUB_REST_MS } = {}) {
  let dragging = false, t = 0, dirty = false, lastMove = 0, sent = null, ended = false;
  return {
    get dragging() { return dragging; }, get t() { return t; },
    move(nt, now) { dragging = true; ended = false; t = nt; lastMove = now; dirty = dirty || nt !== sent; },
    // -> { kind: 'snap', t } | { kind: 'exact', t } | null. 'exact' ends the drag (the orb then steps from its checkpoint to t and continues live).
    frame(now) {
      if (!dragging) return null;
      if (ended || now - lastMove >= restMs) { dragging = false; dirty = false; ended = false; sent = null; return { kind: 'exact', t }; }
      if (dirty) { dirty = false; sent = t; return { kind: 'snap', t }; }
      return null;
    },
    release() { if (!dragging) return null; dragging = false; dirty = false; ended = false; sent = null; return { kind: 'exact', t }; },
  };
}
// the status line while scrubbing: honest about the offset between the playhead and the saved moment the orb shows
export function scrubStatus(playT, ckT) {
  if (ckT == null) return 'scrubbing: fetching the nearest saved orb moment';
  const d = playT - ckT;
  return `scrubbing: orb at the nearest saved moment (Δ ${Math.max(0, d).toFixed(1)} s behind the playhead)${d > SCRUB_GAP_S ? ' · saved moments are sparse here' : ''}`;
}
export const SCRUB_GAP_S = 5;   // a gap between saved moments above this is called out as sparse
