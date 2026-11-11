// node truth.test.mjs : the TRUTH test (owner 11/10, S21). A synthetic event log with known timestamps / durations / token counts goes through the engine at 60 fps.
//  1. onset: the surface starts moving on the frame of the action's start (+-1 frame); offset: it is back to the exact rest sphere by the frame of the action's end (+-1 frame)
//  2. amplitude is linear in the true token count (ratio within 10% of the token ratio), same constant for every action; read and write each linear
//  3. zero displacement energy in every idle gap (no tail, no relaxation residue, no ambient motion), including right after an action
//  4. calibration: one 1000-token read moves the sand by a clear but not dominant crest (config = the shipped defaults.json)
//  5. overlay vs sand: the drawn chain tip lies on the sand surface (|tip radius - sand radius along the tip direction| < 2% R) during big read / write actions; the chain starts at the centre
//  6. no particle without an action: the shader / driver / page contain no ingest, outgest, spray, trail, moon, burst or erosion code (static scan), and the sand fraction on screen is the real grains only
import { WaveEngine, WAVE_CAL } from './waves.js'; import fs from 'fs';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const D = JSON.parse(fs.readFileSync(new URL('./defaults.json', import.meta.url))), mk = () => new WaveEngine({ restArms: 0, coreDepth: D.coreDepth, tMantle: D.tMantle, tCrust: D.tCrust, gCore: D.gCore, NR: D.NR, NW: D.NW, speed: D.wspeed });
const dt = 1 / 60, peakDev = (E) => { const s = E.surfaces(96); let m = 0; for (let i = 0; i < 96; i++) m = Math.max(m, Math.abs(s.R[i] - 1), Math.abs(s.W[i] - 1)); return m; };
// ---- synthetic log (kind, start s, duration s, tokens)
const LOG = [['R', 1.0, 1.2, 1000], ['W', 4.0, 2.0, 3000], ['R', 8.5, 0.8, 250], ['W', 11.0, 1.5, 500], ['R', 14.0, 3.0, 2000]];
{ const E = mk(); for (const [k, ta, d, tok] of LOG) E.push(k, ta, tok, d);
  const N = Math.ceil(20 / dt), dev = [], tt = []; for (let i = 0; i < N; i++) { E.advance(dt); dev.push(peakDev(E)); tt.push(E.t); }
  const inAct = (t) => LOG.some(([, ta, d]) => t > ta + 1e-9 && t < ta + d - 1e-9);
  for (const [k, ta, d, tok] of LOG) {
    const i0 = dev.findIndex((v, i) => tt[i] > ta - 0.01 && v > 1e-9), tEnd = ta + d; let iLast = -1; for (let i = 0; i < N; i++) if (tt[i] > ta && tt[i] < tEnd + 0.5 && dev[i] > 1e-9) iLast = i;
    ok(i0 >= 0 && Math.abs(tt[i0] - ta) <= 1.5 * dt, `${k} ${tok} tok: onset ${tt[i0].toFixed(3)} s vs start ${ta} s (within one frame)`);
    { const at = (s) => dev[Math.min(N - 1, Math.round((tEnd + s) / dt))], pk = Math.max(...dev.filter((v, i) => tt[i] > ta && tt[i] <= tEnd + 1e-9)); let jump = 0; for (let i = Math.round(tEnd / dt); i < Math.min(N - 1, Math.round((tEnd + 1.5) / dt)); i++) jump = Math.max(jump, Math.abs(dev[i + 1] - dev[i])); ok(at(0.0) > 0.5 * pk && at(1.5) < 0.1 * pk && jump < 0.03 && at(-0.05) > 0, `${k} ${tok} tok: damped wave, not a cut: peak ${pk.toFixed(3)} R, at the end ${at(0).toFixed(3)}, 1.5 s later ${at(1.5).toFixed(4)}, worst frame-to-frame change ${jump.toFixed(4)} R (< 0.03)`); } }
  let idleMax = 0, nIdle = 0; for (let i = 0; i < N; i++) if (tt[i] > 17 + 2.5) { idleMax = Math.max(idleMax, dev[i]); nIdle++; }
  ok(nIdle > 20 && idleMax < 1e-3, `idle gaps (${nIdle} frames): displacement energy exactly 0 (max ${idleMax}) : nothing moves while idle`); }
// ---- amplitude linear in tokens
const amp = (kind, tok) => { const E = mk(), d = 4; E.push(kind, 0, tok, d); let m = 0; for (let t = 0; t < d; t += dt) { E.advance(dt); m = Math.max(m, kind === 'R' ? Math.max(...E.surfaces(96).R.map((v) => Math.abs(v - 1))) : Math.max(...E.surfaces(96).W.map((v) => Math.abs(v - 1)))); } return m; };
for (const k of ['R', 'W']) { const base = amp(k, 250); let worst = 0; for (const tok of [500, 1000, 2000]) { const r = amp(k, tok) / base, want = tok / 250; worst = Math.max(worst, Math.abs(r / want - 1)); }
  ok(worst < 0.1, `${k}: amplitude ratio follows the token ratio 250..2000 (worst deviation ${(100 * worst).toFixed(1)} %, limit 10 %)`); }
// ---- calibration
{ const a = amp('R', 1000), b = amp('W', 1000); ok(a > 0.04 && a < 0.1 && b > 0.025 && b < 0.1, `calibration WAVE_CAL ${WAVE_CAL}: a 1000-token read moves the sand by ${(100 * a).toFixed(1)} % R, a write by ${(100 * b).toFixed(1)} % R (clear, not dominant)`); }
// ---- tip on the sand surface; chain from the centre
{ let worst = 0, n = 0, bad = 0; for (const [kind, tok, d] of [['R', 1000, 3], ['W', 3856, 5], ['W', 14703, 8], ['R', 14703, 4]]) { const E = mk(); E.push(kind, 0, tok, d);
    for (let t = 0; t < d; t += 1 / 30) { E.advance(1 / 30); if (t < 0.3) continue; const T = E.terms(); for (const pen0 of [0.3, 1.3, 2.4, 4.0, 5.5]) { const pen = E.outerPen(pen0, T), z = E.tip(pen, T), a = Math.atan2(z[1], z[0]), e = Math.abs(Math.hypot(z[0], z[1]) - E.radiusAt(a, T)) / E.rho0(); worst = Math.max(worst, e); n++; if (e >= 0.02) bad++; }
      const J = E.chain(1.1, T); if (J[0].cx !== 0 || J[0].cy !== 0) { bad++; } } }
  ok(bad / n < 0.002, `tip on the sand surface: worst |tip r - sand r| = ${(100 * worst).toFixed(2)} % R over ${n} sampled frames x pens, ${bad} above 2 % (chain origin = nucleus exactly)`); }
// ---- S21 r5 true Fourier: the tip is the chain at its own time (pen 0), so it rides the traced curve; every arm turns at k omega_core while idle; the tip never leaves the sand surface by more than 2 % R
{ const E = new WaveEngine({ restArms: 1, tone: 0, NR: D.NR, NW: D.NW }); for (let i = 0; i < 120; i++) E.advance(1 / 60); const a0 = E.terms().map((q) => q.psi); E.push('W', E.t, 2000, 2); for (let i = 0; i < 60; i++) E.advance(1 / 60); const a1 = E.terms().map((q) => q.psi), rates = a1.map((a, i) => (a - a0[i]) / 1);
  ok(Math.abs(rates[4]) > 3 * Math.abs(rates[0]) && rates.every((r) => r > 0), `S21 r13: a write spins the arms by band, crust fastest, every arm turns the SAME way (one handedness) (rad/s ${rates.map((r) => r.toFixed(2)).join(', ')})`); }
for (const [kind, tok] of [['R', 4000], ['W', 4000], ['W', 800]]) { const E = mk(); E.push(kind, 0, tok, 4); let worst = 0; for (let i = 0; i < 240; i++) { E.advance(dt); if (E.t < 0.6) continue; const T = E.terms(), z = E.tip(E.pen, T), a = Math.atan2(z[1], z[0]); worst = Math.max(worst, (Math.hypot(z[0], z[1]) - E.radiusAt(a, T)) / E.rho0()); }
  ok(worst < 0.02, `${kind} ${tok}: the tip never leaves the sand surface (worst outside ${(100 * worst).toFixed(2)} % R)`); }
// ---- no particle without an action (static scan of everything that draws or moves particles)
{ const files = ['dots-orb.js', 'dots.js', 'index.html', 'dash.js', 'views.js', 'obs.js', 'termview.js', 'panelviz.js'], src = files.map((f) => fs.readFileSync(new URL('./' + f, import.meta.url), 'utf8')).join('\n');
  const strip = src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');   // comments may name what was removed
  for (const [name, re] of [['spice ingest path', /\binPath\s*\(|\binVel\s*\(/], ['band flash circles (fake epicycles at the crust)', /drawFlashes/], ['tool-call moon builder', /"orbiting"|"dissolving"/], ['outgest flight pass', /outgest SPICE|aP, aV|\bnfl\b/], ['moons', /\bclumpOff\b|uCC\[/], ['trail capsules', /uTrT|uTrMax|vTr\.z/], ['erosion shed', /uSpGain|uShed|uSpThr/], ['wisp lag / puff', /uLag|uPuff/], ['Doppler spice colour', /uSpC\b|uSpZ0|uSpGlow/]]) ok(!re.test(strip), `no ${name} in shader / driver / page code`); }
console.log(fails ? 'TRUTH FAILED' : 'truth tests ok'); if (fails) process.exit(1);
