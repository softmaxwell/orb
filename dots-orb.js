// lab11/dots-orb.js: the ONE-module dots orb (S21 phase A). It replaces the orb team's fluid-sim engine (gl-orb.js: liquid body, light grid, medium veil, token module, carriers, sd tag layer).
// dots.js owns the dots (a pure table); this file steps it at 40 Hz, uploads the live dots and draws them with ONE POINTS shader through the dashboard's own view matrix, so the overlay (project()) and the dots share one projection.
// createGLOrb(canvas, opt) keeps the small API dash.js drives: setTraffic / set / reset / step / render / setAxis / setSurface / addCall / stats / dispose.
import { CAM } from './view.js';
import { CTX_MAX } from './termview.js';
import { DP, REST, makeField, stepField, fieldAt, makeDots, setContext, addAction, stepDots, fadeOf, setDown, flatness, counts, wallAt } from './dots.js';
export { REST };

export function glSupport() {
  try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); if (!g) return 'WebGL2 is not available in this browser.'; const l = g.getExtension('WEBGL_lose_context'); l && l.loseContext(); return ''; } catch (e) { return String(e); }
}
const hex3 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const VS = `#version 300 es
in vec4 aP; uniform mat3 uM; uniform float uCam, uRpx, uSize, uDpr, uK; uniform vec2 uC, uVp;
out vec4 vC; uniform vec3 uCr, uCw, uBg; uniform float uA, uRest;
void main(){
  vec3 v = uM * aP.xyz; float s = uCam / (uCam - v.z); vec2 px = vec2(uC.x + v.x * uRpx * s, uC.y - v.y * uRpx * s);
  gl_Position = vec4(px.x / uVp.x * 2.0 - 1.0, 1.0 - px.y / uVp.y * 2.0, 0.0, 1.0);
  float w = aP.w, act = step(3.5, w); w -= 4.0 * act; float kd = step(1.5, w); float fade = w - 2.0 * kd;
  float zn = clamp((v.z / ${REST.toFixed(3)} + 1.0) * 0.5, 0.0, 1.0);
  vec3 col = (kd < 0.5 ? uCr : uCw) * uRest; col = mix(col, uBg, clamp(uK * 0.2 * (1.0 - zn), 0.0, 0.85));
  gl_PointSize = max(1.0, uSize * uDpr * s * (1.0 + 0.35 * act) * (0.4 + 0.6 * fade));
  vC = vec4(col, uA * fade * (0.55 + 0.45 * act));
}`;
const FS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o;
void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float a = 1.0 - smoothstep(0.7, 1.0, r); if (a <= 0.0) discard; o = vec4(vC.rgb, vC.a * a); }`;

export function createGLOrb(canvas, opt = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true }); if (!gl) throw new Error('WebGL2 is not available');
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  const U = {}; for (const n of ['uM', 'uCam', 'uRpx', 'uSize', 'uDpr', 'uK', 'uC', 'uVp', 'uCr', 'uCw', 'uBg', 'uA', 'uRest']) U[n] = gl.getUniformLocation(pr, n);
  const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  const loc = gl.getAttribLocation(pr, 'aP'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
  const D = makeDots(opt.cap || DP.cap), data = new Float32Array(4 * D.cap); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  const STEP = 1 / 40;
  const T = { NR: 0, NW: 0, now: 0, acc: 0, seq: 1, pending: [], lastEnd: 0, nSteps: 0, ms: 0, lastMs: 0 };
  const TINT = { arr: new Float32Array(128 * 96 * 2).fill(1), NA: 128, NP: 96, U: [1, 0, 0], flat: 0 };
  let axis = [0, Math.sin(70 * Math.PI / 180), Math.cos(70 * Math.PI / 180)], ctxWanted = [0, 0];
  const Pv = { size: 2.2, alpha: 0.85, rest: 1, kView: 0.8, bg: [0.957, 0.937, 0.894], rc: hex3('#3ddfff'), wc: hex3('#ff3ddf'), show: 1, camD: CAM };
  const geom = { cx: 0, cy: 0, Rpx: 1, cam: CAM, S: 0, ct: 1 };
  const F = makeField(), DRV = { fd: [], dd: [], amp: 1, kf: 2.8 };   // the wave field: the chain's joints push it, the dots' wall is R0 (1 + h)
  const wall = (x, y, z, k) => D.P.R0 * (1 + Math.max(-0.5, Math.min(0.6, DRV.amp * fieldAt(F, x, y, z))));

  const ctxApply = (instant) => { D.P.ratio = Math.max(DP.ratio, (T.NR + T.NW) / (opt.ctxDots || 64000)); setContext(D, T.NR, T.NW, T.now, instant); };   // tokens per dot: 3, or more when the context would need more dots than the budget
  function setTraffic(t, hard) { const ch = hard || !T.init || T.NR !== t.NR || T.NW !== t.NW; if (!ch) return false; T.init = 1; T.NR = t.NR; T.NW = t.NW; if (hard) ctxApply(true); else ctxApply(false); return true; }
  // one action = one read / write event (kind 'R' | 'W'): its dots are born over the action window, and its tokens join the context when it ends (compaction past CTX_MAX shrinks the context, labelled)
  function addCall(kind, tok, durMs, opts = {}) {
    const id = opts.id ?? T.seq++, dur = Math.max(0.05, durMs / 1000), compacted = !opt.feedCtx && T.NR + T.NW + tok > CTX_MAX;
    addAction(D, { id, kind: kind === 'R' ? 0 : 1, tokens: tok, t0: T.now, dur }, T.now); if (!opt.feedCtx) T.pending.push({ at: T.now + dur, kind, tok }); return { compacted, id, prefill: T.NR + T.NW, output: kind === 'W' ? tok : 0 };
  }
  function settle() { while (T.pending.length && T.pending[0].at <= T.now) { const e = T.pending.shift(); if (opt.feedCtx) continue; if (T.NR + T.NW + e.tok > CTX_MAX) { const s = 0.45 * (T.NR + T.NW) / Math.max(1, T.NR + T.NW); T.NR = Math.round(T.NR * s); T.NW = Math.round(T.NW * s); } if (e.kind === 'R') T.NR += e.tok; else T.NW += e.tok; ctxApply(false); } }
  function reset() { D.alive.fill(0); D.free.length = 0; D.used = 0; D.acts.clear(); D.dieAt.fill(Infinity); D.owner.fill(-1); D.dirty = 1; D.nl = 0; D.mode = 'active'; D.idleFor = 0; D.heapN = -1; D.tgtDown = null; T.pending.length = 0; T.now = 0; T.acc = 0; ctxApply(true); D.dirty = 1; for (let i = 0; i < 60; i++) stepOnce(); }
  function stepOnce() {
    T.now += STEP; settle(); const t0 = performance.now();
    stepField(F, STEP, DRV.fd); stepDots(D, STEP, T.now, { wall, ax: axis, asleep: Pv.asleep, drivers: DRV.dd });
    const d = performance.now() - t0; T.ms += d; T.nSteps++; T.lastMs = d;
  }
  function step(dt, speed = 1) { T.acc += Math.min(0.1, dt) * speed; let k = 0; while (T.acc >= STEP && k < 6) { T.acc -= STEP; stepOnce(); k++; } if (k === 6) T.acc = 0; return k; }
  function set(P) {
    Pv.size = P.size ?? Pv.size; Pv.alpha = P.showSand ? (P.alpha ?? 0.85) : 0; Pv.rest = P.rest ?? 1; Pv.kView = P.kView ?? 0.8; if (P.bg) Pv.bg = hex3(P.bg); if (P.readColor) Pv.rc = hex3(P.readColor); if (P.writeColor) Pv.wc = hex3(P.writeColor); Pv.camD = P.camD ?? Pv.camD;
    if (P.gfGravity != null) { D.P.gravity = +P.gfGravity; D.P.friend = +P.gfFriend; D.P.enemy = +P.gfEnemy; } Pv.asleep = !!P.asleep;
  }
  function setSurface(S, Uv, on, busy) { TINT.U = [Uv[0], Uv[1], Uv[2]]; TINT.NA = S.NA; TINT.NP = S.NP; const n = S.NA * S.NP; for (let i = 0; i < n; i++) { TINT.arr[2 * i] = S.R[i]; TINT.arr[2 * i + 1] = S.W[i]; } TINT.flat = busy === undefined ? flatness(TINT.arr) : busy ? 1 : 0; }   // busy: the engine still has an action or a decaying wave (the rest surface is no longer a sphere, so flatness from 1 cannot tell idle)
  // pts = chain3d.chainPoints(...): one entry per cycle { p, v, len }. Field force of a cycle: its speed |v| (size x rate) x reach (how far out it is, capped at the ball) at the direction of its end; dots get the drag along v.
  function setDriver(pts) {
    DRV.fd = pts.map((q) => { const l = Math.hypot(q.p[0], q.p[1], q.p[2]) || 1, sp = Math.hypot(q.v[0], q.v[1], q.v[2]); return { d: [q.p[0] / l, q.p[1] / l, q.p[2] / l], s: DRV.kf * Math.sqrt(sp) * Math.min(1, l / D.P.R0) }; });
    DRV.dd = pts.map((q) => ({ p: q.p, v: q.v }));
  }
  const setAxis = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; axis = [a[0] / l, a[1] / l, a[2] / l]; };
  const mcol = (M) => [M[0][0], M[1][0], M[2][0], M[0][1], M[1][1], M[2][1], M[0][2], M[1][2], M[2][2]];   // row-major rows -> column-major flat (uM * p = M p)

  function render(v) {
    const dpr = v.dpr, M = v.M, cw = canvas.width, ch = canvas.height, cam = Pv.camD;
    setDown(D, [-M[1][0], -M[1][1], -M[1][2]]);   // screen-down expressed in the orb frame: M^T (0,-1,0)
    let n = 0; for (let li = 0; li < D.nl; li++) { const i = D.live[li], f = fadeOf(D, i, T.now); if (f <= 0) continue; data[4 * n] = D.pos[3 * i]; data[4 * n + 1] = D.pos[3 * i + 1]; data[4 * n + 2] = D.pos[3 * i + 2]; data[4 * n + 3] = f + 2 * D.kind[i] + (D.owner[i] > 0 ? 4 : 0); n++; }
    gl.viewport(0, 0, cw, ch); gl.clearColor(Pv.bg[0], Pv.bg[1], Pv.bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (n) {
      gl.useProgram(pr); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, 4 * n);
      const Rpx = v.Rpx * dpr, cx = cw / 2, cy = ch / 2, mm = mcol(M);
      gl.uniformMatrix3fv(U.uM, false, new Float32Array(mm)); gl.uniform1f(U.uCam, cam); gl.uniform1f(U.uRpx, Rpx); gl.uniform1f(U.uSize, Pv.size); gl.uniform1f(U.uDpr, dpr); gl.uniform1f(U.uK, Pv.kView); gl.uniform2f(U.uC, cx, cy); gl.uniform2f(U.uVp, cw, ch);
      gl.uniform3fv(U.uCr, Pv.rc); gl.uniform3fv(U.uCw, Pv.wc); gl.uniform3fv(U.uBg, Pv.bg); gl.uniform1f(U.uA, Pv.alpha); gl.uniform1f(U.uRest, Math.min(1.2, Pv.rest));
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.POINTS, 0, n); gl.disable(gl.BLEND);
      globalThis.__glSent = { rotW: mm, cam, Rpx, cx, cy, n };
    }
    geom.S = Math.round(2 * v.Rpx * dpr); geom.cx = canvas.width / 2 / dpr; geom.cy = canvas.height / 2 / dpr; geom.Rpx = v.Rpx; geom.cam = cam; geom.ct = 1; geom.n = n;
    return geom;
  }
  const rates = () => { let r = 0, w = 0; for (const a of D.acts.values()) if (T.now >= a.t0 && T.now < a.t0 + a.dur) { const q = a.n * D.P.ratio / a.dur; if (a.kind === 0) r += q; else w += q; } return { r, w }; };
  return {
    D, T, geom, dots: D, F, drv: DRV, setDriver, setSurface, setAxis, setTraffic, set, reset, step, render, addCall,
    setContextTokens(nR, nW) { T.NR = nR; T.NW = nW; ctxApply(false); },
    get axis() { return axis; }, get theta() { return 0; }, get tint() { return TINT.arr; }, get tintU() { return TINT.U; }, get mode() { return D.mode; },
    stats() { const c = counts(D), q = rates(); return { grains: c.live, ratio: D.P.ratio, tokens: T.NR + T.NW, ctxDots: c.ctx, actDots: c.act, mode: D.mode, settled: D.settled, readRate: q.r, writeRate: q.w, seg: D.mode, t: T.now, grainMs: T.nSteps ? T.ms / T.nSteps : 0, grainLive: D.nl, PT: 'dots', cap: D.cap }; },
    dispose() { const l = gl.getExtension('WEBGL_lose_context'); l && l.loseContext(); },
  };
}
