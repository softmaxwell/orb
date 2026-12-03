// node lab11/truth-fix.test.mjs : factcheck-codex truth fixes #1 (replay invents nothing), #3 (rotation injects no ring energy at constant event drive), #9 (real read share), #2 (slow, declared context radius)
import assert from 'node:assert'; import { buildPlan } from './replay.js'; import { eventGate, tipDirFilter, epiPushOf } from './chain3d.js'; import { createSurface, BIG, waveLaw } from './surface-sh.js';
import { feedTracker, readShareOf } from './debugstate.js'; import { eventVec } from './sessionsig.js'; import { eventRadius, BUDGET, NOMINAL_CTX, MAX_EVENT_TOK, SIZE_LABEL, CTX_RADIUS } from './ctxradius.js'; import * as OF from './overlay-fields.js';
import fs from 'node:fs';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok  ', name); };
t('#1 zero-size records make no phases and no drive', () => {
  const calls = [{ t: 0, dur_ms: 4000, prefill: 0, cached: 0, output: 0 }, { t: 5000, dur_ms: 1000, prefill: 500, cached: 500, output: 0, tools: [{ name: 'Edit' }] }, { t: 9000, dur_ms: 1000 }];
  const { plan } = buildPlan(calls, false); assert.equal(plan.length, 0, 'phases: ' + JSON.stringify(plan.map((p) => [p.k, p.tok])));
  const real = buildPlan([{ t: 0, dur_ms: 1000, prefill: 100, cached: 95, output: 3 }], false).plan; assert.deepEqual(real.map((p) => [p.k, p.tok]), [['R', 20], ['W', 10]], 'real small sizes keep the 20 / 10 floors');
  const w = buildPlan([{ t: 0, dur_ms: 1000, prefill: 0, output: 50 }], false).plan; assert.deepEqual(w.map((p) => p.k), ['W']);
  const carried = buildPlan([{ t: 0, dur_ms: 100000, output: 0 }, { t: 60000, dur_ms: 1000, output: 5 }], false, { from: 30, len: 60 }).plan; assert(carried.every((p) => p.tok > 0 && p.out > 0));
});
const DR = { gainSwell: 1, gainRing: 1, vmax: 3, vmin: 0.15, two: 1, pierce: 6, lmin: 3, vdown: 0.9, lobeCap: 0.75, lobeKnee: 0.5, dentFloor: 0.35, dentKnee: 0.15, paddleGate: 0.1 };
const sim = (rot, gate, secs = 12) => { const s = createSurface({ R: 1, ...BIG, ...waveLaw(4), wave: 4, RSHARE: 0.8, SIGR: 0.17, L: 12, DRIVE: DR }); s.setAxis([0, 1, 0]); const dt = 1 / 60, F_ = {}, G = {}, E = []; let xp;
  for (let i = 0; i < Math.round(secs / dt); i++) { const tm = i * dt, S = tm < 0.3 ? 0 : 1, x = epiPushOf(tm < 0.3 ? 0 : Math.min(1, (tm - 0.3) / 0.3)) , a = rot ? 2 * Math.PI * 0.5 * tm : 0, d = [Math.sin(a), 0.3, Math.cos(a)];
    const f = tipDirFilter(F_, d, dt, 0.5); let vt = f.vt * (x > 0.01 ? 1 : 0); if (gate) vt *= eventGate(G, x, dt); const vr = xp === undefined ? 0 : Math.max(0, (x - xp) / dt); xp = x; void S;
    s.drive(F_.d, x, vt, vr); s.step(dt, 0, 1); { const b = s.banks(); let e = 0; for (let i = 0; i < b.vR.length; i++) e += 0.5 * (b.vR[i] ** 2 + b.aR[i] ** 2); E.push(e); } } return E; };
t('#3 constant event energy + rotation: ring energy ~ 0 after onset settles (old tip-sweep forcing is not)', () => {
  const still = sim(false, true), rot = sim(true, true), oldRot = sim(true, false), k = 60 * 8;
  const dRot = Math.abs(rot[k] - still[k]), dOld = Math.abs(oldRot[k] - still[k]);
  assert(dOld > 1e-6 && dRot < 0.05 * dOld, `rotation extra RING-bank energy: gated ${dRot.toExponential(2)} vs ungated ${dOld.toExponential(2)}`);
  const g = {}; let last = 1; for (let i = 0; i < 600; i++) last = eventGate(g, 0.5, 1 / 60); assert(last < 1e-6, 'gate is 0 at constant push');
  const h = {}; let up = 0; for (let i = 0; i < 20; i++) up = eventGate(h, i * 0.02, 1 / 60); assert(up > 0.5, 'gate opens while the push grows');
});
t('#9 the tracker feature gets the real read share', () => {
  const la = [{ ta: 1, kind: 'R', tok: 300 }, { ta: 2, kind: 'W', tok: 100 }, { ta: 200, kind: 'R', tok: 9999 }];
  assert.equal(readShareOf(la, 10), 0.75); assert.equal(readShareOf([], 10), null); assert.equal(readShareOf(la, 100), null, '60 s window');
  let got; const tr = { lastT: null, reset() {}, add(f, ctx) { got = ctx; }, update() {} }; const E = { t: 10, events: [], push() {}, __ledger: { a: [{ ta: 1, kind: 'R', tok: 300, e: { agent: null }, id: 'a' }, { ta: 2, kind: 'W', tok: 100, e: {}, id: 'b' }] } };
  feedTracker(tr, E); assert.equal(got && got.read_share, 0.75, 'ctx ' + JSON.stringify(got));
  assert.equal(eventVec({ kind: 'read', tokens: 1 }, { read_share: 0.75 }, null)[4], 0.75);
});
t('#2 context radius is slow, declared, and one event stays in budget', () => {
  const nom = eventRadius(MAX_EVENT_TOK, NOMINAL_CTX); console.log('     20k event on 30k context: steady +' + (nom.steady * 100).toFixed(2) + ' % R, first second +' + (nom.firstSecond * 100).toFixed(3) + ' % R; worst slew ' + (100 * CTX_RADIUS.share * (CTX_RADIUS.max - 1) / CTX_RADIUS.tau).toFixed(2) + ' %/s');
  assert(nom.steady <= BUDGET.steadyNominal && nom.firstSecond <= BUDGET.perSecond);
  for (const ctx of [1, 100, 5000]) assert(eventRadius(MAX_EVENT_TOK, ctx).firstSecond <= BUDGET.perSecond, 'worst case first second at ctx ' + ctx);
  assert.equal(OF.BY.sizeCtx.label, SIZE_LABEL); assert(OF.BY.sizeCtx.gloss.length <= 44 && /slow/.test(OF.BY.sizeCtx.label));
  assert(/ctxRadius\(Rscale\)/.test(fs.readFileSync(new URL('./fluid-gpu.js', import.meta.url), 'utf8')) && /size = context held \(slow\)/.test(fs.readFileSync(new URL('./overlay-fields.js', import.meta.url), 'utf8')));
});
console.log(n + ' passed');
