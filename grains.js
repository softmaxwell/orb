// lab11/grains.js: the dots.morgaes.is-style grain forces, as ONE pure update function (node-testable; gl-orb.js drives it and uploads the positions to the sand shader).
// Truth model: the SHAPE is the chain (the 2-D surface table). These forces only govern how grains fill and ride that shape.
// One step, per live grain i (all reads use the positions at the start of the step):
//   p' = gravity * p                                   contraction toward the nucleus (the dots rule factor 0.995)
//      + friend * (pf - p) * (1 - dc/|pf - p|)         attract its friend (same action) once farther than the contact distance dc (packing: a clump does not collapse to a point)
//      + enemy * R0 * (p - pe)/|p - pe| * (1 - |p - pe|/2R0)   repel its enemy (opposite kind: the nearest opposite grain, among 48 seeded candidates, at the moment its action arrived), fading to 0 at the far side
//   radial contact with the chain surface W(dir, kind) = R0 * s(dir): the wall carries a grain out as it rises (spring kw toward its lodging depth W*(1 - shell*h)) and stops it at the surface (clamp).
// Friend / enemy links are drawn ONLY when a new labelled action arrives (setActions), from a seeded hash: no randomness while running. Colour (kind) is never rewritten.
export const GF = { on: 1, gravity: 0.995, friend: 0.020, enemy: 0.010, kw: 0.2, shell: 0.08, dc: 0.3, R0: 0.95, tol: 0.004 };
const hash = (n) => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

export function makeGrains(cap) {
  return { cap, pos: new Float32Array(3 * cap), tmp: new Float32Array(3 * cap), kind: new Uint8Array(cap), act: new Int32Array(cap).fill(-1), friend: new Int32Array(cap).fill(-1), enemy: new Int32Array(cap).fill(-1),
    alive: new Uint8Array(cap), live: new Int32Array(cap), nl: 0, fresh: new Uint8Array(cap), h: new Float32Array(cap).map((_, i) => hash(i * 7 + 3)), acts: [], seeded: false };
}
// the surface table lookup (the shader's own formula): table T = Float32Array [ia * NP + ip] * 2 + (0 blue/read, 1 red/write), chain frame ax / U / V = ax x U
export function wallAt(T, NA, NP, ax, U, x, y, z, kind) {
  const l = Math.hypot(x, y, z) || 1, dx = x / l, dy = y / l, dz = z / l, cz = Math.max(-1, Math.min(1, dx * ax[0] + dy * ax[1] + dz * ax[2]));
  const V0 = ax[1] * U[2] - ax[2] * U[1], V1 = ax[2] * U[0] - ax[0] * U[2], V2 = ax[0] * U[1] - ax[1] * U[0];
  const tz = Math.acos(cz); let pz = Math.atan2(dx * V0 + dy * V1 + dz * V2, dx * U[0] + dy * U[1] + dz * U[2]); if (pz < 0) pz += 2 * Math.PI;
  const ua = pz * NA / (2 * Math.PI), up = tz * (NP - 1) / Math.PI; let ia = Math.floor(ua), ip = Math.min(Math.floor(up), NP - 2); const fa = ua - ia, fp = up - ip, i1 = (ia + 1) % NA; ia %= NA;
  const g = (a, p) => T[2 * (a * NP + p) + kind];
  const t0 = g(ia, ip) * (1 - fp) + g(ia, ip + 1) * fp, t1 = g(i1, ip) * (1 - fp) + g(i1, ip + 1) * fp; return t0 * (1 - fa) + t1 * fa;
}
// (re)declare the actions: acts = [{a, b, kind}] rank ranges (grain ranks). Grains outside every range are dead (an action's grains live exactly as long as the action). A grain whose action id changed or is new gets new links.
export function setActions(S, acts, seed = 1) {
  const N = S.cap; (S.old || (S.old = new Int32Array(N), S.idx = new Int32Array(N))).set(S.act); const old = S.old; S.act.fill(-1); S.alive.fill(0); S.acts = acts;   // ac.id (default: list position) is the action's stable identity
  acts.forEach((ac, k) => { for (let i = Math.max(0, ac.a); i < Math.min(N, ac.b); i++) { S.act[i] = ac.id ?? k; S.idx[i] = k; S.kind[i] = ac.kind; S.alive[i] = 1; } });
  S.nl = 0; for (let i = 0; i < N; i++) if (S.alive[i]) S.live[S.nl++] = i;   // compact live list: the step cost follows the live grains, not the capacity
  for (let i = 0; i < N; i++) {
    if (!S.alive[i]) { S.friend[i] = S.enemy[i] = -1; S.fresh[i] = 0; continue; }
    const kept = old[i] === S.act[i] && S.friend[i] >= 0 && S.alive[S.friend[i]] && S.act[S.friend[i]] === S.act[i] && S.enemy[i] >= 0 && S.alive[S.enemy[i]] && S.kind[S.enemy[i]] !== S.kind[i];
    if (kept) continue;   // rewire only what a new action changed
    const ac = acts[S.idx[i]], n = ac.b - ac.a; S.friend[i] = n > 1 ? ac.a + Math.floor(hash(i * 131 + seed) * n) : -1; if (S.friend[i] === i) S.friend[i] = ac.a + ((i - ac.a + 1) % n);
    S.enemy[i] = -1; S.fresh[i] = 1;   // the enemy is picked by rewire() once the new grains have a position
  }
}
// pick the enemy of every freshly linked grain: the nearest of 48 seeded candidates of the opposite kind (deterministic, only at action arrival)
export function rewire(S, seed = 1, K = 48) {
  const byKind = [[], []]; for (let i = 0; i < S.cap; i++) if (S.alive[i]) byKind[S.kind[i]].push(i);
  for (let i = 0; i < S.cap; i++) {
    if (!S.fresh[i]) continue; S.fresh[i] = 0; const opp = byKind[1 - S.kind[i]]; if (!opp.length) { S.enemy[i] = -1; continue; }
    let best = -1, bd = 1e9; for (let c = 0; c < Math.min(K, opp.length); c++) { const j = opp[Math.floor(hash(i * 977 + c * 61 + seed * 3) * opp.length)], d = (S.pos[3 * i] - S.pos[3 * j]) ** 2 + (S.pos[3 * i + 1] - S.pos[3 * j + 1]) ** 2 + (S.pos[3 * i + 2] - S.pos[3 * j + 2]) ** 2; if (d < bd) { bd = d; best = j; } }
    S.enemy[i] = best;
  }
}
// place a grain that has just become live: ALWAYS uniformly over the sphere of directions (the old 'cap around the travel pole' made every new action pile up at the mouth and the sand drift into one hemisphere; nothing else mixes grains angularly). `uniform` is kept for the signature only.
export function spawn(S, i, ax, U, uniform, R0 = GF.R0) {
  const u = hash(i * 31 + 5), v = hash(i * 57 + 11), ph = 2 * Math.PI * v, ct = 1 - 2 * u, st = Math.sqrt(Math.max(0, 1 - ct * ct));
  const V = [ax[1] * U[2] - ax[2] * U[1], ax[2] * U[0] - ax[0] * U[2], ax[0] * U[1] - ax[1] * U[0]];
  const ca = Math.cos(ph) * st, cb = Math.sin(ph) * st; for (let k = 0; k < 3; k++) S.pos[3 * i + k] = R0 * (ct * ax[k] + ca * U[k] + cb * V[k]);
}
// ONE step of the grain dynamics. wall(x, y, z, kind) -> surface radius (absolute). Returns nothing; positions in S.pos are updated.
export function stepGrains(S, P, wall) {
  const p = S.pos, q = S.tmp, R0 = P.R0 ?? GF.R0, L = S.live, nl = S.nl;
  for (let li = 0; li < nl; li++) {
    const i = L[li];
    const x = p[3 * i], y = p[3 * i + 1], z = p[3 * i + 2]; let nx = P.gravity * x, ny = P.gravity * y, nz = P.gravity * z;
    const f = S.friend[i];
    if (f >= 0 && S.alive[f] && P.friend) { const dx = p[3 * f] - x, dy = p[3 * f + 1] - y, dz = p[3 * f + 2] - z, d = Math.hypot(dx, dy, dz) || 1e-9, c = d > P.dc * R0 ? P.friend * (1 - P.dc * R0 / d) : 0; nx += c * dx; ny += c * dy; nz += c * dz; }
    const e = S.enemy[i];
    if (e >= 0 && S.alive[e] && P.enemy) { const dx = x - p[3 * e], dy = y - p[3 * e + 1], dz = z - p[3 * e + 2], d = Math.hypot(dx, dy, dz) || 1e-9, c = P.enemy * R0 * Math.max(0, 1 - d / (2 * R0)) / d; nx += c * dx; ny += c * dy; nz += c * dz; }
    let r = Math.hypot(nx, ny, nz) || 1e-9; const W = wall(nx, ny, nz, S.kind[i]), tgt = W * (1 - P.shell * S.h[i]);
    r += P.kw * (tgt - r); if (r > W * (1 + P.tol)) r = W * (1 + P.tol);
    const s = r / (Math.hypot(nx, ny, nz) || 1e-9); q[3 * i] = nx * s; q[3 * i + 1] = ny * s; q[3 * i + 2] = nz * s;
  }
  for (let li = 0; li < nl; li++) { const i = L[li]; p[3 * i] = q[3 * i]; p[3 * i + 1] = q[3 * i + 1]; p[3 * i + 2] = q[3 * i + 2]; }
}
// grain-fraction metric: share of live grains within +-tolR * R0 of their own surface (the silhouette sharpness the real-GL probe also reports)
export function nearSurface(S, wall, tolR = 0.05, R0 = GF.R0) { let n = 0, m = 0; for (let i = 0; i < S.cap; i++) if (S.alive[i]) { m++; const x = S.pos[3 * i], y = S.pos[3 * i + 1], z = S.pos[3 * i + 2]; if (Math.abs(Math.hypot(x, y, z) - wall(x, y, z, S.kind[i])) <= tolR * R0) n++; } return m ? n / m : 0; }
