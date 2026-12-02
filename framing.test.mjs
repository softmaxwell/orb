// proof-1202 Glance #5: pure geometry of the minimal (v2) framing: calm orb >= 35 % of the short side, centred, the 20k excursion (tip 1.7 R, end circle ~2.06 R) inside the stage.
import { frameRpx, fitTarget, FITD } from './camfit.js';
import assert from 'node:assert';
const D_OUT = 2.06;   // farthest point to keep (orb units): the end circle (measured: calm k = .796 at zoom .5308 => 1.8 / (1.1 x .796))
for (const [W, H] of [[1920, 1080], [1440, 900], [1280, 800]]) {
  const Rpx = frameRpx(W, H, 0.5308, true), hx = Math.min(W / 2, FITD.frame * Rpx), hy = Math.min(H / 2, FITD.frame * Rpx);
  const m = Math.max(1.7 * Rpx / hy, 1.7 * Rpx / hx, D_OUT * Rpx / Math.min(hx, hy)), k = fitTarget(m);
  const calm = 2 * Rpx * k / Math.min(W, H), maxExt = D_OUT * Rpx * k, tipExt = 1.7 * Rpx * k;
  console.log(W + 'x' + H, (calm * 100).toFixed(1) + '%');
  assert(calm >= 0.35 && calm <= 0.7, 'calm ' + calm);
  assert(maxExt <= H / 2 && tipExt <= H / 2 && maxExt <= W / 2, 'clipped');
}
const old = frameRpx(1920, 1080, 0.5308, false); assert.strictEqual(old, 0.40 * 1080 * 0.5308);   // non-minimal unchanged
console.log('ok');
