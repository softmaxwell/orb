// lab11/timeline-ff.js: PURE logic shared by the timeline page (timeline.js), the embedded orb's ?sync=1 path (replay.js) and their Node tests (timeline-ff.test.mjs). No DOM.
//  - createPlayer: the orb's TRACE CLOCK is its own simulated time. It advances ONLY by the dt the engine actually consumed (pump(ahead) is called once per engine step), so it is
//    the engine's real simulated time, never a wall-clock guess; a paused engine does not pump, so a pause freezes it exactly and a resume continues without any re-seek.
//  - fast-forward: a seek replays the events in fixed 1/60 s engine steps without rendering (the host calls the page's own advance(n)), from the session start while that is affordable
//    (exact), else from `ffStartOf` (a warm-up before the target that holds at least FF_MIN_CALLS calls, so the context / dye / swirl are rebuilt, reported as approximate).
//    A forward seek of at most FF_CONT_MAX s CONTINUES from the true state instead of restarting.
//  - clock compensation (orbNowOf / syncVerdict), the paced playhead, the scrub-bar resolution.
import { deepClone, approxBytes } from './snapshot.js';
export const FF_DT = 1 / 60, FF_WARM = 60, FF_MIN_CALLS = 3, FF_CAP = 400, FF_BUDGET_MS = 20000, FF_CONT_MAX = 240, FF_DEFAULT_MS = 3;

// start time of a fast-forward that ends at t. callTs: sorted call start times (s). exact = it starts at the session start (nothing is missing).
// The warm-up is `warm` s long but reaches back to the FF_MIN_CALLS-th latest call (so the context the orb holds is rebuilt), never further than `cap` s.
export function ffStartOf(callTs, t, { warm = FF_WARM, minCalls = FF_MIN_CALLS, cap = FF_CAP } = {}) {
  let n = 0; while (n < callTs.length && callTs[n] <= t) n++;
  if (n < minCalls) return { s0: 0, exact: true };
  let s0 = Math.min(t - warm, callTs[n - minCalls]); s0 = Math.max(s0, t - cap, 0);
  return s0 < 1 ? { s0: 0, exact: true } : { s0, exact: false };
}
// the fast-forward affordable in budgetMs at msPerStep per 1/60 s engine step (measured by the orb): the whole run from the session start when it fits, else a warm-up of as many
// seconds as fit (20 s .. FF_CAP). The swirl has a memory of a few minutes, so the longer the warm-up the closer to the straight replay (see timeline-ff.test.mjs for the measured error).
export function ffWindow(callTs, t, msPerStep = FF_DEFAULT_MS, budgetMs = FF_BUDGET_MS) {
  if (Math.ceil(t / FF_DT) * msPerStep <= budgetMs) return { s0: 0, exact: true, steps: Math.ceil(t / FF_DT), warm: t };
  const warm = Math.max(20, Math.min(FF_CAP, budgetMs / msPerStep * FF_DT)), w = ffStartOf(callTs, t, { warm, cap: Math.min(FF_CAP, 2 * warm) });   // reaches back to the 3rd latest call, but at most twice the warm-up
  return { ...w, steps: Math.ceil((t - w.s0) / FF_DT), warm: t - w.s0 };
}

// WaveEngine.reset() leaves the band / track / arm state, the event counters and the random seed behind (a reset engine is not a fresh one), so a replay from the session start would depend on
// what was shown before. hardResetEngine puts EVERY field back to a new engine's, keeping only what the page configured (parameters, layer sizes, replay flags).
const KEEP = new Set(['p', 'layerTok', 'layerFrac', 'evSpeed', 'histFreeze', 'freeze', 'extOm']);
export function hardResetEngine(E) {
  const fresh = new E.constructor(); for (const k of Object.keys(E)) if (!KEEP.has(k) && typeof E[k] !== 'function') delete E[k];   // own functions = debugstate's ledger wrappers of push / reset: kept, or the ledger would stop recording after a reset
  for (const k of Object.keys(fresh)) if (!KEEP.has(k)) E[k] = fresh[k];
  if (E.__ledger) { E.__ledger.clear(); E.__ledger.seq = 0; }
  return E;
}

// The orb's trace clock + the events it pushes, advanced in lock step with the engine. host.emit(item, engineStartT, callStartEngineT) pushes one event.
export function createPlayer({ calls, buildPlan, emit }) {
  let plan = [], i = 0, syncT = 0, from = 0, exact = true, MAXP = 64;
  const api = {
    get t() { return syncT; }, get from() { return from; }, get exact() { return exact; }, get ready() { return plan.length > 0; },
    begin(s0) { ({ plan } = buildPlan(calls, s0)); from = s0; syncT = s0; i = 0; exact = s0 === 0; return plan.length; },   // calls active at s0 are carried in by buildPlan
    snap() { return { syncT, i, from }; },   // the player's state: its clock and how many plan items were pushed (the plan itself is a pure function of `from`)
    restoreSnap(c) { if (!plan.length || c.from !== from) api.begin(c.from); syncT = c.syncT; i = c.i; exact = from === 0; },
    canContinue(t) { return plan.length > 0 && t >= syncT - 1e-9 && t - syncT <= FF_CONT_MAX; },
    stepsTo(t, dt = FF_DT) { return Math.max(0, Math.ceil((t - syncT) / dt - 1e-6)); },
    // one engine step of `ahead` engine seconds at `speed` trace-seconds per engine second: events whose start falls inside it are pushed at their exact scheduled engine time
    pump(ahead, speed, engT) { const t1 = syncT + ahead * speed; let n = 0;
      while (n < MAXP && i < plan.length) { const p = plan[i], tt = from + p.at; if (!(tt <= t1 + 1e-9)) break; emit(p, engT + Math.max(0, tt - syncT) / speed, engT + (from + p.call.at - syncT) / speed); n++; i++; }
      syncT = t1; return n; },
  };
  return api;
}

// ---------- clock compensation ----------
// orb clock reading { t, wall (ms, absolute), playing, speed }: the trace time NOW is the reading plus the time that passed since, at the orb's speed, while it plays
export const orbNowOf = (clk, nowMs) => (clk ? clk.t + (clk.playing ? Math.max(0, nowMs - clk.wall) / 1000 * (clk.speed || 1) : 0) : null);
export const syncTol = (speed) => 0.5 + 0.25 * Math.max(1, speed);   // s: the readings are 10 Hz, the playhead is drawn at 60 Hz
// verdict for the "orb synced" badge: d = orb (age-compensated) minus playhead; ok only when the engine is not rebuilding, agrees on play state, is within tolerance and the reading is fresh
export function syncVerdict({ clk, nowMs, playT, playOn, speed }) {
  if (!clk) return { ok: false, d: null, why: 'loading' };
  const on = orbNowOf(clk, nowMs), d = on - playT, age = nowMs - clk.wall;
  if (clk.settling) return { ok: false, d, on, why: 'settling' };
  if (age > 1500) return { ok: false, d, on, why: 'stale' };
  if (!!clk.playing !== !!playOn) return { ok: false, d, on, why: 'state' };
  if (Math.abs(d) > syncTol(playOn ? speed : 1)) return { ok: false, d, on, why: d < 0 ? 'behind' : 'ahead' };
  return { ok: true, d, on, why: 'ok' };
}
// an automatic corrective re-seek is rare: only a large disagreement, never more than once per RESEEK_COOL ms (4x / 16x drift, slow GPUs and stale readings never trigger it)
export const RESEEK_COOL = 8000;
export const needReseek = ({ d, speed, lastSeekMs, nowMs, settling }) => !settling && d != null && Math.abs(d) > 6 * Math.max(1, speed) && nowMs - lastSeekMs > RESEEK_COOL;
// the playhead never runs ahead of an orb that cannot keep up (slow GPU): it waits at most LEAD s ahead of the orb's own simulated time
export const pacedPlayT = (playT, orbNow, speed, lead = 0.5) => (orbNow == null ? playT : Math.min(playT, orbNow + lead * Math.max(1, speed)));

// ---------- scrub bar resolution ----------
export const scrubMax = (span) => Math.min(2000000, Math.max(1000, Math.ceil(span * 10)));   // <= 0.1 s per step whatever the session length (a 40 h session: 1.5 M steps over 147 k s)
export const scrubToT = (v, lo, hi) => { const m = scrubMax(hi - lo); return lo + Math.max(0, Math.min(m, +v)) / m * (hi - lo); };
export const tToScrub = (t, lo, hi) => Math.round((Math.max(lo, Math.min(hi, t)) - lo) / Math.max(1e-9, hi - lo) * scrubMax(hi - lo));

// ---------- EXACT SEEK: page-level snapshot + the checkpoint store ----------
// h = { E (WaveEngine), orb (createGLOrb), basis (dash.js CHAIN_BASIS: the chain frame's transport and calibration state), SP (the player) }. A snapshot = every piece of simulation state the page's update() integrates; see
// waves.js WaveEngine.snapshot, fluid-gpu.js snapshot (CPU side of the orb: bands, swirl, surface, dye, rings, ledger ...; the dots' GPU textures are re-laid at rest) and states.js. `pool` (the basis' scratch buffers) is not state.
export const pageSnapshot = (h) => ({ E: h.E.snapshot(), orb: h.orb.snapshot(), basis: deepClone(Object.fromEntries(Object.entries(h.basis || {}).filter(([k]) => k !== 'pool'))), sp: h.SP.snap() });
export function pageRestore(h, s) {
  h.E.restore(s.E); h.orb.restoreSnapshot(s.orb); h.SP.restoreSnap(s.sp);
  if (h.basis) { const c = deepClone(s.basis); for (const k of Object.keys(h.basis)) if (k !== 'pool') delete h.basis[k]; Object.assign(h.basis, c); }
  return h;
}
// the checkpoint store: snapshots at (about) every `every` s of trace time, kept sorted; past `max` entries every other one is dropped and `every` doubles (bounded memory on a 40 h session).
export const CK_EVERY = 10, CK_MAX = 400;
export function createCheckpoints({ every = CK_EVERY, max = CK_MAX } = {}) {
  let list = [], step = every;
  return {
    get list() { return list; }, get every() { return step; }, get n() { return list.length; }, get last() { return list.length ? list[list.length - 1] : null; },
    get bytes() { return list.reduce((a, c) => a + (c.bytes || 0), 0); },
    nearest(t) { let lo = -1; for (let k = 0; k < list.length && list[k].t <= t + 1e-9; k++) lo = k; return lo >= 0 ? list[lo] : null; },   // the latest checkpoint at or before t
    due(t) { const l = this.last; return !l || t >= l.t + step - 1e-9; },
    nextAt() { const l = this.last; return l ? l.t + step : 0; },   // the trace time the next checkpoint is due
    add(t, snap, bytes = approxBytes(snap)) {
      const l = this.last; if (l && t <= l.t + 1e-6) { if (Math.abs(t - l.t) <= 1e-6) return false; list = list.filter((c) => c.t < t); }   // a checkpoint is only ever appended in time order
      list.push({ t, snap, bytes });
      if (list.length > max) { list = list.filter((c, k) => k % 2 === 0); step *= 2; }
      return true;
    },
    clear() { list = []; step = every; },
  };
}

// the seek planner: how to land the orb exactly at t. `clean` = the live state was made ONLY by fixed 1/60 s fast-forward steps since the last restore / reset (no free play at the page's own variable dt), so continuing it equals a straight replay.
// continue = step on from the live state; restore = put the nearest checkpoint at or before t back and step on from it (exact: the same fixed steps from a state that is bit-identical to the straight replay's); approx = neither fits the budget (the caller falls back to ffWindow's warm-up and says "approximate").
export function planSeek({ ck, SP, t, clean, msStep = FF_DEFAULT_MS, budgetMs = FF_BUDGET_MS }) {
  const from = (t0) => Math.max(0, Math.ceil((t - t0) / FF_DT - 1e-6)), c = ck.nearest(t), sc = SP.ready && clean && SP.canContinue(t) ? from(SP.t) : Infinity, sr = c ? from(c.t) : Infinity;
  if (sc <= sr && sc * msStep <= budgetMs) return { how: 'continue', steps: sc };
  if (sr * msStep <= budgetMs) return { how: 'restore', ck: c, steps: sr };
  if (sc * msStep <= budgetMs) return { how: 'continue', steps: sc };
  return { how: 'approx', steps: Math.min(sc, sr) };
}
// the next chunk of a fast-forward to t: at most maxK steps, never past t, and (when recording) ending at the step where the next checkpoint falls due, so checkpoints land at ~every s of trace time
export function chunkSteps(SP, ck, t, maxK, record) {
  let k = Math.max(0, Math.min(SP.stepsTo(t), maxK)); if (record && k > 0) { const kb = Math.ceil((ck.nextAt() - SP.t) / FF_DT - 1e-6); if (kb >= 1) k = Math.min(k, kb); } return k;
}
