// node --test lab11/debugstate.test.mjs : the debugState contract (schema), explain(), the shState throttle, feedTracker
import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble, explain, throttleShState, attachDebugState, feedTracker, frameStats } from './debugstate.js';
import { SignalTracker } from './sessionsig.js';
const E = { t: 20, events: [{ kind: 'W', ta: 19, tok: 840, dur: 2 }, { kind: 'R', ta: 5, tok: 100, dur: 0.5 }] };
const orb = () => ({ stats: () => ({ t: 20, tokens: 5000, dots: 100, cap: 300, queued: 0, grainMs: 0.3, scale: 1, omega: 1.9, tip: [1, 0, 0], axis: [0, 1, 0], layers: { core: 0.5, mantle: 0.3, crust: 0.2 } }), chainOmega: { swirl: 1.9, tip: 2.2 }, armOmegas: () => [1, 1, 2, 2, 3, 3], bandState: () => ({ rate: 410, om: [0.9, 2.4, 7], end: 21 }), pulses: () => [{ d: [1, 0, 0], t0: 19.2, A: 0.14, kind: 'W' }], layerTok: () => ({ core: 10, mantle: 20, crust: 30 }), axis: [0, 1, 0], readDots() {}, shState: () => ({ mx: 0.18, mn: -0.07, nan: 0, am: [1, 0, 0], E: 0.012, moving: true, aspect: 1.04, law: { L: 6, GM: 11, NU: 1, wave: 4 } }) });
const KEYS = ['v', 't', 'wall', 'paused', 'renderer', 'agent', 'chain', 'bands', 'surface', 'events', 'causes', 'verdict', 'perf', 'faults'];
test('schema: every contract key is present, chain/arms filled from public getters', () => {
  const o = orb(); throttleShState(o); const s = assemble({ orb: o, E, fps: 60, simMs: 0.4, tier: 2, frames: { p50: 16.6, p95: 17, max: 20 } });
  for (const k of KEYS) assert.ok(k in s, 'missing ' + k); assert.equal(s.chain.arms.length, 6); assert.equal(s.agent.now.kind, 'W'); assert.equal(s.surface.peak.max, 0.18);
  assert.equal(s.causes.length, 8); assert.match(s.verdict, /^MOVING because: W 840 tok/);
});
test('unsupplied fields are null, not invented (tier 1 = no surface scan; no sh)', () => {
  const o = orb(); o.shState = () => null; const s = assemble({ orb: o, E, tier: 1 }); assert.equal(s.surface.peak, null); assert.equal(s.surface.energy, null); assert.equal(s.agent.detail, null); assert.equal(s.perf.gpuMs, null); assert.equal(s.perf.renderMs, null);
  const bare = assemble({ orb: null, E: null, tier: 1 }); assert.equal(bare.chain, null); assert.equal(bare.agent, null);
});
test('explain: still and moving sentences', () => {
  const still = assemble({ orb: orb(), E: { t: 100, events: [{ kind: 'W', ta: 5, tok: 10, dur: 1 }] }, tier: 0 }); still.surface.rings = { n: 0, top: null }; still.chain.omega = 0.01; still.agent.now = null;
  assert.match(explain(still), /^STILL because: no event in 95 s/);
});
test('shState throttle: 100 calls in 400 ms bake once; force and expiry bake again', () => {
  let t = 0, n = 0; const o = { shState: () => ({ n: ++n }) }; throttleShState(o, 500, () => t);
  for (let i = 0; i < 100; i++) { t = i * 4; o.shState(); } assert.equal(n, 1); t = 600; o.shState(); assert.equal(n, 2); o.shState(true); assert.equal(n, 3); assert.equal(throttleShState(o), false, 'idempotent');
});
test('attachDebugState does not override a renderer that supplies its own', () => { const o = { debugState: () => 1 }; assert.equal(attachDebugState(o, () => ({})), false); const p = orb(); assert.equal(attachDebugState(p, () => ({ E })), true); assert.equal(p.debugState().v, 1); });
test('feedTracker is idempotent per event and resets on a clock jump back', () => {
  const T = new SignalTracker({ winS: 10 }), e = { t: 30, events: [] }; for (let i = 0; i < 12; i++) e.events.push({ kind: 'W', ta: i * 2, tok: 100 + i, dur: 1 });
  feedTracker(T, e); feedTracker(T, e); assert.equal(T.events.length, 12); assert.ok(T.wins.length >= 2); e.t = 2; feedTracker(T, e); assert.equal(T.wins.length, 0);
});
test('frameStats', () => { const r = new Float32Array(10).fill(16); r[3] = 40; const f = frameStats(r, 10); assert.equal(f.max, 40); assert.equal(f.p50, 16); });
import { rendererKind } from './debugstate.js';
test('rendererKind reports the true renderer (jade + hue + jadedots, sand skin, dots)', () => {
  assert.equal(rendererKind({ jade: { hue: 'jade', dots: 0.12 } }, ''), 'jade(jade)+jadedots 0.12'); assert.equal(rendererKind({ jade: { hue: 'cyan', dots: 0 } }, ''), 'jade(cyan)');
  assert.equal(rendererKind({ shSkin: {} }, ''), 'sand skin + dots'); assert.equal(rendererKind({ readDots() {} }, ''), 'dots'); assert.equal(rendererKind(null, ''), null);
});
test('agent detail comes from event.agent (tool, turnKind); null without it', () => {
  const e2 = { t: 5, events: [{ kind: 'W', ta: 4.5, tok: 100, dur: 1, agent: { tool: 'Edit', turnKind: 'tool' } }] };
  const s = assemble({ orb: null, E: e2, tier: 1 }); assert.equal(s.agent.detail.tool, 'Edit'); assert.equal(s.agent.now.label, 'Edit'); assert.equal(assemble({ orb: null, E, tier: 1 }).agent.detail, null);
});

// proof-1202 Depth #5: all five scripted verdict states, each from state alone
test('explain: five scripted states (event / rings / swirl / surface settling / still)', () => {
  const base = () => { const s = assemble({ orb: orb(), E: { t: 100, events: [{ kind: 'W', ta: 5, tok: 10, dur: 1 }] }, tier: 1 }); s.agent.now = null; s.surface.rings = { n: 0, top: null }; s.chain.omega = 0; s.surface.moving = false; return s; };
  const a = base(); a.agent.now = { kind: 'R', tokens: 900, ageS: 0.5, durS: 1, progress: 0.5 }; assert.match(explain(a), /^MOVING because: R 900 tok 0\.5 s ago \(50% in\)$/);
  const b = base(); b.surface.rings = { n: 2, top: { amp: 0.12 } }; assert.match(explain(b), /^MOVING because: 2 ring pulses \(top amp 0\.12 R\)$/);
  const c = base(); c.chain.omega = -1.5; assert.match(explain(c), /^MOVING because: swirl -1\.50 rad\/s$/);
  const d = base(); d.surface.moving = true; d.surface.energy = 0.0123; assert.match(explain(d), /^MOVING because: surface still settling \(E 0\.0123 rel\)$/);
  const e = base(); assert.match(explain(e), /^STILL because: no event in 95 s, arms coasting at 0\.00 rad\/s/);
  const f = assemble({ orb: orb(), E: { t: 1, events: [] }, tier: 1 }); f.surface.rings = { n: 0, top: null }; f.chain.omega = 0; f.surface.moving = false; assert.match(explain(f), /^STILL because: no events yet/);
});
test('proof-1202 c2 Depth: tier 1 samples shState too, so the verdict agrees with tier 2 (no STILL / surface-not-supplied while the skin moves)', () => {
  const o = orb(); o.shState = () => ({ E: 0.02, aspect: 1, nan: 0, moving: true, mx: 0.1, mn: -0.1, am: [0, 1, 0], law: null }); const calm = { t: 100, events: [{ kind: 'W', ta: 5, tok: 10, dur: 1 }] };
  const v1 = assemble({ orb: o, E: calm, tier: 1 }).verdict, v2 = assemble({ orb: o, E: calm, tier: 2 }).verdict; assert.equal(v1, v2); assert.match(v1, /surface still settling/); assert.doesNotMatch(v1, /not supplied/);
});
test('proof-1202 c3 Codex #8: vector tipV -> speed, exact active interval, ringState passthrough, no ring => null', () => {
  const o = orb(); o.pulses = () => []; o.epiState = () => ({ tipV: [3, 4, 0], x: 0, vt: 1, vr: 0, ratio: 1, flat: true });
  const done = { t: 20, events: [{ kind: 'W', ta: 10, tok: 500, dur: 9.8 }] };   // ended at 19.8: not live at 20
  const s = assemble({ orb: o, E: done, tier: 1 }); assert.equal(s.chain.tipV, 5, 'tipV speed = |v|'); assert.equal(s.events.length, 0, 'an event that ended 0.2 s ago is not active'); assert.doesNotMatch(s.verdict, /MOVING because: W/);
  assert.equal(assemble({ orb: orb(), E: done, tier: 1 }).chain.tipV, null, 'no tipV: null');
  assert.equal(s.surface.rings.n, null, 'no ringState: n is null (-)');
  o.ringState = () => ({ n: 2, top: { amp: 0.05, ageS: 1, kind: 'W', id: 'w7', tok: 500 } }); const r = assemble({ orb: o, E: done, tier: 1 }).surface.rings; assert.equal(r.n, 2); assert.equal(r.top.id, 'w7');
});
test('s27 dots cause row: only R/W events drive it (a newer think event does not)', async () => {
  const { causesOf } = await import('./debugstate.js'), s = { agent: { recent: [{ id: 'e2', kind: 'T', tokens: 400, ageS: 1 }, { id: 'e1', kind: 'W', tokens: 6000, ageS: 5 }] }, chain: null, surface: null, bands: null, perf: { dots: { live: 10, cap: 100, queued: 0 } } };
  const d = causesOf(s).find((c) => c.id === 'dots'); assert.equal(d.lastEventId, 'e1'); assert.equal(d.drivingKind, 'W');
  s.agent.recent = [{ id: 'e2', kind: 'T', tokens: 400, ageS: 1 }]; assert.equal(causesOf(s).find((c) => c.id === 'dots').lastEventId, null); });
