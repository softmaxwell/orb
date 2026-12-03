// node lab11/ladder.test.mjs : S42 MEMORY LADDER + CHAIN FIT (owner 12-02: "do they work on a log time scale as designed where the inner cycle (core) is logged over time, lots more history vs the end cycle which is just the most recent work"; "cant they fit within the orb?").
// Every rung's time constant is read from the ladder PARAMETER (LADDER=<?ladder value> env, or the default work ladder; LADDER_SRC=game for the game default), never hard-coded here.
// (1) step response per rung (63 % at tau for rungs 1-4; the end circle's memory decays with ladder[0]; the core is the cumulative session mean), with the folded (stepped) path equal to the analytic one;
// (2) the push magnitude is the old fixed law (unchanged by the ladder); (3) the drawn chain (dash.js fitJoints, extracted verbatim) stays inside 0.9 R at the 20k worst case.
import fs from 'node:fs';
import { WaveEngine, EPI, LADDERS, parseLadder, ladderOf, memLabel, setTruth, axisOf, epiTok } from './waves.js';
import { chainGeom } from './chain3d.js';
import { REST } from './dots.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const SRC = process.env.LADDER ? `?ladder=${process.env.LADDER}` : process.env.LADDER_SRC === 'game' ? '?trace=game-0123456789ab' : '', LAD = ladderOf(SRC), L = LAD.tau;
console.log(`  ladder (${LAD.name}, end -> core): ${L.map(memLabel).join(' · ')}`);
ok(L.length === 6 && L.every((x, i) => i === 0 || x > L[i - 1]), 'ladder: six rungs, strictly increasing end -> core');
ok(JSON.stringify(parseLadder('5,30,120,600,3600,session')) === JSON.stringify(LADDERS.work) && ladderOf('').name === 'work' && ladderOf('?trace=game-0123456789ab').name === 'game' && ladderOf('?trace=game-0123456789ab&ladder=1,2,3,4,5,6').tau[5] === 6, 'ladder: parameter parses; work default, game traces pick the game ladder, ?ladder= overrides');
ok(parseLadder('1,2,3') === null && parseLadder('5,4,3,2,1,session') === null, 'ladder: malformed values are rejected (fall back to the default)');

const ARM = { gain: 0.17, gr: 2.35, gw: 1, tokp: 1.5, rate: 2, taper: 0, phasor: 1, endr: 1, endw: 4, swing: 2.5 };
const mk = () => { const E = new WaveEngine({ NR: 60000, NW: 40000 }); E.p.epi = { ...ARM }; E.setLadder(L); return E; };
const unit = (E, tok) => (E.p.epi.gain) * (E.p.epi.gw) * Math.pow(epiTok(tok, E.p.tokT0), E.p.epi.tokp);   // the write growth of a rung at full response (u = 1)
const wOf = (E, i, t) => E.epiSum(i, 6, 1, t).w;   // arm i (0 = core .. 5 = end)

// ---- (1) rungs 1-4: unit-gain first-order low-pass, rise AND fall = tau ----
for (let r = 1; r <= 4; r++) { const tau = L[r], i = 5 - r, E = mk(), U = unit(E, 4000); E.push('W', 0, 4000, 20 * tau);
  const a = wOf(E, i, tau) / U, b = wOf(E, i, 20 * tau) / U; E.events[0].dur = tau; const fall = wOf(E, i, 2 * tau) / wOf(E, i, tau);
  ok(Math.abs(a - (1 - Math.exp(-1))) < 0.005 && b > 0.999 && Math.abs(fall - Math.exp(-1)) < 0.005, `rung ${r} (arm ${i}, ${memLabel(tau)}): step response 63 % at tau (${(a * 100).toFixed(1)} %), unit gain (${b.toFixed(4)}), falls to 37 % one tau after the work stops (${(fall * 100).toFixed(1)} %)`); }
// one call barely moves the slow rungs; the end circle spikes
{ const E = mk(); E.push('W', 0, 4000, 4); const g = [0, 1, 2, 3, 4, 5].map((i) => wOf(E, i, 4) / unit(E, 4000)); console.log('  one 4 s write, response at its end per arm (core .. end):', g.map((x) => x.toFixed(3)).join(' '));
  ok(g[5] > 0.95 && g[4] < 0.6 && g[0] < 0.01 && g.every((x, i) => i < 2 || x >= g[i - 1] - 1e-12), 'one call: the end circle is at full response, each slower rung less, the core < 1 % (log memory; for the first ladder[4] the session mean equals the 1 h rung in size)'); }
// the folded path (events retired into the per-rung accumulators while stepping) equals the analytic sum
{ const A = mk(), B = mk(); const plan = [[1, 'W', 3000, 5], [9, 'R', 8000, 2], [30, 'W', 20000, 6], [80, 'R', 500, 1]]; for (const [t, k, n, d] of plan) { A.push(k, t, n, d); B.push(k, t, n, d); }
  const dt = 0.5; let worst = 0; for (let s = 0; s < 600; s++) { A.advance(dt); if (s % 40 === 39) for (let i = 0; i < 6; i++) { const x = A.epiSum(i, 6, 1, A.t), y = B.epiSum(i, 6, 1, A.t); worst = Math.max(worst, Math.abs(x.w - y.w) + Math.abs(x.r - y.r)); } }
  ok(worst < 1e-9 && A.events.length < B.events.length, `folding is exact: stepped (events retired, ${A.events.length} live) = analytic (${B.events.length} events) to ${worst.toExponential(1)}`); }
// the end circle: fast attack (full within a frame) and its memory decays with ladder[0]
{ const E = mk(), U = unit(E, 4000); E.push('W', 0, 4000, 4); const on = wOf(E, 5, 1 / 60) / U, t1 = 4 + 0.5, t2 = t1 + L[0], ratio = wOf(E, 5, t2) / wOf(E, 5, t1);
  ok(on > 0.2 && Math.abs(ratio - Math.exp(-1)) < 0.01, `end circle (${memLabel(L[0])}): ${(on * 100).toFixed(0)} % in the first frame, its memory falls 1/e in ladder[0] (${ratio.toFixed(3)})`); }
// the core: cumulative session mean, window max(elapsed, ladder[4])
{ const T4 = L[4], E = mk(), U = unit(E, 4000); E.push('W', 0, 4000, 2 * T4); const full = wOf(E, 0, 2 * T4) / U, half = wOf(E, 0, 4 * T4) / U, early = wOf(E, 0, T4 / 2) / U;
  ok(Math.abs(full - 1) < 1e-9 && Math.abs(half - 0.5) < 1e-9 && Math.abs(early - 0.5) < 1e-9, `core (${memLabel(L[5])}): busy the whole session = 1 (${full.toFixed(3)}), busy half of it = .5 (${half.toFixed(3)}), a fresh session averages over ${memLabel(T4)} (${early.toFixed(3)})`); }

// ---- (2) the push magnitude is unchanged: the old fixed law (S31 crust: attack .04, nu .3, tauS .25, memory .6 s), whatever the ladder ----
{ const pulse = (tau, D, tr, tf) => (tau < D ? 1 - Math.exp(-tau / tr) : (1 - Math.exp(-D / tr)) * Math.exp(-(tau - D) / tf)), old = (E, t) => { let S = 0; for (const e of E.events) { const tau = t - e.ta, D = Math.max(e.dur, 0.03); if (tau > 0) S += Math.pow(epiTok(e.tok, E.p.tokT0), 1.5) * (0.7 * pulse(tau, D, 0.04, 0.04) + 0.3 * pulse(tau, D, 0.25, 0.6)); } return 0.17 * S; };
  let worst = 0; for (const lad of [L, LADDERS.game, [0.5, 2, 8, 32, 128, Infinity]]) { const E = mk(); E.setLadder(lad); for (const [t, k, n, d] of [[0.1, 'W', 20000, 6], [2, 'R', 4000, 1], [9, 'W', 100, 0.4]]) E.push(k, t, n, d); for (let s = 0; s < 14 * 60; s++) { E.advance(1 / 60); worst = Math.max(worst, Math.abs(E.epiPush() - old(E, E.t))); } }
  ok(worst < 1e-12, `push magnitude: E.epiPush() equals the old law for every ladder (max diff ${worst.toExponential(1)})`); }

// ---- (3) the DRAWN chain fits inside 0.9 R at the 20k worst case (dash.js fitJoints, extracted verbatim) ----
{ setTruth(true); const src = fs.readFileSync(new URL('./dash.js', import.meta.url), 'utf8').split('\n'), i0 = src.findIndex((l) => /^function fitJoints/.test(l)), body = src.slice(i0, i0 + 2).join('\n');
  const fit = new Function('REST', 'orb', body + '\nreturn fitJoints;'), orb = { scale: 1, epiPush: { cap: 2.2 } }, fj = fit(REST, orb), S0 = axisOf(23, 66);
  let worst = 0, rest = 0;
  for (const [kind, N, dur] of [['W', 20000, 6], ['W', 20000, 12], ['R', 20000, 3], ['W', 1000, 2]]) {
    const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; const NN = 34470; E.layerTok = { core: 0.5 * NN, mantle: 0.3 * NN, crust: 0.2 * NN, ref: 0.5 * NN }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...EPI }; E.setLadder(L);
    const bas = {}, o = { rest: REST, edgeAt: () => REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1, sat: 1 } };
    for (let i = 0; i < 120; i++) { E.advance(1 / 60); chainGeom(E, S0, bas, o); } E.push(kind, E.t, N, dur);
    for (let i = 0; i < dur * 60 + 90; i++) { E.advance(1 / 60); const G = chainGeom(E, S0, bas, o), kd = G.kd * fj(G, G.kd); let m = 0; for (const j of G.J) m = Math.max(m, Math.hypot(j.cx, j.cy, j.cz) + j.len, Math.hypot(j.x, j.y, j.z)); worst = Math.max(worst, m * kd / REST); if (i === 0 && kind === 'W' && dur === 6) rest = m * kd / REST; } }
  ok(worst <= 0.9 + 1e-9, `drawn chain: every joint and every circle (|centre| + radius) inside 0.9 R at 20k (max ${worst.toFixed(3)} R; calm chain ${rest.toFixed(3)} R)`); }

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1); } console.log('\nall ladder checks passed');
