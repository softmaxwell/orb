// lab11/view.js: the one view transform (orb space -> screen), shared by the sand, the shell hoops and the epicycle chain. Pure.
export const D2R = Math.PI / 180, CAM = 3.4;
export function viewMat(tilt, yaw, roll) {   // M = Rz(roll) Rx(tilt) Ry(yaw), degrees
  const a = tilt * D2R, b = yaw * D2R, c = roll * D2R, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  return [[cc * cb - sc * sa * sb, -sc * ca, cc * sb + sc * sa * cb], [sc * cb + cc * sa * sb, cc * ca, sc * sb - cc * sa * cb], [-ca * sb, sa, ca * cb]];
}
export const apply = (M, p) => [M[0][0] * p[0] + M[0][1] * p[1] + M[0][2] * p[2], M[1][0] * p[0] + M[1][1] * p[1] + M[1][2] * p[2], M[2][0] * p[0] + M[2][1] * p[1] + M[2][2] * p[2]];
// orb-space point -> [screenX, screenY, viewZ] (z toward the camera is +). cam = camera distance: the GL orb (gl-orb.js) uses its sand renderer's D (4), the default is the old stand-in's 3.4.
export function project(M, p, Rpx, cx, cy, cam = CAM) { const v = apply(M, p), s = cam / (cam - v[2]); return [cx + v[0] * Rpx * s, cy - v[1] * Rpx * s, v[2]]; }
// chain planes through the nucleus, as orthonormal in-plane axes (u, v) in orb space; the pole axis is +y
export const PLANES = { 'xy (face-on at start)': { u: [1, 0, 0], v: [0, 1, 0] }, 'xz (equatorial)': { u: [1, 0, 0], v: [0, 0, 1] }, 'zy (meridian)': { u: [0, 0, 1], v: [0, 1, 0] } };
