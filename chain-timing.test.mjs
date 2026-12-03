// node lab11/chain-timing.test.mjs : S31 chain accuracy. (1) every circle's write / read axis scales with the event (per-circle peaks), (2) the feed -> engine path on a recorded real trace
// (traces/cc_08.json): per read / write event, onset latency, time to peak, response window vs dur_s, monotonic magnitude. Pure Node, no browser. Prints the error distribution per kind.
import fs from 'node:fs';
import { WaveEngine, EPI } from './waves.js';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const DT = 1 / 60, ARM = { gain: 0.17, gr: 2.35, gw: 1, tokp: 1.5, rate: 2, taper: 0, phasor: 0, endr: 1, endw: 4, swing: 2.5 };   // exactly what fluid-gpu.js builds for ?epipush=1 (inner / attack / nu / tauMem come from waves.js EPI)
const mk = () => { const E = new WaveEngine({ NR: 60000, NW: 40000 }); E.p.epi = process.env.OLD ? { ...ARM, attack: 0, inner: 0, innerR: 0 } : ARM; return E; };   // OLD=1: the S29 law (before numbers)
const pct = (a, q) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };

// ---- (1) per-circle axis scale: a write scales the write axis of EVERY circle ----
const axis = (kind, tok, dur) => { const E = mk(); for (let i = 0; i < 120; i++) E.advance(DT); const t0 = E.t; E.push(kind, E.t, tok, dur); const pk = Array(6).fill(0), tp = Array(6).fill(0);
  for (let i = 0; i < (dur + 3) / DT; i++) { E.advance(DT); E.terms().forEach((q, j) => { const g = q.epi ? (kind === 'W' ? q.epi.w : q.epi.r) : 0; if (g > pk[j]) { pk[j] = g; tp[j] = E.t - t0; } }); } return { pk, tp }; };
for (const [tok, dur] of [[4000, 4], [20000, 6]]) { const a = axis('W', tok, dur); console.log(`  write ${tok} tok / ${dur} s: peak growth per circle`, a.pk.map((x) => x.toFixed(2)).join(' '), ' t_peak', a.tp.map((x) => x.toFixed(2)).join(' '));
  // S42 (owner 12-02, the log ladder): the inner circles are MEMORY on the ladder (E.ladder, end -> core), so one write grows them in proportion to dur / tau, not like the end circle. Deliberate change of the S31 assertions
  // (inner >= 55 % of the end, every circle > .5): every circle still grows on the write axis (> 0), the end circle by > .5, and each slower rung by no more than the faster one before it (the core equals the 1 h rung for the first hour).
  ok(a.pk.every((x) => x > 0) && a.pk[5] > 0.5, `S42 write ${tok}: every circle's write axis grows (min ${Math.min(...a.pk).toExponential(1)}), the end circle by > 0.5 (${a.pk[5].toFixed(2)})`);
  ok(a.pk.every((x, j) => j < 2 || x >= a.pk[j - 1] - 1e-12) && a.pk[4] < 0.5 * a.pk[5], `S42 write ${tok}: log memory, the growth falls rung by rung from the end (${a.pk[5].toFixed(2)}) to the core (${a.pk[0].toExponential(1)}); ladder ${mk().lad().join(', ')} s`);
  ok(a.tp.every((x) => x >= dur - 0.1), `S31 write ${tok}: every circle holds its peak until the write ends (t_peak ${Math.min(...a.tp).toFixed(2)}..${Math.max(...a.tp).toFixed(2)} of ${dur} s)`); }
{ const a4 = axis('W', 4000, 4), a20 = axis('W', 20000, 6), r4 = axis('R', 4000, 1), r20 = axis('R', 20000, 2);
  ok(a4.pk.every((x, j) => a20.pk[j] > x), 'S31 write axis magnitude grows with tokens for every circle (4k < 20k)'); ok(r4.pk.every((x, j) => r20.pk[j] > x), 'S31 read axis magnitude grows with tokens for every circle (4k < 20k)'); }
{ const sum = (E) => { let m = 0; E.terms().forEach((q) => { m += q.epi ? q.epi.m : 1; }); return m; }; const E = mk(); for (let i = 0; i < 120; i++) E.advance(DT); E.push('W', E.t, 4000, 3); for (let i = 0; i < 6 * 60; i++) E.advance(DT); ok(E.terms().every((q) => !q.epi || q.epi.m < 1.35), 'S31 memory tail: 3 s after a 3 s write ends the arms are back near rest (<1.35 x)'); }

// ---- (2) the feed -> engine path on a recorded trace (feeds.js Panel.ingest / tick, copied: queue at = t + sum(min(15, gap)) + QD, played in tick BEFORE advance) ----
const src = fs.readFileSync(new URL('./feeds.js', import.meta.url), 'utf8'), QD = +(/at: this\.t \+ at \+ ([0-9.]+)/.exec(src) || [0, 0])[1];   // the feed's own fixed queue delay (read from feeds.js so the test follows it)
const tr = JSON.parse(fs.readFileSync(new URL('./traces/cc_08.json', import.meta.url), 'utf8')), ev = [];
tr.calls.forEach((c, i) => { if (c.output > 0) ev.push({ id: 'w' + i, t_start: c.t / 1000, dur_s: Math.max(0.4, c.dur_ms / 1000), kind: 'write', tokens: c.output }); });
tr.events.forEach((e, i) => { if (e.kind === 'tool_result' && e.tokens > 0) ev.push({ id: 'r' + i, t_start: e.t / 1000, dur_s: Math.max(0.4, e.tokens / 2000), kind: 'read', tokens: e.tokens }); });   // read duration: the exporter's result - call time; the trace has none, so tokens / 2000 s (floor .4)
ev.sort((a, b) => a.t_start - b.t_start); let prev = ev[0].t_start, at = 0; for (const e of ev) { at += Math.min(15, Math.max(0, e.t_start - prev)); prev = e.t_start; e.sched = at; e.queueAt = at + QD; }
const isolated = (e) => { const E = mk(); for (let i = 0; i < 120; i++) E.advance(DT); const T0 = E.t; E.push(e.kind === 'read' ? 'R' : 'W', E.t, e.tokens, e.dur_s); const ser = [[], []];   // [arm 0 (core, innermost), the END arm]
  for (let i = 0; i < (e.dur_s + 6) / DT; i++) { E.advance(DT); const T = E.terms(); [0, 5].forEach((j, s) => ser[s].push(T[j].epi ? (e.kind === 'read' ? T[j].epi.r : T[j].epi.w) : 0)); } return { ser, T0 }; };
const sim = () => { const E = mk(), q = ev.map((e) => ({ ...e })), played = new Map(); let t = 0, k = 0; const t0 = E.t; while (k < q.length) { t += DT; while (k < q.length && q[k].queueAt <= t) { played.set(q[k].id, E.t); k++; } E.advance(DT); } return played; };   // E.t at the push of each event, in the real full-trace run
const played = sim(), res = { read: { on: [], onI: [], pk: [], win: [], winI: [], plat: [], firstI: [], memI: [] }, write: { on: [], onI: [], pk: [], win: [], winI: [], plat: [], firstI: [], memI: [] } };
const E0 = mk(); for (let i = 0; i < 120; i++) E0.advance(DT);
for (const e of ev) { const I = isolated(e), r = res[e.kind], T0 = I.T0; r.firstI.push(I.ser[0][0] > 0); r.memI.push(Math.max(...I.ser[0]) / Math.max(...I.ser[1]));
  [0, 1].forEach((s) => { const x = I.ser[s], pk = Math.max(...x); if (!(pk > 0)) return; const on = x.findIndex((v) => v > 0.01 * pk) + 1, w = x.map((v, i) => (v >= 0.5 * pk ? i : -1)).filter((i) => i >= 0), win = (w[w.length - 1] - w[0] + 1) * DT;
    if (s === 0) { r.onI.push(on * DT * 1000); r.winI.push(Math.abs(win - e.dur_s) / e.dur_s * 100); r.pk.push([e.tokens, pk, e.dur_s]); } else { r.on.push(on * DT * 1000); r.win.push(Math.abs(win - e.dur_s) / e.dur_s * 100); } });
  const lat = (played.get(e.id) - 120 * DT) ; void lat; }
// feed latency: the full-trace run's play time vs the scheduled time (E.t starts at 0 there; the clock advances with t)
const feedLat = ev.map((e) => (played.get(e.id) - e.sched) * 1000);
for (const kind of ['read', 'write']) { const r = res[kind]; const n = r.on.length;
  const mono = (() => { let bad = 0; for (const a of r.pk) for (const b of r.pk) if (b[0] > a[0] * 1.0001 && b[2] >= a[2] && b[1] < a[1] - 1e-9) { bad++; if (process.env.V) console.log('   viol', a, b); } return bad; })();   // a bigger action of at least the same duration never scales less
  console.log(`  ${kind} n=${n}: engine onset (inner arm) median ${pct(r.onI, 0.5).toFixed(1)} ms p95 ${pct(r.onI, 0.95).toFixed(1)} ms | end arm median ${pct(r.on, 0.5).toFixed(1)} p95 ${pct(r.on, 0.95).toFixed(1)} | window error vs dur_s (inner) median ${pct(r.winI, 0.5).toFixed(1)} % p95 ${pct(r.winI, 0.95).toFixed(1)} % | monotonic violations ${mono}`);
  // S42: the onset and window checks hold for the END arm (the event itself). The inner (core) arm is the session memory now (deliberate change): it must respond from the first frame (u > 0 at frame 1) and stay a memory (one event moves it < 5 % of the end arm), not follow dur_s.
  ok(n > 20, `S31 trace: ${n} ${kind} events measured`); ok(pct(r.on, 0.95) <= 1000 * DT + 1e-6 && r.firstI.every(Boolean), `S31 ${kind}: end-arm onset within 1 frame (16.7 ms) at p95 (${pct(r.on, 0.95).toFixed(1)} ms); the core moves from frame 1 too`);
  ok(pct(r.win, 0.95) <= 5, `S31 ${kind}: end-arm response window matches dur_s within 5 % at p95 (${pct(r.win, 0.95).toFixed(1)} %)`); ok(Math.max(...r.memI) < 0.05, `S42 ${kind}: the core is memory: one event moves it < 5 % of the end arm (max ${(Math.max(...r.memI) * 100).toFixed(2)} %)`); ok(mono === 0, `S31 ${kind}: magnitude is monotonic in tokens`); }
console.log(`  feed path: play time - scheduled time median ${pct(feedLat, 0.5).toFixed(1)} ms p95 ${pct(feedLat, 0.95).toFixed(1)} ms (feeds.js queue delay QD = ${(QD * 1000).toFixed(0)} ms + frame quantisation)`);
ok(pct(feedLat, 0.95) <= QD * 1000 + 1000 * DT + 1e-6, `S31 feed: events are played within 1 frame of (scheduled time + feeds.js queue delay ${(QD * 1000).toFixed(0)} ms) at p95 (${pct(feedLat, 0.95).toFixed(1)} ms)`); if (QD > DT) console.log(`  NOTE: feeds.js delays every event by a fixed ${(QD * 1000).toFixed(0)} ms (> 1 frame); set it to 0 for onset within 1 frame of the event (see PROGRESS NEEDS)`);
if (fails) { console.log('\n' + fails + ' FAILED'); process.exit(1); } console.log('\nall chain-timing checks passed');
