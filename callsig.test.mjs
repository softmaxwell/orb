// node --test lab11/callsig.test.mjs : audit-final #3: the session-dynamics signals take ONE sample per CALL (not per R/W render phase)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
globalThis.window = globalThis; globalThis.location = { search: '?replay=cc_42&from=1595&len=180&v2=1' };
const raw = fs.readFileSync(new URL('./traces/cc_42.json', import.meta.url), 'utf8');
globalThis.fetch = async () => ({ ok: true, json: async () => JSON.parse(raw) });
const { WaveEngine } = await import('./waves.js'), D = await import('./debugstate.js'), R = await import('./replay.js'), V = await import('./sessionsig.js');
const SECS = 60;
const E = new WaveEngine(); D.ledgerOf(E); window.__dash = { E }; await new Promise((r) => setTimeout(r, 20));
const T = new V.SignalTracker({ winS: 10 }), rp = window.__replay; assert.ok(rp, 'replay loaded');
E.t = 0; rp.pump(0); const t0 = E.events.length ? E.events[0].ta : 0;
for (let t = 0.1; t <= SECS; t += 0.1) { E.t = t; rp.pump(0.1); D.feedTracker(T, E); }
const plan = R.buildPlan(JSON.parse(raw).calls, true, { from: 1595, len: 180 }).plan;
const callPlan = plan.filter((p) => p.k === 'R' || p.carry);   // one item per call (a carried call has only its W)
const startedBy = (T_) => callPlan.filter((p) => p.call.at <= T_ - 0.0 + 1e-9);
test('cc_42 window: tracker samples = calls started (one per call)', () => {
  const evs = T.events.map((x) => x.e); assert.ok(evs.length > 5);
  const lastStart = Math.max(...evs.map((e) => e.t_start)), want = callPlan.filter((p) => p.call.at + t0 <= lastStart + 1e-6).length;
  assert.equal(evs.length, want); assert.equal(new Set(evs.map((e) => e.id)).size, evs.length);
  assert.ok(callPlan.filter((p) => p.call.at + t0 <= SECS - 0.1).length - evs.length <= 1, 'no call left unsampled');
});
test('values equal an independent computation from the call list', () => {
  const evs = T.events.map((x) => x.e);
  const want = callPlan.slice(0, evs.length).map((p, i) => V.callToEvent({ t: (p.call.at + t0) * 1000, prefill: p.call.pre, cached: p.call.ca, output: p.call.out, dur_ms: p.call.dur * 1000, tools: p.call.tools.map((x) => ({ id: null, name: x.nm })) }, i));
  for (let i = 0; i < evs.length; i++) { for (const k of ['prefill', 'cached', 'output', 'kind', 'tokens']) assert.equal(evs[i][k], want[i][k], k + ' #' + i); assert.ok(Math.abs(evs[i].t_start - want[i].t_start) < 1e-6 && Math.abs(evs[i].dur_s - want[i].dur_s) < 1e-9); }
  const A = new V.SignalTracker({ winS: 10 }); A.add(want.map((e, i) => ({ ...e, id: evs[i].id })), null); A.update(E.t);
  const strip = (c) => JSON.stringify({ ...c }); assert.equal(strip(A.cur), strip(T.cur));
});
test('a synthetic alternating R/W stream built from one call stream gives the per-call result', () => {
  const evs = T.events.map((x) => x.e), A = new V.SignalTracker({ winS: 10 }), B = new V.SignalTracker({ winS: 10 }), phase = [];
  A.add(evs, null);   // per call
  // the same calls delivered the OLD way (R then W phase events, same ledger entries): through feedTracker they must collapse back to the call samples
  const E2 = { t: E.t, events: [], push() {} }; for (const e of E.events) E2.events.push(e);
  D.feedTracker(B, E2); void phase; A.update(E.t); B.update(E.t);
  assert.equal(B.events.length, A.events.length); assert.equal(JSON.stringify(B.cur.looping), JSON.stringify(A.cur.looping)); assert.equal(JSON.stringify(B.cur.dwelling), JSON.stringify(A.cur.dwelling)); assert.equal(JSON.stringify(B.cur.spread), JSON.stringify(A.cur.spread));
});
test('#8 colour row = the shader tint share (decaying), labelled; #5 context measured only; #7 ring attribution follows the live event', () => {
  const orb = { jade: { tau: 30, tint: { r: 356, w: 644, t: 0 } }, stats: () => ({ tokens: 76128 }), ringState: () => ({ n: 2, top: { amp: 0.1, dir: [1, 0, 0], ageS: null, kind: null, id: null, tok: null } }), layerFrac: () => ({ crust: 0.2, mantle: 0.3, core: 0.5 }) };
  const ev = { kind: 'W', ta: 10, tok: 14979, dur: 150, agent: { prefill: 45604, cached: 0, output: 14979 } }, e2 = { t: 100, events: [ev], push() {} };
  const s = D.assemble({ orb, E: e2, replay: { name: 'x' }, tier: 2 }), row = s.causes.find((c) => c.id === 'color');
  assert.ok(Math.abs(row.mag - 0.356) < 1e-9); assert.match(row.label, /decaying read share/); assert.match(row.driver, /decayed/);
  assert.equal(s.agent.ctx.tokens, 45604); assert.equal(s.agent.ctx.source, 'measured'); assert.ok(Math.abs(s.agent.ctx.layers.core.tok - 22802) < 1e-6);
  assert.equal(s.surface.rings.top.kind, 'W'); assert.equal(s.surface.rings.top.tok, 14979); assert.equal(s.surface.rings.top.live, true);
  const e3 = { t: 100, events: [], push() {} }; assert.equal(D.assemble({ orb, E: e3, replay: { name: 'x' }, tier: 2 }).agent.ctx.tokens, null, 'replay without a measured call: no invented context');
});
