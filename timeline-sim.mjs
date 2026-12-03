// lab11/timeline-sim.mjs: the orb's channels for the SESSION TIMELINE (dataset/export_timeline.py), sampled at 2 Hz by running the REAL sim headless in Node.
// The same pure-Node twin of the page's v2 pipeline as steady-rig.mjs (WaveEngine -> chainGeom (page options) -> tip -> surface DRIVE, ?tipdrive=dir), fed on the TRACE CLOCK:
//   - each call = a READ of the fresh tokens (prefill - cached, 20..20000, 0.5 s) at t, then a WRITE of the output (10..20000) at t + 0.3 s for its duration: replay.js's mapping;
//     game events go through game-adapter.js (action-equivalents x AE_RENDER, never tokens), exactly as ?replay=game-<id> does;
//   - unlike replay.js, idle gaps are NOT compressed (the timeline is on the trace's own clock). When nothing is active for IDLE_FF s and the surface has settled
//     (energy < 1e-7), the sim COASTS (codex tl1 #3: no time jump): the engine integrates at the same dt, the undriven surface holds; the stretch is a gap between `spans`
//     recorded compactly in ff.rest [{ t0, t1, hz: 0.1, sw: [swirl samples], surfE, ring, height, aspect, ctx }] (push and dye are 0 there), so no value is missing.
// Physics parity (codex tl1 #2): the surface forcing uses the page's tipdrive=dir law WITH eventGate (fluid-gpu.js epiDrive). Not mirrored: the onset ramp EPS.att (chain scale ratio) and the GPU puff merge (dye is a CPU closed form).
// Channels per sample (2 Hz): push (tip push magnitude, R), dyeR / dyeW (deposited read / write dye mass still visible: CPU mirror of fluid-gpu.js's puff law,
//   a_total = 1.2 (tok/20000)^0.4 emitted over the event, decaying with tau 10 s), surfE (surface mechanical energy, swell + ring banks), ring (RMS of the ring bank's height, R),
//   height (peak surface height, R), swirl (whole-orb swirl = chain omega, rad/s), ctx (context held = the latest call's prefill, tokens; 0 for action-sized game traces), aspect (egg ratio).
// usage: node lab11/timeline-sim.mjs <trace.json> [--game] [--from S --len S]   -> JSON on stdout { hz, spans: [{ t0, n, ch: { name: [..] } }], ff: { n, skippedS } }
import fs from 'fs';
import { WaveEngine, setTruth, axisOf, EPI } from './waves.js'; import { chainGeom, epiPushOf, tipDirFilter, sustain, eventGate } from './chain3d.js'; import { REST } from './dots.js';
import { createSurface, tipCarry } from './surface-sh.js'; import { pageLaw, pageDrive } from './steady-rig.mjs'; import { adaptGame } from './game-adapter.js';
export const REST_HZ = 0.1, HZ = 2, IDLE_FF = 60, FF_LEAD = 5, DYE_TAU = 10, DYE_A = 1.2, DYE_P = 0.4;
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cl = (x, lo) => (x > 0 ? Math.min(20000, Math.max(lo, Math.round(x))) : 0);
export function planOf(calls, win = null) {   // replay.js's call -> R / W mapping, on the uncompressed trace clock (seconds)
  const out = [];
  for (const c of calls) { const t = (+c.t || 0) / 1000, dur = Math.max(0.3, (Number.isFinite(+c.dur_ms) ? +c.dur_ms : 500) / 1000), pre = +c.prefill || 0, ca = +c.cached || 0, o = +c.output || 0;
    if (win && (t < win.from - 400 || t >= win.from + win.len)) continue;   // a window run keeps calls that may still be active at its start
    if (pre - ca > 0) out.push({ at: t, k: 'R', tok: cl(pre - ca, 20), dur: 0.5, ctx: pre });
    if (o > 0) out.push({ at: t + 0.3, k: 'W', tok: cl(o, 10), dur, ctx: pre }); }
  return out.sort((a, b) => a.at - b.at);
}
const CH = ['push', 'dyeR', 'dyeW', 'surfE', 'ring', 'height', 'swirl', 'ctx', 'aspect'];
const GRID = (() => { const g = []; for (let a = 0; a < 16; a++) for (let b = 0; b < 8; b++) { const th = (a + 0.5) / 16 * 2 * Math.PI, ph = (b + 0.5) / 8 * Math.PI; g.push([Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)]); } return g; })();
export function simulate(plan, { t0 = null, t1 = null } = {}) {
  setTruth(true); const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; const NT = 34470; E.layerTok = { core: 0.5 * NT, mantle: 0.3 * NT, crust: 0.2 * NT, ref: 0.5 * NT }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 }; E.p.epi = { ...EPI, gain: 0.17, gr: 2.35, gw: 1, tokp: 1.5, rate: 2, taper: 0, phasor: 1, endr: 1, endw: 4, swing: 2.5 }; E.histFreeze = true;
  const S0 = axisOf(23, 66), bas = {}, o = { rest: REST, edgeAt: () => REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1, sat: 1 } };
  const surf = createSurface({ R: 1, ...pageLaw(), DRIVE: { ...pageDrive(), tipdrive: 'dir' } }), carry = tipCarry(), EPS = {}, DFS = {}; const axisT = unit(S0);
  const dt = 1 / 60, per = Math.round(1 / (dt * HZ)), restPer = Math.round(1 / (dt * REST_HZ)); let T = t0 != null ? t0 : (plan.length ? Math.max(0, plan[0].at - 1) : 0); const TEND = t1 != null ? t1 : (plan.length ? Math.max(...plan.map((p) => p.at + p.dur)) + 15 : 0);
  let pi = 0; while (t0 != null && pi < plan.length && plan[pi].at + plan[pi].dur < t0 - 30) pi++;   // window run: skip calls long over
  // window run: calls that started before t0 are pushed at t0 with their remaining duration (replay.js's carry-in)
  let busyEnd = -Infinity, ctx = 0, rest = null; const rests = []; const dyes = [], spans = []; let span = null, step = 0, ff = 0, skipped = 0;
  const pushEv = (q, now) => { const left = t0 != null && q.at < now ? q.at + q.dur - now : q.dur; if (left <= 0.05) return; E.push(q.k, E.t, q.tok, left); busyEnd = Math.max(busyEnd, now + left); ctx = q.ctx || ctx; dyes.push({ k: q.k, t: now, d: left, a: DYE_A * Math.pow(q.tok / 20000, DYE_P) }); };
  const dyeAt = (now, k) => { let s = 0; for (const d of dyes) { if (d.k !== k || d.t > now) continue; const age = now - d.t; if (age > 8 * DYE_TAU + d.d) continue; // emitted uniformly over [t, t + d], each puff decaying with tau: closed form
      const e = Math.min(age, d.d), tail = age - e; s += d.a * (DYE_TAU / d.d) * (Math.exp(-tail / DYE_TAU) - Math.exp(-age / DYE_TAU)); } return s; };
  while (T < TEND) {
    if (!(pi < plan.length && plan[pi].at <= T + dt) && T > busyEnd + IDLE_FF && surf.energy() < 1e-7) {   // codex tl1 #3: COAST a settled idle stretch: no jump. The engine keeps
      // integrating at the same dt (the swirl coasts down exactly as on the page); the surface is settled and undriven (no event: push 0, paddle gated off), so its channels hold;
      // the tip filters are stepped at the sample rate. The stretch is recorded in ff.rest (the page shades it "orb at rest").
      if (!rest) { let mx = -1e9, rs = 0; for (const d of GRID) { mx = Math.max(mx, surf.heightAt(d, 1)); const r = surf.ringAt(d, 1); rs += r * r; }
        rest = { t0: Math.round(T * HZ) / HZ, t1: 0, hz: REST_HZ, sw: [], surfE: +surf.energy().toFixed(5), ring: +Math.sqrt(rs / GRID.length).toFixed(4), height: +Math.max(0, mx).toFixed(4), aspect: +surf.aspect().toFixed(4), ctx: Math.round(ctx) }; ff++; span = null; step = 0; }
      E.advance(dt); T += dt;
      if (step++ % restPer === 0) { const g = chainGeom(E, S0, bas, o), tp = g.tip || g[g.length - 1].p, u = unit([tp[0], tp[1], tp[2]]); tipDirFilter(DFS, u, 1 / REST_HZ, 0.5); const tr = carry.next(u, 1 / REST_HZ); surf.setAxis(tr ? tr.axis : axisT); rest.sw.push(+(g.omega || 0).toFixed(4)); }
      continue;
    }
    if (rest) { rest.t1 = Math.round(T * HZ) / HZ; skipped += rest.t1 - rest.t0; rests.push(rest); rest = null; step = 0; }
    while (pi < plan.length && plan[pi].at <= T + 1e-9) pushEv(plan[pi++], T);
    E.advance(dt); const g = chainGeom(E, S0, bas, o); const tp = g.tip || g[g.length - 1].p; const T3 = [tp[0], tp[1], tp[2]];
    const gg = Math.min(1, E.epiPush() / 0.02), x = epiPushOf(E.epiPush()); EPS.S = E.epiPush(); let vt = tipDirFilter(DFS, unit(T3), dt, 0.5 + (1.5 - 0.5) * sustain(EPS, dt)).vt; EPS.vts = EPS.vts === undefined ? vt : EPS.vts + (vt - EPS.vts) * (1 - Math.exp(-dt / 0.5)); vt = EPS.vts * gg * gg * (3 - 2 * gg) * eventGate(EPS.gate || (EPS.gate = {}), x, dt);   // truth fix #3, as fluid-gpu.js epiDrive: the paddle is gated by the event-driven growth of x
    let vr = EPS.xp !== undefined ? Math.max(0, (x - EPS.xp) / dt) : 0; EPS.xp = x; vr *= x / (x + 0.3);
    const tr = carry.next(unit(T3), dt); surf.setAxis(tr ? tr.axis : axisT); surf.drive(DFS.d ? DFS.d : unit(T3), x, vt, vr); surf.step(dt, tr ? tr.rate * 0.15 : (g.tipOmega || g.omega), 1);
    T += dt;
    if (step++ % per === 0) {
      if (!span) { span = { t0: Math.round(T * HZ) / HZ, n: 0, ch: Object.fromEntries(CH.map((k) => [k, []])) }; spans.push(span); }
      let mx = -1e9, rs = 0; for (const d of GRID) { mx = Math.max(mx, surf.heightAt(d, 1)); const r = surf.ringAt(d, 1); rs += r * r; }
      const v = { push: x, dyeR: dyeAt(T, 'R'), dyeW: dyeAt(T, 'W'), surfE: surf.energy(), ring: Math.sqrt(rs / GRID.length), height: Math.max(0, mx), swirl: g.omega || 0, ctx, aspect: surf.aspect() };
      for (const k of CH) span.ch[k].push(k === 'ctx' ? Math.round(v[k]) : +(+v[k] || 0).toFixed(k === 'surfE' ? 5 : 4)); span.n++;
      if (dyes.length > 200) for (let i = dyes.length - 1; i >= 0; i--) if (T - dyes[i].t > 8 * DYE_TAU + dyes[i].d) dyes.splice(i, 1); }
  }
  if (rest) { rest.t1 = Math.round(T * HZ) / HZ; skipped += rest.t1 - rest.t0; rests.push(rest); }
  return { hz: HZ, channels: CH, spans, ff: { n: ff, skippedS: Math.round(skipped), rest: rests } };
}
if (process.argv[1] && process.argv[1].endsWith('timeline-sim.mjs')) {
  const a = process.argv.slice(2), tr = JSON.parse(fs.readFileSync(a[0], 'utf8')), game = a.includes('--game'), fi = a.indexOf('--from'), li = a.indexOf('--len');
  const win = fi >= 0 ? { from: +a[fi + 1], len: li >= 0 ? +a[li + 1] : 180 } : null, calls = game ? adaptGame(tr).calls : tr.calls;
  const r = simulate(planOf(calls, win), win ? { t0: win.from, t1: win.from + win.len } : {});
  process.stdout.write(JSON.stringify(r));
}
