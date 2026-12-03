// node --test lab11/steady-c4.test.mjs : proof-1202 c4 STEADY lens: #6 overlay update cost p95 <= 1 ms at tiers 1-3 + halving engages and recovers; #7 an exception in debugState/assemble disables only the overlay (note shown, page loop keeps running),
// a simulated GL context loss / restore re-applies orb.setTraffic / orb.set / orb.reset through the 'orb-restored' event. Fake DOM, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
class El { constructor(tag) { this.tag = tag; this.children = []; this.style = { setProperty() {} }; this.className = ''; this.title = ''; this.nodeValue = ''; this.parent = null; } appendChild(c) { this.children.push(c); c.parent = this; return c; } append(...cs) { cs.forEach((c) => this.appendChild(c)); } get firstChild() { return this.children[0]; } remove() {} set textContent(v) { this._t = v; } get textContent() { return this._t; } }
const doc = { head: new El('head'), body: new El('body'), createElement: (t) => new El(t), createTextNode: (v) => { const n = new El('#text'); n.nodeValue = v; return n; }, getElementById: () => null };
const listeners = []; let rafCb = null;
Object.assign(globalThis, { addEventListener: (t, f) => listeners.push([t, f]), removeEventListener() {}, innerWidth: 1280, innerHeight: 800, sessionStorage: { getItem: () => '0', setItem() {} }, requestAnimationFrame: (f) => { rafCb = f; return 1; }, cancelAnimationFrame() {} });
const { FIELDS, BY, labelOf, KEYS_LINE, KEYS_ROWS } = await import('./overlay-fields.js');
const mkOrb = () => ({ stats: () => ({ t: 20, tokens: 34000, dots: 100, cap: 300, queued: 2, grainMs: 0.3, scale: 1, omega: 1.9, tip: [1, 0, 0], axis: [0, 1, 0], layers: { core: 0.5, mantle: 0.3, crust: 0.2 } }), chainOmega: { swirl: 1.9, tip: 2.2 }, armOmegas: () => [1, 1.2, 1.4, 1.6, 1.8, 2], layerTok: () => ({ core: 17000, mantle: 10000, crust: 7000 }), bandState: () => ({ rate: 800, om: [3, 1, 0.5], end: 22 }), liqDbg: () => ({}),
  shState: () => ({ E: 0.0123, aspect: 1.02, nan: 0, moving: true, mx: 0.18, mn: -0.05, am: [0, 1, 0], law: { L: 12, GM: 11, NU: 1, wave: 0 } }), pulses: () => [{ d: [0, 1, 0], t0: 19, A: 0.1, kind: 1 }] });
const { mountOverlay, COST_BUDGET_MS } = await import('./overlay.js');
const { makeGuard, onOrbRestore } = await import('./frameguard.js');
const { WaveEngine } = await import('./waves.js'); const { assemble } = await import('./debugstate.js');
const p95 = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * 0.95)]; };
// realistic fixture: a real WaveEngine with traffic, a stub orb with the full stats / skin / pulses contract (the one overlay.test.mjs uses)
const mkE = () => { const E = new WaveEngine(); for (let i = 0; i < 40; i++) { E.push(i % 3 ? 'R' : 'W', E.t, 300 + 200 * i, 1 + (i % 4)); E.advance(1 / 20); } return E; };
const mkSrc = (E, orb = mkOrb()) => () => ({ orb, E, P: {}, fps: 60, simMs: 0.4, paused: false, replay: { name: 'cc_04' }, wall: 1e9 });
const mount = (search, getSrc, extra = {}) => mountOverlay({ doc, host: doc.body, search, getSrc, ...extra });

test('6 overlay update cost: p95 over 300 updates <= 1 ms at tiers 1, 2 and 3 (real assemble + layout, fake DOM)', () => {
  for (const tier of [1, 2, 3]) {
    const E = mkE(), o = mount('?dbg=0', mkSrc(E)); o.setTier(tier); for (let i = 0; i < 20; i++) o.update(1e6 + i);   // warm-up (JIT), not measured
    const cost = []; for (let i = 0; i < 300; i++) { const t0 = performance.now(); o.update(2e6 + i * 100); cost.push(performance.now() - t0); }
    const q = p95(cost); console.log(`  tier ${tier}: p95 ${q.toFixed(3)} ms, max ${Math.max(...cost).toFixed(3)} ms, overlay rate ${o.rate} Hz`);
    assert.ok(q <= COST_BUDGET_MS, `tier ${tier} p95 ${q.toFixed(3)} ms > ${COST_BUDGET_MS} ms`); assert.ok(o.rate > 0);
  }
});
test('6 halving engages while the measured p95 is over budget and recovers once it is under (injected clock, real tiers)', () => {
  const E = mkE(); let now = 0, cost = 3; const get = mkSrc(E);
  const o = mount('?dbg=3&dbgrate=10', () => { now += cost; return get(); }, { now: () => now }), step = (n) => { for (let i = 0; i < n; i++) o.update(1e6 + i); };
  assert.equal(o.rate, 10); step(31); assert.equal(o.rate, 5, 'engaged: 10 -> 5 Hz'); step(31); assert.equal(o.rate, 2.5); step(31); assert.equal(o.rate, 2, 'floor 2 Hz'); step(62); assert.equal(o.rate, 2);
  cost = 0.05; step(31); assert.ok(o.rate > 2, 'recovering'); step(200); assert.equal(o.rate, 10, 'back at the base rate'); assert.ok(o.overlayMs < COST_BUDGET_MS);
});

// ---- #7a an exception from debugState / assemble: the overlay turns itself off with a note, the page's own loop is untouched
test('7 an exception thrown from debugState disables the overlay, shows a note, and the page frame loop keeps running', () => {
  const E = mkE(), orb = mkOrb(); let boom = false; orb.debugState = () => { if (boom) throw new Error('debugState exploded'); return assemble({ orb, E, tier: 2 }); };   // __ours is unset: the overlay trusts the orb's own debugState
  globalThis.window = undefined; delete globalThis.window; const errs = []; const ce = console.error; console.error = (...a) => errs.push(a.map(String).join(' '));
  try {
    const o = mount('?dbg=2&dbgrate=60', mkSrc(E, orb), { collect: false }); assert.equal(o.dead, false); assert.ok(rafCb, 'loop scheduled');
    let pageFrames = 0; const guard = makeGuard({ log() {} }), pageFrame = () => { pageFrames++; E.advance(1 / 60); };   // the page's loop: runs the frame guard, then drives the overlay's raf callback
    const tick = (t) => { guard.run(pageFrame); const f = rafCb; rafCb = null; if (f) f(t); };
    for (let i = 0; i < 5; i++) tick(1000 + i * 20); assert.equal(o.dead, false, 'healthy while debugState works: ' + errs.join(' / ').slice(0, 300)); boom = true;
    for (let i = 0; i < 60; i++) tick(2000 + i * 20);
    assert.equal(o.dead, true, 'overlay disabled itself'); assert.equal(pageFrames, 65, 'the page kept running every frame'); assert.equal(guard.errors, 0); assert.equal(rafCb, null, 'overlay stopped re-arming its frame');
    assert.ok(errs.some((m) => /disabled after error/.test(m)), 'logged once'); const note = doc.body.children.find((c) => c.id === 'dbgnote'); assert.ok(note, 'a note is shown'); assert.match(note.textContent, /debug overlay off: debugState exploded/);
  } finally { console.error = ce; }
});
test('7 an exception thrown from assemble (bad source) is contained the same way', () => {
  const E = mkE(); const ce = console.error; console.error = () => {}; try {
    const o = mount('?dbg=3&dbgrate=60', () => ({ orb: null, get E() { throw new Error('assemble input exploded'); }, P: {} }), { collect: false }); let f = rafCb; assert.ok(f); rafCb = null; f(1000);
    assert.equal(o.dead, true); assert.ok(doc.body.children.some((c) => c.id === 'dbgnote' && /assemble input exploded/.test(c.textContent))); void E;
  } finally { console.error = ce; }
});

// ---- #7b context loss / restore: the page re-applies its settings
test('7 context loss then restore: the page re-applies setTraffic(trafficOf()), set(P), reset() on the orb-restored event; a throwing orb is contained', () => {
  const src = fs.readFileSync(new URL('./dash.js', import.meta.url), 'utf8'); assert.match(src, /onOrbRestore\(window, reapplyOrb/); assert.match(src, /const reapplyOrb = \(\) => \{[^}]*orb\.setTraffic\(trafficOf\(\), true\); orb\.set\(P\); orb\.reset\(\)/, 'dash.js replays the startup calls');
  const calls = [], orb = { setTraffic: (t, r) => calls.push(['setTraffic', t.pattern, r]), set: (P) => calls.push(['set', P.id]), reset: () => calls.push(['reset']) }, P = { id: 'P1', pattern: 'steady' }, trafficOf = () => ({ pattern: P.pattern });
  const reapply = () => { orb.setTraffic(trafficOf(), true); orb.set(P); orb.reset(); };
  const ls = {}, win = { addEventListener: (t, f) => (ls[t] = f), removeEventListener: (t) => delete ls[t] }, notes = []; const off = onOrbRestore(win, reapply, (m) => notes.push(m));
  assert.equal(typeof ls['orb-restored'], 'function');   // context lost: nothing to do until the restore event
  P.pattern = 'burst'; P.id = 'P2';   // the user changed a setting while the context was gone: the CURRENT settings must be applied
  ls['orb-restored']({}); assert.deepEqual(calls, [['setTraffic', 'burst', true], ['set', 'P2'], ['reset']]); assert.deepEqual(notes, ['GPU reset: settings re-applied']);
  orb.set = () => { throw new Error('orb gone'); }; ls['orb-restored']({}); assert.match(notes[1], /re-apply failed \(orb gone\)/); off(); assert.equal(ls['orb-restored'], undefined); assert.equal(typeof onOrbRestore(null, reapply), 'function', 'no target: no-op');
});
