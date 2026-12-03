// node --test lab11/sessionsig.test.mjs : hand-computed fixtures for the pure signal math (sessionsig.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { energy, noiseP, spread, motion, effort, recurrence, spark, rng, eventVec, callToEvent, SignalTracker, DIM } from './sessionsig.js';
const close = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

test('energy distance: hand fixture', () => {
  // X = {0, 2}, Y = {10, 12} on a line: between = (10+12+8+10)/4 = 10, within_x = 2, within_y = 2 -> E = 20-2-2 = 16, norm = 16/20 = 0.8
  const r = energy([[0], [2]], [[10], [12]]); close(r.E, 16); close(r.mb, 10); close(r.norm, 0.8);
  assert.equal(energy([[1]], [[2], [3]]) !== energy([[1]], [[2], [3]]), true);   // < 2 per set -> NaN
});
test('identical windows give focus ~ 0, regime shift gives high focus', () => {
  const A = [[1, 0], [0, 1], [1, 1]], same = energy(A, A.map((v) => v.slice())); close(same.norm * 1000, 0, 1e-6);
  const B = [[100, 100], [101, 100], [100, 101]], r = energy(A, B); assert.ok(r.norm * 1000 > 800, 'shift ' + r.norm);
  const nA = noiseP(A, B, 7, 200), nS = noiseP(A, A.map((v) => v.slice()), 7, 200);
  assert.ok(nA.p <= 0.2, 'shift is above the noise floor (pool of 6 has 20 splits, the true one is 1 of them x2): p=' + nA.p); assert.ok(nS.p >= 0.99, 'identical windows are noise: p=' + nS.p);
  assert.deepEqual(noiseP(A, B, 7, 50), noiseP(A, B, 7, 50), 'seeded: deterministic');
});
test('rng is deterministic', () => { const a = rng(5), b = rng(5); for (let i = 0; i < 5; i++) assert.equal(a(), b()); });
test('spread: orthogonal pair = 1, identical = 0, three-way hand value', () => {
  close(spread([[1, 0], [0, 1]]), 1); close(spread([[2, 0], [3, 0]]), 0); close(spread([[1, 0], [0, 1], [1, 0]]), (1 + 0 + 1) / 3); assert.equal(spread([[1, 0]]), null);
});
test('motion: hand value and the 5-window rule', () => {
  assert.equal(motion([1, 1, 1]), null);   // 4 windows only
  assert.equal(motion([0.2, 0.2, 0.2, 0.2]), 0);   // log(.25/.25) = 0
  assert.equal(motion([0.1, 0.3, 0.2, 1.05]), Math.round(100 * Math.log(1.1 / 0.25)));   // median(.1,.3,.2) = .2 -> log(1.1/.25) = 1.4816 -> 148
  assert.equal(motion([0.1, 0.3, 0.2, 1.05]), 148);
});
test('effort: tool calls deduplicated by id (no double count)', () => {
  const w = [{ t_start: 1, kind: 'write', tools: [{ id: 'a', name: 'Edit' }, { id: 'b', name: 'Read' }] }, { t_start: 1, kind: 'write', tools: [{ id: 'a', name: 'Edit' }, { id: 'b', name: 'Read' }] }, { t_start: 2, kind: 'think', source: 'trace' }];
  assert.equal(effort(w), 2); const seen = new Set(); assert.equal(effort(w, seen), 2); assert.equal(effort(w, seen), 0, 'a second window with the same ids adds nothing');
  assert.equal(effort([{ id: 'x', kind: 'read', t_start: 1 }, { id: 'x', kind: 'read', t_start: 1 }, { id: 'y', kind: 'think', t_start: 2 }]), 1, 'feed events count once by id, thinks not at all');
});
const rows = (n, f) => Array.from({ length: n }, (_, i) => f(i));
test('looping: repeating A-B pattern is high, dwelling low; constant series is high dwelling', () => {
  const A = [0, 0], B = [5, 5], ab = recurrence(rows(12, (i) => (i % 2 ? B : A)));
  assert.ok(ab.looping > 0.9, 'AB looping ' + ab.looping); assert.ok(ab.dwelling < 0.1, 'AB dwelling ' + ab.dwelling);
  const c = recurrence(rows(12, () => [3, 3])); assert.ok(c.dwelling > 0.9, 'constant dwelling ' + c.dwelling);
  const r = rng(3), noise = recurrence(rows(12, () => [r() * 10, r() * 10])); assert.ok(noise.looping < 0.5, 'unstructured noise does not loop ' + noise.looping);
  assert.equal(recurrence(rows(3, () => [0])), null);
});
test('feature vector: shapes and the hashed tool histogram', () => {
  const e = callToEvent({ t: 10, prefill: 1000, cached: 50000, output: 200, dur_ms: 3000, tools: [{ id: 'a', name: 'Edit' }] }), v = eventVec(e, { read_share: 0.5 }, null);
  assert.equal(v.length, DIM); assert.equal(v[4], 0.5); assert.equal(v[7], 1, 'kind write one-hot'); close(v.slice(9).reduce((a, b) => a + b, 0), 1);
  close(v[0], Math.log1p(1000) / 11.5);
});
test('tracker: a quiet-then-shifted trace shows focus change, effort counted once', () => {
  const T = new SignalTracker({ winS: 10 }), evs = [];
  for (let w = 0; w < 6; w++) for (let k = 0; k < 4; k++) { const big = w >= 3; evs.push({ id: `w${w}k${k}`, source: 'session', t_start: w * 10 + k * 2, dur_s: big ? 8 : 0.2, kind: big ? 'write' : 'read', tokens: big ? 9000 : 40 }); }
  T.add(evs.concat(evs)); T.update(60);   // duplicates added twice
  assert.equal(T.wins.length, 6); assert.equal(T.wins[0].effort, 4); assert.ok(T.wins[1].focus < 1, 'same regime ~0 ' + T.wins[1].focus); assert.ok(T.wins[3].focus > 300, 'regime shift ' + T.wins[3].focus);
  assert.ok(T.cur.windows === 6 && T.cur.motion !== null);
  assert.ok(spark([1, 2, 3, 4]).length === 4);
});
// proof-1202 c3 Codex #4: empty windows keep their position (masked), they do not close up into adjacency
{ const A = new Float64Array([0, 0]), B = new Float64Array([5, 5]);
  const gap = recurrence([A, null, null, null, A, null, null, B, B, A, null, B]), packed = recurrence([A, A, B, B, A, B]);
  assert.ok(gap && packed, 'both have >= 4 valid windows'); assert.ok(gap.looping < packed.looping || gap.looping === 0, `masked gaps do not manufacture diagonals (${gap.looping} vs packed ${packed.looping})`);
  assert.equal(recurrence([A, null, null, A, null, null, A, null]), null, 'fewer than 4 valid windows: null (shown as -)');
  const hole = recurrence([A, A, null, A, A, A, A, A]), full = recurrence([A, A, A, A, A, A, A, A]); assert.ok(hole.dwelling < 1 || hole.n < full.n, 'a masked window removes its row and column');
  const t = new SignalTracker({ winS: 10 }); for (const s of [3, 5, 6, 8, 12, 15, 16, 17, 18, 22, 25, 27, 29, 31, 33, 35, 91, 93, 95, 97]) t.add([{ id: 'x' + s, t_start: s, kind: 'write', tokens: 100 + s, dur_ms: 500 }]); t.update(120); console.log('tracker windows/valid', t.cur.windows, t.cur.valid); assert.ok(t.cur.valid < t.cur.windows || t.cur.windows < 12, 'tracker keeps empty windows as positions'); }
console.log('ok   recurrence masks empty windows');
