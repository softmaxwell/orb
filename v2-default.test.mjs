// s45: a shared link like ?replay=cc_42 or ?trace=game-... must open the v2 jade orb (not the classic dot view), and play its own trace whole (not the cc_42 demo window).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { v2Query } from './v2.js';
test('index.html defaults v2=1 unless v2 or test is given', () => { const s = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8'); assert.ok(s.includes("if (!q.has('v2') && !q.has('test')) q.set('v2', '1');")); });
test('a given replay/trace keeps its own window', () => {
  const a = v2Query('?v2=1&replay=cc_08'); assert.equal(a.get('replay'), 'cc_08'); assert.equal(a.has('from'), false); assert.equal(a.has('len'), false); assert.equal(a.get('jade'), '1');
  const b = v2Query('?v2=1&trace=game-75527e70093b'); assert.equal(b.has('replay'), false); assert.equal(b.has('from'), false);
  const c = v2Query('?v2=1'); assert.equal(c.get('replay'), 'cc_42'); assert.equal(c.get('from'), '1595');
  const d = v2Query('?v2=1&replay=cc_42&from=10'); assert.equal(d.get('from'), '10'); assert.equal(d.has('len'), false);
});
