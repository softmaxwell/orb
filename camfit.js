// camfit.js (S16e CAMERA FIT, coordinator 11-21): the pure part of the page's camera fit (fluid-gpu.js fitStep). A tip or a lobe that would leave the frame (the 20000-token write's +.75 R lobe and +.9 R tip stood out of it) zooms the view out so the whole event stays on screen.
// hx / hy = the HALF size in px of the frame the event must stay in: the caller passes min(canvas half, FITD.frame x RpxD).
// m = the largest offset from the frame centre over the frame's half size, of every point that must stay in view, with the frame's own camera at the UNSCALED radius RpxD (px per orb unit): extent(). The zoom factor that holds the farthest point at 1 / margin of the half frame is k = min(1, 1 / (margin m)): fitTarget(); the drawn radius is RpxD x k.
// k follows its target on the clock given to easeFit(): time constant tauOut zooming OUT (fast: a lobe grows over ~.3 s), tauIn coming back (slow, 1 s: a 20000-token write swings the lobe in and out every ~1.2 s, a .5 s release pumped the view by +-7 % per swing; at 1 s it holds through the swings and returns ~3 s after the last one); exact first-order step, no overshoot, no change without time.
export const FITD = { margin: 1.1, tauOut: 0.15, tauIn: 1.0, hmin: 0.1, frame: 1.8, hold: 1.5 };   // the page's defaults (query epifitmargin / epifitout / epifitin / epifithmin / epifitframe; epifit=0 = off). frame = the half size of the protected square in orb units (the stage of the page is bigger, 2.4 at the default view; the sheets and clips show +-2.06 and the 4 fps strips +-1.65: 1.8 / margin 1.1 = 1.64 keeps the whole event inside even the strips): the event is kept inside min(the canvas, this square)
export function extent(M, x, y, z, RpxD, cam, hx, hy) {   // M = the view matrix (v = M p, row-major 3 x 3), p = the point in orb units, hx / hy = the frame's half width / height in px: the pinhole of the dots shader (s = cam / (cam - v.z), px = v.x Rpx s)
  const vx = M[0][0] * x + M[0][1] * y + M[0][2] * z, vy = M[1][0] * x + M[1][1] * y + M[1][2] * z, vz = M[2][0] * x + M[2][1] * y + M[2][2] * z, q = RpxD * cam / Math.max(cam - vz, 0.5);
  return Math.max(Math.abs(vx) * q / hx, Math.abs(vy) * q / hy);
}
export function sphereExtent(M, c, r, RpxD, cam, hx, hy) {   // a bounding sphere (centre c, radius r, orb units): the offset of its centre plus its radius at the centre's own scale, over the smaller half frame (a conservative bound: the end circle the overlay draws round its joint)
  const vz = M[2][0] * c[0] + M[2][1] * c[1] + M[2][2] * c[2], q = RpxD * cam / Math.max(cam - vz, 0.5);
  return extent(M, c[0], c[1], c[2], RpxD, cam, hx, hy) + Math.max(0, r) * q / Math.min(hx, hy);
}
export const fitTarget = (m, margin = FITD.margin) => Math.min(1, 1 / Math.max(margin * m, 1e-6));
export function easeFit(k, kt, dt, tauOut = FITD.tauOut, tauIn = FITD.tauIn, st = null, holdT = FITD.hold) {   // st = { hold } (optional): PEAK HOLD: the view does not come back while the last time the zoom was needed (the target below k) is younger than holdT s: a 20000-token write swings the lobe and the end circle in and out every ~1.2 s, and zooming back in between the swings pumped the view +-8 %
  if (!(dt > 0) || !Number.isFinite(kt)) return k; if (st) { if (kt < k - 1e-3) st.hold = 0; else st.hold = (st.hold || 0) + Math.min(dt, 0.1); if (kt > k && st.hold < holdT) return k; } const tau = Math.max(kt < k ? tauOut : tauIn, 1e-3), n = k + (kt - k) * (1 - Math.exp(-Math.min(dt, 0.1) / tau));
  return n > 1 ? 1 : n > 0.05 ? n : 1;   // never above 1 (no zoom in beyond the user's own), never collapsing
}
// proof-1202 Glance #5 (framing): the MINIMAL (v2 default) view draws the orb at MIN_BOOST x the page's Rpx, so the protected frame min(canvas half, 1.8 Rpx) is the CANVAS (not the 1.8 R square) and the fit's zoom-out then settles the calm orb at ~ 44 % of the short side (it was 33.8 %), the 20000-write tip (1.7 R) and the end circle (~2.06 R) still inside the stage / margin.
export const MIN_BOOST = 1.5;
export const frameRpx = (W, H, zoom, minimal) => 0.40 * Math.min(W, H) * zoom * (minimal ? MIN_BOOST : 1);
