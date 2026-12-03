// lab11/fourier.js: DFT + epicycle chain for a closed curve of complex samples z_n = x_n + i y_n, n = 0..M-1 (t = n/M in [0,1)).
// X_k = (1/M) sum_n z_n e^{-i 2 pi k n / M}, k in (-M/2, M/2]; the curve is z(t) = sum_k X_k e^{i 2 pi k t}. Pure, no DOM.
export function dft(re, im) {
  const M = re.length, terms = [];
  for (let k = -Math.floor((M - 1) / 2); k <= Math.floor(M / 2); k++) {
    let a = 0, b = 0;
    for (let n = 0; n < M; n++) {
      const ph = (-2 * Math.PI * k * n) / M, c = Math.cos(ph), s = Math.sin(ph);
      a += re[n] * c - im[n] * s; b += re[n] * s + im[n] * c;
    }
    a /= M; b /= M; terms.push({ k, re: a, im: b, amp: Math.hypot(a, b) });
  }
  return terms;
}
// terms sorted by amplitude, biggest first, DC (k = 0) always first (it is the chain's centre, not a circle)
export function sortTerms(terms) {
  const dc = terms.find((t) => t.k === 0), rest = terms.filter((t) => t.k !== 0).sort((a, b) => b.amp - a.amp);
  return [dc, ...rest];
}
// terms ordered by FREQUENCY: DC forced to zero (chain origin = the nucleus), then ascending |k| (k=1 slowest/biggest first, +k before -k): the slow big circle sits at the origin, higher terms are faster and ride out to the surface
export function sortByFreq(terms) {
  const rest = terms.filter((t) => t.k !== 0).sort((a, b) => Math.abs(a.k) - Math.abs(b.k) || b.k - a.k);
  return [{ k: 0, re: 0, im: 0, amp: 0 }, ...rest];
}
// chain joints at phase t using the first n+1 sorted terms (DC + n epicycles): [{x, y, r, cx, cy}] where (cx,cy) is the circle centre, r its radius, (x,y) the arm end
export function chain(sorted, n, t) {
  const out = []; let x = sorted[0].re, y = sorted[0].im;
  out.push({ cx: 0, cy: 0, r: 0, x, y });
  for (let i = 1; i <= Math.min(n, sorted.length - 1); i++) {
    const T = sorted[i], ph = 2 * Math.PI * T.k * t, c = Math.cos(ph), s = Math.sin(ph);
    const dx = T.re * c - T.im * s, dy = T.re * s + T.im * c;
    out.push({ cx: x, cy: y, r: T.amp, x: x + dx, y: y + dy }); x += dx; y += dy;
  }
  return out;
}
export function point(sorted, n, t) { const c = chain(sorted, n, t), e = c[c.length - 1]; return [e.x, e.y]; }
// lift a 2D chain (plane coordinates) into 3D orb space: P = x u + y v, the nucleus at the origin. One linear map for every link, so joints stay attached.
export function lift(links, u, v) {
  const L = (x, y) => [x * u[0] + y * v[0], x * u[1] + y * v[1], x * u[2] + y * v[2]];
  return links.map((l) => ({ c: L(l.cx, l.cy), t: L(l.x, l.y), r: l.r }));
}
// a 3D circle (centre c, radius r, in the plane spanned by u, v) as n+1 points
export function circle3(c, r, u, v, n = 48) { const o = []; for (let k = 0; k <= n; k++) { const a = (k / n) * 2 * Math.PI, ca = Math.cos(a) * r, sa = Math.sin(a) * r; o.push([c[0] + ca * u[0] + sa * v[0], c[1] + ca * u[1] + sa * v[1], c[2] + ca * u[2] + sa * v[2]]); } return o; }
