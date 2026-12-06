// lab11/replay.js: THE DEMO PATH. ?replay=<name>[&speed=N] replays a REAL recorded call trace (lab11/traces/<name>.json: calls[] {t ms, prefill, cached, output, dur_ms, tools[{id,name}]}) into the dash page's engine.
//  - SIZES AND TIMINGS ONLY: no text, no labels, no labels, arguments or paths reach the page; a tool name passes ONLY if it is on the generic the coding agent whitelist (hud.js TOOL_NAMES), else 'other'; ?toolnames=0 reduces it to an anonymous class 'c0'..'c7' by hash, used only as a feature bin; ids are fresh 'k<n>_<loop>_<j>').
//  - TIMESTAMPS SHIFTED: the trace's own clock is dropped; the replay starts at a fixed fake epoch (FAKE_EPOCH, 2026-01-05 10:00 UTC) and debugState().wall = FAKE_EPOCH + engine time, so real working hours never show.
//  - REAL TIME by default (speed 1; ?speed=4 is 4x), IDLE gaps (nothing active) longer than GAP_CAP s are shortened to GAP_CAP (idle stays visible but a 40-minute lull does not stall the demo); busy intervals and overlaps are exact (c2 Codex #2), and it LOOPS seamlessly (LOOP_GAP s of quiet, then again).
//  - Each call = a READ of the fresh tokens (prefill - cached, 20..20000) then a WRITE of the output (10..20000), carrying event.agent {tool:null, turnKind, tools, prefill, cached, output}.
// ESTIMATED TIMING (proof-1202 c6 #1): a call flagged est:true in the trace (cc_08: all 102) has RECONSTRUCTED start / duration; the flag is kept on every plan item (p.est), buildPlan().est and window.__replay.est, and the overlay says so (EST_TEXT).
// EXACTNESS (proof-1202 c1 Cause): calls are SORTED by trace time (a trace may hold an out-of-order call: cc_04 has one 116 s back; it is kept at its true position, not clamped to a gap of 0), and the plan is sorted by start time, so a later-but-due event never waits behind another (no head-of-line lateness).
//  pump(ahead) pushes every event whose start falls within the frame about to run (E.t + ahead), stamped at its SCHEDULED time (not the poll time), duration = plan dur / speed EXACTLY (no floor: speed scaling is linear); dash.js calls it every frame from update(), no 100 ms timer. Test mode: call it after __dash.advance.
//  The loop period counts LOOP_GAP of quiet from the END of the last-ending event (so the next cycle never overlaps a still-running write). While a replay is active dash.js forces pattern 'idle': the synthetic traffic never mixes with the real events.
import { toolName, toolNamesOn } from './hud.js';
import { isGameName, gameUrl, adaptGame } from './game-adapter.js';
import { ledgerOf } from './debugstate.js'; import { createPartsSource } from './parts-orb.js';   // ?parts=1: the cogent parts reach the orb from the same event stream (lab11/parts-orb.js, parts-data/<name>.json)
import { unpack as ckUnpack, stateHash as ckHash, encode as ckEncode } from './ck-codec.js'; import { lzDecode, isLz } from './ck-lz.js';
import { createPlayer, hardResetEngine, ffWindow, FF_DEFAULT_MS, FF_DT, createCheckpoints, pageSnapshot, pageRestore, planSeek, chunkSteps, playbackSteps, pickCkIdx } from './timeline-ff.js';   // ?sync=1: the true-state fast-forward and the engine-time clock (timeline-ff.js, pure + tested)
const NAMES = toolNamesOn(typeof location !== 'undefined' ? location.search : '');   // s27: real WHITELISTED generic tool names by default; ?toolnames=0 = anonymous classes c0..c7
export const FAKE_EPOCH = Date.UTC(2026, 0, 5, 10, 0, 0) / 1000, GAP_CAP = 20, LOOP_GAP = 6;
const hc = (s) => { let h = 2166136261; for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); } return (h >>> 0) % 8; };
const cl = (x, lo) => (x > 0 ? Math.min(20000, Math.max(lo, Math.round(x))) : 0);   // truth fix #1: a zero (or missing) size stays ZERO; the 20 / 10 token floors only lift a real, smaller size
// PURE: calls[] -> { plan (sorted by at, stable), period, idle: { cap, n, savedS } }. proof-1202 c2 Codex #2: ONLY genuinely IDLE intervals are compressed: a gap where NOTHING is active (the latest end of every earlier event, its read 0.5 s and its write 0.3 s + dur, is before the next start)
// that is longer than GAP_CAP is shortened to GAP_CAP. Busy intervals and true overlaps (cc_04 call 13 lasts 396 s while 12 later calls start inside it) keep their exact trace-time offsets: the old start-to-start cap kept the long durations and manufactured overlap.
export const LEAD_GAP = 3;   // proof-1202 c3 Stage #2: a leading call followed by more than LEAD_GAP s of quiet is skipped, so the demo opens on its first burst ("starts at first activity")
export function buildPlan(calls, lead = true, win = null, cap = GAP_CAP) {   // cap = Infinity: no idle compression (the timeline embed, ?sync=1 / ?noidle=1)   // win = { from, len } in trace seconds: play only [from, from+len), calls active at `from` carried in with their remaining duration
  let cs = (calls || []).map((c, i) => ({ c, i, t: (+c.t || 0) / 1000 })).sort((a, b) => a.t - b.t || a.i - b.i), plan = [], skipped = 0;
  const gone = [];   // proof-1202 c3 Codex #9: skipped leading calls are remembered so any still ACTIVE at the opening is carried in with its remaining duration (cc_04 opens inside a 342 s call: it is not deleted)
  if (win) { const to = win.from + win.len; while (cs.length && cs[0].t < win.from) gone.push(cs.shift()); cs = cs.filter((x) => x.t < to); skipped = gone.length; }
  else if (lead) { while (cs.length > 1 && cs[1].t - cs[0].t > LEAD_GAP) { gone.push(cs.shift()); skipped++; } }
  let t0 = win ? win.from : null, shift = 0, busyEnd = -Infinity, n = 0, nIdle = 0, carried = 0, endItem = null;   // s43: endItem = the plan item that ends last so far (a compressed gap after it is booked on it as gapAfter {trueS, playS})
  if (cs.length || (win && gone.length)) { const T0 = win ? win.from : cs[0].t;
    for (const { c, t } of gone) { const dur = Math.max(0.3, (Number.isFinite(+c.dur_ms) ? +c.dur_ms : 500) / 1000), left = t + 0.3 + dur - T0; if (!(left > 1e-6)) continue;   // the write (starts at t + 0.3) is still running at T0: `left` s remain
      const ws = t + 0.3, frac = Math.min(1, left / dur), tools = (Array.isArray(c.tools) ? c.tools : []).map((x, j) => ({ j, cls: 'c' + hc(String(x.name || '')), nm: toolName(x.name) || 'other' })), out = +c.output || 0; carried++;
      if (out * frac > 0) plan.push({ at: 0, k: 'W', tok: cl(out * frac, 10), dur: left, tk: tools.length ? 'tool' : 'text', tools, pre: 0, ca: 0, out: ws < T0 ? out * frac : out, n: -carried, carry: true, est: !!c.est, call: { at: 0, dur: left, pre: 0, ca: 0, out: ws < T0 ? out * frac : out, tools }, sh: 0 }); if (T0 + left > busyEnd) { busyEnd = T0 + left; if (out * frac > 0) endItem = plan[plan.length - 1]; } } }
  for (const { c, t } of cs) { if (t0 == null) t0 = t; n++;
    if (Number.isFinite(busyEnd) && t - busyEnd > cap) { shift += t - busyEnd - cap; nIdle++; if (endItem) endItem.gapAfter = { trueS: t - busyEnd, playS: cap }; }   // s43: the TRUE idle length rides on the item that opens the gap (states.js advances the idle drift at true-time rate while playback stays compressed)   // nothing active between busyEnd and t: an idle gap, compressed to GAP_CAP
    const at = t - t0 - shift, dur = Math.max(0.3, (Number.isFinite(+c.dur_ms) ? +c.dur_ms : 500) / 1000), np0 = plan.length;
    const tools = (Array.isArray(c.tools) ? c.tools : []).map((x, j) => ({ j, cls: 'c' + hc(String(x.name || '')), nm: toolName(x.name) || 'other' })), pre = +c.prefill || 0, ca = +c.cached || 0, out = +c.output || 0, tk = tools.length ? 'tool' : 'text';
    const call = { at, dur, pre, ca, out, tools };   // c-final #3: ONE feature record per CALL (shared by its R and W phases): the session-dynamics signals read this, never the render phases
    if (pre - ca > 0) plan.push({ at, k: 'R', tok: cl(pre - ca, 20), dur: 0.5, tk: 'read', tools: [], pre, ca, out: 0, n, est: !!c.est, call });
    if (out > 0) plan.push({ at: at + 0.3, k: 'W', tok: cl(out, 10), dur, tk, tools, pre: 0, ca: 0, out, n, est: !!c.est, call, ...(c.action_sized ? { action_sized: true, ae: c.ae } : {}) });
    for (let k = np0; k < plan.length; k++) plan[k].sh = shift;   // s43: trace seconds compressed away before this item
    const e1 = Math.max(t + 0.5, t + 0.3 + dur); if (e1 > busyEnd) { busyEnd = e1; if (plan.length > np0) endItem = plan[plan.length - 1]; } }   /* game events: out = ae * AE_RENDER (action-equivalents, NOT tokens; game-adapter.js) */
  plan.sort((a, b) => a.at - b.at);   // stable: equal starts keep trace order
  return { plan, est: plan.some((p) => p.est), actionSized: plan.some((p) => p.action_sized), period: plan.length ? Math.max(...plan.map((p) => p.at + p.dur)) + LOOP_GAP : 0, idle: { cap, n: nIdle, savedS: shift, skipped, carried } };
}
// the agent record the sync path stamps on every event (cycle 0, no idle compression, 1 trace s per engine s): the working-state tracker reads it. Exported so the Node rig (orb-node.mjs) stamps the SAME record.
export const syncAgent = (p, callT, names = true) => ({ tool: null, turnKind: p.tk, tools: p.tools.map((x) => ({ id: `k${p.n}_0_${x.j}`, name: names ? x.nm : x.cls })), prefill: p.pre, cached: p.ca, output: p.out, call: { id: `${p.n}_0`, t: callT, dur: p.call.dur, prefill: p.call.pre, cached: p.call.ca, output: p.call.out, tools: p.call.tools.map((x) => ({ id: `k${p.n}_0_${x.j}`, name: names ? x.nm : x.cls })) }, trueOff: (p.sh || 0), gapAfter: p.gapAfter ? { trueS: p.gapAfter.trueS, playS: p.gapAfter.playS } : null });
export const NAMES_ON = NAMES;
export const AUTO_CANDIDATES = ['cc_08', 'cc_04'];   // ?replay=auto: the richer opening wins (first-30s score; ties keep the earlier name)
export const first30 = (plan) => { const f = plan.filter((p) => p.at < 30); return { n: f.length, big: f.filter((p) => p.k === 'W' && p.tok > 4000).length }; };
export const richer = (a, b) => (a.big > 0) !== (b.big > 0) ? (a.big > 0 ? a : b) : (b.n > a.n ? b : a);   // a / b: { first30, ... }; one with a write over 4k tokens first, then more events
export const cleanName = (raw) => String(raw == null ? '' : raw).toLowerCase().replace(/[^a-z0-9_-]/g, '');   // proof-1202 c2 Steady #10: [a-z0-9_-] only, case folded (?replay=CC_04 loads cc_04)
export const SPEED_MIN = 0.1, SPEED_MAX = 16, MAX_PUSH = 64;   // ?speed clamp; at most MAX_PUSH events pushed per pump call (a bad speed or a long stall can never spin the loop)
export const clampSpeed = (x) => (Number.isFinite(x) ? Math.min(SPEED_MAX, Math.max(SPEED_MIN, x)) : 1);
const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : ''), raw = q.get('replay') || (isGameName(cleanName(q.get('trace'))) ? q.get('trace') : '') || '', name = cleanName(raw);   // ?trace=game-<hash> (opt-in, lab11/game-adapter.js)
// window.__replayState = { status: 'loading' | 'ok' | 'none', name, why }: the overlay (strip + every tier) prints "no trace: <name>" when status is 'none' (empty name, 404, bad JSON, no calls)
if (raw && typeof window !== 'undefined' && !window.__noReplay) {
  window.__replayOn = true; window.__replayEpoch = FAKE_EPOCH; window.__replayState = { status: 'loading', name: name || '(empty name)', why: '' };
  const none = (why) => { window.__replayState = { status: 'none', name: name || '(empty name)', why }; };
  const wf = q.get('from'), wl = q.get('len'), WIN = wf != null && wf !== '' && Number.isFinite(+wf) && +wf >= 0 ? { from: +wf, len: Math.max(1, +wl || 120) } : null, mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`, WINTXT = WIN ? `${mmss(WIN.from)}-${mmss(WIN.from + WIN.len)} window` : '';   // ?from=<s>&len=<s>: the trace window
  let speed = clampSpeed(+(q.get('speed') || q.get('replayspeed')) || 1);
  const SYNC = q.get('sync') === '1', PARTS_ON = q.get('parts') === '1', NOIDLE = SYNC || PARTS_ON || q.get('noidle') === '1', CAP = NOIDLE ? Infinity : GAP_CAP;   // ?sync=1: the TIMELINE embed (timeline.html): trace clock 1:1 (no idle compression, no loop), driven by postMessage {type:'orb-sync', t, speed, playing}; replies {type:'orb-clock', t, playing} every 250 ms
  let playing = true, TR = null, SP = null, ffOn = false;   // SP: the sync player (the orb's trace clock = the engine's simulated time); ffOn: a fast-forward is rebuilding the state (events at 1x)
  let plan = [], period = 0, i = 0, cyc = 0, t0 = null, savedS = 0;
  const spd = () => (SYNC ? 1 : ffOn ? 1 : speed);   // ?sync=1: the engine always runs 1 trace second per engine second in fixed 1/60 s steps; the playback SPEED is how many of those steps run per wall second (codex tl3 #2)
  const emit = (d, p, at, cyc, callT = null) => { if (SYNC) { const e = d.E.push(p.k, at, p.tok, p.dur); if (e) e.agent = syncAgent(p, callT, NAMES); return; }
    const e = d.E.push(p.k, at, p.tok, p.dur / spd()); if (e) e.agent = { tool: null, turnKind: p.tk, tools: p.tools.map((x) => ({ id: `k${p.n}_${cyc}_${x.j}`, name: NAMES ? x.nm : x.cls })), prefill: p.pre, cached: p.ca, output: p.out, call: { id: `${p.n}_${cyc}`, t: callT != null ? callT : (p.call.at + cyc * period) / spd() + t0, dur: p.call.dur / spd(), prefill: p.call.pre, cached: p.call.ca, output: p.call.out, tools: p.call.tools.map((x) => ({ id: `k${p.n}_${cyc}_${x.j}`, name: NAMES ? x.nm : x.cls })) }, trueOff: ((p.sh || 0) + cyc * savedS) / spd(), gapAfter: p.gapAfter ? { trueS: p.gapAfter.trueS / spd(), playS: p.gapAfter.playS / spd() } : null }; };   // s43: trueOff = trace s compressed away before this event (engine s), gapAfter = the true length of the compressed idle gap it opens
  // window.__replay.hashNow() = the hash of the whole simulation state (ck-codec stateHash, the tip trail blanked): the browser test compares it with the Node straight replay's (ck-build.mjs verify[]).
  // SYNC (?sync=1) law (timeline c2 fix): the orb's trace clock IS the engine's simulated time (timeline-ff.js createPlayer: it advances by the dt the engine consumed, once per step), so a pause
  // (the page's own pause: no pump, no advance) freezes the exact state and a resume continues it with no re-seek. A SEEK is a deterministic FAST-FORWARD: the engine is reset to a fresh state and
  // the events are replayed in fixed 1/60 s steps through the page's own advance(n) (no per-step render) from the session start while that fits the time budget (exact), else from a warm-up
  // before the target (>= 3 calls, up to 400 s: context, dye, ripples and swirl rebuilt, reported as approximate); a forward seek within 240 s CONTINUES from the true state. The orb then
  // freezes (paused) or plays on from exactly the landed time, and reports that time with the age of the reading (wall) so the page can compensate.
  let callTs = [], calibrated = false, msStep = FF_DEFAULT_MS, ffTok = 0, ff = null, built = { from: 0, exact: true, warm: 0 };
  const dashPause = (p) => { const d = window.__dash; if (d && d.ed && d.ed.setPaused) d.ed.setPaused(p); };
  // ?parts=1 (default: nothing here runs): the parts signals at the trace time of the step about to run, from the event rows with t <= that time only (causal, no lookahead). A trace time that jumps (a seek, a restore, the loop) re-finds the next body kick without firing the ones it skipped.
  let PS = null, pPi = 0, pDi = 0, pLast = -Infinity, pT0 = 0;
  const partsTick = (tr) => { const d = window.__dash, o = d && d.orb && d.orb.parts; if (!PS || !o || !(tr === tr)) return;
    o.set(PS.at(tr)); if (!(tr >= pLast) || tr - pLast > 1.5) { pPi = PS.bodyAfter(tr); pDi = PS.dropAfter(tr); } else { while (pPi < PS.bodyT.length && PS.bodyT[pPi] <= tr) { o.kick(PS.bodyW[pPi]); pPi++; } while (pDi < PS.dropT.length && PS.dropT[pDi] <= tr) { if (o.drop) o.drop(PS.dropW[pDi]); pDi++; } }
    pLast = tr; };
  const pumpSync = (ahead = 0) => { const d = window.__dash; if (!d || !d.E || !SP || !SP.ready) return 0; d.E.evSpeed = spd(); d.E.histFreeze = true; const n = SP.pump(ahead, spd(), d.E.t); if (PS) partsTick(SP.t); return n; };
  const nextTask = () => new Promise((r) => setTimeout(r, 0));
  const clockMsg = (ack) => { const d = window.__dash, running = !!(playing && !ff && SP && SP.ready), asked = speed;
    return { type: 'orb-clock', t: SP ? SP.t : 0, scrub: scrubState.on ? { ckT: scrubState.ckT, ms: +scrubState.ms.toFixed(1), n: scrubState.n } : null, wall: performance.timeOrigin + performance.now(), playing: running, want: playing, speed: running && pb.rate != null ? Math.min(asked, Math.max(0.05, pb.rate)) : asked, asked, rate: running && pb.rate != null ? +pb.rate.toFixed(2) : null, settling: !!ff, ack: !!ack,
      ff: ff ? { to: ff.to, progress: Math.min(1, ff.done / Math.max(1, ff.steps)), warm: ff.warm, exact: ff.exact, fetching: !!ff.fetching } : null, built, pre: PREIX ? { n: PREIX.cks.length, mb: +(PREIX.bytes / 1048576).toFixed(1), to: PREIX.cks.length ? PREIX.cks[PREIX.cks.length - 1] : 0, every: PREIX.budget } : null, ck: { n: ck.n, every: ck.every, mb: +(ck.bytes / 1048576).toFixed(1), to: ck.last ? ck.last.t : 0 } }; };
  const report = (ack) => { if (window.parent !== window && SP) window.parent.postMessage(clockMsg(ack), location.origin); };
  // EXACT SEEK, PRECOMPUTED (ck-build.mjs, run at export time in Node on the same orb code): timeline-data/ck/<replay>.ck.json lists the saved simulation states (the whole state: waves.js snapshot + fluid-gpu.js snapshot + the chain frame +
  // the player), one every few trace seconds of STEPPING COST (a busy orb often, a settled one rarely), in gzipped shards. A seek fetches the shard that holds the nearest state at or before t, restores it into the live orb and steps
  // fixed 1/60 s steps on to t: bit-identical to a straight replay from the session start (timeline-snap.test.mjs / ck-build.mjs verify), at most a couple of seconds of steps from ANY t, never from the session start. There is no warm-up
  // approximation any more: if the checkpoint file cannot be read the page falls back to a live fast-forward and says "approximate" (or, for a short session, rebuilds from the start: exact).
  // The page's own frame loop is switched off in ?sync=1 (a wrapper around requestAnimationFrame skips `frame`): every simulation step is one of OUR fixed 1/60 s steps (d.advance(k) steps k times, then renders once), so a seek, a pause and a
  // playback at 0.5x / 1x / 4x / 16x all walk the same sequence of states: the playback rate is only how many steps run per wall second (timeline-ff.js playbackSteps).
  let ck = createCheckpoints(), clean = false, PREIX = null; const pb = { acc: 0, rate: null, last: 0 }, shardC = new Map();
  const hh = () => { const d = window.__dash; return { E: d.E, orb: d.orb, basis: d.basis, SP }; };
  const snapOK = () => { const d = window.__dash; return !!(d && d.orb && d.orb.snapshot && d.orb.restoreSnapshot && d.E.snapshot && d.basis); };
  const resetTo = (d, s0) => { hardResetEngine(d.E); d.E.histFreeze = true; d.E.events.length = 0; if (d.orb && d.orb.reset) d.orb.reset(); if (d.basis) for (const k of Object.keys(d.basis)) delete d.basis[k]; SP.begin(s0); };
  let CKDIR = PARTS_ON ? 'ck-parts' : 'ck'; const ckBase = () => new URL(`timeline-data/${CKDIR}/${encodeURIComponent(name)}`, location.href).href;   // ?parts=1 has its own checkpoint sets (ck-build.mjs --parts: the parts physics is state); a session without one has no precomputed seek there (the stepping seek still works)
  const loadPreIndex = () => { const get = () => fetch(ckBase() + '.ck.json').then((r) => (r.ok ? r.json() : null)).catch(() => null), good = (j) => j && j.v === 1 && j.done && j.cks && j.cks.length; return get().then((j) => { if (good(j)) { PREIX = j; return; } if (!PARTS_ON) return; CKDIR = 'ck'; return get().then((k) => { if (good(k) && k.parts) PREIX = k; else CKDIR = 'ck-parts'; }); }); };   // ?parts=1: the ck-parts set, else the main ck set only if it was built with the parts on (index.parts); never a plain set under the parts orb
  const SHARD_KEEP = 48;   // decoded shards kept in memory (a restore from one is memory -> state); the one the playhead is in is never evicted
  function shardAt(si, near = si) {   // -> the (cached) promise of the decoded checkpoint list of shard si
    let sh = shardC.get(si);
    if (!sh) { const sp = PREIX.shards[si]; if (!sp) return null; sh = fetch(new URL(sp.f, ckBase()).href).then((r) => { if (!r.ok) throw new Error('shard'); return r.arrayBuffer(); }).then((ab) => new Response(new Blob([ab]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).then((ab) => { const u = new Uint8Array(ab); return ckUnpack(isLz(u) ? lzDecode(u) : u); });
      shardC.set(si, sh); sh.catch(() => shardC.delete(si));
      while (shardC.size > SHARD_KEEP) { let far = -1, fd = -1; for (const key of shardC.keys()) { const dd = Math.abs(key - near); if (dd > fd) { fd = dd; far = key; } } if (far === si) break; shardC.delete(far); } }
    return sh; }
  async function preFetch(t, low = false) {   // -> { ckT, snap } for the saved state a seek to t starts from, or null (low: a t before the first saved state takes the first one: scrub mode)
    if (!PREIX) return null; let k = pickCkIdx(PREIX.cks, t); if (k < 0 && low) k = 0; if (k < 0) return null; const si = Math.floor(k / PREIX.shardN); const sh = shardAt(si); if (!sh) return null;
    const list = await sh; return { ckT: PREIX.cks[k], snap: list[k - si * PREIX.shardN].get(), k };
  }
  // BACKGROUND PREFETCH (scrub mode): a session whose shards total <= PREFETCH_ALL_BYTES is fetched and decoded whole, one shard at a time (idle time, nearest the playhead first); a larger one keeps the shards around the playhead.
  const PREFETCH_ALL_BYTES = 40 * 1048576; let pfRun = false;
  async function prefetchAround(t) { if (!PREIX || pfRun) return; pfRun = true;
    try { const total = PREIX.shards.reduce((a, x) => a + (x.bytes || 0), 0), all = total <= PREFETCH_ALL_BYTES, k0 = Math.max(0, pickCkIdx(PREIX.cks, t)), s0 = Math.floor(k0 / PREIX.shardN), n = PREIX.shards.length, order = [];
      for (let d = 0; d < n; d++) { if (s0 + d < n) order.push(s0 + d); if (d && s0 - d >= 0) order.push(s0 - d); if (!all && d >= 3) break; }
      for (const si of order) { const sh = shardAt(si, s0); if (sh) { try { await sh; } catch (e) { /* retried on demand */ } } await new Promise((r) => setTimeout(r, 30)); } } finally { pfRun = false; } }
  // SCRUB (owner: the orb must follow a dragged playhead in real time): {seek:'scrub', t} restores the saved state at or before t from memory and renders it ONCE, no stepping; the latest request wins (coalesced), the exact seek follows on release.
  const scrubState = { on: false, ckT: null, ms: 0, n: 0, valid: false }; let scrubWant = null, scrubBusy = false, scrubGen = 0;
  async function scrubOne(t) { const d = window.__dash; if (!d || !SP || !SP.ready || !snapOK() || !PREIX) return false;
    ffTok++; ff = null; ffOn = false; playing = false; scrubState.on = true; const a = performance.now(), gen = scrubGen;
    const pre = await preFetch(t, true); if (!pre || gen !== scrubGen) return false;
    if (!(scrubState.valid && scrubState.ckT === pre.ckT)) { ledgerOf(d.E); pageRestore(hh(), pre.snap); built = { from: 0, exact: true, warm: 0, how: 'restore', ckT: pre.ckT, pre: true }; clean = true; d.advance(0); scrubState.valid = true; }
    scrubState.ckT = pre.ckT; scrubState.ms = performance.now() - a; scrubState.n++; (window.__scrubLog || (window.__scrubLog = [])).push({ t, ckT: pre.ckT, ms: scrubState.ms, at: performance.now() }); report(false); prefetchAround(t); return true; }
  async function scrubTo(t) { scrubWant = t; if (scrubBusy) return; scrubBusy = true;
    try { while (scrubWant != null) { const w = scrubWant; scrubWant = null; try { await scrubOne(w); } catch (e) { /* the exact seek on release still works */ } await nextTask(); } } finally { scrubBusy = false; } }
  const scrubEnd = () => { scrubGen++; scrubWant = null; scrubState.on = false; scrubState.valid = false; };
  // A seek only needs the CPU half of the orb (every number that is state: the GPU dots never feed back into it, the Node mock proves it): while the fixed steps run, every WebGL method is shadowed by a no-op on the context
  // instance (the prototype is untouched; delete restores it), so a step costs what it costs in Node (~5 ms with a moving skin, ~0.4 ms at rest) instead of a GPU pass, and the last step of the seek runs with the real GL so the frame on
  // screen is baked from the final state. The dots' own positions are not restorable anyway (re-laid at rest, see fluid-gpu.js restoreSnapshot).
  let glCtx = null;
  const glMute = (on) => { try { if (!glCtx) { const cv = document.getElementById('cv'); glCtx = cv && cv.getContext ? cv.getContext('webgl2') : null; } if (!glCtx) return false;
    if (on) { if (glCtx.__muted) return true; const P = WebGL2RenderingContext.prototype, ks = []; for (const k of Object.getOwnPropertyNames(P)) { const dsc = Object.getOwnPropertyDescriptor(P, k); if (k !== 'constructor' && k !== 'getError' && k !== 'isContextLost' && dsc && typeof dsc.value === 'function') ks.push(k); } for (const k of ks) glCtx[k] = () => undefined; glCtx.__muted = ks; }
    else if (glCtx.__muted) { for (const k of glCtx.__muted) delete glCtx[k]; glCtx.__muted = null; } return true; } catch (e) { return false; } };
  async function goTo(t, play) {
    const d = window.__dash; if (!d || !d.E || !SP || !SP.ready) return; scrubEnd(); playing = play;
    if (ff && ff.to === t) return;   // the same seek again: let the running fast-forward finish (it ends frozen or playing, as `playing` says)
    const can = snapOK(); if (!can && !SP.canContinue(t) && ff == null && window.parent !== window && !window.__replayFresh) { window.parent.postMessage({ type: 'orb-need-reload', t }, location.origin); return; }   // no snapshot API (a non-GL fallback orb): a dirty orb is rebuilt by reloading the page
    const tok = ++ffTok; ffOn = true; ff = { to: t, done: 0, steps: 1, warm: 0, exact: false, fetching: !!PREIX }; report(false);
    dashPause(false);   // (no calibration steps any more: they stepped the live orb, with the player pumping real events, BEFORE the state was reset; the cost per step is measured from the real steps below)
    let pre = null; if (can && PREIX) { try { pre = await preFetch(t); } catch (e) { pre = null; } if (tok !== ffTok) return; }
    ff.fetching = false;
    if (can && !pre && !ck.n) { resetTo(d, 0); ck.add(0, pageSnapshot(hh())); built = { from: 0, exact: true, warm: 0, how: 'start' }; clean = true; }   // no checkpoint file: the live fast-forward from the session start (exact, slow: it saves its own states as it goes)
    let how;
    if (pre) { const sc = SP.ready && clean && SP.canContinue(t) ? SP.stepsTo(t) : Infinity, sr = Math.max(0, Math.ceil((t - pre.ckT) / FF_DT - 1e-6)); if (sc <= sr) how = 'continue'; else { how = 'restore'; ledgerOf(d.E); pageRestore(hh(), pre.snap); built = { from: 0, exact: true, warm: 0, how: 'restore', ckT: pre.ckT, pre: true }; } }
    else { const plan = can ? planSeek({ ck, SP, t, clean, msStep }) : { how: SP.canContinue(t) ? 'continue' : 'approx' }; how = plan.how;
      if (how === 'restore') { pageRestore(hh(), plan.ck.snap); built = { from: 0, exact: true, warm: 0, how: 'restore', ckT: plan.ck.t }; }
      else if (how === 'approx') { const w = ffWindow(callTs, t, msStep); resetTo(d, w.s0); built = { from: w.s0, exact: w.exact, warm: +w.warm.toFixed(1), how: 'warm' }; } }
    if (how === 'continue') built = { ...built, how: 'continue' };
    const rec = can && built.exact && !pre; clean = true;
    ff.steps = Math.max(1, SP.stepsTo(t)); ff.warm = built.warm; ff.exact = built.exact; dashPause(false);
    let msSeek = 2;   // ms per muted step (measured below): the chunk size keeps one chunk near 60 ms so the page stays responsive and the status updates
    const anyMute = glMute(true); glMute(false);
    while (tok === ffTok) { const n = SP.stepsTo(t); if (n <= 0) break; const k = Math.max(1, chunkSteps(SP, ck, t, Math.max(1, Math.min(90, Math.floor(60 / Math.max(0.2, msSeek)))), rec)), a = performance.now(), fin = k >= n;
      if (d.orb) { if (anyMute && k > (fin ? 1 : 0)) { glMute(true); d.advance(fin ? k - 1 : k); glMute(false); if (fin) d.advance(1); } else d.advance(k); } else for (let j = 0; j < k; j++) { SP.pump(1 / 60, 1, d.E.t); d.E.advance(1 / 60); }
      msSeek = msSeek * 0.7 + (performance.now() - a) / k * 0.3; ff.done += k; if (rec && ck.due(SP.t)) ck.add(SP.t, pageSnapshot(hh())); report(false); await nextTask(); }
    glMute(false);
    if (tok !== ffTok) return;
    ff = null; ffOn = false; pb.acc = 0; pb.rate = null; pb.last = performance.now(); report(false);
  }
  // playback: this loop is the ONLY thing that steps the orb while it plays (the page's own frame is off): each frame it runs the fixed steps the wall clock x speed asks for (playbackSteps), at most what fits the frame budget
  function pbFrame(now) { requestAnimationFrame(pbFrame); const d = window.__dash; if (!playing || ff || !SP || !SP.ready || !d || !d.orb) { pb.last = now; return; }
    const k = playbackSteps(pb, (now - pb.last) / 1000, speed, msStep); pb.last = now; if (k > 0) { const a = performance.now(); d.advance(k); msStep = msStep * 0.8 + (performance.now() - a) / k * 0.2; } }
  if (SYNC) {
    playing = q.get('playing') === '1'; let pend = null;
    { const st = document.createElement('style'); st.textContent = '#replaybadge,#dbgchip,#dbg,#dbgtabs,#dbghud,#f3hint,#hud,#toast,#btbadge,#edBanner{display:none!important}'; (document.head || document.documentElement).appendChild(st); }   // the timeline embed shows the orb only: the page's text overlays are hidden by the page itself before its first paint (collision tl3 #4)
    const rafOrig = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => rafOrig((t) => { if (cb && cb.name === 'frame') { window.requestAnimationFrame(cb); return; } cb(t); });   // the page's own frame (variable dt) never steps or draws in ?sync=1: only the fixed steps below do
    window.addEventListener('resize', () => { const d = window.__dash; if (d && d.advance && !ff) d.advance(0); });   // a resized embed redraws its (frozen) frame
    const onMsg = (m) => { speed = clampSpeed(+m.speed || 1); const want = !!m.playing, t = Math.max(0, +m.t);
      if (m.seek === 'scrub') { scrubTo(t); return; }
      if (m.seek) goTo(t, want);
      else if (want !== playing && !scrubState.on) { playing = want; pb.acc = 0; pb.last = performance.now(); }
      report(true); };
    window.__replaySyncMsg = (m) => { if (SP && SP.ready) onMsg(m); else pend = m; };
    window.addEventListener('message', (ev) => { if (ev.origin !== location.origin) return; const m = ev.data; if (!m || m.type !== 'orb-sync' || !Number.isFinite(+m.t)) return; window.__replaySyncMsg(m); });
    setInterval(() => report(false), 100); requestAnimationFrame(pbFrame);
    const hold = () => { const d = window.__dash; if (d && d.ed && d.ed.setPaused) dashPause(false); else setTimeout(hold, 20); }; hold();   // nothing runs before the first seek: the state is a pure function of the target
    const bootT = performance.now(); window.__replaySyncStart = async () => { const d = window.__dash; if ((!d || !d.orb) && performance.now() - bootT < 4000) return setTimeout(window.__replaySyncStart, 50); await loadPreIndex(); prefetchAround(WIN ? WIN.from : 0); window.__replayFresh = true; const m = pend; pend = null; if (m) onMsg({ ...m, seek: true }); else goTo(WIN ? WIN.from : 0, playing); window.__replayFresh = false; };
  }
  const pump = (ahead = 0) => { const d = window.__dash; if (!d || !d.E || !plan.length) return 0; d.E.evSpeed = speed; d.E.histFreeze = true; /* c6 #6: an empty trace never moves the chain through the orb's own context aging */   /* c2 Cause #7: events stamp the replay speed, so their response time constants scale with it */ if (t0 == null) t0 = d.E.t; if (PS) partsTick(pT0 + (((d.E.t + ahead - t0) * speed) % Math.max(period, 1e-6))); let n = 0;
    while (n < MAX_PUSH) { const p = plan[i], at = (p.at + cyc * period) / speed + t0; if (!(at <= d.E.t + ahead)) break; if (i === 0 && cyc > 0 && d.E.__ledger) d.E.__ledger.clear(); /* final #5: a loop boundary resets the ledger (minute stats, context and the tracker's feed start the new cycle clean) */ emit(d, p, at, cyc); n++; if (++i >= plan.length) { i = 0; cyc++; } }
    return n; };
  if (!name) { console.error('[replay] empty trace name'); none('empty name'); }
  else {
    const fetchTrace = (nm) => (isGameName(nm) ? fetch(`traces/${nm}.json`).then((r) => (r.ok ? r : fetch(gameUrl(nm)))).catch(() => fetch(gameUrl(nm))) : fetch(`traces/${nm}.json`));   // a game trace served from lab11/traces/ (the timeline's copy) wins over ../dataset/traces/
    const get = (nm) => fetchTrace(nm).then((r) => { if (!r.ok && r.ok !== undefined) throw new Error('HTTP'); return Promise.resolve().then(() => r.json()).then((j) => (isGameName(nm) ? adaptGame(j) : j)).catch(() => { throw new Error('JSON'); }); });
    (name === 'auto' ? Promise.all(AUTO_CANDIDATES.map((nm) => get(nm).then((tr) => { const b = buildPlan(tr && tr.calls); return { nm, tr, f: first30(b.plan), n: b.plan.length }; }).catch(() => null))).then((rs) => { rs = rs.filter((r) => r && r.n); if (!rs.length) throw new Error('HTTP'); const w = rs.reduce((a, b) => (richer(a.f, b.f) === a.f ? a : b)); return { tr: w.tr, nm: w.nm }; }) : get(name).then((tr) => ({ tr, nm: name }))).then(({ tr, nm }) => {
    let idle, est, actionSized; ({ plan, period, idle, est, actionSized } = buildPlan(tr && tr.calls, !NOIDLE, WIN, CAP)); savedS = idle ? idle.savedS : 0; TR = tr; if (SYNC) { callTs = (tr.calls || []).map((c) => (+c.t || 0) / 1000).sort((a, b) => a - b); SP = createPlayer({ calls: tr.calls, buildPlan: (c, f) => buildPlan(c, false, { from: f, len: 1e9 }, Infinity), emit: (p, at, callAt) => { const d = window.__dash; if (d && d.E) emit(d, p, at, 0, callAt); } }); SP.begin(0); setTimeout(() => window.__replaySyncStart(), 0); } if (!plan.length) { none('no calls'); return; } window.__replayState = { status: 'ok', name: nm, why: '' };
    if (PARTS_ON) { pT0 = WIN ? WIN.from : Math.min(...(tr.calls || []).map((c) => (+c.t || 0) / 1000)); fetch(`parts-data/${encodeURIComponent(nm)}.json`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.v === 1 && Array.isArray(j.rows)) { PS = createPartsSource(j.rows); window.__partsSrc = PS; } else console.error('[replay] ?parts=1: no parts-data for ' + nm); }).catch(() => console.error('[replay] ?parts=1: parts-data failed')); }   // rows = [t_s, part, w, span_s] (workbench/parts/export-parts.mjs); without them ?parts=1 shows the plain orb
    window.__replay = { name: nm, win: WINTXT, get speed() { return speed; }, idle, est: !!est, actionSized: !!actionSized, pump: SYNC ? pumpSync : pump, sync: SYNC, get clock() { return SYNC && SP ? SP.t : null; }, get busy() { return !!ff; }, dump: () => { if (!SYNC || !SP || !snapOK()) return null; const e = ckEncode(pageSnapshot(hh())); let bs = ''; for (let i = 0; i < e.bin.length; i += 8192) bs += String.fromCharCode.apply(null, e.bin.subarray(i, i + 8192)); return { j: e.j, bin: btoa(bs) }; }, get built() { return built; }, get rate() { return pb.rate; }, hashNow: () => { if (!SYNC || !SP || !snapOK()) return null; const st = pageSnapshot(hh()); return ckHash({ ...st, E: { ...st.E, f: { ...st.E.f, hist: [], _tr: null, _cr: null, _bs: null } }, orb: { ...st.orb, ranges: null } }); }, plan, epoch: FAKE_EPOCH, wall: (t) => FAKE_EPOCH + (t || 0), get done() { return false; }, get i() { return i + cyc * plan.length; }, get cycles() { return cyc; }, period };
  }).catch((e) => { console.error('[replay] failed'); none(e && e.message === 'HTTP' ? 'trace not found' : 'invalid trace JSON'); });   // proof-1202 c2 Codex #9: a FIXED message only: a parser error can quote the trace text, so no e.message and no err object reach the page or the console
  }
}
