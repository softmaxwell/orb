// node dots.test.mjs : the dots engine (dots.js). context dot count, action birth / death, settle to a heap at screen-down, lift back, outline follows the wall.
import { WaveEngine, axisOf, uOf } from './waves.js'; import { chainPoints } from './chain3d.js'; import { makeField, stepField, fieldAt, makeDots, setContext, addAction, stepDots, counts, REST, DP, setDown } from './dots.js';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok  ' : 'FAIL', m); };
const flatWall = (x, y, z) => REST, DT = 1 / 40;
const run = (D, t0, sec, env) => { let t = t0; for (let i = 0; i < sec / DT; i++) { t += DT; stepDots(D, DT, t, env); } return t; };
const bumpy = (x, y, z) => REST * (1 + 0.25 * Math.max(0, z / (Math.hypot(x, y, z) || 1)));   // a lobe toward +z
// 1. context dot count is proportional to the tokens in context (read / write separately)
{ const D = makeDots(20000, { ratio: 3, idleHold: 3 }); setContext(D, 9000, 3000, 0, true); let c = counts(D); ok(c.ctx[0] === 3000 && c.ctx[1] === 1000 && c.act[0] + c.act[1] === 0, `context 9000 read / 3000 write tokens = ${c.ctx[0]} + ${c.ctx[1]} dots (ratio ${DP.ratio})`);
  setContext(D, 15000, 3000, 0); c = counts(D); ok(c.ctx[0] === 5000, 'more context: dots join'); setContext(D, 6000, 3000, 1); run(D, 1, 2, { wall: flatWall }); c = counts(D); ok(c.ctx[0] === 2000 && c.live === 3000, 'less context (compaction): dots leave, fade out then are freed'); }
// 2. action dots: born as tokens stream, gone shortly after the action ends, context untouched
{ const D = makeDots(20000, { ratio: 3, idleHold: 3 }); setContext(D, 3000, 3000, 0, true); const n0 = counts(D).live; addAction(D, { id: 1, kind: 0, tokens: 1500, t0: 1, dur: 2 }, 0);
  let t = run(D, 0, 1.0, { wall: flatWall }); ok(counts(D).act[0] === 0, 'no action dots before the action starts'); t = run(D, t, 1, { wall: flatWall }); const mid = counts(D).act[0]; ok(mid > 150 && mid < 350, `half way: about half of ${1500 / DP.ratio} action dots exist (${mid})`);
  t = run(D, t, 1.0, { wall: flatWall }); ok(counts(D).act[0] === 500, 'at the end: all of the action tokens are dots'); t = run(D, t, 2, { wall: flatWall }); const c = counts(D); ok(c.act[0] === 0 && c.live === n0, 'after the action: its dots left, the context dots are unchanged'); }
// 3. active ball: dots sit on the wall (outline = surface table), including a lobe
{ const D = makeDots(20000, { ratio: 3, idleHold: 3 }); setContext(D, 9000, 9000, 0, true); run(D, 0, 3, { wall: bumpy, flat: 0.25 }); let worst = 0, n = 0, inner = 0;
  for (let i = 0; i < D.used; i++) { const x = D.pos[3 * i], y = D.pos[3 * i + 1], z = D.pos[3 * i + 2], r = Math.hypot(x, y, z), w = bumpy(x, y, z); worst = Math.max(worst, r / w); if (r < w * 0.5) inner++; n++; }
  ok(worst <= 1.0045, `no dot beyond the wave surface (max r/W = ${worst.toFixed(4)})`); ok(inner === 0, 'every dot rides in the surface shell (none deep inside)');
  const lobe = []; for (let i = 0; i < D.used; i++) { const z = D.pos[3 * i + 2] / Math.hypot(D.pos[3 * i], D.pos[3 * i + 1], D.pos[3 * i + 2]); if (z > 0.95) lobe.push(Math.hypot(D.pos[3 * i], D.pos[3 * i + 1], D.pos[3 * i + 2])); } ok(Math.max(...lobe) > REST * 1.15, `the lobe is filled to the surface (max ${Math.max(...lobe).toFixed(3)} vs rest ${REST})`); }
// 4. idle: nothing acts and the surface is flat -> after the hold the dots SETTLE into a heap at the bottom; activity lifts them again
{ const D = makeDots(20000, { ratio: 3, idleHold: 3 }); setContext(D, 9000, 9000, 0, true); setDown(D, [0, -1, 0]); let t = run(D, 0, 1, { wall: flatWall, flat: 0 }); ok(D.mode === 'active', 'idle but within the hold: still a ball');
  t = run(D, t, 6, { wall: flatWall, flat: 0 }); ok(D.mode === 'settled' && D.settled > 0.9, `idle > hold: settled (${(100 * D.settled).toFixed(0)} % at rest)`);
  let ymax = -9, ymean = 0, top = -9, n = D.nl; for (let li = 0; li < n; li++) { const i = D.live[li]; ymean += D.pos[3 * i + 1] / n; top = Math.max(top, D.pos[3 * i + 1]); ymax = Math.max(ymax, Math.abs(D.pos[3 * i])); }
  ok(ymean < -0.3, `the heap is at screen bottom (mean y ${ymean.toFixed(2)})`); ok(top < 0, `the whole heap is below the centre (top ${top.toFixed(2)})`); ok(counts(D).live === 6000, 'settling keeps every dot (count unchanged)');
  const rr = []; for (let li = 0; li < n; li++) { const i = D.live[li]; rr.push(Math.hypot(D.pos[3 * i], D.pos[3 * i + 1], D.pos[3 * i + 2])); } ok(Math.max(...rr) <= REST * 0.98, 'no dot left the container sphere');
  // view rotated by 90 degrees (down changes): the heap re-falls to the new bottom
  setDown(D, [1, 0, 0]); t = run(D, t, 4, { wall: flatWall, flat: 0 }); let mx = 0; for (let li = 0; li < n; li++) mx += D.pos[3 * D.live[li]] / n; ok(mx > 0.3, `down follows the view (mean x ${mx.toFixed(2)})`);
  // an action arrives: mode active, dots rise back over the whole sphere
  setDown(D, [0, -1, 0]); addAction(D, { id: 7, kind: 1, tokens: 600, t0: t, dur: 1 }, t); t = run(D, t, 0.1, { wall: flatWall, flat: 0.1 }); ok(D.mode === 'active', 'an action lifts the heap at once');
  t = run(D, t, 4, { wall: flatWall, flat: 0.1 }); let up = 0, cnt = 0; for (let li = 0; li < D.nl; li++) { const i = D.live[li]; if (D.owner[i] === 0 && D.pos[3 * i + 1] > 0.3) up++; cnt++; } ok(up > 0.25 * cnt, `lifted: ${(100 * up / cnt).toFixed(0)} % of the dots are back in the upper half`);
  const r2 = []; for (let li = 0; li < D.nl; li++) { const i = D.live[li]; r2.push(Math.hypot(D.pos[3 * i], D.pos[3 * i + 1], D.pos[3 * i + 2])); } r2.sort((a, b) => a - b); ok(r2[Math.floor(0.05 * r2.length)] > REST * 0.6, 'lifted dots are back in the shell'); }
// 5. sleep forces the settle even right after activity
{ const D = makeDots(5000, { ratio: 3, idleHold: 3 }); setContext(D, 3000, 3000, 0, true); stepDots(D, DT, DT, { wall: flatWall, flat: 0, asleep: true }); ok(D.mode === 'settled', 'asleep flag settles at once'); }
// 6. S21 r7 the chain is a driver: read -> radius (broad slow swell), write -> propulsion (whip, swirl); every cycle pushes; idle = gentle; waves travel and the field damps
{ const E = new WaveEngine({ NR: 12000, NW: 10000 }), F = makeField(), ax = axisOf(23, 66), U = uOf(ax), dt = 1 / 40; let tt = 0;
  const run = (sec, drive = true) => { let pk = 0; for (let i = 0; i < sec * 40; i++) { tt += dt; E.advance(dt); const pts = drive ? chainPoints(E, ax, U, REST / E.rho0()) : []; stepField(F, dt, pts.map((q) => { const l = Math.hypot(...q.p) || 1; return { d: q.p.map((c) => c / l), s: 2.8 * Math.sqrt(Math.hypot(...q.v)) * Math.min(1, l / REST) }; })); pk = Math.max(pk, F.peak); } return pk; };
  const idle = run(8); ok(idle > 0.002 && idle < 0.07, `idle: the chain keeps rippling the sand, gently (peak ${(100 * idle).toFixed(1)} % R)`);
  E.push('R', E.t, 3000, 3); const readPk = run(4); ok(readPk > 2 * idle, `injected tokens spin the cycles up: stronger swirl and bulge (peak ${(100 * readPk).toFixed(0)} % R, ${(readPk / idle).toFixed(0)}x idle)`);
  run(4); E.push('W', E.t, 3000, 3); const wPk = run(4); ok(wPk > 0.9 * readPk, `a write does the same kind of thing (peak ${(100 * wPk).toFixed(0)} % R vs ${(100 * readPk).toFixed(0)} % for the read): one orb, one motion`);
  const peakAt = () => { let b = 0, bi = 0; for (let i = 0; i < F.N; i++) if (F.h[i] > b) { b = F.h[i]; bi = i; } return bi; }; run(1.5); const i0 = peakAt(); run(0.5); const i1 = peakAt(), dir = (i) => [F.nx[3 * i], F.nx[3 * i + 1], F.nx[3 * i + 2]], ang = Math.acos(Math.max(-1, Math.min(1, dir(i0).reduce((s, c, k) => s + c * dir(i1)[k], 0))));
  ok(ang > 0.05, `the crest keeps travelling through the sand (${ang.toFixed(2)} rad in 0.5 s)`); const e0 = F.energy; run(6, false); ok(F.energy < 0.3 * e0, `with no push the waves damp out on their own (rms ${e0.toFixed(3)} -> ${F.energy.toFixed(3)} after 6 s)`); }
console.log(fails ? 'DOTS FAILED' : 'dots tests ok'); if (fails) process.exit(1);
