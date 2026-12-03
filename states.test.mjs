// node --test lab11/states.test.mjs : s43 working states (lab11/states.js): state sequence on a constructed trace, looping -> vortex, no state without its signal, liquid=0 / legacy identity.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import { LAW, StateMachine, factsOf, sigOf, stateRows, createStateDriver, stateUniforms, stateActive, ZERO } from './states.js';
import { SignalTracker } from './sessionsig.js';
import { ledgerOf, feedTracker, stateOf } from './debugstate.js';

// one replayed call = R (0.5 s) + W (dur) carrying agent.tools, like replay.js
const call = (at, dur, tools = []) => [{ kind: 'R', ta: at, dur: 0.5, tok: 2000, agent: { turnKind: 'read', tools: [] } }, { kind: 'W', ta: at + 0.3, dur, tok: 400, agent: { turnKind: tools.length ? 'tool' : 'text', tools: tools.map((name, j) => ({ id: 'k' + at + '_' + j, name })) } }];
const run = (evs, t0, t1, sigAt = () => null, dt = 0.1, M = new StateMachine()) => { const out = []; for (let t = t0; t <= t1 + 1e-9; t += dt) { const f = factsOf(evs, t); M.step(f, sigAt(t), t); out.push({ t, name: M.name(), v: { ...M.v, transition: { ...M.v.transition } }, f }); } return { out, M }; };
const at = (o, t) => o.reduce((b, x) => (Math.abs(x.t - t) < Math.abs(b.t - t) ? x : b));
const seq = (o) => o.map((x) => x.name).filter((n, i, a) => i === 0 || n !== a[i - 1]);

test('constructed trace: busy -> tool wait -> busy -> idle drift rising -> wake on the next event', () => {
  const evs = [...call(0, 4, ['Bash']), ...call(20, 3), ...call(120, 2)];
  const { out } = run(evs, 0, 130);
  assert.deepEqual(seq(out), ['busy', 'tool', 'busy', 'idle', 'busy', 'idle']);
  const tw = at(out, 18); assert.equal(tw.f.tool.name, 'Bash'); assert.ok(tw.v.tool_wait > 0.99, 'tool wait level ' + tw.v.tool_wait); assert.equal(tw.v.idle_drift, 0, 'tool wait is not idle (not grey)'); assert.ok(Math.abs(tw.f.tool.sinceS - (18 - 4.3)) < 0.11);
  const d30 = at(out, 30).v.idle_drift, d60 = at(out, 60).v.idle_drift, d110 = at(out, 110).v.idle_drift;
  assert.ok(d30 < d60 && d60 < d110 && d110 < 1, `drift rises gradually: ${d30} ${d60} ${d110}`);
  const g = 60 - 23.3, want = 1 - Math.exp(-(g - LAW.idle.g0) / LAW.idle.tau); assert.ok(Math.abs(d60 - want) < 0.03, `drift at 60 s follows the law: ${d60} vs ${want}`);
  assert.equal(at(out, 60).v.tool_wait < 1e-3, true); assert.equal(at(out, 60).v.sleep, 0, 'no heap without a sleep status');
  const w = at(out, 120.2); assert.equal(w.name, 'busy'); assert.ok(w.v.wake > 0.8 * d110, 'the first event wakes it: wake ' + w.v.wake);
  assert.ok(at(out, 123).v.idle_drift < 0.05, 'colour returns within 3 s: ' + at(out, 123).v.idle_drift);
  assert.ok(at(out, 128).v.wake < w.v.wake * 0.1, 'the wake stir decays');
});
test('rows name the signal: idle gap + drift, tool name + seconds, busy', () => {
  const evs = [...call(0, 4, ['Bash'])], M = new StateMachine();
  for (let t = 0; t <= 16.3; t += 0.1) M.step(factsOf(evs, t), null, t); assert.match(stateRows(M.info())[0], /^waiting on tool: Bash 12 s · swirl 1\.00$/);
  const ev2 = [...call(0, 4)]; const M2 = new StateMachine(); for (let t = 0; t <= 46.3; t += 0.1) M2.step(factsOf(ev2, t), null, t); const r = stateRows(M2.info());
  assert.match(r[0], /^state: idle \(no call for 42 s\) · drift 0\.\d\d$/); assert.match(r[1], /^looping – /); assert.equal(r[2], 'dwelling –'); assert.equal(r[3], 'focus change –'); assert.match(r[4], /no workspace status/);
  const s = stateOf(M2.info()); assert.equal(s.name, 'idle'); assert.equal(Math.round(s.gapS), 42); assert.equal(s.vortex, null); assert.equal(s.ripple, null); assert.equal(s.tool.name, null);
});
// a feed through the REAL driver (stub engine, real SignalTracker): per 10 s window 4 calls; 'loop' = the same small read / big Bash write forever, 'vary' = ordinary work (sizes / tools / rhythm change)
const feed = (mode, secs = 240) => { const evs = []; const E = { t: 0, events: evs, push(k, ta, tok, dur) { const e = { kind: k, ta, tok, dur }; evs.push(e); return e; } }; ledgerOf(E);
  const D = createStateDriver({ ledgerOf, feedTracker, SignalTracker }, { source: () => E }); let id = 0, next = 0, mx = 0, atSec = {}, share0 = 0, n = 0;
  const TOOLS = ['Read', 'Edit', 'Bash', 'Grep', 'Write', 'Glob'];
  for (E.t = 0; E.t <= secs; E.t += 0.25) {
    while (next * 2.5 + 0.2 <= E.t) { const w = Math.floor((next * 2.5 + 0.2) / 10), j = next % 4, loop = mode === 'loop', k = j % 2 ? 'W' : 'R', sz = loop ? (j % 2 ? 6000 : 300) : Math.round(80 * Math.pow(1.7, (w * 7 + j * 3 + (w % 3) * 5) % 11)), tool = loop ? 'Bash' : TOOLS[(w * 5 + j * 2 + (w >> 1)) % 6];
      const e = E.push(k, next * 2.5 + 0.2, sz, 1.5 + (loop ? 0 : (w % 4) * 0.7)); e.agent = { turnKind: j % 2 ? 'tool' : 'read', tools: j % 2 ? [{ id: 'i' + id++, name: tool }] : [], prefill: sz, cached: 0, output: sz }; next++; }
    D.tick(); const v = D.vec().vortex; mx = Math.max(mx, v); n++; if (v > 0) share0++; if (E.t % 60 === 0) atSec[E.t] = v; }
  return { mx, share0: share0 / n, atSec, D }; };
test('looping: the same actions repeating give a vortex (real SignalTracker + driver); ordinary work never does', () => {
  const L = feed('loop'), V = feed('vary');
  assert.ok(L.atSec[0] === 0 && L.atSec[60] < 0.3, 'needs 8 calls and a held reading, so no vortex at first: ' + L.atSec[60]); assert.ok(L.atSec[240] > 0.9, 'a real repeating loop reaches full level: ' + L.atSec[240]); assert.ok(L.share0 < 0.8, 'it has to build up');
  assert.equal(V.mx, 0, 'ordinary varied work: no vortex at any time'); assert.equal(V.share0, 0);
  const row = stateRows(L.D.info())[1]; assert.match(row, /^looping (0\.9\d|1\.00) → vortex (0\.9\d|1\.00)$/);
});
test('looping trigger must hold: a single high reading, a missing reading (< 8 calls) or an ordinary-level reading drives nothing', () => {
  const busy = [{ kind: 'W', ta: 0, dur: 1000, tok: 1 }]; const mk = (seq, valid = 12) => { let i = 0; return (t) => { const w = Math.min(seq.length, 1 + Math.floor(t / 10)); return { looping: seq[w - 1], dwelling: 0, valid, windows: w }; }; };
  const end = (sig) => run(busy, 0, 120, sig, 0.1).out.pop().v.vortex;
  assert.equal(end(mk([0.1, 0.2, 0.3, 0.4, 0.5, 0.4, 0.3, 0.9, 0.2, 0.3, 0.2, 0.9])), 0, 'one spike at the end is not a loop'); assert.equal(end(mk(Array(12).fill(0.7))), 0, '.7 is the bottom of the ramp: not yet a loop'); assert.equal(end(mk(Array(12).fill(0.3))), 0, '.3 is ordinary repetition'); assert.equal(end(mk(Array(12).fill(null))), 0, 'no reading (< 8 calls): nothing');
  assert.ok(end(mk([0.2, 0.3, 0.9, 0.95, 1, 0.98, 1, 0.97, 1, 1, 1, 1])) > 0.9, 'four held high windows: a loop'); assert.ok(end(mk([0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.8, 0.85, 0.82, 0.8])) < 0.5, 'a held .8 is a weak loop: a faint level, never full');
  const idle = run([{ kind: 'W', ta: 0, dur: 1, tok: 1 }], 0, 200, mk(Array(12).fill(1)), 0.1).out.pop(); assert.ok(idle.v.vortex < 0.1, 'idle drift wins over the vortex: ' + idle.v.vortex);
});
test('looping draws NO light: the shader has no beads, comet tails, rings or hole for it; it lives in the body flow map only', () => {
  const src = fs.readFileSync(new URL('./fluid-gpu.js', import.meta.url), 'utf8');
  assert.ok(!/two bright beads|comet tail|LOOPING: a drain/.test(src), 'the old bright-bead funnel is gone'); const sh = src.slice(src.indexOf('s47 READABLE swirl structure'), src.indexOf('s47 READABLE swirl structure') + 2500);
  assert.ok(!/uSt\.z/.test(sh), 'the colour pass (lighting / additive) never reads the looping level'); assert.match(src, /uSt3\.w \* uSt\.z \* exp\(/, 'the recirculation is in the veins flow map');
});
test('no state without its signal', () => {
  const none = run([], 0, 600).out.pop(); assert.equal(none.name, 'none'); assert.deepEqual([none.v.idle_drift, none.v.tool_wait, none.v.vortex, none.v.sleep, none.v.transition.pulse], [0, 0, 0, 0, 0]); assert.equal(stateRows(new StateMachine().info())[0], 'state: – (no events yet)');
  const demo = [{ kind: 'W', ta: 0, dur: 2, tok: 500 }]; const d = run(demo, 0, 10).out; assert.ok(d.every((x) => x.v.tool_wait === 0 && x.name !== 'tool'), 'an event with no tool fields never shows a tool wait');
  const few = { looping: 0.95, dwelling: 0.9, valid: 3, windows: 3 }, f = run([{ kind: 'W', ta: 0, dur: 100, tok: 1 }], 0, 30, () => few).out.pop(); assert.equal(f.v.vortex, 0, 'looping from only 3 windows (< persist 4) drives nothing'); assert.equal(sigOf(few).looping, 0.95, 'looping carries its own support'); assert.equal(sigOf(few).dwelling, null, 'dwelling still needs 4 windows with events');
  // focus change: a ripple only when the new window beats the noise floor
  let w = 0; const sig = (p) => (t) => { if (t >= 5 && w === 0) w = 1; return { focus: 200, noiseP: p, windows: w, valid: 1 }; };
  w = 0; const noisy = run(demo, 0, 8, sig(0.5)).out; assert.ok(noisy.every((x) => x.v.transition.pulse === 0), 'p = .5: no ripple');
  w = 0; const real = run(demo, 0, 8, sig(0.05)).out; const r0 = at(real, 5.1); assert.ok(r0.v.transition.pulse > 0.7 && r0.v.transition.age < 0.2, 'p = .05: a ripple ' + r0.v.transition.pulse); assert.ok(at(real, 8).v.transition.pulse < r0.v.transition.pulse * 0.25, 'it decays');
  // sleep only from a workspace status
  const long = run(demo, 0, 3600, () => null, 1).out.pop(); assert.equal(long.v.sleep, 0); assert.ok(long.v.idle_drift > 0.99 && long.name === 'idle');
  const M = new StateMachine(); for (let t = 0; t < 30; t += 0.1) M.step(factsOf(demo, t), null, t, 'asleep'); assert.ok(M.v.sleep > 0.99 && M.name() === 'asleep');
  M.step(factsOf(demo, 30), null, 30, 'awake'); assert.ok(M.v.wake > 0.9, 'leaving sleep wakes it'); for (let t = 30.1; t < 45; t += 0.1) M.step(factsOf(demo, t), null, t, 'awake'); assert.ok(M.v.sleep < 0.01 && M.v.wake < 0.01, 'colour returns, the heap lifts');
});
test('the driver binds an engine: ledger + its own tracker, reset on a new engine or a clock jump back; force() is marked', () => {
  const evs = []; const E = { t: 0, events: evs, push(k, ta, tok, dur) { const e = { kind: k, ta, tok, dur }; evs.push(e); return e; }, reset() { evs.length = 0; } };
  let src = E; const D = createStateDriver({ ledgerOf, feedTracker, SignalTracker }, { source: () => src });
  const e1 = E.push('W', 1, 400, 2); e1.agent = { turnKind: 'tool', tools: [{ id: 'a', name: 'Read' }] };
  for (E.t = 0; E.t < 10; E.t += 0.05) D.tick(); assert.equal(D.info().name, 'tool'); assert.ok(D.vec().tool_wait > 0.99);
  E.t = 1; D.tick(); assert.equal(D.machine.v.tool_wait, 0, 'clock jumped back: reset');
  D.force({ idle_drift: 0.5 }); assert.equal(D.vec().idle_drift, 0.5); assert.equal(D.info().forced, true); assert.equal(stateOf(D.info()).forced, true); D.force(null);
  src = null; assert.equal(D.tick(), null, 'no engine: no state');
});
test('liquid=0 / legacy identity: zero vector -> zero uniforms; the shader gate reads only the levels; states exist only under jade + liquid', () => {
  const z = stateUniforms(ZERO()); assert.ok(!stateActive(z)); assert.deepEqual(stateUniforms(null), { a: [0, 0, 0, 0], b: [0, 0, 0, 0], c: [0, 0, 0, 0] }); assert.ok(!stateActive(stateUniforms(null)));
  const v = ZERO(); v.phase.swirl = 123; v.breath = 0; assert.ok(!stateActive(stateUniforms(v)), 'a leftover swirl clock alone never opens the gate');
  const src = fs.readFileSync(new URL('./fluid-gpu.js', import.meta.url), 'utf8');
  assert.match(src, /STD = SHD && !OIT && num\('jade', 1\) && LIQ && num\('states', 1\) \?/, 'the driver exists only with the jade body AND ?liquid=1 (and ?states=0 turns it off)');
  assert.match(src, /stateUniforms\(STD \? STD\.vec\(\) : null\)/, 'without the driver the uniforms are zero');
  assert.match(src, /bool ST = uSt\.x \+ uSt\.y \+ uSt\.z \+ uSt\.w \+ uSt2\.y \+ uSt3\.x > 0\.0;/, 'the gate = the levels of stateActive');
  const fsTxt = src.match(/const JADE_FS = `([\s\S]*?)`;/)[1], main = fsTxt.slice(fsTxt.indexOf('void main(){'));
  for (const ln of main.split('\n')) { if (!/uSt|\bS\b|sed|clr|hTop/.test(ln)) continue; assert.ok(/^\s*(bool ST =|if \(ST|float G =|col \*= \(1\.0 - 0\.12|float ys =|if \(uSt2\.y|if \(uSt\.w|vec3 ax =|if \(uSt\.[yz]|vec3 ux =|float ph =|float V =|float fA =|float faA =|fa = mix\(faB|mid \+= upO|  vec3 qx =)/.test(ln) || /if \(ST/.test(ln), 'state code outside an ST gate: ' + ln.slice(0, 90)); }
  const head = fs.readFileSync(new URL('./fluid-gpu.js', import.meta.url), 'utf8'); assert.ok(head.includes("if (STD) STD.tick();"), 'ticked from stepSim (pause freezes it)');
});
test('true idle time: a 5-min gap compressed to 20 s of replay yields the drift of a true 5-min gap; the row says so', async () => {
  const { buildPlan, GAP_CAP } = await import('./replay.js');
  const calls = [{ t: 0, prefill: 3000, cached: 0, output: 300, dur_ms: 3000 }, { t: 303300, prefill: 3000, cached: 0, output: 300, dur_ms: 2000 }];   // call 1 ends at 3.3 s; call 2 starts 300 s later
  const { plan } = buildPlan(calls, false), w1 = plan.find((p) => p.k === 'W' && p.n === 1), r2 = plan.find((p) => p.k === 'R' && p.n === 2);
  assert.ok(Math.abs(w1.gapAfter.trueS - 300) < 1e-9 && w1.gapAfter.playS === GAP_CAP, 'the plan carries the true gap on the item that opens it'); assert.ok(Math.abs(r2.at - (3.3 + GAP_CAP)) < 1e-9, 'playback stays compressed');
  const ev = (p) => ({ kind: p.k, ta: p.at, dur: p.dur, tok: p.tok, agent: { turnKind: p.tk, tools: [], trueOff: p.sh || 0, gapAfter: p.gapAfter || null } });
  const comp = plan.filter((p) => p.n === 1).map(ev), end = 3.3 + GAP_CAP - 0.05;
  const a = run(comp, 0, end).out.pop(); assert.ok(Math.abs(a.f.gapS - a.f.gapPlayS * 300 / GAP_CAP) < 1e-6 && a.f.gapS > 295, 'true elapsed idle ' + a.f.gapS);
  const real = [{ kind: 'R', ta: 0, dur: 0.5, tok: 3000 }, { kind: 'W', ta: 0.3, dur: 3, tok: 300 }], b = run(real, 0, 3.3 + a.f.gapS, () => null, 0.5).out.pop();
  const want = 1 - Math.exp(-(a.f.gapS - LAW.idle.g0) / LAW.idle.tau);
  assert.ok(Math.abs(a.v.idle_drift - want) < 0.02 && Math.abs(a.v.idle_drift - b.v.idle_drift) < 0.02, `compressed ${a.v.idle_drift} vs true ${b.v.idle_drift} vs law ${want}`);
  const M = run(comp, 0, 3.3 + 12.8).M; assert.match(stateRows(M.info())[0], /^state: idle 3 min 12 s \(replay compressed to 20 s\) · drift 0\.\d\d$/);
  assert.equal(stateOf(M.info()).gapPlayS, GAP_CAP);
});
