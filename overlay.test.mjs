// node --test lab11/overlay.test.mjs : proof-1202 c1 DEPTH lens: labels defined, units, keys on every tier, same names across tiers, width caps, P at every tier + PAUSED badge, resume continuity, help tier, per-cause event ids. Fake DOM, no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
class El { constructor(tag) { this.tag = tag; this.children = []; this.style = { setProperty() {} }; this.className = ''; this.title = ''; this.nodeValue = ''; this.parent = null; } appendChild(c) { this.children.push(c); c.parent = this; return c; } append(...cs) { cs.forEach((c) => this.appendChild(c)); } get firstChild() { return this.children[0]; } remove() {} set textContent(v) { this._t = v; } get textContent() { return this._t; } }
const doc = { head: new El('head'), body: new El('body'), createElement: (t) => new El(t), createTextNode: (v) => { const n = new El('#text'); n.nodeValue = v; return n; }, getElementById: () => null };
const listeners = []; let rafCb = null;
Object.assign(globalThis, { addEventListener: (t, f) => listeners.push([t, f]), removeEventListener() {}, innerWidth: 1280, innerHeight: 800, sessionStorage: { getItem: () => '0', setItem() {} }, requestAnimationFrame: (f) => { rafCb = f; return 1; }, cancelAnimationFrame() {} });
const { mountOverlay } = await import('./overlay.js');
const { FIELDS, BY, labelOf, KEYS_LINE, KEYS_ROWS } = await import('./overlay-fields.js');
const { assemble, explain } = await import('./debugstate.js');
const key = (k, extra = {}) => listeners.filter(([t]) => t === 'keydown').forEach(([, f]) => f({ key: k, target: { tagName: 'BODY' }, preventDefault() {}, ...extra }));
const mkOrb = () => ({ stats: () => ({ t: 20, tokens: 34000, dots: 100, cap: 300, queued: 2, grainMs: 0.3, scale: 1, omega: 1.9, tip: [1, 0, 0], axis: [0, 1, 0], layers: { core: 0.5, mantle: 0.3, crust: 0.2 } }), chainOmega: { swirl: 1.9, tip: 2.2 }, armOmegas: () => [1, 1.2, 1.4, 1.6, 1.8, 2], layerTok: () => ({ core: 17000, mantle: 10000, crust: 7000 }), bandState: () => ({ rate: 800, om: [3, 1, 0.5], end: 22 }), liqDbg: () => ({}),
  shState: () => ({ E: 0.0123, aspect: 1.02, nan: 0, moving: true, mx: 0.18, mn: -0.05, am: [0, 1, 0], law: { L: 12, GM: 11, NU: 1, wave: 0 } }), pulses: () => [{ d: [0, 1, 0], t0: 19, A: 0.1, kind: 1 }] });
const mk = (extra = {}) => { const st = { t: 20, paused: false }, E = { get t() { return st.t; }, events: [{ kind: 'R', ta: 12, tok: 300, dur: 0.5 }, { kind: 'W', ta: 18.5, tok: 8000, dur: 4 }] }; let calls = 0;
  const o = mountOverlay({ doc, host: doc.body, search: '?dbg=0', getSrc: () => ({ orb: extra.orb || mkOrb(), E, P: {}, fps: 60, simMs: 0.4, paused: st.paused, replay: { name: 'cc_04' }, wall: 1e9 }), setPaused: () => { st.paused = !st.paused; calls++; }, noTrace: extra.noTrace });
  return { o, st, E, calls: () => calls }; };
const rows = (root, k) => root.children.find((c) => c.className.includes('st ' + k)).children.map((l) => l.firstChild.nodeValue);
const dump = (h, tier, help = false) => { h.o.setTier(tier); if (help) key('h'); h.o.update(1e6); const root = [...doc.body.children].reverse().find((c) => c.id === 'dbg'); return { s: rows(root, 's'), l: rows(root, 'l'), r: rows(root, 'r'), root }; };
const textOf = (d) => [...d.s, ...d.l, ...d.r].filter((x) => x);

test('1/3 every registry field has a label, a unit or unitless reason, and a gloss (the full walk is overlay-fields.test.mjs)', () => { for (const f of FIELDS) { assert.ok(f.unit || f.unitless, f.key); assert.ok(f.gloss.length > 3, f.key); } for (const t of ['swirl', 'tipR', 'SH', 'lawL', 'layerCrust', 'layerMantle', 'layerCore', 'asp', 'nan']) assert.ok(BY[t], 'field ' + t); assert.match(BY.swirl.more, /omega/); });
test('2 units on every number: ring, ctx, E, asp, nan, queue, windows', () => {
  globalThis.innerHeight = 4000; const h = mk(), all = [...Object.values(dump(h, 1)), ...Object.values(dump(h, 2)), ...Object.values(dump(h, 3))].flat().filter((x) => typeof x === 'string').join('\n');
  for (const re of [/rings \d+ pulses/, /ctx -/, /E [-\d.]+ rel/, /asp [-\d.]+ ratio/, /nan \d+ cells/, /queue \d+ ev/, /windows \d+ done +each \d+ s/, /swirl [-+\d.]+ rad\/s/]) assert.match(all, re, String(re)); globalThis.innerHeight = 800; });
test('6 keys line printed in every tier; chip title lists the keys', () => {
  const h = mk(); for (const tier of [1, 2, 3]) { const d = dump(h, tier); for (const r of KEYS_ROWS) assert.ok(textOf(d).includes(r), 'keys in tier ' + tier); assert.match(KEYS_LINE, /F3\/F7 next.*back.*H help.*P pause.*C copy.*L log.*K chain.*Esc close/); } });
// the Glance (12-03) drops the input-rate line: it keeps now, ctx, swirl, rings, surface
test('7 same names across tiers: tier 2 and 3 carry tier 1 names (swirl, rings, surface, now, ctx, in); tier 3 has the agent column', () => {
  const h = mk(), t1 = dump(h, 1), t2 = dump(h, 2), t3 = dump(h, 3), has = (d, w) => textOf(d).some((x) => x.trim().startsWith(w) || x.includes(' ' + w + ' ') || x.includes('| ' + w));
  for (const w of ['swirl', 'rings', 'surface', 'now', 'ctx', 'in ']) { if (w !== 'in ') assert.ok(has(t1, w.trim()), 'tier1 ' + w); assert.ok(has(t2, w.trim()), 'tier2 ' + w); } for (const w of ['now', 'ctx', 'in ']) assert.ok(has(t3, w.trim()), 'tier3 agent column ' + w); assert.ok(!textOf(t2).some((x) => x.startsWith('omega ')), 'no omega/swirl rename'); });
test('8 each stack <= 36 % wide at every tier; strip is not full width; row caps keep stacks off the centre', () => {
  const h = mk(); for (const tier of [1, 2, 3]) { const d = dump(h, tier); for (const k of ['s', 'l', 'r']) { const mw = +d.root.children.find((c) => c.className.includes('st ' + k)).style.maxWidth.replace('%', ''); assert.ok(mw > 0 && mw <= 36, `tier ${tier} stack ${k} max-width ${mw}%`); } }
  const css = doc.head.children[0].textContent; assert.match(css, /\.st\.s\{left:6px;max-width:36%\}/); assert.doesNotMatch(css, /max-width:none/); assert.match(css, /max-width:36%/);
  for (const k of ['l', 'r']) { const mw = +[...doc.body.children].reverse().find((c) => c.id === 'dbg').children.find((c) => c.className.includes('st ' + k)).style.maxWidth.replace('%', ''); assert.ok(mw <= 36, k + ' ' + mw); } });
test('10 P works at every tier, PAUSED badge at every tier, resume is continuous', () => {
  for (const tier of [1, 2, 3]) { const h = mk(); h.o.setTier(tier); key('p'); assert.equal(h.calls(), 1, 'P at tier ' + tier); assert.equal(h.st.paused, true); const d = dump(h, tier); assert.ok(textOf(d).some((x) => /PAUSED/.test(x)), 'PAUSED badge tier ' + tier); const t0 = h.o.snapshot().t; h.o.update(2e6); assert.equal(h.o.snapshot().t, t0, 'frozen while paused'); key('p'); assert.equal(h.st.paused, false); st: { h.st.t += 1 / 60; } h.o.update(3e6); assert.ok(Math.abs(h.o.snapshot().t - t0) <= 1 / 60 + 1e-9, 'resume within one step'); assert.ok(!textOf(dump(h, tier)).some((x) => /PAUSED/.test(x))); } });
test('1 help tier (H or ?) is 4 pages (Tiles & traces, Orb physics, Signals, Keys) with keys + glossary on every tier; the 4th H closes it', () => {
  for (const tier of [1, 2, 3]) { const h = mk(); let d = dump(h, tier, true), all = []; for (const [i, nm] of ['Tiles & traces', 'Orb physics', 'Signals', 'Keys'].entries()) { const t = textOf(d).join('\n'); assert.match(t, new RegExp(`HELP ${i + 1}/4: ${nm}`)); all.push(t); if (i < 3) { key('h'); h.o.update(2e6 + i); d = dump(h, tier); } }
    const txt = all.join('\n'); assert.match(all[3], /F3\/F7 next · ⇧F3 back · H help · P pause\nC copy · L log · T traces · K chain · Esc close/); assert.match(all[0], /(^|\n)READ /); for (const k of ['tipR', 'SH', 'law L', 'crust', 'asp', 'nan', 'swirl']) assert.match(txt, new RegExp('(^|\\n)' + k + ' '));
    key('?'); h.o.update(4e6); const dd = dump(h, tier); if (tier === 1) { assert.equal(dd.root.children.find((c) => c.className.includes('st s')).style.display, ''); assert.equal(dd.root.children.find((c) => c.className.includes('st l')).style.display, 'none', 'closed after the last page'); } else assert.doesNotMatch(textOf(dd).join('\n'), /HELP \d\/4/, 'closed after the last page'); } });
test('4 each cause row names the event that drove it (not recent[0]); ring row = the ring event; null ids sort last', () => {
  const E = { t: 20, events: [{ kind: 'W', ta: 15, tok: 9000, dur: 6 }, { kind: 'R', ta: 19.9, tok: 50, dur: 0.5 }] }, o = mkOrb(); o.pulses = () => []; const s = assemble({ orb: o, E, tier: 2 }), by = Object.fromEntries(s.causes.map((c) => [c.id, c]));
  const big = s.agent.recent.find((r) => r.tokens === 9000), small = s.agent.recent.find((r) => r.tokens === 50);
  assert.equal(by.swirl.lastEventId, big.id); assert.equal(by.tip.lastEventId, big.id); assert.equal(by.dots.lastEventId, small.id); assert.equal(by.rings.lastEventId, null, 'c2 Codex #5: no ring bank state -> no ring count and no guessed ring event'); assert.equal(s.surface.rings.n, null); assert.equal(by.dots.heur, true, 'dots row is labelled heuristic'); assert.equal(by.swirl.heur, false); assert.equal(by.swirl.share, 1); assert.equal(by.rings.mag, null); assert(/paddle/.test(by.rings.law), 'ring law text = the v2 tip-contact paddle'); assert.equal(by.color.lastEventId, null);
  const ids = s.causes.map((c) => c.lastEventId != null); assert.deepEqual(ids, [...ids].sort((a, b) => b - a), 'driven rows first'); });

test('10 a missing trace prints "no trace: <name>" in the glance strip and every tier', () => {
  const h = mk({ noTrace: () => 'no trace: nope (HTTP 404)' }); for (const tier of [1, 2, 3]) { const d = dump(h, tier); assert.ok(textOf(d).some((x) => x.startsWith('no trace: nope')), 'tier ' + tier); assert.equal(labelOf('no trace: nope'), 'noTrace'); }
  const ok = mk({ noTrace: () => null }); assert.ok(!textOf(dump(ok, 1)).some((x) => /no trace/.test(x))); });
test('7 tabs: first F3 opens the clean Glance, cycle Glance/Details/Why/Help/closed, tab bar highlight + n/4, arrows, click, layout', async () => {
  const F = await import('./overlay-fields.js'); globalThis.innerHeight = 800;
  const h = mk(); h.o.setTier(0); assert.equal(h.o.view, -1);
  const on = () => h.o.tabs.items.map((t, i) => (t.className.includes('on') ? i : -1)).filter((i) => i >= 0);
  assert.equal(h.o.tabs.el.style.display, 'none', 'no bar while closed');
  key('F3'); assert.equal(h.o.tier, 1, 'first press = Glance (design pass 12-03: never the dense dump first)'); assert.deepEqual(on(), [0]); assert.equal(h.o.tabs.count.firstChild ? h.o.tabs.count.firstChild.nodeValue : h.o.tabs.count._t, '1/4'); assert.notEqual(h.o.tabs.el.style.display, 'none');
  assert.deepEqual(h.o.tabs.items.map((t) => t._t), ['Glance', 'Details', 'Why', 'Help']);
  key('F3'); assert.equal(h.o.view, 1); assert.equal(h.o.tier, 2); assert.deepEqual(on(), [1]);
  key('F3'); assert.equal(h.o.view, 2); assert.equal(h.o.tier, 3); assert.deepEqual(on(), [2]);
  key('F3'); assert.equal(h.o.view, 3); assert.deepEqual(on(), [3]);
  key('F3'); assert.equal(h.o.tier, 0, 'then closed');
  key('F7'); assert.equal(h.o.view, 0); key('F3', { shiftKey: true }); assert.equal(h.o.tier, 0, 'shift+F3 from Glance closes');
  key('F7'); key('ArrowRight'); assert.equal(h.o.view, 1); key('ArrowRight'); key('ArrowRight'); assert.equal(h.o.view, 3); key('ArrowRight'); assert.equal(h.o.view, 0, 'arrow wraps'); key('ArrowLeft'); assert.equal(h.o.view, 3);
  h.o.tabs.items[1].onclick(); assert.equal(h.o.view, 1, 'tab click'); assert.equal(h.o.tier, 2);
  key('Escape'); assert.equal(h.o.tier, 0); key('ArrowRight'); assert.equal(h.o.tier, 0, 'arrows inert when closed');
  const chip = [...doc.body.children].reverse().find((c) => c.id === 'dbgchip'); assert.equal(chip._t, 'F3 · details (4 views)'); chip.onclick(); assert.equal(h.o.view, 0, 'closed hint opens the Glance');
  for (const [w, hh] of [[1280, 800], [1440, 900], [1920, 1080]]) { const B = F.tabBarBox(w); assert.ok(B.right <= w * 0.36 + 6 + 1 && B.bottom <= F.TAB_H, 'bar off the centre'); for (const [tier, help] of [[1, false], [2, false], [3, false], [2, true]]) { const L = F.layoutOf(w, hh, tier, help, {}, 6 + F.TAB_H); for (const k of ['s', 'l', 'r']) if (L.box[k]) { assert.ok(L.box[k].top >= B.bottom && L.box[k].bottom <= hh, `${w} ${tier}${help} ${k} below the bar, inside`); if (k !== 'r') assert.ok(!F.overlaps(L.box[k], B)); } } }
});
