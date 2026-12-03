// lab11/dots.js: the PURE DOTS ENGINE (S21 phase A). One table of dots; every dot comes from a real event.
//   owner 0  = a CONTEXT dot: the tokens currently in context (count = tokens / ratio, split read / write); it lives while its token is in context.
//   owner >0 = an ACTION dot: one read / write action's tokens; born at the action's start (emitted as tokens stream), leaves a short moment after the action ends.
// Motion = the dots rule (grains.js: gravity toward the nucleus, friend attract, enemy repel, radial contact with the chain's surface table W(dir, kind)) PLUS a slow lift of each dot's direction toward its own
// home direction (so a heap that settled at the bottom spreads back over the whole sphere when activity resumes).
// IDLE / SLEEP: when no action runs and the surface is flat, the dots SETTLE under gravity (screen-down, given by setDown) into a heap at the bottom of the ball: each dot falls to its own resting spot inside a cap whose volume is
// proportional to the dot count. Activity lifts them back. No randomness while running: births use seeded hashes; nothing else is decorative.
import { GF, makeGrains, stepGrains, wallAt } from './grains.js';
export const REST = 0.84;   // the ball's rest radius in orb units (the overlay's REST and the dot shell share it: measured on rendered pixels in S21 r3)
export const DP = { ratio: 1, cap: 72000, actCap: 900, R0: REST, lift: 0.012, fall: 2.6, drag: 1.2, lat: 0.07, fadeIn: 0.35, fadeOut: 0.5, linger: 0.8, idleHold: 90, flat: 0.012, heapFill: 0.5, heapRef: 40000, shell: 0.05, kw: 0.5, drag: 2.5, dragR: 0.5 };
const hash = (n) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const unit = (i, a, b) => { const u = hash(i * 31 + a), v = hash(i * 57 + b), ct = 1 - 2 * u, st = Math.sqrt(Math.max(0, 1 - ct * ct)), ph = 2 * Math.PI * v; return [st * Math.cos(ph), ct, st * Math.sin(ph)]; };

export function makeDots(cap = DP.cap, P = {}) {
  const S = makeGrains(cap);
  return Object.assign(S, {
    P: { ...GF, ...DP, ...P }, owner: new Int32Array(cap), home: new Float32Array(3 * cap), born: new Float32Array(cap), dieAt: new Float32Array(cap).fill(Infinity), vel: new Float32Array(cap),
    tgt: new Float32Array(3 * cap), free: [], used: 0, acts: new Map(), dirty: 1, now: 0, mode: 'active', idleFor: 0, down: [0, -1, 0], tgtDown: null, heapN: -1, nCtx: [0, 0], seq: 1, settled: 0, ax: [0, 0, 1], U: [1, 0, 0],
    stats: { born: 0, died: 0 },
  });
}
const alloc = (D) => (D.free.length ? D.free.pop() : D.used < D.cap ? D.used++ : -1);
function birth(D, kind, owner, now, p, instant) {
  const i = alloc(D); if (i < 0) return -1;
  D.alive[i] = 1; D.kind[i] = kind; D.owner[i] = owner; D.born[i] = instant ? -1e9 : now; D.dieAt[i] = Infinity; D.vel[i] = 0; D.fresh[i] = 0; D.dirty = 1; D.stats.born++;
  const s = D.seq++, h = unit(i, s & 15, 5 + (s & 7)); D.home[3 * i] = h[0]; D.home[3 * i + 1] = h[1]; D.home[3 * i + 2] = h[2]; D.h[i] = hash(i * 7 + 3 + 977 * (s & 3));
  D.pos[3 * i] = p[0]; D.pos[3 * i + 1] = p[1]; D.pos[3 * i + 2] = p[2];
  // friend: another live dot of the same owner and kind (drawn once, here); enemy: the nearest of 8 seeded live dots of the other kind
  D.friend[i] = -1; D.enemy[i] = -1;
  if (D.used > 1) {
    for (let a = 0; a < 6; a++) { const j = Math.floor(hash(i * 131 + s + a * 17) * D.used); if (j !== i && D.alive[j] && D.owner[j] === owner && D.kind[j] === kind) { D.friend[i] = j; break; } }
    let bd = 1e9, bj = -1; for (let a = 0; a < 8; a++) { const j = Math.floor(hash(i * 977 + s * 3 + a * 61) * D.used); if (D.alive[j] && D.kind[j] !== kind) { const d = (D.pos[3 * j] - p[0]) ** 2 + (D.pos[3 * j + 1] - p[1]) ** 2 + (D.pos[3 * j + 2] - p[2]) ** 2; if (d < bd) { bd = d; bj = j; } } }
    D.enemy[i] = bj;
  }
  return i;
}
const kill = (D, i, now) => { if (D.alive[i] && D.dieAt[i] === Infinity) D.dieAt[i] = now + D.P.fadeOut; };
const shellPos = (D, h, home, i) => { const r = D.P.R0 * (1 - D.P.shell * h); return [home[0] * r, home[1] * r, home[2] * r]; };

// CONTEXT: the tokens in context, split read / write. Dots appear / leave to match the counts (oldest context dot of that kind leaves first). instant = the page's first fill (no fade-in).
export function setContext(D, nR, nW, now = D.now, instant = false) {
  const want = [Math.max(0, Math.round(nR / D.P.ratio)), Math.max(0, Math.round(nW / D.P.ratio))];
  for (let k = 0; k < 2; k++) {
    let have = 0, list = null; for (let i = 0; i < D.used; i++) if (D.alive[i] && D.owner[i] === 0 && D.kind[i] === k && D.dieAt[i] === Infinity) have++;
    let diff = want[k] - have; D.nCtx[k] = want[k];
    if (diff > 0) { const room = D.cap - D.P.actCap; for (let n = 0; n < diff; n++) { let live = 0; if (D.used - D.free.length >= room) break; const idx = D.used; const h = hash(idx * 7 + 3 + n); const hm = unit(idx + n, 1, 2), p = D.mode === 'settled' ? [0, -D.P.R0 * 0.9, 0] : shellPos(D, h, hm, idx); const i = birth(D, k, 0, now, p, instant); if (i < 0) break; if (D.mode === 'settled') { D.tgtDown = null; } } }
    else if (diff < 0) { list = []; for (let i = 0; i < D.used; i++) if (D.alive[i] && D.owner[i] === 0 && D.kind[i] === k && D.dieAt[i] === Infinity) list.push(i); list.sort((a, b) => D.born[a] - D.born[b]); for (let n = 0; n < -diff && n < list.length; n++) kill(D, list[n], now); }
  }
  D.heapN = -1;
}
// ACTION: tokens of one read (kind 0) / write (kind 1) action over [t0, t0 + dur]; dots are emitted as the tokens stream and leave `linger` after the end.
export function addAction(D, a, now = D.now) {
  const n = Math.max(1, Math.min(D.P.actCap, Math.round(a.tokens / D.P.ratio))); D.acts.set(a.id, { id: a.id, kind: a.kind, t0: a.t0, dur: Math.max(0.05, a.dur), n, made: 0, idx: [] }); return n;
}
export const actionsLive = (D) => D.acts.size;

const rebuildLive = (D) => { let n = 0; for (let i = 0; i < D.used; i++) if (D.alive[i]) D.live[n++] = i; D.nl = n; D.dirty = 0; };

// surface flatness: max |table - 1| (the chain's own deviation from the rest sphere)
export function flatness(T) { let m = 0; for (let i = 0; i < T.length; i += 7) m = Math.max(m, Math.abs(T[i] - 1)); return m; }

// the heap: cap of height y (from the bottom of a sphere of radius Rc) holding vol = fill * sphere volume * N / Nref; every dot gets a stable resting spot (volume-uniform in the cap)
function heapTargets(D) {
  const P = D.P, N = D.nl, Rc = P.R0 * 0.97, V = (4 / 3) * Math.PI * Rc ** 3, vol = Math.min(0.9, P.heapFill * N / P.heapRef) * V;
  const capV = (y) => (Math.PI * y * y * (3 * Rc - y)) / 3; let lo = 0, hi = 2 * Rc; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (capV(m) < vol) lo = m; else hi = m; } const Hc = (lo + hi) / 2; D.heapH = Hc;
  const inv = new Float32Array(257); { let y = 0; for (let k = 0; k <= 256; k++) { const tv = (k / 256) * capV(Hc); let a = 0, b = Hc; for (let q = 0; q < 28; q++) { const m = (a + b) / 2; if (capV(m) < tv) a = m; else b = m; } inv[k] = (a + b) / 2; } }
  const g = D.down, gl = Math.hypot(g[0], g[1], g[2]) || 1, d = [g[0] / gl, g[1] / gl, g[2] / gl], ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let e1 = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]]; const l1 = Math.hypot(...e1); e1 = e1.map((x) => x / l1);
  const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
  for (let li = 0; li < D.nl; li++) {
    const i = D.live[li], u = hash(i * 13 + 1) * 256, k0 = Math.min(255, Math.floor(u)), y = inv[k0] + (inv[k0 + 1] - inv[k0]) * (u - k0), s = Rc - y, rho = Math.sqrt(Math.max(0, Rc * Rc - s * s)) * Math.sqrt(hash(i * 17 + 2)) * 0.98, ph = 2 * Math.PI * hash(i * 19 + 3);   // s = coordinate along -down measured from the centre (down is +d), the heap sits at +d
    const along = -s, c1 = rho * Math.cos(ph), c2 = rho * Math.sin(ph);
    D.tgt[3 * i] = d[0] * -along + e1[0] * c1 + e2[0] * c2; D.tgt[3 * i + 1] = d[1] * -along + e1[1] * c1 + e2[1] * c2; D.tgt[3 * i + 2] = d[2] * -along + e1[2] * c1 + e2[2] * c2;
  }
  D.tgtDown = d; D.heapN = N;
}
export const setDown = (D, v) => { D.down = v; };

// one step of dt seconds. env = { wall(x,y,z,kind), flat (surface flatness 0..), asleep (force settle), ax, U }
export function stepDots(D, dt, now, env = {}) {
  const P = D.P; D.now = now;
  // births from the action emission schedules; action deaths
  for (const a of D.acts.values()) {
    const f = Math.max(0, Math.min(1, (now - a.t0) / a.dur)), want = Math.round(a.n * f);
    const pole = env.ax || D.ax; while (a.made < want) { const p = [pole[0] * P.R0 * 0.9, pole[1] * P.R0 * 0.9, pole[2] * P.R0 * 0.9], i = birth(D, a.kind, a.id, now, p, false); if (i < 0) { a.made = want; break; } a.idx.push(i); a.made++; }
    if (now > a.t0 + a.dur + P.linger) { for (const i of a.idx) kill(D, i, now); D.acts.delete(a.id); }
  }
  let freed = false; for (let i = 0; i < D.used; i++) if (D.alive[i] && now >= D.dieAt[i]) { D.alive[i] = 0; D.free.push(i); D.friend[i] = D.enemy[i] = -1; D.owner[i] = -1; freed = true; D.stats.died++; D.dirty = 1; }
  if (D.dirty) rebuildLive(D);
  // mode: settle when nothing acts and the surface is flat for idleHold seconds (or forced); lift as soon as an action or a wave appears
  const busy = D.acts.size > 0;   // S21 r6: the chain keeps stirring the dots while there is context; only sleep or long inactivity (idleHold s without an action) lets them settle
  if (env.asleep) D.idleFor = P.idleHold; else if (busy) D.idleFor = 0; else D.idleFor += dt;
  const settle = !busy && D.idleFor >= P.idleHold; D.mode = settle ? 'settled' : 'active';
  if (settle) {
    if (D.heapN !== D.nl || !D.tgtDown || Math.hypot(D.down[0] - D.tgtDown[0], D.down[1] - D.tgtDown[1], D.down[2] - D.tgtDown[2]) > 0.01) heapTargets(D);
    const g = D.down, gl = Math.hypot(g[0], g[1], g[2]) || 1, dx = g[0] / gl, dy = g[1] / gl, dz = g[2] / gl, k = 1 - Math.exp(-dt * 6), L = D.live; let rest = 0;
    for (let li = 0; li < D.nl; li++) {
      const i = L[li], x = D.pos[3 * i], y = D.pos[3 * i + 1], z = D.pos[3 * i + 2], tx = D.tgt[3 * i], ty = D.tgt[3 * i + 1], tz = D.tgt[3 * i + 2];
      const sa = x * dx + y * dy + z * dz, ta = tx * dx + ty * dy + tz * dz;   // coordinate along down
      // lateral (perpendicular to down): ease toward the target's lateral position; along down: free fall to the target's level, then rest
      let lx = x - sa * dx, ly = y - sa * dy, lz = z - sa * dz; const tlx = tx - ta * dx, tly = ty - ta * dy, tlz = tz - ta * dz; lx += (tlx - lx) * k * P.lat * 8; ly += (tly - ly) * k * P.lat * 8; lz += (tlz - lz) * k * P.lat * 8;
      let v = D.vel[i] + P.fall * dt, na = sa + v * dt; if (na >= ta) { na = ta; v = 0; if (Math.abs(lx - tlx) + Math.abs(ly - tly) + Math.abs(lz - tlz) < 0.004) rest++; }
      D.vel[i] = v; D.pos[3 * i] = lx + na * dx; D.pos[3 * i + 1] = ly + na * dy; D.pos[3 * i + 2] = lz + na * dz;
    }
    D.settled = D.nl ? rest / D.nl : 1;
    return;
  }
  D.settled = 0; D.tgtDown = null; D.heapN = -1;
  const wall = env.wall || ((x, y, z) => P.R0);
  stepGrains(D, P, wall);
  if (env.drivers && env.drivers.length) {   // each cycle's moving end drags the dots whose direction is near its own along ITS velocity (the tangential part), like a clock hand stirring the ball; the radial bulge is the wave field (the wall)
    const Q = D.P, sg = 2 / (Q.dragR * Q.dragR); for (const dr of env.drivers) { const l = Math.hypot(dr.p[0], dr.p[1], dr.p[2]) || 1, ux = dr.p[0] / l, uy = dr.p[1] / l, uz = dr.p[2] / l, reach = Math.min(1, l / Q.R0), vx = dr.v[0], vy = dr.v[1], vz = dr.v[2]; if (vx * vx + vy * vy + vz * vz < 1e-10) continue;
      for (let li = 0; li < D.nl; li++) { const i = D.live[li], x = D.pos[3 * i], y = D.pos[3 * i + 1], z = D.pos[3 * i + 2], r = Math.hypot(x, y, z) || 1e-9, c = (x * ux + y * uy + z * uz) / r; if (c < 0.3) continue;
        const g = Q.drag * dt * reach * Math.exp(-sg * (1 - c)), nx = x / r, ny = y / r, nz = z / r, vr = vx * nx + vy * ny + vz * nz; D.pos[3 * i] += (vx - vr * nx) * g; D.pos[3 * i + 1] += (vy - vr * ny) * g; D.pos[3 * i + 2] += (vz - vr * nz) * g; } } }
  // lift: each dot's direction eases toward its home direction (keeps radius), so a settled heap spreads back over the ball
  const L = D.live, lam = P.lift, p = D.pos; for (let li = 0; li < D.nl; li++) {
    const i = L[li]; D.vel[i] = 0; const x = p[3 * i], y = p[3 * i + 1], z = p[3 * i + 2], r = Math.hypot(x, y, z) || 1e-9, hx = D.home[3 * i], hy = D.home[3 * i + 1], hz = D.home[3 * i + 2];
    const dx = x / r + (hx - x / r) * lam, dy = y / r + (hy - y / r) * lam, dz = z / r + (hz - z / r) * lam, l = Math.hypot(dx, dy, dz) || 1e-9; p[3 * i] = dx / l * r; p[3 * i + 1] = dy / l * r; p[3 * i + 2] = dz / l * r;
  }
}
// per-dot display alpha 0..1 (fade in at birth, fade out before death)
export const fadeOf = (D, i, now) => Math.max(0, Math.min(1, (now - D.born[i]) / D.P.fadeIn, (D.dieAt[i] - now) / D.P.fadeOut));
export const counts = (D) => { const c = { ctx: [0, 0], act: [0, 0], live: 0 }; for (let i = 0; i < D.used; i++) if (D.alive[i] && D.dieAt[i] === Infinity) { c.live++; (D.owner[i] === 0 ? c.ctx : c.act)[D.kind[i]]++; } return c; };
export { wallAt };

// ---- the SAND WAVE FIELD (S21 r6): a damped wave equation on the sphere, h(dir, t) = fractional radius displacement, on a fixed Fibonacci node graph (6 nearest neighbours).
//   h'' = KAPPA * sum_j (h_j - h_i) - W0 h - GAMMA h' + force.  The chain's joints are the force: each joint pushes the nodes near its direction by (its speed x its arm weight x how far out it is). The dots' wall is R0 (1 + h(dir)),
//   so the tip's sweep raises a bulge in the sand that travels on (about 1.8 rad/s) and damps out (amplitude e-fold about 1.5 s) after the tip has passed.
export const FP = { N: 1600, kappa: 258, w0: 1.5, gamma: 1.3, sigma: 0.4, kf: 1.0, hmax: 0.6 };
let FCACHE = null;
export function makeField(P = {}) {
  const p = { ...FP, ...P }, N = p.N; if (FCACHE && FCACHE.N === N) return { ...FCACHE, p, h: new Float32Array(N), v: new Float32Array(N), f: new Float32Array(N), peak: 0, energy: 0 };
  const nx = new Float32Array(3 * N), knn = new Int32Array(6 * N), ga = 0.5 * (3 - Math.sqrt(5)) * 2 * Math.PI;
  for (let i = 0; i < N; i++) { const z = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - z * z), a = i * ga; nx[3 * i] = r * Math.cos(a); nx[3 * i + 1] = z; nx[3 * i + 2] = r * Math.sin(a); }
  for (let i = 0; i < N; i++) { const d = []; for (let j = 0; j < N; j++) if (j !== i) d.push([-(nx[3 * i] * nx[3 * j] + nx[3 * i + 1] * nx[3 * j + 1] + nx[3 * i + 2] * nx[3 * j + 2]), j]); d.sort((a, b) => a[0] - b[0]); for (let k = 0; k < 6; k++) knn[6 * i + k] = d[k][1]; }
  // symmetric edge set (union of the kNN relation both ways): a symmetric Laplacian has real eigenvalues only, so no mode can grow
  const adj = Array.from({ length: N }, () => new Set()); for (let i = 0; i < N; i++) for (let k = 0; k < 6; k++) { const j = knn[6 * i + k]; adj[i].add(j); adj[j].add(i); }
  const off = new Int32Array(N + 1); for (let i = 0; i < N; i++) off[i + 1] = off[i] + adj[i].size; const nb = new Int32Array(off[N]); for (let i = 0; i < N; i++) { let q = off[i]; for (const j of adj[i]) nb[q++] = j; }
  const NA = 96, NP = 48, g3 = new Int32Array(3 * NA * NP), gw = new Float32Array(3 * NA * NP);
  for (let ia = 0; ia < NA; ia++) for (let ip = 0; ip < NP; ip++) { const az = 2 * Math.PI * (ia + 0.5) / NA, th = Math.PI * (ip + 0.5) / NP, x = Math.sin(th) * Math.cos(az), y = Math.cos(th), z = Math.sin(th) * Math.sin(az), best = [[-9, 0], [-9, 0], [-9, 0]];
    for (let j = 0; j < N; j++) { const c = x * nx[3 * j] + y * nx[3 * j + 1] + z * nx[3 * j + 2]; if (c > best[2][0]) { best[2] = [c, j]; best.sort((a, b) => b[0] - a[0]); } }
    let ws = 0; const ww = best.map((b) => { const w = 1 / (1e-3 + Math.acos(Math.min(1, b[0]))); ws += w; return w; }); for (let k = 0; k < 3; k++) { g3[3 * (ia * NP + ip) + k] = best[k][1]; gw[3 * (ia * NP + ip) + k] = ww[k] / ws; } }
  FCACHE = { N, nx, nb, off, NA, NP, g3, gw }; return { ...FCACHE, p, h: new Float32Array(N), v: new Float32Array(N), f: new Float32Array(N), peak: 0, energy: 0 };
}
// drivers: [{ d: [x,y,z] unit direction, s: strength }]  (strength = speed x weight x reach, already combined by the caller)
export function stepField(F, dt, drivers) {
  const { N, nx, nb, off, h, v, f, p } = F; f.fill(0);
  const sg = 2 / (p.sigma * p.sigma); for (const dr of drivers) { if (!(dr.s > 1e-9)) continue; for (let i = 0; i < N; i++) { const c = nx[3 * i] * dr.d[0] + nx[3 * i + 1] * dr.d[1] + nx[3 * i + 2] * dr.d[2]; if (c > 0.2) f[i] += p.kf * dr.s * Math.exp(-sg * (1 - c)); } }
  let pk = 0, en = 0; const hd = dt / 2; for (let sub = 0; sub < 2; sub++) { for (let i = 0; i < N; i++) { let lap = 0; const o0 = off[i], o1 = off[i + 1]; for (let q = o0; q < o1; q++) lap += h[nb[q]] - h[i]; v[i] += (p.kappa * lap - p.w0 * h[i] - p.gamma * v[i] + f[i]) * hd; } for (let i = 0; i < N; i++) h[i] += v[i] * hd; }
  for (let i = 0; i < N; i++) { if (h[i] > p.hmax) h[i] = p.hmax; else if (h[i] < -p.hmax) h[i] = -p.hmax; const a = Math.abs(h[i]); if (a > pk) pk = a; en += h[i] * h[i]; } F.peak = pk; F.energy = Math.sqrt(en / N);
}
export function fieldAt(F, x, y, z) {
  const l = Math.hypot(x, y, z) || 1, dx = x / l, dy = y / l, dz = z / l, th = Math.acos(Math.max(-1, Math.min(1, dy))); let az = Math.atan2(dz, dx); if (az < 0) az += 2 * Math.PI;
  const ia = Math.min(F.NA - 1, Math.floor(az / (2 * Math.PI) * F.NA)), ip = Math.min(F.NP - 1, Math.floor(th / Math.PI * F.NP)), b = 3 * (ia * F.NP + ip); return F.h[F.g3[b]] * F.gw[b] + F.h[F.g3[b + 1]] * F.gw[b + 1] + F.h[F.g3[b + 2]] * F.gw[b + 2];
}
