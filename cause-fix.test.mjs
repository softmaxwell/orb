// node lab11/cause-fix.test.mjs : proof-1202 c1 CAUSE lens fixes (replay exactness, axes, ring-down, debugState contract). Pure Node, no browser.
import assert from 'assert';
import fs from 'fs';
import { WaveEngine, EPI, epiTok, setTruth } from './waves.js';
import { chainGeom } from './chain3d.js';
import { assemble, ringAmp } from './debugstate.js';
setTruth(true);
const near = (a, b, t) => Math.abs(a - b) <= t;
const mkE = (epi = {}) => { const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; const N = 34470; E.layerTok = { core: 0.5 * N, mantle: 0.3 * N, crust: 0.2 * N, ref: 0.5 * N }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...EPI, ...epi }; return E; };
const run = (E, s, dt = 1 / 60) => { for (let i = 0; i < Math.round(s / dt); i++) E.advance(dt); };

// ---- replay: stubs, then the real module
globalThis.window = { __dash: null }; globalThis.location = { search: '?replay=cc_04&speed=4&test' };
const trace = JSON.parse(fs.readFileSync(new URL('./traces/cc_04.json', import.meta.url)));
globalThis.fetch = async () => ({ json: async () => trace });
const { buildPlan, GAP_CAP, LOOP_GAP } = await import('./replay.js?cause1');
await new Promise((r) => setTimeout(r, 20));
const RP = window.__replay;
{ // 6 / negative gap: sorted by true time, never clamped to a 0 gap; plan monotone so nothing blocks the head of the line
  const { plan, period } = buildPlan(trace.calls, false); assert(trace.calls.some((c, i) => i && c.t < trace.calls[i - 1].t), 'cc_04 has an out-of-order call');
  for (let i = 1; i < plan.length; i++) assert(plan[i].at >= plan[i - 1].at, 'plan sorted by start');
  const ts = trace.calls.map((c) => c.t / 1000).sort((a, b) => a - b); let at = 0; const R = plan.filter((p) => p.k === 'R'); assert.strictEqual(R.length, trace.calls.length);
  void at; void ts;   // c2 Codex #2: the gap rule moved to replay-idle.test.mjs (idle-only compression)
  const end = Math.max(...plan.map((p) => p.at + p.dur)); assert(near(period, end + LOOP_GAP, 1e-9), 'period = last END + LOOP_GAP'); assert(period >= plan[plan.length - 1].at + plan[plan.length - 1].dur + LOOP_GAP - 1e-9); }
{ // 5 / 7 / 10: frame-driven pump at speed 4 over 2 cycles: scheduled onset within 1 frame, dur = plan dur / speed EXACTLY, unique ids, the next cycle starts after the last end + LOOP_GAP
  const E = new WaveEngine(); window.__dash = { E }; const dt = 1 / 60, sp = RP.speed, per = RP.period / sp, pl = RP.plan; assert.strictEqual(sp, 4); let late = 0, n0 = 0; const seen = new Set(), got = [];
  for (let f = 0; f < Math.ceil(2.05 * per / dt); f++) { const before = E.events.length; RP.pump(dt); for (let i = before; i < E.events.length; i++) { const e = E.events[i]; late = Math.max(late, E.t - e.ta); got.push(e); } E.advance(dt); }
  assert(got.length >= 2 * pl.length, 'two cycles pushed: ' + got.length); assert(late <= dt + 1e-9, 'max lateness ' + late); // (pre-fix: up to 0.32 s)
  got.forEach((e, i) => { const p = pl[i % pl.length], cyc = Math.floor(i / pl.length); assert(near(e.dur, p.dur / sp, 1e-12), 'dur exactly plan/speed'); assert(near(e.ta, (p.at + cyc * RP.period) / sp, 1e-9), 'ta is the scheduled time'); const id = e.agent.tools.map((t) => t.id).join(); if (id) { assert(!seen.has(id), 'unique id ' + id); seen.add(id); } });
  const c1 = got.slice(pl.length), c0End = Math.max(...got.slice(0, pl.length).map((e) => e.ta + e.dur)); assert(c1[0].ta >= c0End + LOOP_GAP / sp - 1e-9, 'cycle 2 starts after cycle 1 ended + gap: ' + (c1[0].ta - c0End)); }

// ---- 1: zero events -> no arm change, no ring, rings.n readable under SH
{ const E = mkE(); run(E, 1); const a0 = E.terms().map((q) => [q.w, q.dR[0], q.dW[0], q.epi ? q.epi.m : 1]); run(E, 10); const a1 = E.terms().map((q) => [q.w, q.dR[0], q.dW[0], q.epi ? q.epi.m : 1]); assert.deepStrictEqual(a1, a0, 'no events: arm rates and scales unchanged over 10 s');
  const orb = { liqDbg: () => ({}), pulses: () => [], stats: () => ({ t: 0 }) }, d = assemble({ orb, E: { t: 5, events: [] } }); assert.strictEqual(d.surface.rings.n, null, 'no ring bank state -> rings n is null (shown -), never 0 or a guess');
  const d2 = assemble({ orb: { ...orb, ringState: () => ({ n: 2, top: { amp: 0.1, ageS: 1, kind: 1 } }) }, E: { t: 5, events: [{ kind: 'W', ta: 4, dur: 2, tok: 4000 }] } }); assert(d2.surface.rings.n === 2 && d2.surface.rings.source === 'ring bank', 'rings.n comes only from the ring bank (orb.ringState), never from event ages'); const d3 = assemble({ orb, E: { t: 5, events: [{ kind: 'W', ta: 4, dur: 2, tok: 4000 }] } }); assert.strictEqual(d3.surface.rings.n, null, 'an event alone makes no ring count'); }

// ---- 3: write moves the write axis, read the read axis, default phasor
{ assert.strictEqual(EPI.phasor, 1); const W = mkE(); W.push('W', W.t, 4000, 8); run(W, 4); const R = mkE(); R.push('R', R.t, 4000, 8); run(R, 4);
  const tw = W.terms(), tr = R.terms(); assert(tw.every((q) => q.dW[0] > 0 && q.dR[0] === 0 && q.epi.r === 0) && tw[tw.length - 1].dW[0] > 0.1, 'W: dW only'); assert(tr.every((q) => q.dR[0] > 0 && q.dW[0] === 0 && q.epi.w === 0) && tr[tr.length - 1].dR[0] > 0.1, 'R: dR only'); }   // S42: the inner arms remember on the log ladder (2 min .. session), so 4 s of one event moves them only a little (> 0); the end arm still moves > .1

// ---- 4: proportionality sweep 100 / 1k / 10k / 20k
{ const toks = [100, 1000, 10000, 20000], grow = (kind, N) => { const E = mkE(); E.push(kind, E.t, N, 8); run(E, 6); const q = E.terms()[2]; return q.epi.r + q.epi.w; };
  for (const kind of ['R', 'W']) { const g = toks.map((N) => grow(kind, N)); for (let i = 1; i < g.length; i++) assert(g[i] > g[i - 1], kind + ' growth monotone in tokens'); const slope = Math.log(g[3] / g[0]) / Math.log(toks[3] / toks[0]); assert(slope > 0.2 && slope < 0.6, kind + ' log-log slope band [0.2, 0.6]: ' + slope.toFixed(3)); }
  const amp = toks.map(ringAmp); for (let i = 1; i < amp.length; i++) assert(amp[i] > amp[i - 1], 'ring amp monotone'); const sa = Math.log(amp[3] / amp[1]) / Math.log(20); assert(sa > 0 && sa < 0.6, 'ring slope 1k..20k < 0.6: ' + sa.toFixed(3));
  assert(0.79 * (1 + EPI.gain * Math.pow(epiTok(20000), EPI.tokp)) - 1 < 0.75, '20k tip displacement < 0.75 R'); }

// ---- 8: arms rows are the exact terms of omega; len/k/w supplied
{ const E = mkE(); E.push('W', E.t, 8000, 3); E.push('R', E.t, 6000, 3); run(E, 1.5); const g = chainGeom(E, [0.3, 0.9, 0.2], {}, { rest: 0.84 }); assert.strictEqual(g.arms.length, 6);
  let wl = 0, ls = 0; for (const a of g.arms) { assert(a.len > 0 && Number.isFinite(a.w) && Number.isFinite(a.k), 'row filled'); wl += a.len * a.w; ls += a.len; } assert(near(g.omega, wl / ls, 1e-12), 'omega = sum(len w)/sum(len) from the rows');
  const d = assemble({ orb: { stats: () => ({}), armOmegas: () => [9, 9, 9, 9, 9, 9], chainOmega: { swirl: 99, tip: g.tipOmega } }, E, geom: g }); assert(d.chain.arms.every((a) => a.len != null && a.k != null && a.w != null), 'debugState arms have len, k, w');
  assert(near(d.chain.omega, wl / ls, 1e-12), 'debugState omega computed from the same arms'); }
// tip rate with the page's stretch branch (edge): tipOmega = the real rotation rate of the tip about S, lengths frozen (checked against a finite difference with the lengths held)
{ const E = mkE({ attack: 0 }); E.extOm = [0.8, 1.2, 1.7, 2.3, 3, 4]; E.push('W', E.t, 4000, 30); run(E, 2); const S = [0.3, 0.9, 0.2], o = { rest: 0.84, edgeAt: () => 0.84 * 0.97, reach: 0.79 }, basis = {}; let n = 0, ok10 = 0;
  const ang = (g) => Math.atan2(g.tip[0] * g.e2[0] + g.tip[1] * g.e2[1] + g.tip[2] * g.e2[2], g.tip[0] * g.e1[0] + g.tip[1] * g.e1[1] + g.tip[2] * g.e1[2]);
  for (let k = 0; k < 200; k++) { run(E, 0.07); const g0 = chainGeom(E, S, basis, o), a0 = ang(g0); const B = E.bandState(); const th = B.th.slice(), om = E.terms().map((q) => q.w); const dt = 1e-4; B.th.forEach((_, i) => { B.th[i] = th[i] + om[i] * dt; }); const g1 = chainGeom(E, S, basis, o); B.th.forEach((_, i) => { B.th[i] = th[i]; });
    const fd = Math.atan2(Math.sin(ang(g1) - a0), Math.cos(ang(g1) - a0)) / dt, r = Math.hypot(g0.tip[0], g0.tip[1], g0.tip[2]); if (r > 0.1 && Math.abs(g0.tipOmega0) > 0.3) { n++; if (Math.abs(fd - g0.tipOmega0) <= 0.1 * Math.abs(fd) + 0.05) ok10++; } }
  assert(n > 20 && ok10 >= 0.9 * n, `tipOmega vs rotation-only finite difference within 10 %: ${ok10}/${n}`); }

// ---- 9: ring-down: the arm scale decays smoothly after the event, no step at removal, longer for a bigger event (S42: measured on the END arm, the one whose memory is the event's own tail; the inner arms are on the slow ladder rungs, their memory folded into accumulators, so removal cannot step them)
{ const tail = (N) => { const E = mkE(); E.push('W', E.t, N, 2); const m = [], ev = []; let end = null; for (let f = 0; f < 60 * 80; f++) { E.advance(1 / 60); const T = E.terms(), q = T[T.length - 1]; m.push(q.epi ? q.epi.m : 1); ev.push(E.events.length); if (E.t > 2.2 && end == null && m[m.length - 1] < 1 + 2e-4) end = E.t; } return { m, ev, end }; };
  const a = tail(20000), b = tail(400); let step = 0; for (let i = 1; i < a.m.length; i++) { const s = Math.abs(a.m[i] - a.m[i - 1]); if (a.m[i - 1] > a.m[i - 2 < 0 ? 0 : i - 2] - 1e-12 && a.ev[i - 1] > a.ev[i]) step = Math.max(step, s); }
  let peak = 0, pi = 0; a.m.forEach((v, i) => { if (v > peak) { peak = v; pi = i; } }); for (let i = pi + 130; i < a.m.length; i++) assert(a.m[i] <= a.m[i - 1] + 1e-9, 'scale non-increasing after the event ended (frame ' + i + ')');
  assert(a.ev.indexOf(0) > 0 && step < 3e-4, 'removal step ' + step.toExponential(2) + ' (was 7e-3)'); assert(a.end > b.end + 1, `ring-down tied to energy: 20k ${a.end.toFixed(1)} s vs 400 tok ${b.end.toFixed(1)} s`); }
console.log('cause-fix ok');
