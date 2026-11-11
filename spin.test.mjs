// the chain spins: core arm angle advances >= 60 deg/s monotonically with no input; tip radius = surface radius at the shown angle
import { WaveEngine, axisOf, fieldAt, fieldAt2, uOf } from './waves.js';
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } else console.log('ok  ', m); };
const D = 180 / Math.PI, E = new WaveEngine({ restArms: 0 }), SPIN = 1.26; let a = 0, prev = null, tot = 0, mono = true, tipErr = 0;
for (let i = 0; i < 48; i++) { E.pen = 1.3; const T = E.terms(), J = E.chain(E.pen, T), ang = J[0].ang;
  if (prev != null) { const d = Math.atan2(Math.sin(ang - prev), Math.cos(ang - prev)); if (d <= 0) mono = false; tot += d; } prev = ang;
  const tip = J[J.length - 1]; tipErr = Math.max(tipErr, Math.abs(Math.hypot(tip.x, tip.y) - E.radius(Math.atan2(tip.y, tip.x), T))); E.step(0.125); a += SPIN * 0.125; }
ok(mono, 'core arm angle monotonic'); ok(Math.abs(tot * D / 5.875 - E.p.omegaIdle * D) < 0.5, `core arm rate ${(tot * D / 5.875).toFixed(1)} deg/s = omega_idle ${(E.p.omegaIdle * D).toFixed(1)}`); ok(tipErr < 2e-3, `at rest the tip radius = the surface radius in its direction (${tipErr.toExponential(1)})`);
// full revolution, NO fold, NO mirror: the chain tip radius at the TRUE signed angle equals the 2-D sand table value in that spatial direction (0..360 deg, 4 orientations); the left half is NOT the mirror of the right
{ const F = new WaveEngine({ restArms: 0, tone: 0, tokMode: '1000' }); F.push('R', 0, 8000); F.push('W', 0.1, 3000); F.setTime(1.5); F.t = 1.5; const S1 = F.surfaces(96), S2 = F.surfaces2(128, 96), R0 = F.rho0(), T = F.terms(), cl = (x) => Math.min(1.8, Math.max(0.5, x / R0)); let worst = 0, mirNew = 0, mirOld = 0;
  for (const [yaw, pitch] of [[0, 70], [40, 20], [120, -30], [-75, 55]]) { const ax = axisOf(yaw, pitch), U = uOf(ax), dir = (a) => [0, 1, 2].map((k) => Math.cos(a) * ax[k] + Math.sin(a) * U[k]);
    for (let i = 0; i < 360; i += 3) { const th = i * Math.PI / 180, f = fieldAt2(S2, ax, U, dir(th)), rr = cl(F.radiusR(th, T)), rw = cl(F.radiusW(th, T)); worst = Math.max(worst, Math.abs(f[0] - rr) / rr, Math.abs(f[1] - rw) / rw);
      const fm = fieldAt2(S2, ax, U, dir(-th)), o1 = fieldAt(S1, ax, dir(th)), o2 = fieldAt(S1, ax, dir(-th)); mirNew = Math.max(mirNew, Math.abs(f[0] - fm[0]), Math.abs(f[1] - fm[1])); mirOld = Math.max(mirOld, Math.abs(o1[0] - o2[0]), Math.abs(o1[1] - o2[1])); } }
  ok(worst < 0.03, `surface radius vs 2-D sand table over a full revolution, 4 orientations: worst ${(worst * 100).toFixed(2)}% (< 3%; lobes of the traced curve have cusps the 96-texel table rounds off)`);
  ok(mirNew > 0.05, `MIRROR TEST: with an asymmetric chain surface(theta) != surface(-theta) (max diff ${mirNew.toFixed(3)} R)`); ok(mirOld < 1e-6, `(the old 1-D polar table is a surface of revolution: its mirror difference is ${mirOld.toExponential(1)}, so the mirror test above FAILS the old code)`);
  // off-plane directions: rest (1) at +-V (90 deg from the chain plane), and the in-plane projected value in between
  { const ax = axisOf(0, 70), U = uOf(ax), V = [ax[1] * U[2] - ax[2] * U[1], ax[2] * U[0] - ax[0] * U[2], ax[0] * U[1] - ax[1] * U[0]]; for (const sg of [1, -1]) { const f = fieldAt2(S2, ax, U, V.map((x) => sg * x)); ok(Math.abs(f[0] - 1) < 0.02 && Math.abs(f[1] - 1) < 0.02, `direction +-V (off the chain plane) is at rest: ${f[0].toFixed(3)}, ${f[1].toFixed(3)}`); } }
  // idle: no tone, no baseline: the sphere stays a sphere with no action
  const Q = new WaveEngine({ restArms: 0, tokMode: '1000' }); Q.setTime(3); ok(Q.surface(64).every((v) => Math.abs(v - 1) < 1e-12), 'default engine with no action is exactly the calm sphere (no baseline tone)'); }
console.log(bad ? 'FAILED' : 'spin tests ok'); if (bad) process.exit(1);
