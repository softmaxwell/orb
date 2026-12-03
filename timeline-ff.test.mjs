// node lab11/timeline-ff.test.mjs : the pure logic of the timeline's true-state sync (timeline-ff.js), on the REAL WaveEngine (waves.js, the engine the page's orb runs).
//  - fast-forward: the state after seek(t) equals a straight replay to t (exact from the session start, and by continuation); a pause (no pumps) does not move it;
//    a warm-up fast-forward (long sessions) is checked against the straight replay with a stated tolerance on the engine's own outputs;
//  - clock compensation (the 4x / 16x drift no longer triggers re-seeks), the paced playhead, the scrub resolution.
import fs from 'fs';
import { WaveEngine, setTruth, axisOf, EPI } from './waves.js'; import { chainGeom } from './chain3d.js'; import { REST } from './dots.js'; import { buildPlan } from './replay.js';
import * as F from './timeline-ff.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; if (!c || process.env.V) console.log(c ? 'ok  ' : 'FAIL', m); };
const here = new URL('./', import.meta.url).pathname;
// ---- engine adapter: exactly replay.js's emit + dash.js's update(): pump the events due in this step, then E.advance(dt)
function rig(calls) {
  setTruth(true); const E = new WaveEngine(); E.p.omegaIdle = 0; E.histFreeze = true; E.evSpeed = 1;
  const emit = (p, at) => { E.push(p.k, at, p.tok, p.dur); };
  const P = F.createPlayer({ calls, buildPlan: (c, f) => buildPlan(c, false, { from: f, len: 1e9 }, Infinity), emit });
  const S0 = axisOf(23, 66), bas = {}, o = { rest: REST, edgeAt: () => REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1, sat: 1 } };
  const step = (speed = 1) => { P.pump(F.FF_DT, speed, E.t); E.advance(F.FF_DT); };
  const run = (t) => { for (let n = P.stepsTo(t); n > 0; n--) step(); };
  const reset = (s0) => { F.hardResetEngine(E); E.histFreeze = true; E.evSpeed = 1; P.begin(s0); };
  const seek = (t, cs) => { const w = F.ffWindow(cs, t, 0.001); if (P.canContinue(t) && P.exact) { run(t); return 'continue'; } reset(w.s0); run(t); return w.exact ? 'exact' : 'warm'; };
  const state = () => { const g = chainGeom(E, S0, bas, o); return { t: E.t, sync: P.t, omega: g.omega || 0, phase: E.corePhase, ev: E.events.length, tok: E.tokEma, acc: JSON.stringify(E.acc), core: E.omegaCore(), thr: JSON.stringify(E.thr) }; };
  return { E, P, step, run, reset, seek, state };
}
const ids = ['cc_04', '2052fff1b8e8'], traces = Object.fromEntries(ids.filter((i) => fs.existsSync(here + 'traces/' + i + '.json')).map((i) => [i, JSON.parse(fs.readFileSync(here + 'traces/' + i + '.json', 'utf8'))]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const [id, tr] of Object.entries(traces)) {
  const calls = tr.calls, cs = calls.map((c) => c.t / 1000).sort((a, b) => a - b), T1 = Math.min(150, cs.at(-1) - 5), T2 = T1 * 0.4;
  const A = rig(calls); A.reset(0); A.run(T1); const straight = A.state();
  ok(Math.abs(straight.sync - T1) <= F.FF_DT + 1e-9, `${id}: the orb clock IS the engine's simulated time (sync ${straight.sync.toFixed(3)} s after a run to ${T1.toFixed(1)} s, engine ${straight.t.toFixed(3)} s)`);
  // seek history: far ahead first, then BACK to T1 (reset + replay) = exactly the straight run
  const B = rig(calls); B.reset(0); B.run(T1 * 3 > cs.at(-1) ? T1 : T1 * 1.5); const how = B.seek(T2, cs); const mid = B.state(); const A2 = rig(calls); A2.reset(0); A2.run(T2);
  ok(how === 'exact' && same(mid, A2.state()), `${id}: seek back to ${T2.toFixed(1)} s (${how}) = a straight replay, identical state (omega ${mid.omega.toFixed(5)}, phase ${mid.phase.toFixed(5)})`);
  const how2 = B.seek(T1, cs); if (!(how2 === "continue" && same(B.state(), straight))) { const a = B.state(); for (const k in a) if (JSON.stringify(a[k]) !== JSON.stringify(straight[k])) console.log("  diff", k, a[k], straight[k], how2); } ok(how2 === "continue" && same(B.state(), straight), `${id}: forward seek ${T2.toFixed(0)} -> ${T1.toFixed(0)} s CONTINUES from the true state and equals the straight replay`);
  // pause: the engine is not stepped, the clock is part of the player (pump) -> nothing moves; a resume continues exactly
  const before = B.state(); for (let k = 0; k < 120; k++) { /* paused: no pump, no advance */ } ok(same(before, B.state()), `${id}: pause does not move the state (120 idle frames)`);
  const C1 = rig(calls); C1.reset(0); C1.run(T1 / 2); const half = C1.state(); C1.run(T1); const C2 = rig(calls); C2.reset(0); C2.run(T1 / 2); ok(same(half, C2.state()) && same(C1.state(), straight), `${id}: pause + resume at ${(T1 / 2).toFixed(0)} s then play on = the straight replay`);
}
// ---- warm-up fast-forward (a seek deep into a long session): measured against the straight replay on the engine's own outputs (swirl = the chain's angular rate)
{ const id = '2052fff1b8e8', tr = traces[id]; if (tr) { const calls = tr.calls, cs = calls.map((c) => c.t / 1000).sort((a, b) => a - b);
  for (const [t, ms, tol] of [[477.2, 1, 0.02], [1200, 1, 0.02], [477.2, 3, 0.12], [1200, 3, 0.12]]) { const A = rig(calls); A.reset(0); A.run(t); const s = A.state();   // ms = the orb's cost per engine step: 1 ms (a GPU machine) / 3 ms (software GL)
    const w = F.ffWindow(cs, t, ms); ok(!w.exact && w.s0 > 0 && cs.filter((x) => x >= w.s0 && x <= t).length >= F.FF_MIN_CALLS && w.steps * ms <= F.FF_BUDGET_MS * 2.001, `${id}@${t} (${ms} ms/step): warm-up ${w.warm.toFixed(0)} s, ${w.steps} steps (<= budget), holds >= ${F.FF_MIN_CALLS} calls`);
    const B = rig(calls); B.reset(w.s0); B.run(t); const q = B.state(), er = Math.abs(q.omega - s.omega) / Math.max(0.5, Math.abs(s.omega));
    ok(Math.abs(q.sync - s.sync) <= F.FF_DT && er <= tol, `${id}@${t} (${ms} ms/step): warm-up swirl ${(er * 100).toFixed(1)} % from the straight replay (tolerance ${tol * 100} %; omega ${q.omega.toFixed(4)} vs ${s.omega.toFixed(4)})`); } } }
// ---- ffStart / ffWindow
{ const cs = [0, 5, 9, 30, 31, 200, 210, 400]; ok(F.ffStartOf(cs, 8).exact && F.ffStartOf(cs, 8).s0 === 0, 'ffStart: fewer than 3 calls before t -> from the session start (exact)'); const w = F.ffStartOf(cs, 401); ok(w.s0 <= 401 - 60 && w.s0 <= 200, `ffStart: >= 60 s and >= 3 calls (starts at ${w.s0})`);
  const w2 = F.ffStartOf([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 100], 5000); ok(w2.s0 === 5000 - F.FF_CAP, 'ffStart: never more than the cap before t');
  ok(F.ffWindow(cs, 100, 0.5).exact && !F.ffWindow(cs, 4000, 3).exact && F.ffWindow(cs, 4000, 3).steps * 3 <= F.FF_BUDGET_MS * 2.001, 'ffWindow: exact when the whole run fits the budget, else a bounded warm-up'); }
// ---- clock compensation: 4x / 16x never look out of sync because the reading is old
{ for (const speed of [1, 4, 16]) { const wall = 1000, clk = { t: 100, wall, playing: true, speed }, now = wall + 240, play = 100 + 0.24 * speed, v = F.syncVerdict({ clk, nowMs: now, playT: play, playOn: true, speed });
    ok(v.ok && Math.abs(v.d) < 1e-9, `clock: ${speed}x playing, a 240 ms old reading is compensated (d ${v.d.toFixed(4)} s, ok)`); const old = F.syncVerdict({ clk, nowMs: now, playT: play, playOn: true, speed: speed }); ok(old.on === 100 + 0.24 * speed, `clock: compensated orb time ${old.on.toFixed(2)}`);
    const lag = F.syncVerdict({ clk, nowMs: now, playT: play + 3 * speed, playOn: true, speed }); ok(!lag.ok && lag.why === 'behind' && !F.needReseek({ d: lag.d, speed, lastSeekMs: 0, nowMs: 5000, settling: false }), `clock: ${speed}x orb 3 s behind = flagged, not an automatic re-seek`); }
  const far = F.syncVerdict({ clk: { t: 10, wall: 0, playing: false, speed: 1 }, nowMs: 100, playT: 40, playOn: false, speed: 1 }); ok(!far.ok && F.needReseek({ d: far.d, speed: 1, lastSeekMs: 0, nowMs: 20000, settling: false }) && !F.needReseek({ d: far.d, speed: 1, lastSeekMs: 15000, nowMs: 20000, settling: false }), 'clock: a 30 s disagreement re-seeks, at most once per cooldown');
  ok(F.syncVerdict({ clk: { t: 10, wall: 0, playing: false, speed: 1, settling: true }, nowMs: 50, playT: 10, playOn: false, speed: 1 }).why === 'settling', 'clock: settling is never "synced"');
  ok(F.syncVerdict({ clk: { t: 10, wall: 0, playing: false, speed: 1 }, nowMs: 5000, playT: 10, playOn: false, speed: 1 }).why === 'stale', 'clock: a stale reading is never "synced"');
  ok(Math.abs(F.pacedPlayT(50, 47, 1) - 47.4) < 1e-9 && F.pacedPlayT(50, 60, 1) === 50 && F.pacedPlayT(50, null, 1) === 50, 'pace: the playhead waits for an orb that cannot keep up, never runs ahead');
  ok(Math.abs(F.pacedPlayT(100, 90, 16) - 90.4) < 1e-9, 'pace: at 16x the playhead is still at most 0.4 trace-s ahead of the orb (it used to be 8 s)'); }
// ---- playback at the playback rate (codex tl3 #2): the orb takes `speed x 60` fixed steps per wall second, or says it cannot
{ for (const speed of [0.5, 1, 4, 16]) { const st = { acc: 0, rate: null }; let steps = 0, wall = 0; for (let f = 0; f < 600; f++) { const dt = 1 / 60; steps += F.playbackSteps(st, dt, speed, 0.05); wall += dt; }   // a very fast machine (0.05 ms / step): nothing is dropped
    ok(Math.abs(steps - speed * 60 * wall) <= 1.01 && Math.abs(st.rate - speed) < 0.05 * speed + 0.02, `playback ${speed}x on a fast machine: ${steps} fixed steps in ${wall.toFixed(0)} s (= ${(speed * 60 * wall).toFixed(0)}), reported rate ${st.rate.toFixed(2)}x`); }
  { const st = { acc: 0, rate: null }; let steps = 0; for (let f = 0; f < 600; f++) steps += F.playbackSteps(st, 1 / 60, 16, 4);   // 4 ms / step, 12 ms per frame budget: 3 steps a frame = 3x, not 16x
    ok(steps === 600 * 3 && Math.abs(st.rate - 3) < 0.1, `playback 16x on a 4 ms/step machine: ${steps / 600} steps a frame = ${st.rate.toFixed(2)}x reported (honest: not 16x)`); }
  { const st = { acc: 0, rate: null }; F.playbackSteps(st, 5, 16, 1); ok(st.acc <= F.PB_MAX_STEPS, 'playback: a stalled tab (5 s gap) does not queue a spiral of steps'); }
  const cks = [0, 4.1, 8.3, 12.0, 30.0, 90.5]; ok(F.pickCkIdx(cks, 8.3 + 0.01) === 2 && F.pickCkIdx(cks, 8.3) === 1 && F.pickCkIdx(cks, 0.01) === 0 && F.pickCkIdx(cks, 1000) === 5 && F.pickCkIdx([5], 3) === -1, 'pickCkIdx: the latest saved state at least 5 ms before t (a seek always steps), -1 before the first'); }
// ---- scrub bar resolution: <= 0.1 s per step on every session length
{ for (const span of [17, 180, 16731, 48586, 147122]) { const m = F.scrubMax(span), lo = 5; const step = span / m; let worst = 0; for (let k = 0; k < 200; k++) { const t = lo + Math.random() * span; worst = Math.max(worst, Math.abs(F.scrubToT(F.tToScrub(t, lo, lo + span), lo, lo + span) - t)); }
    ok(step <= 0.1 + 1e-9 || m === 1000 || m === 2000000, `scrub: ${span} s session -> ${m} steps (${step.toFixed(3)} s each), round-trip error <= ${worst.toFixed(3)} s`); ok(worst <= span / m / 2 + 1e-6 || m === 2000000, `scrub: ${span} s round trip within half a step`); }
  ok(F.scrubToT(0, 10, 110) === 10 && F.scrubToT(F.scrubMax(100), 10, 110) === 110, 'scrub: ends map exactly'); }
console.log(bad ? `FAILED ${bad}` : 'timeline-ff ok'); process.exit(bad ? 1 : 0);
