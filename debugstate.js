// lab11/debugstate.js: the RENDERER-AGNOSTIC orb.debugState() contract (OVERLAY-SPEC-1201 section 7). No DOM, no GL, no readback.
// The overlay reads ONLY debugState(); a field the page/renderer cannot supply is null (the overlay shows '-'). Nothing is invented.
// Assembly lives here (not in fluid-gpu.js) so a renderer swap (jade liquid) only has to keep the public getters used below (stats, chainOmega, bandState, pulses, shState ...).
import { SignalTracker, callToEvent } from './sessionsig.js'; import { stateRows } from './states.js';
export const CONTRACT_V = 1;
const ARM_BAND = ['core', 'core', 'mantle', 'mantle', 'crust', 'crust'];
const agentDetail = (e) => (e && e.agent ? { tool: e.agent.tool || null, turnKind: e.agent.turnKind || null, tier: null, model: null, goal: null, skill: null, note: null, temper: null } : null);
const num = (x) => (typeof x === 'number' && x === x && Math.abs(x) < 1e12 ? x : null);
const v3 = (a) => { if (!a || typeof a === 'string' || !(a.length >= 3)) return null; const v = [num(a[0]), num(a[1]), num(a[2])]; return v.every((x) => x != null) ? v : null; };   // c2 Codex #4: a vector with ANY invalid component is null as a whole (never a half-filled triple)
const unit3 = (a) => { const v = v3(a); return v && Math.abs(Math.hypot(v[0], v[1], v[2]) - 1) <= 0.02 ? v : null; };   // the axis is a UNIT vector: anything else is not shown
const call = (o, k) => { try { return o && typeof o[k] === 'function' ? o[k]() : null; } catch (e) { return null; } };
const idOf = (() => { const m = new WeakMap(); let n = 0; return (e) => { let i = m.get(e); if (i == null) { i = 'e' + ++n; m.set(e, i); } return i; }; })();

// shState() scans 4608 cells on every call (fluid-gpu.js shState): cache it (default 2 Hz). Installed on the orb OBJECT from outside, so the engine file is untouched.
// orb.shState(true) forces a fresh bake; orb.shStateAgeMs() = age of the cached value.
export function throttleShState(orb, ttl = 500, clock = () => performance.now()) {
  if (!orb || typeof orb.shState !== 'function' || orb.__shRaw) return false;
  const raw = orb.shState; let c, t = -1e9; orb.__shRaw = raw;
  orb.shState = function (force) { const n = clock(); if (force === true || c === undefined || n - t >= ttl) { c = raw.call(orb); t = n; orb.__shCalls = (orb.__shCalls || 0) + 1; } return c; };
  orb.shStateAgeMs = () => clock() - t; return true;
}
export function unthrottleShState(orb) { if (orb && orb.__shRaw) { orb.shState = orb.__shRaw; delete orb.__shRaw; delete orb.shStateAgeMs; } }


// ---- S16f (proof c1, Codex 8): an INDEPENDENT bounded event history. The engine prunes finished events (waves.js step), so minute stats read from E.events were computed on a pruned list. The ledger records every event the engine accepts (E.push is wrapped once, E.reset clears it) in its own bounded array (LEDGER_MAX, trimmed in place: oldest first), so the stats and the session-dynamics tracker see the same events whether or not the overlay is open. Entries keep the event object (agent fields are attached by replay after push, so they are read lazily).
export const LEDGER_MAX = 4096, LEDGER_KEEP = 3072;
export function ledgerOf(E) {
  if (!E || typeof E.push !== 'function') return null; if (E.__ledger) return E.__ledger;   // a stub engine without push() has no ledger: its events array is read as it is
 
  const L = { a: [], seq: 0, add(e) { if (!e || typeof e !== 'object') return; this.a.push({ e, id: idOf(e), kind: e.kind, ta: e.ta, tok: e.tok, dur: e.dur || 0, seq: ++this.seq }); if (this.a.length > LEDGER_MAX) this.a.splice(0, this.a.length - LEDGER_KEEP); }, clear() { this.a.length = 0; } };
  for (const e of E.events || []) L.add(e);
  const push = E.push, reset = E.reset;
  if (typeof push === 'function') E.push = function (...a) { const e = push.apply(this, a); if (e) L.add(e); return e; };
  if (typeof reset === 'function') E.reset = function (...a) { L.clear(); return reset.apply(this, a); };
  Object.defineProperty(E, '__ledger', { value: L, enumerable: false }); return L;
}

// frame-time ring: p50 / p95 / max of the last N frame deltas (ms)
export function frameStats(ring, n) { if (!n) return { p50: null, p95: null, max: null }; const a = Array.from(ring.subarray(0, n)).sort((x, y) => x - y); return { p50: a[(n * 0.5) | 0], p95: a[Math.min(n - 1, (n * 0.95) | 0)], max: a[n - 1] }; }

// proof-1202 c3 Codex #8: tipV is a VECTOR (chain3d pts.tipV, orb.epiState().tipV): its speed is the magnitude; a scalar passes through; anything else is null
const speedOf = (v) => (Array.isArray(v) || ArrayBuffer.isView(v) ? (v.length && Array.prototype.every.call(v, (x) => typeof x === 'number' && x === x) ? num(Math.hypot(...v)) : null) : v != null ? num(v) : null);
// proof-1202 c3 Codex #6: context is MEASURED only when the trace records it: the latest started event's agent.prefill (the call's input tokens); otherwise it is the page's PRESET (st.tokens) and says so (source 'preset')
// proof-1202 c6 #5: the SAME ledger as the HUD (hud.js hudModel): the latest-STARTED event carrying a prefill, read from the ledger (entries { ta, e } or plain events), never from the pruned engine list
export const EST_TEXT = 'estimated call timing · modeled read/write phases';
const ctxOf = (st, evs, t) => { let best = null; for (const x of evs) { const a = x && (x.agent || (x.e && x.e.agent)); if (x && x.ta <= t && a && a.prefill > 0 && (!best || x.ta >= best.ta)) best = { ta: x.ta, p: a.prefill }; } return best ? { tokens: num(best.p), source: 'measured' } : { tokens: num(st.tokens), source: 'preset' }; };
// src = { orb, E, P, fps, simMs, paused, frames:{p50,p95,max}, overlayMs, dtClamps, tracker, tier, flags }
export function assemble(src, out = {}) {
  const { orb, E } = src, st = call(orb, 'stats') || {}, t = E ? E.t : st.t != null ? st.t : null;
  out.v = CONTRACT_V; out.t = num(t); out.wall = src.wall != null ? src.wall : null; /* never the real clock (replay privacy): shifted replay time or null */ out.paused = !!src.paused;
  const sh = src.tier >= 1 ? call(orb, 'shState') : null, ep = call(orb, 'epiState'), bs = call(orb, 'bandState'), pulses = call(orb, 'pulses') || [], co = orb && orb.chainOmega || null, am = call(orb, 'armOmegas'), lt = call(orb, 'layerTok'), lf = st.layers || call(orb, 'layerFrac');
  out.renderer = { kind: rendererKind(orb, src.flags), version: null, flags: src.flags || null, jade: orb && orb.jade ? { hue: orb.jade.hue, dots: num(orb.jade.dots) } : null };
  // ---- agent (the page's own engine events; the dash page has NO live feed, so source = demo and queue/feed age are null)
  const evs = E && E.events ? E.events : [], live = [], recent = [];
  for (let i = evs.length - 1; i >= 0 && recent.length < (src.recentN || 8); i--) { const e = evs[i]; recent.push({ id: idOf(e), kind: e.kind, tokens: e.tok, label: e.agent ? e.agent.tool || null : null, ageS: num(t - e.ta) }); }
  for (let i = evs.length - 1; i >= 0 && i > evs.length - 40; i--) { const e = evs[i]; if (t >= e.ta && t < e.ta + (e.dur || 0)) live.push(e); }   // proof-1202 c3 Codex #8: the EXACT active interval [ta, ta + dur): a finished event is never listed as live (it used to linger 0.5 s)
  const nw = live[0] || null, led = ledgerOf(E), la = led ? led.a : evs;   // the minute stats read the ledger (not the pruned engine list)
  // proof-1202 c2 Codex #4: THROUGHPUT integrates each event over its DURATION: an event delivers tok / dur tokens per second while it plays, so the tokens inside the window [t - s, t] are tok x (overlap of [ta, ta + dur] with the window) / dur (an event with no duration lands at ta). Not the whole size at its start time.
  const win = (s) => { let n = 0; for (let i = la.length - 1; i >= 0; i--) { const e = la[i], du = e.dur || 0; if (!(e.ta <= t)) continue; if (du > 0) { const o = Math.min(t, e.ta + du) - Math.max(t - s, e.ta); if (o > 0) n += e.tok * o / du; } else if (t - e.ta <= s) n += e.tok; } return n / s; };
  const epm = (() => { let n = 0; for (let i = la.length - 1; i >= 0; i--) { const e = la[i]; if (t - e.ta <= 60 && t >= e.ta) n++; } return n; })();
  const rs = readShareOf(la, t);
  const band = (k) => ({ tok: lt ? num(lt[k]) : null, frac: lf ? num(lf[k]) : null });
  // c2 Codex #5: the exact contributors per cause row (null where no exact link exists: the cause table then labels the row heuristic)
  const drv = (list) => (list && list.length ? list.slice(0, 3).map((o) => ({ id: idOf(o.e), kind: o.e.kind, tokens: o.e.tok, ageS: num(t - o.e.ta), share: num(o.share) })) : null);
  out._contrib = (() => { try {
    const swirl = (() => { let s = 0; const a = []; for (const e of evs) { if (e.kind === 'R' || !(t >= e.ta && t < e.ta + (e.dur || 0))) continue; const r = e.tok / Math.max(1e-6, e.dur || 0); a.push({ e, c: r }); s += r; } a.forEach((o) => { o.share = s > 0 ? o.c / s : 0; }); return a.sort((x, y) => y.c - x.c); })();   // the band injection (bandStep: rateOf W / T; reads inject nothing): the events PLAYING now, by their token rate
    const push = E && typeof E.epiContrib === 'function' ? E.epiContrib(t, 'crust') : null;
    return { swirl: drv(swirl), push: drv(push) }; } catch (e) { return null; } })();
  out.agent = E ? {
    actionSized: !!(src.replay && src.replay.actionSized),
    source: src.replay ? `replay: ${src.replay.name}${src.replay.win ? " · " + src.replay.win : ""} (${src.replay.actionSized ? 'Minecraft session, action-sized (no LLM sizes); ' : src.replay.est ? EST_TEXT + '; ' : ''}real session, timestamps shifted${src.replay.cycle ? `; loop ${src.replay.cycle}` : ''}${src.replay.idle && src.replay.idle.skipped ? '; starts at first activity' : ''}${src.replay.idle ? `; idle gaps > ${src.replay.idle.cap} s compressed: ${src.replay.idle.n} gap${src.replay.idle.n === 1 ? '' : 's'}, ${Math.round(src.replay.idle.savedS)} s removed` : ''})` : 'demo', status: src.replay ? 'replay' : 'demo', feedAgeS: null, pollS: null, err: null,
    now: nw ? { id: idOf(nw), kind: nw.kind, tokens: nw.tok, label: nw.agent ? nw.agent.tool || null : null, subj: null, ageS: num(t - nw.ta), durS: num(nw.dur), progress: nw.dur ? num(Math.min(1, (t - nw.ta) / nw.dur)) : 1, alive: null } : null,
    queue: (() => { let n = 0, nx = null; for (const e of evs) if (e.ta > t) { n++; nx = nx == null ? e.ta - t : Math.min(nx, e.ta - t); } return { n, nextInS: num(nx) }; })(), recent,   /* c2 Codex #4: EVENTS scheduled but not yet started (ta > t); st.queued counts dot PARTICLES and is reported as perf.dots.queued only */
    rate: { tokPerS1: num(win(1)), tokPerS10: num(win(10)), eventsPerMin: epm, readShare: rs, tintShare: (() => { const j = orb && orb.jade, tn = j && j.tint; if (!tn || !(typeof tn.r === 'number' && typeof tn.w === 'number')) return null; const tot = tn.r + tn.w; return { share: num(tot > 1e-6 ? tn.r / tot : 0.5), tau: num(j.tau), mass: num(tot) }; })() },   // final #8: the renderer's own colour state (jade tint: exp-decayed R and W token sums), exactly what the shader receives
   
    ctx: (() => {   // proof-1202 final #5: under a replay the context is ONLY the measured prefill of the latest started call (never the renderer's physical ledger, which books each event's tokens and accumulates across loops); layers = that measured size split by the layer fractions
      const c = ctxOf(st, la, t), rp = !!src.replay; if (rp && c.source !== 'measured') { c.tokens = null; c.source = 'none'; }
      const layers = rp && c.tokens != null && lf ? { crust: { tok: num(c.tokens * lf.crust), frac: num(lf.crust) }, mantle: { tok: num(c.tokens * lf.mantle), frac: num(lf.mantle) }, core: { tok: num(c.tokens * lf.core), frac: num(lf.core) } } : rp ? { crust: { tok: null, frac: null }, mantle: { tok: null, frac: null }, core: { tok: null, frac: null } } : { crust: band('crust'), mantle: band('mantle'), core: band('core') };
      return { ...c, readShare: rs, layers }; })(),
    detail: agentDetail(nw || (evs.length ? evs[evs.length - 1] : null)),   // tool / turnKind from the optional event.agent (feeds.js passthrough, replayed traces); tier / model / goal stay null: no feed carries them
    signals: src.tracker ? src.tracker.cur : null, sigHist: src.tracker ? src.tracker.hist : null,
  } : null;
  out.state = stateOf(call(orb, 'stateInfo'));   // s43 working states: the orb's own state vector and the facts behind it (all null when the renderer has no states)
  // ---- chain
  // chain.arms: with src.geom (the page's chainGeom result, chain3d.js pts.arms) every row is EXACTLY a term of chain.omega: omega = sum(len * w) / sum(len), len in chain units (the joint length before the epipush stretch), w = the arm's rate ABOUT THE SWIRL AXIS (wArm cos tilt; wArm = its own rate, the engine's w). Without it (no geom) len stays null and w is the orb's armOmegas (a frame older than the engine's).
  const ga = src.geom && src.geom.arms && src.geom.arms.length >= 6 ? src.geom.arms : null, armRho = (i) => { try { const T = E && E.terms ? E.terms() : null; return T && T[i] ? num(T[i].rho) : null; } catch (e) { return null; } };
  const arms = ga ? ga.slice(0, 6).map((g) => ({ i: g.i, band: ARM_BAND[g.i], k: num(g.k), len: num(g.len), w: num(g.w), wAct: num(g.wAct), wArm: num(g.wArm), rho: armRho(g.i), tiltDeg: num(g.tiltDeg), eventScale: num(g.m), mem: E && E.memName ? E.memName(g.i) : null, p: null, v: null }))
    : am ? am.slice(0, 6).map((w, i) => ({ i, band: ARM_BAND[i], k: null, len: null, w: num(w), wAct: null, wArm: null, rho: null, tiltDeg: null, eventScale: null, p: null, v: null })) : null;
  const omArms = ga ? (() => { let wl = 0, ls = 0; for (const g of ga) { wl += g.len * g.w; ls += g.len; } return ls > 1e-9 ? wl / ls : 0; })() : null;
  out.chain = orb ? { axis: unit3(orb.axis || st.axis), axisRate: null, omega: omArms != null ? num(omArms) : co ? num(co.swirl) : num(st.omega), omegaAct: ga ? num(ga.reduce((s, g) => s + g.len * g.wAct, 0) / (ga.reduce((s, g) => s + g.len, 0) || 1)) : null, tipOmega: co ? num(co.tip) : null, tip: v3(st.tip), tipV: speedOf(src.geom && src.geom.tipV != null ? src.geom.tipV : ep && ep.tipV), tipR: ep ? num(ep.tipR) : null, scale: { kd: null, tipL: null, tipL0: null, pole: null, epiM: ep ? num(ep.ratio) : null, rs: num(st.scale) }, arms, links: linksOf(E, ga), ladder: E && E.ladder ? `${E.ladderName || 'custom'} ladder: ${[...E.ladder].map((x) => (Number.isFinite(x) ? (x < 60 ? x + ' s' : x < 3600 ? +(x / 60).toFixed(1) + ' min' : +(x / 3600).toFixed(1) + ' h') : 'session')).join(' · ')}` : null } : null;
  out.bands = bs ? { crust: { tok: lt ? num(lt.crust) : null, omega: bs.om ? num(bs.om[0]) : null, tau: 3 }, mantle: { tok: lt ? num(lt.mantle) : null, omega: bs.om ? num(bs.om[1]) : null, tau: 45 }, core: { tok: lt ? num(lt.core) : null, omega: bs.om ? num(bs.om[2]) : null, tau: 300 }, injectRate: num(bs.rate), end: num(bs.end) } : null;
  // ---- surface (null fields without ?sh=1)
  let top = null, np = 0; for (const p of pulses) { if (t != null && p.t0 <= (st.t != null ? st.t : t)) { np++; const ag = (st.t != null ? st.t : t) - p.t0; if (!top || p.A > top.amp) top = { dir: v3(p.d), amp: num(p.A), ageS: num(ag), kind: p.kind, id: null, t0: p.t0 }; } }
  out.surface = { moving: sh ? !!sh.moving : null, energy: sh ? num(sh.E) : null, aspect: sh ? num(sh.aspect) : null, nan: sh ? num(sh.nan) : null,
    peak: sh ? { max: num(sh.mx), min: num(sh.mn), dir: v3(sh.am), costly: true, ageS: orb.shStateAgeMs ? num(orb.shStateAgeMs() / 1000) : null } : null,
    rings: pulses.length ? { n: np, top, source: 'pulses' } : ringsFromEvents(orb, evs, t, call(orb, 'ringState'), la), law: sh && sh.law ? { L: sh.law.L, GM: sh.law.GM, NU: sh.law.NU, wave: sh.law.wave != null ? sh.law.wave : null, ringShare: null } : null,
    contact: ep ? { x: num(ep.x), vt: num(ep.vt), vr: num(ep.vr), ratio: num(ep.ratio), flat: !!ep.flat, capped: null } : null };
  // ---- events (active) with the exact per-band effect when the page gave us effectsOf
  out.events = live.slice(0, 8).map((e) => ({ id: idOf(e), kind: e.kind, tokens: e.tok, ageS: num(t - e.ta), durS: num(e.dur), alive: null, effects: src.effectsOf ? (() => { try { return src.effectsOf(e).map((f) => ({ band: f.band, ks: f.kText, dAmp: num(f.dAmp), peakS: num(f.peak) })); } catch (x) { return null; } })() : null }));
  // ---- perf
  const fm = src.frames || { p50: null, p95: null, max: null };
  out.perf = { fps: num(src.fps), frameMs: fm, simMsStep: num(src.simMs), grainMsStep: num(st.grainMs), renderMs: null, gpuMs: null, dtClamps: num(src.dtClamps), dots: orb ? { live: num(st.dots), cap: num(st.cap), queued: num(st.queued) } : null, overlayMs: num(src.overlayMs), heapMB: typeof performance !== 'undefined' && performance.memory ? num(performance.memory.usedJSHeapSize / 1048576) : null };
  // ---- causes + verdict (pure functions of the object so far)
  out.causes = causesOf(out); delete out._contrib; out.faults = faultsOf(out); out.verdict = explain(out);
  return out;
}
// s43: the orb's state info (lab11/states.js StateMachine.info()) -> flat overlay fields; every value null unless its signal exists
export function stateOf(I) {
  const nul = { name: null, forced: null, gapS: null, gapPlayS: null, drift: null, tool: { name: null, n: null, s: null, level: null }, looping: null, vortex: null, dwelling: null, settle: null, focus: null, ripple: null, wake: null, sleep: null, status: null, rows: null };
  if (!I || !I.vec) return nul; const f = I.facts || {}, v = I.vec, s = I.sig || {};
  return { name: I.name, forced: I.forced ? true : null, gapS: num(f.gapS), gapPlayS: f.compressed ? num(f.compressed.playS) : null, drift: f.gapS != null || I.forced ? num(v.idle_drift) : null, tool: f.tool || I.forced ? { name: f.tool ? f.tool.name : null, n: f.tool ? num(f.tool.n) : null, s: f.tool ? num(f.tool.sinceS) : null, level: num(v.tool_wait) } : { ...nul.tool },
    looping: num(s.looping), vortex: s.looping != null || I.forced ? num(v.vortex) : null, dwelling: num(s.dwelling), settle: s.dwelling != null ? num(I.targets && I.targets.settleRate) : null, focus: num(s.focus), ripple: I.ripple || I.forced ? num(v.transition && v.transition.pulse) : null,
    wake: num(v.wake), sleep: I.status ? num(v.sleep) : null, status: I.status || null, rows: stateRows(I) };
}

// owner 2026-12-02 (F3 "Chain"): one row per arm, END (fastest) first down to the core, read from the REAL engine rows the drawing uses (E.terms(): the read input x along the arm, the write input y that swings it, q.epi.m the drawn size vs rest; chain3d's arm rate wAct when the page supplies the geometry). No re-derivation.
// share = read / (read + write) of the arm's CURRENT input (the decaying responses x, y), null while neither moves; level 0..1 = how much input there is (the bar)
export function linksOf(E, ga) {
  if (!E || typeof E.terms !== 'function' || typeof E.xy !== 'function') return null;
  let T; try { T = E.terms(); } catch (e) { return null; } if (!T || !T.length) return null;
  const out = [];
  for (let i = T.length - 1; i >= 0; i--) { const q = T[i], xy = E.xy(q), x = num(xy[0]) || 0, y = num(xy[1]) || 0, g = ga && ga[i] ? ga[i] : null, base = q.base > 0 ? q.base : 1;
    const rd = Math.max(0, x), wr = Math.abs(y), tot = rd + wr, size = q.epi && num(q.epi.m) != null ? q.epi.m : Math.hypot(base + x, y) / base;
    out.push({ i, band: ARM_BAND[i] || q.band || null, mem: E.memName ? E.memName(i, T.length) : null, tau: E.memOf ? num(E.memOf(i, T.length)) : null, size: num(size), spin: g ? num(g.wAct != null ? g.wAct : g.w) : num(q.wAct != null ? q.wAct : q.w), readIn: num(rd), writeIn: num(wr), readShare: tot > 0.02 ? num(rd / tot) : null, writeShare: tot > 0.02 ? num(wr / tot) : null, level: num(1 - Math.exp(-tot)) }); }
  return out;
}
// the TRUE renderer from what the orb exposes (orb.jade = the jade body, with hue and jadedots; orb.shSkin = the sand skin), else the URL flags
export function rendererKind(orb, flags) {
  if (!orb) return null; const j = orb.jade;
  if (j) return `jade(${j.hue || 'jade'})` + (j.dots > 0 ? `+jadedots ${Math.round(j.dots * 100) / 100}` : '');
  if (orb.shSkin) return 'sand skin + dots'; if (typeof flags === 'string' && /(^| )jade=1( |$)/.test(flags)) return 'jade (flag, orb exposes nothing)';
  return orb.readDots ? 'dots' : 'unknown';
}
// ring pulses under the SH renderer (?sh=1, v2): fluid-gpu pushes `pulses` only when !SHD, so the list is empty even during events. The honest count there = the engine events launched within the ring's life (7 s, GPU.ring.life): each launches the SH ring bank once (and again every 1.6 s while it deposits). source 'events' says so; amp = the same law as the code (ringAmp).
export const RING_LIFE = 7, RING_AMP = 0.15;
export const ringAmp = (N) => RING_AMP * Math.pow(1 - Math.exp(-Math.pow(Math.max(0, N) / 4400, 0.7)), 0.7);   // fluid-gpu.js:445: amp = RG.amp * sat^0.7, sat = 1 - exp(-(N/4400)^0.7)
function ringsFromEvents(orb, evs, t, rs, la) {   // proof-1202 c2 Codex #5: the ring COUNT is only ever the engine's own (orb.ringState() = { n, top } from the ring bank's actual excitation); without it n is null (shown as -), never "events younger than RING_LIFE"
  if (rs && typeof rs.n === 'number' && rs.n === rs.n) { let tp = rs.top && typeof rs.top === 'object' ? rs.top : null;
    // proof-1202 final #7: attribution follows the LIVE event. The engine's ring log forgets a call 14 s after it launched, but a long write is still forcing the ring: while any event is active (ta <= t < ta + dur) an unattributed ring is named by the largest active one (tokens), never null while its call runs.
    if (tp && tp.id == null && la) { let b = null; for (const e of la) { const x = e.e || e; if (e.ta <= t && t < e.ta + (e.dur || 0) && e.kind !== 'R' && (!b || e.tok > b.tok)) b = e; } if (b) tp = { ...tp, id: b.id, kind: b.kind, tok: b.tok, ageS: t - b.ta, live: true }; } return { n: rs.n, top: tp ? { dir: v3(tp.dir), amp: num(tp.amp), ageS: num(tp.ageS), kind: tp.kind != null ? tp.kind : null, id: tp.id != null ? tp.id : null, tok: tp.tok != null ? num(tp.tok) : null, live: !!tp.live } : null, source: 'ring bank' }; }
  return { n: null, top: null, source: null };
}
const f1 = (x, d = 2) => (x == null ? '-' : x.toFixed(d));
// Each cause row names the event that actually drove IT (proof-1202 Depth #4): swirl / tip / push / swell = the biggest live-or-recent (10 s) event by tokens x freshness; ring = the event that launched the top ring (its own tokens);
// dots = the newest R/W event (think spawns no dots); color / aspect = no single event (window ratio / l=2 state) so id null. Rows with a driving event come first.
export function causesOf(s) {
  const a = s.agent, c = s.chain, su = s.surface, rec = (a && a.recent) || [], rate = s.bands ? s.bands.injectRate : null;
  const big = rec.filter((r) => r.ageS != null && r.ageS <= 10).sort((x, y) => y.tokens * Math.exp(-y.ageS / 4) - x.tokens * Math.exp(-x.ageS / 4))[0] || null, newest = rec[0] || null, newestDot = rec.find((r) => r.kind === 'R' || r.kind === 'W') || null;   /* only R/W events spawn dots; think spawns none (TRACES says so) */
  const topRing = su && su.rings && su.rings.top || null, ringExact = topRing ? (topRing.id ? rec.find((r) => r.id === topRing.id) || null : null) : null;
  // no exact ring-launch id: the event that started closest to when the ring was launched (heuristic, marked)
  const ringNear = topRing && !ringExact && topRing.ageS != null ? rec.filter((r) => r.ageS != null).sort((x, y) => Math.abs(x.ageS - topRing.ageS) - Math.abs(y.ageS - topRing.ageS))[0] || null : null, ringEv = ringExact || ringNear;
  const ct = s._contrib || null, first = (l) => (l && l[0]) || null;
  // c2 Codex #5: rows with an exact link (drivers = the events whose response is non-negligible now, with their share) name the TOP one; rows without one are marked heur (the newest / biggest recent event, a guess the overlay labels) or carry no event at all
  const win = (sec) => rec.filter((r) => r.ageS != null && r.ageS <= sec).length;   // events behind a row that has no single driver: 'no single event (sum of N)'
  let sumN = 0;
  const R = (id, label, mag, unit, driver, driverVal, driverUnit, law, ev, drivers, heur, sumSec) => { sumN = win(sumSec || 10); const x = drivers && drivers.length ? drivers[0] : ev; return { id, label, mag, unit, driver, driverVal, driverUnit, law, lastEventId: x ? x.id : null, drivingKind: x ? x.kind : null, drivingTokens: x ? x.tokens : null, lagS: x ? x.ageS : null, share: drivers && drivers.length ? x.share : null, drivers: drivers && drivers.length ? drivers : null, heur: !!(heur && x && !(drivers && drivers.length)), sumN: x ? null : sumN, vec: null }; };
  const rows = [
    R('swirl', 'Whole-orb swirl', c ? c.omega : null, 'rad/s', 'per-band token injection -> arm rates', rate, 'tok/s', 'omega = sum(len*w)/sum(len)', null, ct && ct.swirl),
    R('tip', 'Tip travel / precession', c ? c.tipOmega : null, 'rad/s', 'the six arm vectors (sizes x rates)', c && c.arms ? c.arms.length : null, 'arms', 'tip = sum of arms; rate = arms turning, lengths frozen', null, (ct && ct.swirl) || (ct && ct.push)),
    R('rings', 'Surface splash ring', topRing ? topRing.amp : null, 'R', su ? 'tip speed (the paddle); the event that moved the tip' : 'tokens N of the event that launched it', su ? (c ? c.tipV : null) : ringEv ? ringEv.tokens : topRing && topRing.tok != null ? topRing.tok : null, su ? 'u/s' : 'tok', su ? 'paddle: tip tangential speed kicks the ring bank, impulse = gainRing x arc swept (v2 tip contact)' : 'amp = .15 * sat^.7, sat = 1-exp(-(N/4400)^.7)', ringEv, null, !ringExact),
    su && su.contact ? R('swell', 'Swell (broad bulge)', su.peak ? su.peak.max : null, 'R', 'tip contact kicks the underdamped liquid modes (v2)', su.contact.vt, 'u/s', 'liquid modes (Rayleigh l-modes, zeta ~.13) driven by the tip contact, not by token rate', big, null, true)
      : R('swell', 'Swell (broad bulge)', su && su.peak ? su.peak.max : null, 'R', 'token rate, integrated (over-damped SH bank)', rate, 'tok/s', 'SH bank GM/NU', big, null, true),
    R('push', 'Tip pushes the skin', su && su.contact ? su.contact.x : null, 'R', 'arm length scaled by events', su && su.contact ? su.contact.ratio : null, 'x', 'm = 1 + gain s(N)^tokp', big, ct && ct.push, true),
    R('aspect', 'Egg / squash', su ? su.aspect : null, 'ratio', 'low-order (egg) part of the SH state (not one event)', null, null, 'surface-sh aspect', null),
    R('dots', 'Dot spawn / recycle', s.perf && s.perf.dots ? s.perf.dots.live : null, 'dots', 'event tokens / tokens-per-dot', s.perf && s.perf.dots ? s.perf.dots.queued : null, 'queued', 'ratio tokens per grain', newestDot, null, true),
    (() => { const ts = a && a.rate ? a.rate.tintShare : null; return ts ? R('color', 'Colour mix (decaying read share)', ts.share, 'share', `the shader's tint: read / (read + write), both decayed (tau ${ts.tau != null ? ts.tau : '?'} s)`, ts.mass, 'tok', 'read share = R/(R+W), R and W decay exp(-dt/tau): the value the renderer receives', null, null, false, 60)
      : R('color', 'Colour mix (60 s read share)', a && a.rate ? a.rate.readShare : null, 'share', 'unweighted read vs write tokens over the last minute (the renderer exposes no tint state)', null, 'tok', 'read share', null, null, false, 60); })(),
  ];
  return rows.map((r, i) => ({ r, i })).sort((x, y) => (y.r.lastEventId != null) - (x.r.lastEventId != null) || x.i - y.i).map((x) => x.r);
}
export function faultsOf(s) {
  const f = []; if (s.surface && s.surface.nan > 0) f.push('nan cells'); if (s.agent && s.agent.err) f.push('feed error'); if (s.agent && s.agent.status === 'stale') f.push('feed stale');
  if (s.perf && s.perf.fps != null && s.perf.fps < 55) f.push('low fps'); if (s.perf && s.perf.dtClamps > 0) f.push('dt clamped'); return f;
}
// "MOVING because: ..." / "STILL because: ..." from the same fields (pure; unit-tested)
export function explain(s) {
  const a = s.agent, c = s.chain, su = s.surface, n = a && a.now, om = c ? c.omega : null, rings = su && su.rings ? su.rings.n : 0, sMov = su ? su.moving : null, why = [];
  if (n) why.push(`${n.kind} ${n.tokens} tok ${f1(n.ageS, 1)} s ago (${n.progress != null ? Math.round(n.progress * 100) : '-'}% in)`);
  if (rings > 0) why.push(`${rings} ring pulse${rings > 1 ? 's' : ''}` + (su.rings.top && su.rings.top.amp != null ? ` (top amp ${f1(su.rings.top.amp)} R)` : ''));
  if (om != null && Math.abs(om) > 0.05) why.push(`swirl ${om >= 0 ? '+' : ''}${f1(om, 2)} rad/s`);
  if (sMov) why.push('surface still settling' + (su.energy != null ? ` (E ${su.energy.toFixed(4)} rel)` : ''));
  if (why.length) return 'MOVING because: ' + why.join(' + ');
  const last = a && a.recent && a.recent[0], parts = [last ? `no event in ${f1(last.ageS, 0)} s` : 'no events yet'];
  if (om != null) parts.push(`arms coasting at ${f1(om, 2)} rad/s`); if (su && su.energy != null) parts.push(`surface energy ${su.energy.toFixed(4)} rel`); else if (sMov === null) parts.push('surface state not supplied');
  return 'STILL because: ' + parts.join(', ');
}
// feed the session-dynamics tracker from the page engine's events (sizes and timings only; ids are the engine's own, so a repeat is never counted twice). A clock that jumps back resets it.
const KIND = { R: 'read', W: 'write', T: 'think' };
// the 60 s read share (unweighted read vs write tokens of the ledger); ONE function for the overlay row and the tracker's feature (truth fix #9: the tracker used to get read_share:null = 0)
export function readShareOf(la, t) { let r = 0, w = 0; for (let i = la.length - 1; i >= 0; i--) { const e = la[i]; if (t - e.ta <= 60 && t >= e.ta) { if (e.kind === 'R') r += e.tok; else w += e.tok; } } return r + w ? r / (r + w) : null; }
export function feedTracker(tr, E, tc = null) {   // s43 tc = { now, off(agent) }: an optional TRUE clock (replay idle compression undone: states.js); default = the engine clock
  const NOW = tc && typeof tc.now === 'number' ? tc.now : E && E.t, OFF = (a) => (tc && tc.off ? tc.off(a) : 0);
  if (!tr || !E) return; if (tr.lastT != null && NOW < tr.lastT - 1) tr.reset(); tr.lastT = NOW; const evs = E.events || [];
  // proof-1202 final #3: ONE feature sample per CALL. A replayed call is an R phase + a W phase sharing agent.call (the call's whole record: prefill, cached, output, duration, tools, start); the tracker gets that record once, at the call's start, never the render phases. An event without agent.call (demo / feed) is its own sample.
  const led = ledgerOf(E), la = led ? led.a : evs, from = Math.max(0, la.length - 200), fresh = [], seen = tr._callIds || (tr._callIds = new Set()); if (seen.size > 5000) seen.clear();
  for (let i = from; i < la.length; i++) { const l = la[i], e = l.e || l; if (!(l.ta <= E.t)) continue; const a = e.agent, c = a && a.call;
    if (c) { if (seen.has(c.id)) continue; seen.add(c.id); fresh.push(callToEvent({ t: (c.t + OFF(a)) * 1000, prefill: c.prefill, cached: c.cached, output: c.output, dur_ms: c.dur * 1000, tools: c.tools }, 0)); fresh[fresh.length - 1].id = 'call:' + c.id; }
    else fresh.push(a ? { id: l.id || idOf(e), source: 'trace', t_start: l.ta + OFF(a), dur_s: l.dur || 0, kind: KIND[l.kind] || 'think', tokens: l.tok, prefill: a.prefill, cached: a.cached, output: a.output, tools: a.tools || [] } : { id: l.id || idOf(e), source: 'demo', t_start: l.ta, dur_s: l.dur || 0, kind: KIND[l.kind] || 'think', tokens: l.tok }); }
  if (fresh.length) tr.add(fresh, { read_share: readShareOf(la, E.t) }); tr.update(NOW);
}
// attach orb.debugState from a page: getSrc() returns the live handles each call ({E, P, fps, simMs, paused, ...})
export function attachDebugState(orb, getSrc) {
  if (!orb) return false; if (typeof orb.debugState === 'function' && !orb.debugState.__ours) return false;   // a renderer that supplies its own wins
  const fn = (out) => assemble({ orb, ...getSrc() }, out || {}); fn.__ours = true; orb.debugState = fn; return true;
}
export { SignalTracker };
