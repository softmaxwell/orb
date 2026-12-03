// node lab11/editor.test.mjs : the epicycle editor + the read/write split sands (waves.js)
import { WaveEngine, axisOf, frameOf, fieldAt } from './waves.js';
import { viewMat } from './view.js';
import { readFileSync } from 'node:fs';
import { History, solveArm, snapDeg, armMatch, wrapDeg } from './editlog.js';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const TH = Array.from({ length: 97 }, (_, i) => Math.PI * i / 96);
const run = (E, s, dt = 1 / 60) => { for (let i = 0; i < s / dt; i++) E.advance(dt); };
// rest: a sphere, for any resident read/write balance and any layer budgets; both sands equal the base
for (const [NR, NW, rc] of [[60000, 40000, 0.55], [1000, 90000, 0.4], [150000, 2000, 0.7]]) {
  const E = new WaveEngine({ restArms: 0, tone: 0, NR, NW, coreDepth: rc }), R0 = E.rho0(), T = E.terms();
  ok(TH.every((t) => Math.abs(E.radius(t, T) - R0) < 1e-12 && Math.abs(E.radiusR(t, T) - R0) < 1e-12 && Math.abs(E.radiusW(t, T) - R0) < 1e-12), `rest is a sphere, read and write sands both = base (NR ${NR}, NW ${NW}, core ${rc})`);
}
// per-term phases differ: still a sphere at rest (k only enters through the ripple)
{ const E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.startEdit(); E.spec[0].ph = 20; E.spec[1].ph = 80; E.spec[5].ph = 130; const T = E.terms(), r = E.radius(0, T); ok(TH.every((t) => Math.abs(E.radius(t, T) - r) < 1e-12), 'different arm phases at rest: still exactly a sphere (of radius |sum rho e^{i phase}|)'); }
// read / write split
let E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); run(E, 0.5); E.push('R'); run(E, 0.6); let T = E.terms(), R0 = E.rho0(), maxR = 0, maxW = 0;
for (const t of TH) { maxR = Math.max(maxR, Math.abs(E.radiusR(t, T) - R0)); maxW = Math.max(maxW, Math.abs(E.radiusW(t, T) - R0)); }
ok(maxR > 0.02 && maxW < 1e-12, `after a READ action the blue sand moves (peak ${maxR.toFixed(3)} R) and the red sand does not (${maxW.toExponential(1)})`);
ok(TH.every((t) => { const z = E.tip(t, T), a = Math.atan2(z[1], z[0]); return Math.abs(E.radius(t, T) - E.radiusR(t, T)) < 1e-12 && E.radiusR(a, T) >= Math.hypot(...z) - 2e-3; }), 'with only a read action the combined surface = the blue surface, and every traced tip point is on or inside it');
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); run(E, 0.5); E.push('W'); run(E, 0.6); T = E.terms(); maxR = maxW = 0;
for (const t of TH) { maxR = Math.max(maxR, Math.abs(E.radiusR(t, T) - R0)); maxW = Math.max(maxW, Math.abs(E.radiusW(t, T) - R0)); }
ok(maxW > 0.02 && maxR < 1e-12, `after a WRITE action the red sand moves (peak ${maxW.toFixed(3)} R) and the blue sand does not (${maxR.toExponential(1)})`);
{ const s = E.surfaces(96); ok(s.R.every((v) => Math.abs(v - 1) < 1e-6) && s.W.some((v) => Math.abs(v - 1) > 0.02), 'surfaces(): read table flat, write table has the crest'); }
// tint-free: with a frozen calm chain both tables are exactly 1
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); { const s = E.surfaces(96); ok(s.R.every((v) => v === 1) && s.W.every((v) => v === 1), 'no actions: both surface tables are exactly 1 (no motion, no tint)'); }
// editing a term changes r(theta) as expected
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.startEdit(); R0 = E.rho0(); const m = E.spec.findIndex((q) => q.band === 'mantle');
E.spec[m].rho += 0.1; T = E.terms(); ok(Math.abs(E.radius(1, T) - R0) < 1e-12, 'a mantle arm has no rest size: raising its radius leaves the rest sphere at R0 (it only scales that term\'s ripple)');
E.spec[m].rho -= 0.1; E.spec[m].on = false; T = E.terms(); ok(Math.abs(E.radius(2, T) - R0) < 1e-12 && T.length === E.spec.length - 1, 'switching a mantle term off removes its arm and leaves the rest sphere');
E.spec[m].on = true; E.spec[m].amp = 0.5; E.spec[m].k = 3; T = E.terms(); let lo = 9, hi = 0; for (const t of TH) { const r = E.radius(t, T); lo = Math.min(lo, r); hi = Math.max(hi, r); }
ok(hi - lo > 0.01, `a static tone on a k=3 mantle arm makes the surface ripple (range ${(hi - lo).toFixed(3)} R)`);
{ const q = E.spec[m], u = E.terms().find((x) => x.idx === m), [ax, ay] = E.arm(u, 1.0); ok(Math.abs(ax - q.amp * q.wr) < 1e-12 && Math.abs(ay - q.amp * q.ww) < 1e-12, 'tone is a constant phasor input (x = amp wr, y = amp ww); its rotation is the chain, not a travelling wave'); }
E.spec[m].wr = 0; T = E.terms(); ok(E.arm(T.find((u) => u.idx === m), 1)[0] === 0, 'read weight 0 removes the read ripple of that term');
// time: scrubbing is exact and reversible
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.push('R'); run(E, 1.3); const a = Array.from(E.surfaces(48).R); E.setTime(0.4); E.setTime(1.3 + 1e-12); const b = Array.from(E.surfaces(48).R);
ok(a.every((v, i) => Math.abs(v - b[i]) < 1e-6), 'scrub away and back: the surface is identical');
E.setTime(1.0); ok(Math.max(...Array.from(E.surfaces(48).R).map((v) => Math.abs(v - 1))) > 0.05, 'scrubbing to a time just after the action shows the wave');
// JSON round trip is exact
E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.startEdit(); E.spec[2].rho = 0.123456789012345; E.spec[2].ph = 33.3333333333333; E.spec[4].amp = 0.07; E.addTerm('crust', 9); E.spec[0].wm = 0.5;
const j1 = JSON.stringify(E.exportChain()), E2 = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E2.importChain(JSON.parse(j1)); const j2 = JSON.stringify(E2.exportChain());
ok(j1 === j2, `chain JSON round-trips exactly (${j1.length} chars, ${E.spec.length} terms)`); ok(JSON.stringify(E.spec) === JSON.stringify(E2.spec) && E.R0 === E2.R0, 'the term list and R0 are identical after paste');
{ let bad = 0; for (const o of [null, {}, { terms: [] }, { terms: [{ layer: 'x', k: 1, radius: 1, phaseDeg: 0 }] }, { terms: [{ layer: 'core', k: 'a', radius: 1, phaseDeg: 0 }] }]) { try { new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }).importChain(o); } catch (e) { bad++; } } ok(bad === 5, 'bad chain JSON is rejected'); }
{ const t = E.exportChain(); ok(Math.abs(t.budgets.core + t.budgets.mantle + t.budgets.crust - E.spec.reduce((s, q) => s + q.rho, 0)) < 1e-12, 'budgets = per-layer sums of the radii'); }

// ---- the chain's orientation and spin direction are the ONLY things that aim the waves ----
{ const E = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 }); E.push('R'); run(E, 0.7); const S = E.surfaces(96), dirs = Array.from({ length: 40 }, (_, i) => { const a = i * 2.399963, z = 1 - 2 * ((i + 0.5) / 40), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), z, r * Math.sin(a)]; });
  const a0 = axisOf(0, 70), rotY = (v, t) => [v[0] * Math.cos(t) + v[2] * Math.sin(t), v[1], -v[0] * Math.sin(t) + v[2] * Math.cos(t)];
  const a1 = axisOf(90, 70), ra = rotY(a0, Math.PI / 2); ok(a1.every((v, i) => Math.abs(v - ra[i]) < 1e-12), 'chain yaw 90 deg = the axis rotated 90 deg about orb y');
  let worst = 0; for (const d of dirs) { const f0 = fieldAt(S, a0, d), f1 = fieldAt(S, a1, rotY(d, Math.PI / 2)); worst = Math.max(worst, Math.abs(f0[0] - f1[0]), Math.abs(f0[1] - f1[1])); }
  ok(worst < 1e-12, `rotating the chain frame by 90 deg rotates the whole displacement field on the sand by 90 deg (worst diff ${worst.toExponential(1)})`);
  let moved = 0; for (const d of dirs) moved = Math.max(moved, Math.abs(fieldAt(S, a0, d)[0] - fieldAt(S, a1, d)[0])); ok(moved > 0.03, `...and it is a real change at fixed grains (up to ${moved.toFixed(3)} R)`);
  let camDiff = 0; for (const d of dirs) { const f = fieldAt(S, a0, d); for (const [t, y, r] of [[20, 0, 0], [-40, 120, 30], [90, 45, 10]]) { const M = viewMat(t, y, r), v = [0, 1, 2].map((i) => M[i][0] * d[0] + M[i][1] * d[1] + M[i][2] * d[2]), back = [0, 1, 2].map((j) => M[0][j] * v[0] + M[1][j] * v[1] + M[2][j] * v[2]); camDiff = Math.max(camDiff, Math.abs(fieldAt(S, a0, back)[0] - f[0])); } }
  ok(camDiff < 1e-9, 'camera rotation (view yaw / tilt / roll) leaves the displacement field in orb space unchanged'); const fr = frameOf(a1); ok(Math.abs(fr.yaw - 90) < 1e-9 && Math.abs(fr.pitch - 70) < 1e-9, 'frameOf inverts axisOf'); }
{ // spin direction: the term rotation rates flip sign with the wave speed, so the lobe pattern turns the other way
  const rot = (speed) => { const E = new WaveEngine({ restArms: 0, tone: 0, speed }); E.corePhase = 0; E.push('R'); E.setTime(0.9); const T0 = E.terms(), a0 = E.chain(0, T0).map((j) => j.ang); E.corePhase = 0.2; const a1 = E.chain(0, E.terms()).map((j) => j.ang); return a1.map((a, i) => Math.atan2(Math.sin(a - a0[i]), Math.cos(a - a0[i]))); };
  const f = rot(1.1), r = rot(-1.1); ok(f[0] > 0 && r[0] < 0 && f.every((d, i) => d * r[i] <= 1e-12), 'forward spin turns every arm one way, reversed spin the other (core: +0.2 / -0.2 rad)');
  const E1 = new WaveEngine({ restArms: 0, tone: 0, speed: 1.1 }), E2 = new WaveEngine({ restArms: 0, tone: 0, speed: -1.1 }); for (const E of [E1, E2]) { E.push('R'); E.setTime(0.8); } E1.corePhase = 0.7; E2.corePhase = 0.7; const s1 = E1.radiusR(0.5, E1.terms()), s2 = E2.radiusR(0.5, E2.terms()); ok(Number.isFinite(s1) && Number.isFinite(s2), 'both spin directions give a finite surface'); }
// the second wave source is gone for good: no shells, lift, tint bands or replay in the sand code
{ const g = readFileSync(new URL('./dots-orb.js', import.meta.url), 'utf8').replace(/\/\/[^\n]*/g, '');
  ok(!/liquid|lightGrid|veil|carrier|uSd|toklegend|fluid/i.test(g), 'dots orb: the old fluid-sim layers (liquid body, light grid, veil, carriers, sd tags) are gone'); ok(/gl\.POINTS/.test(g) && (g.match(/drawArrays/g) || []).length === 1, 'dots orb: ONE POINTS draw call draws every dot'); ok(!/uTint|tv \*|q \*= /.test(g), 'dots orb: no shader radius scaling (the wall is the wave surface in the dots forces)'); }

// ---- edit-chain UX logic (editlog.js): snap, drag solve, undo/redo, selection, diff vs default ----
{ const mk = () => new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000', latency: 0.4, tokRateR: 500, tokRateW: 500 });
  ok(snapDeg(7.4) === 0 && snapDeg(7.6) === 15 && snapDeg(-37.4) === -30 && Math.abs(snapDeg(179)) === 180 && snapDeg(7.4, false) === 7.4, '15 degree snap rounds to the nearest 15 and Alt (snap off) leaves the angle free');
  // drag keeps engine == display: after the solve the engine's own joint lands on the cursor target, and the numbers shown are the spec values
  const E = mk(); E.startEdit(); E.push('R'); E.push('W'); E.setTime(0.3); const pen = 1.1; let worst = 0, worstPh = 0;
  for (const idx of [5, 6, 8, 9]) for (const [dx, dy] of [[0.03, 0.02], [-0.02, 0.04], [0.01, -0.03]]) {
    const J = E.chain(pen, E.terms()), j = J.findIndex((l) => l.idx === idx), L = J[j], q = E.spec[idx], tx = L.x + dx, ty = L.y + dy;
    const r = solveArm({ vx: tx - L.cx, vy: ty - L.cy, mx: L.mx, my: L.my, beta: L.beta }, q, 'tip', false); if (!r) continue; q.rho = r.rho; q.ph = r.ph;
    const J2 = E.chain(pen, E.terms()), L2 = J2.find((l) => l.idx === idx); worst = Math.max(worst, Math.hypot(L2.x - tx, L2.y - ty)); }
  ok(worst < 1e-9, `tip drag: the engine joint ends exactly under the cursor target (worst ${worst.toExponential(1)} R)`);
  { const E2 = mk(); E2.startEdit(); E2.push('R'); E2.setTime(0.3); const idx = 3, J = E2.chain(pen, E2.terms()), L = J.find((l) => l.idx === idx), q = E2.spec[idx], rho0 = q.rho, r = solveArm({ vx: L.x + 0.01 - L.cx, vy: L.y + 0.01 - L.cy, mx: L.mx, my: L.my, beta: L.beta }, q, 'phase', true);
    ok(r.rho === rho0 && r.ph % 15 === 0, `phase-only mode keeps the radius and snaps the phase (${r.ph} deg)`);
    const r2 = solveArm({ vx: L.x + 0.01 - L.cx, vy: L.y + 0.02 - L.cy, mx: L.mx, my: L.my, beta: L.beta }, q, 'tip', true); q.rho = r2.rho; q.ph = r2.ph; ok(r2.ph % 15 === 0 && Math.abs(wrapDeg(E2.spec[idx].ph) - r2.ph) < 1e-12 && E2.exportChain().terms[idx].phaseDeg === r2.ph && E2.exportChain().terms[idx].radius === r2.rho, 'snapped tip drag: the exported chain holds exactly the displayed radius and phase'); }
  // undo / redo restores the exact chain
  const En = mk(); En.startEdit(); const H = new History(() => JSON.stringify({ R0: En.R0, s: En.spec }), (s) => { const o = JSON.parse(s); En.spec = o.s; En.R0 = o.R0; });
  const j0 = JSON.stringify(En.exportChain()); En.spec[2].rho = 0.123456789; En.spec[2].ph = 33.7; H.checkpoint(); const j1 = JSON.stringify(En.exportChain()); En.addTerm('crust', 9); H.checkpoint(); const j2 = JSON.stringify(En.exportChain()); En.spec.splice(1, 1); H.checkpoint(); const j3 = JSON.stringify(En.exportChain());
  H.undo(); ok(JSON.stringify(En.exportChain()) === j2, 'undo of a delete restores the exact chain'); H.undo(); ok(JSON.stringify(En.exportChain()) === j1, 'undo of an add restores the exact chain'); H.undo(); ok(JSON.stringify(En.exportChain()) === j0 && !H.canUndo, 'undo of the edit restores the default chain bit for bit');
  H.redo(); H.redo(); H.redo(); ok(JSON.stringify(En.exportChain()) === j3 && !H.canRedo, 'redo x3 replays to the last chain exactly');
  H.undo(); En.spec[0].rho = 0.4; H.checkpoint(); ok(!H.canRedo, 'a new edit after undo clears the redo stack');
  { let n = 0; const H2 = new History(() => 'x', () => { n++; }); H2.checkpoint(); ok(!H2.undo() && n === 0, 'checkpoint with no change records nothing'); }
  // selection + diff-from-default marker
  const Es = mk(); Es.startEdit(); const def = () => Es.defaultSpec(); ok(armMatch(Es.spec, def()).every((m) => m.diff.length === 0), 'a fresh chain has no changed-from-default arms');
  Es.spec[4].rho += 0.1; Es.spec[6].on = false; Es.spec[4].ph += 20; let M = armMatch(Es.spec, def()); ok(M[4].diff.join() === 'rho,ph' && M[6].diff.join() === 'on' && M.filter((m, i) => i !== 4 && i !== 6).every((m) => !m.diff.length), 'changed arms are marked with exactly the fields that differ');
  const nq = Es.addTerm('mantle', 9); M = armMatch(Es.spec, def()); ok(M[Es.spec.indexOf(nq)].diff[0] === 'new' && M.filter((m) => m.diff[0] === 'new').length === 1, 'an added arm is marked new and does not shift the other arms'); Es.spec.splice(Es.spec.indexOf(nq), 1); Es.spec.splice(0, 1); M = armMatch(Es.spec, def()); ok(M[3].diff.join() === 'rho,ph', 'deleting an arm does not mis-mark the arms after it (matched by layer and k)'); }
{ const d = readFileSync(new URL('./dash.js', import.meta.url), 'utf8'), h = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
  ok(/'Editing chain'|Editing chain/.test(h) && /data-m="tip"/.test(h) && /data-m="phase"/.test(h) && /data-m="orient"/.test(h), 'stage banner has Editing chain and the visible tip | phase only | orientation toggle');
  ok(!/e\.shiftKey\) q\.ph/.test(d), 'no hidden Shift phase mode on handles'); ok(/dd < 22/.test(d) && /arc\(l\.x, l\.y, 11/.test(d), 'handles: 22px hit radius and 22px halo'); ok(/>front</.test(d) && />side</.test(d) && />top</.test(d), 'views are named front / side / top'); }

// ---- visible waves: the surface tables the GL layer consumes (E.surfaces -> orb.setSurface) move clearly for a real action, with the dashboard's default settings ----
{ const peak = (kind, tok) => { const E = new WaveEngine({ restArms: 0 }); E.push(kind, 0, tok); let pk = 0; for (let i = 0; i < 600; i++) { E.advance(1 / 60); const s = E.surfaces(96), a = kind === 'R' ? s.R : s.W; for (const v of a) pk = Math.max(pk, Math.abs(v - 1)); } return pk; };
  const p10 = peak('R', 10), p1k = peak('R', 1000), p20k = peak('R', 20000), w1k = peak('W', 1000);
  ok(p1k > 0.08 && w1k > 0.05, `a 1k-token action moves the table the GL layer reads by up to ${p1k.toFixed(3)} R (read) / ${w1k.toFixed(3)} R (write): clearly visible (> 0.05 R; S21 linear calibration: 1k tokens = 0.10 R read)`);
  ok(p20k > p1k * 1.4 && p10 < p1k * 0.2 && p10 > 0.0005, `20k tokens is clearly bigger (${p20k.toFixed(3)} R), 10 tokens is tiny but present (${p10.toFixed(3)} R)`);
  const E = new WaveEngine({ restArms: 0 }); for (let i = 0; i < 60 * 40; i++) E.advance(1 / 60); ok(E.surfaces(96).R.every((v) => Math.abs(v - 1) < 1e-9), 'idle relaxes: no action, no displacement');
  const d = readFileSync(new URL('./dash.js', import.meta.url), 'utf8'); ok(/lastGeom = chainGeomNow\(ax0\); orb\.setDriver\(lastGeom\)/.test(d) && /orb\.addCall\(rec\.kind, rec\.tok/.test(d), 'dash wiring: every frame feeds the engine tables to the sand, every action becomes one addCall'); }
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
