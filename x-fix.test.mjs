// node lab11/x-fix.test.mjs : proof-1202 c1 Queue X (chain geometry, pause, ledger, sessionsig nulls, labels, README). Pure Node.
import assert from 'assert';
import fs from 'fs';
import { WaveEngine, EPI, setTruth } from './waves.js';
import { chainGeom } from './chain3d.js';
import { assemble, ledgerOf, feedTracker } from './debugstate.js';
import { SignalTracker, motion, callToEvent, eventVec } from './sessionsig.js';
setTruth(true);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mkE = () => { const E = new WaveEngine(); E.p.NR = 19432; E.p.NW = 15038; const N = 34470; E.layerTok = { core: 0.5 * N, mantle: 0.3 * N, crust: 0.2 * N, ref: 0.5 * N }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...EPI }; return E; };
const run = (E, s, dt = 1 / 60) => { for (let i = 0; i < Math.round(s / dt); i++) E.advance(dt); };
const S = [0.3, 0.9, 0.2], edge = 0.84 * 0.97;
const cfgs = { pole: { rest: 0.84, edgeAt: () => edge, reach: 0.79, scale: 1, epi: { cap: 2.2, gmax: 4, pole: true } }, whole: { rest: 0.84, edgeAt: () => edge, reach: 0.79, scale: 1, epi: { cap: 2.2 } }, plain: { rest: 0.84, edgeAt: () => edge, reach: 0.79, scale: 1 } };

// ---- Codex 4: every arm vector lies in its own circle plane (the normal qu x qv) and equals the joint difference; the circle radius is the arm length
for (const [name, o] of Object.entries(cfgs)) { const E = mkE(), basis = {}; E.push('W', E.t, 4000, 3); E.push('R', E.t + 0.4, 20000, 3); let worst = 0, worstR = 0, worstJ = 0;
  for (let k = 0; k < 120; k++) { run(E, 0.05); const g = chainGeom(E, S, basis, o);
    g.J.forEach((j, i) => { const a = [j.x - j.cx, j.y - j.cy, j.z - j.cz], l = Math.hypot(...a), nrm = cr(j.qu, j.qv); if (l > 1e-6) worst = Math.max(worst, Math.abs(dot(a, nrm)) / l); if (j.r != null) worstR = Math.max(worstR, Math.abs(j.r - l) / Math.max(l, 1e-6)); if (i) worstJ = Math.max(worstJ, Math.hypot(j.cx - g.J[i - 1].x, j.cy - g.J[i - 1].y, j.cz - g.J[i - 1].z)); }); }
  assert(worst < 1e-9, `${name}: arm off its circle plane by ${worst}`); assert(worstJ < 1e-9, `${name}: joints are not chained`); }

// ---- Codex 4: the reported tip velocity and angular velocity are the finite difference of the final world tip, arm growth included (an R event that only grows arms had tipOmega 0)
for (const [name, o] of Object.entries(cfgs)) { const E = mkE(), basis = {}; E.push('R', E.t, 20000, 2); run(E, 0.5); chainGeom(E, S, basis, o); let n = 0, ok = 0, grow = 0;
  for (let k = 0; k < 150; k++) { const g0 = chainGeom(E, S, basis, o); run(E, 1 / 60); const g1 = chainGeom(E, S, basis, o), p0 = g0.tip, p1 = g1.tip, fd = [0, 1, 2].map((c) => (p1[c] - p0[c]) * 60);
    assert(g1.tipFD, 'finite-difference path used'); const err = Math.hypot(fd[0] - g1.tipV[0], fd[1] - g1.tipV[1], fd[2] - g1.tipV[2]); n++; if (err <= 1e-9 + 1e-6 * Math.hypot(...fd)) ok++; if (Math.abs(g1.tipOmega - g1.tipOmega0) > 0.01) grow++; }
  assert.strictEqual(ok, n, `${name}: reported tipV equals the finite difference of the tip (${ok}/${n})`); assert(grow > 0 || name === 'plain', name + ': growth changes the rate'); }
// repeated calls at one engine time give one answer (the page asks several times per frame)
{ const E = mkE(), basis = {}; E.push('W', E.t, 5000, 2); run(E, 1); chainGeom(E, S, basis, cfgs.pole); run(E, 1 / 60); const a = chainGeom(E, S, basis, cfgs.pole), b = chainGeom(E, S, basis, cfgs.pole); assert.deepStrictEqual(a.tipV, b.tipV); assert.strictEqual(a.tipOmega, b.tipOmega); }

// ---- Codex 5: pause freezes the whole sim: the page does not call orb.step while paused; the geometry at a frozen engine time is identical, and resume is continuous
{ const src = fs.readFileSync(new URL('./dash.js', import.meta.url), 'utf8'); assert(/const simLive = !paused \|\| stepRun > 0/.test(src) && /if \(orb && simLive\) orb\.step\(dt\)/.test(src), 'dash.js: orb.step only when live (not paused)'); assert(!/if \(orb\) orb\.step\(dt\)/.test(src));
  const E = mkE(), basis = {}; E.push('W', E.t, 6000, 3); run(E, 1.5); const g0 = chainGeom(E, S, basis, cfgs.pole), t = g0.tip.slice(); const g1 = chainGeom(E, S, basis, cfgs.pole); assert.deepStrictEqual(g1.tip, t, 'frozen engine: the same tip'); assert.deepStrictEqual(g1.tipV, g0.tipV);
  run(E, 1 / 60); const g2 = chainGeom(E, S, basis, cfgs.pole); run(E, 1 / 60); const g3 = chainGeom(E, S, basis, cfgs.pole), v2 = Math.hypot(...g2.tipV), v3 = Math.hypot(...g3.tipV); assert(Math.abs(Math.hypot(g2.tip[0] - t[0], g2.tip[1] - t[1], g2.tip[2] - t[2]) * 60 - v2) < 1e-9, 'resume: the first step moves the tip by exactly its reported velocity'); assert(v3 < 2 * v2 + 0.5 && v2 < 2 * v3 + 0.5, `resume: continuous speed ${v2} -> ${v3}`); }

// ---- Codex 8: the ledger keeps events the engine pruned; minute stats read it; signals ledger is bounded (S42: run 60 s, the end circle's ladder memory is 5 s, so an event's tail lasts ~45 s before the engine drops it)
{ const E = mkE(); E.push('W', 0, 1000, 0.5); E.push('R', 1, 3000, 0.5); const L = ledgerOf(E); E.push('W', 2, 2000, 0.5); assert.strictEqual(L.a.length, 3); run(E, 60); assert(E.events.length < 3, 'engine pruned its events: ' + E.events.length);
  const orb = { stats: () => ({}) }, d = assemble({ orb, E }); assert.strictEqual(d.agent.rate.eventsPerMin, 3, 'minute count from the ledger'); assert(Math.abs(d.agent.rate.readShare - 3000 / 6000) < 1e-9, 'read share from the ledger');
  for (let i = 0; i < 6000; i++) E.push('R', 30 + i * 0.001, 10, 0); assert(ledgerOf(E).a.length <= 4096, 'ledger bounded'); E.reset(); assert.strictEqual(ledgerOf(E).a.length, 0, 'reset clears the ledger'); }

// ---- Codex 9: sessionsig nulls, motion needs 4 valid consecutive energies, full reset, bounded history, ms trace time
{ assert.strictEqual(motion([1, 2, null, 3]), null); assert.strictEqual(motion([1, 2, 3]), null); assert.strictEqual(motion([null, 1, 2, 3]), null); assert.notStrictEqual(motion([1, 2, 3, 4]), null);
  const T = new SignalTracker({ winS: 10 }); for (let w = 0; w < 5; w++) T.add([{ id: 'w' + w, source: 'demo', t_start: w * 10 + 1, dur_s: 1, kind: 'write', tokens: 500 }]); T.update(60);
  assert(T.cur.focus === null && T.cur.motion === null, 'one-event windows: focus and motion null'); assert(T.Es.every((x) => x === null), 'energies null, no zeros'); T.reset(); assert.strictEqual(T._effSeen, null); assert.strictEqual(T.lastT, null); assert.strictEqual(T.Es.length, 0);
  const B = new SignalTracker({ winS: 1, keep: 8 }); for (let i = 0; i < 4000; i++) B.add([{ id: 'b' + i, source: 'demo', t_start: i * 0.5, dur_s: 0.1, kind: i % 2 ? 'read' : 'write', tokens: 100 + i % 7 }]); B.update(2000); assert(B.events.length < 40 && B.seenIds.size < 40 && B.Es.length <= 64 && B.wins.length <= 8, `bounded: ${B.events.length} ${B.seenIds.size}`);
  const e1 = callToEvent({ t: 1917, prefill: 10, cached: 0, output: 5, dur_ms: 1000, tools: [] }), e0 = callToEvent({ t: 0, prefill: 10, cached: 0, output: 5, dur_ms: 1000, tools: [] }); assert.strictEqual(e1.t_start, 1.917, 'trace ms -> s'); assert(Math.abs(eventVec(e1, null, e0)[5] - Math.log1p(1917) / 11.5) < 1e-9, 'gap is 1917 ms, not 1917000'); }

// ---- privacy: feeds labels gated, README demo URL
{ const f = fs.readFileSync(new URL('./feeds.js', import.meta.url), 'utf8'); assert(/LABELS = q\.get\('labels'\) === '1'/.test(f) && /label: LABELS \? e\.label : null/.test(f) && /labelText\(LABELS, fl\.label\)/.test(f) && !/\$\{fl\.label\}/.test(f), 'feeds.js labels only with ?labels=1');
  assert(/index\.html\?v2=1/.test(fs.readFileSync(new URL('./README.md', import.meta.url), 'utf8')), 'README names index.html?v2=1'); }
console.log('x-fix ok');
