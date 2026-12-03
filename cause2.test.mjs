// node lab11/cause2.test.mjs : proof-1202 c2 CAUSE fixes, each reproducing the auditor's measurement (audit_Cause.md #3 #5 #7 #8). Pure Node, no browser.
//   LAB=<dir/>  runs the same measurements against another tree (e.g. the audit snapshot) to print the BEFORE numbers; OLDORDER=1 emulates the old dash.js frame order (#5).
import fs from 'fs'; import { fileURLToPath } from 'url';
const A = process.env.LAB || fileURLToPath(new URL('./', import.meta.url)); const OLD = !!process.env.LAB || !!process.env.OLDORDER;
const W = await import(A + 'waves.js'), C = await import(A + 'chain3d.js'), D = await import(A + 'dots.js'); const { WaveEngine, setTruth, EPI } = W; setTruth(true);
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); }; const dt = 1 / 60;
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const PAD = { cap: 2.5, base: 0, om: [7, 2.4, 0.9], gain: [0.4, 0.6, 0.8], tau: [0.6, 0.7, 0.8], wref: [150, 60, 30], armShare: [1.0, 1.6] };
const ARM = { gain: 0.17, gr: 2.35, gw: 1, tokp: 1.5, rate: 2, taper: 0, phasor: 1, endr: 1, endw: 4, swing: 2.5 };
function mkSim() {   // the page's frame loop (dash.js update + orb.step's stepBands), engine side only
  const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; const N = 34470; E.layerTok = { core: 0.5 * N, mantle: 0.3 * N, crust: 0.2 * N, ref: 0.5 * N }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...ARM };
  const S = { E, now: 0, band: [0, 0, 0], omL: [0, 0, 0], evs: [], basis: {}, pump: null, geom: null };
  const armOm = () => [2, 2, 1, 1, 0, 0].map((l, i) => S.omL[l] * PAD.armShare[i % 2] / 1.3), push0 = E.push.bind(E);
  E.push = (k, t, tok, dur) => { const e = push0(k, t, tok, dur); if (e && k !== 'R') { const d0 = Math.max(0.2, dur || 1); S.evs.push({ t0: S.now, t1: S.now + d0, rate: tok / d0 }); } return e; };   // fluid-gpu addCall: the orb registers the event at push
  const stepBands = (h) => { let rate = 0; for (let i = S.evs.length - 1; i >= 0; i--) { if (S.evs[i].t1 < S.now) S.evs.splice(i, 1); else if (S.evs[i].t0 <= S.now) rate += S.evs[i].rate; } for (let l = 0; l < 3; l++) { S.band[l] += (rate - S.band[l]) * (1 - Math.exp(-h / PAD.tau[l])); const raw = PAD.om[l] * PAD.gain[l] * (1 - Math.exp(-S.band[l] / PAD.wref[l])); S.omL[l] = PAD.cap * Math.tanh(raw / PAD.cap); } };
  const axis = [0, 0.94, 0.34], REST = D.REST;
  S.update = (h) => { E.extOm = armOm(); if (S.pump) S.pump(h); E.advance(h); S.geom = C.chainGeom(E, axis, S.basis, { rest: REST, edgeAt: () => REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1 } });
    stepBands(h); if (!OLD && E.syncOm) E.syncOm(armOm()); S.now += h; };   // OLD: no syncOm (the rate showed one frame late)
  return S;
}
// ---- #3 a READ must not change any arm's turning
{ const run = (rd) => { const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; E.p.epi = { ...ARM }; const S = mkSim(); S.pump = null; for (let i = 0; i < 60; i++) S.update(dt); S.E.push('W', S.E.t, 8000, 6); for (let i = 0; i < 180; i++) S.update(dt); const th0 = S.E.bandState().th.slice(); if (rd) S.E.push('R', S.E.t, 20000, 0.5); for (let i = 0; i < 30; i++) S.update(dt); return S.E.bandState().th.map((x, i) => x - th0[i]); };
  const a = run(false), b = run(true); console.log(`  #3 end-arm angle advance over 0.5 s: no read ${a[5].toFixed(3)}, with read ${b[5].toFixed(3)} rad`);
  ok(Math.abs(b[5] - a[5]) < 0.02 && b.slice(0, 5).every((x, i) => Math.abs(x - a[i]) < 1e-3), '#3 a read leaves every arm turning unchanged (end arm 2.29 vs 4.86 before the fix)'); }
// ---- #5 arm rate changes in the push frame
{ const S = mkSim(); for (let i = 0; i < 120; i++) S.update(dt); const w0 = S.E.terms().map((q) => q.w); S.E.push('W', S.E.t + 0.5 * dt, 4000, 3); S.update(dt); const w1 = S.E.terms().map((q) => q.w), dm = w1.map((x, i) => x - w0[i]); console.log('  #5 arm-rate delta in the push frame', dm.map((x) => x.toFixed(3)).join(' '));
  ok(dm.slice(0, 4).every((x) => Math.abs(x) > 1e-3), '#5 a write changes the (core / mantle) arm rates in the push frame, not one frame later'); }
// ---- #7 speed-invariant amplitude (engine-only, the page's epipush law)
{ const peak = (kind, tok, dur, sp) => { const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; E.layerTok = { core: 17235, mantle: 10341, crust: 6894, ref: 17235 }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...ARM }; E.evSpeed = sp; E.push(kind, 0.001, tok, dur / sp); let pk = 0; for (let i = 0; i < 4000 * 0.6 + 600; i++) { E.advance(1 / 240); const q = E.terms()[5]; pk = Math.max(pk, kind === 'R' ? q.dR[0] : q.dW[0]); } return pk; };
  const { plan } = (await import(A + 'replay.js')).buildPlan(JSON.parse(fs.readFileSync(A + 'traces/cc_04.json', 'utf8')).calls); const seen = new Set(); let n = 0, lose = 0, worst = 1;
  for (const p of plan) { const key = p.k + p.tok + '_' + p.dur; if (seen.has(key) || seen.size > 120) continue; seen.add(key); const r = peak(p.k, p.tok, p.dur, 4) / peak(p.k, p.tok, p.dur, 1); n++; if (r < 0.99) lose++; worst = Math.min(worst, r); }
  console.log(`  #7 peak end-arm scale speed 4 / speed 1: ${lose}/${n} events lose >1%, worst ratio ${worst.toFixed(3)}`); ok(lose === 0 && worst >= 0.99, '#7 amplitude is speed-invariant (>= 0.99 of speed 1 for every plan event at speed 4)'); }
// ---- #8 tipOmega vs the finite-difference azimuth rate of the tip about S (cc_04, speed 2)
{ const tr = JSON.parse(fs.readFileSync(A + 'traces/cc_04.json', 'utf8')), { plan } = (await import(A + 'replay.js')).buildPlan(tr.calls), sp = 2, S = mkSim(); S.E.evSpeed = sp; let i = 0; S.pump = (h) => { while (i < plan.length && plan[i].at / sp <= S.E.t + h) { S.E.push(plan[i].k, plan[i].at / sp, plan[i].tok, plan[i].dur / sp); i++; } };
  let prev = null, n = 0, ok10 = 0, nPole = 0; const secs = +process.env.SECS || 200;
  for (let f = 0; f < 60 * secs; f++) { S.update(dt); const g = S.geom, tp = g.tip, px = tp[0] * g.S[0] + tp[1] * g.S[1] + tp[2] * g.S[2], rp = Math.sqrt(Math.max(0, tp[0] ** 2 + tp[1] ** 2 + tp[2] ** 2 - px * px)), az = Math.atan2(tp[0] * g.e2[0] + tp[1] * g.e2[1] + tp[2] * g.e2[2], tp[0] * g.e1[0] + tp[1] * g.e1[1] + tp[2] * g.e1[2]);
    if (prev) { let d = az - prev.az; d = Math.atan2(Math.sin(d), Math.cos(d)); const fd = d / dt; if (g.tipPole) nPole++; else if (Math.abs(g.tipOmega) > 0.2 && rp > 0.2 && prev.rp > 0.2) { n++; if (Math.abs(fd - g.tipOmega) <= 0.1 * Math.abs(fd)) ok10++; } } prev = { az, rp }; }
  console.log(`  #8 tipOmega within 10% of FD azimuth rate: ${ok10}/${n} (${(100 * ok10 / n).toFixed(1)}%), flagged pole frames ${nPole}`); ok(ok10 / n >= 0.97, '#8 tipOmega within 10% of the azimuth rate in >= 97% of judged frames (89% before)'); }
console.log(bad ? `FAILED ${bad}` : 'all ok'); process.exit(bad ? 1 : 0);
