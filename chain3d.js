// chain3d.js: the chain as 3D driver points in the orb frame (the SAME mapping the overlay draws: x along the travel axis, y along U, scaled by kd = REST / R0).
// Returns [{ p: [x,y,z], len }] for every joint (tip of arm j) so dots-orb can push the dots with the joints' real motion.
export function chainPoints(E, ax, U, kd) {
  const T = E.terms(), J = E.chain(E.pen, T), m = (x, y) => [(x * ax[0] + y * U[0]) * kd, (x * ax[1] + y * U[1]) * kd, (x * ax[2] + y * U[2]) * kd];
  // v = the velocity of arm j's moving end caused by ITS OWN rotation (rate T[j].w): w * (-ay, ax), mapped like the points. Strength of a cycle = its size x its speed.
  return J.map((j, i) => { const ax_ = j.x - j.cx, ay_ = j.y - j.cy, w = T[i].w; return { p: m(j.x, j.y), v: m(-ay_ * w, ax_ * w).map((c) => c), len: j.r * kd }; });
}

// ---- S21 r13: ONE CAUSE. The chain's arms are the driver; the fluid, the crests and the drawing all use this one frame. ----
// Frame: the swirl axis S (the attention axis, orb.axis) is the chain's plane normal. e1 is parallel-transported along S (never jumps when S precesses), e2 = S x e1, so a positive arm rate turns the chain
// counter-clockwise about S (right-handed), the same way rotM(S, +dtheta) turns the dots and the crest azimuth grows. A point (x, y, z) in chain coordinates is x e1 + y e2 + z S.
export const TILT = { a: 0.6, b: 0.15, beta: 4.1 };
export const tiltOf = (i) => TILT.a + TILT.b * Math.sin(2.399963 * (i + 1));   // arm i turns in its OWN plane, tilted by this many rad (0.45 to 0.75) out of the base plane, about a horizontal axis at azimuth betaOf(i): deterministic from its index. Tilted planes keep the chain 3D (no collinear or coplanar moment, so no edge-on line); the tip is put back on the edge
export const betaOf = (i) => 2.399963 * (i + 1) * TILT.beta;
const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export function transport(S, basis) {   // basis = { e1 } persists between calls; returns { e1, e2 } perpendicular to S, continuous in S
  S = nrm(S); let e = basis && basis.e1 ? basis.e1 : Math.abs(S[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; const d = e[0] * S[0] + e[1] * S[1] + e[2] * S[2]; e = nrm([e[0] - d * S[0], e[1] - d * S[1], e[2] - d * S[2]]);
  if (basis) basis.e1 = e; return { S, e1: e, e2: cross(S, e) };
}
// chainGeom(E, S, basis, { rest, edgeAt, reach, tilt }) -> pts (array [{p, v, len}] one per arm, world, orb units) with extra props:
//   omega    = the fluid's angular velocity about S = sum(len_i w_i) / sum(len_i): the arms' real angular velocities weighted by arm size (rad/s, + = counter-clockwise about S)
//   tipOmega = the tip's actual angular velocity about S (rad/s, same sign), tipV = the tip's world velocity (orb units/s) = the sum of the arms' own velocities
//   J        = joints in unscaled chain coordinates for drawing: [{cx, cy, cz, x, y, z, tz, qu, qv (the two in-plane axes of the arm's own rotation plane, chain coords), ...2D fields of E.chain}], kd = the scale to world, e1, e2, S, tip = world tip.
export function chainGeom(E, S, basis, o = {}) {
  const { e1, e2, S: Sn } = transport(S, basis), T = E.terms(), J2 = E.chain(E.pen, T), n = J2.length, tilt = o.tilt === false ? () => 0 : tiltOf, R0 = E.rho0(), base = o.rest / R0;
  let cx = 0, cy = 0, cz = 0, wl = 0, ls = 0, vx = 0, vy = 0, vz = 0; const J = [], arms = [];
  // arm i is a rigid rotation about its plane normal n_i = Q_i z (Q_i = tilt tiltOf(i) about the horizontal axis at azimuth betaOf(i)); its angular velocity about S is w_i cos(tilt_i)
  const Q = (i, v) => { const t = tilt(i), b = betaOf(i), h = [Math.cos(b), Math.sin(b), 0], c = Math.cos(t), sn = Math.sin(t), d = h[0] * v[0] + h[1] * v[1], hx = [h[1] * v[2], -h[0] * v[2], h[0] * v[1] - h[1] * v[0]]; return [v[0] * c + hx[0] * sn + h[0] * d * (1 - c), v[1] * c + hx[1] * sn + h[1] * d * (1 - c), v[2] * c + hx[2] * sn]; };
  J2.forEach((j, i) => { const ax_ = j.x - j.cx, ay_ = j.y - j.cy, len = Math.hypot(ax_, ay_), w = T[i].w, a = Q(i, [ax_, ay_, 0]), v = Q(i, [-ay_ * w, ax_ * w, 0]), wS = w * Math.cos(tilt(i));
    J.push({ ...j, qu: Q(i, [1, 0, 0]), qv: Q(i, [0, 1, 0]), cx, cy, cz, x: cx + a[0], y: cy + a[1], z: cz + a[2], tz: len > 1e-9 ? a[2] / len : 0, w, len }); arms.push({ a, v, len, w }); cx += a[0]; cy += a[1]; cz += a[2]; wl += len * wS; ls += len; vx += v[0]; vy += v[1]; vz += v[2]; });
  const tipL = Math.hypot(cx, cy, cz), L = Math.max(tipL, 0.3 * R0), w3 = (x, y, z) => [x * e1[0] + y * e2[0] + z * Sn[0], x * e1[1] + y * e2[1] + z * Sn[1], x * e1[2] + y * e2[2] + z * Sn[2]];
  const dirW = tipL > 1e-9 ? nrm(w3(cx, cy, cz)) : Sn, edge = o.edgeAt ? o.edgeAt(dirW) * (o.reach || 1) : null;
  let kd = edge == null ? base * (o.scale || 1) : Math.max(0.3 * base, Math.min(4 * base, edge / L));
  if (edge != null && basis) { if (!basis.kdRef) { basis.kdRef = kd / (o.scale || 1); } else if (basis.warm === undefined || basis.warm < 90) { basis.warm = (basis.warm || 0) + 1; basis.kdRef += (kd / (o.scale || 1) - basis.kdRef) * 0.05; } kd = basis.kdRef * (o.scale || 1); }   // S22: the world size of a chain unit is calibrated over the first ~1.5 s and then FIXED (times the orb's swell), so an arm that grows (its layer gained tokens) does not shrink the others; only the last arm stretches to keep the tip on the visible edge
  if (edge != null && tipL > 1e-9) { const g = Math.max(0.4, Math.min(2.5, edge / kd / tipL)), last = J[n - 1]; last.x = cx * g; last.y = cy * g; last.z = cz * g; arms[n - 1].a = [last.x - last.cx, last.y - last.cy, last.z - last.cz]; }   // the last arm reaches exactly to the visible edge
  const pts = J.map((j, i) => ({ p: w3(j.x * kd, j.y * kd, j.z * kd), v: w3(arms[i].v[0] * kd, arms[i].v[1] * kd, arms[i].v[2] * kd), len: j.len * kd })), tj = J[n - 1], tl2 = Math.max(tj.x * tj.x + tj.y * tj.y, (0.3 * R0) ** 2);
  pts.omega = ls > 1e-9 ? wl / ls : 0; pts.tipOmega = (tj.x * vy - tj.y * vx) / tl2; pts.tipV = w3(vx * kd, vy * kd, vz * kd); pts.tip = pts[n - 1].p; pts.J = J; pts.kd = kd; pts.e1 = e1; pts.e2 = e2; pts.S = Sn;
  return pts;
}
