// node lab11/replay-priv.test.mjs : proof-1202 c2 Codex #9: a trace parse error (which can quote trace text) never reaches the page: fixed messages only.
import assert from 'node:assert'; import fs from 'node:fs';
const SECRET = 'PRIVATE_TRACE_PROMPT', logs = []; const ce = console.error; console.error = (...a) => logs.push(a.map(String).join(' '));
const load = async (search, fetchImpl, tag) => { const w = { __dash: null }; globalThis.window = w; globalThis.location = { search }; globalThis.fetch = fetchImpl; await import('./replay.js?' + tag); await new Promise((r) => setTimeout(r, 20)); return w; };
const shown = (w) => { const r = w.__replayState; return r && r.status === 'none' ? `no trace: ${r.name}${r.why ? ' (' + r.why + ')' : ''}` : ''; };   // the exact format of dash.js (frame) and overlay.js (noTrace)
let w = await load('?replay=bad', async () => ({ ok: true, json: async () => { throw new SyntaxError(`Unexpected token '${SECRET}' in JSON at position 3`); } }), 'p1');
assert.equal(w.__replayState.status, 'none'); assert.equal(w.__replayState.why, 'invalid trace JSON'); assert.ok(!shown(w).includes(SECRET) && !JSON.stringify(w.__replayState).includes(SECRET) && !logs.join().includes(SECRET), 'no secret in state / display / console');
w = await load('?replay=bad2', async () => { throw new Error(`fetch said ${SECRET}`); }, 'p2'); assert.ok(!shown(w).includes(SECRET) && !logs.join().includes(SECRET));
w = await load('?replay=gone', async () => ({ ok: false, status: 404, json: async () => ({}) }), 'p3'); assert.equal(w.__replayState.why, 'trace not found');
w = await load('?replay=cc_08', async () => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(new URL('./traces/cc_08.json', import.meta.url))) }), 'p4'); assert.equal(w.__replayState.status, 'ok');
// the page sources forward only __replayState.why (fixed strings), never an error message
const rp = fs.readFileSync(new URL('./replay.js', import.meta.url), 'utf8'); assert.ok(!/none\(String\(e/.test(rp) && !/console\.error\('\[replay\] failed', e/.test(rp));
// debugState: with the overlay's noTrace text nothing but the fixed text appears
const { assemble } = await import('./debugstate.js'); w = await load('?replay=bad', async () => ({ ok: true, json: async () => { throw new SyntaxError(SECRET); } }), 'p5'); assert.ok(!JSON.stringify(assemble({ E: { t: 1, events: [] }, replay: null, noTrace: shown(w) })).includes(SECRET));
// s27 tool names: whitelisted generic names reach the page; labels, arguments, paths and text never do (non-whitelisted -> 'other'); ?toolnames=0 -> anonymous c0..c7
{ const { buildPlan } = await import('./replay.js'); const calls = [{ t: 0, prefill: 1000, cached: 0, output: 50, dur_ms: 1000, tools: [{ id: 'x1', name: 'Read', input: { file_path: '/secret/PRIVATE.txt' }, label: SECRET }, { id: 'x2', name: '/secret/PRIVATE.txt' }, { id: 'x3', name: 'mcp__private__tool' }] }];
  const pl = buildPlan(calls).plan, nm = pl.flatMap((p) => p.tools.map((x) => x.nm)); assert.deepEqual(nm, ['Read', 'other', 'other']); assert.ok(!JSON.stringify(pl).includes('PRIVATE') && !JSON.stringify(pl).includes(SECRET), 'no label, argument, path or text in the plan'); }
const rpsrc = fs.readFileSync(new URL('./replay.js', import.meta.url), 'utf8'); assert.match(rpsrc, /name: NAMES \? x\.nm : x\.cls/); assert.ok(!/\.input|\.label|\.args|file_path/.test(rpsrc.replace(/^\/\/.*$/gm, '')), 'replay never reads arguments / labels / paths');
console.error = ce; console.log('ok   replay privacy: fixed messages only (invalid trace JSON / trace not found)');
