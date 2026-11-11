// node waves.test.mjs : the orb v2 truth model (nested layers: core arm, mantle arms, crust arms)
import { WaveEngine, fN } from './waves.js';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const run = (E, s, dt = 1 / 60) => { for (let i = 0; i < s / dt; i++) E.advance(dt); };
const dist = (J, i) => Math.hypot(J[i].x, J[i].y);
let E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); run(E, 3);
const D = E.depths(), R = D.R; let dev = 0; for (let i = 0; i < 64; i++) dev = Math.max(dev, Math.abs(E.radius(Math.PI * i / 63) - R));
ok(Math.abs(D.rc - 0.55) < 1e-9 && Math.abs(R - 1) < 1e-9, `rest size R0 = ${R.toFixed(2)} (the core term carries all of it; 0.55/0.90 layer budgets are gone: layers are term groups)`);
ok(dev < 1e-12, `at rest the tip is at R at every theta (dev ${dev.toExponential(1)}): a sphere`);
let J = E.chain(0.9); const nM = 3, nC = 4;
{ const mkB = () => new WaveEngine({ tone: 0, NR: 60000, NW: 40000 }), run = (E, s) => { for (let i = 0; i < s * 60; i++) E.advance(1 / 60); }, lens = (E) => E.terms().map((q) => q.rho), oms = (E) => E.terms().map((q) => q.w);
  const E0 = mkB(); run(E0, 2); const T0 = E0.terms(), R0 = E0.rho0(); ok(T0.length === 6 && T0.map((q) => q.band).join() === 'core,core,mantle,mantle,crust,crust' && T0.every((q) => q.rho > 0.005 * R0 && q.rho < 0.5 * R0), `S21 r7 bands: six nested arms core / mantle / crust from the nucleus, small floor with only context (${T0.map((q) => (100 * q.rho / R0).toFixed(0) + '%').join(' ')} of R0)`);
  const J0 = E0.chain(0, T0); ok(J0[0].cx === 0 && J0[0].cy === 0 && J0.slice(1).every((j, i) => Math.hypot(j.cx - J0[i].x, j.cy - J0[i].y) < 1e-12), 'nested: arm 0 starts at the nucleus, each next arm starts at the previous tip');
  // ONE ORB: arm length = that layer's token count (E.layerFrac from the orb), whatever kind of token it was
  const El = mkB(); run(El, 2); El.layerFrac = { core: 0.9, mantle: 0.09, crust: 0.01 }; const LA = lens(El); El.layerFrac = { core: 0.2, mantle: 0.2, crust: 0.6 }; const LB = lens(El);
  ok(LB[4] > LA[4] * 3 && LB[0] < LA[0] * 0.8 && LB[5] > LA[5] * 3, `arm length follows the layer's token count: a crust that grows 0.01 -> 0.6 of the tokens makes its arms ${(LB[4] / LA[4]).toFixed(1)}x longer, the core's shrink ${(LB[0] / LA[0]).toFixed(2)}x`);
  // INJECTED tokens (read, think, write alike) propel the band's arms: crust first and hardest, then mantle, then core; lengths unchanged by tokens themselves
  for (const kind of ['R', 'T', 'W']) { const Ew = mkB(); run(Ew, 8); const WW0 = oms(Ew).map(Math.abs); Ew.push(kind, Ew.t, 3000, 3); run(Ew, 1); const Wa = oms(Ew).map(Math.abs);
    ok(Wa[4] / WW0[4] > 5 && Wa[4] / WW0[4] > Wa[2] / WW0[2] && Wa[2] / WW0[2] > Wa[0] / WW0[0], `${kind} tokens -> propulsion: after 1 s the crust turns ${(Wa[4] / WW0[4]).toFixed(0)}x faster, mantle ${(Wa[2] / WW0[2]).toFixed(0)}x, core ${(Wa[0] / WW0[0]).toFixed(1)}x (crust first)`); }
  { const Ew = mkB(); run(Ew, 8); const WW0 = oms(Ew).map(Math.abs); Ew.push('W', Ew.t, 3000, 3); run(Ew, 4); const Wa = oms(Ew).map(Math.abs); run(Ew, 17); const Wb = oms(Ew).map(Math.abs); ok(Wb[4] < Wa[4] * 0.3 && Wb[0] > WW0[0], 'wait (no new tokens): the crust spin decays (damped angular momentum) while the core keeps the long-stretch energy'); }
  // the angle advance equals the integral of the rotation rate (smooth, no jumps)
  const Ea = mkB(); run(Ea, 1); Ea.push('W', Ea.t, 2000, 2); let worst = 0, a = Ea.terms()[4].psi; for (let i = 0; i < 360; i++) { Ea.advance(1 / 60); const T = Ea.terms()[4], d = T.psi - a; worst = Math.max(worst, Math.abs(d - T.w / 60)); a = T.psi; } ok(worst < 0.02, `angle advance = rate x dt each frame (worst ${worst.toExponential(1)} rad): smooth, no jerks`); }
ok(E.surface(128).every((v) => Math.abs(v - 1) < 1e-6), 'rest surface ratio is 1 everywhere');
const E1 = new WaveEngine({ restArms: 0, tone: 0, NR: 1000, NW: 1000 }), E2 = new WaveEngine({ restArms: 0, tone: 0, NR: 150000, NW: 150000 }); ok(E2.depths().rc > E1.depths().rc && fN(3e5) > fN(1e3), 'core radius grows with resident tokens (log-compressed)');
// a read action
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); run(E, 0.5); E.push('R'); const peaks = [];
for (let k = 0; k < 6; k++) { run(E, 0.35); const s = E.surface(128); let bi = 0; for (let i = 0; i < 128; i++) if (Math.abs(s[i] - 1) > Math.abs(s[bi] - 1)) bi = i; peaks.push([bi / 127 * Math.PI, Math.abs(s[bi] - 1)]); }
ok(peaks[0][1] > 0.05, `read action makes a visible ripple (peak dev ${peaks[0][1].toFixed(3)} of R)`);
ok(new Set(peaks.map((p) => p[0].toFixed(2))).size <= 2, `the lobe of the traced curve stays in its direction while the arms turn (peak ${peaks.map((p) => p[0].toFixed(2)).join(' ')} rad)`);
// after an action the joint depths move within their layer
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.push('R'); run(E, 0.3); J = E.chain(0.5); const dm = Math.abs(dist(J, nM) - 1), dc = Math.abs(dist(J, nM + nC) - 1);
{ const cr = Math.hypot(J[4].x, J[4].y); ok(Math.abs(cr - 1) < 0.3 && cr !== 1, `the core arms only breathe a little with activity (|sum c_core| ${cr.toFixed(3)} R0)`); }
ok(dc > 1e-3 && dist(J, nM + nC) < 2, `after an action the mantle and crust arms grow (tip ${dist(J, nM + nC).toFixed(3)})`);
// read = x only, write = y only
const rw = (kind) => { const e = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); e.push(kind); e.advance(0.2); const T = e.terms(); const Q = T.filter((q) => q.band !== 'core'); return [Math.max(...Q.map((q) => Math.abs(q.wr * q.dR[0]))), Math.max(...Q.map((q) => Math.abs(q.ww * q.dW[0])))]; };
let [dx, dy] = rw('R'); ok(dx > 0.1 && dy === 0, `a read action drives only the x (read) input of each phasor (x ${dx.toFixed(3)}, y ${dy})`);
[dx, dy] = rw('W'); ok(dy > 0.1 && dx === 0, `a write action drives only the y (write) input of each phasor (y ${dy.toFixed(3)}, x ${dx})`);
// radius = |tip| exactly; chain connected
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.push('R'); E.push('W'); run(E, 0.6); const T4 = E.terms(); let md = 0;
for (let i = 0; i < 128; i++) { const th = 2 * Math.PI * i / 127, JJ = E.chain(th, T4), l = JJ[JJ.length - 1], z = E.tip(th, T4); md = Math.max(md, Math.hypot(z[0] - l.x, z[1] - l.y)); }
ok(md < 1e-12, 'the chain end IS the traced tip z(theta) = sum c_k e^{ik(theta+Phi_k)} at every theta');
J = E.chain(0.9, T4); let gap = 0; for (let i = 1; i < J.length; i++) gap = Math.max(gap, Math.hypot(J[i].cx - J[i - 1].x, J[i].cy - J[i - 1].y)); ok(gap < 1e-12 && J[0].cx === 0 && J[0].cy === 0, 'chain is connected and the core sits at the nucleus');
// S21 truth envelope: the forcing starts with the action and is exactly 0 from its end on (no decay tail, no cascade)
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.push('R'); E.step(1e-5); const en = (b) => E.terms().filter((q) => q.band === b).reduce((s, q) => s + Math.hypot(q.dR[0], q.dR[1]) ** 2, 0); const dur0 = E.events[0].dur;
run(E, dur0 / 2); ok(en('crust') > 0 && en('mantle') > 0, 'mid action: crust and mantle both driven'); run(E, dur0 / 2 + 1e-3); { const e0 = en('crust'); run(E, dur0 + 1.5); ok(e0 > 0 && en('crust') < 0.01 * e0 && en('crust') > 0 || en('crust') < 1e-12, 'S21 r4: the force stops with the action and the wave damps out (crust energy < 1 % after 1.5 s), no cut'); }
run(E, 80); ok(E.events.length === 0 && E.surface(8).every((v) => Math.abs(v - 1) < 1e-6), 'everything settles back to the calm sphere');
{ const G = new WaveEngine({ restArms: 0, tone: 0 }), ev = G.push('R', 1, 1000), dt = 1 / 240; let first = null, last = null; for (let t = 0; t < 6; t += dt) { G.setTime(t); const u = G.uOf(ev, t)[0]; if (u > 0) { if (first == null) first = t; } if (u > 1e-3) last = t; }
  ok(Math.abs(first - ev.ta) < 2 * dt && last > ev.ta + ev.dur && last < ev.ta + ev.dur + 3.5, `response starts at ta (first ${first.toFixed(3)} vs ${ev.ta}) and rings down by damping only (last non-zero ${last.toFixed(3)}, end ${(ev.ta + ev.dur).toFixed(3)})`); }
// the 6 s repetition is broken
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.push('R'); run(E, 0.1); const a0 = E.surface(64); run(E, 2 * Math.PI / E.p.speed); const a1 = E.surface(64); let c = 0, n0 = 0, n1 = 0; for (let i = 0; i < 64; i++) { c += (a0[i] - 1) * (a1[i] - 1); n0 += (a0[i] - 1) ** 2; n1 += (a1[i] - 1) ** 2; }
ok(n1 < n0 * 0.5 || c / Math.sqrt(n0 * n1 + 1e-12) < 0.9, `the ripple does not come back identical after one nominal period (correlation ${(c / Math.sqrt(n0 * n1 + 1e-12)).toFixed(2)}, energy ${(n1 / n0).toFixed(2)})`);
// waveform buffer = tip
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.pen = 1.2; E.push('W'); for (let i = 0; i < 120; i++) E.advance(1 / 60); const h = E.hist[E.hist.length - 1], z = E.tip(E.pen);
ok(E.hist.length > 5 && Math.abs(h.x - z[0]) < 0.02 && Math.abs(h.y - z[1]) < 0.02, 'waveform buffer matches the tip x/y at the pen');
const E3 = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E3.pen = 1.2; E3.freeze = true; E3.push('W'); E3.step(0.1); E3.sample(); const q = E3.hist[0], z2 = E3.tip(E3.pen); ok(Math.abs(q.x - z2[0]) < 1e-12 && Math.abs(q.y - z2[1]) < 1e-12, 'sample() stores exactly (x,y) of the tip');
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '300' }); for (let i = 0; i < 1800; i++) { E.traffic(1 / 60, 'steady', 120, 70); E.advance(1 / 60); } ok(E.fired > 10 && E.fired < 60, `steady traffic fires discrete actions (${E.fired} in 30 s)`);
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '300' }); for (let i = 0; i < 1800; i++) { E.traffic(1 / 60, 'idle', 120, 70); E.advance(1 / 60); } ok(E.fired === 0, 'idle fires none');
// the core circle is the FIRST epicycle: centred on the nucleus; every next circle is centred on the previous arm tip; total length = orb radius
{ const En = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); En.push('R'); run(En, 0.3); for (const th of [0, 0.7, 2.1]) { const J = En.chain(th), T = En.terms(); ok(J[0].cx === 0 && J[0].cy === 0 && J[0].band === 'core', `chain[0] (core) is centred on the nucleus at theta ${th}`);
  ok(J.every((l, i) => i === 0 || (l.cx === J[i - 1].x && l.cy === J[i - 1].y)), 'chain[i].center == chain[i-1] tip'); ok((() => { const l = J[J.length - 1], z = En.tip(th, T); return Math.hypot(l.x - z[0], l.y - z[1]) < 1e-12; })(), 'chain end = traced tip'); } }
console.log(fails ? `${fails} FAILED` : 'all passed');
// ---- s19: spinning epicycles, concentric core, no fixed-angle wave source
{ const G = new WaveEngine({ restArms: 0, tone: 0.5 }); const ang = (t) => { G.corePhase = t; const J = G.chain(0.9);   // S21: every arm turns with the core phase (one rotation of the whole curve)
    return J.map((j) => Math.atan2(j.y - j.cy, j.x - j.cx)); };
  const a0 = ang(0), a1 = ang(0.4), J0 = G.chain(0.9);
  ok(Math.hypot(J0[0].cx, J0[0].cy) === 0, 'core circle is concentric with the nucleus (centre = nucleus)');
  ok(Math.abs(J0[0].r - Math.hypot(J0[0].x, J0[0].y)) < 1e-12 && J0.slice(1).every((j, i) => Math.hypot(j.cx - J0[i].x, j.cy - J0[i].y) < 1e-12), 'core radius = |arm 0|, each next circle is centred on the previous arm tip');
  ok(a0.every((a, i) => i === 0 || J0[i].r < 1e-9 || Math.abs(Math.atan2(Math.sin(a1[i] - a), Math.cos(a1[i] - a))) > 1e-3), 'with no token input every mantle / crust arm changes angle over time (the core turns with corePhase, tested below)');
  // wave source is not at a fixed angle: at rest-with-no-events the surface is the chain's rotating pattern, and an event adds amplitude only, with no seed phase at theta = 0
  const H = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); H.advance(0.1); H.push('R'); H.setTime(H.t); const T = H.terms(); const c0 = T.filter((q) => q.band !== 'core').every((q) => Math.abs(q.dR[1]) < 1e-12);
  ok(c0, 'an action seeds no phase at a fixed angle (ripple phasor is purely the chain phase k theta - w t)');
  const pk = (E2) => { const s = E2.surface(256); let b = 0; for (let i = 0; i < 256; i++) if (s[i] > s[b]) b = i; return b / 255 * Math.PI; };
  const P1 = new WaveEngine({ tone: 0.5 }); P1.corePhase = 0; const p0 = pk(P1); P1.corePhase = 0.3; ok(Math.abs(pk(P1) - p0) < 1e-6, 'the traced surface is static while the arms turn (a full revolution of the chain draws the same curve)');
}
// ---- token force (owner 11/10): amplitude and sand grains grow with the token count of the action
{ const { tokScale } = await import('./waves.js'); let bad = 0; const chk = (c, m) => { ok(c, m); };
  const amp = (tok) => { const E = new WaveEngine({ restArms: 0, tone: 0 }); const ev = E.push('R', 0, tok); E.setTime(ev.dur / 2); const T = E.terms(), c = T.filter((q) => q.band === 'crust'); return Math.max(...c.map((q) => Math.abs(q.dR[0]) / E.uOf(ev, ev.dur / 2, q.k)[0])); };
  const toks = [10, 100, 1000, 5000, 20000], a = toks.map(amp);
  chk(a.every((v, i) => i === 0 || v > a[i - 1]), `amplitude strictly increases with tokens (${a.map((v) => v.toFixed(3)).join(', ')})`);
  chk(Math.abs(a[4] / a[0] - 2000) < 200, `20k-token action amplitude / 10-token = ${(a[4] / a[0]).toFixed(0)} (linear: 2000)`);
  chk(Math.abs(tokScale(1000) - 1) < 1e-12 && Math.abs(a[2] / a[2] - 1) < 1e-12 && Math.abs(a[4] / a[2] - 20) < 0.5, `linear: 20k is ${(a[4] / a[2]).toFixed(2)}x the 1k kick (no saturation, no per-kind gain)`);
  const E1 = new WaveEngine({ restArms: 0, tone: 0 }); E1.push('R', 0, 20000); const E2 = new WaveEngine({ restArms: 0, tone: 0 }); E2.push('R', 0, 10); const sp = (E) => Math.max(...Array.from({ length: 64 }, (_, i) => Math.abs(E.radius(Math.PI * i / 63) - E.rho0())));
  E1.setTime(E1.events[0].dur / 2); E2.setTime(E2.events[0].dur / 2); chk(sp(E1) > 5 * sp(E2), `orb surface displacement 20k vs 10 tokens: ${sp(E1).toFixed(4)} vs ${sp(E2).toFixed(4)}`);
  const F = new WaveEngine({ restArms: 0, tone: 0, tokMode: 'varied' }); const sz = []; for (let i = 0; i < 400; i++) sz.push(F.push('R', 0).tok); chk(Math.min(...sz) < 40 && Math.max(...sz) > 5000, `varied feed spans sizes ${Math.min(...sz)}..${Math.max(...sz)}`); }

// ---- core spin (owner 11/10): the overall spin IS the core term rotating at omega_core(engine state); no separate pen spin
{ const { tokDur } = await import('./waves.js'); const E = new WaveEngine({ restArms: 0, tone: 0.5 }), dt = 1 / 60, pen0 = 1.3, ang = () => { E.pen = pen0; const J = E.chain(pen0); return J[0].ang; };
  ok(Math.abs(E.omegaCore() - E.p.omegaIdle) < 1e-12, 'idle: omega_core = omega_idle'); let a = ang(), rate = [], worst = 0;
  for (let i = 0; i < 240; i++) { const w = E.omegaCore(); E.step(dt); const b = ang(); const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)); worst = Math.max(worst, Math.abs(d / dt - w) / w); a = b; }
  ok(worst < 0.02, `core arm angle advances exactly at omega_core (worst rel err ${worst.toExponential(1)})`);
  { const J = E.chain(1.3); ok(Math.abs(Math.hypot(J[3].x, J[3].y) - E.rho0()) < 1e-12, 'with no action the core arms sum to exactly the rest radius R0'); }
  const idle = E.omegaCore(); for (let i = 0; i < 40; i++) E.traffic(0.25, 'steady', 1500, 900), E.advance(0.25); const busy = E.omegaCore(); ok(busy > idle * 1.5, `busy spins faster: omega ${idle.toFixed(2)} -> ${busy.toFixed(2)} rad/s (tokEma ${E.tokEma.toFixed(0)} tok/s)`);
  let prev = busy, mono = true; for (let i = 0; i < 480; i++) { E.advance(0.25); if (E.events.length === 0 && E.tokEma < 1e-9) break; } const w1 = E.omegaCore(); for (let i = 0; i < 400; i++) { E.advance(0.25); const w = E.omegaCore(); if (w > prev + 1e-9) mono = false; prev = w; }
  ok(mono && E.omegaCore() < idle * 1.05, `idle again: omega decays monotonically to ${E.omegaCore().toFixed(3)} (floor ${E.p.omegaIdle})`);
  const W = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000' }); const ev = W.push('W', 0); ok(Math.abs(ev.dur - tokDur('W', ev.tok, W.p)) < 1e-12 && ev.dur > 0.4, `action duration = latency + tokens / rate (${ev.dur.toFixed(2)} s for ${ev.tok} write tokens)`); }
{ // VISIBLE WAVES (owner: "zero waves"): the radius tables the GL layer scales the sand by must deviate clearly during an action; real-GL silhouette check is probe-gl2.mjs
  const pk = (E) => { const sf = E.surfaces(96); let m = 0; for (let i = 0; i < 96; i++) m = Math.max(m, Math.abs(sf.R[i] - 1), Math.abs(sf.W[i] - 1)); return m; };
  const one = (kind, tok) => { const E = new WaveEngine({ restArms: 0 }); E.push(kind, 0, tok); let m = 0; for (let t = 0; t < 80; t += 1 / 30) { E.step(1 / 30); m = Math.max(m, pk(E)); } return m; };
  for (const k of ['R', 'W']) { const a = one(k, 10), b = one(k, 1000), c = one(k, 20000); ok(a < 0.01 && b > 0.05 && b < 0.25 && c > 0.6 && a < b && b < c, `${k}: table peak |s-1| 10 tok ${a.toFixed(3)} (tiny), 1k ${b.toFixed(3)} (clear, not dominant), 20k ${c.toFixed(3)} (big, at the SMAX clamp)`); }
  const F = new WaveEngine({ restArms: 0 }); F.seed = 7; let bad = 0, n = 0; for (let t = 0; t < 300; t += 0.05) { F.traffic(0.05, 'steady', 1500, 900); F.step(0.05); n++; const run = F.events.some((e) => F.t > e.ta + 0.1 && F.t < e.ta + e.dur), recent = F.events.some((e) => F.t < e.ta + e.dur + 4); if ((run && pk(F) <= 1e-9) || (!recent && pk(F) > 1e-3)) bad++; }
  ok(bad === 0, `default feed: the surface moves while an action runs and is calm 4 s after the last one (${bad} of ${n} frames disagree)`);
  const I = new WaveEngine({ restArms: 0 }); I.traffic(1, 'idle', 1500, 900); for (let i = 0; i < 100; i++) I.step(0.1); ok(pk(I) === 0, 'idle feed: tables exactly 1 (calm sphere)');
}

// ---- TRUE FOURIER EPICYCLES (owner 11/10): every term is its own phasor c_k = x_k (read) + i y_k (write); arm = c_k e^{i k (theta + Phi_k)}; the surface is the closed curve the chain tip traces
{ const E = new WaveEngine({ restArms: 0, tokMode: 'varied' }); E.seed = 99; const cOf = (q) => { const [x, y] = E.xy(q), mr = q.base + x, re = q.rho * (mr * Math.cos(q.psi) - y * Math.sin(q.psi)), im = q.rho * (mr * Math.sin(q.psi) + y * Math.cos(q.psi)); return [re, im]; };
  const seps = []; let minSep = 9, worstAng = 0, rateErr = 0, prev = null, n = 0; const tt = 0.7;
  for (let i = 0; i < 60 * 40; i++) { E.traffic(1 / 60, 'steady', 1500, 900); E.advance(1 / 60); if (i < 60 * 8 || i % 7) continue; const T = E.terms(), J = E.chain(tt, T);
    for (let a = 0; a < J.length; a++) { const [re, im] = cOf(T[a]), want = Math.atan2(im, re) + T[a].k * (tt + T[a].Phi); if (J[a].r > 1e-9) worstAng = Math.max(worstAng, Math.abs(Math.atan2(Math.sin(J[a].ang - want), Math.cos(J[a].ang - want)))); }
    let ms = 9; const angs = J.map((l) => l.ang); for (let a = 0; a < angs.length; a++) for (let b = a + 1; b < angs.length; b++) if (J[a].r > 1e-3 && J[b].r > 1e-3) ms = Math.min(ms, Math.abs(Math.atan2(Math.sin(angs[a] - angs[b]), Math.cos(angs[a] - angs[b]))));
    seps.push(ms);
    if (prev && E.t - prev.t < 0.2) { const dt = E.t - prev.t; for (let a = 0; a < J.length; a++) { const [re, im] = cOf(T[a]), arg = Math.atan2(im, re), pArg = prev.arg[a]; const dA = Math.atan2(Math.sin(J[a].ang - prev.ang[a]), Math.cos(J[a].ang - prev.ang[a])), dArg = Math.atan2(Math.sin(arg - pArg), Math.cos(arg - pArg)); const expect = T[a].k * (T[a].Phi - prev.Phi[a]) + dArg; if (J[a].r > 0.01 && prev.r[a] > 0.01) { rateErr = Math.max(rateErr, Math.abs(Math.atan2(Math.sin(dA - expect), Math.cos(dA - expect)))); n++; } } }
    prev = { t: E.t, ang: angs, Phi: T.map((q) => q.Phi), arg: T.map((q) => { const [re, im] = cOf(q); return Math.atan2(im, re); }), r: J.map((l) => l.r) }; }
  ok(worstAng < 1e-9, `arm k angle == arg(c_k) + k (theta + Phi_k) for every arm under random read/write traffic (worst ${worstAng.toExponential(1)} rad)`);
  seps.sort((a, b) => a - b); minSep = seps[Math.floor(seps.length * 0.1)]; ok(minSep > 0.01 && n > 100, `arm angles are pairwise distinct (10th-percentile closest pair ${minSep.toFixed(3)} rad, median ${seps[seps.length >> 1].toFixed(3)} rad over ${n} arm-steps): no collinear chain`);
  ok(rateErr < 0.02, `each arm advances at its own rate k dPhi_k/dt plus the turning of its own c_k (worst per-step mismatch ${rateErr.toExponential(1)} rad)`);
  const T = E.terms(), wc = E.omegaCore(), rates = T.map((q) => q.w); ok(T.every((q) => Math.abs(q.w - q.k * wc) < 1e-9) && new Set(rates.map((w) => w.toFixed(3))).size >= 6, `S21 r5: every circle turns at its own rate k omega_core (rad/s): ${T.map((q) => 'k' + q.k + ' ' + q.w.toFixed(2)).join(', ')}`); }
{ // surface = the trace
  const E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.push('R', 0, 60); E.push('W', 0, 40); E.corePhase = 0.9; E.setTime(0.35); const T = E.terms(); let worst = 0, inside = 0, worstS = 0;
  for (let i = 0; i < 360; i++) { const th = 2 * Math.PI * i / 360, z = E.tip(th, T), a = Math.atan2(z[1], z[0]), r = Math.hypot(z[0], z[1]); worst = Math.max(worst, Math.abs(E.radius(a, T) - r)); }
  ok(worst < 2e-3, `with a small action the surface in the direction of the traced tip z(theta) = sum c_k e^{ik(theta+Phi_k)} equals |z(theta)| (worst ${worst.toExponential(1)} R)`);
  const J = E.chain(1.1, T), tp = J[J.length - 1]; ok(Math.abs(E.radius(Math.atan2(tp.y, tp.x), T) - Math.hypot(tp.x, tp.y)) < 2e-3, 'the drawn chain tip lies on the surface at its direction');
  const big = new WaveEngine({ restArms: 0, tone: 0 }); big.push('R', 0, 20000); big.push('W', 0, 20000); big.setTime(1.5); const TB = big.terms(); for (let i = 0; i < 360; i++) { const z = big.tip(2 * Math.PI * i / 360, TB); inside = Math.max(inside, Math.hypot(...z) - big.radius(Math.atan2(z[1], z[0]), TB)); }
  ok(inside < 1e-3, `for a big action (loops) the tip is never outside the outer envelope (${inside.toExponential(1)})`); void worstS;
  const rest = new WaveEngine({ restArms: 0, tone: 0 }); rest.corePhase = 2.2; rest.advance(1); const Tr = rest.terms(); ok(Tr.filter((q) => q.band !== 'core').every((q) => Math.hypot(...rest.xy(q)) === 0) && Array.from({ length: 200 }, (_, i) => rest.radius(i * 0.0314 - 3.14, Tr)).every((r) => Math.abs(r - rest.rho0()) < 1e-12), 'at rest (mantle / crust phasors 0) the traced curve is a circle: the surface = R0 in every direction, whatever the core phase');
  // idle relaxes back to exactly the sphere and the lobes rotate while it is busy
  const L = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000' }); L.push('R', 0, 5000); L.push('W', 0.2, 2000); let prevE = Infinity, rising = 0, end = Math.max(...L.events.map((e) => e.ta + e.dur)); L.setTime(end); L.t = end; const en = () => L.terms().reduce((s, q) => s + (q.rho * Math.hypot(...L.xy(q))) ** 2, 0);
  for (let i = 0; i < 60 * 80; i++) { L.advance(1 / 60); const e2 = en(); if (e2 > prevE + 1e-12) rising++; prevE = e2; } ok(rising === 0 && L.surface(64).every((v) => Math.abs(v - 1) < 1e-6), 'idle: phasor energy never rises, and the surface relaxes to exactly the rest sphere');
  const pk = (X) => { const a = X.terms(); let b = 0, bv = -1; for (let i = 0; i < 360; i++) { const al = -Math.PI + 2 * Math.PI * i / 360, r = X.radius(al, a); if (r > bv) { bv = r; b = al; } } return b; };
  const Q = new WaveEngine({ restArms: 0, tone: 0, tauC: 5 }); Q.push('R', 0, 3000); run(Q, 0.5); const p0 = pk(Q); run(Q, 0.5); const p1 = pk(Q); ok(Math.abs(Math.atan2(Math.sin(p1 - p0), Math.cos(p1 - p0))) < 0.05, 'the lobe stays in its direction as the circles turn (the traced curve is static; only its size follows the action)'); }
process.exit(fails ? 1 : 0);