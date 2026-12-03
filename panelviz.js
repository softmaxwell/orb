// lab11/panelviz.js: the panel's pictures. Inline SVG group icons, tiny live micro-visuals next to controls, and the "at a glance" cross-section card. Pure drawing, no engine state of its own.
const svg = (d) => `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICONS = {
  bolt: svg('<path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z"/>'),
  arrows: svg('<path d="M2 5h10M9.5 2.5 12 5l-2.5 2.5M14 11H4M6.5 8.5 4 11l2.5 2.5"/>'),
  chain: svg('<circle cx="5" cy="9" r="3.4"/><circle cx="10.5" cy="6" r="2.2"/><circle cx="13" cy="3.6" r="1.2"/><path d="M5 9l5.5-3"/>'),
  rings: svg('<circle cx="8" cy="8" r="6.2"/><circle cx="8" cy="8" r="3.9"/><circle cx="8" cy="8" r="1.5"/>'),
  wave: svg('<path d="M1 8c1.6-5 3.2-5 4.8 0s3.2 5 4.8 0 3.2-5 4.4 0"/>'),
  dots: svg('<circle cx="4" cy="4" r="1"/><circle cx="8.5" cy="3.5" r="1"/><circle cx="12" cy="6" r="1"/><circle cx="5.5" cy="8.5" r="1"/><circle cx="10" cy="10.5" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="7.5" cy="13" r="1"/>'),
  palette: svg('<path d="M8 1.8a6.2 6.2 0 1 0 0 12.4c1.2 0 1.5-.9 1-1.7-.6-.9 0-1.8 1-1.8h1.6a2.4 2.4 0 0 0 2.4-2.4C14 4.7 11.4 1.8 8 1.8z"/><circle cx="5" cy="7" r=".7"/><circle cx="7.5" cy="4.6" r=".7"/><circle cx="10.5" cy="5.4" r=".7"/>'),
  eye: svg('<path d="M1 8s2.5-4.6 7-4.6S15 8 15 8s-2.5 4.6-7 4.6S1 8 1 8z"/><circle cx="8" cy="8" r="2"/>'),
  pencil: svg('<path d="M2 14l.8-3.4L11 2.4a1.4 1.4 0 0 1 2 0l.6.6a1.4 1.4 0 0 1 0 2l-8.2 8.2z"/><path d="M9.6 3.8l2.6 2.6"/>'),
  overlay: svg('<rect x="2" y="2" width="8" height="8" rx="1"/><rect x="6" y="6" width="8" height="8" rx="1"/>'),
  play: svg('<path d="M4.5 2.5v11l9-5.5z" fill="currentColor"/>'),
  pause: svg('<path d="M4.5 2.5v11M11.5 2.5v11" stroke-width="2.4"/>'),
};
const BANDRGB = { core: '210,220,240', mantle: '70,225,255', crust: '255,196,70' };
export const bandRGB = (b) => BANDRGB[b];
// ---- micro-visuals (canvas 44x22). kind: rings | gain | spin ----
export function micro(c, kind, v, now) {
  const g = c.getContext('2d'), W = c.width, H = c.height; g.clearRect(0, 0, W, H); g.lineWidth = 1.2;
  if (kind === 'rings') {   // v = {rc, tm, tc, hot: 'core'|'mantle'|'crust'}: nested rings at the real depths, the one this slider edits lit
    const R = H / 2 - 1.5, cx = W / 2, cy = H / 2, tot = v.rc + v.tm + v.tc, rs = [['core', v.rc / tot], ['mantle', (v.rc + v.tm) / tot], ['crust', 1]];
    for (const [b, f] of rs.reverse()) { g.beginPath(); g.arc(cx, cy, R * f, 0, 6.2832); g.fillStyle = `rgba(${BANDRGB[b]},${b === v.hot ? 0.45 : 0.14})`; g.fill(); g.strokeStyle = `rgba(${BANDRGB[b]},${b === v.hot ? 1 : 0.55})`; g.stroke(); }
  } else if (kind === 'gain') {   // response of one action: a bump that decays, height = gain
    const col = BANDRGB[v.band], tau = v.band === 'crust' ? 0.9 : v.band === 'mantle' ? 9 : 1e9; g.beginPath(); g.moveTo(1, H - 2);
    for (let i = 0; i <= 40; i++) { const t = i / 40, y = v.band === 'core' ? Math.min(1, v.gain * 0.5) : v.gain / 3 * Math.exp(-t * 3 * (v.band === 'crust' ? 1 : 0.35)) * (1 - Math.exp(-t * 14)); g.lineTo(1 + t * (W - 2), H - 2 - Math.min(1, y) * (H - 5)); }
    g.strokeStyle = `rgb(${col})`; g.stroke(); void tau;
  } else if (kind === 'spin') {   // a dot orbiting at the real angular speed (rad/s), arrow shows direction
    const cx = W / 2, cy = H / 2, R = H / 2 - 3, a = (now / 1000) * v.speed; g.strokeStyle = 'rgba(160,175,200,.5)'; g.beginPath(); g.arc(cx, cy, R, 0, 6.2832); g.stroke();
    g.fillStyle = '#6fd6ff'; g.beginPath(); g.arc(cx + R * Math.cos(a), cy - R * Math.sin(a), 2.4, 0, 6.2832); g.fill();
  } else if (kind === 'dir') {   // spin direction arrow
    const cx = W / 2, cy = H / 2, R = H / 2 - 3, s = v.dir; g.strokeStyle = '#6fd6ff'; g.beginPath(); g.arc(cx, cy, R, s > 0 ? 0.6 : 2.5, s > 0 ? 5.0 : -1.9, s < 0); g.stroke(); const a = s > 0 ? 5.0 : -1.9; g.fillStyle = '#6fd6ff'; g.beginPath(); g.arc(cx + R * Math.cos(a), cy + R * Math.sin(a), 2.2, 0, 6.2832); g.fill();
  }
}
// ---- term glyph: circle sized by radius (vs the biggest), needle at the phase ----
export function glyph(c, band, rho, rhoMax, phaseDeg, on) {
  const g = c.getContext('2d'), W = c.width, H = c.height, col = BANDRGB[band], r = Math.max(2.5, (rho / rhoMax) * (W / 2 - 2)), a = phaseDeg * Math.PI / 180;
  g.clearRect(0, 0, W, H); g.globalAlpha = on ? 1 : 0.3; g.strokeStyle = `rgb(${col})`; g.fillStyle = `rgba(${col},0.16)`; g.lineWidth = 1.3; g.beginPath(); g.arc(W / 2, H / 2, r, 0, 6.2832); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(W / 2, H / 2); g.lineTo(W / 2 + r * Math.cos(a), H / 2 - r * Math.sin(a)); g.stroke(); g.fillStyle = `rgb(${col})`; g.beginPath(); g.arc(W / 2 + r * Math.cos(a), H / 2 - r * Math.sin(a), 1.8, 0, 6.2832); g.fill(); g.globalAlpha = 1;
}
// ---- the chain plane: the curve each term GROUP traces (core alone, + mantle, + crust = the orb surface), the read / write surface lines, and the chain itself drawn at its true angles. o: {E, T, J, light, rgbR, rgbW, big} ----
export function section(g, x0, y0, w, h, o) {
  const { E, T, big } = o, R0 = E.rho0(), cx = x0 + w / 2, cy = y0 + h / 2 + (big ? 6 : 0), sc = Math.min(w, h) * 0.5 / 1.42, k = sc / R0, J = o.J, ink = o.light ? '40,50,65' : '200,210,230';
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip(); g.fillStyle = o.light ? 'rgba(255,255,255,0.85)' : 'rgba(8,10,14,0.82)'; g.fillRect(x0, y0, w, h);
  // each group's own traced curve: core alone (circle), core + mantle, core + mantle + crust (the surface). Tinted by group; the gap between curves is what that group's circles add.
  const curve = (fn, rgb, lw, a, dash) => { g.beginPath(); for (let i = 0; i <= 120; i++) { const th = (i / 120) * 2 * Math.PI - Math.PI, r = fn(th) * k, px = cx + r * Math.cos(th), py = cy - r * Math.sin(th); i ? g.lineTo(px, py) : g.moveTo(px, py); } g.setLineDash(dash || []); g.strokeStyle = `rgba(${rgb},${a})`; g.lineWidth = lw; g.stroke(); g.setLineDash([]); };
  const grp = {}; for (const q of T) { const m = grp[q.band] || (grp[q.band] = { n: 0, len: 0, kmin: 99, kmax: 0 }); m.n++; m.len += E.cmag(q); m.kmin = Math.min(m.kmin, q.k); m.kmax = Math.max(m.kmax, q.k); }
  g.setLineDash([2, 3]); g.beginPath(); g.arc(cx, cy, R0 * k, 0, 6.2832); g.strokeStyle = 'rgba(200,210,230,0.35)'; g.lineWidth = 1; g.stroke(); g.setLineDash([]);
  for (const b of ['core', 'mantle']) if (grp[b]) { const Tb = E.upTo(T, b); curve((t) => E.radius(t, Tb), BANDRGB[b], 1.3, 0.75, b === 'core' ? null : [4, 3]); }
  curve((t) => E.radiusR(t, T), o.rgbR, 1.6, 0.95); curve((t) => E.radiusW(t, T), o.rgbW, 1.6, 0.95);
  // the chain, drawn in the same plane at its true arm angles (arm k at arg c_k + k (theta + Phi_k)); group tints
  const P2 = (a, b) => [cx + a * k, cy - b * k];
  for (const l of J) { const a = P2(l.cx, l.cy), b = P2(l.x, l.y), rgb = BANDRGB[l.band]; g.strokeStyle = `rgba(${rgb},0.85)`; g.lineWidth = l.band === 'core' ? 1.8 : 1.3; g.beginPath(); g.arc(a[0], a[1], l.r * k, 0, 6.2832); g.globalAlpha = 0.5; g.stroke(); g.globalAlpha = 1; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
  const tl = J[J.length - 1], tp = P2(tl.x, tl.y), pen = Math.atan2(tl.y, tl.x); g.strokeStyle = `rgba(${o.light ? '27,37,48' : '255,255,255'},0.7)`; g.setLineDash(big ? [3, 3] : []); g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(tp[0], tp[1]); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(tp[0], tp[1], 3, 0, 6.2832); g.fill(); g.fillStyle = `rgba(${o.light ? '27,37,48' : '255,255,255'},0.9)`; g.beginPath(); g.arc(cx, cy, 2, 0, 6.2832); g.fill();
  for (const [r, rgb] of [[E.radiusR(pen, T), o.rgbR], [E.radiusW(pen, T), o.rgbW]]) { const px = cx + r * k * Math.cos(pen), py = cy - r * k * Math.sin(pen); g.fillStyle = `rgb(${rgb})`; g.beginPath(); g.arc(px, py, 3, 0, 6.2832); g.fill(); }
  // group legend: what each layer's circles are doing right now (sum of the phasor sizes |c_k|)
  g.font = (big ? '10px' : '9px') + ' ui-monospace,Menlo,monospace'; let ly = y0 + (big ? 26 : 12);
  for (const b of ['core', 'mantle', 'crust']) if (grp[b]) { const m = grp[b]; g.fillStyle = `rgb(${BANDRGB[b]})`; g.fillRect(x0 + 6, ly - 7, 7, 7); g.fillStyle = `rgba(${ink},0.9)`; g.fillText(`${b} k=${m.kmin === m.kmax ? m.kmin : m.kmin + '-' + m.kmax}  Σ|c| ${(m.len / R0).toFixed(2)}`, x0 + 17, ly); ly += big ? 13 : 11; }
  if (big) { g.fillStyle = `rgba(${ink},0.9)`; g.font = '10px ui-monospace,Menlo,monospace'; g.fillText('chain plane: surface = curve the tip traces', x0 + 6, y0 + 12); const len = J.reduce((s2, l) => s2 + l.r, 0); g.fillText(`chain length Σ|arm| ${(len / R0).toFixed(3)} R   |tip| ${(Math.hypot(tl.x, tl.y) / R0).toFixed(3)} R`, x0 + 6, y0 + h - 6); }
  g.restore(); g.strokeStyle = 'rgba(120,135,160,0.35)'; g.lineWidth = 1; g.strokeRect(x0 + .5, y0 + .5, w - 1, h - 1);
}
