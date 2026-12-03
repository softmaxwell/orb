// s45 (owner 12-03): "in f3, the big cards at the top get overlayed by the f3 tab names" -> with the tab bar open, no HUD tile may intersect the tab bar, and every tile stays clear of the calm orb (+ glow).
import test from 'node:test'; import assert from 'node:assert/strict';
import * as H from './hud.js'; import * as F from './overlay-fields.js';
const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
test('F3 tab bar never covers the HUD tiles; tiles stay off the calm orb', () => {
  for (const [w, h] of [[1280, 800], [1440, 900], [1920, 1080], [1280, 720], [1600, 420], [390, 800]]) {
    const B = F.tabBarBox(w), L = H.hudLayout(w, h, false, H.hudTop(true)), R = H.orbCalmR(w, h), g = H.HUD_GLOW;
    const orb = { left: w / 2 - R - g, right: w / 2 + R + g, top: h / 2 - R - g, bottom: h / 2 + R + g };
    for (const t of L.tiles) {
      assert.ok(!hit(t, B), `${w}x${h} ${t.key} under the tab bar (${t.top} < ${B.bottom})`);
      assert.ok(t.top >= B.bottom + 2, `${w}x${h} ${t.key} has a gap below the bar`);
      assert.ok(!hit(t, orb), `${w}x${h} ${t.key} clear of the orb`);
      assert.ok(t.bottom <= h, `${w}x${h} ${t.key} on screen`);
    }
    assert.ok(L.stackTop >= Math.max(...L.tiles.map((t) => t.bottom)), 'stacks start below the tiles');
    if (w >= 1280 && h >= 800) assert.equal(L.mode, 'top', `${w}x${h} keeps the top band`);
  }
  assert.equal(H.hudLayout(1440, 900, true, H.hudTop(false)).tiles[0].top, 6, 'closed (tier 0) quick HUD keeps its place');
});
