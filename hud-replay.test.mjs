// node --test lab11/hud-replay.test.mjs : s37 the real page path (replay pump -> WaveEngine -> ledger -> hudModel / tilesFired) on cc_08: reads and tool calls reach the HUD inputs, matching the plan; a long call (148 s) is one long write but still counts as running.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const here = new URL('./', import.meta.url);
globalThis.window = globalThis; globalThis.location = { search: '?replay=cc_08&v2=1' };
globalThis.fetch = async () => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(new URL('traces/cc_08.json', here), 'utf8')) });
const { WaveEngine } = await import('./waves.js'), { ledgerOf } = await import('./debugstate.js'), H = await import('./hud.js'), R = await import('./replay.js');
let ran; const run = (secs) => (ran ||= go(secs));   // one replay instance per process (pump state lives in it)
const go = async (secs) => {
  const E = new WaveEngine(); ledgerOf(E); window.__dash = { E };
  for (let i = 0; i < 100 && !window.__replay; i++) await new Promise((r) => setTimeout(r, 10));
  const dt = 1 / 60, fl = { read: 0, write: 0, tool: 0 }, models = []; let last = 0;
  for (let f = 0; f < 60 * secs; f++) { window.__replay.pump(dt); E.advance(dt);
    if (f % 6 === 0) { const led = ledgerOf(E).a, t = E.t; for (const e of led) if (e.ta > last && e.ta <= t) for (const k of H.tilesFired(e)) if (k in fl) fl[k]++; last = t; models.push([t, H.hudModel(led, t, { toolNames: true })]); } }
  return { fl, models, E };
};
test('cc_08 first 15 s: every call read and Bash tool reaches the HUD', async () => {
  const plan = R.buildPlan(JSON.parse(fs.readFileSync(new URL('traces/cc_08.json', here), 'utf8')).calls).plan.filter((p) => p.at < 14.5);
  const nR = plan.filter((p) => p.k === 'R').length, nT = plan.filter((p) => p.tools.length).reduce((s, p) => s + p.tools.length, 0);
  assert.ok(nR >= 6 && nT >= 6, `plan has ${nR} reads / ${nT} tools`);
  const { fl: fl0, models: m0 } = await run(120), fl = { read: 0, write: 0, tool: 0 }; /* flashes within 14.5 s only */ let last = 0; const led = ledgerOf(window.__dash.E).a; for (const e of led) if (e.ta <= 14.5) for (const k of H.tilesFired(e)) if (k in fl) fl[k]++; const models = m0.filter(([t]) => t <= 15);
  assert.ok(fl.read >= nR, `read flashes ${fl.read} < ${nR}`); assert.ok(fl.tool >= nT, `tool flashes ${fl.tool} < ${nT}`);
  const M = models.at(-1)[1]; assert.equal(M.tool.cls, 'Bash'); assert.ok(M.tool.total >= nT); assert.ok(M.read.total >= nR);
});
test('cc_08 the 148 s call is ONE long write that keeps the TOOL / WRITE tiles counting it as running', async () => {
  const { models } = await run(120), [, M] = models.find(([t]) => t >= 100);
  assert.equal(M.read.rate, 0); assert.ok(M.write.rate > 50); assert.equal(M.tool.cls, 'Bash'); assert.equal(M.tool.live, true);
  assert.ok(M.tool.n60 >= 1, 'a running tool call is not "0 calls / 60 s"'); assert.ok(M.read.ago > 60, 'last read age is reported');
});
