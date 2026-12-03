// lab11/editlog.js: pure helpers for the chain editor (no DOM): drag solve + 15 degree snap, undo/redo history, diff against the default chain.
// Everything the editor shows is read from E.spec (the engine's own term list); these helpers only decide which numbers go INTO E.spec.
export const SNAP = 15, RHO_MIN = 0.0005, RHO_MAX = 3;
const D2R = Math.PI / 180, clampRho = (r) => Math.min(RHO_MAX, Math.max(RHO_MIN, r));
export const wrapDeg = (a) => (a > -180 && a <= 180 ? a : ((((a + 180) % 360) + 360) % 360) - 180 || 180);
export const snapDeg = (a, on = true, step = SNAP) => wrapDeg(on ? Math.round(a / step) * step : a);
// v = the wanted arm vector (chain plane, units of R) = joint target minus its base. The arm of a term is  rho * m * e^{i (ph + beta)}  (engine chain joint: m = (mx, my) = base + read + i write, beta = k (theta + Phi_k)),
// so the cursor fixes the arm's angle (ph = arg v - beta - arg m) and its size (rho = |v| / |m|). A term with no size yet (|m| ~ 0, a mantle / crust term at rest) is turned only: m is taken as 1.
// tip: solve phase AND radius so the joint lands exactly on the cursor; phase: keep the radius, turn the arm. snap: phase to 15 deg steps (radius re-solved as the projection on that ray).
export function solveArm({ vx, vy, mx, my, beta = 0 }, q, mode = 'tip', snap = true) {
  const vv = Math.hypot(vx, vy); if (!(vv > 1e-12)) return null; const mm = Math.hypot(mx, my), hasM = mm > 1e-9, ma = hasM ? Math.atan2(my, mx) : 0, M = hasM ? mm : 1;
  const psi = (Math.atan2(vy, vx) - beta - ma) / D2R, ph = snap ? snapDeg(psi, true) : wrapDeg(psi);
  if (mode === 'phase') return { rho: q.rho, ph, snapped: snap };
  const dl = (ph - psi) * D2R, rho = clampRho(vv * (snap ? Math.cos(dl) : 1) / M);
  return { rho: rho > RHO_MIN ? rho : clampRho(vv / M), ph, snapped: snap };
}
// undo / redo over opaque string snapshots: checkpoint() records the state reached since the last checkpoint (call it when a gesture ends)
export class History {
  constructor(get, set, max = 200) { this.get = get; this.set = set; this.max = max; this.reset(); }
  reset() { this.cur = this.get(); this.u = []; this.r = []; }
  checkpoint() { const s = this.get(); if (s !== this.cur) { this.u.push(this.cur); if (this.u.length > this.max) this.u.shift(); this.cur = s; this.r.length = 0; return true; } return false; }
  undo() { this.checkpoint(); if (!this.u.length) return false; this.r.push(this.cur); this.cur = this.u.pop(); this.set(this.cur); return true; }
  redo() { this.checkpoint(); if (!this.r.length) return false; this.u.push(this.cur); this.cur = this.r.pop(); this.set(this.cur); return true; }
  get canUndo() { return this.u.length > 0 || this.get() !== this.cur; }
  get canRedo() { return this.r.length > 0; }
}
// which fields of each arm differ from the default chain; arms are matched by (layer, k) so adding or deleting an arm does not shift the others. Unmatched arm = ['new'].
export const FIELDS = ['k', 'rho', 'ph', 'wm', 'wr', 'ww', 'amp', 'on'];
export function armMatch(spec, def) {
  const used = new Set(); return spec.map((q) => { const j = def.findIndex((d, i) => !used.has(i) && d.band === q.band && d.k === q.k); if (j < 0) return { d: null, diff: ['new'] }; used.add(j); const d = def[j];
    return { d, diff: FIELDS.filter((f) => (f === 'on' ? !!q.on !== !!d.on : f === 'ph' ? Math.abs(wrapDeg(q.ph - d.ph)) > 1e-6 : Math.abs(q[f] - d[f]) > 1e-9)) }; });
}
export const armDiffs = (spec, def) => armMatch(spec, def).map((m) => m.diff);
