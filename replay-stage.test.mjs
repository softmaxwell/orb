// node --test lab11/replay-stage.test.mjs : proof-1202 c3 Stage lens: first 30 s of the demo trace, starts at first activity, ?replay=auto choice, signal row units/window, chip text, tier persistence, always-on REPLAY badge. Fake DOM, no browser.
import assert from 'node:assert/strict'; import fs from 'node:fs';
class El { constructor(tag) { this.tag = tag; this.children = []; this.style = { setProperty() {} }; this.className = ''; this.title = ''; this.nodeValue = ''; this.parent = null; } appendChild(c) { this.children.push(c); c.parent = this; return c; } append(...cs) { cs.forEach((c) => this.appendChild(c)); } get firstChild() { return this.children[0]; } remove() {} set textContent(v) { this._t = v; } get textContent() { return this._t; } }
const doc = { head: new El('head'), body: new El('body'), createElement: (t) => new El(t), createTextNode: (v) => { const n = new El('#text'); n.nodeValue = v; return n; }, getElementById: () => null };
let SS = { v: null }; const listeners = [];
Object.assign(globalThis, { addEventListener: (t, f) => listeners.push([t, f]), removeEventListener() {}, innerWidth: 1280, innerHeight: 800, sessionStorage: { getItem: () => SS.v, setItem(k, v) { SS.v = String(v); } }, requestAnimationFrame: () => 1, cancelAnimationFrame() {} });
const { buildPlan, first30, richer, AUTO_CANDIDATES } = await import('./replay.js'), { mountOverlay } = await import('./overlay.js'), { assemble } = await import('./debugstate.js'), F = await import('./overlay-fields.js');
const load = (n) => JSON.parse(fs.readFileSync(new URL(`./traces/${n}.json`, import.meta.url))).calls;
// #2: the default trace opens on activity
const f04 = first30(buildPlan(load('cc_04')).plan), f08 = first30(buildPlan(load('cc_08')).plan);
assert.ok(buildPlan(load('cc_04')).idle.skipped >= 1, 'cc_04 skips its leading lone call');
assert.ok(f04.n >= 10, 'cc_04 first 30 s events ' + f04.n); assert.ok(f08.n >= 10 && f08.big >= 1, 'cc_08 first 30 s ' + JSON.stringify(f08));
assert.equal(richer(f04, f08), f04, 'auto: both open with a big write now that cc_04 carries its overlapping 342 s call in (proof-1202 c3 Codex #9), so the busier opening (more events in 30 s) wins'); assert.equal(AUTO_CANDIDATES[0], 'cc_08');
assert.equal(buildPlan([{ t: 0, dur_ms: 500 }, { t: 1000, dur_ms: 500 }]).idle.skipped, 0, 'a busy start is not skipped');
// #6: unit and window in the row label
assert.equal(F.BY.looping.unit, '0..1'); assert.equal(F.BY.dwelling.unit, '0..1');
// #7 / #9: chip text, persistence, badge
const mk = (search, cyc = 0) => { const E = { t: 20, events: [] }; return mountOverlay({ doc, host: doc.body, search, getSrc: () => ({ orb: null, E, P: {}, fps: 60, simMs: 0.4, paused: false, replay: { name: 'cc_08', cycle: cyc + 1, idle: { cap: 20, n: 1, savedS: 5, skipped: 1 } }, wall: 1e9 }) }); };
const chips = () => doc.body.children.filter((c) => c.id === 'dbgchip'), badges = () => doc.body.children.filter((c) => c.id === 'replaybadge');
SS.v = '2'; const o = mk('?v2=1&dbg=0'); assert.equal(o.tier, 2, 'sessionStorage wins over the injected dbg=0');
SS.v = '1'; assert.equal(mk('?dbg=3').tier, 3, 'explicit dbg>0 wins'); SS.v = null; assert.equal(mk('?dbg=0').tier, 0);
const m = mk('?dbg=0'); m.setTier(0); const ch = chips().pop(); assert.equal(ch._t === undefined ? ch.firstChild.nodeValue : ch._t, 'F3 · details (4 views)'); assert.ok(/F7/.test(ch.title));
const b = badges().pop(), bt = b._t === undefined ? b.firstChild && b.firstChild.nodeValue : b._t; assert.match(bt, /^REPLAY · cc_08 · loop 1 · real session, timestamps shifted$/); assert.notEqual(b.style.display, 'none');
const a = assemble({ replay: { name: 'cc_08', cycle: 3, idle: { cap: 20, n: 1, savedS: 5, skipped: 1 } }, E: { t: 5, events: [] }, P: {}, geom: {}, tier: 1 }, {}); assert.match(a.agent.source, /loop 3; starts at first activity/);
{ const { V2 } = await import('./v2.js'); assert.equal(V2.replay, 'cc_42', 'v2 default demo trace is cc_42 (windowed) explicitly'); const fs = await import('node:fs'); const f = first30(buildPlan(JSON.parse(fs.readFileSync(new URL('./traces/cc_08.json', import.meta.url))).calls).plan); assert.ok(f.n >= 10 && f.big >= 1, 'cc_08 first 30 s: >=10 events and a fresh write over 4k'); }
console.log('replay-stage ok'); process.exit(0);
