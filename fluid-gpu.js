// fluid-gpu.js: THE ORB AS A FLUID (S22 physics core; design: docs/orb-v2/ORB-PHYSICS-DESIGN.md). Replaces the kinematic mover of dots-gpu.js.
// Every dot is a particle with a position AND a velocity that is integrated from forces (semi-implicit Euler, fixed substeps); nothing is eased toward a home.
//   S1  forces: age-weighted central sink + a weak age-rank spring (strata) + a soft shell + damping; tokens SPAWN as particles at the live chain tip with the tip's velocity added
//       (read: fired INTO the ball; write: a jet along the tip's motion). Nothing is tinted or stamped: a read is a fountain of cyan dots that you can see arrive.
//   S2  (next) neighbour forces through a particle grid: pressure + viscosity, so a spawn makes a crest that laps the globe.
//   S3  (next) per-layer Fourier paddles.
// API is the one dash.js / feeds.js already drive (createGLOrb: setDriver, setAxis, setTraffic, set, reset, step, render, addCall, edgeAt, layerFrac, readDots, stats ...).
// Units: orb units (REST = 0.84 is the rest radius); speeds below are given in REST/s and multiplied by RU = REST.
import { CAM } from './view.js';
import { REST, makeField, stepField, fieldAt } from './dots.js';
import * as CPU from './dots-orb.js';
export { REST };
const RU = REST;
export const GPU = { W: 1024, injMax: 65536, tau1: 30, tau2: 300, ctxSplit: [0.50, 0.30, 0.20], edge: 0.97, precessTau: 3,
  hMax: 1 / 60, maxSub: 4,                       // substep size cap (s) and the most substeps per frame; the substep is dt / ceil(dt / hMax): never larger than hMax
  g0: 6 * RU, kRank: 30, kWall: 150, wallR: 1.12,    // central pull at the surface (orb/s^2), age-rank spring (1/s^2), soft shell (1/s^2) beyond wallR * R_ball
  gamma: 0.3, gammaMed: 5,                        // linear damping (1/s) in free flight, extra drag inside the ball (the S1 stand-in for the S2 viscosity; replaced by PIC in S2)
  v0in: 2.0 * RU, v0tan: 1.6 * RU, vmax: 3.0 * RU, // spawn speeds (read in, write around) and the CFL speed clamp (orb units/s)
  c: 1.6 * RU, nu: 8, tauRef: 6, satD: 0.5, aMax: 3, grid: 32, boxK: 1.45,   // S2: wave speed (orb/s; a crest laps in 2 pi R / c), PIC viscosity rate (1/s), rest-density memory (s), density-excess saturation, pressure accel cap, grid cells per axis, box half-size in ball radii
  // S2' wave layer per shell (damped wave on the sphere, CPU, 1600 nodes each, uploaded as 96 x 48 textures) and S3 swept-shell paddles
  wave: { kap: [170, 55, 17], gam: [1.2, 1.2, 1.0], w0: 0.3, hmax: 0.3, dep: 3.2, kPad: 0.04, hk: 2.2, pushK: 6 },
  ring: { c: 1.4, w: 0.45, tau: 2.0, amp: 0.11, flow: 9, again: 1.2, onRing: 1, life: 7 },   // the crest: a deposit at the tip launches a smooth ring that laps the globe in 2 pi / c = 4.5 s and decays in ~1.7 s (e-fold); flow = how hard it carries the dots
  pad: { muK: 3, sigma: 0.8, cap: 2.5, base: 0.07, om: [7, 2.4, 0.9], gain: [0.4, 0.6, 0.8], tau: [0.6, 0.7, 0.8], wref: [150, 60, 30], armShare: [1.0, 1.6], streakT: 0.06 },   // per layer (crust, mantle, core): band rate -> swirl rate; time constants are SHORT on purpose: a layer calms within seconds of its arms slowing
  tangCap: 0.35, minDur: 0.4, readOff: 0.04, readDisc: 0.09, writeDisc: 0.07, seed: 1 };
export function gpuSupport(c = document.createElement('canvas')) { try { const g = c.getContext('webgl2'); if (!g) return ''; return g.getExtension('EXT_color_buffer_float') ? 'ok' : ''; } catch (e) { return ''; } }
export function glSupport() { try { const c = document.createElement('canvas'), g = c.getContext('webgl2'); if (!g) return 'WebGL2 is not available in this browser.'; const l = g.getExtension('WEBGL_lose_context'); l && l.loseContext(); return ''; } catch (e) { return 'WebGL2 failed to start.'; } }
const hex3 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const QUAD = `#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const HASH = `float h1(int n){ uint x = uint(n); x ^= x >> 16u; x *= 0x45d9f3bu; x ^= x >> 16u; x *= 0x45d9f3bu; x ^= x >> 16u; return float(x) / 4294967296.0; }`;
// ---- one substep of the particle update ----
const GRIDF = `uniform sampler2D uGF, uGU; uniform int uG, uSX; uniform float uB;
ivec2 atl(ivec3 c){ return ivec2((c.z % uSX) * uG + c.x, (c.z / uSX) * uG + c.y); }
vec4 gfetch(sampler2D t, ivec3 c){ c = clamp(c, ivec3(0), ivec3(uG - 1)); return texelFetch(t, atl(c), 0); }
vec4 tri(sampler2D t, vec3 x){ vec3 g = (x / uB * 0.5 + 0.5) * float(uG) - 0.5; ivec3 i = ivec3(floor(g)); vec3 f = g - vec3(i);
  vec4 a = mix(mix(gfetch(t, i), gfetch(t, i + ivec3(1,0,0)), f.x), mix(gfetch(t, i + ivec3(0,1,0)), gfetch(t, i + ivec3(1,1,0)), f.x), f.y);
  vec4 b = mix(mix(gfetch(t, i + ivec3(0,0,1)), gfetch(t, i + ivec3(1,0,1)), f.x), mix(gfetch(t, i + ivec3(0,1,1)), gfetch(t, i + ivec3(1,1,1)), f.x), f.y); return mix(a, b, f.z); }`;
const UPD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel, uInjP, uInjV, uLut; uniform int uW, uCap, uInjStart, uInjCount, uUseGrid;
uniform float uT, uDt, uR, uG0, uKr, uKw, uWallR, uGam, uGamMed, uVmax, uNu, uAmax;
uniform sampler2D uWH, uWA, uWT; uniform vec3 uAN[6]; uniform vec4 uAP[6]; uniform float uTau1, uTau2, uHk, uPk, uSig;
vec3 bil(sampler2D t, vec3 d){ float th = acos(clamp(d.y, -1.0, 1.0)), az = atan(d.z, d.x + 1e-7); if (az < 0.0) az += 6.2831853; vec2 u = vec2(az / 6.2831853 * 96.0, th / 3.14159265 * 48.0) - 0.5; ivec2 i0 = ivec2(floor(u)); vec2 f = u - vec2(i0);
  ivec2 a = ivec2(((i0.x % 96) + 96) % 96, clamp(i0.y, 0, 47)), b = ivec2(((i0.x + 1) % 96 + 96) % 96, clamp(i0.y, 0, 47)), c2 = ivec2(a.x, clamp(i0.y + 1, 0, 47)), d2 = ivec2(b.x, c2.y);
  return mix(mix(texelFetch(t, a, 0).rgb, texelFetch(t, b, 0).rgb, f.x), mix(texelFetch(t, c2, 0).rgb, texelFetch(t, d2, 0).rgb, f.x), f.y); }
layout(location = 0) out vec4 oP; layout(location = 1) out vec4 oV;
${HASH}
${GRIDF}
float lutAt(float age){ float u = clamp((log(age + 0.1) - log(0.1)) / (log(20000.0) - log(0.1)), 0.0, 1.0) * 255.0; int i = int(floor(u)); float f = u - float(i); return mix(texelFetch(uLut, ivec2(i, 0), 0).r, texelFetch(uLut, ivec2(min(i + 1, 255), 0), 0).r, f); }
void main(){
  ivec2 c = ivec2(gl_FragCoord.xy); int idx = c.y * uW + c.x; vec4 P = texelFetch(uPos, c, 0), V = texelFetch(uVel, c, 0);
  int j = idx - uInjStart; if (j < 0) j += uCap;
  if (j < uInjCount) { ivec2 q = ivec2(j % 1024, j / 1024); oP = texelFetch(uInjP, q, 0); oV = texelFetch(uInjV, q, 0); return; }   // a fresh particle: born exactly as the tip fired it
  if (V.w > 1.5) { oP = P; oV = V; return; }
  vec3 x = P.xyz, v = V.xyz; float r = length(x) + 1e-6; vec3 rh = x / r; float age = max(0.0, uT - P.w);
  float rho0 = lutAt(age), rs = rho0, jit = 1.0 - 0.05 * h1(idx * 3 + 2), rstar = uR * rs * jit;   // the age-rank radius (oldest in the centre, newest outside)
  float g = uG0 * (0.6 + 0.4 * age / (age + 120.0));                                       // F1: central pull, older = heavier (the slow sink)
  vec3 a = -g * rh * min(r, uR) / uR;
  float aa = smoothstep(0.7 * uTau1, 1.3 * uTau1, age), bb = smoothstep(0.7 * uTau2, 1.3 * uTau2, age); vec3 Lw = vec3(1.0 - aa, aa * (1.0 - bb), bb);   // layer weights by age: crust, mantle, core
  vec3 dn = x / r; float hS = dot(Lw, bil(uWH, dn)); vec3 gA = bil(uWA, dn), gT = bil(uWT, dn); float th = acos(clamp(dn.y, -1.0, 1.0)), az = atan(dn.z, dn.x + 1e-7);
  vec3 eA = vec3(-sin(az), 0.0, cos(az)), eT = vec3(cos(th) * cos(az), -sin(th), cos(th) * sin(az)); a += -uPk * (dot(Lw, gT) * eT + dot(Lw, gA) * eA);   // wave coupling: dots ride the crest (radial) and are pushed along its slope (tangential)
  float rt = rstar * (1.0 + g / (uKr * uR)) * (1.0 + 0.085 * tanh(uHk * hS / 0.085)); a += -uKr * (r - rt) * rh;
  vec3 uw = vec3(0.0); float sw = 0.0;   // S3 swept-shell paddles: each arm drags the dots of its layer, in a band around its rotation plane, toward its own rotation about the plane normal
  for (int q = 0; q < 6; q++) { vec3 n = uAN[q]; float lw = q < 2 ? Lw.z : (q < 4 ? Lw.y : Lw.x), pd = dot(x, n) / (uSig * uR), m = uAP[q].y * lw * exp(-pd * pd); vec3 u = uAP[q].x * cross(n, x); a += m * (u - v); sw += m; uw += m * u; float fq = m / max(uAP[q].y, 1e-4); a -= uAP[q].x * uAP[q].x * fq * (x - n * dot(n, x)); }   // the drag spins the dots; the centripetal pull keeps a spinning shell round
  vec3 uloc = sw > 1e-3 ? uw / sw : vec3(0.0);                       // F3: weak age-rank spring (its centre is lifted so the pull and the spring balance at the rank radius)
  a += -uKw * max(0.0, r - uWallR * uR) * rh;                                              // F4: soft shell (safety)
  float dens = 0.0; vec3 um = v; bool inb = uUseGrid == 1 && max(abs(x.x), max(abs(x.y), abs(x.z))) < uB * 0.98;
  if (inb) { vec4 gs = tri(uGF, x); dens = gs.w; vec3 ap = gs.xyz / max(gs.w, 0.5); float al = length(ap); if (al > uAmax) ap *= uAmax / al; a += ap; vec4 us = tri(uGU, x); um = us.xyz; }   // F2: pressure from the grid (excess density over the ball's own memory) and PIC viscosity
  float inside = uUseGrid == 1 ? smoothstep(0.35, 0.9, dens) : 1.0 - smoothstep(0.92 * uR, 1.04 * uR, r); 
  v += a * uDt; if (inb) v += (um - v) * (1.0 - exp(-uNu * uDt) ) * smoothstep(0.2, 0.7, dens);
  v *= exp(-uGam * uDt); v = uloc + (v - uloc) * exp(-uGamMed * inside * uDt); float sp = length(v); if (sp > uVmax) v *= uVmax / sp;
  x += v * uDt; { float rn = length(x); if (rn > uWallR * uR) { vec3 nh = x / rn; x = nh * uWallR * uR; v -= nh * max(0.0, dot(v, nh)); } }   // hard shell: nothing is ever outside wallR * R
  oP = vec4(x, P.w); oV = vec4(v, V.w);
}`;
// ---- the grid: splat (additive points into a 3-D atlas), tent blur, derive (pressure force from the density excess over a slow memory, mean velocity) ----
const SPLAT_VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel; uniform int uW, uN, uG, uSX; uniform float uB; uniform vec2 uAtl; out vec4 vV;
void main(){ int id = gl_VertexID; vV = vec4(0.0); gl_PointSize = 1.0; gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (id >= uN) return;
  ivec2 c = ivec2(id % uW, id / uW); vec4 P = texelFetch(uPos, c, 0), V = texelFetch(uVel, c, 0); if (V.w > 1.5) return; vec3 g = (P.xyz / uB * 0.5 + 0.5) * float(uG); if (min(g.x, min(g.y, g.z)) < 0.0 || max(g.x, max(g.y, g.z)) >= float(uG)) return;
  ivec3 i = ivec3(floor(g)); ivec2 t = ivec2((i.z % uSX) * uG + i.x, (i.z / uSX) * uG + i.y); gl_Position = vec4((vec2(t) + 0.5) / uAtl * 2.0 - 1.0, 0.0, 1.0); vV = vec4(1.0, V.xyz); }`;
const SPLAT_FS = `#version 300 es
precision highp float; in vec4 vV; out vec4 o; void main(){ o = vV; }`;
const BLUR = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uSrc; uniform int uG, uSX; uniform ivec3 uAx; out vec4 o;
vec4 f(ivec3 c){ if (min(c.x, min(c.y, c.z)) < 0 || max(c.x, max(c.y, c.z)) >= uG) return vec4(0.0); return texelFetch(uSrc, ivec2((c.z % uSX) * uG + c.x, (c.z / uSX) * uG + c.y), 0); }
void main(){ ivec2 t = ivec2(gl_FragCoord.xy); int sx = t.x / uG, sy = t.y / uG; ivec3 c = ivec3(t.x % uG, t.y % uG, sy * uSX + sx); if (c.z >= uG) { o = vec4(0.0); return; } o = 0.25 * f(c - uAx) + 0.5 * f(c) + 0.25 * f(c + uAx); }`;
const DER = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uSrc, uRef; uniform int uG, uSX, uInit; uniform float uB, uRho0, uC2, uARef, uSat; layout(location = 0) out vec4 oRef; layout(location = 1) out vec4 oF; layout(location = 2) out vec4 oU;
ivec2 atl(ivec3 c){ return ivec2((c.z % uSX) * uG + c.x, (c.z / uSX) * uG + c.y); }
vec4 S(ivec3 c){ if (min(c.x, min(c.y, c.z)) < 0 || max(c.x, max(c.y, c.z)) >= uG) return vec4(0.0); return texelFetch(uSrc, atl(c), 0); }
float Rf(ivec3 c){ if (min(c.x, min(c.y, c.z)) < 0 || max(c.x, max(c.y, c.z)) >= uG) return 0.0; return texelFetch(uRef, atl(c), 0).x; }
float dl(ivec3 c){ float d = (S(c).x - Rf(c)) / uRho0; return d / (1.0 + abs(d) / uSat); }   // density excess over the ball's memory, saturated
void main(){ ivec2 t = ivec2(gl_FragCoord.xy); ivec3 c = ivec3(t.x % uG, t.y % uG, (t.y / uG) * uSX + t.x / uG); if (c.z >= uG) { oRef = oF = oU = vec4(0.0); return; }
  vec4 s = S(c); float rf = Rf(c); oRef = vec4(uInit == 1 ? s.x : rf + (s.x - rf) * uARef, 0.0, 0.0, 0.0);
  float h2 = 2.0 * (2.0 * uB / float(uG)); vec3 gd = vec3(dl(c + ivec3(1,0,0)) - dl(c - ivec3(1,0,0)), dl(c + ivec3(0,1,0)) - dl(c - ivec3(0,1,0)), dl(c + ivec3(0,0,1)) - dl(c - ivec3(0,0,1))) / h2;
  oF = vec4(-uC2 * gd, s.x / uRho0); oU = vec4(s.x > 0.3 ? s.yzw / s.x : vec3(0.0), 0.0); }`;
// ---- render: one sprite per particle, colour by kind; a freshly spawned particle is saturated and a little bigger ----
const VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel; uniform int uW, uN; uniform mat3 uM; uniform float uCam, uRpx, uSize, uDpr, uK, uA, uRest, uT, uRef, uCut, uT1, uT2, uSlice; uniform vec2 uC, uVp; uniform vec3 uCr, uCw, uBg; uniform sampler2D uWH;
out vec4 vC;
vec3 bil(sampler2D t, vec3 d){ float th = acos(clamp(d.y, -1.0, 1.0)), az = atan(d.z, d.x + 1e-7); if (az < 0.0) az += 6.2831853; vec2 u = vec2(az / 6.2831853 * 96.0, th / 3.14159265 * 48.0) - 0.5; ivec2 i0 = ivec2(floor(u)); vec2 f = u - vec2(i0);
  ivec2 a = ivec2(((i0.x % 96) + 96) % 96, clamp(i0.y, 0, 47)), b = ivec2(((i0.x + 1) % 96 + 96) % 96, clamp(i0.y, 0, 47)), c2 = ivec2(a.x, clamp(i0.y + 1, 0, 47)), d2 = ivec2(b.x, c2.y);
  return mix(mix(texelFetch(t, a, 0).rgb, texelFetch(t, b, 0).rgb, f.x), mix(texelFetch(t, c2, 0).rgb, texelFetch(t, d2, 0).rgb, f.x), f.y); }
void main(){
  int id = gl_VertexID; if (id >= uN) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vC = vec4(0.0); return; }
  ivec2 c = ivec2(id % uW, id / uW); vec4 P = texelFetch(uPos, c, 0), V = texelFetch(uVel, c, 0); if (V.w > 1.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vC = vec4(0.0); return; }
  vec3 v = uM * P.xyz; if (uCut > 0.5 && abs(v.z) > 0.17 * uRef) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vC = vec4(0.0); return; }   // cutaway: only a thin slab through the centre is kept, so the nested layers show as rings
  float s = uCam / (uCam - v.z); vec2 px = vec2(uC.x + v.x * uRpx * s, uC.y - v.y * uRpx * s); gl_Position = vec4(px.x / uVp.x * 2.0 - 1.0, 1.0 - px.y / uVp.y * 2.0, 0.0, 1.0);
  float age = max(0.0, uT - P.w), zn = clamp((v.z / uRef + 1.0) * 0.5, 0.0, 1.0), pale = clamp(age / 4.0, 0.0, 1.0), fr = 1.0 - clamp(age / 1.5, 0.0, 1.0);
  vec3 col = mix(V.w < 0.5 ? uCr : uCw, uBg, 0.32 * pale) * mix(1.0, 0.92, pale) * uRest; col = mix(col, uBg, clamp(uK * 0.2 * (1.0 - zn) * (1.0 - uCut), 0.0, 0.85));
  if (uCut > 0.5) { float lay = smoothstep(0.7 * uT1, 1.3 * uT1, age) + smoothstep(0.7 * uT2, 1.3 * uT2, age); vec3 lc = lay < 1.0 ? mix(vec3(0.93, 0.55, 0.12), vec3(0.0, 0.5, 0.6), lay) : mix(vec3(0.0, 0.5, 0.6), vec3(0.1, 0.12, 0.3), lay - 1.0); col = mix(col, lc, 0.75); }   // cutaway only: strata coloured crust amber, mantle teal, core ink (the overlay's band colours), no depth fade
  float lay = smoothstep(0.7 * uT1, 1.3 * uT1, age) + smoothstep(0.7 * uT2, 1.3 * uT2, age), zr = v.z / uRef, hC = (1.0 - smoothstep(0.7 * uT1, 1.3 * uT1, age)) * bil(uWH, normalize(P.xyz + 1e-6)).x, crest = smoothstep(0.02, 0.07, hC);
  col = mix(col, (V.w < 0.5 ? uCr : uCw) * 0.8, 0.8 * crest); float sz = 1.0 + 0.35 * fr + 1.2 * crest;   // the crest: dots riding the wave are saturated and larger, with a smooth falloff
  float al = uCut > 0.5 ? 1.0 : mix(0.16, 1.0, smoothstep(-0.45, 0.2, zr));   // normal view: the back hemisphere is dimmed so the front flow reads
  if (uSlice > 0.5 && uCut < 0.5 && abs(v.z) < 0.018 * uRef) { vec3 lc = lay < 1.0 ? mix(vec3(0.93, 0.55, 0.12), vec3(0.0, 0.5, 0.6), lay) : mix(vec3(0.0, 0.5, 0.6), vec3(0.1, 0.12, 0.3), lay - 1.0); col = mix(col, lc, 0.7); al = 1.0; }   // the equator slice: a thin cutaway ring of the flow, always on
  gl_PointSize = max(1.0, uSize * uDpr * s * sz); vC = vec4(col, uA * al);
}`;
const SVS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel; uniform int uW, uN; uniform mat3 uM; uniform float uCam, uRpx, uSt, uA, uRest, uRef, uK, uCut, uSlice; uniform vec2 uC, uVp; uniform vec3 uCr, uCw, uBg;
out vec4 vC;
void main(){ int id = gl_VertexID >> 1; vC = vec4(0.0); gl_Position = vec4(2.0, 2.0, 2.0, 1.0); if (id >= uN) return; ivec2 c = ivec2(id % uW, id / uW); vec4 P = texelFetch(uPos, c, 0), V = texelFetch(uVel, c, 0); if (V.w > 1.5) return; float zv = (uM * P.xyz).z; if (uCut > 0.5 && abs(zv) > 0.17 * uRef) return; if (uCut < 0.5 && zv < -0.15 * uRef) return;
  vec3 p = P.xyz - ((gl_VertexID & 1) == 1 ? V.xyz * uSt : vec3(0.0)); vec3 v = uM * p; float s = uCam / (uCam - v.z); vec2 px = vec2(uC.x + v.x * uRpx * s, uC.y - v.y * uRpx * s); gl_Position = vec4(px.x / uVp.x * 2.0 - 1.0, 1.0 - px.y / uVp.y * 2.0, 0.0, 1.0);
  float sp = length(V.xyz), zn = clamp((uM * P.xyz).z / uRef * 0.5 + 0.5, 0.0, 1.0); vec3 col = mix(V.w < 0.5 ? uCr : uCw, uBg, 0.15) * uRest; col = mix(col, uBg, clamp(uK * 0.2 * (1.0 - zn), 0.0, 0.85)); vC = vec4(col, uA * 0.4 * smoothstep(0.25, 0.7, sp)); }`;
const SFS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o; void main(){ o = vC; }`;
const FS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o;
void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float a = 1.0 - smoothstep(0.7, 1.0, r); if (a <= 0.0) discard; o = vec4(vC.rgb, vC.a * a); }`;

export function createGLOrb(canvas, opt = {}) {
  if (!gpuSupport() || opt.cpu) { const o = CPU.createGLOrb(canvas, opt); o.reduced = true; o.gpu = false; return o; }
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true }); gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend');
  const QS = new URLSearchParams(location.search), num = (k, d) => (QS.has(k) ? +QS.get(k) : d);
  const W = GPU.W, maxDots = Math.min(opt.maxDots || num('maxdots', 0) || 1048576, 4194304), H = Math.ceil(maxDots / W), CAP = W * H;
  const hMax = num('hmax', GPU.hMax); let CUT = QS.get('view') === 'cut' ? 1 : 0;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  const prog = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const uloc = (p, src) => { const o = {}; for (const m of src.matchAll(/uniform\s+(?:highp\s+|mediump\s+)?(?:sampler2D|int|float|vec2|vec3|vec4|mat3)\s+([^;]+);/g)) for (const n of m[1].split(',')) { const k = n.trim().replace(/\[.*\]/, ''); o[k] = gl.getUniformLocation(p, k); } return o; };
  const pU = prog(QUAD, UPD), pD = prog(VS, FS), UU = uloc(pU, UPD), UD = uloc(pD, VS), pSt = prog(SVS, SFS), USt = uloc(pSt, SVS), pS = prog(SPLAT_VS, SPLAT_FS), US = uloc(pS, SPLAT_VS), pB = prog(QUAD, BLUR), UB = uloc(pB, BLUR), pV = prog(QUAD, DER), UV = uloc(pV, DER);
  const tex = (w, h, data, fmt = gl.RGBA32F, f = gl.RGBA) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, f, gl.FLOAT, data); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const posT = [tex(W, H, null), tex(W, H, null)], velT = [tex(W, H, null), tex(W, H, null)];
  const fbo = [0, 1].map((i) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, posT[i], 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, velT[i], 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); return f; });
  // grid atlas: G^3 cells as SX x SY slices of G x G texels
  const GN = num('grid', maxDots > 300000 ? 64 : GPU.grid), SX = Math.min(8, GN), SY = Math.ceil(GN / SX), AW = SX * GN, AH = SY * GN, useGrid = num('pressure', 1) ? 1 : 0;   // the pressure medium spreads deposits around the shell (?pressure=0 switches it off)
  const gA = tex(AW, AH, null), gB = tex(AW, AH, null), gRef = [tex(AW, AH, null), tex(AW, AH, null)], gF = tex(AW, AH, null), gU = tex(AW, AH, null);
  const fb1 = (t) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
  const fA = fb1(gA), fB = fb1(gB), fD = [0, 1].map((i) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); [gRef[i], gF, gU].forEach((t, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, t, 0)); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]); return f; });
  let refCur = 0, refInit = 1;
  const IH = Math.ceil(GPU.injMax / 1024), injP = tex(1024, IH, null), injV = tex(1024, IH, null), lutT = tex(256, 1, null, gl.R32F, gl.RED), injPd = new Float32Array(4 * 1024 * IH), injVd = new Float32Array(4 * 1024 * IH), lutD = new Float32Array(256);
  // ---- S2' the wave layers: one damped wave field per shell (crust, mantle, core); S3 paddle state ----
  const WP = GPU.wave, fields = [0, 1, 2].map((i) => makeField({ kappa: WP.kap[i], gamma: WP.gam[i], w0: WP.w0, kf: 1, hmax: WP.hmax })), NA = 96, NP = 48;   // layer index 0 crust, 1 mantle, 2 core
  const wH = tex(NA, NP, null), wA = tex(NA, NP, null), wT = tex(NA, NP, null), wHd = new Float32Array(4 * NA * NP), wAd = new Float32Array(4 * NA * NP), wTd = new Float32Array(4 * NA * NP), gridH = [0, 1, 2].map(() => new Float32Array(NA * NP));
  const pad = { n: new Float32Array(18), p: new Float32Array(24), info: [] };
  // ---- the crest: ring pulses launched at the tip by each deposit (smooth bump band, travelling at RG.c rad/s, decaying with RG.tau) ----
  const RG = { ...GPU.ring }; for (const k in RG) if (QS.has('k_ring' + k)) RG[k] = +QS.get('k_ring' + k);
  const pulses = [], cellD = new Float32Array(3 * NA * NP), flowA = new Float32Array(NA * NP), flowT = new Float32Array(NA * NP);
  for (let ia = 0; ia < NA; ia++) for (let ip = 0; ip < NP; ip++) { const az = 2 * Math.PI * (ia + 0.5) / NA, th = Math.PI * (ip + 0.5) / NP, b = 3 * (ia * NP + ip); cellD[b] = Math.sin(th) * Math.cos(az); cellD[b + 1] = Math.cos(th); cellD[b + 2] = Math.sin(th) * Math.sin(az); }
  function ringAt(x, y, z) { let h = 0; for (const p of pulses) { const age = now - p.t0; if (age < 0) continue; const del = Math.acos(Math.max(-1, Math.min(1, x * p.d[0] + y * p.d[1] + z * p.d[2]))); let ph = (RG.c * age) % (2 * Math.PI); if (ph > Math.PI) ph = 2 * Math.PI - ph; const u = (del - ph) / RG.w; h += p.A * Math.exp(-age / RG.tau - u * u); } return h; }
  function ringGrid() {
    const H = gridH[0]; let pk = 0; for (let i = 0; i < NA * NP; i++) { H[i] = 0; flowA[i] = 0; flowT[i] = 0; } for (let i = pulses.length - 1; i >= 0; i--) if (now - pulses[i].t0 > RG.life) pulses.splice(i, 1);
    for (const p of pulses) { const age = now - p.t0; if (age < 0) continue; const raw = (RG.c * age) % (2 * Math.PI), out = raw <= Math.PI ? 1 : -1, ph = out > 0 ? raw : 2 * Math.PI - raw, dec = p.A * Math.exp(-age / RG.tau);
      for (let i = 0; i < NA * NP; i++) { const b = 3 * i, x = cellD[b], y = cellD[b + 1], z = cellD[b + 2], dd = x * p.d[0] + y * p.d[1] + z * p.d[2], del = Math.acos(Math.max(-1, Math.min(1, dd))), u = (del - ph) / RG.w; if (u * u > 9) continue; const hi = dec * Math.exp(-u * u); H[i] += hi;
        const sd = Math.sqrt(Math.max(0, 1 - dd * dd)); if (sd < 1e-3) continue; const wgt = out * hi * Math.min(1, sd * 6) / sd, tx = dd * x - p.d[0], ty = dd * y - p.d[1], tz = dd * z - p.d[2], ia = (i / NP) | 0, ip = i - ia * NP, az = 2 * Math.PI * (ia + 0.5) / NA, th = Math.PI * (ip + 0.5) / NP;
        flowA[i] += wgt * (-Math.sin(az) * tx + Math.cos(az) * tz); flowT[i] += wgt * (Math.cos(th) * Math.cos(az) * tx - Math.sin(th) * ty + Math.cos(th) * Math.sin(az) * tz); } }
    for (let i = 0; i < NA * NP; i++) if (H[i] > pk) pk = H[i]; fields[0].peak = pk;
  }
  function uploadWaves() {
    ringGrid();
    for (let l = 1; l < 3; l++) { const F = fields[l], H = gridH[l]; for (let ia = 0; ia < NA; ia++) for (let ip = 0; ip < NP; ip++) { const b = 3 * (ia * NP + ip); H[ia * NP + ip] = F.h[F.g3[b]] * F.gw[b] + F.h[F.g3[b + 1]] * F.gw[b + 1] + F.h[F.g3[b + 2]] * F.gw[b + 2]; } }
    for (let l = 0; l < 3; l++) { const H = gridH[l]; for (let ia = 0; ia < NA; ia++) for (let ip = 0; ip < NP; ip++) { const o = 4 * (ip * NA + ia), th = Math.PI * (ip + 0.5) / NP, dA = (H[((ia + 1) % NA) * NP + ip] - H[((ia + NA - 1) % NA) * NP + ip]) / (2 * 2 * Math.PI / NA) / Math.max(0.2, Math.sin(th)), dT = (H[ia * NP + Math.min(NP - 1, ip + 1)] - H[ia * NP + Math.max(0, ip - 1)]) / ((Math.min(NP - 1, ip + 1) - Math.max(0, ip - 1)) * Math.PI / NP); wHd[o + l] = H[ia * NP + ip]; wAd[o + l] = l === 0 ? -RG.flow * flowA[ia * NP + ip] : dA; wTd[o + l] = l === 0 ? -RG.flow * flowT[ia * NP + ip] : dT; } }
    for (const [t, d] of [[wH, wHd], [wA, wAd], [wT, wTd]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NA, NP, gl.RGBA, gl.FLOAT, d); }
  }
  let axisSet = false, axisT = [0, 0.94, 0.34], subjDir = null, tip = [0, REST, 0], tipV = [0, 0, 0], drv = { omega: 0, tipOmega: 0 }, cur = 0, now = 0, live = 0, head = 0, ratio = 1, Rscale = 1, Vref = 0, mode = 'active', axis = [0, 0.94, 0.34], Rs = 1, nSteps = 0, gms = 0, seq = 0, rng = GPU.seed >>> 0;
  const T = { NR: 0, NW: 0, init: 0 }, ledger = [], queue = [], Pv = { size: 2.4, alpha: 1, rest: 1, kView: 0.8, bg: [0.957, 0.937, 0.894], rc: hex3('#3ddfff'), wc: hex3('#7f02a2'), camD: CAM, asleep: false, reach: 1 };
  const K = { kPad: WP.kPad, dep: WP.dep, hk: WP.hk, pushK: WP.pushK, muK: GPU.pad.muK, aMax: GPU.aMax, satD: GPU.satD, c: GPU.c, nu: GPU.nu, tauRef: GPU.tauRef, g0: GPU.g0, kRank: GPU.kRank, kWall: GPU.kWall, gamma: GPU.gamma, gammaMed: GPU.gammaMed, v0in: GPU.v0in, v0tan: GPU.v0tan };   // live knobs (URL ?k_name=value)
  for (const k in K) if (QS.has('k_' + k)) K[k] = +QS.get('k_' + k);
  const geom = { cx: 0, cy: 0, Rpx: 1, cam: CAM, S: 0, ct: 1 }, layerFrac = { core: 0.7, mantle: 0.25, crust: 0.05 }, layerTok = { core: 0, mantle: 0, crust: 0 }, tokRef = { v: 0 };
  const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  const rand = () => { rng = (rng + 0x6D2B79F5) >>> 0; let t = rng; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };   // mulberry32: the sim is a pure function of (seed, event log, step sequence)
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const vEff = (age) => 0.35 + 0.65 / (1 + age / 120);
  // ---- the token ledger: chunks {birth, tok}; context at load = 64 chunks spread over ages 1 s .. 2100 s weighted to the layer split ----
  function ledgerBase(nTok) { ledger.length = 0; const [fc, fm, fr] = GPU.ctxSplit, n = 512; for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, layerAge = u < fr ? 1 + u / fr * (GPU.tau1 - 1) : u < fr + fm ? GPU.tau1 + (u - fr) / fm * (GPU.tau2 - GPU.tau1) : GPU.tau2 + (u - fr - fm) / fc * 1800; const w = u < fr ? fr : u < fr + fm ? fm : fc; ledger.push({ birth: -layerAge, tok: nTok * w / (u < fr ? n * fr : u < fr + fm ? n * fm : n * fc) }); } }
  function ledgerLut() {   // age rank -> radius fraction (volume filling, youngest outside), layer fractions, orb scale
    const NB = 128, lo = Math.log(0.1), hi = Math.log(20000), tok = new Float64Array(NB), vol = new Float64Array(NB); let N = 0, V = 0, c1 = 0, c2 = 0, c3 = 0;
    for (const e of ledger) { const age = Math.max(0.1, now - e.birth), b = Math.min(NB - 1, Math.max(0, Math.floor((Math.log(age) - lo) / (hi - lo) * NB))), v = e.tok * vEff(age); tok[b] += e.tok; vol[b] += v; N += e.tok; V += v; if (age < GPU.tau1) c1 += e.tok; else if (age < GPU.tau2) c2 += e.tok; else c3 += e.tok; }
    layerTok.crust = c1; layerTok.mantle = c2; layerTok.core = c3; layerFrac.crust = N ? c1 / N : 0; layerFrac.mantle = N ? c2 / N : 0; layerFrac.core = N ? c3 / N : 1; if (!Vref) Vref = V || 1; Rscale = Math.min(1.6, Math.max(0.6, Math.cbrt(V / Vref)));
    let older = 0; const rhoB = new Float64Array(NB); for (let b = NB - 1; b >= 0; b--) { rhoB[b] = V ? Math.cbrt((older + 0.5 * vol[b]) / V) : 0.5; older += vol[b]; }
    for (let i = 0; i < 256; i++) { const x = i / 255 * (NB - 1), b = Math.floor(x), f = x - b; lutD[i] = Math.max(0.04, rhoB[b] * (1 - f) + rhoB[Math.min(NB - 1, b + 1)] * f); }
    gl.bindTexture(gl.TEXTURE_2D, lutT); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 1, gl.RED, gl.FLOAT, lutD); return N;
  }
  const rankAt = (age) => { const u = Math.min(1, Math.max(0, (Math.log(age + 0.1) - Math.log(0.1)) / (Math.log(20000) - Math.log(0.1)))) * 255, i = Math.floor(u), f = u - i, r0 = lutD[i] * (1 - f) + lutD[Math.min(i + 1, 255)] * f; return r0; };   // volume filling: radius = cube root of the volume older than me   // JS twin of the shader's rank radius (initial placement only)
  function compactLedger() { ledger.sort((a, b) => a.birth - b.birth); while (ledger.length > 1000) { const a = ledger.shift(), b = ledger[0], t = a.tok + b.tok; b.birth = (a.birth * a.tok + b.birth * b.tok) / t; b.tok = t; } }   // merge the oldest chunks (their ages are far apart in rank terms only logarithmically)
  const dotsFor = (tok) => Math.max(0, Math.round(tok / ratio));
  function setRatio(total) { ratio = Math.max(1, total / (maxDots * 0.85)); }
  function fillBase(nR, nW) {   // the resident context as particles at rest, each at its age-rank radius: the ball starts in its own equilibrium
    T.NR = nR; T.NW = nW; const tot = nR + nW; tokRef.v = GPU.ctxSplit[0] * tot; setRatio(tot); ledgerBase(tot); now = Math.max(now, 0); Vref = 0; ledgerLut(); const n = Math.min(CAP, Math.round(tot / ratio)), P = new Float32Array(4 * CAP), V = new Float32Array(4 * CAP);
    for (let i = 0; i < CAP; i++) V[4 * i + 3] = 2; const pc = ledger.length;
    for (let i = 0; i < n; i++) { const fi = i / n * pc, c0 = Math.min(pc - 1, Math.floor(fi)), c1 = Math.min(pc - 1, c0 + 1), ch = { birth: ledger[c0].birth + (ledger[c1].birth - ledger[c0].birth) * (fi - c0) }, ph = 2 * Math.PI * ((i * 0.6180339) % 1), ct = Math.max(-0.9999, Math.min(0.9999, 1 - 2 * ((i * 0.7548776) % 1))), st = Math.sqrt(1 - ct * ct), r = REST * Rscale * rankAt(now - ch.birth) * (1 - 0.05 * rand());
      P[4 * i] = st * Math.cos(ph) * r; P[4 * i + 1] = ct * r; P[4 * i + 2] = st * Math.sin(ph) * r; P[4 * i + 3] = ch.birth; V[4 * i + 3] = rand() < nR / Math.max(1, tot) ? 0 : 1; }
    for (const t of [posT[0], posT[1]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, P); }
    for (const t of [velT[0], velT[1]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, H, 0, gl.RGBA, gl.FLOAT, V); }
    live = n; head = n % CAP; queue.length = 0; Rs = Rscale; mode = 'active'; refInit = 1;
  }
  // the visible outer radius: the ball's rest shell (growth included). S2 adds the crest.
  function edgeAt(d) { const u = unit(d); return REST * Rs * GPU.edge * (1 + 0.3 * K.hk * ringAt(u[0], u[1], u[2])); }
  const tipDir = () => unit(tip);
  // ---- tokens become particles ----
  function addCall(kind, tok, durMs, subj) {
    if (subj !== undefined && subj !== null && !Number.isNaN(subj)) { const h = subj >>> 0, a = (h * 0.6180339887) % 1, b = (h * 0.7548776662) % 1, z = 1 - 2 * a, r = Math.sqrt(Math.max(0, 1 - z * z)); subjDir = [r * Math.cos(2 * Math.PI * b), z, r * Math.sin(2 * Math.PI * b)]; }
    if (kind !== 'R') { const d0 = Math.max(0.2, (durMs || 1000) / 1000); evs.push({ t0: now, t1: now + d0, rate: tok / d0 }); }   // swirl comes from OUTPUT only (think, write); a read is input: it grows the orb, it does not spin it
    if (kind === 'T') return { compacted: false, id: 0 };   // thinking reaches the fluid only through the chain (the engine's arm rates)
    const n = dotsFor(tok), dur = Math.max(GPU.minDur, (durMs || 1000) / 1000);
    const sat = 1 - Math.exp(-Math.pow(tok / 4400, 0.7)); queue.push({ kind: kind === 'R' ? 0 : 1, birth: now, n, left: n, acc: 0, rate: n / dur, id: ++seq, amp: RG.amp * Math.pow(sat, 0.7), ring: -1e9, drive: K.dep * sat * (0.4 / dur) * (kind === 'R' ? 1 : 0.85) }); ledger.push({ birth: now, tok }); if (ledger.length > 1500) compactLedger(); return { compacted: false, id: seq };
  }
  const lastSpawn = { n: 0, T: [0, 0, 0] };
  function injectFrame(dt) {   // up to injMax queued particles as a contiguous slot range [head, head + count) taken by the first substep. Each is fired from the live tip.
    let count = 0, R = REST * Rs, vIn; const nT = tipDir(), vT = tipV, sp = Math.hypot(...vT);
    let tT = sp > 1e-3 ? unit(vT) : unit([nT[1] * axisT[2] - nT[2] * axisT[1], nT[2] * axisT[0] - nT[0] * axisT[2], nT[0] * axisT[1] - nT[1] * axisT[0]]);
    tT = unit(tT.map((x, i) => x - nT[i] * (tT[0] * nT[0] + tT[1] * nT[1] + tT[2] * nT[2])));   // travel direction along the surface at the tip
    // the tip's own velocity is inherited, but only its SURFACE-parallel part up to tangCap: a fountain must enter the ball, not skim off it when the arms are fast
    { const vn = vT[0] * nT[0] + vT[1] * nT[1] + vT[2] * nT[2]; let tx = vT[0] - vn * nT[0], ty = vT[1] - vn * nT[1], tz = vT[2] - vn * nT[2]; const tl = Math.hypot(tx, ty, tz), cap = GPU.tangCap * RU; if (tl > cap) { tx *= cap / tl; ty *= cap / tl; tz *= cap / tl; } vIn = [tx + vn * nT[0] * 0, ty, tz]; vIn = [tx, ty, tz]; }
    const e1 = unit(Math.abs(nT[1]) < 0.9 ? [-nT[2], 0, nT[0]] : [0, nT[2], -nT[1]]), e2 = [nT[1] * e1[2] - nT[2] * e1[1], nT[2] * e1[0] - nT[0] * e1[2], nT[0] * e1[1] - nT[1] * e1[0]];
    for (let qi = 0; qi < queue.length && count < GPU.injMax;) { const q = queue[qi]; q.acc += q.rate * dt; let take = Math.min(q.left, Math.floor(q.acc), GPU.injMax - count); if (dt <= 0) take = 0; q.acc -= take;
      if (take > 0 && now - q.ring >= (q.ring < -1e8 ? 0 : RG.again)) { pulses.push({ d: nT.slice(), t0: now, A: q.amp * (q.ring < -1e8 ? 1 : 0.6), kind: q.kind }); q.ring = now; q.pd = nT.slice(); q.pt = now; }
      for (let k = 0; k < take; k++) { const o = 4 * (count + k), dsc = (q.kind === 0 ? GPU.readDisc : GPU.writeDisc) * R, g1 = gauss() * dsc, g2 = gauss() * dsc, T0 = tip;
        let px, py, pz, vx, vy, vz;
        if (q.kind === 0) { const off = GPU.readOff * R; px = T0[0] + nT[0] * off; py = T0[1] + nT[1] * off; pz = T0[2] + nT[2] * off; vx = vIn[0] - nT[0] * K.v0in; vy = vIn[1] - nT[1] * K.v0in; vz = vIn[2] - nT[2] * K.v0in; }
        else { px = T0[0]; py = T0[1]; pz = T0[2]; const vk = 0.75 * K.v0tan, vn = 0.5 * K.v0in; vx = vIn[0] + tT[0] * vk - nT[0] * vn; vy = vIn[1] + tT[1] * vk - nT[1] * vn; vz = vIn[2] + tT[2] * vk - nT[2] * vn; }   // a write is a jet along the tip's motion that also dives into the ball, so it never leaves the shell
        if (q.pd && RG.onRing > 0) {   // deposits are born on the crest front of their own pulse: the ring carries them, so they spread along it instead of piling up at the tip
          const d0 = q.pd, ph = Math.max(0, Math.min(2.6, RG.c * (now - q.pt) + 0.1 * gauss())), ps = 2 * Math.PI * rand(), f1 = unit(Math.abs(d0[1]) < 0.9 ? [-d0[2], 0, d0[0]] : [0, d0[2], -d0[1]]), f2 = [d0[1] * f1[2] - d0[2] * f1[1], d0[2] * f1[0] - d0[0] * f1[2], d0[0] * f1[1] - d0[1] * f1[0]], tl = Math.hypot(...T0), cp = Math.cos(ph), sp2 = Math.sin(ph);
          const ln = [0, 1, 2].map((i) => cp * d0[i] + sp2 * (Math.cos(ps) * f1[i] + Math.sin(ps) * f2[i])), ot = [0, 1, 2].map((i) => -sp2 * d0[i] + cp * (Math.cos(ps) * f1[i] + Math.sin(ps) * f2[i]));   // ln = point on the ring, ot = outward (away from the origin) tangent there
          px = ln[0] * tl; py = ln[1] * tl; pz = ln[2] * tl; const vk2 = q.kind === 0 ? 0.0 : 0.75 * K.v0tan, vn2 = q.kind === 0 ? K.v0in : 0.5 * K.v0in; vx = ot[0] * vk2 - ln[0] * vn2; vy = ot[1] * vk2 - ln[1] * vn2; vz = ot[2] * vk2 - ln[2] * vn2; }
        px += e1[0] * g1 + e2[0] * g2; py += e1[1] * g1 + e2[1] * g2; pz += e1[2] * g1 + e2[2] * g2; { const pl = Math.hypot(px, py, pz), lim = 1.08 * R; if (pl > lim) { px *= lim / pl; py *= lim / pl; pz *= lim / pl; } }
        injPd[o] = px; injPd[o + 1] = py; injPd[o + 2] = pz; injPd[o + 3] = now; injVd[o] = vx; injVd[o + 1] = vy; injVd[o + 2] = vz; injVd[o + 3] = q.kind; }
      count += take; q.left -= take; if (q.left <= 0) queue.splice(qi, 1); else qi++; }
    if (count) for (const [t, dd] of [[injP, injPd], [injV, injVd]]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, IH, gl.RGBA, gl.FLOAT, dd); }
    const start = head; head = (head + count) % CAP; live = Math.min(CAP, live + count); lastSpawn.n = count; lastSpawn.T = tip.slice(); return { start, count };
  }
  const band = [0, 0, 0], evs = [], omL = [0, 0, 0];   // token-rate EMA per layer (crust, mantle, core) and the swirl rate it gives
  const pdrv = [];   // per-arm wave drivers from the chain (paddle forcing)
  function setDriver(pts) {
    if (!(pts && pts.length)) return; const q = pts[pts.length - 1].p; tip = [q[0], q[1], q[2]]; tipV = pts.tipV ? pts.tipV.slice() : [0, 0, 0]; drv.omega = pts.omega || 0; drv.tipOmega = pts.tipOmega || 0;
    pdrv.length = 0; pad.info.length = 0; const PD = GPU.pad, Sx = pts.S || axisT, J = pts.J; let Lm = 0; for (const a of pts) Lm += a.len; Lm = Lm / pts.length || 1;
    for (let i = 0; i < 6; i++) { const a = pts[i]; if (!a) { pad.p[4 * i + 1] = 0; continue; } const layer = i < 2 ? 2 : i < 4 ? 1 : 0;   // wave/paddle layer 0 crust, 1 mantle, 2 core
      let nx = 0, ny = 0, nz = 1, w = 0; if (J && J[i] && J[i].qu) { const u = J[i].qu, v = J[i].qv, c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const e1 = pts.e1, e2 = pts.e2; nx = c[0] * e1[0] + c[1] * e2[0] + c[2] * Sx[0]; ny = c[0] * e1[1] + c[1] * e2[1] + c[2] * Sx[1]; nz = c[0] * e1[2] + c[1] * e2[2] + c[2] * Sx[2]; w = J[i].w || 0; }
      const Om = omL[layer] * PD.armShare[i % 2] / 1.3, mu = K.muK * Math.min(1.5, Math.max(0.5, a.len / Lm)), nl = Math.hypot(nx, ny, nz) || 1;
      pad.n.set([nx / nl, ny / nl, nz / nl], 3 * i); pad.p.set([Om, mu, layer, 0], 4 * i); pdrv.push({ l: layer, d: unit(a.p), s: K.kPad * Math.abs(Om) * a.len }); pad.info.push({ i, layer, w, omega: Om, mu, n: [nx / nl, ny / nl, nz / nl] }); }
  }
  const bind = (u, t, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u, k); };
  function gridPasses(h) {
    const R = REST * Rs, B = GPU.boxK * R, hc = 2 * B / GN, rho0 = Math.max(1e-3, live / (4 / 3 * Math.PI * R ** 3 / hc ** 3)), n = Math.min(CAP, live);
    gl.viewport(0, 0, AW, AH); gl.bindFramebuffer(gl.FRAMEBUFFER, fA); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(pS); bind(US.uPos, posT[cur], 0); bind(US.uVel, velT[cur], 1);
    gl.uniform1i(US.uW, W); gl.uniform1i(US.uN, n); gl.uniform1i(US.uG, GN); gl.uniform1i(US.uSX, SX); gl.uniform1f(US.uB, B); gl.uniform2f(US.uAtl, AW, AH);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, n); gl.disable(gl.BLEND);
    gl.useProgram(pB); gl.uniform1i(UB.uG, GN); gl.uniform1i(UB.uSX, SX);
    const bl = (srcT, dstF, ax) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dstF); bind(UB.uSrc, srcT, 0); gl.uniform3i(UB.uAx, ax[0], ax[1], ax[2]); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    bl(gA, fB, [1, 0, 0]); bl(gB, fA, [0, 1, 0]); bl(gA, fB, [0, 0, 1]);   // the blurred counts end in gB
    gl.useProgram(pV); gl.bindFramebuffer(gl.FRAMEBUFFER, fD[1 - refCur]); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]); bind(UV.uSrc, gB, 0); bind(UV.uRef, gRef[refCur], 1);
    gl.uniform1i(UV.uG, GN); gl.uniform1i(UV.uSX, SX); gl.uniform1i(UV.uInit, refInit); gl.uniform1f(UV.uB, B); gl.uniform1f(UV.uRho0, rho0); gl.uniform1f(UV.uC2, K.c * K.c); gl.uniform1f(UV.uARef, 1 - Math.exp(-h / K.tauRef)); gl.uniform1f(UV.uSat, K.satD);
    gl.drawArrays(gl.TRIANGLES, 0, 3); refCur = 1 - refCur; refInit = 0; return B;
  }
  function substep(h, inj, tEnd) {
    let B = 1; if (useGrid) B = gridPasses(h);
    gl.useProgram(pU); const src = cur, dst = 1 - cur; gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[dst]); gl.viewport(0, 0, W, H);
    bind(UU.uPos, posT[src], 0); bind(UU.uVel, velT[src], 1); bind(UU.uInjP, injP, 2); bind(UU.uInjV, injV, 3); bind(UU.uLut, lutT, 4); bind(UU.uGF, gF, 5); bind(UU.uGU, gU, 6);
    gl.uniform1i(UU.uUseGrid, useGrid); gl.uniform1i(UU.uG, GN); gl.uniform1i(UU.uSX, SX); gl.uniform1f(UU.uB, B); gl.uniform1f(UU.uNu, K.nu); gl.uniform1f(UU.uAmax, K.aMax);
    gl.uniform1i(UU.uW, W); gl.uniform1i(UU.uCap, CAP); gl.uniform1i(UU.uInjStart, inj.start); gl.uniform1i(UU.uInjCount, inj.count); gl.uniform1f(UU.uT, tEnd); gl.uniform1f(UU.uDt, h); gl.uniform1f(UU.uR, REST * Rs);
    gl.uniform1f(UU.uG0, K.g0); gl.uniform1f(UU.uKr, K.kRank); gl.uniform1f(UU.uKw, K.kWall); gl.uniform1f(UU.uWallR, GPU.wallR); gl.uniform1f(UU.uGam, K.gamma); gl.uniform1f(UU.uGamMed, useGrid ? K.gammaMed : 5); gl.uniform1f(UU.uVmax, GPU.vmax);
    bind(UU.uWH, wH, 7); bind(UU.uWA, wA, 8); bind(UU.uWT, wT, 9); gl.uniform3fv(UU.uAN, pad.n); gl.uniform4fv(UU.uAP, pad.p); gl.uniform1f(UU.uTau1, GPU.tau1); gl.uniform1f(UU.uTau2, GPU.tau2); gl.uniform1f(UU.uHk, K.hk); gl.uniform1f(UU.uPk, K.pushK); gl.uniform1f(UU.uSig, GPU.pad.sigma);
    gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3); cur = dst; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function stepBands(dt) {
    const PD = GPU.pad; let rate = 0; for (let i = evs.length - 1; i >= 0; i--) { if (evs[i].t1 < now) evs.splice(i, 1); else if (evs[i].t0 <= now) rate += evs[i].rate; }
    for (let l = 0; l < 3; l++) { band[l] += (rate - band[l]) * (1 - Math.exp(-dt / PD.tau[l])); const raw = PD.om[l] * PD.gain[l] * (PD.base + (1 - PD.base) * (1 - Math.exp(-band[l] / PD.wref[l]))); omL[l] = PD.cap * Math.tanh(raw / PD.cap); }
  }
  function stepWaves(dt) {
    const dr = [[], [], []]; for (const d of pdrv) dr[d.l].push({ d: d.d, s: d.s });
    const ns = Math.max(1, Math.ceil(dt / (1 / 60) - 1e-9)); for (let l = 1; l < 3; l++) for (let k = 0; k < ns; k++) stepField(fields[l], dt / ns, dr[l]); uploadWaves();
  }
  function stepSim(dt) {
    const t0 = performance.now(); { const tgt = unit(subjDir || axis), k = 1 - Math.exp(-dt / GPU.precessTau); axisT = unit(axisT.map((x, i) => x + (tgt[i] - x) * k)); }
    ledgerLut(); Rs += (Rscale - Rs) * (1 - Math.exp(-dt / 1.0)); stepBands(dt); stepWaves(dt);
    const t1 = now + dt, inj = injectFrame(dt), ns = Math.max(1, Math.min(GPU.maxSub, Math.ceil(dt / hMax - 1e-9))), h = dt / ns;
    for (let s = 0; s < ns; s++) substep(h, s === 0 ? inj : { start: 0, count: 0 }, now + (s + 1) * h);
    now = t1; nSteps++; gms += performance.now() - t0;
  }
  function step(dt, speed = 1) { dt = Math.min(0.05, dt) * speed; stepSim(dt); return 1; }
  function render(v) {
    const dpr = v.dpr, M = v.M, cw = canvas.width, ch = canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cw, ch); gl.clearColor(Pv.bg[0], Pv.bg[1], Pv.bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(pD);
    bind(UD.uPos, posT[cur], 0); bind(UD.uVel, velT[cur], 1);
    const mm = [M[0][0], M[1][0], M[2][0], M[0][1], M[1][1], M[2][1], M[0][2], M[1][2], M[2][2]], Rpx = v.Rpx * dpr, cam = Pv.camD;
    gl.uniform1i(UD.uW, W); gl.uniform1i(UD.uN, Math.min(CAP, live)); gl.uniformMatrix3fv(UD.uM, false, new Float32Array(mm)); gl.uniform1f(UD.uCam, cam); gl.uniform1f(UD.uRpx, Rpx); gl.uniform1f(UD.uSize, Pv.size); gl.uniform1f(UD.uDpr, dpr);
    gl.uniform1f(UD.uK, Pv.kView); gl.uniform1f(UD.uA, Pv.alpha); gl.uniform1f(UD.uRest, Pv.rest); gl.uniform1f(UD.uT, now); gl.uniform1f(UD.uRef, REST * Rs * 1.1); gl.uniform1f(UD.uCut, CUT); gl.uniform1f(UD.uSlice, QS.get('slice') === '1' ? 1 : 0); bind(UD.uWH, wH, 2); gl.uniform1f(UD.uT1, GPU.tau1); gl.uniform1f(UD.uT2, GPU.tau2);
    gl.uniform2f(UD.uC, cw / 2, ch / 2); gl.uniform2f(UD.uVp, cw, ch); gl.uniform3fv(UD.uCr, Pv.rc); gl.uniform3fv(UD.uCw, Pv.wc); gl.uniform3fv(UD.uBg, Pv.bg);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (!QS.has('nostreak')) { gl.useProgram(pSt); bind(USt.uPos, posT[cur], 0); bind(USt.uVel, velT[cur], 1); gl.uniform1i(USt.uW, W); gl.uniform1i(USt.uN, Math.min(CAP, live)); gl.uniformMatrix3fv(USt.uM, false, new Float32Array(mm)); gl.uniform1f(USt.uCam, cam); gl.uniform1f(USt.uRpx, Rpx); gl.uniform1f(USt.uSt, GPU.pad.streakT); gl.uniform1f(USt.uA, Pv.alpha); gl.uniform1f(USt.uRest, Pv.rest); gl.uniform1f(USt.uRef, REST * Rs * 1.1); gl.uniform1f(USt.uK, Pv.kView); gl.uniform1f(USt.uCut, CUT); gl.uniform1f(USt.uSlice, 1);
      gl.uniform2f(USt.uC, cw / 2, ch / 2); gl.uniform2f(USt.uVp, cw, ch); gl.uniform3fv(USt.uCr, Pv.rc); gl.uniform3fv(USt.uCw, Pv.wc); gl.uniform3fv(USt.uBg, Pv.bg); gl.drawArrays(gl.LINES, 0, 2 * Math.min(CAP, live)); gl.useProgram(pD); }
    gl.drawArrays(gl.POINTS, 0, Math.min(CAP, live)); gl.disable(gl.BLEND);
    globalThis.__glSent = { rotW: mm, cam, Rpx, cx: cw / 2, cy: ch / 2, n: live };
    geom.S = Math.round(2 * v.Rpx * dpr); geom.cx = cw / 2 / dpr; geom.cy = ch / 2 / dpr; geom.Rpx = v.Rpx; geom.cam = cam; geom.ct = 1; geom.n = live; return geom;
  }
  function set(P) { Pv.size = P.size ?? Pv.size; Pv.alpha = P.showSand ? (P.alpha ?? 1) : 0; Pv.rest = P.rest ?? 1; Pv.kView = P.kView ?? 0.8; if (P.bg) Pv.bg = hex3(P.bg); if (P.readColor) Pv.rc = hex3(P.readColor); if (P.writeColor) Pv.wc = hex3(P.writeColor); Pv.camD = P.camD ?? Pv.camD; Pv.asleep = !!P.asleep; if (P.reach !== undefined) Pv.reach = P.reach; }
  function setTraffic(t, hard) { if (hard || !T.init) { T.init = 1; fillBase(t.NR, t.NW); return true; } return false; }
  function reset() { now = 0; rng = GPU.seed >>> 0; seq = 0; axisT = unit(axis); fillBase(T.NR, T.NW); }
  const info = () => ({ grains: live, dots: live, tokens: T.NR + T.NW, ratio, mode, reduced: false, gpu: true, layers: { ...layerFrac }, scale: Rs, omega: drv.omega, tip: tip.slice(), axis: axisT.slice(), spawn: 'tip', maxDots, readRate: 0, writeRate: 0, seg: mode, t: now, grainMs: nSteps ? gms / nSteps : 0, PT: 'gpu', cap: CAP, ctxDots: [0, 0], actDots: [0, 0], settled: 0, queued: queue.reduce((a, q) => a + q.left, 0), lastSpawn: { n: lastSpawn.n } });
  return {
    gpu: true, reduced: false, fluid: true, geom, setDriver, setAxis: (a) => { axis = a; if (!axisSet) { axisT = unit(a); axisSet = true; } }, setTraffic, set, reset, step, render, addCall, setSurface() {},
    setContextTokens(nR, nW) { const N = T.NR + T.NW, M2 = nR + nW; if (!T.init || Math.abs(M2 - N) / Math.max(1, N) > 0.03) { T.init = 1; fillBase(nR, nW); } },
    edgeAt, layerFrac: () => ({ ...layerFrac }), layerTok: () => ({ ...layerTok, ref: tokRef.v }), get scale() { return Rs; }, get axis() { return axisT.slice(); }, get chainOmega() { return { swirl: drv.omega, tip: drv.tipOmega, crest: 0 }; }, get theta() { return 0; }, get mode() { return mode; }, get tokens() { return T.NR + T.NW; }, stats: info, knobs: K,
    packetState() { return []; }, setCut(v) { CUT = v ? 1 : 0; }, paddles() { return pad.info.map((q) => ({ ...q })); }, armOmegas() { const PD = GPU.pad; return [2, 2, 1, 1, 0, 0].map((l, i) => omL[l] * PD.armShare[i % 2] / 1.3); }, bandState() { return { rate: evs.reduce((a, e) => a + (e.t0 <= now ? e.rate : 0), 0), band: band.slice(), om: omL.slice(), end: evs.reduce((a, e) => Math.max(a, e.t1), 0) }; }, pulses: () => pulses.map((p) => ({ d: p.d.slice(), t0: p.t0, A: p.A, kind: p.kind })), ringAt: (d) => ringAt(d[0], d[1], d[2]), ringC: RG.c, waveState() { return fields.map((F) => ({ peak: F.peak, energy: F.energy })); }, fieldAt: (l, d) => (l === 0 ? ringAt(d[0], d[1], d[2]) : fieldAt(fields[l], d[0], d[1], d[2])), skip(sec) { now += sec; },
    readDots() { const rows = Math.max(1, Math.ceil(Math.min(CAP, live) / W)); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[cur]); const p = new Float32Array(4 * W * rows), v = new Float32Array(4 * W * rows); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, W, rows, gl.RGBA, gl.FLOAT, p); gl.readBuffer(gl.COLOR_ATTACHMENT1); gl.readPixels(0, 0, W, rows, gl.RGBA, gl.FLOAT, v); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { p, v, n: Math.min(CAP, live) }; },
    dispose() { const l = gl.getExtension('WEBGL_lose_context'); l && l.loseContext(); },
  };
}
