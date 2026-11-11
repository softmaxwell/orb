// node grains.test.mjs : the dots-style grain forces on the pure update function (grains.js)
import { GF, makeGrains, setActions, rewire, spawn, stepGrains, nearSurface, wallAt } from './grains.js';
import { WaveEngine, axisOf, uOf } from './waves.js';
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const ax = [0, 0, 1], U = [1, 0, 0], NA = 128, NP = 96, flat = new Float32Array(NA * NP * 2).fill(1);
const mk = (n = 400) => { const S = makeGrains(n); setActions(S, [{ a: 0, b: n / 2, kind: 0 }, { a: n / 2, b: n, kind: 1 }]); for (let i = 0; i < n; i++) spawn(S, i, ax, U, true); rewire(S); return S; };
const wallOf = (T) => (x, y, z, k) => GF.R0 * (T ? 1 : 1) * 1; // flat wall default
const wf = (T) => (x, y, z, k) => { const l = Math.hypot(x, y, z) || 1; return GF.R0 * (T === 'bulge' ? 1 + 0.35 * Math.exp(-((z / l - 1) ** 2) / 0.08) * (k === 0 ? 1 : 0.5) : 1); };
const P = (o = {}) => ({ ...GF, ...o });
const mean = (S, kind, f) => { let s = 0, n = 0; for (let i = 0; i < S.cap; i++) if (S.alive[i] && S.kind[i] === kind) { s += f(i); n++; } return s / n; };
const cen = (S, kind) => [0, 1, 2].map((k) => mean(S, kind, (i) => S.pos[3 * i + k]));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
// 1. contraction factor applied exactly (no friends/enemies, wall far away, no spring)
{ const S = mk(50), before = S.pos.slice(); stepGrains(S, P({ friend: 0, enemy: 0, kw: 0, tol: 100 }), () => 10); let w = 0; for (let i = 0; i < 150; i++) w = Math.max(w, Math.abs(S.pos[i] - 0.995 * before[i])); ok(w < 1e-6, `contraction: every coordinate scaled by 0.995 (max err ${w.toExponential(1)})`); }
// 2. friends pull same-action grains closer (mean distance to the action's centroid shrinks), enemies off
const pp = (S, i) => [S.pos[3 * i], S.pos[3 * i + 1], S.pos[3 * i + 2]];
const spread = (S, kind) => mean(S, kind, (i) => dist(pp(S, i), pp(S, S.friend[i])));   // mean distance of a grain to its friend
const cross = (S) => { let a = 0, b = 0, na = 0, nb = 0; for (let i = 0; i < S.cap; i += 3) for (let j = 1; j < S.cap; j += 3) { const d = dist(pp(S, i), pp(S, j)); if (S.kind[i] !== S.kind[j]) { a += d; na++; } else if (i !== j) { b += d; nb++; } } return a / na - b / nb; };   // mean inter-colour distance minus mean same-colour distance
{ const A = mk(), B = mk(); const s0 = spread(A, 0); for (let n = 0; n < 150; n++) { stepGrains(A, P({ enemy: 0 }), wf()); stepGrains(B, P({ enemy: 0, friend: 0 }), wf()); } ok(spread(A, 0) < 0.8 * spread(B, 0), `friends: mean distance to friend ${spread(A, 0).toFixed(3)} (forces) < ${spread(B, 0).toFixed(3)} (off), start ${s0.toFixed(3)}`); }
// 3. enemies separate read from write (distance between the colour centroids grows)
{ const A = mk(), B = mk(); for (let n = 0; n < 400; n++) { stepGrains(A, P({ friend: 0 }), wf()); stepGrains(B, P({ friend: 0, enemy: 0 }), wf()); } const dA = cross(A), dB = cross(B), d0 = cross(mk()); ok(dA > d0 + 0.01 && dA > dB + 0.01, `enemies: mean inter-colour minus same-colour distance ${dA.toFixed(3)} (on) vs ${dB.toFixed(3)} (off), start ${d0.toFixed(3)}`); }
// 4. never beyond the surface wall (+ tolerance), also while the wall moves (bulge appears then leaves)
{ const S = mk(); let worst = 0; for (let n = 0; n < 300; n++) { const bulge = n > 40 && n < 160, w = (x, y, z, k) => { const l = Math.hypot(x, y, z) || 1; return GF.R0 * (bulge ? 1 + 0.4 * Math.exp(-((z / l - 1) ** 2) / 0.1) : 1); }; stepGrains(S, P(), w); for (let i = 0; i < S.cap; i++) { const r = Math.hypot(S.pos[3 * i], S.pos[3 * i + 1], S.pos[3 * i + 2]); worst = Math.max(worst, r / w(S.pos[3 * i], S.pos[3 * i + 1], S.pos[3 * i + 2]) - 1); } } ok(worst <= GF.tol + 1e-4, `wall: worst overshoot ${worst.toExponential(2)} <= tol ${GF.tol}`); }
// 5. a bulge is followed (sharp packed bulge), then idle returns to the rest radius
{ const S = mk(); const bw = (on) => (x, y, z, k) => { const l = Math.hypot(x, y, z) || 1; return GF.R0 * (on ? 1 + 0.4 * Math.exp(-((z / l - 1) ** 2) / 0.1) : 1); };
  for (let n = 0; n < 200; n++) stepGrains(S, P(), bw(true)); const sh = nearSurface(S, bw(true), 0.1); ok(sh > 0.8, `during the wave ${(100 * sh).toFixed(0)}% of grains within 0.1 R of the chain surface`);
  for (let n = 0; n < 300; n++) stepGrains(S, P(), bw(false)); let mx = 0, mn = 9; for (let i = 0; i < S.cap; i++) { const r = Math.hypot(S.pos[3 * i], S.pos[3 * i + 1], S.pos[3 * i + 2]) / GF.R0; mx = Math.max(mx, r); mn = Math.min(mn, r); } ok(mx <= 1 + GF.tol && mn > 1 - GF.shell - 0.03, `idle: all grains in the rest shell [${mn.toFixed(3)}, ${mx.toFixed(3)}] R`);
  const a = S.pos.slice(); stepGrains(S, P(), bw(false)); let mv = 0; for (let i = 0; i < a.length; i++) mv = Math.max(mv, Math.abs(a[i] - S.pos[i])); ok(mv < 0.01, `idle: nothing keeps moving once settled (max step ${mv.toExponential(1)})`); }
// 6. colours never change, no grain outlives its action, links only change when an action arrives
{ const S = mk(), kind0 = S.kind.slice(), fr = S.friend.slice(), en = S.enemy.slice(); for (let n = 0; n < 100; n++) stepGrains(S, P(), wf());
  ok(S.kind.every((v, i) => v === kind0[i]) && S.friend.every((v, i) => v === fr[i]) && S.enemy.every((v, i) => v === en[i]), 'running steps never change a colour or a link (no hidden randomness)');
  setActions(S, [{ a: 0, b: 200, kind: 0 }, { a: 200, b: 300, kind: 1 }, { a: 300, b: 350, kind: 0 }]); for (let i = 300; i < 350; i++) spawn(S, i, ax, U, false); rewire(S); let moved = 0; for (let i = 0; i < 200; i++) if (S.friend[i] !== fr[i]) moved++; ok(moved === 0, 'a new action leaves existing actions\' friends alone'); ok(S.alive.slice(350).every((v) => v === 0) && S.friend[360] === -1, 'grains of an ended action are dead (not simulated, no links)'); const p = S.pos.slice(350 * 3); stepGrains(S, P(), wf()); ok(S.pos.slice(350 * 3).every((v, i) => v === p[i]), 'dead grains do not move');
  ok(S.kind.slice(300, 350).every((v) => v === 0) && S.kind.slice(200, 300).every((v) => v === 1), 'new action ranges carry their own colour'); }
// 7. the sim step costs well under a frame at 60k live grains
{ const n = 60000, S = makeGrains(n); setActions(S, Array.from({ length: 40 }, (_, k) => ({ a: k * n / 40, b: (k + 1) * n / 40, kind: k & 1 }))); for (let i = 0; i < n; i++) spawn(S, i, ax, U, true); rewire(S); const w = wf(); stepGrains(S, P(), w); const t0 = performance.now(); for (let k = 0; k < 10; k++) stepGrains(S, P(), w); const ms = (performance.now() - t0) / 10; console.log(`info: ${ms.toFixed(2)} ms/step at ${n} grains`); ok(ms < 16, 'grain step < 16 ms at 60k grains'); }
// 8. owner bug 11/10 (half-empty orb): at rest the sand fills the ball evenly at EVERY chain orientation, also after many actions arrive over time; the rest surface table is >= 0.8 rest everywhere
for (const pitch of [0, 66, -66]) {
  const E = new WaveEngine({ restArms: 0 }), a3 = axisOf(23, pitch), U3 = uOf(a3), tb = E.surfaces2(128, 96); let mn = 9; for (let i = 0; i < tb.R.length; i++) mn = Math.min(mn, tb.R[i], tb.W[i]);
  ok(mn > 0.8, `pitch ${pitch}: rest surface table min ${mn.toFixed(3)} > 0.8 rest (and max ${Math.max(...tb.R).toFixed(3)})`);
  const T = new Float32Array(tb.R.length * 2); for (let i = 0; i < tb.R.length; i++) { T[2 * i] = tb.R[i]; T[2 * i + 1] = tb.W[i]; }
  const n = 7000, S = makeGrains(n), wall = (x, y, z, k) => wallAt(T, 128, 96, a3, U3, x, y, z, k) * GF.R0; let cursor = 0; const acts = [];
  for (let a = 0; a < 40; a++) { const m = 60 + 40 * (a % 5); acts.push({ a: cursor, b: Math.min(n, cursor + m), kind: a & 1, id: a }); cursor += m; if (cursor >= n) break; }   // 40 actions arriving one by one
  for (let k = 1; k <= acts.length; k++) { const prev = S.alive.slice(); setActions(S, acts.slice(0, k), k); for (let i = 0; i < n; i++) if (S.alive[i] && !prev[i]) spawn(S, i, a3, U3, k < 3, GF.R0); rewire(S, k); for (let st = 0; st < 12; st++) stepGrains(S, { ...GF, gravity: 0.97, friend: 0.026, enemy: 0 }, wall); }
  for (let st = 0; st < 300; st++) stepGrains(S, { ...GF, gravity: 0.97, friend: 0.026, enemy: 0 }, wall);
  const bal = (d) => { let up = 0, m = 0; for (let i = 0; i < n; i++) if (S.alive[i]) { m++; if (S.pos[3 * i] * d[0] + S.pos[3 * i + 1] * d[1] + S.pos[3 * i + 2] * d[2] > 0) up++; } return up / m; };
  const fr = [a3, [0, 1, 0], [1, 0, 0], U3].map(bal), worst = Math.max(...fr.map((f) => Math.abs(f - 0.5)));
  ok(worst < 0.1, `pitch ${pitch}: grain hemisphere balance (axis/world-up/x/U) ${fr.map((f) => f.toFixed(3)).join(' ')}, worst |f-0.5| ${worst.toFixed(3)} < 0.1`);
}
// 9. the step cost follows the LIVE grains, not the capacity: 7k live grains of a 110k cap
{ const cap = 110592, S = makeGrains(cap); setActions(S, [{ a: 0, b: 3500, kind: 0 }, { a: 100000, b: 103500, kind: 1 }]); for (let i = 0; i < cap; i++) if (S.alive[i]) spawn(S, i, ax, U, true); rewire(S); const wl = () => GF.R0; stepGrains(S, GF, wl); const t0 = performance.now(); for (let i = 0; i < 20; i++) stepGrains(S, GF, wl); const ms = (performance.now() - t0) / 20; ok(ms < 4, `7k live grains in a 110k capacity: ${ms.toFixed(2)} ms/step < 4`); }
console.log(fails ? `${fails} FAILED` : 'all grains tests passed'); process.exit(fails ? 1 : 0);
