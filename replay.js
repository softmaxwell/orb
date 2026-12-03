// lab11/replay.js: THE DEMO PATH. ?replay=<name>[&speed=N] replays a REAL recorded call trace (lab11/traces/<name>.json: calls[] {t ms, prefill, cached, output, dur_ms, tools[{id,name}]}) into the dash page's engine.
//  - SIZES AND TIMINGS ONLY: no text, no labels, no labels, arguments or paths reach the page; a tool name passes ONLY if it is on the generic Claude Code whitelist (hud.js TOOL_NAMES), else 'other'; ?toolnames=0 reduces it to an anonymous class 'c0'..'c7' by hash, used only as a feature bin; ids are fresh 'k<n>_<loop>_<j>').
//  - TIMESTAMPS SHIFTED: the trace's own clock is dropped; the replay starts at a fixed fake epoch (FAKE_EPOCH, 2026-01-05 10:00 UTC) and debugState().wall = FAKE_EPOCH + engine time, so real working hours never show.
//  - REAL TIME by default (speed 1; ?speed=4 is 4x), IDLE gaps (nothing active) longer than GAP_CAP s are shortened to GAP_CAP (idle stays visible but a 40-minute lull does not stall the demo); busy intervals and overlaps are exact (c2 Codex #2), and it LOOPS seamlessly (LOOP_GAP s of quiet, then again).
//  - Each call = a READ of the fresh tokens (prefill - cached, 20..20000) then a WRITE of the output (10..20000), carrying event.agent {tool:null, turnKind, tools, prefill, cached, output}.
// ESTIMATED TIMING (proof-1202 c6 #1): a call flagged est:true in the trace (cc_08: all 102) has RECONSTRUCTED start / duration; the flag is kept on every plan item (p.est), buildPlan().est and window.__replay.est, and the overlay says so (EST_TEXT).
// EXACTNESS (proof-1202 c1 Cause): calls are SORTED by trace time (a trace may hold an out-of-order call: cc_04 has one 116 s back; it is kept at its true position, not clamped to a gap of 0), and the plan is sorted by start time, so a later-but-due event never waits behind another (no head-of-line lateness).
//  pump(ahead) pushes every event whose start falls within the frame about to run (E.t + ahead), stamped at its SCHEDULED time (not the poll time), duration = plan dur / speed EXACTLY (no floor: speed scaling is linear); dash.js calls it every frame from update(), no 100 ms timer. Test mode: call it after __dash.advance.
//  The loop period counts LOOP_GAP of quiet from the END of the last-ending event (so the next cycle never overlaps a still-running write). While a replay is active dash.js forces pattern 'idle': the synthetic traffic never mixes with the real events.
import { toolName, toolNamesOn } from './hud.js';
import { isGameName, gameUrl, adaptGame } from './game-adapter.js';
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
    for (const { c, t } of gone) { const dur = Math.max(0.3, (+c.dur_ms || 500) / 1000), left = t + 0.3 + dur - T0; if (!(left > 1e-6)) continue;   // the write (starts at t + 0.3) is still running at T0: `left` s remain
      const ws = t + 0.3, frac = Math.min(1, left / dur), tools = (Array.isArray(c.tools) ? c.tools : []).map((x, j) => ({ j, cls: 'c' + hc(String(x.name || '')), nm: toolName(x.name) || 'other' })), out = +c.output || 0; carried++;
      if (out * frac > 0) plan.push({ at: 0, k: 'W', tok: cl(out * frac, 10), dur: left, tk: tools.length ? 'tool' : 'text', tools, pre: 0, ca: 0, out: ws < T0 ? out * frac : out, n: -carried, carry: true, est: !!c.est, call: { at: 0, dur: left, pre: 0, ca: 0, out: ws < T0 ? out * frac : out, tools }, sh: 0 }); if (T0 + left > busyEnd) { busyEnd = T0 + left; if (out * frac > 0) endItem = plan[plan.length - 1]; } } }
  for (const { c, t } of cs) { if (t0 == null) t0 = t; n++;
    if (Number.isFinite(busyEnd) && t - busyEnd > cap) { shift += t - busyEnd - cap; nIdle++; if (endItem) endItem.gapAfter = { trueS: t - busyEnd, playS: cap }; }   // s43: the TRUE idle length rides on the item that opens the gap (states.js advances the idle drift at true-time rate while playback stays compressed)   // nothing active between busyEnd and t: an idle gap, compressed to GAP_CAP
    const at = t - t0 - shift, dur = Math.max(0.3, (+c.dur_ms || 500) / 1000), np0 = plan.length;
    const tools = (Array.isArray(c.tools) ? c.tools : []).map((x, j) => ({ j, cls: 'c' + hc(String(x.name || '')), nm: toolName(x.name) || 'other' })), pre = +c.prefill || 0, ca = +c.cached || 0, out = +c.output || 0, tk = tools.length ? 'tool' : 'text';
    const call = { at, dur, pre, ca, out, tools };   // c-final #3: ONE feature record per CALL (shared by its R and W phases): the session-dynamics signals read this, never the render phases
    if (pre - ca > 0) plan.push({ at, k: 'R', tok: cl(pre - ca, 20), dur: 0.5, tk: 'read', tools: [], pre, ca, out: 0, n, est: !!c.est, call });
    if (out > 0) plan.push({ at: at + 0.3, k: 'W', tok: cl(out, 10), dur, tk, tools, pre: 0, ca: 0, out, n, est: !!c.est, call, ...(c.action_sized ? { action_sized: true, ae: c.ae } : {}) });
    for (let k = np0; k < plan.length; k++) plan[k].sh = shift;   // s43: trace seconds compressed away before this item
    const e1 = Math.max(t + 0.5, t + 0.3 + dur); if (e1 > busyEnd) { busyEnd = e1; if (plan.length > np0) endItem = plan[plan.length - 1]; } }   /* game events: out = ae * AE_RENDER (action-equivalents, NOT tokens; game-adapter.js) */
  plan.sort((a, b) => a.at - b.at);   // stable: equal starts keep trace order
  return { plan, est: plan.some((p) => p.est), actionSized: plan.some((p) => p.action_sized), period: plan.length ? Math.max(...plan.map((p) => p.at + p.dur)) + LOOP_GAP : 0, idle: { cap, n: nIdle, savedS: shift, skipped, carried } };
}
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
  const SYNC = q.get('sync') === '1', NOIDLE = SYNC || q.get('noidle') === '1', CAP = NOIDLE ? Infinity : GAP_CAP;   // ?sync=1: the TIMELINE embed (timeline.html): trace clock 1:1 (no idle compression, no loop), driven by postMessage {type:'orb-sync', t, speed, playing}; replies {type:'orb-clock', t, playing} every 250 ms
  let syncT = 0, syncFrom = 0, lastE = null, playing = true, TR = null;
  let plan = [], period = 0, i = 0, cyc = 0, t0 = null, savedS = 0;
  const emit = (d, p, at, cyc, callT = null) => { const e = d.E.push(p.k, at, p.tok, p.dur / speed); if (e) e.agent = { tool: null, turnKind: p.tk, tools: p.tools.map((x) => ({ id: `k${p.n}_${cyc}_${x.j}`, name: NAMES ? x.nm : x.cls })), prefill: p.pre, cached: p.ca, output: p.out, call: { id: `${p.n}_${cyc}`, t: callT != null ? callT : (p.call.at + cyc * period) / speed + t0, dur: p.call.dur / speed, prefill: p.call.pre, cached: p.call.ca, output: p.call.out, tools: p.call.tools.map((x) => ({ id: `k${p.n}_${cyc}_${x.j}`, name: NAMES ? x.nm : x.cls })) }, trueOff: ((p.sh || 0) + cyc * savedS) / speed, gapAfter: p.gapAfter ? { trueS: p.gapAfter.trueS / speed, playS: p.gapAfter.playS / speed } : null }; };   // s43: trueOff = trace s compressed away before this event (engine s), gapAfter = the true length of the compressed idle gap it opens
  // SYNC (?sync=1) pause / seek law (codex tl1 #1): the parent's play state is the orb's: paused = the WHOLE sim frozen (dash.js ed.setPaused); a seek while paused
  // "settles in": the orb replays the SETTLE s before the target at 1x (calls active then carried in), then freezes AT the target, so the still frame shows that moment, not the last one.
  const SETTLE = 1.5; let settleTo = null;
  const dashPause = (p) => { const d = window.__dash; if (d && d.ed && d.ed.setPaused) d.ed.setPaused(p); };
  const pumpSync = (ahead = 0) => { const d = window.__dash; if (!d || !d.E) return 0; d.E.evSpeed = speed; d.E.histFreeze = true;
    const now = performance.now() / 1000; if (lastE == null) lastE = now; const dW = Math.min(0.25, Math.max(0, now - lastE)); lastE = now;   // the WALL clock drives the trace clock (the sim may run slower than real time on a slow GPU; the playhead does not)
    const sp = settleTo != null ? 1 : speed; if (playing || settleTo != null) syncT += dW * sp;
    if (settleTo != null && syncT >= settleTo) { syncT = settleTo; settleTo = null; if (!playing) dashPause(true); }
    if (!plan.length) return 0; let n = 0;
    while (n < MAX_PUSH && i < plan.length) { const p = plan[i], tt = syncFrom + p.at; if (!(tt <= syncT + ahead * sp)) break; emit(d, p, d.E.t + Math.max(0, tt - syncT) / sp, 0, d.E.t + (syncFrom + p.call.at - syncT) / sp); n++; i++; }
    return n; };
  const seekSync = (t) => { if (!TR) return; ({ plan } = buildPlan(TR.calls, false, { from: t, len: 1e9 }, Infinity)); syncFrom = t; syncT = t; i = 0; const d = window.__dash; if (d && d.E) { d.E.events.length = 0; if (d.E.__ledger) d.E.__ledger.clear(); } lastE = performance.now() / 1000; };
  const goTo = (t, play) => { playing = play; if (play) { settleTo = null; seekSync(t); dashPause(false); } else { const s0 = Math.max(0, t - SETTLE); seekSync(s0); settleTo = t; dashPause(false); } };
  if (SYNC) {
    playing = q.get('playing') === '1';
    window.addEventListener('message', (ev) => { if (ev.origin !== location.origin) return; const m = ev.data; if (!m || m.type !== 'orb-sync' || !Number.isFinite(+m.t)) return;
      speed = clampSpeed(+m.speed || 1); const want = !!m.playing, t = Math.max(0, +m.t);
      if (m.seek || Math.abs(t - (settleTo != null ? settleTo : syncT)) > 0.5) goTo(t, want);
      else if (want !== playing) { playing = want; if (want) { settleTo = null; lastE = performance.now() / 1000; dashPause(false); } else if (settleTo == null) dashPause(true); } });
    setInterval(() => { if (window.parent !== window && TR) window.parent.postMessage({ type: 'orb-clock', t: settleTo != null ? settleTo : syncT, playing, settling: settleTo != null }, location.origin); }, 250);
  }
  const pump = (ahead = 0) => { const d = window.__dash; if (!d || !d.E || !plan.length) return 0; d.E.evSpeed = speed; d.E.histFreeze = true; /* c6 #6: an empty trace never moves the chain through the orb's own context aging */   /* c2 Cause #7: events stamp the replay speed, so their response time constants scale with it */ if (t0 == null) t0 = d.E.t; let n = 0;
    while (n < MAX_PUSH) { const p = plan[i], at = (p.at + cyc * period) / speed + t0; if (!(at <= d.E.t + ahead)) break; if (i === 0 && cyc > 0 && d.E.__ledger) d.E.__ledger.clear(); /* final #5: a loop boundary resets the ledger (minute stats, context and the tracker's feed start the new cycle clean) */ emit(d, p, at, cyc); n++; if (++i >= plan.length) { i = 0; cyc++; } }
    return n; };
  if (!name) { console.error('[replay] empty trace name'); none('empty name'); }
  else {
    const fetchTrace = (nm) => (isGameName(nm) ? fetch(`traces/${nm}.json`).then((r) => (r.ok ? r : fetch(gameUrl(nm)))).catch(() => fetch(gameUrl(nm))) : fetch(`traces/${nm}.json`));   // a game trace served from lab11/traces/ (the timeline's copy) wins over ../dataset/traces/
    const get = (nm) => fetchTrace(nm).then((r) => { if (!r.ok && r.ok !== undefined) throw new Error('HTTP'); return Promise.resolve().then(() => r.json()).then((j) => (isGameName(nm) ? adaptGame(j) : j)).catch(() => { throw new Error('JSON'); }); });
    (name === 'auto' ? Promise.all(AUTO_CANDIDATES.map((nm) => get(nm).then((tr) => { const b = buildPlan(tr && tr.calls); return { nm, tr, f: first30(b.plan), n: b.plan.length }; }).catch(() => null))).then((rs) => { rs = rs.filter((r) => r && r.n); if (!rs.length) throw new Error('HTTP'); const w = rs.reduce((a, b) => (richer(a.f, b.f) === a.f ? a : b)); return { tr: w.tr, nm: w.nm }; }) : get(name).then((tr) => ({ tr, nm: name }))).then(({ tr, nm }) => {
    let idle, est, actionSized; ({ plan, period, idle, est, actionSized } = buildPlan(tr && tr.calls, !NOIDLE, WIN, CAP)); savedS = idle ? idle.savedS : 0; TR = tr; if (SYNC) { const t = WIN ? WIN.from : 0; setTimeout(() => goTo(t, playing), 0); } if (!plan.length) { none('no calls'); return; } window.__replayState = { status: 'ok', name: nm, why: '' };
    window.__replay = { name: nm, win: WINTXT, get speed() { return speed; }, idle, est: !!est, actionSized: !!actionSized, pump: SYNC ? pumpSync : pump, sync: SYNC, get clock() { return SYNC ? syncT : null; }, plan, epoch: FAKE_EPOCH, wall: (t) => FAKE_EPOCH + (t || 0), get done() { return false; }, get i() { return i + cyc * plan.length; }, get cycles() { return cyc; }, period };
  }).catch((e) => { console.error('[replay] failed'); none(e && e.message === 'HTTP' ? 'trace not found' : 'invalid trace JSON'); });   // proof-1202 c2 Codex #9: a FIXED message only: a parser error can quote the trace text, so no e.message and no err object reach the page or the console
  }
}
