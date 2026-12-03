// lab11/states.js: THE ORB'S WORKING STATES (s43, owner decisions D-ORB-1203b/c/d). PURE: no DOM, no GL; Node-tested (states.test.mjs).
// Input = facts of the trace / engine (which call is in flight, which tool call has no result yet, how long nothing happened) + the session-dynamics signals
// (sessionsig.js SignalTracker.cur: looping, dwelling, focus, noiseP, valid windows) + an optional workspace status. Output = a SMOOTH state vector that fluid-gpu.js renders:
//   idle_drift 0..1  (grey + dye/veins settle toward screen-down; a faint 7 s breath while awake)        signal: no call in flight, no tool result pending, gap since the last call ended
//   tool_wait  0..1  (a calm slow inner swirl, NOT grey, NOT settling)                                   signal: the last call issued tool_use(s) and no later call has started (result pending)
//   vortex     0..1  (a small slow closed recirculation of the body's own veins / dye: the same eddy re-tracing the same path; NO added light)   signal: sessionsig looping (the LOOP detector: the same calls repeating at a fixed period), held above .7 for 4 windows
//   transition {pulse, age} (one ripple ring running outward)                                           signal: a new signal window whose focus change beats the reshuffle noise floor (p <= .1)
//   wake 0..1 (sediment stirs, light rises from below), sleep 0..1 (full settled heap)                  signals: the first event after a quiet spell / a workspace status 'asleep' (no trace carries one)
// Every level is a LEVEL with a declared law (no oscillator except the declared idle breath, D-067). No signal -> the level is 0 and the overlay row says '-'.
export const LAW = {
  idle: { g0: 3, tau: 60, rise: 1.0, fall: 0.8 },      // drift target = 1 - exp(-max(0, gap - g0) (1 + dwelling) / tau); eased up with tau rise (s), down with tau fall (s)
  tool: { rise: 1.2, fall: 0.6, omega: 0.3 },          // ease in/out (s); inner swirl rate (rad/s) at full level
  vortex: { lo: 0.7, hi: 0.95, tau: 3, omega: 0.9, persist: 4 },  // target = smoothstep(lo, hi, MIN of the last `persist` window readings of looping) (1 - idle_drift); ease (s); swirl rate (rad/s) at full level. looping = sessionsig loopScore (s27 rebuild): the share of the last 12 calls that repeat a call 1-4 steps earlier (same tool names, output and fresh-input size within 15 / 30 %), 0 when the last call is > 120 s old or < 30 % of the calls name a tool, null with < 8 calls in 10 min. Ordinary work reads ~0 (median 0.00 over 22563 ticks of 31 sessions), a strict polling loop 1.0 (3 of 31 sessions poll); so a reading above .7 that HOLDS for `persist` windows is a loop. No separate windows-with-events gate: the reading carries its own 8-call support
  ripple: { pMax: 0.1, tau: 1.6, ref: 400 },           // fires on a window with focus != null and noise p <= pMax; amp = min(1, .35 + focus / ref); decays e^(-age / tau)
  wake: { tau: 2.0, min: 0.05 },                       // wake = the drift (or sleep) level the first event interrupted; decays with tau (s)
  sleep: { rise: 4, fall: 3 },                         // ease (s) of the sleep level from a workspace status
  breath: { period: 7 },                               // the declared idle breath (s), only while awake and drifting
  minValid: 4,                                         // windows with events needed before looping / dwelling drive anything
};
const fin = (x) => typeof x === 'number' && x === x && Math.abs(x) < 1e12;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
export const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const ease = (v, target, tau, dt) => (tau > 0 ? target + (v - target) * Math.exp(-dt / tau) : target);
const toolsOf = (a) => (a && Array.isArray(a.tools) ? a.tools : []);
// ---- FACTS from engine events / ledger entries ({ kind 'R'|'W'|'T', ta (s), dur (s), tok, agent? } or ledger rows { e, kind, ta, dur, tok })
export function factsOf(entries, t) {
  let busy = null, last = null, lastEnd = -Infinity, endRow = null, n = 0;
  for (const x of entries || []) {
    const e = (x && x.e) || x; if (!e) continue; const ta = x.ta != null ? x.ta : e.ta, dur = Math.max(0, +(x.dur != null ? x.dur : e.dur) || 0), kind = x.kind || e.kind;
    if (!fin(ta) || !(ta <= t)) continue; n++; const end = ta + dur, row = { ta, dur, end, kind, tok: x.tok != null ? x.tok : e.tok, agent: e.agent || null };
    if (dur > 0 && t < end && (!busy || ta >= busy.ta)) busy = row;   // a call in flight: the exact active interval [ta, ta + dur)
    if (!last || ta >= last.ta) last = row; if (end > lastEnd) { lastEnd = end; endRow = row; }
  }
  if (!n) return { t, n: 0, busy: null, tool: null, gapS: null, trueT: t };
  const off = (r) => (r && r.agent && fin(r.agent.trueOff) ? r.agent.trueOff : 0);   // replay.js: engine s compressed away before this event (0 for live feeds / demo)
  if (busy) return { t, n, busy: { kind: busy.kind, tok: busy.tok, ageS: t - busy.ta, durS: busy.dur }, tool: null, gapS: null, trueT: t + off(last) };
  // s43 TRUE idle time: a replay shortens an idle gap to playS; the event that opens it carries gapAfter {trueS, playS}, so the elapsed play time maps linearly onto the true gap (by the time playback resumes, the true gap has elapsed)
  const p = Math.max(0, t - lastEnd), ga = endRow && endRow.agent && endRow.agent.gapAfter, cmp = ga && fin(ga.trueS) && fin(ga.playS) && ga.playS > 0 && ga.trueS > ga.playS ? { trueS: ga.trueS, playS: ga.playS } : null;
  const tru = cmp ? (p <= cmp.playS ? p * cmp.trueS / cmp.playS : cmp.trueS + (p - cmp.playS)) : p, trueT = t + off(last) + (tru - p);
  const tl = last && last.kind === 'W' ? toolsOf(last.agent) : [];   // the latest call issued tool_use(s) and nothing has started since: the result is pending
  if (tl.length) return { t, n, busy: null, tool: { name: String(tl[0].name || 'other'), n: tl.length, sinceS: last === endRow ? tru : Math.max(0, t - last.end) }, gapS: null, compressed: cmp, trueT };
  return { t, n, busy: null, tool: null, gapS: tru, gapPlayS: p, compressed: cmp, trueT };
}
// validity-gated signal values (null = not enough windows / no reading)
export function sigOf(s) {
  if (!s) return { looping: null, dwelling: null, focus: null, noiseP: null, valid: 0, windows: 0 };
  const ok = (s.valid || 0) >= LAW.minValid;   // dwelling still needs 4 windows with events; looping carries its own support (>= 8 calls in the last 10 min, else null)
  return { looping: fin(s.looping) ? s.looping : null, dwelling: ok && fin(s.dwelling) ? s.dwelling : null, focus: fin(s.focus) ? s.focus : null, noiseP: fin(s.noiseP) ? s.noiseP : null, valid: s.valid || 0, windows: s.windows || 0 };
}
export const ZERO = () => ({ idle_drift: 0, tool_wait: 0, vortex: 0, transition: { pulse: 0, age: 0 }, wake: 0, sleep: 0, phase: { swirl: 0 }, breath: 0 });
export class StateMachine {
  constructor(law = LAW) { this.law = law; this.reset(); }
  reset() { this.v = ZERO(); this.lastT = null; this.lastWin = 0; this.rip = null; this.wasQuiet = false; this.f = null; this.s = sigOf(null); this.driftT = 0; this.vortT = 0; this.lring = []; this.lastWinL = null; this.settleRate = 1; this.status = null; }
  // f = factsOf(...), sig = SignalTracker.cur (or null), t = engine clock (s), status = workspace status string or null
  step(f, sig, t, status = null) {
    const L = this.law, v = this.v; if (this.lastT != null && t < this.lastT - 1) this.reset();
    const dt = this.lastT == null ? 0 : Math.max(0, Math.min(0.5, t - this.lastT)); this.lastT = t; const s = sigOf(sig); this.f = f; this.s = s; this.status = status || null;
    const quiet = !!f && f.gapS != null, dw = s.dwelling != null ? s.dwelling : 0;
    this.settleRate = 1 + dw; this.driftT = quiet ? 1 - Math.exp(-Math.max(0, f.gapS - L.idle.g0) * this.settleRate / L.idle.tau) : 0;
    const toolT = f && f.tool ? 1 : 0, sleepT = status === 'asleep' ? 1 : 0;
    if (this.wasQuiet && f && f.busy && v.idle_drift > L.wake.min) v.wake = Math.max(v.wake, v.idle_drift);   // the first event after a quiet spell wakes it
    if (!sleepT && v.sleep > L.wake.min && this.prevSleepT) v.wake = Math.max(v.wake, v.sleep);
    this.wasQuiet = quiet; this.prevSleepT = sleepT;
    v.idle_drift = ease(v.idle_drift, this.driftT, this.driftT > v.idle_drift ? L.idle.rise : L.idle.fall, dt);
    v.tool_wait = ease(v.tool_wait, toolT, toolT > v.tool_wait ? L.tool.rise : L.tool.fall, dt);
    if (s.windows !== this.lastWinL) { if (s.windows < (this.lastWinL || 0)) this.lring = []; this.lastWinL = s.windows; const lv = s.looping != null ? s.looping : null; this.lring.push(lv); if (this.lring.length > L.vortex.persist) this.lring.shift(); }
    const held = this.lring.length >= L.vortex.persist && this.lring.every((x) => x != null) ? Math.min(...this.lring) : null; this.vortT = held != null ? smoothstep(L.vortex.lo, L.vortex.hi, held) * (1 - v.idle_drift) : 0; v.vortex = ease(v.vortex, this.vortT, L.vortex.tau, dt);
    v.sleep = ease(v.sleep, sleepT, sleepT > v.sleep ? L.sleep.rise : L.sleep.fall, dt); v.wake *= Math.exp(-dt / L.wake.tau); if (v.wake < 1e-4) v.wake = 0;
    if (s.windows > this.lastWin) { if (s.focus != null && s.noiseP != null && s.noiseP <= L.ripple.pMax) this.rip = { t0: t, amp: Math.min(1, 0.35 + s.focus / L.ripple.ref), focus: s.focus, p: s.noiseP }; this.lastWin = s.windows; }
    if (this.rip) { const age = t - this.rip.t0, p = this.rip.amp * Math.exp(-age / L.ripple.tau); if (p < 0.01) { this.rip = null; v.transition = { pulse: 0, age: 0 }; } else v.transition = { pulse: p, age }; }
    const om = L.tool.omega * v.tool_wait + L.vortex.omega * v.vortex; if (om > 0) v.phase.swirl += dt;   // the swirl clock runs only while a swirl is shown (the renderer reads its rate from the levels)
    v.breath = v.idle_drift > 0.001 && v.sleep < 0.999 ? Math.sin(2 * Math.PI * t / L.breath.period) : 0;
    for (const k of ['idle_drift', 'tool_wait', 'vortex', 'sleep']) if (v[k] < 1e-4) v[k] = 0;
    return v;
  }
  name() { const f = this.f; if (this.v.sleep > 0.5) return 'asleep'; if (!f || !f.n) return 'none'; if (f.busy) return 'busy'; if (f.tool) return 'tool'; return 'idle'; }
  info() { return { name: this.name(), facts: this.f, sig: this.s, status: this.status, vec: { ...this.v, transition: { ...this.v.transition }, phase: { ...this.v.phase } }, targets: { drift: this.driftT, vortex: this.vortT, settleRate: this.settleRate }, ripple: this.rip ? { ...this.rip } : null, law: this.law }; }
}
// plain-text rows (tests, copy, captions). The F3 overlay prints the same facts through overlay-fields.js.
const f2 = (x) => (x == null ? '–' : x.toFixed(2)), f0 = (x) => (x == null ? '–' : String(Math.round(x)));
export const fmtDur = (x) => { if (x == null) return '–'; const r = Math.round(x); return r >= 60 ? `${Math.floor(r / 60)} min ${r % 60} s` : `${r} s`; };
export function stateRows(I) {
  if (!I) return ['state: – (no state source)']; const f = I.facts || {}, v = I.vec, s = I.sig || {}, R = [];
  if (I.name === 'asleep') R.push(`state: asleep (workspace status) · heap ${f2(v.sleep)}`);
  else if (I.name === 'none') R.push('state: – (no events yet)');
  else if (I.name === 'busy') R.push(`state: busy (${f.busy.kind} call in flight ${f.busy.ageS.toFixed(1)} s)` + (v.wake > 0.01 ? ` · waking ${f2(v.wake)}` : ''));
  else if (I.name === 'tool') R.push(`waiting on tool: ${f.tool.name}${f.tool.n > 1 ? ' x' + f.tool.n : ''} ${f0(f.tool.sinceS)} s · swirl ${f2(v.tool_wait)}`);
  else if (f.compressed) R.push(`state: idle ${fmtDur(f.gapS)} (replay compressed to ${f0(f.compressed.playS)} s) · drift ${f2(v.idle_drift)}`);
  else R.push(`state: idle (no call for ${f0(f.gapS)} s) · drift ${f2(v.idle_drift)}`);
  R.push(s.looping != null ? `looping ${f2(s.looping)} → vortex ${f2(v.vortex)}` + '' : 'looping – (needs 8 calls in the last 10 min)');
  R.push(s.dwelling != null ? `dwelling ${f2(s.dwelling)} → settle x${(I.targets.settleRate).toFixed(2)}` : 'dwelling –');
  R.push(I.ripple ? `focus change ${f0(I.ripple.focus)} (p ${I.ripple.p.toFixed(2)}) → ripple ${f2(v.transition.pulse)}` : `focus change ${s.focus != null ? f0(s.focus) + ' (below noise)' : '–'}`);
  R.push(I.status ? `status: ${I.status}` : 'sleep heap: – (no workspace status in this source)');
  return R;
}
// ---- the DRIVER: binds an engine (E.t, E.events, the debugstate ledger) and its own SignalTracker; fluid-gpu.js ticks it once per step.
// deps = { ledgerOf, feedTracker, SignalTracker } injected (debugstate.js / sessionsig.js) so this file stays import-free and Node-pure.
export function createStateDriver(deps, o = {}) {
  const M = new StateMachine(o.law || LAW), tr = new deps.SignalTracker({ winS: o.winS || 10 }); let E0 = null, sigT = -Infinity, status = null, forced = null;
  const source = o.source || (() => null);
  return {
    machine: M, tracker: tr,
    setStatus(s) { status = s == null ? null : String(s); },
    force(vec) { forced = vec ? { ...ZERO(), ...vec, transition: { ...ZERO().transition, ...(vec.transition || {}) }, phase: { swirl: (vec.phase && vec.phase.swirl) || 0 } } : null; },   // DEBUG / frames only: the overlay row says 'forced'
    tick() {
      const E = source(); if (!E || typeof E.t !== 'number') { M.f = null; return null; }
      if (E !== E0) { E0 = E; M.reset(); tr.reset(); sigT = -Infinity; }
      if (E.t < sigT - 1) { tr.reset(); sigT = -Infinity; }
      const led = deps.ledgerOf(E), la = led ? led.a : E.events || [];
      const f = factsOf(la.length > 300 ? la.slice(-300) : la, E.t);
      if (E.t - sigT >= 0.25) { sigT = E.t; try { deps.feedTracker(tr, E, { now: f.trueT, off: (a) => (a && fin(a.trueOff) ? a.trueOff : 0) }); } catch (e) { /* signals optional */ } }   // the signal windows run on the TRUE clock too (dwelling sees the real idle gaps)
      M.step(f, tr.cur && tr.cur.windows != null ? tr.cur : null, E.t, status);
      return this.vec();
    },
    // EXACT SEEK (timeline ?sync=1): snapshot() = a deep copy of the machine's levels, its edge memories and the signal tracker's windows (deps.clone = snapshot.js deepClone, injected so this file stays import-free); restore(s) puts them back (the engine binding E0 is kept, so no reset).
    snapshot() { const m = {}; for (const k of Object.keys(M)) if (k !== 'law') m[k] = M[k]; return deps.clone({ m, tr, sigT, status, forced }); },
    restore(s0) { const c = deps.clone(s0); for (const k of Object.keys(M)) if (k !== 'law') delete M[k]; Object.assign(M, c.m); for (const k of Object.keys(tr)) delete tr[k]; Object.assign(tr, c.tr); sigT = c.sigT; status = c.status; forced = c.forced; E0 = source(); },
    vec() { return forced || M.v; },
    info() { const I = M.info(); if (forced) { I.forced = true; I.vec = { ...forced }; } return I; },
  };
}
// the renderer's uniforms from a vector (fluid-gpu.js JADE_FS uSt / uSt2 / uSt3); all levels 0 -> all-zero uniforms -> the shader takes its untouched path
export function stateUniforms(v, law = LAW) {
  if (!v) return { a: [0, 0, 0, 0], b: [0, 0, 0, 0], c: [0, 0, 0, 0] };
  return { a: [v.idle_drift, v.tool_wait, v.vortex, v.transition.pulse], b: [v.transition.age, v.wake, v.phase.swirl, 0], c: [v.sleep, v.breath, law.tool.omega, law.vortex.omega] };
}
export const stateActive = (u) => u.a[0] + u.a[1] + u.a[2] + u.a[3] + u.b[1] + u.c[0] > 0;
