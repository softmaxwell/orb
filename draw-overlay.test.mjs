// node lab11/draw-overlay.test.mjs : proof-1202 c2 Codex #1: EXECUTES the page's real drawOverlay / chainGeomNow / fitJoints (extracted verbatim from dash.js) with a stub 2D context and a real WaveEngine.
// An event with epi m > 1.03 (a 20k-token write) drives the end-circle branch; a ReferenceError there (the old `let circE` swallowed by a comment) fails this test.
import fs from 'node:fs'; import { WaveEngine, setTruth, axisOf, memLabel } from './waves.js'; import { chainGeom, rimFrame, edgeEllipse } from './chain3d.js'; import { project } from './view.js'; import { REST } from './dots.js'; import { circle3 } from './fourier.js';
import { ringFront, frontAlpha } from './ringfront.js'; import { LK, lkHit, lkOn, termColor, crestAngle } from './termview.js'; import { viewMat } from './view.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const DASH = process.env.DASH_SRC ? fs.readFileSync(process.env.DASH_SRC, 'utf8') : fs.readFileSync(new URL('./dash.js', import.meta.url), 'utf8'), src = DASH.split('\n');   // DASH_SRC: mutation check against another copy of dash.js
const grab = (re, n) => { const i = src.findIndex((l) => re.test(l)); if (i < 0) throw new Error('missing ' + re); if (n) return src.slice(i, i + n).join('\n'); if (/^function/.test(src[i])) { let j = i; while (!/^}/.test(src[j])) j++; return src.slice(i, j + 1).join('\n'); } return src[i]; };
const parts = [grab(/^const bandEnds/), grab(/^function chainGeomNow/, 1), grab(/^function fitJoints/, 2), grab(/^function drawScale/), grab(/^const INK = /), grab(/^const TIPCOL/), grab(/^function drawOverlay/)];
const NAMES = process.env.NAMES ? process.env.NAMES.split(',') : null;
setTruth(true);
const mkCtx = () => { const calls = { n: 0, nan: 0 }; const o = new Proxy({}, { get: (t, k) => (k === 'calls' ? calls : (k in t ? t[k] : (...a) => { calls.n++; for (const v of a) if (typeof v === 'number' && !Number.isFinite(v)) calls.nan++; })), set: (t, k, v) => { t[k] = v; return true; } }); return o; };
function run(tok) {
  const E = new WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; const N = 34470; E.layerTok = { core: 0.5 * N, mantle: 0.3 * N, crust: 0.2 * N, ref: 0.5 * N };
  E.p.epi = { cap: 2.2, gain: 0.4, gr: 1, gw: 1, endr: 1, endw: 4, swing: 2.5, gmax: 2.5, pole: true };
  if (tok) { E.push('W', E.t, tok, 12); } for (let i = 0; i < 120; i++) E.advance(1 / 60);
  const o = mkCtx(); const P = new Proxy({ epi: true, epiAlpha: 0.8, circles: true, layers: true, curve: true, trace: true, joints: true, nucleus: true, inset: false, reach: 0.79, chainYaw: 23, chainPitch: 66, chainDir: 'forward', readColor: '#3ddfff', writeColor: '#ff3ddf', zoom: 1, bg: '#05070a', tilt: true }, { get: (t, k) => (k in t ? t[k] : 0) });
  const orb = { axis: axisOf(23, 66), scale: 1, epiPush: { cap: 2.2, line: null, arm: {}, norm: false }, edgeAt: () => REST * 0.97, chainOmega: { swirl: 1 }, epiState: () => ({ flat: false, x: 1, ratio: 1.2, tip: null }) };
  const env = { E, P, orb, o, W: 800, H: 600, CAMD: 4, REST, project, chainGeom, rimFrame, edgeEllipse, circle3, ringFront, frontAlpha, LK, lkHit, lkOn, termColor, crestAngle, CHAIN_BASIS: {}, editing: false, drag: null, delCur: null, hoverIdx: -1, selIdx: -1, dragMode: '', lightUI: false, dsCur: 1, epiGeo: null, endCircHint: null, frontInfo: null,
    PURE_C: false, memLabel, hex: (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), axisOf, drawHoverTip() {}, drawInset() {}, hq: null, BAND: null };
  return { E, env, o };
}
function exec(tok) {
  const { E, env, o } = run(tok), extra = (NAMES || []);
  const names = Object.keys(env).filter((k) => !['E', 'o'].includes(k));
  // mutable closure state is kept in one object `S`; names are re-declared with let so the extracted code assigns to them (as in the page)
  const mut = ['CAMD', 'dsCur', 'epiGeo', 'endCircHint', 'frontInfo', 'delCur', 'lightUI'], imm = Object.keys(env).filter((k) => !mut.includes(k) && k !== 'BAND');
  const body = `'use strict'; const { ${imm.join(', ')} } = env; let ${mut.map((k) => `${k} = env.${k}`).join(', ')}; ${parts.join('\n')}\n return drawOverlay;`;
  const qe = E.terms().slice(-1)[0].epi; env.__m = qe ? qe.m : 1; const drawOverlay = new Function('env', body)(env);
  const VM = viewMat(0.4, 0.3); drawOverlay(400, 300, 220, VM); o.calls.m = env.__m; return o.calls;
}
let m0 = 0, m1 = 0;
for (const tok of [0, 20000]) { let err = null, c = null; try { c = exec(tok); } catch (e) { err = e; } if (c) (tok ? (m1 = c.m) : (m0 = c.m)); ok(!err, `drawOverlay runs with a ${tok}-token event${err ? ': ' + err.message : ` (${c.n} canvas calls, ${c.nan} non-finite args)`}`); }
ok(m1 > 1.03 && m0 <= 1.03, `the 20k event really drives the end-circle branch (qe.m ${m1.toFixed(2)} > 1.03; idle ${m0.toFixed(2)})`);
process.exit(bad ? 1 : 0);
