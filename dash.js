// lab11/dash.js: orb dashboard v2. The orb is the orb team's REAL GL red/blue token sand (gl-orb.js = their b8ed0a37 engine + a thin driver); there is no stand-in sim.
// Rules kept: read = #3ddfff (cyan), write = #ff3ddf (magenta; D-ORB-1118a, was #7f02a2 purple) by default, configurable, same direction; no purple / share-coloured glow, rim or ramp; resident tokens are grains with an immutable colour;
// purple only by optical mixing of adjacent red and blue grains. If WebGL2 is missing the page says so.
// v2 truth model (waves.js, README "Truth model"): token ACTIONS (read = x, write = y) -> ONE epicycle chain core -> mantle -> crust. The chain's length in each
// direction is the orb's radius: r(theta, t) = |z(theta - c t)|; that table drives the sand's containment radius (gl-orb.js setSurface) and the one 3D chain overlay.
import { makeGuard, onOrbRestore } from './frameguard.js';
import { circle3 } from './fourier.js';
import { viewMat as viewMat_, project, apply } from './view.js';
import { WaveEngine, axisOf, uOf, frameOf, wOf, fieldAt2, setTruth, EPI, ladderOf, memLabel } from './waves.js';
import { ICONS, micro, glyph, section, bandRGB } from './panelviz.js';
import { createObs } from './obs.js';
import { CTX_MAX, termColor, LK, lkSet, lkClear, lkHit, lkOn, crestAngle } from './termview.js';
import { createViews } from './views.js';
import { createGLOrb as createOldOrb, glSupport } from './dots-gpu.js';
import { createGLOrb as createFluidOrb } from './fluid-gpu.js'; import { v2Query } from './v2.js'; import { minimalUi, applyMinimal } from './minimal.js'; import { frameRpx } from './camfit.js';
const createGLOrb = (cv, o) => (new URLSearchParams(location.search).get('core') === 'old' ? createOldOrb : createFluidOrb)(cv, o);   // S22: the fluid core is the default; ?core=old keeps the kinematic dots for A/B
import { chainGeom, rimFrame, edgeEllipse } from './chain3d.js'; import { ringFront, frontAlpha } from './ringfront.js';
import { REST } from './dots.js';
import { History, solveArm, armMatch, RHO_MIN, RHO_MAX } from './editlog.js';

const PURE_C = /[?&]pure=1/.test(location.search), READ_HEX = PURE_C ? '#3b7dff' : '#3ddfff', WRITE_HEX = PURE_C ? '#b93d19' : '#ff3ddf';   // carbon r27 ?pure=1: reads pure blue, writes pure red (research/ARGON-SAME-DIRECTION.md endpoints), purple only optical
// ---------------- parameter schema ----------------
// groups: [icon, title, open-by-default, [controls]]; control: id, label (full words), unit, tip (what it does + what you will see change on the orb)
const SCHEMA = [
  ['bolt', 'Actions', true, [
    { t: 'btn', id: 'actR', label: 'Read action', tip: 'Read action: the agent reads something. Pushes ONE blue read wave (x) across the orb from the travel-axis pole. You will see the crust circles kick, a blue band travel over the sand, and a bump in the blue line of the chart.' },
    { t: 'btn', id: 'actW', label: 'Write action', tip: 'Write action: the agent writes something. Pushes ONE red write wave (y) across the orb. You will see a red band travel over the sand and a bump in the write chart line.' }]],
  ['arrows', 'Traffic', true, [
    { id: 'pattern', t: 'sel', opts: ['steady', 'bursty', 'alternating', 'idle'], def: 'steady', label: 'Traffic pattern', tip: 'Traffic pattern: how the automatic read and write actions are spread over time. Steady = regular, bursty = clusters, alternating = read-heavy then write-heavy, idle = none (only the buttons act). Watch how often ripples start.' },
    { id: 'spawn', t: 'sel', opts: ['tip', 'deck'], def: 'tip', label: 'Spawn point', tip: 'Spawn point: where a read or write wave is born. Tip = at the chain tip the moment it happens. Deck = the tokens wait on deck at 12 o\'clock (a cluster sized by the tokens) until the chain tip sweeps past 12, then they are pushed off as the surface wave. URL: ?spawn=deck' },
    { id: 'tokMode', t: 'sel', opts: ['varied', '10', '100', '1000', '20000'], def: 'varied', label: 'Token size per action', tip: 'Token size of each demo action: varied = log-uniform 10 to 20,000 tokens, or a fixed size. More tokens = a bigger kick (force = log(1+N/30)/log(1+1000/30)) and more sand in the stream, so a 20k-token call is a visibly larger wave than a 10-token one. Action rate = tokens per second / mean size.' },
    { id: 'readRate', min: 0, max: 4000, step: 1, def: 2672, unit: 'tok/s', label: 'Tokens read per second', tip: 'Read rate: how many tokens the agent reads each second. Higher = more frequent blue read waves (actions per second = tokens per second / the mean token size).' },
    { id: 'writeRate', min: 0, max: 4000, step: 1, def: 3696, unit: 'tok/s', label: 'Tokens written per second', tip: 'Write rate: how many tokens the agent writes each second. Higher = more frequent red write waves (actions per second = tokens per second / the mean token size).' },
    { id: 'period', min: 2, max: 30, step: 1, def: 11, unit: 's', label: 'Model call length', tip: 'Model call length: how long one model call lasts. It changes how many grains the orb holds (the call list behind the sand), not the ripple shape.' },
    { id: 'NR', log: 200000, def: 19432, unit: 'tok', label: 'Tokens in context: read', tip: 'Tokens in context (read): how many read tokens are resident. More = more blue grains, a bigger core circle, and the core arm leaning toward read. Changing it restarts the orb.' },
    { id: 'NW', log: 200000, def: 15038, unit: 'tok', label: 'Tokens in context: written', tip: 'Tokens in context (written): how many written tokens are resident. More = more red grains, a bigger core circle, and the core arm leaning toward write. Changing it restarts the orb.' }]],
  ['tune', 'Waves (live tuning)', true, [
    { id: 'crestH', min: 0.3, max: 2, step: 0.05, def: 1.7, unit: 'x', label: 'Crest height', tip: 'Crest height: how tall a read / write crest rises on the surface (1 = 13 % of R for a big read, 11 % for a big write; the orb is capped at 15 %).' },
    { id: 'crestLife', min: 0.4, max: 3, step: 0.05, def: 1.8, unit: 'x', label: 'Wave life', tip: 'Wave life: how long a crest lasts before it has faded (1 = 3 to 5 s, enough for at least one lap).' },
    { id: 'tokSens', min: 0.2, max: 5, step: 0.05, def: 3.6, unit: 'x', label: 'Token to force sensitivity', tip: 'Token to force sensitivity: how much a small event matters. Higher = a 300 token read already makes a tall crest; the curve still saturates for huge events.' },
    { id: 'visc', min: 0.3, max: 3, step: 0.05, def: 2.05, unit: 'x', label: 'Viscosity', tip: 'Viscosity: how much the dots lag behind the flow. Low = snappy, high = thick and slow; there is no hard speed limit, drag keeps motion free of streaks.' },
    { id: 'reach', min: 0.7, max: 1.1, step: 0.01, def: 0.79, unit: 'x', label: 'Chain reach', tip: 'Chain reach: where the chain tip sits relative to the visible edge of the orb (1 = on the edge, measured every frame from the dots).' },
  ]],
  ['chain', 'Chain orientation (moves the waves)', true, [
    { id: 'epi', t: 'chk', def: 1, label: 'Show the chain', tip: 'Show the chain: draws the one epicycle chain inside the orb. It is the only thing that moves the sand.' },
    { id: 'chainYaw', min: -180, max: 180, step: 1, def: 23, unit: '°', label: 'Chain yaw (turns the waves)', tip: 'Chain yaw: turns the chain frame about the vertical axis. The waves run away from the chain axis, so turning it re-aims every wave on the sand live. The camera is separate.' },
    { id: 'chainPitch', min: -90, max: 90, step: 1, def: 66, unit: '°', label: 'Chain pitch (tips the waves)', tip: 'Chain pitch: tips the chain frame up or down. At 70 degrees waves run from near the top pole to near the bottom. This is the ONLY thing that sets where waves start; the camera never does.' },
    { id: 'chainDir', t: 'sel', opts: ['forward', 'reverse'], def: 'forward', label: 'Spin direction (which way waves travel)', tip: 'Spin direction: the sign of the chain\'s spin. Forward = waves run from the chain axis outward; reverse flips every term and the waves run the other way.' },
    { id: 'penAng', min: 10, max: 170, step: 1, def: 75, unit: '°', label: 'Chain angle θ (unused: the drawn tip follows the crest)', tip: 'Show chain at angle θ: picks which direction of the orb the chain is drawn for. It does not change the waves; the chain at that angle shows exactly how far the surface sticks out there. Drag the θ diamond on the orb to move it.' }]],
  ['rings', 'Layers (depths)', true, [
    { id: 'coreDepth', min: 0.2, max: 0.8, step: 0.01, def: 0.31, unit: '×R', label: 'Core depth (share of the radius)', tip: 'Core depth: how much of the orb radius the big slow core circle takes. Larger = the core reaches further out; the mantle and crust get less room. At rest the joints sit at this depth.' },
    { id: 'tMantle', min: 0.05, max: 0.6, step: 0.01, def: 0.33, unit: '×R', label: 'Mantle thickness', tip: 'Mantle thickness: radial room for the three medium circles (recent rhythm). Thicker = broader, slower bulges on the surface.' },
    { id: 'tCrust', min: 0.02, max: 0.4, step: 0.01, def: 0.26, unit: '×R', label: 'Crust thickness', tip: 'Crust thickness: radial room for the four small fast circles at the tip. Thicker = taller sharp ripples at the surface.' }]],
  ['wave', 'Waves (response)', false, [
    { id: 'gCore', min: 0, max: 2, step: 0.05, def: 2, unit: '×', label: 'Core gain (tokens to size)', tip: 'Core gain: how strongly the number of resident tokens changes the core circle size. Higher = a clearly bigger core when you add tokens.' },
    { id: 'timeScale', min: 0.05, max: 1, step: 0.05, def: 1, unit: '×', label: 'Slow-mo (time scale)', tip: 'Slow-mo: scales simulation time so a single action can be followed step by step. Fire one with the Read / Write buttons.' },
    { id: 'wspeed', min: 0.3, max: 3, step: 0.05, def: 0.95, unit: 'rad/s', label: 'Wave speed (pole to pole)', tip: 'Wave speed: how fast a wave travels across the orb. About 1.1 means roughly 3 seconds from one pole to the other.' }]],
  ['dots', 'Sand (grains)', false, [
    { id: 'showSand', t: 'chk', def: 1, label: 'Show sand grains', tip: 'Show sand grains: hides or shows the grains. Off leaves only the chain.' },
    { id: 'size', min: 0.5, max: 6, step: 0.1, def: 1.2, unit: 'px', label: 'Grain size', tip: 'Grain size: size of each sand grain in pixels. Larger = chunkier, more solid orb.' },
    { id: 'alpha', min: 0.1, max: 1, step: 0.05, def: 1, unit: '', label: 'Grain opacity', tip: 'Grain opacity: how see-through the grains are. Lower = you can see the chain through the sand.' },
    { id: 'rest', min: 0.1, max: 1.5, step: 0.05, def: 1, unit: '×', label: 'Token colour brightness', tip: 'Token colour brightness: how bright the immutable read and write grain colours are.' }]],
  ['gforce', 'Grain forces (dots rule)', false, [
    { id: 'gfGravity', min: 0.97, max: 1, step: 0.001, def: 1, unit: '×/step', label: 'Gravity (contraction per step)', tip: 'Gravity: each step every grain moves to this fraction of its distance from the nucleus. 0.995 is the dots rule. Lower = grains hug the nucleus harder and lag behind the wave; 1 = no pull.' },
    { id: 'gfFriend', min: 0, max: 0.08, step: 0.001, def: 0.056, unit: '', label: 'Friends (attract)', tip: 'Friends: how strongly a grain is pulled toward its friend, a grain emitted by the same action. Higher = each action stays a tighter clump riding its wave.' },
    { id: 'gfEnemy', min: 0, max: 0.05, step: 0.001, def: 0.012, unit: '', label: 'Enemies (repel)', tip: 'Enemies: how strongly a grain is pushed away from its enemy, the nearest grain of the other kind (read vs write) when its action arrived. Higher = red and blue separate more.' }]],
  ['palette', 'Look (light and colour)', false, [
    { id: 'readColor', t: 'col', def: READ_HEX, label: 'Read colour', tip: 'Read colour: colour of read grains, read waves and the read chart line.' },
    { id: 'writeColor', t: 'col', def: WRITE_HEX, label: 'Write colour', tip: 'Write colour: colour of written grains, write waves and the write chart line.' },
    { id: 'bg', t: 'col', def: '#292929', label: 'Background colour', tip: 'Background colour: the page behind the orb. Overlay colours adapt to light or dark.' },
    { id: 'kView', min: 0.2, max: 4, step: 0.05, def: 4, unit: '×', label: 'Depth dimming', tip: 'Depth dimming: how much grains at the back are darkened. Higher = a stronger 3D feel.' },
    { id: 'camD', min: 2.5, max: 12, step: 0.1, def: 3.2, unit: '×R', label: 'Camera distance', tip: 'Camera distance: closer = stronger perspective, farther = flatter.' }]],
  ['overlay', 'Overlay (what is drawn)', false, [
    { id: 'chart', t: 'chk', def: 1, label: 'Waveform chart (read and write)', tip: 'Waveform chart: scrolling lines of the chain tip over time, read x and write y in the read and write colours, like the classic Fourier epicycle animation.' },
    { id: 'inset', t: 'chk', def: 1, label: 'Zoom on the tip (magnified)', tip: 'Zoom on the tip: a magnified inset of the small mantle and crust circles, labelled with its magnification, because they are tiny on the orb itself.' },
    { id: 'layers', t: 'chk', def: 0, label: 'Layer boundaries', tip: 'Layer boundaries: faint rings where the core ends and the mantle ends, so you can see the three depths.' },
    { id: 'curve', t: 'chk', def: 0, label: 'Surface profile line', tip: 'Surface profile: a line along the orb edge in the chain plane. It is the chain length in every direction, so it shows each ripple.' },
    { id: 'circles', t: 'chk', def: 1, label: 'Circles', tip: 'Circles: the epicycle circles of the chain.' },
    { id: 'arms', t: 'chk', def: 1, label: 'Arms', tip: 'Arms: the lines from circle centre to the next circle. Collinear at rest; they swing apart when an action hits.' },
    { id: 'joints', t: 'chk', def: 0, label: 'Joint dots, pen and labels', tip: 'Joints: dots where circles connect, the ring on the tip (pen), and the layer labels with leader lines.' },
    { id: 'nucleus', t: 'chk', def: 1, label: 'Nucleus dot', tip: 'Nucleus: the centre of the orb, where the core circle sits.' },
    { id: 'spec', t: 'chk', def: 0, label: 'Term size bars (optional)', tip: 'Term bars: a small bar chart of every circle size. Off by default.' },
    { id: 'legend', t: 'chk', def: 1, label: 'Legend text', tip: 'Legend: the three-line explanation at the top right.' },
    { id: 'hud', t: 'chk', def: 1, label: 'Frame rate and stats text', tip: 'Stats: frame rate and grain counts at the top left.' },
    { id: 'epiAlpha', min: 0.1, max: 1, step: 0.05, def: 0.9, unit: '', label: 'Overlay opacity', tip: 'Overlay opacity: how solid the chain drawing is.' },
    { id: 'trace', t: 'chk', def: 1, label: 'Tip trace on the surface', tip: 'Tip trace: the curve the chain tip draws as the angle runs pole to pole, with thin lines to the surface point at the same angle. Shows how the chain turns into the orb shape.' },
    { id: 'ghosts', t: 'chk', def: 0, label: 'Ghost chains at 12 angles', tip: 'Ghost chains: faint chains at twelve angles around the meridian, so you see the whole surface being traced by the chain at once.' },
    { id: 'side', t: 'chk', def: 1, label: 'Side diagram (chain length = radius)', tip: 'Side diagram: a flat slice through the orb with the chain and the read and write surface lines, so chain length = radius is visible at a glance.' }]],
  ['eye', 'Camera (just your view)', false, [
    { id: 'zoom', min: 0.3, max: 2.5, step: 0.01, def: 0.5308, unit: '×', label: 'Orb size', tip: 'Orb size: zoom of the whole scene. Pinch or scroll does the same.' },
    { id: 'tilt', min: -90, max: 90, step: 1, def: -35.43, unit: '°', label: 'Tilt', tip: 'Tilt: tips the orb toward or away from you. Dragging the orb changes it.' },
    { id: 'yaw', min: -180, max: 180, step: 1, def: -149.64, unit: '°', label: 'Yaw (turn)', tip: 'Yaw: turns the orb around the vertical axis. Dragging sideways changes it.' },
    { id: 'roll', min: -180, max: 180, step: 1, def: 137.27, unit: '°', label: 'Roll', tip: 'Roll: rotates the view in the screen plane. Two-finger twist changes it.' },
    { id: 'auto', t: 'chk', def: 0, label: 'Auto-turn the view', tip: 'Auto-turn: slowly turns the whole view (not the sand). Off keeps the chain plane facing you.' },
    { id: 'spin', min: 0, max: 2, step: 0.01, def: 0.54, unit: 'rad/s', label: 'Auto-turn speed', tip: 'Auto-turn speed: how fast the view turns when auto-turn is on.' }]],
];
const MICRO = { coreDepth: { kind: 'rings', hot: 'core' }, tMantle: { kind: 'rings', hot: 'mantle' }, tCrust: { kind: 'rings', hot: 'crust' }, gCore: { kind: 'gain', band: 'core' }, wspeed: { kind: 'spin' }, chainDir: { kind: 'dir' } }, micros = [];
const DEFS = {}; SCHEMA.forEach(([, , , ps]) => ps.forEach((p) => { if (p.t !== 'btn') DEFS[p.id] = p; }));
const P = {}; for (const id in DEFS) P[id] = DEFS[id].def;
const toN = (v) => Math.round(Math.expm1(v / 1000 * Math.log1p(200000)));   // log slider 0..1000 -> N
const fromN = (n) => Math.round(1000 * Math.log1p(n) / Math.log1p(200000));
const TEST = new URLSearchParams(location.search).has('test');

// ---------------- URL hash ----------------
let pendingChain = null;
function readHash() { try { const h = decodeURIComponent(location.hash.slice(1)); if (h) { const o = JSON.parse(h); for (const k in o) if (k in DEFS) P[k] = o[k]; if (o.chain) pendingChain = o.chain; } } catch (e) {} }
function writeHash() { const o = {}; for (const k in P) if (P[k] !== DEFS[k].def) o[k] = P[k]; if (typeof E !== 'undefined' && E.spec) o.chain = { R0: E.R0, t: E.spec.map((q) => [q.band, q.k, q.rho, q.ph, q.wm, q.wr, q.ww, q.amp, q.on ? 1 : 0]) }; history.replaceState(null, '', Object.keys(o).length ? '#' + encodeURIComponent(JSON.stringify(o)) : location.pathname + location.search); }
{ const q0 = new URLSearchParams(location.search); if (!+q0.get('sync') && q0.get('chain') !== '1') P.epi = 0; }   // owner 12-10 ('no rings!': the chain's magenta tip circle and white anchor read as a ring and a belly button on the orb): the clean orb by default; ?chain=1 (or the F3 / look-page toggle, or a saved #hash) shows the chain; the timeline (sync=1) keeps its default so its checkpoints are untouched
readHash(); { const sp = new URLSearchParams(location.search).get('spawn'); if (sp === 'deck' || sp === 'tip') P.spawn = sp; }
const MINIMAL = minimalUi(location.search), MIN = MINIMAL ? applyMinimal(document, P, () => window.__overlay) : null;   // c2 Codex Glance #7: v2 default presentation = the orb + a tiny F3 hint unless ?ui=1
const REPLAY_ON = !!new URLSearchParams(location.search).get('replay') && !window.__noReplay; if (REPLAY_ON || window.__liveOn) P.pattern = 'idle';   // a replay is the ONLY traffic: no synthetic events mixed in

// ---------------- UI (Adobe-style properties panel) ----------------
const ui = {}, groupsEl = document.getElementById('groups'), helpEl = document.getElementById('help'), tipEl = document.getElementById('tip'), searchEl = document.getElementById('search');
const HELP0 = 'Hover a control to see what it does. Double-click a slider to reset it.';
const decs = (d) => (d.log ? 0 : d.step < 0.1 ? 2 : d.step < 1 ? 1 : 0);
function syncUI(id, fromInput) { const d = DEFS[id], u = ui[id]; if (!u) return; if (d.t === 'chk') u.in.checked = !!P[id]; else if (d.t === 'sel' || d.t === 'col') u.in.value = P[id]; else { if (!fromInput) u.in.value = d.log ? fromN(P[id]) : P[id]; if (document.activeElement !== u.num) u.num.value = (+P[id]).toFixed(decs(d)); } }
function setP(id, v) { P[id] = v; syncUI(id); writeHash(); onParam(id); }
let tipT = 0;
const showHelp = (txt) => { helpEl.textContent = txt; };
function showTip(row, txt) { tipEl.textContent = txt; tipEl.style.display = 'block'; const r = row.getBoundingClientRect(), th = tipEl.offsetHeight; tipEl.style.top = Math.max(8, Math.min(innerHeight - th - 8, r.top + r.height / 2 - th / 2)) + 'px'; }
const hideTip = () => { tipEl.style.display = 'none'; };
SCHEMA.forEach(([icon, title, open, ps]) => {
  const det = document.createElement('details'); det.open = open; det.innerHTML = `<summary><span class="ic">${ICONS[icon] || ''}</span><span class="gt">${title}</span></summary>`; groupsEl.appendChild(det);
  for (const d of ps) {
    const row = document.createElement('div'); row.className = 'row ' + (d.t || 'rng'); row.dataset.q = (d.label + ' ' + d.tip + ' ' + title).toLowerCase();
    const lab = document.createElement('div'); lab.className = 'lab'; lab.textContent = d.label; row.appendChild(lab);
    if (MICRO[d.id]) { const mc = document.createElement('canvas'); mc.width = 44; mc.height = 22; mc.className = 'mv'; lab.appendChild(mc); micros.push({ c: mc, id: d.id, ...MICRO[d.id] }); }
    if (d.t === 'btn') { const b = document.createElement('button'); b.className = 'act ' + (d.id === 'actR' ? 'read' : 'write'); b.textContent = d.label; b.onclick = () => (d.id === 'actR' ? E.push('R') : E.push('W')); row.textContent = ''; row.appendChild(b); row.classList.add('btnrow'); det.appendChild(row); }
    else {
      let inp;
      if (d.t === 'sel') { inp = document.createElement('select'); d.opts.forEach((o) => inp.add(new Option(o, o))); row.appendChild(inp); }
      else if (d.t === 'col') { inp = document.createElement('input'); inp.type = 'color'; row.appendChild(inp); }
      else if (d.t === 'chk') { const sw = document.createElement('label'); sw.className = 'sw'; inp = document.createElement('input'); inp.type = 'checkbox'; sw.append(inp, Object.assign(document.createElement('span'), { className: 'knob' })); row.appendChild(sw); }
      else {
        inp = document.createElement('input'); inp.type = 'range'; inp.min = d.log ? 0 : d.min; inp.max = d.log ? 1000 : d.max; inp.step = d.log ? 1 : d.step;
        const num = document.createElement('input'); num.type = 'number'; num.className = 'num'; num.min = d.log ? 0 : d.min; num.max = d.log ? 200000 : d.max; num.step = d.log ? 100 : d.step;
        const un = document.createElement('span'); un.className = 'unit'; un.textContent = d.unit || '';
        row.append(inp, num, un); ui[d.id] = { in: inp, num };
        inp.addEventListener('dblclick', () => setP(d.id, d.def));
        const fromNum = () => { let v = parseFloat(num.value); if (!isFinite(v)) { syncUI(d.id); return; } v = Math.max(+num.min, Math.min(+num.max, v)); setP(d.id, d.log ? Math.round(v) : v); };
        num.addEventListener('change', fromNum); num.addEventListener('keydown', (e) => { if (e.key === 'Enter') { fromNum(); num.blur(); } });
      }
      ui[d.id] = Object.assign(ui[d.id] || {}, { in: inp, row });
      inp.addEventListener('input', () => { P[d.id] = d.t === 'chk' ? (inp.checked ? 1 : 0) : d.t === 'sel' || d.t === 'col' ? inp.value : d.log ? toN(+inp.value) : +inp.value; syncUI(d.id, true); if (ui[d.id].num && document.activeElement !== ui[d.id].num) ui[d.id].num.value = (+P[d.id]).toFixed(decs(d)); writeHash(); onParam(d.id); });
      det.appendChild(row); syncUI(d.id);
    }
    const on = () => { showHelp(d.label + ': ' + d.tip.replace(/^[^:]*:\s*/, '')); showTip(row, d.tip); }, off = () => { showHelp(HELP0); hideTip(); };
    row.addEventListener('mouseenter', on); row.addEventListener('mouseleave', off); row.addEventListener('focusin', on); row.addEventListener('focusout', off);
    let lp = 0; row.addEventListener('touchstart', () => { clearTimeout(lp); showHelp(d.label + ': ' + d.tip.replace(/^[^:]*:\s*/, '')); lp = setTimeout(() => showTip(row, d.tip), 450); }, { passive: true }); row.addEventListener('touchend', () => { clearTimeout(lp); setTimeout(hideTip, 2500); });
    row.title = d.tip;
  }
});
helpEl.textContent = HELP0;
searchEl.addEventListener('input', () => { const q = searchEl.value.trim().toLowerCase(); groupsEl.querySelectorAll('details').forEach((det) => { let n = 0; det.querySelectorAll('.row').forEach((r) => { const hit = !q || r.dataset.q.includes(q); r.style.display = hit ? '' : 'none'; if (hit) n++; }); det.style.display = n ? '' : 'none'; if (q && n) det.open = true; }); });
const toast = (m) => { const t = document.getElementById('toast'); t.textContent = m; t.style.opacity = 1; clearTimeout(toast.h); toast.h = setTimeout(() => (t.style.opacity = 0), 1600); };
document.getElementById('reset').onclick = () => { for (const k in DEFS) { P[k] = DEFS[k].def; syncUI(k); } writeHash(); onParam('size'); toast('reset'); };
{ const sel = document.createElement('select'); sel.id = 'presetSel'; sel.title = 'Presets (presets.json). Also ?preset=<name> in the URL.'; sel.innerHTML = '<option value="">Presets...</option>'; document.getElementById('bar').insertBefore(sel, document.getElementById('reset'));
  const applyPreset = (name, pr) => { const o = pr[name] && pr[name].params; if (!o) return; for (const k in o) if (k in DEFS) { P[k] = o[k]; syncUI(k); } writeHash(); onParam('size'); toast('preset ' + name); };
  fetch('presets.json').then((r) => r.json()).then((pr) => { for (const n in pr) sel.add(new Option(n, n)); sel.onchange = () => sel.value && applyPreset(sel.value, pr); const w = new URLSearchParams(location.search).get('preset'); if (w && pr[w]) { sel.value = w; applyPreset(w, pr); } }).catch(() => {}); }
document.getElementById('copy').onclick = async () => { const s = JSON.stringify(P, null, 1); try { await navigator.clipboard.writeText(s); toast('params JSON copied'); } catch (e) { const ta = document.createElement('textarea'); ta.value = s; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast('params JSON copied'); } catch (e2) { toast('copy failed'); } ta.remove(); } };

// ---------------- the GL orb ----------------
const stage = document.getElementById('stage'), ov = document.getElementById('ov'), o = ov.getContext('2d'), hudEl = document.getElementById('hud'), noglEl = document.getElementById('nogl');
const TRUTH_Q = v2Query().get('truth') === '1'; if (TRUTH_Q) setTruth(true);   // ?truth=1 (A', 11-18): see fluid-gpu.js TRUTH
const E = new WaveEngine(); if (TRUTH_Q) E.p.omegaIdle = 0; { const LQ = ladderOf(location.search); E.setLadder(LQ.tau); E.ladderName = LQ.name; }   // S42: the memory ladder (waves.js LADDERS): work / game by the trace kind, ?ladder=5,30,120,600,3600,session (seconds, end -> core) overrides
let editing = false, paused = false, hoverIdx = -1, drag = null, delCur = null;
if (pendingChain) { try { E.importChain({ R0: pendingChain.R0, terms: pendingChain.t.map((a) => ({ layer: a[0], k: a[1], radius: a[2], phaseDeg: a[3], speed: a[4], read: a[5], write: a[6], tone: a[7], on: !!a[8] })) }); editing = true; } catch (e) {} }
let cv = document.getElementById('cv'), orb = null, glMsg = '', W = 0, H = 0, DPR = 1, CAMD = 4;
const DPRCAP = (() => { const v = +new URLSearchParams(location.search).get('dpr'); return v >= 0.5 && v <= 4 ? v : 2; })();   // ?dpr= caps the render scale (phone mode sets 1.5)
function resize() { W = stage.clientWidth; H = stage.clientHeight; DPR = TEST ? 1 : Math.min(DPRCAP, window.devicePixelRatio || 1); cv.width = ov.width = Math.max(2, Math.round(W * DPR)); cv.height = ov.height = Math.max(2, Math.round(H * DPR)); }
new ResizeObserver(resize).observe(stage); resize();
const trafficOf = () => ({ pattern: P.pattern, readRate: Math.min(400, P.readRate / 12.5), writeRate: Math.min(400, P.writeRate / 12.5), period: P.period, NR: P.NR, NW: P.NW });
function buildOrb() {
  if (orb) { orb.dispose(); const n = document.createElement('canvas'); n.id = 'cv'; stage.replaceChild(n, cv); cv = n; resize(); }
  orb = createGLOrb(cv, {});
  orb.setTraffic(trafficOf(), true); orb.set(P); orb.reset();
}
// proof-1202 c4 Steady #7: a GL context restore rebuilds the orb blank (fluid-gpu.js createGLOrb); the page replays its startup settings on the 'orb-restored' event (a bubbling event the rebuilt orb's canvas fires; feature-detected: without the emitter this never runs). orb is read live, so a rebuilt page orb gets the calls too.
const reapplyOrb = () => { if (!orb) return; orb.setTraffic(trafficOf(), true); orb.set(P); orb.reset(); };
onOrbRestore(window, reapplyOrb, (m) => { try { toast(m); } catch (e) { /* no toast element */ } });
glMsg = glSupport();
if (!glMsg) { try { buildOrb(); } catch (e) { glMsg = 'The GL orb could not start: ' + (e && e.message || e); orb = null; } }
if (glMsg) { noglEl.style.display = 'block'; noglEl.textContent = glMsg + ' This dashboard shows only the orb team\'s real GL sand, so it needs WebGL2 with float render targets (a recent Chrome, Edge, Firefox or Safari with hardware acceleration on).'; }
let nrT = 0;
const BT = { cur: 1, target: 1, space: false };   // bullet-time clock scale (1 = real time)
addEventListener('keydown', (e) => { if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT|BUTTON/.test((e.target.tagName || ''))) { BT.space = true; e.preventDefault(); } });
addEventListener('keyup', (e) => { if (e.code === 'Space') BT.space = false; });
addEventListener('blur', () => { BT.space = false; });
function syncEngine() { const p = E.p; p.tokMode = P.tokMode; p.gCore = P.gCore; p.speed = P.wspeed * (P.chainDir === 'reverse' ? -1 : 1); p.coreDepth = P.coreDepth; p.tMantle = P.tMantle; p.tCrust = P.tCrust; if (!nrT) { p.NR = P.NR; p.NW = P.NW; } }
const applyCols = () => { const r = document.documentElement.style; r.setProperty('--rc', P.readColor); r.setProperty('--wc', P.writeColor); };
applyCols();
function onParam(id) {
  applyCols(); syncEngine();
  if (!orb) return;
  if (id === 'pattern' || id === 'readRate' || id === 'writeRate' || id === 'period') orb.setTraffic(trafficOf(), false);
  else if (id === 'NR' || id === 'NW') { const go = () => { orb.setTraffic(trafficOf(), true); orb.reset(); E.p.NR = P.NR; E.p.NW = P.NW; }; if (TEST) go(); else { clearTimeout(nrT); nrT = setTimeout(go, 300); } }
  orb.set(P);
}

// ---------------- frame ----------------
const hexC = {}; const hex = (h) => hexC[h] || (hexC[h] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
let lightUI = false;
// ---- view: M = Rz(roll) Rx(tilt) Ry(yaw); direct manipulation edits it by screen-space rotations and writes the Euler angles back to the sliders ----
const D2R = Math.PI / 180, wrap180 = (a) => ((a + 540) % 360) - 180;
const viewMat = () => viewMat_(P.tilt, P.yaw, P.roll);
function setFromMat(M) {
  P.tilt = Math.asin(Math.max(-1, Math.min(1, M[2][1]))) / D2R; P.yaw = Math.atan2(-M[2][0], M[2][2]) / D2R; P.roll = Math.atan2(-M[0][1], M[1][1]) / D2R;
}
const mul3 = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
function rotateScreen(ry, rx, rz = 0) {   // ry: about the screen's vertical axis, rx: about horizontal, rz: roll in the screen plane
  const cy_ = Math.cos(ry), sy_ = Math.sin(ry), cx_ = Math.cos(rx), sx_ = Math.sin(rx), cz_ = Math.cos(rz), sz_ = Math.sin(rz);
  const Ry = [[cy_, 0, sy_], [0, 1, 0], [-sy_, 0, cy_]], Rx = [[1, 0, 0], [0, cx_, -sx_], [0, sx_, cx_]], Rz = [[cz_, -sz_, 0], [sz_, cz_, 0], [0, 0, 1]];
  setFromMat(mul3(Rz, mul3(Rx, mul3(Ry, viewMat()))));
}
const VIEW_IDS = ['yaw', 'tilt', 'roll', 'zoom'];
const syncView = () => VIEW_IDS.forEach(syncUI);
let wy = 0, wx = 0, dragging = false, lastMove = 0;
// SOUL FACE (12-08, state legibility): in the soul view the camera turns, slowly, so the chain tip (where every result droplet lands and every wave starts) sits FACE_DEG off the view axis toward the viewer, on the same side of the screen it already is (a pure tumble about an in-screen axis: no roll). Camera only: the sim, the tip and the droplets are untouched (truthful). The tip direction is low-passed (FACE.tauDir) so the view follows where the tip LIVES, not its every swing; a user drag pauses it for FACE.hold s. ?soulface=<deg> sets the angle, ?soulface=off disables it.
const FACE = (() => { const v = new URLSearchParams(location.search).get('soulface'); return { on: v !== 'off' && v !== '0', deg: v && isFinite(+v) && +v > 0 ? +v : 38, tau: 2.2, tauDir: 1.5, hold: 6 }; })();
let faceDir = null;
function soulFace(dt) {
  if (!FACE.on || !window.__soul || !orb || !orb.tipDir || !(dt > 0)) return; if (performance.now() - lastMove < FACE.hold * 1000) return;
  const d = orb.tipDir(); if (!d || !d.every(Number.isFinite)) return;
  if (!faceDir) faceDir = d.slice(); else { const k = 1 - Math.exp(-dt / FACE.tauDir); for (let i = 0; i < 3; i++) faceDir[i] += (d[i] - faceDir[i]) * k; }
  const l = Math.hypot(...faceDir); if (l < 1e-3) return; const f = faceDir.map((x) => x / l), M = viewMat();
  const v = [0, 1, 2].map((r) => M[r][0] * f[0] + M[r][1] * f[1] + M[r][2] * f[2]);   // the tip direction in view space (+z = toward the viewer)
  const cur = Math.acos(Math.max(-1, Math.min(1, v[2]))), tgt = FACE.deg * D2R, err = cur - tgt; if (Math.abs(err) < 0.004) return;
  const h = Math.hypot(v[0], v[1]); const ax = h > 1e-4 ? [v[1] / h, -v[0] / h] : [1, 0];   // the in-screen axis perpendicular to the tip's screen azimuth: turning about it moves the tip toward / away from the view axis only
  const a = err * (1 - Math.exp(-dt / FACE.tau));   // rotate v toward +z by a: rotation about (ax.x, ax.y, 0) by +a brings v's in-plane part toward the viewer
  const c = Math.cos(a), sn = Math.sin(a), x = ax[0], y = ax[1];   // Rodrigues, axis (x, y, 0)
  const R = [[c + x * x * (1 - c), x * y * (1 - c), y * sn], [x * y * (1 - c), c + y * y * (1 - c), -x * sn], [-y * sn, x * sn, c]];
  setFromMat(mul3(R, M));
}


// the page's arm config comes from fluid-gpu.js (epiphasor default 0): unless ?epiphasor= is given, the engine's own default (EPI.phasor 1: a write moves the write axis) applies. Cached by identity.
let epiArmSrc = null, epiArmOut = null; const EPIPH_URL = new URLSearchParams(location.search).has('epiphasor');
function epiArm(a) { if (EPIPH_URL || !a) return a; if (a !== epiArmSrc) { epiArmSrc = a; epiArmOut = { ...a, phasor: EPI.phasor }; } return epiArmOut; }
let lastGeom = null;   // the chain geometry the orb was driven with this frame (debugState chain.arms reads its arms rows)
let last = performance.now(), fpsAcc = 0, fpsN = 0, fps = 0, fpsT = 0, simMs = 0, syncT = 0;
function update(dt) {
  const dtRaw = dt; dt *= P.timeScale;
  { const tg = BT.space ? 0.12 : BT.target; BT.cur += (tg - BT.cur) * (1 - Math.exp(-4 * dtRaw)); dt *= BT.cur; }   // bullet time: ONE global clock scale (chain, waves, particles and their lifetimes all use it), eased, never snapped
  E.freeze = editing;   // S21 r2: E.pen = the crest chain angle (WaveEngine.crestPen, set in step): the drawn tip is the crest of the sand bulge
  if (orb && orb.epiPush) E.p.epi = epiArm(orb.epiPush.arm);   // ?epipush=1 (S29): the events scale the chain's arms (waves.js EPI)
  E.extOm = orb && orb.armOmegas ? orb.armOmegas() : null; syncEngine(); const simLive = !paused || stepRun > 0;   // S16f (Codex 5): paused freezes the WHOLE sim (engine, surface, dots, shader time): orb.step is not called, the frozen snapshot is rendered; the step mode RESULT stage (stepRun) runs both for a moment
  if (!paused) { if (REPLAY_ON && window.__replay) window.__replay.pump(dt); if (!REPLAY_ON) E.traffic(dt, P.pattern, P.readRate, P.writeRate); if (window.__live) window.__live.pump(dt, E, orb); E.advance(dt); } else if (stepRun > 0) { E.advance(dt); stepRun -= dt; if (stepRun <= 0) cbEnd(); }   // step mode RESULT stage: let the wave run for a moment
  if (orb) { const ax0 = axisOf(P.chainYaw, P.chainPitch); orb.setAxis(ax0); E.layerFrac = orb.layerFrac ? orb.layerFrac() : null; E.layerTok = orb.layerTok ? orb.layerTok() : null; lastGeom = chainGeomNow(ax0); orb.setDriver(lastGeom); }
  const t0 = performance.now(); if (orb && simLive) orb.step(dt); if (orb && simLive && orb.armOmegas && E.extOm) E.syncOm(orb.armOmegas()); simMs = simMs * 0.9 + 0.1 * (performance.now() - t0);
  if (!dragging) {
    if (Math.abs(wy) + Math.abs(wx) > 0.01) { rotateScreen(wy * dt, wx * dt); const d = Math.exp(-3 * dt); wy *= d; wx *= d; } else wy = wx = 0;
    if (P.auto) P.yaw = wrap180(P.yaw + P.spin * dt / D2R);
  }
  if (!dragging) soulFace(dtRaw);
  syncT += dt; if (syncT > 0.15) { syncT = 0; if (!dragging) { syncUI('yaw'); syncUI('tilt'); syncUI('roll'); } }
}
const noteEl = document.createElement('div'); noteEl.style.cssText = 'position:absolute;left:8px;bottom:8px;max-width:60%;font:11px/1.3 monospace;color:#f3b8a8;background:rgba(18,10,10,.6);padding:2px 6px;border-radius:3px;pointer-events:none;z-index:6;display:none'; stage.appendChild(noteEl);
let traceNote = '', errNote = '', noteShown = null; function showNote() { const s = errNote || traceNote; if (s !== noteShown) { noteShown = s; noteEl.textContent = s; noteEl.style.display = s ? 'block' : 'none'; } }
const FG = makeGuard({ note: (s) => { errNote = s; showNote(); }, now: () => performance.now() });
function frame(tnow) {
  const dtR = Math.max(0, Math.min(0.05, (tnow - last) / 1000)); last = tnow; const dt = Math.min(1 / 30, dtR) || 1 / 60; if (dtR === 0) { requestAnimationFrame(frame); return; }
  fpsAcc += dtR; fpsN++; fpsT += dtR; if (fpsT > 0.5) { fps = fpsN / fpsAcc; fpsAcc = fpsN = 0; fpsT = 0; }
  FG.run(() => { update(dt); render(); }); if (fpsT === 0) { const r = window.__replayState; traceNote = r && r.status === 'none' ? `no trace: ${r.name}${r.why ? ' (' + r.why + ')' : ''}` : ''; showNote(); } requestAnimationFrame(frame);   // c2 Steady #7: a throw in update / render never ends the rAF chain; #10: the 'no trace' state is visible with the overlay closed
}

function render() {
  if (!orb) return;
  OBS.tick(paused);
  recordTicks(); if (editing) { drawTl(); const want = hoverIdx >= 0 ? hoverIdx : selIdx, src = hoverIdx >= 0 ? 'edit' : 'sel'; if ((LK.src === 'edit' || LK.src === 'sel' || LK.idx < 0) && (LK.idx !== want || LK.src !== src)) lkSet(want, null, src); }   // selection stays highlighted in every linked view; hover overrides it
  const VM = viewMat(), Rpx = frameRpx(W, H, P.zoom, !!MINIMAL);
  if (orb.epiFitHint) orb.epiFitHint(P.epi ? endCircHint : null);   // S16e camera fit: the end circle of the last overlay frame (its joint and radius) stays in the frame too
  const gm = orb.render({ M: VM, Rpx, dpr: DPR }); CAMD = gm.cam;
  const bgc = hex(P.bg), light = 0.2126 * bgc[0] + 0.7152 * bgc[1] + 0.0722 * bgc[2] > 100; lightUI = light; hudEl.style.color = light ? '#334' : '';
  o.setTransform(DPR, 0, 0, DPR, 0, 0); o.clearRect(0, 0, W, H);
  if (P.epi) drawOverlay(gm.cx, gm.cy, gm.Rpx, VM);
  else epiGeo = null;
  if (P.epi && P.side && W > 760) drawSide();
  if (!MINIMAL) { drawPanelViz(); VIEWS.tick(); } else MIN.sync();
  if (P.epi && P.chart && W > 560) drawChart();
  if (P.epi && P.spec && W > 560) drawBars();
  if (P.epi && P.legend && W > 560) drawLegend();
  const s = orb.stats(), tot = s.readRate + s.writeRate;
  hudEl.textContent = !P.hud ? '' : `${fps.toFixed(0)} fps · sim ${simMs.toFixed(1)} ms (grain forces ${(s.grainMs || 0).toFixed(2)} ms/step) · GL ${s.PT}x${s.PT}\n${s.grains} grains (1 grain = ${s.ratio} tokens, ${s.tokens.toLocaleString()} held)\n${s.seg} · read ${s.readRate.toFixed(0)} / write ${s.writeRate.toFixed(0)} tok/s · t ${s.t.toFixed(0)} s`;
}

let epiGeo = null;
const INK = () => (lightUI ? '27,37,48' : '255,255,255'), CYAN = () => (lightUI ? '0,105,125' : '70,225,255'), AMBER = () => (lightUI ? '176,104,0' : '255,196,70'), MIST = () => (lightUI ? '70,80,92' : '200,206,216'), SLATE = () => (lightUI ? '110,118,128' : '150,158,170');   // S42: MIST / SLATE = the neutral band tones (the amber crust fought the cyan / magenta dye)
const TIPCOL = (PURE_C ? '#ffffff' : 'rgb(255,0,220)'), BAND = { core: INK, mantle: MIST, crust: SLATE };   // S21 r3: the sand ball's silhouette radius in orb units, measured from rendered pixels (dense edge 0.835 R at the default view; the old 0.95 was the sparse spray tip, so the drawn circles stood 12 % outside the sand)
const CHAIN_BASIS = {};   // the chain frame is parallel-transported along the swirl axis (one frame for the dots' driver and the drawing)
function chainGeomNow(ax0) { const ep = orb.epiPush; const o = { rest: REST, edgeAt: ep && !ep.norm ? undefined : orb.edgeAt, reach: P.reach || 1, tilt: !editing, scale: orb.scale, ...(ep ? { epi: { cap: ep.cap, gmax: ep.gmax, pole: ep.pole, sat: 1 } } : null) }; chainGeomNow.o = o; return chainGeom(E, orb.axis || ax0, CHAIN_BASIS, o); }   // S29 epipush: the unscaled chain sets the scale (chain3d.js o.epi), norm = 0 the honest fixed scale
const meridian = () => { const g = chainGeomNow(axisOf(P.chainYaw, P.chainPitch)); return { A: g.e1, B: g.e2 }; };   // the chain plane: e1, e2 (its normal is the swirl axis)
const bandEnds = (T) => { let c = 0; const o = {}; for (const q of T) { c += q.rho; o[q.band] = c; } return o; };
// the chain's reach is set every frame so its tip sits on the visible edge of the dot shell (incl. growth and crests): kd = edge radius in the tip's direction / the tip's own length
let dsCur = 1;
// no joint may sit farther than 1.0 R from the centre: if an arm zig-zags out past the ball, the whole drawn chain is shrunk (about the nucleus) just enough that every joint is inside
function fitJoints(G, kd) { const Rw = 0.9 * REST * Math.max(0.3, orb && orb.scale || 1);   // S42 (owner 12-02 "the epicycle circles are way too big. cant they fit within the orb?"): the DRAWN chain is scaled as a whole (about the nucleus, so the tip keeps its direction) until every joint and every circle (|centre| + radius) is inside 0.9 R. Drawing only: the driver (chainGeom, the push's WHERE) is untouched and the push's size comes from the tokens (D-ORB-1202d). The calm chain fits at ~.9 of its driver size; the pole stretch (gmax 4) of a write shrinks it further.
   let m = 0; for (const j of G.J) m = Math.max(m, Math.hypot(j.cx, j.cy, j.cz) + j.len, Math.hypot(j.x, j.y, j.z)); return m * kd > Rw ? Rw / (m * kd) : 1; }
// proof-1202 c3 Codex #7b: the chain is drawn at its ACTUAL driver scale (1: the tip that pushes the surface is the tip that is drawn) at every moment, in every state. The old calm shrink (55 % -> 100 % with an instantaneous snap when an event arrived) was a separate animation with a discontinuity; the calm chain now simply has its true (short) arms.
function drawScale() {
  dsCur = 1; return dsCur;
}
let endCircHint = null, frontInfo = null;
function drawOverlay(cx, cy, Rpx, VM) {
  epiGeo = null; endCircHint = null; frontInfo = null; const A = P.epiAlpha, pr = (p) => project(VM, p, Rpx, cx, cy, CAMD), dep = (z) => 0.3 + 0.7 * Math.max(0, Math.min(1, (z + 1.2) / 2.4));   // parts behind the nucleus are dimmer
  const CLIPR = 1.05 * REST * Math.max(0.3, orb && orb.scale || 1);   // S42: the chain overlay is clipped to the orb silhouette plus a 5 % margin (the chain itself fits in 0.9 R, fitJoints)   // nothing is drawn farther than 1.1 R from the centre (S21 r14): the overlay stays on the ball
  const DEPTH_CUE = typeof location === 'undefined' || new URLSearchParams(location.search).get('depth') !== '0';   // s46 ?depth=0: the chain without depth cues (width / joint size / alpha by depth), for A/B
  const dn = (z) => Math.max(0, Math.min(1, (z + 1.2) / 2.4)), dsc = (z) => (DEPTH_CUE ? 0.55 + 0.9 * dn(z) : 1);   // s46 depth cue: 0 = far back .. 1 = near front; width / joint scale 0.55 (back) .. 1.45 (front)
  const poly = (pts, rgb, a, lw) => {   // 3D polyline through the one projection, front half bright, back half dim; s46: the stroke is cut into short runs whose width and alpha follow the run's depth (q[2]), front thicker / brighter, back thinner / dimmer (a dashed line stays one stroke)
    const chunk = DEPTH_CUE && ((typeof o.getLineDash === 'function' && o.getLineDash()) || []).length === 0 ? 6 : 1e9;
    for (const back of [true, false]) { o.beginPath(); let pen = false, n = 0, zs = 0, last = null;
      const flush = () => { if (n > 0) { const zm = zs / n, w = DEPTH_CUE ? 0.6 + 0.8 * dn(zm) : 1, al = DEPTH_CUE ? (back ? 0.2 + 0.25 * dn(zm) : 0.55 + 0.45 * dn(zm)) : (back ? 0.35 : 1); o.strokeStyle = `rgba(${rgb},${Math.min(1, a * al).toFixed(3)})`; o.lineWidth = lw * w; o.lineCap = 'round'; o.stroke(); o.lineCap = 'butt'; } o.beginPath(); n = 0; zs = 0; if (last) { o.moveTo(last[0], last[1]); pen = true; } };
      for (let k = 0; k < pts.length; k++) { const q = pr(pts[k]), isB = q[2] < 0; if (Math.hypot(pts[k][0], pts[k][1], pts[k][2]) > CLIPR || isB !== back) { if (chunk < 1e9) { flush(); last = null; pen = false; } else pen = false; continue; } pen ? o.lineTo(q[0], q[1]) : o.moveTo(q[0], q[1]); pen = true; zs += q[2]; n++; last = q; if (n >= chunk) flush(); }
      if (chunk < 1e9) { last = null; flush(); } else { o.strokeStyle = `rgba(${rgb},${(a * (back ? 0.35 : 1)).toFixed(3)})`; o.lineWidth = lw; o.stroke(); } } o.lineWidth = 1; };
  if (!P.epi) return;
  const G = chainGeomNow(axisOf(P.chainYaw, P.chainPitch)), ax = G.e1, u1 = G.e2, T = E.terms(), pen = E.pen, penD = E.tipDir(pen, T), R0 = E.rho0(), kd = G.kd * drawScale() * fitJoints(G, G.kd * dsCur),   // pen = polar angle the chain is EVALUATED at (folded to 0..pi: the sand is a surface of revolution about the travel axis); penD = the spatial angle it is DRAWN at (full 0..2pi)
   BE = bandEnds(T), rcol = hex(P.readColor).join(','), wcol = hex(P.writeColor).join(',');
  const dirP = (th, r) => [r * (Math.cos(th) * ax[0] + Math.sin(th) * u1[0]), r * (Math.cos(th) * ax[1] + Math.sin(th) * u1[1]), r * (Math.cos(th) * ax[2] + Math.sin(th) * u1[2])];   // a point at polar angle th (from the travel axis) and radius r, in the chain plane
  const alignedDel = () => 0;   // no gauge: every arm is drawn at its own true angle arg(c_k) + k (theta + Phi_k), the circles really turn   // constant gauge (rest direction -> shown angle): NO per-frame re-alignment, so every arm's own rotation stays visible
  // the chain is rotated rigidly about the nucleus so the tip lies on the surface at the shown angle; while editing the rotation eases (and freezes during a drag) so the handles do not slide under the cursor
  let del; if (drag && drag.type === 'handle') del = drag.del; else { const al = alignedDel(penD); if (editing && delCur != null) { let d = al - delCur; d = Math.atan2(Math.sin(d), Math.cos(d)); delCur += d * 0.25; } else delCur = al; del = delCur; }
  const SN = G.S, wq = (q) => [q[0] * ax[0] + q[1] * u1[0] + q[2] * SN[0], q[0] * ax[1] + q[1] * u1[1] + q[2] * SN[1], q[0] * ax[2] + q[1] * u1[2] + q[2] * SN[2]], P3f = (dl) => { const cd = Math.cos(dl), sd = Math.sin(dl); return (x, y, z = 0) => { const X = (x * cd - y * sd) * kd, Y = (x * sd + y * cd) * kd, Z = z * kd; return [X * ax[0] + Y * u1[0] + Z * SN[0], X * ax[1] + Y * u1[1] + Z * SN[1], X * ax[2] + Y * u1[2] + Z * SN[2]]; }; }, P3 = P3f(del);
  const planeXY = (x, y, dl = del) => { const cd = Math.cos(dl), sd = Math.sin(dl); return [(x * cd - y * sd) * kd, (x * sd + y * cd) * kd]; };
  const J = G.J, tipJ = J[J.length - 1];   // joints in 3D (arms lean out of the base plane), the last arm already stretched to the visible edge
  if (P.layers) for (const band of ['core', 'mantle']) { const Tb = E.upTo(T, band), pts = []; for (let i = -72; i <= 72; i++) { const th = (i / 72) * Math.PI; pts.push(dirP(th, E.radius(th, Tb) * kd)); } o.setLineDash([2, 5]); poly(pts, BAND[band](), 0.55, 1.2); o.setLineDash([]); }   // layers = term groups: the curve traced by the core alone, and by core + mantle (the full chain is the surface)
  // surface lines: the BLUE sand's radius r_read(theta) and the RED sand's r_write(theta) in the chain plane. They coincide at rest (a sphere) and part when an action hits.
  const prof = (fn) => { const pts = []; for (let i = -64; i <= 64; i++) { const th = (i / 64) * Math.PI; pts.push(dirP(th, fn(th, T) * kd)); } return pts; };
  const profR = prof((t) => E.radiusR(t, T)), profW = prof((t) => E.radiusW(t, T));
  if (P.curve) { poly(profR, rcol, 0.9 * A, 1.6); poly(profW, wcol, 0.9 * A, 1.6); }
  if (orb.epiPush && orb.epiPush.line && orb.shRing && orb.surfAt) {   // S16e RING FRONT LINE (epiringline, ringfront.js): the crest of the ring bank the piercing tip launches, drawn as a thin line on the skin from the contact outward (the newest front bright, the one before it dim): the dots alone could not carry it
    const es = orb.epiState && orb.epiState(), tt = es && es.tip, tl = tt ? Math.hypot(tt[0], tt[1], tt[2]) : 0, LN = orb.epiPush.line;
    if (tl > 1e-6) { const rf = ringFront((d) => orb.shRing(d, 1), [tt[0] / tl, tt[1] / tl, tt[2] / tl], { hmin: LN.hmin, n: LN.n }); frontInfo = rf.fronts.map((f) => ({ th: f.th, h: f.h }));
      rf.fronts.forEach((f, ix) => { const ok = f.pts.map((q) => frontAlpha(q.th, q.h, { hmin: LN.hmin }) > 0.05), at = (q) => { const r = orb.surfAt(q.d) * 0.83; return [r * q.d[0], r * q.d[1], r * q.d[2]]; }, segs = []; let cur = [];
        for (let k = 0; k < f.pts.length; k++) { if (ok[k]) cur.push(at(f.pts[k])); else if (cur.length) { segs.push(cur); cur = []; } } if (cur.length) segs.push(cur);
        if (segs.length && ok.every(Boolean)) segs[0].push(segs[0][0]); else if (segs.length > 1 && ok[0] && ok[ok.length - 1]) segs[0] = segs.pop().concat(segs[0]);   // a closed ring, or the piece that wraps round the start joined
        const al = Math.min(1, (ix === 0 ? 0.85 : 0.45) * frontAlpha(f.th, f.h, { hmin: LN.hmin })); for (const sg of segs) if (sg.length > 1) poly(sg, INK(), al, ix === 0 ? 1.9 : 1.2); }); } }
  // hover: the part of the surface this term shapes (ablation: radius with and without the term's ripple)
  const hq = hoverIdx >= 0 ? T.find((q) => q.idx === hoverIdx) : null;
  if (hq && editing) { const T2 = T.map((q) => (q === hq ? { ...q, dR: [0, 0], dW: [0, 0], amp: 0 } : q)), dl = [], mx = { v: 0 };
    for (let i = -64; i <= 64; i++) { const th = (i / 64) * Math.PI, d = Math.max(Math.abs(E.radiusR(th, T) - E.radiusR(th, T2)), Math.abs(E.radiusW(th, T) - E.radiusW(th, T2))); dl.push(d); mx.v = Math.max(mx.v, d); }
    const AMB = AMBER();
    if (mx.v < 1e-7) { o.setLineDash([4, 4]); poly(profR, AMB, 0.9, 2.2); o.setLineDash([]); }   // a term with no ripple sets the whole base size: the whole surface
    else { let run = []; const flush = () => { if (run.length > 1) poly(run, AMB, 0.95, 4.5); run = []; }; dl.forEach((d, i) => { if (d > 0.18 * mx.v) run.push(profR[i]); else flush(); }); flush(); } }
  // tip trace: z(theta) for theta 0..pi (the chain tip in its own plane) with thin links to the surface point at the same angle
  if (P.trace) { const pts = chainGeom.tipPath(E, orb.axis || G.S, CHAIN_BASIS, chainGeomNow.o, 48, kd / G.kd, 0.9 * REST * Math.max(0.3, orb && orb.scale || 1));   // owner 12-02: the SAME 3D chain as the circles (chain3d.js chainTipPath: tilt, pole stretch, epi scale), scaled by the same fit, so the drawn tip is always on the yellow line; the path is capped at 0.9 R
    poly(pts, AMBER(), 0.85, 1.6); }   // S21 r3: the tip's path = the sand's edge; the thin links to the surface are gone
  // ghost chains at 12 angles: the whole surface traced at once
  if (P.ghosts) for (let i = 0; i < 12; i++) { const th = 2 * Math.PI * (i + 0.5) / 12, Jg = E.chain(th, T), P3g = P3f(alignedDel(th)), pts = [P3g(0, 0)]; for (const l of Jg) pts.push(P3g(l.x, l.y)); poly(pts, INK(), 0.22 * Math.max(0.6, A), 1);
    const q = pr(pts[pts.length - 1]); o.fillStyle = `rgba(${AMBER()},0.7)`; o.beginPath(); o.arc(q[0], q[1], 2, 0, 6.2832); o.fill(); }
  const tip3 = P3(tipJ.x, tipJ.y, tipJ.z), tp = pr(tip3), links = [], bandPts = {}; let rimInfo = null;   // rimInfo (S16d): the drawn end circle's distance to the drawn tip, px, and the old camera-facing disc's, for the record
  for (let i = 0; i < J.length; i++) { const l = J[i], c3 = P3(l.cx, l.cy, l.cz), e3 = P3(l.x, l.y, l.z), c = pr(c3), e = pr(e3), rgb = l.tint ? (l.tint === 'R' ? rcol : wcol) : BAND[l.band](), pl = planeXY(l.x, l.y);
    links.push({ band: l.band, k: l.k, idx: l.idx, j: i, r: l.r * kd, cx: c[0], cy: c[1], x: e[0], y: e[1], c3, t3: e3, X: pl[0], Y: pl[1] });
    (bandPts[l.band] = bandPts[l.band] || []).push({ c, e, r: l.r * kd * Rpx, c3, rr: l.r * kd, i });
    const hot = editing && l.idx === hoverIdx;
    if (P.circles) { const U = wq(l.qu), Vv = wq(l.qv), d3 = [e3[0] - c3[0], e3[1] - c3[1], e3[2] - c3[2]], ra = Math.hypot(...d3), th = Math.atan2(d3[0] * Vv[0] + d3[1] * Vv[1] + d3[2] * Vv[2], d3[0] * U[0] + d3[1] * U[1] + d3[2] * U[2]), arc = [];   // S21 r14: a cycle's circle is only a short faint arc around its own joint (centred on the previous joint, through this joint), clipped to the ball; the arm itself is the solid segment
      for (let k = -8; k <= 8; k++) { const a = th + (k / 8) * 0.55; arc.push([c3[0] + ra * (Math.cos(a) * U[0] + Math.sin(a) * Vv[0]), c3[1] + ra * (Math.cos(a) * U[1] + Math.sin(a) * Vv[1]), c3[2] + ra * (Math.cos(a) * U[2] + Math.sin(a) * Vv[2])]); }
      poly(arc, rgb, Math.min(1, (hot ? 1.0 : 0.22) * A), hot ? 3.2 : 1.1); }   // S42: the circles are faint; the arms and joints below stay clear
    if (P.circles && orb.epiPush && i === J.length - 1) {   // S16b epipush: while an event drives the END circle it is drawn WHOLE (the circle the tip rides), FACING THE CAMERA (the arm's own plane is often edge-on and drew a needle), bright, in the colour of the kind that drives it, its stroke growing with its scale (1 px at rest, 4 px at x3); its read axis (along the arm) and write axis (across it) are drawn as faint diameters, the driven one brighter, so 'the write axis scales up' is visible. The calm (unscaled) circle stays the short arc above.
      const qe = T[T.length - 1] && T[T.length - 1].epi;
      if (qe && qe.m > 1.03) { const dd = [e3[0] - c3[0], e3[1] - c3[1], e3[2] - c3[2]], ra2 = Math.hypot(dd[0], dd[1], dd[2]), Rv = VM[0], Uv = VM[1], wAct = qe.w >= qe.r;
        // S16d TIP ON THE RIM: the circle is drawn in a plane that contains the ARM (centre = the joint, radius = the arm, so the drawn tip sits exactly on the drawn rim), turned as far toward the camera as that allows (its normal = the view axis minus its part along the arm: a face-on circle when the arm lies across the view, a thin ellipse as the arm swings toward the camera); only when the arm points at the camera (every plane through it is edge-on) the old camera-facing disc is used, and a thin ellipse gets a faint camera-facing disc beside it that says how big the circle is
        endCircHint = { c: [c3[0], c3[1], c3[2]], r: ra2 }; const rf = rimFrame(dd, VM[2]), nl = rf.sin, RIM = rf.rim; const A1 = wq(l.qu), A2 = wq(l.qv);   // proof-1202 c3 Codex #3: the end circle and its component axes ALWAYS use the arm's physical basis (qu, qv), the same as the inner circles (the camera-dependent rimFrame plane is no longer substituted); its true projection has the tip on its rim
        const bRead = l.psi + l.beta, at = (a, r2) => [0, 1, 2].map((j2) => c3[j2] + r2 * (Math.cos(a) * A1[j2] + Math.sin(a) * A2[j2])), atB = (a, r2) => [0, 1, 2].map((j2) => c3[j2] + r2 * (Math.cos(a) * Rv[j2] + Math.sin(a) * Uv[j2])), circ = [], circB = [];
        for (let k = 0; k <= 96; k++) { circ.push(at(2 * Math.PI * k / 96, ra2)); circB.push(atB(2 * Math.PI * k / 96, ra2)); }
        const segD = (a_, b_) => { const ex = b_[0] - a_[0], ey = b_[1] - a_[1], l2 = ex * ex + ey * ey, t = l2 > 0 ? Math.max(0, Math.min(1, ((tp[0] - a_[0]) * ex + (tp[1] - a_[1]) * ey) / l2)) : 0; return Math.hypot(a_[0] + t * ex - tp[0], a_[1] + t * ey - tp[1]); }, polyD = (pts) => { let m = 1e9, pp = pr(pts[0]); for (let k = 1; k < pts.length; k++) { const qq = pr(pts[k]); m = Math.min(m, segD(pp, qq)); pp = qq; } return m; };
        const EDGE = 0.259, EDGE_HI = 0.4, MINOR = 0.5, GHOST = false, edge = nl < EDGE, eb2 = 0;   // S16f (Codex 4): the enlarged minimum-minor ellipse for an edge-on circle is gone: the true projection is always drawn (a thin ellipse or a bar when the plane is edge-on, the tip on its rim).
        let circE = null;   // eb2: the edge-on blend, 0 above sin .4 (24 deg: a 2.5 : 1 ellipse reads as an ellipse), 1 below sin .259 (15 deg), so the exact thin ellipse hands over to the faint minimum-minor ellipse without a pop (two reviewers still saw a bold 12 x 150 px needle at sin .283)
           // GHOST (S16e): the faint camera-facing disc beside a thin ellipse (S16d) is off: two reviewers called it a second circle that misses the tip ring
           // S16e EDGE-ON: the arm's plane within 15 deg of the view axis (sin < .259: the ellipse the tip rides is a bar): the circle is drawn as a faint ellipse with a minimum minor axis (.5 of the major) in the plane through the centre, major axis across the arm's screen direction, minor axis along it; the true thin rim stays as a quiet line
        if (eb2 > 0.02) { const ee = edgeEllipse(dd, VM[2], MINOR, Uv); circE = [];
          for (let k2 = 0; k2 <= 96; k2++) { const a = 2 * Math.PI * k2 / 96; circE.push([0, 1, 2].map((j2) => c3[j2] + ra2 * (Math.cos(a) * ee.A[j2] + Math.sin(a) * ee.B[j2]))); } }
        rimInfo = { err: polyD(circ), errBill: polyD(circB), sinG: nl, rim: RIM, r: ra2, edge, soft: +eb2.toFixed(3), ...(circE ? { errEdge: polyD(circE) } : null) };
        const flat = (pts, rgb2, a2, lw2) => { o.beginPath(); pts.forEach((p3, k) => { const q2 = pr(p3); k ? o.lineTo(q2[0], q2[1]) : o.moveTo(q2[0], q2[1]); }); o.strokeStyle = `rgba(${rgb2},${a2.toFixed(3)})`; o.lineWidth = lw2; o.stroke(); o.lineWidth = 1; };   // constant alpha: the front / back dimming of poly() faded the whole circle when its centre sat behind the ball
        if (GHOST && RIM && nl < 0.55 && !edge) flat(circB, wAct ? wcol : rcol, Math.min(1, 0.45 * A), 1.4);   // a thin ellipse: the camera-facing disc of the same radius, faint, says how big the circle is
        if (circE) flat(circE, wAct ? wcol : rcol, Math.min(1, 0.6 * A * eb2), 1.6); if (RIM || eb2 < 0.98) flat(circ, wAct ? wcol : rcol, Math.min(1, (0.5 - 0.3 * eb2) * A), Math.min(4, 1 + 1.5 * (qe.m - 1)) * (1 - eb2) + 1.1 * eb2);
        flat([at(bRead, -ra2), at(bRead, ra2)], rcol, Math.min(1, (wAct ? 0.4 : 0.9) * A), wAct ? 1.2 : 2); flat([at(bRead + Math.PI / 2, -ra2), at(bRead + Math.PI / 2, ra2)], wcol, Math.min(1, (wAct ? 0.9 : 0.4) * A), wAct ? 2 : 1.2); } }    if (lkHit(l)) { const tc = hex(termColor(l.idx)).join(','); poly(circle3(c3, l.r * kd, wq(l.qu), wq(l.qv), 64), tc, P.circles ? 1 : Math.min(1, 2 * A + 0.1), P.circles ? 5 : 1.4); o.strokeStyle = `rgba(${tc},${P.circles ? 1 : Math.min(1, 2 * A + 0.1)})`; o.lineWidth = P.circles ? 2.5 : 1.2; o.beginPath(); o.moveTo(c[0], c[1]); o.lineTo(e[0], e[1]); o.stroke(); o.lineWidth = 1; }   // linked hover: this term, in its colour
    { const al = Math.max(0.85, Math.min(1, A + 0.15)) * dep(e[2]); o.strokeStyle = `rgba(${rgb},${al})`; o.fillStyle = `rgba(${rgb},${al})`; o.lineCap = 'round'; const zz = (c[2] + e[2]) / 2, sw = dsc(zz), sj = dsc(e[2]); o.lineWidth = (i === 0 ? 3 : 2.6) * sw; o.beginPath(); o.moveTo(c[0], c[1]); o.lineTo(e[0], e[1]); o.stroke(); o.lineCap = 'butt'; o.lineWidth = 1; o.beginPath(); o.arc(e[0], e[1], (i === 0 ? 3.6 : 3) * sj, 0, 6.2832); o.fill(); }   // S21 r2: every arm is always drawn, true length, round-capped with a joint dot so a short (idle: zero) arm is still a readable mark
    { const u0 = Math.cos(l.psi + l.beta), u1 = Math.sin(l.psi + l.beta), bs = l.mx - l.ox, q1 = [l.cx + l.rho * bs * u0, l.cy + l.rho * bs * u1], q2 = [q1[0] + l.rho * l.ox * u0, q1[1] + l.rho * l.ox * u1], q3 = [q2[0] - l.rho * l.oy * u1, q2[1] + l.rho * l.oy * u0], seg = (A0, B0, col) => { const a0 = pr(P3(A0[0], A0[1])), b0 = pr(P3(B0[0], B0[1])); if (Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) < 1.5) return; o.strokeStyle = `rgb(${col})`; o.lineWidth = 6; o.lineCap = 'butt'; o.beginPath(); o.moveTo(a0[0], a0[1]); o.lineTo(b0[0], b0[1]); o.stroke(); o.lineWidth = 1; };
      void seg; void q3; }   // S21 r14: the old read / write force segments (the 'forces in the chain' stubs) are no longer drawn: they could run far outside the ball and are not the real driver; the arms themselves are   // S21 r4: the forces IN the chain. Each arm = rest part (ink) + READ push x along the arm (read colour, a stretch) + WRITE push y across the arm (write colour, a swing); the joint is where the last segment ends. Only real actions make x, y non-zero.
    if (lkHit(l)) { o.strokeStyle = termColor(l.idx); o.lineWidth = P.circles ? 3 : 1.4; o.beginPath(); o.arc(e[0], e[1], 10, 0, 6.2832); o.stroke(); o.lineWidth = 1; }
  }
  // the tip's read (x) and write (y) markers ON the blue and red surfaces at the shown angle
  const mk = (r, rgb) => { const q = pr(dirP(penD, r * kd)); o.fillStyle = `rgb(${rgb})`; o.strokeStyle = lightUI ? '#fff' : '#000'; o.lineWidth = 1.5; o.beginPath(); o.arc(q[0], q[1], 4.4, 0, 6.2832); o.fill(); o.stroke(); o.lineWidth = 1; return q; };
  void mk;   // S21 r14: the old read / write markers sat at the old surface-profile radius (could be far outside the ball): removed, the tip ring is the marker
  { const qt = orb.epiPush && T[T.length - 1] && T[T.length - 1].epi, big = qt && qt.m > 1.03; if (big) { o.strokeStyle = 'rgba(255,255,255,0.9)'; o.lineWidth = 1.6; o.beginPath(); o.arc(tp[0], tp[1], 13, 0, 6.2832); o.stroke(); }   // S16b epipush: while the end circle is driven the tip ring is larger and has a white halo (the magenta ring vanished on magenta dots and was 3-4 px)
    o.strokeStyle = TIPCOL; o.lineWidth = big ? 3 : 2.2; o.beginPath(); o.arc(tp[0], tp[1], big ? 10 : 7.5, 0, 6.2832); o.stroke(); o.lineWidth = 1; }   // the tip ring: pure magenta (the pixel test finds the drawn tip by this colour)
  if (P.joints) {   // layer labels
    // layer labels, each leader line ends ON its own circle: core = the core circle (deep inside), mantle = a mantle circle, crust = the tip ring. Slots are sorted by anchor height so leader lines never cross.
    o.font = '11px ui-sans-serif,system-ui,sans-serif'; const labX = Math.min(W - 84, cx + Rpx * 1.02 + 16), anc = [];
    const rightmost = (g) => { const pts = circle3(g.c3, g.rr, ax, u1, 72).map(pr); let b = pts[0]; for (const q of pts) if (q[0] > b[0]) b = q; return b; };
    const core = (bandPts.core || [])[0], man = (bandPts.mantle || [])[Math.floor(((bandPts.mantle || []).length - 1) / 2)];
    const mem = (i) => (E.memOf ? memLabel(E.memOf(i, J.length)) : '');   // S42: each label says that circle's memory on the ladder
    if (core) anc.push({ b: 'core', t: `core · ${mem(0)} memory`, q: rightmost(core) }); if (man) anc.push({ b: 'mantle', t: `mantle · ${mem(man.i)} memory`, q: rightmost(man) }); if (bandPts.crust) anc.push({ b: 'crust', t: `end · ${mem(J.length - 1)} memory`, q: [tp[0] + 6.5, tp[1]] });
    anc.sort((a, b) => a.q[1] - b.q[1]); const y0 = cy - 56;
    anc.forEach((a, i2) => { const lx = labX, ly = y0 + i2 * 26, rgb = BAND[a.b]();
      o.strokeStyle = `rgba(${rgb},0.85)`; o.lineWidth = 1.2; o.beginPath(); o.moveTo(a.q[0], a.q[1]); o.lineTo(lx - 6, ly - 4); o.lineTo(lx - 2, ly - 4); o.stroke(); o.lineWidth = 1; o.fillStyle = `rgb(${rgb})`; o.beginPath(); o.arc(a.q[0], a.q[1], 3, 0, 6.2832); o.fill();
      o.strokeStyle = lightUI ? '#fff' : '#000'; o.beginPath(); o.arc(a.q[0], a.q[1], 3, 0, 6.2832); o.stroke(); o.fillStyle = `rgb(${rgb})`; o.fillText(a.t, lx, ly); }); }
  if (P.nucleus) { o.fillStyle = lightUI ? '#1b2530' : '#fff'; o.beginPath(); o.arc(cx, cy, 3.2, 0, 6.2832); o.fill(); o.strokeStyle = `rgba(${INK()},0.6)`; o.beginPath(); o.arc(cx, cy, 6, 0, 6.2832); o.stroke(); }
  const thq = pr(dirP(penD, REST * 1.2));   // (kept for the geometry record only: nothing is drawn, the tip ring is the marker)
  const crestAt = (th, kind) => { const r = (kind === 'R' ? E.radiusR(th, T) : E.radiusW(th, T)) * kd, q = pr(dirP(th, r)); return { x: q[0], y: q[1], back: q[2] < 0 }; };   // the exact spot on the blue / red surface at polar angle th from the travel pole (stage px)
  const geo = { crestAt, nucleus: [cx, cy], tip: [tp[0], tp[1]], tip3, links, kd, rpx: Rpx, rho0: R0, depths: E.depths(), pen: penD, ax, u1, joints: J, bandPts, del, VM, cx, cy, Rpx, cam: CAMD, rim: rimInfo, ...(frontInfo ? { front: frontInfo } : null), ...(orb.geom && orb.geom.fit !== undefined ? { fit: orb.geom.fit } : null), thetaH: { q: thq, X: Math.sin(penD) * 0 + Math.cos(penD) * REST * 1.2, Y: Math.sin(penD) * REST * 1.2 }, pin: null, ringR: 0 };
  if (editing && dragMode === 'orient') {   // orientation gizmo: a ring around the nucleus (spin the chain frame about the view axis) and a pole pin on the chain axis (drag to tip the chain frame, trackball-style)
    const pin = pr(ax.map((v) => v * REST * 1.3)), ringR = Rpx * 1.3, gc = `rgba(${AMBER()},`; geo.pin = pin; geo.ringR = ringR;
    o.strokeStyle = gc + '0.45)'; o.setLineDash([6, 5]); o.lineWidth = 2; o.beginPath(); o.arc(cx, cy, ringR, 0, 6.2832); o.stroke(); o.setLineDash([]); o.lineWidth = 1;
    o.strokeStyle = gc + '0.8)'; o.lineWidth = 1.6; o.beginPath(); o.moveTo(cx, cy); o.lineTo(pin[0], pin[1]); o.stroke(); o.lineWidth = 1; o.fillStyle = gc + '1)'; o.beginPath(); o.arc(pin[0], pin[1], 7, 0, 6.2832); o.fill(); o.fillStyle = '#000'; o.font = 'bold 9px sans-serif'; o.fillText('N', pin[0] - 3.5, pin[1] + 3.3);
    o.fillStyle = gc + '0.9)'; o.font = '10px ui-sans-serif,system-ui,sans-serif'; o.fillText('chain orientation (drag the pin or ring: moves the waves)', cx - ringR + 4, cy + ringR + 14);
  }
  if (editing && hq) drawHoverTip(links.find((l) => l.idx === hoverIdx), hq);
  if (editing) {   // numbered handles: 10px dot, 22px halo, number labels fanned out so clustered crust arms stay readable; the selected arm is drawn last and brightest
    const live = dragMode !== 'orient', placed = [], order = links.slice().sort((a, b) => (a.idx === selIdx) - (b.idx === selIdx));
    if (drag && drag.type === 'handle' && drag.moved && drag.oldTip) {   // ghost of the arm as it was when the drag began
      const rgb = BAND[drag.band](); o.strokeStyle = `rgba(${rgb},0.55)`; o.setLineDash([4, 4]); o.lineWidth = 2; o.beginPath(); o.moveTo(drag.oldBase[0], drag.oldBase[1]); o.lineTo(drag.oldTip[0], drag.oldTip[1]); o.stroke(); o.setLineDash([]); o.lineWidth = 1.5; o.beginPath(); o.arc(drag.oldTip[0], drag.oldTip[1], 6, 0, 6.2832); o.stroke(); o.lineWidth = 1; }
    o.font = 'bold 11px ui-sans-serif,system-ui,sans-serif'; o.textAlign = 'center'; o.textBaseline = 'middle';
    for (const l of order) { const rgb = BAND[l.band](), sel = l.idx === selIdx, hot = l.idx === hoverIdx || (drag && drag.idx === l.idx), n = String(l.idx + 1);
      let la = -0.8, lx = 0, ly = 0; for (let t = 0; t < 12; t++) { lx = l.x + 17 * Math.cos(la); ly = l.y + 17 * Math.sin(la); if (!placed.some((p) => Math.hypot(p[0] - lx, p[1] - ly) < 13)) break; la += 0.55; } placed.push([lx, ly]);
      if (live) { o.fillStyle = `rgba(${rgb},${sel ? 0.4 : hot ? 0.32 : 0.16})`; o.beginPath(); o.arc(l.x, l.y, 11, 0, 6.2832); o.fill(); o.strokeStyle = sel ? '#fff' : `rgba(${rgb},${hot ? 1 : 0.7})`; o.lineWidth = sel ? 2.2 : 1.2; o.stroke(); o.lineWidth = 1; }
      o.fillStyle = `rgb(${rgb})`; o.strokeStyle = lightUI ? '#fff' : '#000'; o.lineWidth = 1.6; o.beginPath(); o.arc(l.x, l.y, sel ? 6 : 5, 0, 6.2832); o.fill(); o.stroke(); o.lineWidth = 1;
      o.fillStyle = lightUI ? 'rgba(255,255,255,.88)' : 'rgba(8,10,14,.82)'; o.beginPath(); o.arc(lx, ly, 7.5, 0, 6.2832); o.fill(); o.strokeStyle = sel ? '#ffc446' : `rgba(${rgb},.9)`; o.lineWidth = sel ? 1.8 : 1; o.stroke(); o.lineWidth = 1; o.fillStyle = sel ? (lightUI ? '#7a5500' : '#ffc446') : (lightUI ? '#111' : '#fff'); o.fillText(n, lx, ly + 0.5); }
    o.textAlign = 'start'; o.textBaseline = 'alphabetic'; }
  epiGeo = geo;
  if (P.inset && W > 560) drawInset(J);
}
function drawHoverTip(l, q) {
  if (!l) return; const w = 214, h = 74, x0 = Math.min(W - w - 10, Math.max(8, l.x + 16)), y0 = Math.min(H - h - 10, Math.max(8, l.y - h - 8));
  o.fillStyle = lightUI ? 'rgba(255,255,255,0.94)' : 'rgba(14,18,26,0.94)'; o.fillRect(x0, y0, w, h); o.strokeStyle = `rgba(${BAND[q.band]()},0.9)`; o.strokeRect(x0 + .5, y0 + .5, w, h);
  o.font = '11px ui-monospace,Menlo,monospace'; o.fillStyle = `rgb(${BAND[q.band]()})`; const sp = (q.w).toFixed(2);
  o.fillText(`${q.band} · term ${q.idx + 1} · k = ${q.k}`, x0 + 8, y0 + 16); o.fillStyle = lightUI ? '#243' : '#cfd6e4';
  o.fillText(`radius ${(q.rho / E.rho0()).toFixed(3)} R   phase ${q.psi * 180 / Math.PI | 0}°`, x0 + 8, y0 + 32); o.fillText(`speed ${sp} rad/s   tone ${q.amp.toFixed(2)}`, x0 + 8, y0 + 46); o.fillText(`axis weight read ${q.wr.toFixed(2)} / write ${q.ww.toFixed(2)}`, x0 + 8, y0 + 60);
}
// ---- zoom on the whole chain: the core circle IS the first epicycle (centred on the nucleus, J[0]); each next circle is centred on the previous arm tip. Magnified about the on-orb size, clearly labelled as magnified ----
function drawInset(J) {
  const sz = 190, x0 = W - sz - 12, y0 = 78, dk = lightUI ? '40,50,65' : '200,210,230'; o.fillStyle = lightUI ? 'rgba(255,255,255,0.85)' : 'rgba(8,10,14,0.78)'; o.fillRect(x0, y0, sz, sz); o.strokeStyle = `rgba(${INK()},0.18)`; o.strokeRect(x0 + .5, y0 + .5, sz, sz);
  const pts = J; let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9; for (const l of pts) for (const [px, py, r] of [[l.cx, l.cy, l.r], [l.x, l.y, 0]]) { mnx = Math.min(mnx, px - r); mxx = Math.max(mxx, px + r); mny = Math.min(mny, py - r); mxy = Math.max(mxy, py + r); }
  const span = Math.max(mxx - mnx, mxy - mny, 1e-3), sc = (sz - 40) / span, mag = sc / (REST * 0 + 1) / (epiGeo ? (epiGeo.kd * 0 + 1) : 1);
  // on-orb scale: 1 unit of the chain = kd * Rpx pixels; the inset draws 1 unit = sc pixels
  const onOrb = epiGeo ? epiGeo.kd * (epiGeo.rpx || 1) : 1, mg = sc / Math.max(onOrb, 1e-6), cxm = (mnx + mxx) / 2, cym = (mny + mxy) / 2;
  const del = epiGeo ? epiGeo.del : 0, cdl = Math.cos(del), sdl = Math.sin(del), X = (x, y) => x0 + sz / 2 + ((x - cxm) * cdl - (y - cym) * sdl) * sc, Y = (x, y) => y0 + sz / 2 + 8 - ((x - cxm) * sdl + (y - cym) * cdl) * sc;
  o.save(); o.beginPath(); o.rect(x0, y0, sz, sz); o.clip();
  for (const l of pts) { const rgb = BAND[l.band](); o.strokeStyle = `rgba(${rgb},0.9)`; o.lineWidth = 1.2; o.beginPath(); o.arc(X(l.cx, l.cy), Y(l.cx, l.cy), l.r * sc, 0, 6.2832); o.stroke();
    o.lineWidth = 1.6; o.beginPath(); o.moveTo(X(l.cx, l.cy), Y(l.cx, l.cy)); o.lineTo(X(l.x, l.y), Y(l.x, l.y)); o.stroke(); o.fillStyle = `rgb(${rgb})`; o.beginPath(); o.arc(X(l.x, l.y), Y(l.x, l.y), 2.4, 0, 6.2832); o.fill(); }
  o.restore(); o.fillStyle = `rgba(${dk},0.9)`; o.font = '10px ui-monospace,Menlo,monospace'; o.fillText('chain zoom: every circle turns on its own', x0 + 6, y0 + 12); { let lx = x0 + 6; for (const b of ['core', 'mantle', 'crust']) { o.fillStyle = `rgb(${BAND[b]()})`; o.fillRect(lx, y0 + 18, 7, 7); o.fillStyle = `rgba(${dk},0.9)`; o.fillText(b, lx + 10, y0 + 25); lx += 62; } } o.fillText(`MAGNIFIED about ${Math.max(1, Math.round(mg))}x`, x0 + 6, y0 + sz - 6);
}
// ---- waveform chart: the tip's read (x, blue) and write (y, red) over time, scrolling; a faint link from the tip to the chart's current point ----
let cLo = 0.2, cHi = 1.1;
function drawChart() {
  const w = Math.min(470, W - 24), h = 124, x0 = 12, y0 = H - h - 12, T = 12, dk = lightUI ? '40,50,65' : '200,210,230', hs = E.hist.filter((q) => E.t - q.t <= T && q.t <= E.t);
  o.fillStyle = lightUI ? 'rgba(255,255,255,0.82)' : 'rgba(8,10,14,0.74)'; o.fillRect(x0, y0, w, h); o.strokeStyle = `rgba(${INK()},0.15)`; o.strokeRect(x0 + .5, y0 + .5, w, h);
  o.fillStyle = `rgba(${dk},0.85)`; o.font = '10px ui-monospace,Menlo,monospace'; o.fillText('chain tip over time: read x, write y', x0 + 6, y0 + 12);
  if (hs.length < 2) return; let lo = 1e9, hi = -1e9; for (const q of hs) { lo = Math.min(lo, q.x, q.y); hi = Math.max(hi, q.x, q.y); } lo -= 0.05; hi += 0.05; if (hi - lo < 0.5) { const m = (hi + lo) / 2; lo = m - 0.25; hi = m + 0.25; }
  cLo += 0.08 * (lo - cLo); cHi += 0.08 * (hi - cHi); const px0 = x0 + 8, px1 = x0 + w - 8, py0 = y0 + 20, py1 = y0 + h - 8, X = (t) => px1 - ((E.t - t) / T) * (px1 - px0), Y = (v) => py1 - ((v - cLo) / (cHi - cLo)) * (py1 - py0);
  o.strokeStyle = `rgba(${INK()},0.1)`; for (let g = 0; g <= 4; g++) { const yy = py0 + (g / 4) * (py1 - py0); o.beginPath(); o.moveTo(px0, yy); o.lineTo(px1, yy); o.stroke(); }
  const rc = hex(P.readColor).join(','), wc = hex(P.writeColor).join(',');
  for (const [key, col] of [['x', rc], ['y', wc]]) { o.strokeStyle = `rgb(${col})`; o.lineWidth = 1.8; o.beginPath(); hs.forEach((q, i) => { const xx = X(q.t), yy = Y(q[key]); i ? o.lineTo(xx, yy) : o.moveTo(xx, yy); }); o.stroke(); o.lineWidth = 1; }
  const last = hs[hs.length - 1], cur = [['x', rc], ['y', wc]].map(([k, col]) => ({ p: [X(last.t), Y(last[k])], col }));
  for (const c of cur) { o.fillStyle = `rgb(${c.col})`; o.beginPath(); o.arc(c.p[0], c.p[1], 3.2, 0, 6.2832); o.fill();
  }
  { const gl = null; if (gl) { o.strokeStyle = `rgba(${gl.rgb},${gl.a})`; o.lineWidth = 3; o.strokeRect(x0 + .5, y0 + .5, w, h); o.lineWidth = 1; } }
  o.fillStyle = `rgba(${dk},0.5)`; o.fillText('-12 s', px0, y0 + h - 1); o.fillText('now', px1 - 18, y0 + h - 1);
}
function drawBars() {   // optional: |c_k| of every term of the chain (default off)
  const T = E.terms(), cm = T.map((q) => E.cmag(q)), mx = Math.max(...cm.slice(1), 1e-6), bw = 12, x0 = 12, y0 = 70, hB = 44;
  o.fillStyle = lightUI ? 'rgba(255,255,255,0.8)' : 'rgba(8,10,14,0.72)'; o.fillRect(x0, y0, T.length * (bw + 2) + 10, hB + 16);
  T.forEach((q, i) => { const hh = i === 0 ? hB : Math.max(1, (cm[i] / mx) * hB * 0.9); o.fillStyle = `rgba(${BAND[q.band]()},0.9)`; o.fillRect(x0 + 5 + i * (bw + 2), y0 + 6 + hB - hh, bw, hh); });
}
function drawLegend() {
  const L = ['Every circle is its own phasor: x = read, y = write; each turns at its own speed.', 'The orb surface is the curve the chain tip traces.', 'Core / mantle / crust = low / mid / high harmonics.'];
  o.font = '11px ui-sans-serif,system-ui,sans-serif'; o.textAlign = 'right'; o.fillStyle = `rgba(${lightUI ? '40,50,65' : '200,210,230'},0.85)`; L.forEach((t, k) => o.fillText(t, W - 12, 20 + k * 14)); o.textAlign = 'left';
}
// ---------------- panel graphics: the at-a-glance card, live badges, micro-visuals ----------------
const glc = document.getElementById('glc'), gg = glc.getContext('2d'), badgesEl = document.getElementById('badges'); let badgeT = 0, microN = 0;
function drawPanelViz() {
  const T = E.terms(), pen = E.pen, J = E.chain(pen, T), cw = glc.width / 2, rgbR = hex(P.readColor).join(','), rgbW = hex(P.writeColor).join(',');
  gg.setTransform(2, 0, 0, 2, 0, 0); gg.clearRect(0, 0, glc.width, glc.height);
  section(gg, 0, 0, cw, 168, { E, T, J, pen, light: false, rgbR, rgbW, big: false });
  const tot = Math.max(1, P.NR + P.NW), bw = cw - 16, fr = P.NR / tot; gg.fillStyle = `rgb(${rgbR})`; gg.fillRect(8, 176, bw * fr, 7); gg.fillStyle = `rgb(${rgbW})`; gg.fillRect(8 + bw * fr, 176, bw * (1 - fr), 7);
  gg.fillStyle = 'rgba(200,210,230,0.85)'; gg.font = '9px ui-sans-serif,system-ui,sans-serif'; gg.fillText(`read ${(100 * fr).toFixed(0)}%`, 8, 193); gg.textAlign = 'right'; gg.fillText(`write ${(100 * (1 - fr)).toFixed(0)}%`, cw - 8, 193); gg.textAlign = 'left';
  const now = performance.now(); microN++;
  if (microN % 6 === 0 || micros.some((m) => m.kind === 'spin')) { const D = E.depths(); for (const m of micros) { if (m.kind !== 'spin' && microN % 6 !== 0) continue;
    micro(m.c, m.kind, m.kind === 'rings' ? { rc: D.rc, tm: P.tMantle, tc: P.tCrust, hot: m.hot } : m.kind === 'gain' ? { band: m.band, gain: P['g' + m.band[0].toUpperCase() + m.band.slice(1)] } : m.kind === 'dir' ? { dir: P.chainDir === 'reverse' ? -1 : 1 } : { speed: P.wspeed * (P.chainDir === 'reverse' ? -1 : 1) }, now); } }
  if (now - badgeT > 250) { badgeT = now; const s = orb ? orb.stats() : null, k = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1) + 'k' : String(n | 0));
    badgesEl.innerHTML = `<span class="bd r">read ${k(P.NR)}</span><span class="bd w">written ${k(P.NW)}</span><span class="bd">rate ${s ? s.readRate.toFixed(0) : 0} / ${s ? s.writeRate.toFixed(0) : 0} tok/s</span><span class="bd">${E.activeWaves()} wave${E.activeWaves() === 1 ? '' : 's'}</span><span class="bd">${fps.toFixed(0)} fps</span>${paused ? '<span class="bd hot">frozen</span>' : ''}${E.spec ? '<span class="bd hot">custom chain</span>' : ''}`;
  }
}
function drawSide() { const T = E.terms(), J = E.chain(E.pen, T); section(o, W - 268, H - 268, 256, 256, { E, T, J, pen: E.pen, light: lightUI, rgbR: hex(P.readColor).join(','), rgbW: hex(P.writeColor).join(','), big: true }); }
// ---------------- the epicycle editor (Edit chain mode) ----------------
const edEl = document.getElementById('editor'), editBtn = document.getElementById('editToggle'), D2Rr = Math.PI / 180, bannerEl = document.getElementById('edBanner'), badgeEl = document.getElementById('dragBadge');
const copyText = async (s, msg) => { try { await navigator.clipboard.writeText(s); toast(msg); } catch (e) { const ta = document.createElement('textarea'); ta.value = s; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); toast(msg); } catch (e2) { toast('copy failed'); } ta.remove(); } };
const chainJSON = () => { const ob = E.exportChain(); ob.frame = { yaw: P.chainYaw, pitch: P.chainPitch, dir: P.chainDir, penDeg: P.penAng }; return ob; };
function applyChainText(txt) { const a = txt.indexOf('{'), b = txt.lastIndexOf('}'); const ob = JSON.parse(txt.slice(a, b + 1)); E.importChain(ob); if (ob.frame) { for (const [id, v] of [['chainYaw', ob.frame.yaw], ['chainPitch', ob.frame.pitch], ['chainDir', ob.frame.dir], ['penAng', ob.frame.penDeg]]) if (v !== undefined && id in DEFS) { P[id] = v; syncUI(id); } } if (!editing) setEditing(true); selIdx = Math.min(selIdx, E.spec.length - 1); rebuildAll(); hist.checkpoint(); updHist(); writeHash(); toast('chain loaded: ' + E.spec.length + ' terms'); }
let selIdx = 0, dragMode = 'tip', rowEls = [];
const MODE_HINT = { tip: 'Drag a numbered dot: its arm follows the cursor (radius and phase). Hold Alt for free angles, otherwise phase snaps to 15°.', phase: 'Drag a dot: the arm turns, its radius stays. Hold Alt for free angles, otherwise phase snaps to 15°.', orient: 'Drag the N pin or the ring: re-aims the whole chain frame, which moves every wave.' };
edEl.innerHTML = `<div class="ed-top"><b>Editing chain</b><button id="edUndo" title="Undo (Cmd-Z)">Undo</button><button id="edRedo" title="Redo (Shift-Cmd-Z)">Redo</button><span class="menuw"><button id="edShare">Share ▾</button><div id="edMenu"><button data-s="copy">Copy JSON</button><button data-s="paste">Paste JSON…</button><button data-s="claude">Copy for AI</button><div id="edPasteBox" style="display:none"><textarea id="edPasteTa" rows="5" placeholder="paste chain JSON here"></textarea><button id="edApply">Apply</button></div></div></span></div>
<div class="ed-sec">Arms <span class="dim">click a chip, or a numbered dot on the orb</span></div><div id="strip" class="strip"></div>
<div id="card"></div>
<div class="ed-sec">Timeline <span class="dim">last 30 s, ticks = actions (read, write, in their own colours), click or drag to scrub</span></div>
<div class="ed-tl"><button id="edPlay"></button><button id="edStep" title="Pause, then walk one stage at a time (same as Step stage in Alt views)">Step</button><button id="edNext" title="Make the next action (same as Next event in Alt views)">Next action</button><span id="edTime">t 0.0 s</span></div><canvas id="edTl" height="46"></canvas>
<div class="ed-vw"><span class="dim">View from</span><button data-v="face">front</button><button data-v="edge">side</button><button data-v="axis">top</button></div>
<div class="ed-tg"><label><input type="checkbox" data-t="trace"> tip trace</label><label><input type="checkbox" data-t="side"> side diagram</label><label><input type="checkbox" data-t="ghosts"> ghosts</label></div>
<div class="ed-foot"><button id="edReset" title="back to the default 8-arm chain (undoable)">Reset chain to default</button></div>`;
const $ = (id) => document.getElementById(id), playBtn = $('edPlay'), timeEl = $('edTime'), strip = $('strip'), cardEl = $('card'), tl = $('edTl'), tlx = tl.getContext('2d');
// ---- undo / redo: snapshots of the engine's own term list ----
const hist = new History(() => JSON.stringify({ R0: E.R0, s: E.spec }), (s) => { const o = JSON.parse(s); E.spec = o.s; E.R0 = o.R0; selIdx = Math.max(0, Math.min(selIdx, E.spec.length - 1)); rebuildAll(); updHist(); writeHash(); });
function updHist() { $('edUndo').disabled = !hist.canUndo; $('edRedo').disabled = !hist.canRedo; }
const doUndo = () => { hist.undo(); updHist(); }, doRedo = () => { hist.redo(); updHist(); }, commit = () => { hist.checkpoint(); updHist(); };
$('edUndo').onclick = doUndo; $('edRedo').onclick = doRedo;
window.addEventListener('keydown', (e) => { if (!editing || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z' || e.target.tagName === 'TEXTAREA') return; e.preventDefault(); if (e.shiftKey) doRedo(); else doUndo(); });
// ---- play / pause + fixed timeline ----
let pausedHi = 0, tlHi = 0; const ticks = [], seen = new WeakSet();
const updPlay = () => { playBtn.innerHTML = paused ? ICONS.play + ' Play' : ICONS.pause + ' Pause'; playBtn.classList.toggle('on', paused); };
function setPaused(p) { if (p === paused) return; paused = p; if (p) pausedHi = E.t; else { E.events = E.events.filter((e) => e.ta <= E.t); E.hist = E.hist.filter((h) => h.t <= E.t); while (ticks.length && ticks[ticks.length - 1].t > E.t) ticks.pop(); } updPlay(); }
playBtn.onclick = () => setPaused(!paused); updPlay();
$('edStep').onclick = () => VIEWS.stepStage(); $('edNext').onclick = () => VIEWS.nextEvent();
function recordTicks() { if (E.t < 0.05 && ticks.length) ticks.length = 0; for (const e of E.events) if (!seen.has(e)) { seen.add(e); ticks.push({ t: e.ta, kind: e.kind, dur: e.dur || 0, tok: e.tok }); } if (ticks.length > 600) ticks.splice(0, ticks.length - 600); }
function tlWin() { const hi = paused ? Math.max(pausedHi, E.t) : E.t; return [Math.max(0, hi - 30), Math.max(hi, 1)]; }
function drawTl() {
  const w = tl.clientWidth || 360, h = 46; if (tl.width !== Math.round(w * DPR)) { tl.width = Math.round(w * DPR); tl.height = Math.round(h * DPR); } tlx.setTransform(DPR, 0, 0, DPR, 0, 0); tlx.clearRect(0, 0, w, h);
  const [lo, hi] = tlWin(), X = (t) => 6 + (t - lo) / (hi - lo) * (w - 12); tlx.font = '9.5px ui-monospace,Menlo,monospace'; tlx.fillStyle = '#5d687d'; tlx.strokeStyle = '#1e2532';
  for (let s = Math.ceil(lo / 5) * 5; s <= hi; s += 5) { const x = X(s); tlx.beginPath(); tlx.moveTo(x, 4); tlx.lineTo(x, h - 12); tlx.stroke(); tlx.fillText(((s - hi) | 0) + 's', Math.min(w - 20, Math.max(0, x - 6)), h - 2); }
  tlx.strokeStyle = '#2c3548'; tlx.beginPath(); tlx.moveTo(6, 22); tlx.lineTo(w - 6, 22); tlx.stroke();
  for (const k of ticks) { if (k.t < lo || k.t > hi) continue; const x = X(k.t), r = k.kind === 'R'; tlx.fillStyle = r ? P.readColor : P.writeColor; tlx.globalAlpha = 0.35; tlx.fillRect(x, r ? 8 : 24, Math.max(1.5, k.dur / (hi - lo) * (w - 12)), r ? 14 : 14); tlx.globalAlpha = 1; tlx.fillRect(x - 1, r ? 6 : 24, 2.2, r ? 16 : 16); }
  const px = X(Math.min(hi, Math.max(lo, E.t))); tlx.strokeStyle = '#ffc446'; tlx.lineWidth = 2; tlx.beginPath(); tlx.moveTo(px, 2); tlx.lineTo(px, h - 12); tlx.stroke(); tlx.lineWidth = 1; tlx.fillStyle = '#ffc446'; tlx.beginPath(); tlx.moveTo(px - 5, 2); tlx.lineTo(px + 5, 2); tlx.lineTo(px, 9); tlx.fill();
  timeEl.textContent = (paused ? 'paused · ' : '') + `t ${E.t.toFixed(paused ? 2 : 1)} s`;
}
{ let on = false; const seek = (e) => { const r = tl.getBoundingClientRect(), [lo, hi] = tlWin(), f = Math.min(1, Math.max(0, (e.clientX - r.left - 6) / (r.width - 12))); setPaused(true); E.setTime(Math.max(0, lo + f * (hi - lo))); syncTable(); };
  tl.addEventListener('pointerdown', (e) => { on = true; tl.setPointerCapture(e.pointerId); seek(e); }); tl.addEventListener('pointermove', (e) => { if (on) seek(e); }); tl.addEventListener('pointerup', () => { on = false; }); tl.addEventListener('pointercancel', () => { on = false; }); }
// ---- share menu ----
{ const menu = $('edMenu'); $('edShare').onclick = (e) => { e.stopPropagation(); menu.classList.toggle('open'); }; document.addEventListener('click', (e) => { if (!menu.contains(e.target) && e.target.id !== 'edShare') { menu.classList.remove('open'); $('edPasteBox').style.display = 'none'; } });
  menu.querySelectorAll('[data-s]').forEach((b) => (b.onclick = async () => { const s = b.dataset.s;
    if (s === 'copy') { copyText(JSON.stringify(chainJSON(), null, 1), 'chain JSON copied'); menu.classList.remove('open'); }
    else if (s === 'claude') { const ob = chainJSON(), bu = ob.budgets; copyText(`Tuned orb chain from the lab11 epicycle editor: ${ob.terms.length} terms, budgets core ${bu.core.toFixed(3)} / mantle ${bu.mantle.toFixed(3)} / crust ${bu.crust.toFixed(3)} (x R), chain frame yaw ${P.chainYaw} pitch ${P.chainPitch}, spin ${P.chainDir}.\n${JSON.stringify(ob)}`, 'copied: paste it to AI'); menu.classList.remove('open'); }
    else { try { applyChainText(await navigator.clipboard.readText()); menu.classList.remove('open'); } catch (e) { $('edPasteBox').style.display = 'block'; } } }));
  $('edApply').onclick = () => { try { applyChainText($('edPasteTa').value); $('edPasteBox').style.display = 'none'; menu.classList.remove('open'); } catch (e) { toast('bad chain JSON: ' + e.message); } }; }
edEl.querySelectorAll('[data-t]').forEach((c) => c.addEventListener('change', () => { P[c.dataset.t] = c.checked ? 1 : 0; syncUI(c.dataset.t); writeHash(); }));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function viewFrom(kind) { if (!orb) return; const { A: ax, B: u } = meridian(), n = cross(u, ax), rows = kind === 'face' ? [u, ax, n] : kind === 'edge' ? [n, ax, u.map((x) => -x)] : [n, u, ax]; setFromMat(rows); syncView(); writeHash(); }
edEl.querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => viewFrom(b.dataset.v)));
{ let tm = 0; const rb = $('edReset'); rb.onclick = () => { if (!rb.classList.contains('arm')) { rb.classList.add('arm'); rb.textContent = 'Click again to confirm reset'; tm = setTimeout(() => { rb.classList.remove('arm'); rb.textContent = 'Reset chain to default'; }, 3000); return; }
  clearTimeout(tm); rb.classList.remove('arm'); rb.textContent = 'Reset chain to default'; E.spec = null; E.R0 = null; E.startEdit(); selIdx = 0; rebuildAll(); commit(); writeHash(); toast('chain reset (Undo brings it back)'); }; }
// ---- mode toggle (banner on the stage) ----
function setMode(m) { dragMode = m; bannerEl.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === m)); $('edHint').textContent = MODE_HINT[m]; }
bannerEl.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => setMode(b.dataset.m))); setMode('tip');
// ---- arm strip + selected-arm card ----
const EFFECT = {
  rho: { core: 'Sets the orb\'s base size: the long, slow core arm every other arm rides on.', mantle: 'Sets how far the slow mid-scale swell reaches around the orb.', crust: 'Sets how far the crust bulges when the agent reads or writes.' },
  ph: 'Turns where this arm points at rest: 0° = all read (blue), 90° = all write (red).',
  wm: 'Scales how fast this arm turns, so its ripple travels faster, slower or backwards.' };
const ADV = [['k', 'bumps (k)', 'Angular frequency: how many bumps this arm puts around the orb.', 1], ['wr', 'read gain', 'How much this arm moves the blue read sand (0 = not at all).', 0.05], ['ww', 'write gain', 'How much this arm moves the red write sand (0 = not at all).', 0.05], ['amp', 'tone', 'A steady ripple on this arm even at rest (0 = smooth).', 0.01]];
const SL = { rho: [0, (q) => Math.max(q.band === 'core' ? 1.2 : q.band === 'mantle' ? 0.5 : 0.25, q.rho * 1.15), 0.001, '×R', 'radius', 4], ph: [-180, () => 180, 1, '°', 'phase', 1], wm: [-3, () => 3, 0.05, '×', 'speed', 2] };
const fmtN = (v, d) => String(+(+v).toFixed(d)), defSpec = () => E.defaultSpec();
function select(i) { if (!E.spec || i < 0 || i >= E.spec.length) return; const ch = i !== selIdx; selIdx = i; if (ch) rebuildCard(); syncTable(); }
function rebuildStrip() {
  strip.textContent = ''; rowEls = []; const S = E.spec || []; let pb = '';
  S.forEach((q, i) => { const b = document.createElement('button'); b.className = 'chip2' + (pb && pb !== q.band ? ' gap' : ''); pb = q.band; b.style.setProperty('--c', `rgb(${bandRGB(q.band)})`); b.innerHTML = `${i + 1}<span class="cg"></span>`; b.title = `arm ${i + 1}: ${q.band}, k ${q.k}`;
    b.onclick = () => select(i); b.addEventListener('mouseenter', () => (hoverIdx = i)); b.addEventListener('mouseleave', () => (hoverIdx = -1)); strip.appendChild(b); rowEls.push(b); });
  const sel = document.createElement('select'); sel.id = 'addBand'; ['core', 'mantle', 'crust'].forEach((b) => sel.add(new Option(b, b))); sel.value = 'crust'; sel.title = 'layer of the new arm';
  const add = document.createElement('button'); add.className = 'sm'; add.textContent = '+'; add.title = 'add an arm in the chosen layer'; add.onclick = () => { const q = E.addTerm(sel.value); selIdx = E.spec.indexOf(q); rebuildAll(); commit(); writeHash(); };
  const del = document.createElement('button'); del.className = 'sm'; del.textContent = '−'; del.title = 'remove the selected arm (Undo brings it back)'; del.disabled = S.length < 2; del.onclick = () => { if (E.spec.length > 1) { E.spec.splice(selIdx, 1); selIdx = Math.min(selIdx, E.spec.length - 1); hoverIdx = -1; rebuildAll(); commit(); writeHash(); } };
  strip.append(sel, add, del);
}
function rebuildCard() {
  const q = E.spec && E.spec[selIdx]; if (!q) { cardEl.textContent = ''; return; }
  const row = (f) => { const [mn, mx, st, un, lb, dg] = SL[f], fx = f === 'rho' ? EFFECT.rho[q.band] : EFFECT[f]; return `<div class="cd-r" data-f="${f}"><div class="l"><span>${lb}</span><button class="dv" data-dv="${f}" title="back to the default value"></button><input type="number" data-n="${f}" step="${st}"><em>${un}</em></div><input type="range" data-s="${f}" min="${mn}" max="${mx(q)}" step="${st}"><div class="fx">${fx}</div></div>`; };
  cardEl.innerHTML = `<div class="cd-h"><span class="nm" style="color:rgb(${bandRGB(q.band)})">Arm ${selIdx + 1}</span><span class="sub"></span><span class="tag" style="display:none">changed</span><label class="sw" title="switch this arm on or off"><input type="checkbox" data-f="on"><span class="knob"></span></label></div>${row('rho')}${row('ph')}${row('wm')}
<details><summary>Advanced: bumps, read, write, tone</summary><div class="adv">${ADV.map(([f, l, tip, st]) => `<label title="${tip}">${l}<input type="number" data-a="${f}" step="${st}"><small>${tip}</small></label>`).join('')}</div></details>`;
  const setF = (f, v) => { if (!Number.isFinite(v)) return; q[f] = f === 'rho' ? Math.min(RHO_MAX, Math.max(RHO_MIN, v)) : v; writeHash(); syncTable(); };
  cardEl.querySelectorAll('[data-s]').forEach((s) => { s.addEventListener('input', () => setF(s.dataset.s, parseFloat(s.value))); s.addEventListener('change', commit); s.addEventListener('dblclick', () => { const m = armMatch(E.spec, defSpec())[selIdx]; if (m.d) { q[s.dataset.s] = m.d[s.dataset.s]; syncTable(); commit(); } }); });
  cardEl.querySelectorAll('[data-n],[data-a]').forEach((n) => { const f = n.dataset.n || n.dataset.a; n.addEventListener('input', () => { const v = parseFloat(n.value); if (Number.isFinite(v)) { if (f === 'k') { q.k = Math.round(v); writeHash(); syncTable(); } else setF(f, v); } }); n.addEventListener('change', () => { syncTable(); commit(); }); });
  cardEl.querySelector('[data-f=on]').addEventListener('change', (ev) => { q.on = ev.target.checked; writeHash(); syncTable(); commit(); });
  cardEl.querySelectorAll('[data-dv]').forEach((b) => (b.onclick = () => { const m = armMatch(E.spec, defSpec())[selIdx]; if (m.d) { q[b.dataset.dv] = m.d[b.dataset.dv]; syncTable(); commit(); } }));
}
const rebuildAll = () => { rebuildStrip(); rebuildCard(); syncTable(); }, rebuildTable = rebuildAll;
function syncTable() {
  const S = E.spec; if (!S) return; const M = armMatch(S, defSpec()), q = S[selIdx];
  S.forEach((s, i) => { const b = rowEls[i]; if (!b) return; b.classList.toggle('sel', i === selIdx); b.classList.toggle('off', !s.on); b.classList.toggle('chg', M[i].diff.length > 0); });
  if (!q) return; const m = M[selIdx], dis = (f, v) => (document.activeElement && document.activeElement.dataset && (document.activeElement.dataset.n === f || document.activeElement.dataset.s === f) ? null : v);
  for (const f of ['rho', 'ph', 'wm']) { const [, , , , , dg] = SL[f], r = cardEl.querySelector(`[data-f=${f}]`); if (!r) continue; const sl = r.querySelector('[data-s]'), nu = r.querySelector('[data-n]'), dv = r.querySelector('.dv');
    if (document.activeElement !== sl) { if (+sl.max < q[f]) sl.max = q[f]; sl.value = q[f]; } if (document.activeElement !== nu) nu.value = fmtN(q[f], dg + (f === 'rho' ? 0 : 0));
    const ch = m.diff.includes(f); dv.textContent = ch && m.d ? `↺ default ${fmtN(m.d[f], dg)}` : ''; dv.style.display = ch && m.d ? '' : 'none'; }
  cardEl.querySelectorAll('[data-a]').forEach((n) => { if (document.activeElement !== n) n.value = fmtN(q[n.dataset.a], n.dataset.a === 'k' ? 0 : 3); });
  cardEl.querySelector('[data-f=on]').checked = q.on; cardEl.querySelector('.sub').textContent = `${q.band} · turns ${(wOf(q.k, E.p.speed) * q.wm).toFixed(2)} rad/s`;
  const tag = cardEl.querySelector('.tag'); tag.style.display = m.diff.length ? '' : 'none'; tag.textContent = m.d ? 'changed: ' + m.diff.map((f) => ({ rho: 'radius', ph: 'phase', wm: 'speed', wr: 'read', ww: 'write', amp: 'tone', k: 'bumps', on: 'on/off' }[f])).join(', ') : 'new arm'; void dis;
}
function setEditing(on) {
  editing = on; editBtn.classList.toggle('on', on); edEl.style.display = on ? 'block' : 'none'; document.body.classList.toggle('ed', on); hoverIdx = -1; drag = null; badgeEl.style.display = 'none';
  const vw = document.getElementById('views'); if (on) { setEditing.vOpen = vw.open; vw.open = false; } else if (setEditing.vOpen !== undefined) vw.open = setEditing.vOpen;
  if (on) { E.startEdit(); for (const id of ['trace', 'side']) if (!P[id] && !setEditing.done) { P[id] = 1; syncUI(id); } setEditing.done = true; selIdx = Math.max(0, Math.min(selIdx, E.spec.length - 1)); hist.reset(); rebuildAll(); updHist(); } else if (LK.src === 'sel' || LK.src === 'edit') lkClear();
  writeHash();
}
editBtn.onclick = () => setEditing(!editing);
if (editing) { editing = false; setEditing.done = true; setEditing(true); }
// ---- direct manipulation on the orb: hit test, plane inverse, drags ----
const stageHoverKeep = () => (rowEls.some((r) => r.matches(':hover')) ? hoverIdx : -1);
const loc = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function hitTest(px, py) {
  const g = epiGeo; if (!g) return null; const d = (a, b) => Math.hypot(px - a, py - b);
  if (editing && dragMode !== 'orient') { const c = []; g.links.forEach((l, i) => { const dd = d(l.x, l.y); if (dd < 22) c.push({ dd, idx: l.idx, j: i }); }); if (c.length) { const m = Math.min(...c.map((x) => x.dd)), near = c.filter((x) => x.dd <= m + 4).sort((a, b) => a.idx - b.idx); const pick = near.find((x) => x.idx > selIdx) || near[0]; return { type: 'handle', idx: pick.idx, j: pick.j }; } }   // 22px hit radius; in a tight cluster repeated clicks cycle through the arms
  if (g.thetaH && d(g.thetaH.q[0], g.thetaH.q[1]) < 13) return { type: 'theta' };
  if (editing && dragMode === 'orient' && g.pin && d(g.pin[0], g.pin[1]) < 16) return { type: 'pin' };
  if (editing && dragMode === 'orient' && g.ringR && Math.abs(d(g.nucleus[0], g.nucleus[1]) - g.ringR) < 10) return { type: 'ring' };
  return null;
}
function planeFromScreen(g, sx, sy, X, Y) {   // inverse of the projection restricted to the chain plane (Newton with a numeric Jacobian)
  const f = (a, b) => { const p = project(g.VM, [a * g.ax[0] + b * g.u1[0], a * g.ax[1] + b * g.u1[1], a * g.ax[2] + b * g.u1[2]], g.Rpx, g.cx, g.cy, g.cam); return [p[0], p[1]]; };
  for (let it = 0; it < 8; it++) { const c = f(X, Y), h = 1e-3, a = f(X + h, Y), b = f(X, Y + h), j00 = (a[0] - c[0]) / h, j10 = (a[1] - c[1]) / h, j01 = (b[0] - c[0]) / h, j11 = (b[1] - c[1]) / h, det = j00 * j11 - j01 * j10;
    if (Math.abs(det) < 0.02 * g.Rpx * g.Rpx) return null; const ex = sx - c[0], ey = sy - c[1]; X += (j11 * ex - j01 * ey) / det; Y += (-j10 * ex + j00 * ey) / det; }
  return [X, Y];
}
const wrapDeg = (a) => ((a + 540) % 360) - 180;
function showBadge(txt, px, py) { badgeEl.textContent = txt; badgeEl.style.display = 'block'; badgeEl.style.left = Math.min(W - badgeEl.offsetWidth - 8, px + 18) + 'px'; badgeEl.style.top = Math.max(50, py - 38) + 'px'; }
function dragMove(e) {
  const [px, py] = loc(e), g = epiGeo; if (!g) return; const d = drag;
  if (d.type === 'handle') {
    const l = g.links[d.j], q = E.spec[d.idx], J = g.joints[d.j]; if (!l || !q || !J) return; const pl = planeFromScreen(g, px, py, l.X, l.Y); if (!pl) return;
    const cd = Math.cos(d.del), sd = Math.sin(d.del), x = (pl[0] * cd + pl[1] * sd) / g.kd, y = (-pl[0] * sd + pl[1] * cd) / g.kd, vx = x - J.cx, vy = y - J.cy;
    if (!d.moved) { if (Math.hypot(px - d.start[0], py - d.start[1]) < 4) return; d.moved = true; }   // a click selects; only a real drag edits
    const r = solveArm({ vx, vy, mx: J.mx, my: J.my, beta: J.beta }, q, dragMode === 'phase' ? 'phase' : 'tip', !e.altKey);
    if (r) { q.rho = r.rho; q.ph = r.ph; d.snapped = r.snapped; }
    showBadge(`arm ${d.idx + 1} · r ${q.rho.toFixed(3)} · φ ${q.ph.toFixed(1)}°${d.snapped ? ' · snap 15°' : ''}`, px, py);
    syncTable(); writeHash();
  } else if (d.type === 'pin' || d.type === 'ring') {   // trackball on the chain axis (same screen rotations as the camera drag, but applied to the chain frame, not the view)
    const M = viewMat(), v = apply(M, g.ax), dx = px - d.last[0], dy = py - d.last[1], k = 1.4 / g.Rpx; let ry = 0, rx = 0, rz = 0;
    if (d.type === 'pin') { ry = dx * k; rx = dy * k; } else { const a1 = Math.atan2(-(py - g.cy), px - g.cx), a0 = Math.atan2(-(d.last[1] - g.cy), d.last[0] - g.cx); rz = a1 - a0; }
    const c1 = Math.cos(ry), s1 = Math.sin(ry), c2 = Math.cos(rx), s2 = Math.sin(rx), c3 = Math.cos(rz), s3 = Math.sin(rz);
    const a = [c1 * v[0] + s1 * v[2], v[1], -s1 * v[0] + c1 * v[2]], b = [a[0], c2 * a[1] - s2 * a[2], s2 * a[1] + c2 * a[2]], w = [c3 * b[0] - s3 * b[1], s3 * b[0] + c3 * b[1], b[2]];
    const ax2 = [M[0][0] * w[0] + M[1][0] * w[1] + M[2][0] * w[2], M[0][1] * w[0] + M[1][1] * w[1] + M[2][1] * w[2], M[0][2] * w[0] + M[1][2] * w[1] + M[2][2] * w[2]], fr = frameOf(ax2);
    P.chainYaw = Math.round(fr.yaw * 10) / 10; P.chainPitch = Math.round(fr.pitch * 10) / 10; syncUI('chainYaw'); syncUI('chainPitch'); writeHash(); showBadge(`chain yaw ${P.chainYaw.toFixed(1)}° · pitch ${P.chainPitch.toFixed(1)}°`, px, py);
  } else if (d.type === 'theta') {
    const pl = planeFromScreen(g, px, py, g.thetaH.X, g.thetaH.Y); if (!pl) return; P.penAng = Math.round(Math.min(170, Math.max(10, (Math.atan2(pl[1], pl[0]) - E.corePhase) / D2Rr))); syncUI('penAng'); writeHash();
  }
  d.last = [px, py];
}
const OBS = createObs({ E, P, stage, ui, edEl, getGeo: () => epiGeo, getChart: () => (P.epi && P.chart && W > 900 ? { x: 12, y: H - 136, w: Math.min(470, W - 24), h: 124 } : null), rgbOf: (k) => hex(k === 'R' ? P.readColor : P.writeColor) });
let stepRun = 0, cbEnd = () => {};
OBS.hooks.event = (rec) => { if (!orb) return; const c = orb.addCall(rec.kind, rec.tok, rec.e.dur * 1000); if (c.compacted) OBS.note('compact', `context passed ${CTX_MAX / 1000}k tokens: summarised, the sand re-forms smaller (triggered by the ${rec.word} action above)`); };   // THE ONLY source of new sand: each labelled action is one model call
const VIEWS = createViews({ E, P, obs: OBS, stage, getGeo: () => epiGeo, getEdRows: () => rowEls, cb: { setPaused, isPaused: () => paused, run: (sec, end) => { stepRun = sec; cbEnd = end || (() => {}); }, bt: (x) => { BT.target = x; }, tNow: () => E.t, scale: () => P.timeScale * BT.cur } });
if (!TEST) requestAnimationFrame(frame);
const rad = (a) => a * Math.PI / 180;
// the silhouette the MODEL prescribes (pixel test): the sand surface REST x max(read, write table) over the whole sphere, projected with the one view transform, as max screen radius per 2-degree sector about the orb centre (CSS px)
function expectedSil(NB = 180) {   // S21 r6: the ball is round (R0 = REST) and the waves ride on it: expected silhouette = REST projected, the field adds the bulge on top
  const VM = viewMat(), g = orb.geom, out = new Float64Array(NB);
  for (let i = 0; i <= 90; i++) for (let j = 0; j < 180; j++) { const th = Math.PI * i / 90, ph = 2 * Math.PI * j / 180, r = REST, q = project(VM, [Math.sin(th) * Math.cos(ph) * r, Math.cos(th) * r, Math.sin(th) * Math.sin(ph) * r], g.Rpx, g.cx, g.cy, CAMD), dx = q[0] - g.cx, dy = -(q[1] - g.cy); let a = Math.atan2(dy, dx); if (a < 0) a += 2 * Math.PI; const b = Math.min(NB - 1, Math.floor(a / (2 * Math.PI) * NB)), rr = Math.hypot(dx, dy); if (rr > out[b]) out[b] = rr; }
  return Array.from(out);
}
window.__dash = { get basis() { return CHAIN_BASIS; }, get geom() { return lastGeom; }, expectedSil, VIEWS, LK, BT, P, E, OBS: () => OBS, get spinAng() { return E.corePhase; }, ed: { get editing() { return editing; }, setEditing, setPaused, get paused() { return paused; }, get hover() { return hoverIdx; }, set hover(v) { hoverIdx = v; }, scrub(t) { setPaused(true); E.setTime(t); syncTable(); }, get sel() { return selIdx; }, select, get mode() { return dragMode; }, setMode, undo: doUndo, redo: doRedo, commit, get hist() { return hist; }, get badge() { return badgeEl.style.display === 'none' ? '' : badgeEl.textContent; }, ticks, rebuildAll, handle(j) { const g = epiGeo, r = stage.getBoundingClientRect(); return g && g.links[j] ? [r.left + g.links[j].x, r.top + g.links[j].y, g.links[j].idx] : null; }, theta() { const g = epiGeo, r = stage.getBoundingClientRect(); return g ? [r.left + g.thetaH.q[0], r.top + g.thetaH.q[1]] : null; }, pin() { const g = epiGeo, r = stage.getBoundingClientRect(); return g && g.pin ? [r.left + g.pin[0], r.top + g.pin[1]] : null; }, viewFrom, get geo() { return epiGeo; }, rebuildTable }, get fps() { return fps; }, get simMs() { return simMs; }, get orb() { return orb; }, get glMsg() { return glMsg; }, set(id, v) { P[id] = v; syncUI(id); onParam(id); }, get epi() { return epiGeo; }, pushRead() { E.push('R'); }, pushWrite() { E.push('W'); },
  advance(n) { if (!orb) return; for (let i = 0; i < n; i++) update(1 / 60); render(); },   // deterministic stepping for the checks (?test=1)
  resetAll(over = {}) { if (editing) setEditing(false); E.stopEdit(); paused = false; updPlay(); for (const k in DEFS) { P[k] = DEFS[k].def; syncUI(k); } Object.assign(P, over); for (const k in over) syncUI(k); wy = wx = 0; E.reset(); syncEngine(); if (orb) { orb.setTraffic(trafficOf(), true); orb.set(P); orb.reset(); } },
  snapshot() { const t = document.createElement('canvas'); t.width = t.height = 256; const x = t.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(cv, 0, 0, 256, 256); x.drawImage(ov, 0, 0, 256, 256); return Array.from(x.getImageData(0, 0, 256, 256).data).concat(Array.from(hudEl.textContent.split('\n').slice(1).join('\n'), (c) => c.charCodeAt(0) * 40)); },
  // projection check: the matrix + half-width + camera distance + viewport the shader was actually sent, applied to orb-space points, vs the overlay's own projection
  glCheck() {   // the matrix, camera distance, radius and centre the dots shader was actually sent, applied to orb-space points, vs the overlay's own projection
    const S = window.__glSent, g = orb.geom; if (!S || !S.rotW) return null; const VM = viewMat(); let worst = 0; const pts = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [0.3, -0.5, 0.6], [-0.7, 0.2, -0.4], [0.97, 0, 0], [0, 0.66, 0.2]];
    for (const q of pts) { const R = S.rotW, w = [R[0] * q[0] + R[3] * q[1] + R[6] * q[2], R[1] * q[0] + R[4] * q[1] + R[7] * q[2], R[2] * q[0] + R[5] * q[1] + R[8] * q[2]], k = S.cam / (S.cam - w[2]);
      const px = (S.cx + w[0] * S.Rpx * k) / DPR, py = (S.cy - w[1] * S.Rpx * k) / DPR, a = project(VM, q, g.Rpx, g.cx, g.cy, g.cam); worst = Math.max(worst, Math.hypot(a[0] - px, a[1] - py)); }
    return { worst, S: g.S, half: 1, D: S.cam };
  } };

// ---------------- direct manipulation (Pointer Events: mouse + touch) ----------------
const ptrs = new Map(); let lastTap = 0, tapDown = null, gest = null;
const resetView = () => { P.yaw = 0; P.tilt = 20; P.roll = 0; P.zoom = DEFS.zoom.def; wy = wx = 0; syncView(); writeHash(); };
document.getElementById('resetView').onclick = resetView;
stage.style.touchAction = 'none';
const rpx = () => frameRpx(W, H, P.zoom, !!MINIMAL), clampZ = (z) => Math.max(0.3, Math.min(2.5, z));
const two = () => { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, ang: Math.atan2(-(b.y - a.y), b.x - a.x) }; };
stage.addEventListener('pointerdown', (e) => {
  { const [lx, ly] = loc(e), h = ptrs.size === 0 ? hitTest(lx, ly) : null; if (h) { stage.setPointerCapture(e.pointerId); drag = { ...h, id: e.pointerId, del: delCur, last: [lx, ly], start: [lx, ly], moved: false }; if (h.type === 'handle') { const l = epiGeo.links[h.j]; Object.assign(drag, { band: l.band, oldTip: [l.x, l.y], oldBase: [l.cx, l.cy] }); select(h.idx); } hoverIdx = h.type === 'handle' ? h.idx : -1; e.preventDefault(); return; } }
  stage.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); dragging = true; wy = wx = 0;
  if (ptrs.size === 1) { tapDown = { t: performance.now(), x: e.clientX, y: e.clientY, moved: false }; lastMove = performance.now(); }
  else { tapDown = null; const t = two(); gest = { d: t.d, ang: t.ang }; }
});
stage.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) { dragMove(e); return; }
  if (!ptrs.size) { const [lx, ly] = loc(e), h = hitTest(lx, ly); stage.style.cursor = h ? (h.type === 'handle' ? 'grab' : 'pointer') : ''; if (editing) hoverIdx = h && h.type === 'handle' ? h.idx : stageHoverKeep(); { const g = epiGeo; let b = null, bd = 13; if (g) for (const l of g.links) { const dd = Math.hypot(lx - l.x, ly - l.y); if (dd < bd) { bd = dd; b = l; } } if (b) { lkSet(b.idx, null, 'orb'); stage.style.cursor = 'pointer'; } else if (LK.src === 'orb') lkClear(); } return; }
  const p = ptrs.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (tapDown && Math.hypot(e.clientX - tapDown.x, e.clientY - tapDown.y) > 6) tapDown.moved = true;
  const now_ = performance.now(), dtm = Math.max(0.004, (now_ - lastMove) / 1000); lastMove = now_;
  if (ptrs.size >= 2) { const t = two(); P.zoom = clampZ(P.zoom * t.d / gest.d); rotateScreen(0, 0, t.ang - gest.ang); gest = { d: t.d, ang: t.ang }; syncView(); return; }
  if (e.shiftKey) { const r = stage.getBoundingClientRect(), mx = e.clientX - r.left - W / 2, my = e.clientY - r.top - H / 2, a1 = Math.atan2(-my, mx), a0 = Math.atan2(-(my - dy), mx - dx); rotateScreen(0, 0, a1 - a0); }
  else { const k = 1.4 / rpx(); rotateScreen(dx * k, dy * k); const f = Math.min(1, dtm * 60); wy += (dx * k / dtm - wy) * 0.4 * f; wx += (dy * k / dtm - wx) * 0.4 * f; }
  syncView();
});
const endPtr = (e) => {
  if (drag && drag.id === e.pointerId) { const was = drag; drag = null; badgeEl.style.display = 'none'; if (was.type === 'handle') commit(); writeHash(); return; }
  if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
  if (tapDown && !tapDown.moved && performance.now() - tapDown.t < 300) { if (performance.now() - lastTap < 400) { resetView(); lastTap = 0; } else lastTap = performance.now(); }
  if (ptrs.size === 0) { dragging = false; if (performance.now() - lastMove > 90) wy = wx = 0; writeHash(); } else if (ptrs.size === 1) gest = null;
  tapDown = null;
};
stage.addEventListener('pointerup', endPtr); stage.addEventListener('pointercancel', endPtr);
stage.addEventListener('wheel', (e) => { e.preventDefault(); P.zoom = clampZ(P.zoom * Math.exp(-e.deltaY * 0.0015)); syncUI('zoom'); writeHash(); }, { passive: false });
