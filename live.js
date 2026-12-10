// lab11/live.js: LIVE MODE (?live=ws://host:port, and/or window.postMessage({type:'orb-live', event})). Con's soul orb (DIR-1205-con-soul-orb).
// Contract: workbench/LIVE-ORB-CONTRACT.md. The page does NOT get new rendering: every event is turned into the orb's EXISTING inputs (the same ones replay.js uses):
//   call -> E.push R (fresh prefill) + T (thinking, estimate by tier, from phase:start) + W (output, at phase:end), so the core swells while it thinks
//   memory -> E.push R (read, cyan dye) / W (write, magenta dye);  router / factory / fast -> the parts rows (parts-orb.js createPartsSource);  action -> orb.parts.kick (surface push)
//   result -> a droplet on the skin (orb.parts.drop(w): w 1 = ok, 0.3 = failed; the same path as the replay's part-3 rows), else a small parts kick if the orb has none;  voice speaking -> the fast-shimmer level follows the audio level (60 ms smoothing)
//   voice listening -> a calm low shimmer + small E.push R pulses (soft inward ripples: reads travel inward);  idle -> nothing (the engine's own idle drift).
// PRIVACY: parseFrame() keeps a WHITELIST of fields with enum-checked strings and numbers only. A text field (or any other) never survives; tool names are short [a-z0-9_-] tokens, else 'other'.
// SIZES AND TIMINGS ONLY. Pure (no DOM) except boot(), which runs only in a page with ?live=. Tested in Node (live.test.mjs).
import { createPartsSource, AMP } from './parts-orb.js';
export const TYPES = ['voice', 'call', 'memory', 'router', 'factory', 'fast', 'action', 'result', 'move'];
const ENUM = {
  voice: { state: ['speaking', 'listening', 'idle'] }, call: { tier: ['fast', 'deep', 'builder'], purpose: ['reply', 'plan', 'reflect', 'backlog'], phase: ['start', 'end'] },
  memory: { op: ['read', 'write'] }, router: { event: ['turn', 'route', 'handoff'] }, factory: { event: ['job_start', 'job_end'] }, fast: { kind: ['ack', 'filler', 'judge'] },
  move: { kind: ['push', 'pulse', 'wave', 'spin', 'shake', 'dance'] },   // 12-07 MOVE: Con moves her own orb on purpose (a tool she calls); every kind is made of REAL forces (surface pushes, the router churn), never a canned animation
};
const NUM = { voice: ['level'], call: ['prefill', 'cached', 'output', 'dur_s'], memory: ['bytes'], move: ['strength', 'dur_s'] };
const BOOL = { memory: ['ok'], factory: ['ok'], result: ['ok'] };
const num = (x, lo, hi) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : undefined);
// parseFrame(frame) -> a clean event {type, t, ...whitelisted} | {type:'unknown', raw: <type name or '?'>} | null (not JSON / not an object)
export function parseFrame(frame) {
  let o = frame; if (typeof frame === 'string') { if (frame.length > 4096) return null; try { o = JSON.parse(frame); } catch { return null; } }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const type = o.type; if (!TYPES.includes(type)) return { type: 'unknown', name: typeof type === 'string' ? type.slice(0, 24).replace(/[^\w.-]/g, '_') : '?' };
  const e = { type, t: num(o.t, 0, 1e12) }; if (e.t === undefined) delete e.t;
  for (const [k, vals] of Object.entries(ENUM[type] || {})) if (typeof o[k] === 'string' && vals.includes(o[k])) e[k] = o[k];
  for (const k of NUM[type] || []) { const v = num(o[k], 0, k === 'level' ? 1 : 1e9); if (v !== undefined) e[k] = v; }
  for (const k of BOOL[type] || []) if (typeof o[k] === 'boolean') e[k] = o[k];
  if (type === 'move' && Array.isArray(o.dir) && o.dir.length === 3 && o.dir.every((v) => typeof v === 'number' && Number.isFinite(v)) && Math.hypot(...o.dir) > 1e-6) e.dir = o.dir.map((v) => Math.max(-1, Math.min(1, v)));
  if ((type === 'action') && typeof o.tool === 'string') e.tool = /^[A-Za-z0-9_-]{1,24}$/.test(o.tool) ? o.tool : 'other';
  return e;
}
export const LAWS = {
  speakGain: 1, listenShimmer: 0.2, listenTau: 0.15, levelTau: 0.06, voiceStale: 0.6,   // smoothing (s) of the voice level; a voice level not refreshed for voiceStale s decays to 0
  think: { fast: [150, 3], deep: [400, 8], builder: [1500, 20] },   // estimated output tokens and seconds of a thinking event started at phase:start (the real size comes with phase:end)
  voiceAmp: 0.034, readLo: 20, writeLo: 10, bytesPerTok: 4,
  listenPulse: { gap: 0.5, min: 0.12, tok: [15, 90] },   // listening: a small read pulse at most every gap s while the owner's level > min
  thinking: { up: 0.08, down: 0.6, router: 1, bright: 1.3, tier: { fast: 0.7, deep: 1, builder: 1 }, tokBoost: 0.25, stale: 90, minDur: 1 },   // THINKING: from call phase:start to phase:end (or dur_s of a one-shot call, min minDur) a distinct state: the inner churn (router row) + a brightness-from-within swell, onset ~up s (<200 ms), release ~down s; strength by tier, +tokBoost by fresh prefill
  rowKeep: 130, kick: { action: 0.9, result: 0.5, resultFail: 0.15 },
  move: { w: 2.5, soul: 0.8, dur: [0.5, 10], def: { push: 0.4, pulse: 3, wave: 2.4, spin: 4, shake: 1.2, dance: 6 }, maxPush: 80, pulseHz: 1.5, beat: 0.5, waveStep: 0.15, shakeStep: 0.12 },   // MOVE: push weight at strength 1 (x soul in the calm view), duration range and default per kind (s), the cap on pushes per move, rhythms (Hz / s)
  breath: { period: 6, bright: 0.1, shimmer: 0.07, tok: 12, dur: 3, quiet: 0.05 },   // IDLE BREATH (owner 12-06: the orb must never look dead): when nothing else drives it, a slow breath every period s (brightness + faint shimmer + a tiny inner swell); any real activity takes over
};
// SOUL (the calm presentation, on by default with ?live=): the deformation is capped so the orb stays a round liquid ball. tokens are compressed (cap x tanh(tok / cap)) before they reach the engine, so a 9000-token read is a gentle swell, never a lobe;
// the thinking event (T) is a slow breathing swell; her voice = fine skin vibration (AMP.fast) + a soft brightness swell (the 'rest' grain brightness, no glow); memory dye and the fast shimmer are untouched.
export const SOUL = { capR: 240, capW: 220, capT: 55, thinkMul: 1, pulseMul: 0.6, callMul: 0.15, thinkDur: 2.2, thinkGap: 1.8, voiceAmp: 0.022, bright: 0.28, crestH: 0.4, tokSens: 1.1, zoom: 1.25, phoneZoom: 0.9, bg: '#0d0f14', kick: 0.3, readC: '#4a86ff', dropGain: 2.4, dropSlow: 2.6 };   // readC (12-08 state pass): the soul view's memory-READ colour: a clear blue, not the workbench cyan #3ddfff, which sits on top of the jade skin's own blue-green and did not read (?soulread=0 = the workbench cyan); dropGain / dropSlow (12-08): a result droplet in the soul view is 2.4x deeper and its ring 2.6x slower and sqrt(2.6)x wider (2.2 / 1.8 read 5/10 and was gone by 1.5 s) (now that the camera turns the tip toward the viewer it lands where it can be seen; the replay's droplet is unchanged)
const squash = (tok, cap) => (cap ? Math.max(1, Math.round(cap * Math.tanh(tok / cap))) : tok);
const PARTS_ROW = { router: { turn: 1, route: 0.8, handoff: 0.7 }, factory: { job_start: 1, job_end: 0.8 }, fast: { ack: 1, filler: 0.6, judge: 0.8 } };
// createLive({ parts, droplet }) -> { ingest(ev), pump(dt, E, orb), counts, unknown, status, snapshot() }. Everything clocked by the sum of the dt it is given (engine seconds).
export function createLive(opts = {}) {
  const counts = {}, unknown = {}; let nextBreath = 0, clock = 0, speak = 0, listen = 0, think = 0, thinkUntil = 0, vTarget = 0, vState = 'idle', vAge = 99, nextPulse = 0, dirty = false, src = null; const rows = [], sched = [], pend = new Map(); let n = 0, oneShot = null, nextT = 1e9;
  const level = (cur, target, dt) => cur + (target - cur) * (1 - Math.exp(-dt / LAWS.levelTau));
  const key = (e) => `${e.tier || '?'}/${e.purpose || '?'}`;
  const calm = opts.calm || null, cap = (k, tok, think) => (calm ? squash(tok, think ? calm.capT : k === 'R' ? calm.capR : calm.capW) : tok);
  const at = (dt, k, tok, dur, agent, think) => sched.push({ at: clock + dt, k, tok: cap(k, tok, think), dur, agent });
  const agentOf = (tk, pre, ca, out, id, dur) => ({ tool: null, turnKind: tk, tools: [], prefill: pre, cached: ca, output: out, call: { id, t: 0, dur, prefill: pre, cached: ca, output: out, tools: [] } });
  let mv = [];   // MOVE: the queued forces of Con's current gesture [{ at, dir, w, dur } | { at, spin }], in clock order; a new move replaces the rest of the old one
  function moveOf(ev) {
    const M = LAWS.move, kind = ev.kind || 'push', s = ev.strength === undefined ? 0.7 : ev.strength, W = s * M.w * (calm ? M.soul : 1), D = Math.max(M.dur[0], Math.min(M.dur[1], ev.dur_s || M.def[kind])), out = [];
    const P = (at, d, w = W, dur = 0.25) => { if (out.length < M.maxPush && at <= D) out.push({ at: clock + at, dir: d, w, dur }); };
    const ring = (a, y = 0) => [Math.cos(a), y, Math.sin(a)];
    if (kind === 'push') P(0, ev.dir || [0, 0, 1], W, 0.35);
    else if (kind === 'pulse') { const T = 1 / M.pulseHz; for (let t = 0; t <= D; t += T) { P(t, [0, 1, 0]); P(t, [0, -1, 0]); P(t + T / 2, [1, 0, 0]); P(t + T / 2, [-1, 0, 0]); } }
    else if (kind === 'wave') { let k = 0; for (let t = 0; t <= D; t += M.waveStep) P(t, ring(k++ * Math.PI / 4), W * 0.8, 0.2); }
    else if (kind === 'shake') { let k = 0; for (let t = 0; t <= D; t += M.shakeStep) P(t, [k++ % 2 ? 1 : -1, 0, 0.3], W * 0.6, 0.12); }
    else if (kind === 'spin') { for (let t = 0; t <= D; t += 1) out.push({ at: clock + t, spin: Math.min(1, s) }); }
    else if (kind === 'dance') { const steps = [[0, 1, 0], [-1, 0.3, 0.3], [0, 1, 0], [1, 0.3, 0.3], [-0.7, -0.7, 0.2], [0.7, -0.7, 0.2], [0, 1, 0.4], [0, -1, 0.4]]; let k = 0;
      for (let t = 0; t <= D; t += M.beat) { P(t, steps[k % steps.length], W, 0.2); if (k % 4 === 3) { P(t + M.beat / 2, [1, 0, 0], W * 0.7); P(t + M.beat / 2, [-1, 0, 0], W * 0.7); } k++; }
      for (let t = 0; t <= D; t += 1) out.push({ at: clock + t, spin: Math.min(1, s * 0.6) }); }
    return out.sort((a, b) => a.at - b.at);
  }
  function ingest(ev) {
    if (!ev) return; if (ev.type === 'unknown') { unknown[ev.name] = (unknown[ev.name] || 0) + 1; counts.unknown = (counts.unknown || 0) + 1; return; }
    counts[ev.type] = (counts[ev.type] || 0) + 1;
    switch (ev.type) {
      case 'voice': vState = ev.state || 'idle'; vTarget = vState === 'idle' ? 0 : (ev.level === undefined ? vTarget : ev.level); vAge = 0; break;
      case 'call': {
        const id = `live${++n}`, pre = Math.round(ev.prefill || 0), ca = Math.round(ev.cached || 0), out = Math.round(ev.output || 0), fresh = Math.max(0, pre - ca), tk = ev.purpose || 'reply', cm = calm ? calm.callMul : 1;   /* soul: a call's own read/write is a quieter ripple (the thinking state carries the look) */
        if (ev.phase === 'start') { pend.set(key(ev), { pre, ca, id, tier: ev.tier || 'deep', at: clock, fresh }); if (fresh > 0) at(0, 'R', Math.max(LAWS.readLo, fresh) * cm, 0.5, agentOf('read', pre, ca, 0, id, 0.5)); const [tok, d] = LAWS.think[ev.tier] || LAWS.think.deep; const dd = calm ? calm.thinkDur : d; nextT = clock + 0.1 + (calm ? calm.thinkGap : 1e9); at(0.1, 'T', calm ? tok * calm.thinkMul : tok, dd, agentOf(tk, 0, 0, tok, id, dd), true); }   /* soul: short swells re-pushed every thinkGap s while the call is open (rises fast even for a 2 s call, grows for long ones) */
        else {
          let p = null; if (ev.phase === 'end') { p = pend.get(key(ev)); pend.delete(key(ev)); }
          const dur = Math.max(0.3, ev.dur_s || (out / 60) || 0.5);
          if (!p) oneShot = { until: clock + Math.max(LAWS.thinking.minDur, ev.dur_s || 0), tier: ev.tier || 'deep', fresh };
          if (!p && fresh > 0) at(0, 'R', Math.max(LAWS.readLo, fresh) * cm, 0.5, agentOf('read', pre, ca, 0, id, 0.5));
          if (out > 0) at(p ? 0 : 0.3, 'W', Math.max(LAWS.writeLo, out) * cm, Math.min(dur, 30), agentOf(tk, 0, 0, out, p ? p.id : id, dur));
        }
        break; }
      case 'memory': { const tok = Math.round((ev.bytes || 0) / LAWS.bytesPerTok); if (ev.op === 'write') at(0, 'W', Math.max(LAWS.writeLo, tok), 0.8, agentOf('mem', 0, 0, tok, `m${++n}`, 0.8)); else at(0, 'R', Math.max(LAWS.readLo, tok), 0.8, agentOf('mem', tok, 0, 0, `m${++n}`, 0.8)); break; }
      case 'router': case 'factory': case 'fast': { const sub = ev.event || ev.kind, w = (PARTS_ROW[ev.type] || {})[sub]; if (w) { rows.push([clock, ev.type === 'fast' ? 1 : 2, ev.type === 'factory' && sub === 'job_end' && ev.ok === false ? 1 : w, 0]); dirty = true; } break; }
      case 'move': mv = moveOf(ev); break;
      case 'action': if (opts.kick) opts.kick(calm ? calm.kick : LAWS.kick.action); break;
      case 'result': if (opts.droplet && opts.droplet({ ok: ev.ok !== false })) break; if (opts.kick) opts.kick(ev.ok === false ? LAWS.kick.resultFail : LAWS.kick.result); break;
    }
  }
  function pump(dt, E, orb) {
    if (!(dt >= 0)) return 0; clock += dt; vAge += dt;
    while (mv.length && mv[0].at <= clock) { const m = mv.shift(); if (m.spin !== undefined) { rows.push([clock, 2, m.spin, 0]); dirty = true; } else if (opts.push) opts.push(m.dir, m.w, m.dur); else if (opts.kick) opts.kick(m.w); }   // MOVE: Con's gesture, force by force
    const tgt = vAge > LAWS.voiceStale ? 0 : vTarget; speak = level(speak, vState === 'speaking' ? tgt : 0, dt); listen = listen + ((vState === 'listening' ? tgt : 0) - listen) * (1 - Math.exp(-dt / LAWS.listenTau));
    { const T = LAWS.thinking; let want = 0;
      for (const [k, v] of pend) { if (clock - v.at > T.stale) { pend.delete(k); continue; } want = Math.max(want, Math.min(1, (T.tier[v.tier] || 1) + T.tokBoost * Math.min(1, v.fresh / 8000))); }
      if (oneShot) { if (clock < oneShot.until) want = Math.max(want, Math.min(1, (T.tier[oneShot.tier] || 1) + T.tokBoost * Math.min(1, oneShot.fresh / 8000))); else oneShot = null; }
      if (calm && pend.size && clock >= nextT) { const v = [...pend.values()].pop(), [tok] = LAWS.think[v.tier] || LAWS.think.deep; nextT = clock + calm.thinkGap; sched.push({ at: clock, k: 'T', tok: cap('T', tok * calm.thinkMul, true), dur: calm.thinkDur, agent: agentOf('reply', 0, 0, tok, `t${++n}`, calm.thinkDur) }); }
      think += (want - think) * (1 - Math.exp(-dt / (want > think ? T.up : T.down))); }
    let pushed = 0;
    if (E) {
      E.evSpeed = 1; E.histFreeze = true;
      if (vState === 'listening' && listen > LAWS.listenPulse.min && clock >= nextPulse) { nextPulse = clock + LAWS.listenPulse.gap; const [a, b] = LAWS.listenPulse.tok; sched.push({ at: clock, k: 'R', tok: Math.round((a + (b - a) * listen) * (calm ? calm.pulseMul : 1)), dur: 0.6, agent: agentOf('listen', 0, 0, 0, `l${++n}`, 0.6) }); }
      for (let i = 0; i < sched.length;) { const s = sched[i]; if (s.at <= clock) { const e = E.push(s.k, E.t + (s.at - clock > 0 ? s.at - clock : 0), s.tok, s.dur); if (e && s.agent) { s.agent.call.t = e.ta; e.agent = s.agent; } sched.splice(i, 1); pushed++; } else i++; }
    }
    if (rows.length && dirty) { while (rows.length && rows[0][0] < clock - LAWS.rowKeep) rows.shift(); src = rows.length ? createPartsSource(rows) : null; dirty = false; }
    else if (rows.length && rows[0][0] < clock - LAWS.rowKeep) { while (rows.length && rows[0][0] < clock - LAWS.rowKeep) rows.shift(); src = rows.length ? createPartsSource(rows) : null; }
    const B = LAWS.breath, quiet = speak < B.quiet && think < B.quiet && listen < B.quiet, br = quiet ? 0.5 - 0.5 * Math.cos(2 * Math.PI * clock / B.period) : 0;
    if (quiet && E && clock >= nextBreath) { nextBreath = clock + B.period; sched.push({ at: clock, k: 'T', tok: B.tok, dur: B.dur, agent: agentOf('breath', 0, 0, B.tok, `b${++n}`, B.dur) }); }
    if (opts.bright) opts.bright(Math.max(speak, think * LAWS.thinking.bright, br * B.bright));   // soul: her voice level (smoothed) -> the soft brightness swell
    const p = orb && orb.parts; if (p) { const s0 = src ? src.at(clock) : { fast: 0, router: 0 }; p.set({ fast: Math.max(s0.fast, Math.min(1, speak * LAWS.speakGain), listen * LAWS.listenShimmer, br * B.shimmer), router: Math.max(s0.router, think * LAWS.thinking.router) }); }
    return pushed;
  }
  return { ingest, pump, counts, unknown, snapshot: () => ({ clock, speak, listen, think, vState, rows: rows.length, queued: sched.length }), get clock() { return clock; } };
}
// phoneOf(search, env) -> true when the soul view should use the phone budgets: ?phone=1 forces, ?phone=0 forbids, else auto = touch-only (coarse pointer, no hover) or a small viewport. Pure; index.html carries a copy of this rule (it runs before dash.js reads the query).
export function phoneOf(search, env = {}) {
  const f = new URLSearchParams(search).get('phone'); if (f === '1') return true; if (f === '0') return false;
  return !!(env.coarseNoHover || Math.min(env.w || 1e9, env.h || 1e9) <= 520);
}
// ---- browser boot (only with ?live= on a page) ----
export function boot(win = window) {
  const q = new URLSearchParams(win.location.search), url = q.get('live'); if (url === null) return null;
  const soul = q.get('soul') !== '0';
  const phone = !!win.__phone || phoneOf(win.location.search, {});   /* index.html sets __phone (auto rule incl. touch-only); phoneOf here covers ?phone=1 when the flag is missing */   /* soul view: the default whenever ?live= is set; ?soul=0 gives the full workbench page back */
  const dash = () => win.__dash, orbOf = () => { const d = dash(); return d && d.orb; };
  let lastRest = -1; const bright = (v) => { const d = dash(); if (!d || !d.set) return; const r = +(1 + SOUL.bright * v).toFixed(2); if (Math.abs(r - lastRest) >= 0.02) { lastRest = r; d.set('rest', r); } };
  const lv = createLive({ kick: (w) => { const o = orbOf(); return !!(o && o.parts && o.parts.kick(w)); }, push: (d, w, dur) => { const o = orbOf(); return !!(o && o.parts && typeof o.parts.push === 'function' && o.parts.push(d, w, dur)); }, droplet: (a) => { const o = orbOf(); return !!(o && o.parts && typeof o.parts.drop === 'function' && o.parts.drop(a.ok ? 1 : 0.3, soul ? SOUL.dropGain : 1, soul ? SOUL.dropSlow : 1)); }, calm: soul ? SOUL : null, bright: soul ? bright : null });
  AMP.fast = Math.max(AMP.fast, soul ? SOUL.voiceAmp : LAWS.voiceAmp);   /* live: her voice is the main skin motion, so the shimmer is taller (R) than the replay's rare acks (page-local: this module instance is the page's) */
  win.__live = lv; const doc = win.document, chip = doc.createElement('div'); chip.id = 'livechip'; chip.style.cssText = soul ? 'position:fixed;right:14px;bottom:14px;z-index:9;width:7px;height:7px;border-radius:50%;pointer-events:none;opacity:.55;background:#8a96a3;transition:background .4s' : 'position:fixed;top:8px;right:10px;z-index:9;font:11px/1.2 monospace;color:#cfd8dc;background:rgba(10,14,18,.55);padding:3px 8px;border-radius:9px;pointer-events:none;opacity:.85';
  if (soul) { win.__soul = true; const st = doc.createElement('style'); st.append((phone ? 'html,body{margin:0;height:100%;overflow:hidden;overscroll-behavior:none;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}#app{height:100vh;height:100dvh!important}#livechip{width:11px!important;height:11px!important;right:calc(14px + env(safe-area-inset-right))!important;bottom:calc(14px + env(safe-area-inset-bottom))!important;opacity:.8!important}' : '') + 'html,body{background:#0d0f14!important}#app{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr)!important}#panel,#ov,#hud,#tip,#dbgchip,#replaybadge,#f3hint,#toast,#btbadge,#edBanner,#vtip,#tlink{display:none!important}'); (doc.head || doc.documentElement).appendChild(st);
    const apply = () => { const d = dash(); if (!d || !d.set || !d.orb) return false; for (const [k, v] of Object.entries({ epi: 0, chart: 0, inset: 0, side: 0, legend: 0, hud: 0, trace: 0, zoom: +q.get('soulzoom') > 0 ? +q.get('soulzoom') : phone ? SOUL.phoneZoom : SOUL.zoom,   /* ?soulzoom= (12-08 look page tiles) */ bg: SOUL.bg, crestH: SOUL.crestH, tokSens: SOUL.tokSens, ...(SOUL.readC && !/[?&]soulread=0/.test(win.location.search) ? { readColor: SOUL.readC } : null) })) d.set(k, v); return true; };
    const iv = setInterval(() => { if (apply()) clearInterval(iv); }, 200); }
  const box = doc.createElement('div'); box.id = 'livecounts'; box.style.cssText = 'position:fixed;bottom:44px;right:10px;z-index:9;font:11px/1.35 monospace;color:#cfd8dc;background:rgba(10,14,18,.6);padding:5px 9px;border-radius:6px;pointer-events:none;display:none;white-space:pre'; doc.body.append(chip, box);
  let status = 'connecting', shown = false; const setStatus = (s) => { status = s; win.__liveStatus = s; try { if (win.parent && win.parent !== win) win.parent.postMessage({ type: 'orb-live-status', status: s }, '*'); } catch {} if (soul) { chip.title = `orb live: ${s}`; chip.style.background = s === 'live' ? '#7be0a0' : s === 'lost' ? '#f0a070' : '#8a96a3'; } else { chip.textContent = `orb live: ${s}`; chip.style.color = s === 'live' ? '#7be0a0' : s === 'lost' ? '#f0a070' : '#cfd8dc'; } };
  const feed = (f) => { const ev = parseFrame(f); if (ev) lv.ingest(ev); }; const feedAny = (m) => { if (Array.isArray(m)) m.forEach(feed); else feed(m); };
  win.addEventListener('message', (ev) => { const m = ev.data; if (m && m.type === 'orb-live' && m.event) { feedAny(m.event); if (status !== 'live' && !/^wss?:/.test(url)) setStatus('live'); } });
  const paint = () => { if (!shown) return; const c = lv.counts, u = lv.unknown; box.textContent = ['live events received'].concat(TYPES.map((t) => `${t.padEnd(8)} ${c[t] || 0}`), [`unknown  ${c.unknown || 0}${Object.keys(u).length ? ' (' + Object.entries(u).map(([k, v]) => k + ':' + v).join(' ') + ')' : ''}`]).join('\n'); };
  win.addEventListener('keydown', (e) => { if (e.key === 'F3' || e.key === 'F7') { shown = !shown; box.style.display = shown ? 'block' : 'none'; paint(); } }); setInterval(paint, 250);
  if (/^wss?:/.test(url)) { let wait = 500, ws = null, timer = 0, hiddenAt = 0; const kill = () => { clearTimeout(timer); timer = 0; if (ws) { ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; try { ws.close(); } catch {} ws = null; } };
    const dial = () => { kill(); setStatus('connecting'); let w; try { w = ws = new win.WebSocket(url); } catch { setStatus('lost'); timer = setTimeout(dial, wait); return; }
      w.onopen = () => { wait = 500; setStatus('live'); }; w.onmessage = (m) => { if (typeof m.data === 'string') feed(m.data); };
      w.onclose = () => { if (ws !== w) return; setStatus('lost'); timer = setTimeout(dial, wait); wait = Math.min(8000, wait * 1.7); }; w.onerror = () => { try { w.close(); } catch {} }; };
    /* app resume / network change (iOS kills sockets of a backgrounded page without a close event): redial at once when the socket is not open, or when the page was hidden > 3 s */
    const resume = () => { wait = 500; if (!ws || ws.readyState > 1 || (hiddenAt && Date.now() - hiddenAt > 3000)) dial(); hiddenAt = 0; };
    doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') hiddenAt = Date.now(); else resume(); }); win.addEventListener('pageshow', resume); win.addEventListener('online', resume); win.addEventListener('focus', () => { if (!ws || ws.readyState > 1) resume(); });
    dial(); }
  else setStatus('waiting (postMessage)');
  return lv;
}
if (typeof window !== 'undefined' && typeof document !== 'undefined') { if (document.body) boot(); else window.addEventListener('DOMContentLoaded', () => boot()); }
