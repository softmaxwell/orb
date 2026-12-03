// lab11/dots-gpu.js: the GPU dots orb (S21 r8). ONE ORB, ONE MOTION: every token is a dot (1 dot = 1 token up to maxDots, then 1 dot = N tokens), simulated on the GPU (WebGL2 GPGPU: positions and velocities in
// RGBA32F textures, ping-pong fragment passes with two render targets, millions of dots; the draw is one POINTS call that reads the position texture by gl_VertexID).
// MODEL
//   * Both colours are the same fluid: one force law for every dot. Every real read / write ADDS its tokens as dots at the chain tip (the crust), in its colour; the number of tokens is also the force injected there (a burst of speed in the tip cycles).
//   * LAYERS BY AGE: crust (age < 30 s), mantle (< 300 s), core (older). A dot's resting radius is its age rank: rho(age) = (eff. volume of older tokens / total eff. volume)^(1/3), so the oldest tokens are in the centre and the newest on the outside; every token's effective volume
//     shrinks slowly with age (v = 0.35 + 0.65 / (1 + age / 120 s): a very slow central gravity), so tokens drift inward over time and the orb breathes. Radius R = REST (V_eff / V_ref)^(1/3): added tokens grow the orb.
//   * The six chain tips (waves.js ARMS) are force sources: each drags the dots whose direction is near its own along its velocity and raises a bulge in the wave field (a damped wave equation on the sphere, CPU, 1600 nodes, uploaded as a 96 x 48 texture): waves travel and damp.
//   * NEIGHBOUR FORCES are approximated, not simulated pairwise (millions of dots): the wave field is the pressure / swell, the spring to each dot's shell radius is the incompressibility, a weak tangential spring (and damping) is the viscosity. There is no friend / enemy pair force on the GPU path (the CPU fallback, labelled "reduced", keeps it).
//   * SLEEP: with the sleep flag (or idleHold s without a token) the dots fall into a heap at screen-down.
// createGLOrb(canvas, opt) keeps the API dash.js / feeds.js drive; without WebGL2 float render targets it returns the CPU orb (dots-orb.js) with orb.reduced = true.
import { CAM } from './view.js';
import { REST, makeField, stepField, fieldAt } from './dots.js';
import * as CPU from './dots-orb.js';
export { REST };
export const GPU = { W: 1024, injMax: 65536, tau1: 30, tau2: 300, ctxSplit: [0.70, 0.25, 0.05], vmax: 6, kt: 6, kr: 9, maxDisp: 0.15,
  read: { tau: 2.2, width: 0.5, H: 0.13, k: 300 }, write: { tau: 1.8, width: 0.42, H: 0.11, k: 200 },   // wave packets: a crest is born at the chain tip and is carried around the swirl axis at the tip's own angular velocity (no speed constant of its own); it lives 3-5 s
  maxPk: 24, maxSpin: 8, tauCrest: 0.25, deck: { lat: 0.25, maxWait: 10 }, precessTau: 3, diffuse: 0.35, edge: 0.97 };
export function gpuSupport(c = document.createElement('canvas')) { try { const g = c.getContext('webgl2'); if (!g) return ''; return g.getExtension('EXT_color_buffer_float') ? 'ok' : ''; } catch (e) { return ''; } }
export function glSupport() { try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); if (!g) return 'WebGL2 is not available in this browser.'; const l = g.getExtension('WEBGL_lose_context'); l && l.loseContext(); return ''; } catch (e) { return String(e); } }
const hex3 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const QUAD = `#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const HASH = `float h1(int n){ uint x = uint(n); x ^= x >> 16u; x *= 0x45d9f3bu; x ^= x >> 16u; x *= 0x45d9f3bu; x ^= x >> 16u; return float(x) / 4294967296.0; }
vec3 hdir(int n){ float u = h1(n * 7 + 1), v = h1(n * 13 + 5), ct = 1.0 - 2.0 * u, st = sqrt(max(0.0, 1.0 - ct * ct)), ph = 6.2831853 * v; return vec3(st * cos(ph), ct, st * sin(ph)); }`;
const WAVES = `uniform int uPN; uniform vec4 uPk[24], uPq[24], uPa[24];
// SURFACE WAVE PACKETS: pk = (azimuth reference dir b1 (perp. to the swirl axis), birth), pq = (speed rad/s, amplitude now, width, kind 0 read / 1 write), pa = (swirl axis xyz, crest latitude); pq.x = the crest's accumulated azimuth phi (rad, counter-clockwise about the swirl axis, advanced each step by the chain tip's real angular velocity). A packet is a crest (a hump band) that travels AROUND the orb about the swirl axis, like a clock hand, damped; its height is the only radial part.
vec2 waves(vec3 d, float t){ vec2 h = vec2(0.0); for (int i = 0; i < uPN; i++) { vec4 k = uPk[i], q = uPq[i], a = uPa[i]; float age = t - k.w; if (age < 0.0 || q.y < 1e-5) continue; vec3 b2 = cross(a.xyz, k.xyz); float sl = clamp(dot(d, a.xyz), -1.0, 1.0), az = atan(dot(d, b2), dot(d, k.xyz)) - q.x; az -= 6.2831853 * floor((az + 3.1415927) / 6.2831853); float x = az * sqrt(max(0.0, 1.0 - sl * sl)) / q.z, y = (asin(sl) - a.w) / 0.75; float g = q.y * exp(-x * x - y * y); if (q.w < 0.5) h.x += g; else h.y += g; } return h; }`;
const UPD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel, uHome, uInjP, uInjV, uInjH, uLut; uniform int uW, uCap, uInjStart, uInjCount, uSleep; uniform float uT, uDt, uR, uKt, uKr, uVmax, uHc, uMaxD; uniform vec3 uDown; uniform mat3 uRot; uniform int uConv, uFrame; uniform float uDiff;
layout(location = 0) out vec4 oP; layout(location = 1) out vec4 oV; layout(location = 2) out vec4 oH;
${HASH}
${WAVES}
float lutAt(float age){ float u = clamp((log(age + 0.1) - log(0.1)) / (log(20000.0) - log(0.1)), 0.0, 1.0) * 255.0; int i = int(floor(u)); float f = u - float(i); return mix(texelFetch(uLut, ivec2(i, 0), 0).r, texelFetch(uLut, ivec2(min(i + 1, 255), 0), 0).r, f); }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); int idx = c.y * uW + c.x; vec4 P = texelFetch(uPos, c, 0), V = texelFetch(uVel, c, 0), H = texelFetch(uHome, c, 0);
  int j = idx - uInjStart; if (j < 0) j += uCap; bool fresh = j < uInjCount; if (uConv == 1 && !fresh && H.w > 1.5) { H = vec4(transpose(uRot) * H.xyz, 1.0); }   // release from the deck: the pinned dots join the swirl frame where they stand
  if (fresh) { ivec2 q = ivec2(j % 1024, j / 1024); P = texelFetch(uInjP, q, 0); V = texelFetch(uInjV, q, 0); H = texelFetch(uInjH, q, 0); }
  if (H.w > 0.5 && H.w < 1.5) { float ep = uT / 1.0, ef = fract(ep); int ek = int(floor(ep)); vec3 nz = mix(hdir(idx * 31 + ek * 977), hdir(idx * 31 + (ek + 1) * 977), smoothstep(0.0, 1.0, ef)); vec3 tg = nz - H.xyz * dot(nz, H.xyz); H.xyz = normalize(H.xyz + tg * ((uDiff * (0.25 + 3.0 * exp(-max(0.0, uT - P.w) / 1.2))) * uDt)); }   // deposits diffuse into the fluid (a random walk of the home direction), so no patch keeps an edge
  oH = H; if (V.w > 1.5) { oP = P; oV = V; return; }
  float age = max(0.0, uT - P.w), rho0 = lutAt(age), rho = rho0 < 0.5 ? rho0 * 1.76 : 0.88 + 0.12 * sqrt((rho0 - 0.5) / 0.5), jit = 1.0 - 0.05 * h1(idx * 3 + 2); vec3 home = H.w > 1.5 ? H.xyz : uRot * (H.w > 0.5 ? H.xyz : hdir(idx)), n = normalize(P.xyz + 1e-6); float r = length(P.xyz); vec3 np;
  if (uSleep == 1) { float s = h1(idx * 5 + 3), u = pow(h1(idx * 11 + 7), 1.0 / 3.0) * uHc, ph = 6.2831853 * h1(idx * 17 + 9); vec3 e1 = normalize(cross(uDown, abs(uDown.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0))), e2 = cross(uDown, e1); float ss = uR * 0.97 - u, rr = sqrt(max(0.0, uR * uR * 0.94 - ss * ss)) * sqrt(s) * 0.98; vec3 tgt = uDown * ss + (e1 * cos(ph) + e2 * sin(ph)) * rr; np = P.xyz + (tgt - P.xyz) * (1.0 - exp(-14.0 * uDt)); }
  else { vec2 w = waves(home, uT); 
    float disp = uMaxD * tanh((w.x + w.y) / uMaxD), rt = uR * rho * jit * (1.0 + disp);
    vec3 nd = normalize(mix(n, home, 1.0 - exp(-uKt * uDt)) + 1e-6); float rn = r + (rt - r) * (1.0 - exp(-uKr * uDt)); np = nd * rn;
    vec3 dp = np - P.xyz; float l = length(dp), lim = uVmax * uDt; if (l > lim) np = P.xyz + dp * (lim / l); }
  V.xyz = (np - P.xyz) / uDt; P.xyz = np; oP = P; oV = V;
}`;
const VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel; uniform int uW, uN; uniform mat3 uM; uniform float uCam, uRpx, uSize, uDpr, uK, uA, uRest, uT, uRef; uniform vec2 uC, uVp; uniform vec3 uCr, uCw, uBg;
${WAVES}
out vec4 vC;
void main(){
  int id = gl_VertexID; if (id >= uN) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vC = vec4(0.0); return; }
  ivec2 c = ivec2(id % uW, id / uW); vec4 P = texelFetch(uPos, c, 0), V = texelFetch(uVel, c, 0); if (V.w > 1.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vC = vec4(0.0); return; }
  vec3 v = uM * P.xyz; float s = uCam / (uCam - v.z); vec2 px = vec2(uC.x + v.x * uRpx * s, uC.y - v.y * uRpx * s); gl_Position = vec4(px.x / uVp.x * 2.0 - 1.0, 1.0 - px.y / uVp.y * 2.0, 0.0, 1.0);
  float zn = clamp((v.z / uRef + 1.0) * 0.5, 0.0, 1.0), fresh = clamp((uT - P.w) / 0.3, 0.0, 1.0), bright = 1.0 + 0.6 * (1.0 - clamp((uT - P.w) / 4.0, 0.0, 1.0));
  vec2 w = waves(normalize(P.xyz + 1e-6), uT); float tot = w.x + w.y, ts = smoothstep(0.010, 0.035, tot), ov = smoothstep(0.012, 0.03, min(w.x, w.y)); vec3 pc = (uCr * w.x + uCw * w.y) / max(tot, 1e-4); pc = mix(pc, vec3(0.26, 0.20, 0.78), ov); pc = clamp(mix(vec3(dot(pc, vec3(0.3, 0.59, 0.11))), pc, 1.5), 0.0, 1.0);   // tint by the packet displacing the dot most; where both overlap the colours blend (cyan + magenta lenses)
  vec3 col = mix(mix(V.w < 0.5 ? uCr : uCw, uBg, 0.32) * 0.92, pc * 0.78, ts) * uRest * min(bright, 1.4); col = mix(col, uBg, clamp(uK * 0.2 * (1.0 - zn), 0.0, 0.85));   // the crest is the saturated band, everything off the crest is a little paler
  gl_PointSize = max(1.0, uSize * uDpr * s * (0.5 + 0.5 * fresh) * (1.0 + 4.0 * tot)); vC = vec4(col, uA * fresh);
}`;
const FS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o;
void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float a = 1.0 - smoothstep(0.7, 1.0, r); if (a <= 0.0) discard; o = vec4(vC.rgb, vC.a * a); }`;

export function createGLOrb(canvas, opt = {}) {
  if (!gpuSupport() || opt.cpu) { const o = CPU.createGLOrb(canvas, opt); o.reduced = true; o.gpu = false; return o; }
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true }); gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend');
  const W = GPU.W, maxDots = Math.min(opt.maxDots || +(new URLSearchParams(location.search).get('maxdots')) || 1048576, 4194304), H = Math.ceil(maxDots / W), CAP = W * H;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const pU = prog(QUAD, UPD), pD = prog(VS, FS), uloc = (p, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
  const UU = uloc(pU, ['uPos', 'uVel', 'uHome', 'uInjP', 'uInjV', 'uInjH', 'uLut', 'uW', 'uCap', 'uInjStart', 'uInjCount', 'uSleep', 'uT', 'uDt', 'uR', 'uKt', 'uKr', 'uVmax', 'uHc', 'uMaxD', 'uDown', 'uRot', 'uConv', 'uFrame', 'uDiff', 'uPN', 'uPk', 'uPq', 'uPa']);
  const UD = uloc(pD, ['uPos', 'uVel', 'uW', 'uN', 'uM', 'uCam', 'uRpx', 'uSize', 'uDpr', 'uK', 'uA', 'uRest', 'uT', 'uRef', 'uC', 'uVp', 'uCr', 'uCw', 'uBg', 'uPN', 'uPk', 'uPq', 'uPa']);
  const tex = (w, h, data, fmt = gl.RGBA32F, f = gl.RGBA) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, f, gl.FLOAT, data); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
  const posT = [tex(W, H, null), tex(W, H, null)], velT = [tex(W, H, null), tex(W, H, null)], homeT = [tex(W, H, null), tex(W, H, null)], fbo = [0, 1].map((i) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, posT[i], 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, velT[i], 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, homeT[i], 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]); return f; });
  const IH = Math.ceil(GPU.injMax / 1024), injP = tex(1024, IH, null), injV = tex(1024, IH, null), injH = tex(1024, IH, null), lutT = tex(256, 1, null, gl.R32F, gl.RED), fieldT = tex(96, 48, null, gl.R32F, gl.RED), injPd = new Float32Array(4 * 1024 * IH), injVd = new Float32Array(4 * 1024 * IH), injHd = new Float32Array(4 * 1024 * IH);
  const lutD = new Float32Array(256), fieldD = new Float32Array(96 * 48), F = makeField(), pk = new Float32Array(4 * GPU.maxPk), pq = new Float32Array(4 * GPU.maxPk), pa = new Float32Array(4 * GPU.maxPk);
  let axisSet = false, axisT = [0, 0.94, 0.34], Racc = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], subjDir = null, birthDirs = [], tip = [0, 0.84, 0], prevAz = 0, prevSide = 0, tipAz = 0, conv = false; const pks = [], waiting = [], drv = { omega: 0, tipOmega: 0, cw: 0 };
  let cur = 0, now = 0, live = 0, head = 0, ratio = 1, Rscale = 1, Vref = 0, mode = 'active', idleFor = 0, axis = [0, 0.94, 0.34], down = [0, -1, 0], Hc = 0, Rs = 1, lastNp = 0, omega = 0, theta = 0, nSteps = 0, gms = 0;
  const T = { NR: 0, NW: 0, init: 0 }, ledger = [], queue = [], Pv = { size: 2.4, alpha: 1, rest: 1, kView: 0.8, bg: [0.957, 0.937, 0.894], rc: hex3('#3ddfff'), wc: hex3('#ff3ddf'), camD: CAM, asleep: false, crestH: 1, crestLife: 1, tokSens: 1, visc: 1, reach: 1, spawn: opt.spawn || new URLSearchParams(location.search).get('spawn') || 'tip', idleHold: 90, kf: 2.8 };
  const rotM = (ax, th) => { const l = Math.hypot(...ax) || 1, x = ax[0] / l, y = ax[1] / l, z = ax[2] / l, c = Math.cos(th), s = Math.sin(th), k = 1 - c; return [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]]; };
  const geom = { cx: 0, cy: 0, Rpx: 1, cam: CAM, S: 0, ct: 1 }, layerFrac = { core: 0.7, mantle: 0.25, crust: 0.05 }, dtTip = { fd: [] };
  const vEff = (age) => 0.35 + 0.65 / (1 + age / 120);
  // ---- the token ledger: chunks {birth, tok}; context at load = 64 chunks spread over ages 20 s .. 3600 s weighted to the layer split ----
  function ledgerBase(nTok) { ledger.length = 0; const [fc, fm, fr] = GPU.ctxSplit, n = 64; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, layerAge = u < fr ? 1 + u / fr * (GPU.tau1 - 1) : u < fr + fm ? GPU.tau1 + (u - fr) / fm * (GPU.tau2 - GPU.tau1) : GPU.tau2 + (u - fr - fm) / fc * 1800; const w = u < fr ? fr : u < fr + fm ? fm : fc; ledger.push({ birth: -layerAge, tok: nTok * w / (u < fr ? n * fr : u < fr + fm ? n * fm : n * fc) }); } }
  function ledgerLut() {   // age rank -> radius fraction (volume filling, youngest outside), layer fractions, orb scale
    const NB = 128, lo = Math.log(0.1), hi = Math.log(20000), tok = new Float64Array(NB), vol = new Float64Array(NB); let N = 0, V = 0, c1 = 0, c2 = 0, c3 = 0;
    for (const e of ledger) { const age = Math.max(0.1, now - e.birth), b = Math.min(NB - 1, Math.max(0, Math.floor((Math.log(age) - lo) / (hi - lo) * NB))), v = e.tok * vEff(age); tok[b] += e.tok; vol[b] += v; N += e.tok; V += v; if (age < GPU.tau1) c1 += e.tok; else if (age < GPU.tau2) c2 += e.tok; else c3 += e.tok; }
    layerFrac.crust = N ? c1 / N : 0; layerFrac.mantle = N ? c2 / N : 0; layerFrac.core = N ? c3 / N : 1; if (!Vref) Vref = V || 1; Rscale = Math.min(1.6, Math.max(0.6, Math.cbrt(V / Vref)));
    let older = 0; const rhoB = new Float64Array(NB); for (let b = NB - 1; b >= 0; b--) { rhoB[b] = V ? Math.cbrt((older + 0.5 * vol[b]) / V) : 0.5; older += vol[b]; }
    for (let i = 0; i < 256; i++) { const x = i / 255 * (NB - 1), b = Math.floor(x), f = x - b; lutD[i] = Math.max(0.04, rhoB[b] * (1 - f) + rhoB[Math.min(NB - 1, b + 1)] * f); }
    gl.bindTexture(gl.TEXTURE_2D, lutT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RED, gl.FLOAT, lutD); return N;
  }
  const dotsFor = (tok) => Math.max(0, Math.round(tok / ratio));
  function setRatio(total) { ratio = Math.max(1, total / (maxDots * 0.85)); }
  function fillBase(nR, nW, instant = true) {   // the resident context as dots: ages follow the ledger chunks
    T.NR = nR; T.NW = nW; const tot = nR + nW; setRatio(tot); ledgerBase(tot); const n = Math.min(CAP, Math.round(tot / ratio)), P = new Float32Array(4 * CAP), V = new Float32Array(4 * CAP).fill(0); V.fill(0); for (let i = 0; i < CAP; i++) V[4 * i + 3] = 2;
    const pc = ledger.length; for (let i = 0; i < n; i++) { const ch = ledger[Math.min(pc - 1, Math.floor(i / n * pc))], u = (i % 997) / 997, ph = 2 * Math.PI * ((i * 0.6180339) % 1), ct = 1 - 2 * ((i * 0.7548776) % 1), st = Math.sqrt(1 - ct * ct), r = 0.6 + 0.3 * u; P[4 * i] = st * Math.cos(ph) * r * REST; P[4 * i + 1] = ct * r * REST; P[4 * i + 2] = st * Math.sin(ph) * r * REST; P[4 * i + 3] = ch.birth; V[4 * i + 3] = (i / nR < 1 ? (i < n * nR / tot ? 0 : 1) : 1); }
    for (let i = 0; i < n; i++) V[4 * i + 3] = i < n * nR / Math.max(1, tot) ? 0 : 1;
    for (const t of [posT[0], posT[1]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, P); } for (const t of [velT[0], velT[1]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, V); } for (const t of homeT) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, null); } pks.length = 0; waiting.length = 0; omega = 0; Rs = 0;
    live = n; head = n % CAP; Vref = 0; queue.length = 0; ledgerLut(); Rs = Rscale; mode = 'active'; idleFor = 0;
  }
  function edgeAt(d) {   // the visible outer radius in direction d (orb units): the dot shell at the surface (growth included) lifted by the crests passing there
    d = unit(d); let h = 0; for (const p of pks) { const age = now - p.birth, am = p.a * Math.exp(-age / p.tau) * Math.min(1, age / 0.25), a = p.ax, b1 = p.b1, b2 = [a[1] * b1[2] - a[2] * b1[1], a[2] * b1[0] - a[0] * b1[2], a[0] * b1[1] - a[1] * b1[0]], sl = Math.max(-1, Math.min(1, d[0] * a[0] + d[1] * a[1] + d[2] * a[2]));
      let az = Math.atan2(d[0] * b2[0] + d[1] * b2[1] + d[2] * b2[2], d[0] * b1[0] + d[1] * b1[1] + d[2] * b1[2]) - p.phi; az -= 2 * Math.PI * Math.floor((az + Math.PI) / (2 * Math.PI)); const x = az * Math.sqrt(Math.max(0, 1 - sl * sl)) / p.w, y = (Math.asin(sl) - p.lat) / 0.75; h += am * Math.exp(-x * x - y * y); }
    return REST * Rs * GPU.edge * (1 + GPU.maxDisp * Math.tanh(h / GPU.maxDisp)); }
  const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const tipDir = () => unit(tip);
  const deckRef = () => { const a = unit(axis), o = [0, 0, 1], od = o[0] * a[0] + o[1] * a[1] + o[2] * a[2], b = [o[0] - a[0] * od, o[1] - a[1] * od, o[2] - a[2] * od]; return Math.hypot(...b) < 0.25 ? unit([1 - a[0] * a[0], -a[0] * a[1], -a[0] * a[2]]) : unit(b); };   // 12 o'clock: the meridian toward the viewer (+z projected off the swirl axis), fixed in the chain frame
  function deckSpot() { const a = unit(axis), b1 = deckRef(), L = GPU.deck.lat, b2 = [a[1] * b1[2] - a[2] * b1[1], a[2] * b1[0] - a[0] * b1[2], a[0] * b1[1] - a[1] * b1[0]]; return { d: unit([0, 1, 2].map((i) => b1[i] * Math.cos(L) + a[i] * Math.sin(L))), b1, b2 }; }
  function checkDeck() {   // the chain tip sweeping past 12 releases everything waiting there as packets born at 12
    const a = unit(axis), b1 = deckRef(), b2 = [a[1] * b1[2] - a[2] * b1[1], a[2] * b1[0] - a[0] * b1[2], a[0] * b1[1] - a[1] * b1[0]], t = unit(tip), az = Math.atan2(t[0] * b2[0] + t[1] * b2[1] + t[2] * b2[2], t[0] * b1[0] + t[1] * b1[1] + t[2] * b1[2]); const side = t[0] * b2[0] + t[1] * b2[1] + t[2] * b2[2], crossed = (prevSide < 0 && side >= 0) || (prevSide > 0 && side <= 0); prevSide = side; prevAz = az; tipAz = az;   // the chain tip passes through the 12-6 meridian plane (its swing is a pendulum through the middle, so its azimuth jumps; the plane crossing is the real event)
    if (!waiting.length) return false; if (!(crossed || now - waiting[0].t0 > GPU.deck.maxWait)) return false;
    for (const w of waiting) { if (pks.length >= GPU.maxPk) pks.shift(); pks.push({ b1, ax: a, d: deckSpot().d, lat: GPU.deck.lat, birth: now, tau: w.tau, w: w.w, kind: w.kind, a: w.a, phi: 0 }); } waiting.length = 0; return true; }
  function crestOf() { const a = unit(axisT), d = tipDir(), dd = d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; let b1 = [d[0] - a[0] * dd, d[1] - a[1] * dd, d[2] - a[2] * dd]; if (Math.hypot(...b1) < 0.25) { const o = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], od = o[0] * a[0] + o[1] * a[1] + o[2] * a[2]; b1 = [o[0] - a[0] * od, o[1] - a[1] * od, o[2] - a[2] * od]; } return { b1: unit(b1), ax: a, lat: Math.max(-0.25, Math.min(0.25, Math.asin(Math.max(-1, Math.min(1, dd))))) }; }
  const subjOf = (h) => { const a = ((h >>> 0) * 0.6180339887) % 1, b = ((h >>> 0) * 0.7548776662) % 1, z = 1 - 2 * a, r = Math.sqrt(Math.max(0, 1 - z * z)); return [r * Math.cos(2 * Math.PI * b), z, r * Math.sin(2 * Math.PI * b)]; };
  const mul = (A, B) => A.map((r, i) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  function addCall(kind, tok, durMs, subj) {   // subj: a stable hash of the file / tool (never its text); while it stays the same the swirl axis holds, on a switch the axis precesses to the new direction (attention = the z axis)
    if (subj !== undefined && subj !== null && !Number.isNaN(subj)) subjDir = subjOf(subj);   // READ: a cyan wave packet from the tip + cyan dots at the tip (the orb swells). THINK: swirl spin-up, no dots. WRITE: its own magenta packet (faster) + magenta dots + swirl push. The tokens are the force.
    const dur = Math.max(0.3, (durMs || 1000) / 1000);
    if (kind === 'T') { /* thinking only reaches the fluid through the chain: the engine's arm rates (E) already count it */ }
    else { const C = kind === 'R' ? GPU.read : GPU.write, deckMode = Pv.spawn === 'deck', amp = C.H * Pv.crestH * (1 - Math.exp(-tok / (C.k / Pv.tokSens))), pkt = { phi: 0, tau: C.tau * Pv.crestLife, w: C.width, kind: kind === 'R' ? 0 : 1, a: amp };
      if (deckMode) waiting.push({ ...pkt, tok, t0: now, ax0: unit(axis) }); else { if (pks.length >= GPU.maxPk) pks.shift(); pks.push({ ...crestOf(), d: tipDir(), birth: now, ...pkt }); }   // tip mode: the wave is born where the tip is now. deck mode: the tokens wait at 12 until the tip sweeps past
      const n = dotsFor(tok), dk = deckMode ? deckSpot() : null; queue.push({ kind: kind === 'R' ? 0 : 1, birth: now, n, left: n, sigma: deckMode ? 0.15 + 0.4 * Math.min(1, tok / 8000) : kind === 'R' ? 0.6 + 2.6 * Math.min(1, tok / 10000) : 0.28 + 0.4 * Math.min(1, tok / 3000), tipd: dk ? dk.d : tipDir(), pin: !!dk }); ledger.push({ birth: now, tok }); if (ledger.length > 20000) ledger.splice(64, 4000); T[kind === 'R' ? 'NR' : 'NW'] += tok; }
    idleFor = 0; if (mode === 'settled') mode = 'active'; return { compacted: false, id: 0 };
  }
  function injectFrame(R, Rm) {   // upload up to injMax queued dots as a contiguous slot range [head, head + count) (wraps), taken by the update pass. A dot lands at the tip, in a patch whose size follows the burst; its home is that spot (un-rotated by the swirl), so it rides the orb from there.
    let count = 0;
    while (queue.length && count < GPU.injMax) { const q = queue[0], d = q.tipd, e1 = unit(Math.abs(d[1]) < 0.9 ? [-d[2], 0, d[0]] : [0, d[2], -d[1]]), e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]], take = Math.min(q.left, GPU.injMax - count);
      for (let k = 0; k < take; k++) { const i = count + k, s = q.n - q.left + k, a = 2 * Math.PI * ((s * 0.6180339) % 1), psi = Math.min(Math.PI, 0.55 * q.sigma * Math.sqrt(-2 * Math.log(1 - 0.999 * ((s * 0.7548776) % 1)))), /* Gaussian (Rayleigh) falloff from the tip: no hard-edged disc */ cp = Math.cos(psi), sp = Math.sin(psi), o = 4 * i;
        const x = d[0] * cp + sp * (e1[0] * Math.cos(a) + e2[0] * Math.sin(a)), y = d[1] * cp + sp * (e1[1] * Math.cos(a) + e2[1] * Math.sin(a)), z = d[2] * cp + sp * (e1[2] * Math.cos(a) + e2[2] * Math.sin(a));
        injPd[o] = x * R; injPd[o + 1] = y * R; injPd[o + 2] = z * R; injPd[o + 3] = q.birth; injVd[o] = injVd[o + 1] = injVd[o + 2] = 0; injVd[o + 3] = q.kind;
        if (q.pin) { injHd[o] = x; injHd[o + 1] = y; injHd[o + 2] = z; injHd[o + 3] = 2; } else { injHd[o] = Rm[0][0] * x + Rm[1][0] * y + Rm[2][0] * z; injHd[o + 1] = Rm[0][1] * x + Rm[1][1] * y + Rm[2][1] * z; injHd[o + 2] = Rm[0][2] * x + Rm[1][2] * y + Rm[2][2] * z; injHd[o + 3] = 1; } } count += take; q.left -= take; if (q.left <= 0) queue.shift(); }
    if (count) for (const [t, dd] of [[injP, injPd], [injV, injVd], [injH, injHd]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, IH, gl.RGBA, gl.FLOAT, dd); }
    const start = head; head = (head + count) % CAP; live = Math.min(CAP, live + count); return { start, count };
  }
  function setDriver(pts) { if (pts && pts.length) { const q = pts[pts.length - 1].p; tip = [q[0], q[1], q[2]]; drv.omega = pts.omega || 0; drv.tipOmega = pts.tipOmega || 0; } }   // the chain drives: tip = where tokens arrive and crests are born; omega = the arms' size-weighted angular velocity = the swirl; tipOmega = the tip's angular velocity = the crests' travel
  function packets() { let n = 0; for (let i = pks.length - 1; i >= 0; i--) { const p = pks[i], age = now - p.birth; if (age > 4 * p.tau) pks.splice(i, 1); }
    for (const p of pks) { const age = now - p.birth; pk.set([p.b1[0], p.b1[1], p.b1[2], p.birth], 4 * n); pa.set([p.ax[0], p.ax[1], p.ax[2], p.lat], 4 * n); pq.set([p.phi, p.a * Math.exp(-age / p.tau) * Math.min(1, age / 0.25), p.w, p.kind], 4 * n); n++; } return n; }
  function stepSim(dt) {
    now += dt; nSteps++; const t0 = performance.now();
    { const tgt = unit(subjDir || axis), k = 1 - Math.exp(-dt / GPU.precessTau); axisT = unit(axisT.map((x, i) => x + (tgt[i] - x) * k)); }
    omega = Math.max(-GPU.maxSpin, Math.min(GPU.maxSpin, drv.omega)); { const dth = omega * dt; theta += dth; Racc = mul(rotM(axisT, dth), Racc); }   // ONE CAUSE: the swirl is the chain arms' real angular velocity (size-weighted), counter-clockwise about the swirl axis; no spin of its own, no idle constant
    { const ke = 1 - Math.exp(-dt / GPU.tauCrest); drv.cw += (drv.tipOmega - drv.cw) * ke; for (const p of pks) p.phi += drv.cw * dt; }   // every crest is carried around the axis at the tip's actual angular velocity (lightly smoothed)
    Rs += (Rscale - Rs) * (1 - Math.exp(-dt / 1.0));
    if (!queue.length && !pks.length && !waiting.length) idleFor += dt; else idleFor = 0; const settle = Pv.asleep || idleFor >= Pv.idleHold; mode = settle ? 'settled' : 'active';
    const R = REST * Rs, Rm = Racc, N = ledgerLut(); conv = checkDeck(); const inj = injectFrame(R, Rm), np = packets(); { const Rc = R * 0.97, V = (4 / 3) * Math.PI * Rc ** 3, vol = Math.min(0.9, 0.5 * live / 40000) * V, cap = (y) => (Math.PI * y * y * (3 * Rc - y)) / 3; let lo = 0, hi = 2 * Rc; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (cap(m) < vol) lo = m; else hi = m; } Hc = (lo + hi) / 2; }
    const rot = new Float32Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) rot[3 * c + r] = Rm[r][c];
    gl.useProgram(pU); const src = cur, dst = 1 - cur; gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[dst]); gl.viewport(0, 0, W, H);
    const bind = (u, t, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, k); };
    bind(UU.uPos, posT[src], 0); bind(UU.uVel, velT[src], 1); bind(UU.uHome, homeT[src], 2); bind(UU.uInjP, injP, 3); bind(UU.uInjV, injV, 4); bind(UU.uInjH, injH, 5); bind(UU.uLut, lutT, 6);
    gl.uniform1i(UU.uW, W); gl.uniform1i(UU.uCap, CAP); gl.uniform1i(UU.uInjStart, inj.start); gl.uniform1i(UU.uInjCount, inj.count); gl.uniform1i(UU.uSleep, mode === 'settled' ? 1 : 0); gl.uniform1f(UU.uT, now); gl.uniform1f(UU.uDt, dt); gl.uniform1f(UU.uR, R);
    gl.uniform1f(UU.uKt, GPU.kt / Pv.visc); gl.uniform1f(UU.uKr, GPU.kr / Pv.visc); gl.uniform1f(UU.uMaxD, GPU.maxDisp); gl.uniform1f(UU.uVmax, GPU.vmax); gl.uniform1f(UU.uHc, Hc); gl.uniform3f(UU.uDown, ...down); gl.uniformMatrix3fv(UU.uRot, false, rot); gl.uniform1i(UU.uConv, conv ? 1 : 0); gl.uniform1i(UU.uFrame, nSteps & 0xffff); gl.uniform1f(UU.uDiff, GPU.diffuse); gl.uniform1i(UU.uPN, np); gl.uniform4fv(UU.uPk, pk); gl.uniform4fv(UU.uPq, pq); gl.uniform4fv(UU.uPa, pa);
    gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3); cur = dst; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gms += performance.now() - t0; lastNp = np;
  }
  function step(dt, speed = 1) { dt = Math.min(0.05, dt) * speed; stepSim(dt); return 1; }
  function render(v) {
    const dpr = v.dpr, M = v.M, cw = canvas.width, ch = canvas.height; down = (() => { const d = [-M[1][0], -M[1][1], -M[1][2]], l = Math.hypot(...d) || 1; return d.map((x) => x / l); })();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch); gl.clearColor(Pv.bg[0], Pv.bg[1], Pv.bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(pD);
    const bind = (u, t, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, k); }; bind(UD.uPos, posT[cur], 0); bind(UD.uVel, velT[cur], 1);
    const mm = [M[0][0], M[1][0], M[2][0], M[0][1], M[1][1], M[2][1], M[0][2], M[1][2], M[2][2]], Rpx = v.Rpx * dpr, cam = Pv.camD;
    gl.uniform1i(UD.uW, W); gl.uniform1i(UD.uN, Math.min(CAP, live)); gl.uniformMatrix3fv(UD.uM, false, new Float32Array(mm)); gl.uniform1f(UD.uCam, cam); gl.uniform1f(UD.uRpx, Rpx); gl.uniform1f(UD.uSize, Pv.size); gl.uniform1f(UD.uDpr, dpr); gl.uniform1f(UD.uK, Pv.kView); gl.uniform1f(UD.uA, Pv.alpha); gl.uniform1f(UD.uRest, Math.min(1.2, Pv.rest)); gl.uniform1f(UD.uT, now); gl.uniform1f(UD.uRef, REST * Rs); gl.uniform1i(UD.uPN, lastNp); gl.uniform4fv(UD.uPk, pk); gl.uniform4fv(UD.uPq, pq); gl.uniform4fv(UD.uPa, pa);
    gl.uniform2f(UD.uC, cw / 2, ch / 2); gl.uniform2f(UD.uVp, cw, ch); gl.uniform3fv(UD.uCr, Pv.rc); gl.uniform3fv(UD.uCw, Pv.wc); gl.uniform3fv(UD.uBg, Pv.bg);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.POINTS, 0, Math.min(CAP, live)); gl.disable(gl.BLEND);
    globalThis.__glSent = { rotW: mm, cam, Rpx, cx: cw / 2, cy: ch / 2, n: live };
    geom.S = Math.round(2 * v.Rpx * dpr); geom.cx = cw / 2 / dpr; geom.cy = ch / 2 / dpr; geom.Rpx = v.Rpx; geom.cam = cam; geom.ct = 1; geom.n = live; return geom;
  }
  function set(P) { Pv.size = P.size ?? Pv.size; Pv.alpha = P.showSand ? (P.alpha ?? 1) : 0; Pv.rest = P.rest ?? 1; Pv.kView = P.kView ?? 0.8; if (P.bg) Pv.bg = hex3(P.bg); if (P.readColor) Pv.rc = hex3(P.readColor); if (P.writeColor) Pv.wc = hex3(P.writeColor); Pv.camD = P.camD ?? Pv.camD; Pv.asleep = !!P.asleep; if (P.spawn) Pv.spawn = P.spawn; for (const k of ['crestH', 'crestLife', 'tokSens', 'visc', 'reach']) if (P[k] !== undefined) Pv[k] = P[k]; }
  function setTraffic(t, hard) { if (hard || !T.init) { T.init = 1; fillBase(t.NR, t.NW); return true; } return false; }
  function reset() { now = 0; theta = 0; Racc = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; fillBase(T.NR, T.NW); for (let i = 0; i < 30; i++) stepSim(1 / 40); }
  const info = () => ({ grains: live, dots: live, tokens: T.NR + T.NW, ratio, mode, reduced: false, gpu: true, layers: { ...layerFrac }, scale: Rs, omega, tip: tip.slice(), axis: axisT.slice(), birth: birthDirs, spawn: Pv.spawn, waiting: waiting.length, tipAz, packets: lastNp, maxDots, readRate: 0, writeRate: 0, seg: mode, t: now, grainMs: nSteps ? gms / nSteps : 0, PT: 'gpu', cap: CAP, ctxDots: [0, 0], actDots: [0, 0], settled: 0 });
  return {
    gpu: true, reduced: false, F, geom, setDriver, setAxis: (a) => { axis = a; if (!axisSet) { axisT = unit(a); axisSet = true; } }, setTraffic, set, reset, step, render, addCall, setSurface() {},
    setContextTokens(nR, nW) { const N = T.NR + T.NW, M2 = nR + nW; if (!T.init || Math.abs(M2 - N) / Math.max(1, N) > 0.03) { T.init = 1; fillBase(nR, nW); } },
    edgeAt, layerFrac: () => ({ ...layerFrac }), get scale() { return Rs; }, get axis() { return axisT.slice(); }, get chainOmega() { return { swirl: omega, tip: drv.tipOmega, crest: drv.cw }; }, get theta() { return 0; }, get mode() { return mode; }, get tokens() { return T.NR + T.NW; }, stats: info,
    packetState() { return pks.map((p) => { const age = now - p.birth; return { kind: p.kind, d: p.d, ax: p.ax, phi: p.phi, birth: p.birth, lat: p.lat, amp: p.a * Math.exp(-age / p.tau) * Math.min(1, age / 0.25), age }; }); },
    skip(sec) { now += sec; },   // time-lapse helper: ages advance, the dots then relax to their new shells over the next steps
    readDots() { const rows = Math.max(1, Math.ceil(Math.min(CAP, live) / W)); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[cur]); const p = new Float32Array(4 * W * rows), v = new Float32Array(4 * W * rows); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, W, rows, gl.RGBA, gl.FLOAT, p); gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(0, 0, W, rows, gl.RGBA, gl.FLOAT, v); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { p, v, n: Math.min(CAP, live) }; },
    dispose() { const l = gl.getExtension('WEBGL_lose_context'); l && l.loseContext(); },
  };
}
