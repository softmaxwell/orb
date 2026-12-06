// lab11/orb-node.mjs: run the REAL fluid-gpu.js orb (createGLOrb) in Node on a MOCK WebGL2 context: every gl.* call is a no-op, so the orb's CPU simulation (bands, swirl, surface, ring bank, dye, states)
// steps for real while the GPU textures (the dots) do nothing. Used by the exact-seek tests (timeline-snap.test.mjs). The mock never feeds data back, so it cannot change the CPU state.
export function installMock(search = '?v2=1&sync=1') {
  const gl = new Proxy({}, { get(t, k) { if (k in t) return t[k]; if (typeof k !== 'string') return undefined; let v; if (/^[A-Z0-9_]+$/.test(k)) v = 1; else if (k === 'getShaderParameter' || k === 'getProgramParameter') v = () => true; else if (k === 'getExtension') v = () => ({}); else if (k === 'getUniformLocation') v = () => ({}); else if (/^get.*Info/.test(k)) v = () => ''; else if (/^(create|fence)/.test(k)) v = () => ({}); else v = () => undefined; t[k] = v; return v; }, set(t, k, v) { t[k] = v; return true; } });   // each answer is cached on first use: the mock must be cheap (a precompute steps millions of times)
  const canvas = { width: 800, height: 800, style: {}, parentElement: null, addEventListener() {}, getContext: () => gl, getBoundingClientRect: () => ({ width: 800, height: 800 }) };
  globalThis.location = { search }; globalThis.window = globalThis; globalThis.document = { createElement: () => ({ style: {}, getContext: () => gl, addEventListener() {} }), addEventListener() {} }; globalThis.devicePixelRatio = 1;
  return { gl, canvas };
}

// ---- the page's frame (dash.js update(dt), unpaused, replay on) on the mocked orb: the timeline's engine + orb + chain frame + player, stepped in fixed 1/60 s steps like the sync path's fast-forward.
//  const R = await makeRig(calls); R.begin(0); R.run(t) = a straight replay; R.snap() / R.restore(s) = the page-level checkpoint (timeline-ff.js pageSnapshot / pageRestore); R.view() = the observable state the audit compares.
import { deepClone } from './snapshot.js';
import fs from 'fs';
export const PAGE = JSON.parse(fs.readFileSync(new URL('./ck-page.json', import.meta.url), 'utf8'));   // the orb page's own configuration as the timeline embed runs it (workbench/proof-timeline/capture-page.mjs): P (dash.js DEFS), the effective ?query
export const pageSearch = (name = 'cc_04') => PAGE.search.replace(/replay=[^&]*/, 'replay=' + name);   // the ladder (work / game) is chosen from the replay name
export async function makeRig(calls, search = null, name = null) {
  search = search || pageSearch(name || 'cc_04');
  const RP = await import('./replay.js');   // imported BEFORE the mock location exists: replay.js reads ?replay at load and would start its page branch under a mock that names a replay
  const { canvas } = installMock(search), P = PAGE.P;
  const W = await import('./waves.js'), G = await import('./fluid-gpu.js'), C3 = await import('./chain3d.js'), F = await import('./timeline-ff.js'), D = await import('./dots.js'), V = await import('./v2.js');
  if (V.v2Query(search).get('truth') === '1') W.setTruth(true);   // dash.js: ?truth=1 (the page's v2 default)
  const E = new W.WaveEngine(); if (V.v2Query(search).get('truth') === '1') E.p.omegaIdle = 0; E.setLadder(W.ladderOf(search).tau); E.histFreeze = true; E.evSpeed = 1; const basis = {};
  const { ledgerOf } = await import('./debugstate.js'); ledgerOf(E);   // the page's engine has its debug ledger from the start (a precomputed checkpoint restored into a fresh rig must find it)
  const trafficOf = () => ({ pattern: P.pattern, readRate: Math.min(400, P.readRate / 12.5), writeRate: Math.min(400, P.writeRate / 12.5), period: P.period, NR: P.NR, NW: P.NW });
  const orb = G.createGLOrb(canvas, { fmode: 'f32' });   // the mock GL is the full-float path the checkpoints have always simulated (gpuMode's framebuffer probe can't run on it) orb.setTraffic(trafficOf(), true); orb.set(P); orb.reset();   // dash.js buildOrb()
  globalThis.__dash = { E, get basis() { return basis; } };   // dash.js assigns window.__dash at the END of the module, AFTER buildOrb(): the state driver's source() is null at creation, so its first tick() resets the machine (fills lring ...). Set before the orb exists, the machine was never initialised.
  const SP = F.createPlayer({ calls, buildPlan: (c, f) => RP.buildPlan(c, false, { from: f, len: 1e9 }, Infinity), emit: (p, at, callAt) => { const e = E.push(p.k, at, p.tok, p.dur); if (e) { orb.addCall(e.kind, e.tok, e.dur * 1000); e.agent = RP.syncAgent(p, callAt, RP.NAMES_ON); } } });   // replay.js emit + dash.js OBS.hooks.event: every pushed event feeds the orb's sand (addCall) the moment it is pushed, then carries its agent record
  const ax0 = W.axisOf(P.chainYaw, P.chainPitch); let epiSrc = null, epiOut = null; const epiArm = (a) => { if (!a) return a; if (a !== epiSrc) { epiSrc = a; epiOut = { ...a, phasor: W.EPI.phasor }; } return epiOut; };
  const syncEngine = () => { const p = E.p; p.tokMode = P.tokMode; p.gCore = P.gCore; p.speed = P.wspeed * (P.chainDir === 'reverse' ? -1 : 1); p.coreDepth = P.coreDepth; p.tMantle = P.tMantle; p.tCrust = P.tCrust; p.NR = P.NR; p.NW = P.NW; };   // dash.js syncEngine()
  const update = (dt) => {   // dash.js update(dt) unpaused, replay on, bullet time 1, not editing
    dt *= P.timeScale; E.freeze = false;
    if (orb.epiPush) E.p.epi = epiArm(orb.epiPush.arm); E.extOm = orb.armOmegas ? orb.armOmegas() : null; syncEngine();
    SP.pump(dt, 1, E.t); E.advance(dt);
    orb.setAxis(ax0); E.layerFrac = orb.layerFrac ? orb.layerFrac() : null; E.layerTok = orb.layerTok ? orb.layerTok() : null;
    const ep = orb.epiPush, o = { rest: D.REST, edgeAt: ep && !ep.norm ? undefined : orb.edgeAt, reach: P.reach || 1, tilt: true, scale: orb.scale, ...(ep ? { epi: { cap: ep.cap, gmax: ep.gmax, pole: ep.pole, sat: 1 } } : null) };
    orb.setDriver(C3.chainGeom(E, orb.axis || ax0, basis, o)); orb.step(dt); if (orb.armOmegas && E.extOm) E.syncOm(orb.armOmegas());
  };
  const h = { E, orb, basis, SP };
  const R = { E, orb, SP, basis, F, h, update,
    begin(s0 = 0) { F.hardResetEngine(E); E.histFreeze = true; E.evSpeed = 1; E.events.length = 0; for (const k of Object.keys(basis)) delete basis[k]; orb.reset(); SP.begin(s0); },
    run(t) { for (let n = SP.stepsTo(t); n > 0; n--) update(F.FF_DT); },
    snap() { return F.pageSnapshot(h); }, restore(s) { return F.pageRestore(h, s); },
    // what an audit compares: the whole simulation state (engine, orb CPU state, chain frame) as one tree
    state() { return { E: E.snapshot(), orb: orb.snapshot(), basis: deepClone(Object.fromEntries(Object.entries(basis).filter(([k]) => k !== 'pool'))), sp: SP.snap() }; },
    // the quantities the brief names, read through the orb's own public API
    view() { const ps = orb.physState(), bs = orb.bandState ? orb.bandState() : null, g = orb.stateInfo ? orb.stateInfo() : null; return { t: SP.t, Et: E.t, corePhase: E.corePhase, ps, bs, now: orb.stats ? orb.stats().t : null, armOm: orb.armOmegas ? orb.armOmegas() : null, ring: orb.ringState ? orb.ringState() : null, dye: orb.jade ? orb.jade : null, st: g && g.vec ? g.vec : null }; },
  };
  return R;
}
