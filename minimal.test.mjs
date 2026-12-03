// node lab11/minimal.test.mjs : proof-1202 c2 Codex Glance #7: v2 default presentation with F3 off = the orb + a tiny F3 hint; ?ui=1 restores everything.
import assert from 'node:assert'; import fs from 'node:fs'; import { minimalUi, applyMinimal, MINIMAL_P, MINIMAL_CSS } from './minimal.js';
assert.equal(minimalUi('?v2=1'), true); assert.equal(minimalUi('?v2=1&ui=1'), false, '?ui=1 shows the full UI'); assert.equal(minimalUi(''), false, 'a non-v2 page is untouched'); assert.equal(minimalUi('?v2=0'), false); assert.equal(minimalUi('?v2=1&test=1'), false, 'test mode untouched');
const els = []; const doc = { head: { appendChild: (x) => els.push(x) }, body: { appendChild: (x) => els.push(x) }, createElement: () => ({ style: {} }) };
const P = { chart: 1, inset: 1, legend: 1, side: 1, spec: 1, hud: 1, joints: 1, epi: 1, zoom: 1 }; let ov; const m = applyMinimal(doc, P, () => ov);
for (const k of ['chart', 'inset', 'legend', 'side', 'spec', 'hud']) assert.equal(P[k], 0, k + ' hidden'); assert.equal(P.epi, 1, 'the orb chain stays');
for (const id of ['#panel', '#hud']) assert(MINIMAL_CSS.includes(id), id + ' hidden by CSS'); assert.equal(m.hint.textContent, 'F3 · details (4 views)');
m.sync(); assert.equal(m.hint.style.display, '', 'hint visible while the overlay is off'); ov = { tier: 2, setTier() {} }; m.sync(); assert.equal(m.hint.style.display, 'none', 'hint hidden once the overlay is on');
let tier = 0; ov = { tier: 0, setView: (n) => { tier = n; } }; m.hint.onclick(); assert.equal(tier, 1, 'clicking the hint opens Details (view 1)');
const src = fs.readFileSync(new URL('./dash.js', import.meta.url), 'utf8'); assert(src.includes('applyMinimal(document, P') && src.includes('if (!MINIMAL) { drawPanelViz(); VIEWS.tick(); }'), 'dash.js wires it');
console.log('ok   minimal v2 presentation');
