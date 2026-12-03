// node lab11/ring-prop.test.mjs : proof-1202 c6 Cause #4, ring / surface PROPORTIONALITY in tokens, measured on the rendered surface (heightAt / ringAt) of a page-faithful rig
// (engine -> chainGeom -> tip -> epiDrive -> surface, the v2 config of fluid-gpu.js's EPI block, orb layer bands for the arm rates). Asserts: a 100-token event makes a faint but NONZERO ring,
// neighbouring token levels differ by less than 10x (no 700x cliff), the displayed height is strictly monotone and stays under .75 R at 20k (no saturation at lobeCap), the tip stays under .75 R.
import assert from 'assert';
import { WaveEngine, setTruth, axisOf, EPI } from './waves.js';
import { chainGeom } from './chain3d.js';
import * as SS from './surface-sh.js';
import { REST } from './dots.js';
// S42 LEGACY-ONLY: this rig sizes the push from the chain tip's radius (the pre-D-ORB-1202d law, reachable only with ?tipdrive=0 / ?v2=0). Its token proportionality came from the inner arms' per-event growth, which the log memory ladder (owner 12-02) removed on purpose;
// the page default (?v2=1 => tipdrive=dir) sizes the push from the tokens (chain3d epiPushOf(E.epiPush()), unchanged: ladder.test.mjs, tip-excursion.test.mjs). Run it with RP_LEGACY=1 to measure the legacy law anyway.
if (!process.env.RP_LEGACY) { console.log('SKIP ring-prop: legacy ?tipdrive=0 law only (see the S42 note); RP_LEGACY=1 runs it'); process.exit(0); }
setTruth(true);
const S0 = axisOf(23, 66);
const mk = () => { const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; const N = 34470; E.layerTok = { core: 0.5 * N, mantle: 0.3 * N, crust: 0.2 * N, ref: 0.5 * N }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...EPI }; return E; };
const GO = { rest: REST, edgeAt: () => REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1, sat: 1 } };
// surface as the page builds it under v2=1
const mkSurf = () => { const L = {}; Object.assign(L, SS.BIG, SS.waveLaw(4), { wave: 4 }); L.RSHARE = 0.8; L.SIGR = 0.17;
  Object.assign(L, { LQ: { wg2: 16, ws2: 7.1, z0: 0.13, zl: 0.02, zmax: 0.45, z1: 0.3, k1: 0.2 }, RWG2: L.RWG2 ?? 6, RWS2: L.RWS2 ?? 0.12, A2MAX: 0.2 });
  const drive = { beta: 4, gainSwell: 0.65, gainRing: 1, vmax: 3, vmin: 0.15, two: 1, pierce: 6, lmin: 3, vdown: 0.9, lobeCap: 0.75, lobeKnee: 0.5, dentFloor: 0.35, dentKnee: 0.15, paddleGate: 0.1 };
  return SS.createSurface({ R: 1, ...L, L: 12, DRIVE: drive }); };
const unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
// full page pipeline (fluid-gpu.js stepSim + epiDrive replica): engine -> chainGeom -> setDriver -> epiDrive -> surf.drive/step
function makeRig(E) {
  const surf = mkSurf(), SHC = SS.tipCarry(), st = { att: undefined, prev: null, xp: undefined }, bas = {}, ATT_S = 0.1; let tip = [0, 0, 0], ratio = 1, drvO = 0, drvT = 0, frame = 0;
  const rig = { E, surf, st, bas, get tip() { return tip; }, g: null, vt: 0, x: 0, step(dt, frozen) {
    E.advance(dt); const g = chainGeom(E, S0, bas, GO); rig.g = g; const q = g[g.length - 1].p; tip = [q[0], q[1], q[2]]; ratio = g.tipL0 > 1e-9 ? g.tipL / g.tipL0 : 1; drvO = g.omega || 0; drvT = g.tipOmega || 0;
    let sa = S0, so = drvT || drvO; const tr = SHC.next(unit(tip), dt); if (tr) { sa = tr.axis; so = tr.rate; }
    surf.setAxis(sa);
    { const Rk = REST * 1 * 0.97, r = Math.hypot(...tip), xr = r / Rk - 1, on = ratio > 1.0005; st.att = Math.min(1, Math.max(0, (st.att === undefined ? (on ? 1 : 0) : st.att) + (on ? 1 : -1) * dt / ATT_S));
      const x = on ? (xr > 0 ? st.att * xr : xr) : Math.min(xr, 0); let vt = 0;
      if (st.prev && dt > 0) { const d = [tip[0] - st.prev[0], tip[1] - st.prev[1], tip[2] - st.prev[2]], m = unit([tip[0] + st.prev[0], tip[1] + st.prev[1], tip[2] + st.prev[2]]), dm = d[0] * m[0] + d[1] * m[1] + d[2] * m[2]; vt = Math.hypot(d[0] - dm * m[0], d[1] - dm * m[1], d[2] - dm * m[2]) / dt / Rk; }
      const vr = st.xp !== undefined && dt > 0 ? Math.max(0, (x - st.xp) / dt) : 0; st.xp = x; st.prev = tip.slice(); if (on) vt *= st.att; rig.vt = vt; rig.x = x; rig.on = on; surf.drive(unit(tip), x, vt, vr); }
    surf.step(dt, so * 0.15, 1); frame++; return rig; } };
  return rig;
}
const FIB = Array.from({ length: 1500 }, (_, i) => { const y = 1 - 2 * (i + 0.5) / 1500, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [r * Math.cos(a), y, r * Math.sin(a)]; });
const ringPk = (surf) => { let m = 0; for (const d of FIB) m = Math.max(m, Math.abs(surf.ringAt(d, 1))); return m; };
const heightPk = (surf) => { let m = -9; for (const d of FIB) m = Math.max(m, surf.heightAt(d, 1)); return m; };
// page-faithful rig: orb layer bands (fluid-gpu stepBands/armOmegas, truth pad base 0) supply the arm rates through E.extOm / syncOm
function makeRig2(E) {
  const PD = { cap: 2.5, base: 0, om: [7, 2.4, 0.9], gain: [0.4, 0.6, 0.8], tau: [0.6, 0.7, 0.8], wref: [150, 60, 30], armShare: [1.0, 1.6] };
  const evs = [], band = [0, 0, 0], omL = [0, 0, 0]; let now = 0; const sp = () => (E.evSpeed > 0 ? E.evSpeed : 1);
  const armOm = () => [2, 2, 1, 1, 0, 0].map((l, i) => sp() * omL[l] * PD.armShare[i % 2] / 1.3);
  const push0 = E.push.bind(E); E.push = (kind, t, tok, durOpt) => { const e = push0(kind, t, tok, durOpt); if (e && kind !== 'R') { const d0 = Math.max(0.2 / sp(), e.dur); evs.push({ t0: now, t1: now + d0, rate: tok / d0 }); } return e; };
  const stepBands = (dt) => { let rate = 0; for (let i = evs.length - 1; i >= 0; i--) { if (evs[i].t1 < now) evs.splice(i, 1); else if (evs[i].t0 <= now) rate += evs[i].rate; }
    for (let l = 0; l < 3; l++) { band[l] += (rate - band[l]) * (1 - Math.exp(-dt / PD.tau[l])); const raw = PD.om[l] * PD.gain[l] * (PD.base + (1 - PD.base) * (1 - Math.exp(-band[l] / PD.wref[l]))); omL[l] = PD.cap * Math.tanh(raw / PD.cap); } };
  const rig = makeRig(E), stepBase = rig.step; rig.omL = omL; rig.armOm = armOm; rig.evs = evs;
  rig.step = function (dt) { E.extOm = armOm();   // update(): E.extOm = orb.armOmegas() (last frame's)
    // base step = E.advance + geometry + surface step; the orb bands advance after, then syncOm
    stepBase(dt); now += dt; stepBands(dt); E.syncOm(armOm()); return rig; };
  return rig;
}

const dt = 1 / 60, TOK = [100, 300, 1000, 4000, 10000, 20000];
const measure = (kind, n) => { const dur = kind === 'W' ? 3 : 0.5, E = mk(), r = makeRig2(E); for (let i = 0; i < 180; i++) r.step(dt); E.push(kind, E.t, n, dur); let ex = 0, rp = 0, hp = 0;
  for (let i = 0; i < (dur + 5) * 60; i++) { r.step(dt); ex = Math.max(ex, Math.hypot(...r.tip) / REST - 0.79); if (i % 2 === 0) { rp = Math.max(rp, ringPk(r.surf)); hp = Math.max(hp, heightPk(r.surf)); } } return { ex, ring: rp, h: hp }; };
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
for (const kind of ['W', 'R']) {
  const m = TOK.map((n) => measure(kind, n)), f = (a) => a.map((v) => v.toFixed(3)).join(' / ');
  console.log(kind, 'tokens', TOK.join('/'), 'height', f(m.map((q) => q.h)), 'ring', f(m.map((q) => q.ring)), 'tip', f(m.map((q) => q.ex)));
  ok(m[0].ring > 1e-3 && m[0].h > 1e-3, `(${kind}) a 100-token event makes a faint but nonzero ring (${m[0].ring.toFixed(4)} R) and height (${m[0].h.toFixed(4)} R)`);
  for (const key of ['ring', 'h']) { const rs = m.slice(1).map((q, i) => q[key] / m[i][key]); ok(rs.every((x) => x > 1 && x < 10), `(${kind}) ${key}: neighbouring levels 100/300/1k/4k/10k/20k grow by ${rs.map((x) => x.toFixed(2)).join(' / ')}x (each > 1 and < 10, no cliff)`); }
  ok(m[5].h < 0.74 && m[5].ex < 0.75, `(${kind}) 20k displayed height ${m[5].h.toFixed(4)} R is under the .75 lobeCap (tip ${m[5].ex.toFixed(3)} R)`);
  ok(m[2].h + 0.01 < m[4].h && m[4].h + 0.0008 < m[5].h, `(${kind}) 1k < 10k < 20k displayed height, strictly (${m[2].h.toFixed(4)} < ${m[4].h.toFixed(4)} < ${m[5].h.toFixed(4)})`);
}
{ const s = SS.createSurface({ R: 1, ...SS.BIG, ...SS.waveLaw(4), wave: 4, RSHARE: 0.8, SIGR: 0.17, L: 12, DRIVE: { beta: 4, gainSwell: 0.65, gainRing: 1, vmax: 3, vmin: 0.15, two: 1, pierce: 6, lmin: 3, vdown: 0.9, lobeCap: 0.75, lobeKnee: 0.5, dentFloor: 0.35, dentKnee: 0.15, paddleGate: 0.1 } });
  for (let i = 0; i < 300; i++) { s.drive([0, 0, 1], -0.19, 0, 0); s.step(dt, 0, 1); } ok(ringPk(s) === 0 && heightPk(s) === 0, '(idle) no events, no tip motion: no ring, no height'); }
console.log(bad ? `ring-prop FAILED (${bad})` : 'ring-prop ok'); process.exit(bad ? 1 : 0);
