// node --test lab11/replay-window.test.mjs : the demo window (v2 default cc_42, ?from=1595&len=180): lively, no call over 25 s, reads / writes / tool calls reach the HUD inputs, privacy of the trace file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const here = new URL('./', import.meta.url);
globalThis.window = globalThis; globalThis.location = { search: '?replay=cc_42&from=1595&len=180&v2=1' };
const raw = fs.readFileSync(new URL('traces/cc_42.json', here), 'utf8');
globalThis.fetch = async () => ({ ok: true, json: async () => JSON.parse(raw) });
const { WaveEngine } = await import('./waves.js'), { ledgerOf } = await import('./debugstate.js'), H = await import('./hud.js'), R = await import('./replay.js');
test('trace file holds only call fields', () => {
  const j = JSON.parse(raw); assert.deepEqual(Object.keys(j), ['calls']);
  const ok = new Set(['t', 'prefill', 'cached', 'output', 'dur_ms', 'dur_modeled', 'est', 'tool', 'tools']);
  for (const c of j.calls) { for (const k in c) assert.ok(ok.has(k), k); for (const x of c.tools || []) assert.deepEqual(Object.keys(x).sort(), ['id', 'name']); }
});
test('window plan: every 60 s has reads, writes >= 1k, tool calls; no call over 25 s', async () => {
  const { plan, period } = R.buildPlan(JSON.parse(raw).calls, true, { from: 1595, len: 180 });
  assert.ok(period > 150 && period < 200, 'period ' + period); assert.ok(Math.max(...plan.map((p) => p.dur)) <= 25);
  for (const s of [0, 60, 120]) { const m = s === 120 ? 5 : 8; const p = plan.filter((x) => x.at >= s && x.at < s + 60); assert.ok(p.filter((x) => x.k === 'R').length >= m && p.filter((x) => x.k === 'W' && x.tok >= 1000).length >= 1 && p.filter((x) => x.tools.length).length >= m, 'window ' + s); }
  const E = new WaveEngine(); ledgerOf(E); window.__dash = { E };
  for (let i = 0; i < 100 && !window.__replay; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(window.__replay.win, '26:35-29:35 window');
  const dt = 1 / 60, fl = { read: 0, write: 0, tool: 0 }; let last = 0;
  for (let f = 0; f < 3600; f++) { window.__replay.pump(dt); E.advance(dt); if (f % 6 === 0) { const t = E.t; for (const e of ledgerOf(E).a) if (e.ta > last && e.ta <= t) for (const k of H.tilesFired(e)) if (k in fl) fl[k]++; last = t; } }
  console.log('first 60 s HUD', JSON.stringify(fl)); assert.ok(fl.read >= 8 && fl.write >= 8 && fl.tool >= 8, JSON.stringify(fl));
});
