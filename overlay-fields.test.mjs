// node --test lab11/overlay-fields.test.mjs : proof-1202 c2 DEPTH (structural). Walks the field registry (overlay-fields.js): every number the overlay prints at tiers 1-3 comes from a registry field with a unit (or an explicit "unitless: why") and a gloss;
// no orphan labels; one name and one precision per field in every tier; help lists every field; tier 3 has rings and surface; causal rows print the driving event (id, tokens, age) and the id is findable in the recent list; tier 1 and help never overlap (computed rects at 3 viewports).
import test from 'node:test';
import assert from 'node:assert/strict';
class El { constructor(tag) { this.tag = tag; this.children = []; this.style = { setProperty() {} }; this.className = ''; this.title = ''; this.nodeValue = ''; } appendChild(c) { this.children.push(c); return c; } append(...cs) { cs.forEach((c) => this.appendChild(c)); } get firstChild() { return this.children[0]; } remove() {} set textContent(v) { this._t = v; } get textContent() { return this._t; } }
const doc = { head: new El('head'), body: new El('body'), createElement: (t) => new El(t), createTextNode: (v) => { const n = new El('#text'); n.nodeValue = v; return n; }, getElementById: () => null };
const listeners = [];
Object.assign(globalThis, { addEventListener: (t, f) => listeners.push([t, f]), removeEventListener() {}, innerWidth: 1280, innerHeight: 800, sessionStorage: { getItem: () => '0', setItem() {} }, requestAnimationFrame: () => 1, cancelAnimationFrame() {} });
const { mountOverlay } = await import('./overlay.js');
const F = await import('./overlay-fields.js');
const { assemble } = await import('./debugstate.js');
const key = (k) => listeners.filter(([t]) => t === 'keydown').forEach(([, f]) => f({ key: k, target: { tagName: 'BODY' }, preventDefault() {} }));
const mkOrb = () => ({ stats: () => ({ t: 20, tokens: 34000, dots: 100, cap: 300, queued: 2, grainMs: 0.3, scale: 1, omega: 1.9, tip: [1, 0, 0], axis: [0, 1, 0], layers: { core: 0.5, mantle: 0.3, crust: 0.2 } }), chainOmega: { swirl: 1.9, tip: 2.2 }, armOmegas: () => [1, 1.2, 1.4, 1.6, 1.8, 2], layerTok: () => ({ core: 17000, mantle: 10000, crust: 7000 }), bandState: () => ({ rate: 800, om: [3, 1, 0.5], end: 22 }), liqDbg: () => ({}), epiState: () => ({ x: 0.2, vt: 1.5, vr: 0.4, ratio: 1.3, tipV: 0.8, tipR: 1.1 }),
  shState: () => ({ E: 0.0123, aspect: 1.02, nan: 0, moving: true, mx: 0.18, mn: -0.05, am: [0, 1, 0], law: { L: 12, GM: 11, NU: 1, wave: 0 } }), pulses: () => [{ d: [0, 1, 0], t0: 19, A: 0.1, kind: 1 }] });
const st = { t: 20, paused: false }, E = { get t() { return st.t; }, terms: () => [0, 1, 2, 3, 4, 5].map((i) => ({ i, band: 'core', base: 1, wr: 1, ww: 1, amp: 0, dR: [i === 5 ? 0.6 : 0, 0], dW: [i === 5 ? 0.2 : 0, 0], wAct: 0.3 + i, w: 0.3 + i, epi: { m: 1 + i / 10 } })), xy: (q) => [q.dR[0], q.dW[0]], memName: (i) => ['session', '1 h', '10 min', '2 min', '30 s', '5 s'][i], memOf: (i) => [Infinity, 3600, 600, 120, 30, 5][i], events: [{ kind: 'R', ta: 12, tok: 300, dur: 0.5 }, { kind: 'W', ta: 18.5, tok: 8000, dur: 4 }, { kind: 'W', ta: 19.5, tok: 9000, dur: 3 }] };
const geom = { arms: [0, 1, 2, 3, 4, 5].map((i) => ({ i, k: 1, len: 1 + i / 10, w: 1 + i / 5, wArm: 1, tiltDeg: 3, m: 1 })) };
const h = mountOverlay({ doc, host: doc.body, search: '?dbg=0', collect: false, getSrc: () => ({ orb: mkOrb(), E, P: {}, geom, fps: 60, simMs: 0.4, paused: st.paused, replay: { name: 'cc_04' }, wall: 1e9 }), setPaused() {} });
const rowsOf = (root, k) => root.children.find((c) => c.className.includes('st ' + k)).children.filter((l) => l.style.display !== 'none').map((l) => ({ t: l.firstChild.nodeValue, c: l.className, title: l.title })).filter((x) => x.t && !/ sp$/.test(x.c) || x.t);
const rootOf = () => [...doc.body.children].reverse().find((c) => c.id === 'dbg');
const snap = (root) => ({ s: rowsOf(root, 's'), l: rowsOf(root, 'l'), r: rowsOf(root, 'r'), shown: ['s', 'l', 'r'].filter((k) => root.children.find((c) => c.className.includes('st ' + k)).style.display !== 'none') });
// help = true: open the help and walk ALL its pages (H cycles), concatenating the rows; pages(): rows per page
let pageRows = [];
const render = (tier, help = false) => { F.setRecording(true); h.setTier(tier); { h.update(1e6); const on = JSON.stringify(rootOf().children.map((c) => c.children.map((l) => l.firstChild && l.firstChild.nodeValue))).includes('HELP 1/'); if (on !== !!help) key('h'); } h.update(1e6); let out = snap(rootOf()); out.used = F.used.slice(); pageRows = [];
  if (help) { pageRows.push(out); for (let i = 1; i < F.HELP_PAGES.length; i++) { key('h'); h.update(1e6); const x = snap(rootOf()); pageRows.push(x); for (const k of ['l', 'r']) out[k] = out[k].concat(x[k]); } key('h'); } return out; };
const lines = (d) => d.shown.flatMap((k) => d[k]).filter((x) => x.t.trim());
const HC = F.colChars(1280, 9.5, 0.34, 0);   // help chars per row at 1280 wide (help uses 9.5 px)
globalThis.innerHeight = 4000;   // no row dropping while walking

test('registry: every row has a label or key, a unit or an explicit unitless reason, one plain gloss; keys unique; src resolves in debugState', () => {
  const keys = new Set(); const full = assemble({ orb: mkOrb(), E, geom, tier: 3, fps: 60, simMs: 0.4, tracker: { cur: { effort: 1, focus: 2, motion: 3, spread: 4, looping: 0.1, dwelling: 0.2, windows: 6, noiseP: 0.4 }, hist: {} } });
  const walk = (o, path) => path.split('.').reduce((a, p) => { if (a == null) return a; const q = p.replace('[]', ''); const v = a[q]; if (p.endsWith('[]')) return Array.isArray(v) && v.length ? v[0] : (Array.isArray(v) ? {} : undefined); return v; }, o);
  for (const f of F.FIELDS) { assert.ok(!keys.has(f.key), 'dup ' + f.key); keys.add(f.key); assert.ok(f.label || f.key, f.key); assert.ok(f.unit || (f.unitless && f.unitless.length > 5), f.key + ': unit or unitless reason'); assert.ok(f.gloss.length >= 12 && f.gloss.length <= 90, f.key + ' gloss length ' + f.gloss.length); assert.ok(f.tiers.length >= 1);
    if (f.src) { const v = walk(full, f.src); assert.notEqual(v, undefined, f.key + ' src ' + f.src + ' not in debugState'); } }
  assert.ok(F.FIELDS.length >= 90); });
test('registry walk: every digit on screen (tiers 1-3) is inside a registry fragment; fragments carry a unit or are unitless; every label is a registry label', () => {
  const bad = [], verd = [];
  for (const tier of [1, 2, 3]) { verd.length = 0; const d = render(tier), frags = d.used.map((u) => u.text).sort((a, b) => b.length - a.length);
    for (const u of d.used) { const f = F.BY[u.key]; assert.ok(f, u.key); if (u.num != null && u.num !== '-' && !(u.key === 'causeMag' || u.key === 'causeDrv')) assert.ok(u.unit || f.unitless, `tier ${tier} ${u.key} printed without a unit`); if ((u.key === 'causeMag' || u.key === 'causeDrv') && u.num != null) assert.ok(u.unit || u.num === '-', 'dynamic unit supplied for ' + u.key); }
    for (const x of lines(d)) { if (/MOVING because/.test(x.title)) { verd.push(x.t); continue; } let t = x.t; for (const fr of frags) t = t.split(fr).join('§'); t = t.replace(/\(p95/, '('); if (/\d/.test(t.replace(/\[[So.]+\]/g, ''))) bad.push(`tier ${tier}: "${x.t}" -> "${t}"`); }
    if (verd.length) { const vs = verd.join(' ').replace(/\d[\d.]*(%| tok| s\b| rad\/s| R\b| rel| ring)/g, '§'); if (/\d/.test(vs)) bad.push('verdict number without a unit: ' + vs); } }
  assert.deepEqual(bad, []); });
test('no orphan labels: every row leads with a registry label/lead, or is a table/verdict row with a hover key', () => {
  const orphans = [];
  for (const tier of [1, 2, 3]) for (const x of lines(render(tier))) { const t = x.t.trim(); if (!t || /^\[|^[A-Z /]+$/.test(t) && F.labelOf(t) === null && /^(AGENT|ORB|HELP)/.test(t)) continue; if (F.labelOf(t)) continue; if (x.title) continue; orphans.push(`tier ${tier}: ${t}`); }
  assert.deepEqual(orphans, []); });
test('names and precision are identical in every tier: a field prints the registry label and exactly d decimals (or its format) wherever it appears', () => {
  const seen = {}; for (const tier of [1, 2, 3]) for (const u of render(tier).used) { if (u.num == null || u.num.trim() === '-') continue; u.num = u.num.trim(); const f = F.BY[u.key]; (seen[u.key] ||= new Set()).add(tier);
    if (u.label) assert.equal(u.label, f.label, u.key); if (!f.fmt || f.fmt === 'mag' || f.fmt === 'sig') { const dec = (u.num.split('.')[1] || '').length; if (f.fmt === 'sig' && Math.abs(+u.num) >= 10) assert.equal(dec, 0); else if (f.fmt === 'mag' && Math.abs(+u.num) >= 100) assert.equal(dec, 0); else assert.equal(dec, f.d, `${u.key} "${u.num}" precision`); } }
  for (const k of ['swirl', 'rings', 'fps', 'nowTok', 'inRate1']) assert.ok(seen[k].size >= 2, k + ' in more than one tier'); assert.ok(seen.swirl.has(1) && seen.swirl.has(2) && seen.swirl.has(3), 'swirl in tiers 1, 2 and 3'); });
test('tier 3 includes rings, surface and swirl; tier 1 status/surface/swirl agree with tier 2', () => {
  const t3 = lines(render(3)).map((x) => x.t).join('\n'); assert.match(t3, /rings \d+ pulses/); assert.match(t3, /surface (moving|still)/); assert.match(t3, /swirl [+-]\d\.\d\d rad\/s/);
  const t1 = lines(render(1)).map((x) => x.t).join('\n'), t2 = lines(render(2)).map((x) => x.t).join('\n'); const sw = t1.match(/swirl ([+-]\d\.\d\d) rad\/s \| rings 1 pulses \| surface moving/); assert.ok(sw, t1); assert.ok(t2.includes('swirl ' + sw[1] + ' rad/s')); assert.match(t2, /surface moving/); assert.match(t1, /REPLAY/); assert.match(t3, /REPLAY/); });
test('help tier lists EVERY registry field (label or key + gloss), incl. omega via swirl, status words, gpu/render, len, u, budget, axis, law, rings, surface', () => {
  const txt = []; for (const tier of [1, 2, 3]) { const d = render(tier, true); txt.push(lines(d).map((x) => x.t).join('\n')); }
  for (const t of txt) { assert.doesNotMatch(t, /enlarge the window/, 'fits at 1280 x 4000'); for (const f of F.FIELDS.filter((x) => !x.nohelp)) for (const ln of F.helpLine(f, HC)) assert.ok(t.includes(ln), 'help missing ' + f.key + ': ' + ln); }
  const all = txt[0]; for (const w of ['REPLAY', 'DEMO', 'NC', 'gpu', 'render', 'len', 'budget', 'axis', 'law L', 'rings', 'surface', 'swirl', 'F3/F7 next']) assert.ok(all.includes(w), w); assert.match(F.BY.swirl.more, /omega/); });
test('keys row in EVERY tier lists all keys', () => {
  for (const tier of [1, 2, 3]) { const t = lines(render(tier)).map((x) => x.t).join('\n'); for (const k of ['F3/F7 next', '⇧F3 back', 'H help', 'P pause', 'C copy', 'L log', 'Esc close']) assert.ok(t.includes(k), `tier ${tier} keys: ${k}`); } for (const k of ['F3/F7', '⇧F3', 'H', 'P', 'C', 'L', 'Esc']) assert.ok(F.KEYS_LINE.includes(k)); });
test('causal rows print the driving event (id, kind, tokens, age) and the id is highlighted in the recent list', () => {
  const t3 = render(3), all = lines(t3).map((x) => x.t); const by = all.filter((x) => /^\s+by [RW]#e\d+ /.test(x)); assert.ok(by.length >= 1, 'a by-row'); const m = by[0].match(/by ([RW])#(e\d+) ([\d.]+k?) tok ([\d.]+) s ago/); assert.ok(m, by[0]);
  const hl = lines(t3).filter((x) => x.c.includes('hl')); assert.ok(hl.some((x) => x.t.includes('#' + m[2] + ' ')), 'driving id highlighted in recent: ' + m[2]); assert.ok(hl.every((x) => x.t.startsWith('>')));
  const t2 = render(2); assert.ok(lines(t2).some((x) => x.c.includes('hl') && x.t.includes('#' + m[2])), 'also in tier 2 recent'); });
test('tier-1 verdict never says "surface state not supplied" while the skin state exists (shState sampled at tier 1)', () => {
  const d = render(1), v = lines(d).map((x) => x.t).join(' '); assert.doesNotMatch(v, /surface state not supplied/); assert.match(v, /The orb is (moving|calm)/, 'the Glance (12-03) states the verdict in one plain sentence; the full MOVING because line is in Details and Why'); assert.match(lines(render(2)).map((x) => x.t).join(' '), /MOVING because/);
  const s = assemble({ orb: { ...mkOrb(), shState: () => ({ E: 0.01, moving: true, aspect: 1, nan: 0, mx: 0, mn: 0, am: [0, 1, 0], law: null }) }, E: { t: 100, events: [] }, tier: 1 }); assert.match(s.verdict, /surface still settling/); });
test('layout: tier 1 + help never overlap, rects stay in the viewport and off the centre, help fits at 1440x900, 1280x800, 1920x1080', () => {
  const sizes = [[1440, 900], [1280, 800], [1920, 1080]]; globalThis.innerHeight = 800;
  for (const [w, hh] of sizes) for (const tier of [1, 2, 3]) for (const help of [false, true]) { const rows = {}; if (help) { const ch = F.colChars(w, 9.5, 0.34, 0), n = Math.max(...F.HELP_PAGES.map((pg) => F.helpFields(pg.id).reduce((a, f) => a + F.helpLine(f, ch).length, 0))) + 8, per = Math.ceil(n / 2); rows.l = per; rows.r = per; }
    const L = F.layoutOf(w, hh, tier, help, rows), v = ['s', 'l', 'r'].filter((k) => L.box[k]);
    for (const a of v) { const b = L.box[a]; assert.ok(b.left >= 0 && b.right <= w && b.bottom <= hh, `${w}x${hh} t${tier} h${help} ${a} inside`); if (a === 'l' || a === 's') assert.ok(b.right <= w * 0.5 - w * 0.14 + 6 + 1, 'left stack off the centre'); if (a === 'r') assert.ok(b.left >= w * 0.5 + w * 0.14 - 6 - 1, 'right stack off the centre'); }
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) assert.ok(!F.overlaps(L.box[v[i]], L.box[v[j]]), `${w}x${hh} tier ${tier} help ${help}: ${v[i]} overlaps ${v[j]}`);
    if (tier === 1 && help) assert.ok(!L.vis.s && L.vis.l && L.vis.r, 'help replaces the strip'); if (help) assert.ok(rows.l <= L.helpRowsMax, `help fits ${w}x${hh}: ${rows.l} <= ${L.helpRowsMax}`); }
  // the overlay itself: tier 1 + help hides the strip stack
  h.setTier(1); key('h'); h.update(1e6); const root = [...doc.body.children].reverse().find((c) => c.id === 'dbg'); assert.equal(root.children.find((c) => c.className.includes('st s')).style.display, 'none'); for (let i = 0; i < F.HELP_PAGES.length; i++) key('h'); });

// ---- c4 Depth fixes: plain help, no cut words, no %%, definitions for every cause row, event ids on every row, widths from the real host width
const cellsOf = (f, chars) => { const L = F.helpLine(f, chars); return { name: L.map((x) => x.slice(0, 15).trim()).filter(Boolean).join(' '), unit: L.map((x) => x.slice(15, 27).trim()).filter(Boolean).join(' '), gloss: L.map((x) => x.slice(27).trim()).filter(Boolean).join(' ') }; };
test('help: human labels only (no raw registry keys), unit separated from the gloss, nothing cut mid-word at 66/74/98 chars', () => {
  for (const chars of [50, 66, 74, 98]) for (const f of F.FIELDS) { const c = cellsOf(f, chars); const nm = f.label === '<-' ? 'driver (<-)' : f.label || f.lead || f.key;
    assert.equal(c.name, nm, f.key + ' name'); assert.equal(c.gloss, f.gloss.replace(/\s+/g, ' '), f.key + ' gloss cut at ' + chars); if (f.unit) assert.equal(c.unit, f.unit, f.key + ' unit cut'); assert.ok(F.helpLine(f, chars).every((x) => x.length <= Math.max(chars, 44)), f.key + ' row too wide at ' + chars);
    if (f.key !== 'tipR') assert.doesNotMatch(c.name, /^[a-z]+[A-Z]/, 'raw key as label: ' + f.key); }
  const txt = lines(render(2, true)).map((x) => x.t).join('\n'); for (const k of ['causeMag', 'byShare', 'byAge', 'unit vect\n', 'calls/win[a-z]', 'tipOmega', 'lawGM']) assert.doesNotMatch(txt, new RegExp(k)); });
test('help glosses: omega, GM, NU, w are plain; signal units are explained, not opaque', () => {
  const txt = lines(render(2, true)).map((x) => x.t).join('\n').replace(/\n\s{20,}/g, ' ');
  assert.match(F.BY.swirl.gloss, /omega/); assert.match(txt, /omega/); assert.match(F.BY.lawGM.gloss, /damping/); assert.match(F.BY.lawNU.gloss, /viscous damping/); assert.match(F.BY.lawW.gloss + F.BY.lawW.unit, /rad\/s/);
  assert.match(F.BY.motion.gloss, /% change vs recent \(log ratio x100\)/); assert.match(F.BY.focus.gloss, /energy distance x1000/); for (const k of ['focus', 'motion', 'spread']) assert.doesNotMatch(F.BY[k].unit, /^x\d+( log)?$/, k + ' opaque unit'); });
test('every cause row id has a registry definition shown in help, and its hover resolves to it', () => {
  const ids = new Set(); for (const o of [mkOrb(), { ...mkOrb(), shState: () => null, pulses: () => [] }]) for (const ev of [E, { t: 20, events: [] }]) for (const c of assemble({ orb: o, E: ev, geom, tier: 3, fps: 60, simMs: 1 }).causes) ids.add(c.id);
  for (const id of ['swirl', 'tip', 'rings', 'swell', 'push', 'aspect', 'colour'.replace('colour', 'color'), 'dots', 'idle']) ids.add(id);
  const txt = lines(render(3, true)).map((x) => x.t).join('\n'); for (const id of ids) { const f = F.BY['c_' + id]; assert.ok(f, 'no definition for cause row ' + id); assert.ok(txt.includes('row: ' + id), 'help lacks row: ' + id); }
  const t3 = lines(render(3)); for (const id of ['swirl', 'rings', 'push', 'aspect', 'color']) { const r = t3.find((x) => x.t.startsWith(id + ' ')); if (r) assert.match(r.title, new RegExp('^' + id + ' row'), id + ' hover'); } });
test('tier 3: no "%%", no hard-cut driver text, every row with a magnitude names its event (id + tokens) or "no single event (sum of N)"', () => {
  const t3 = lines(render(3)).map((x) => x.t), txt = t3.join('\n'); assert.doesNotMatch(txt, /%%/); assert.doesNotMatch(txt, /<- 0 share/);
  const flat = txt.replace(/\s+/g, ' '); assert.ok(/<- low-order \(egg\) part of the SH state \(not one event\)/.test(flat), 'driver text intact: ' + JSON.stringify(t3.filter((x) => /rings|paddle|event that/.test(x))));
  const s = assemble({ orb: mkOrb(), E, geom, tier: 3, fps: 60, simMs: 1 }); for (const c of s.causes) { if (c.mag == null) continue; assert.ok(c.lastEventId || c.sumN != null, c.id + ' has neither an event nor a sum'); const i = t3.findIndex((x) => x.startsWith(c.id + ' ')); assert.ok(i >= 0, c.id + ' row'); let j = i + 1; while (j < t3.length && /^\s+[^ ]/.test(t3[j]) && !/^\s+by /.test(t3[j])) j++; assert.match(t3[j] || '', /^\s+by (([RW]#e\d+ [\d.]+k? tok)|no single event \(sum of \d+\)|no event yet)/, c.id + ' by-row: ' + t3[j]); }
  assert.ok(s.causes.filter((c) => c.id === 'rings' || c.id === 'push')[0].lastEventId, 'rings/push name an event when one exists'); });
test('widths come from the real host width: at 1280/1440/1920 no row is wider than the measured column; verdict and drivers wrap at word boundaries', () => {
  for (const w of [1280, 1440, 1920]) { globalThis.innerWidth = w; doc.body.clientWidth = w; globalThis.innerHeight = 4000;
    for (const [tier, help] of [[1, false], [2, false], [3, false], [2, true]]) { const fs = F.layoutOf(w, 800, tier, help).fs, cap = F.colChars(w, fs, 0.34, 0), d = render(tier, help);
      for (const x of lines(d)) assert.ok(x.t.length <= cap, `${w} tier ${tier} help ${help}: ${x.t.length} > ${cap}: ${x.t}`); } }
  // a narrower host (the panel visible) wraps more: no row clipped either
  globalThis.innerWidth = 880; doc.body.clientWidth = 880; const fs = F.layoutOf(880, 800, 3, false).fs, cap = F.colChars(880, fs, 0.34, 0); for (const x of lines(render(3))) assert.ok(x.t.length <= cap, `880: ${x.t.length} > ${cap}: ${x.t}`);
  for (const x of lines(render(3))) assert.doesNotMatch(x.t, /\b(unit vect|mov|calls\/win[a-z])$/);
  globalThis.innerWidth = 1280; doc.body.clientWidth = 1280; });
test('stage #5/#6: motion row + its note survive 600/740/900 px heights; every signal label states its span; a dash never carries a unit', () => {
  const need = { effort: /effort 1x\d+s/, focus: /focus change 2x\d+s/, motion: /motion 5x\d+s/, spread: /spread 1x\d+s/, looping: /looping \d+x\d+s/, dwelling: /dwelling \d+x\d+s/ };
  for (const hh of [600, 740, 900]) { globalThis.innerHeight = hh; doc.body.clientHeight = hh; const txt = lines(render(2)).map((x) => x.t);
    for (const [k, re] of Object.entries(need)) assert.ok(txt.some((t) => re.test(t)), `h=${hh}: no ${k} row with its span: ${JSON.stringify(txt.filter((t) => /effort|focus|motion|spread|looping|dwelling/.test(t)))}`);
    const m = txt.find((t) => /^motion 5x/.test(t)); const w = h.tracker.cur.windows || 0;
    if (h.tracker.cur.motion == null) assert.match(m, new RegExp(`needs 5x\\d+s, have ${w}$`), `h=${hh} motion note: ${m}`);
    for (const t of txt) assert.doesNotMatch(t, /(^|\s)-\s+(%|0\.\.1|x1000|x100|calls\/win|vs recent|energy dist|size var)/, `h=${hh} dash with unit: ${t}`); }
  assert.match(F.fv('motion', null), /^motion\s+-$/); assert.match(F.fv('motion', null, { w: 6 }), /^motion\s+-$/);
  globalThis.innerHeight = 4000; doc.body.clientHeight = 0; });

test('help is paginated (H cycles Tiles & traces, Orb physics, Signals, Keys); every page fits 1280x800 without "+N more"; tiles and traces are defined', () => {
  assert.deepEqual(F.HELP_PAGES.map((p) => p.name), ['Tiles & traces', 'Orb physics', 'Signals', 'Keys']);
  globalThis.innerHeight = 800; const d = render(2, true); void d; assert.equal(pageRows.length, 4);
  for (const f of F.FIELDS) assert.ok(F.HELP_PAGES.some((p) => p.id === f.page), f.key + ' has a page');
  for (const k of ['hudRead', 'hudTool', 'tr_read', 'tr_gaps']) assert.equal(F.BY[k].page, 'tiles');
  for (const [w, hh] of [[1280, 800], [1440, 900], [1920, 1080]]) { const ch = F.colChars(w, 9.5, 0.34, 0), cap = F.layoutOf(w, hh, 2, true, {}, 6).helpRowsMax;
    for (const pg of F.HELP_PAGES) { const n = F.helpFields(pg.id).reduce((a, f) => a + F.helpLine(f, ch).length, 0) + 6; assert.ok(Math.ceil(n / 2) + 1 <= cap, `${pg.name} at ${w}x${hh}: ${Math.ceil(n / 2) + 1} rows <= ${cap}`); } }
  const t0 = pageRows[0].l.concat(pageRows[0].r).map((x) => x.t).join('\n'); assert.match(t0, /HELP 1\/4: Tiles & traces/); assert.match(t0, /READ/); assert.match(t0, /LATENCY/); assert.match(t0, /gaps/); assert.doesNotMatch(t0, /enlarge the window/);
  globalThis.innerHeight = 4000; });
test('causeDrv: significant figures from the registry, identical to tier 2 (0.30 u/s, 1.10 x), counts stay compact', () => {
  assert.equal(F.fv('causeDrv', 0.3, { unit: 'u/s' }), '<- 0.30 u/s'); assert.equal(F.fv('causeDrv', 1.1, { unit: 'x' }), '<- 1.10 x'); assert.equal(F.fv('causeDrv', 800, { unit: 'tok/s' }), '<- 800 tok/s'); assert.equal(F.fv('causeDrv', 0.3, { unit: 'u/s' }).split(' ')[1], F.fv('tipV', 0.3, { bare: true, nounit: true })); });

test('s27 GM and NU carry the unit 1/s (damping rates)', () => { assert.equal(F.BY.lawGM.unit, '1/s'); assert.equal(F.BY.lawNU.unit, '1/s'); assert.match(F.fv('lawGM', 11), /GM 11 1\/s/); });
