// lab11/hud.js: the F3 BIG-NUMBER HUD band and the TRACES table (s36). Pure data + pure helpers, no DOM (overlay.js draws them).
// HUD = seven tiles (READ WRITE THINK TOOL CONTEXT CACHE LATENCY), each a trace channel with a big numeral; a tile FLASHES for FLASH_MS when its event fires (intensity ~ log tokens).
// TRACES = one row per channel the feed / replay carries, each with its "drives" string: the orb effect it controls, derived from the code paths listed in `evidence` (hud.test.mjs greps those files, so the text cannot drift from the code).
import { BY, num, TAB_H } from './overlay-fields.js';
import { frameRpx, fitTarget, FITD } from './camfit.js';
export const FLASH_MS = 300, HUD_H = 104, HUD_H_COMPACT = 58, CTX_MAX = 200000;
const KIND = { R: 'read', W: 'write', T: 'think' };
const agentOf = (e) => (e && (e.agent || (e.e && e.e.agent))) || null;
const hc = (s) => { let h = 2166136261; for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); } return (h >>> 0) % 8; };
// tool names (owner decision, s27): the TOOL tile and TRACES show the REAL generic tool name, but ONLY from this whitelist of the coding agent tool names (never arguments, paths or text); anything else shows as "other".
// ?toolnames=0 restores the anonymous classes: 'c0'..'c7' (a raw label is hashed to the same 8 classes).
export const TOOL_NAMES = ['Read', 'Edit', 'Write', 'Bash', 'Grep', 'Glob', 'Task', 'Agent', 'TodoWrite', 'MultiEdit', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Skill', 'ToolSearch', 'BashOutput', 'KillShell', 'SlashCommand', 'ExitPlanMode', 'AskUserQuestion', 'LS'];
export const toolNamesOn = (search = '') => new URLSearchParams(search).get('toolnames') !== '0';
export const toolName = (name) => (typeof name === 'string' && TOOL_NAMES.includes(name) ? name : name ? 'other' : null);
export const toolClass = (name, names = false) => (names ? (typeof name === 'string' && /^c[0-7]$/.test(name) ? name : toolName(name)) : typeof name === 'string' && /^c[0-7]$/.test(name) ? name : name ? 'c' + hc(String(name)) : null);
// ---- flash: intensity 0.35..1 from log tokens; quadratic decay to 0 over FLASH_MS
export const flashI = (tok) => 0.35 + 0.65 * Math.min(1, Math.log1p(Math.max(0, tok || 0) / 30) / Math.log1p(20000 / 30));
export const flashLevel = (f, now) => { if (!f) return 0; const u = 1 - (now - f.t0) / FLASH_MS; return u > 0 ? f.I * u * u : 0; };
export const TILE_KEYS = ['read', 'write', 'think', 'tool', 'ctx', 'cache', 'lat'];
// which tiles an event fires (tool: any event carrying tool calls; ctx / cache: an event that carries a prefill; lat: a write)
export function tilesFired(e) { const a = agentOf(e), k = KIND[e.kind], out = []; if (k) out.push(k); if (a && a.tools && a.tools.length) out.push('tool'); if (a && a.prefill > 0) out.push('ctx', 'cache'); if (e.kind === 'W') out.push('lat'); return out; }
// ---- the tile model, from ledger-like entries { kind, ta, dur, tok, agent | e.agent } at engine time t
export function hudModel(evs, t, o = {}) {
  const ch = () => ({ rate: 0, last: null, n60: 0, total: 0, ago: null, present: false, _ta: -1e18 });
  const M = { read: ch(), write: ch(), think: ch(), tool: { cls: null, live: false, n60: 0, total: 0, ago: null, present: false }, ctx: { tokens: null, pct: null, measured: false }, cache: { pct: null }, lat: { s: null } };
  let ctxTa = -1e18, toolTa = -1e18, latTa = -1e18, sPre = 0, sCa = 0, lastPre = null, lastPreTa = -1e18;
  for (const e of evs || []) {
    const k = KIND[e.kind], m = k && M[k], a = agentOf(e); if (m) m.present = true; if (a && a.tools && a.tools.length) M.tool.present = true; if (!(e.ta <= t)) continue;
    const age = t - e.ta, dur = e.dur || 0, live = dur > 0 && age < dur;
    if (m) { if (live) m.rate += e.tok / dur; if (e.ta >= m._ta) { m._ta = e.ta; m.last = e.tok; m.ago = age; } m.total++; if (age < 60 || live) m.n60++; }   // s37: a call still running counts in the window (a 148 s write must not read as '0 / 60 s'); total + ago say how long since the last one
    if (a && a.tools && a.tools.length) { if (age < 60 || live) M.tool.n60 += a.tools.length; M.tool.total += a.tools.length; if (e.ta >= toolTa) { toolTa = e.ta; M.tool.ago = age; M.tool.cls = toolClass(a.tools[0].name, o.toolNames); M.tool.live = live; } }
    if (a && a.prefill > 0) { if (e.ta >= ctxTa) { ctxTa = e.ta; M.ctx.tokens = a.prefill; M.ctx.pct = a.prefill / (o.ctxMax || CTX_MAX); M.ctx.measured = true; } if (age < 60) { sPre += a.prefill; sCa += a.cached || 0; } if (e.ta >= lastPreTa) { lastPreTa = e.ta; lastPre = a; } }
    if (e.kind === 'W' && dur > 0 && e.ta >= latTa) { latTa = e.ta; M.lat.s = dur; }
  }
  if (sPre > 0) M.cache.pct = sCa / sPre;   // proof-1202 c6 #5: the last 60 s ONLY; no reads in the window = null (shown as a dash), never an all-history fallback
  for (const k of ['read', 'write', 'think']) delete M[k]._ta; return M;
}
// ---- the TRACES channels (name, registry key, unit, what the trace must carry, the orb effect, and the code that proves it)
// has(events): is the channel in this trace? drives: the visible orb effect; evidence [file, regex]: lines that must exist; absent [file, regex]: lines that must NOT exist (overlay-only claims)
const anyA = (f) => (evs) => evs.some((e) => { const a = agentOf(e); return a && f(a, e); });
export const OVERLAY_ONLY = 'not shown on the orb (overlay only)';
export const TRACES = [
  { key: 'tr_read', name: 'read', has: (evs) => evs.some((e) => e.kind === 'R'), drives: 'read -> cyan dye + read axis (arm growth) + blue dots + ring', evidence: [['fluid-gpu.js', /JT\.r \+= tok/], ['waves.js', /e\.kind === 'R' \? q\.dR : q\.dW/], ['fluid-gpu.js', /kind: kind === 'R' \? 0 : 1/]] },
  { key: 'tr_write', name: 'write', has: (evs) => evs.some((e) => e.kind === 'W'), drives: 'write -> magenta dye + write-axis swing + tip push + swirl', evidence: [['fluid-gpu.js', /JT\.w \+= tok/], ['waves.js', /gw \?\? 1/], ['fluid-gpu.js', /if \(kind !== 'R'\) \{ const d0/]] },
  { key: 'tr_think', name: 'think', has: (evs) => evs.some((e) => e.kind === 'T'), drives: 'think -> write-like push: arm turn rate + write axes + tip paddle / pierce forcing + rings (no dye, no dots)', evidence: [['fluid-gpu.js', /if \(kind === 'T'\) return \{ compacted: false/], ['waves.js', /this\.rateOf\('T', this\.t, true\)/]] },
  { key: 'tr_tools', name: 'tool calls', has: anyA((a) => a.tools && a.tools.length), drives: 'tool call, no later call yet -> tool wait: calm inner swirl (states.js, liquid)', evidence: [['replay.js', /tools: p\.tools\.map/], ['states.js', /const tl = last && last\.kind === 'W' \? toolsOf/]], absent: [['waves.js', /\.tools\b/]] },   // s43
  { key: 'tr_tokens', name: 'tokens', has: (evs) => evs.some((e) => e.tok > 0), drives: 'tokens -> dye amount + wave size + dot count', evidence: [['fluid-gpu.js', /Math\.sqrt\(tok \/ 20000\)/], ['waves.js', /export const epiTok/], ['fluid-gpu.js', /const dotsFor = \(tok\)/]] },
  { key: 'tr_prefill', name: 'prefill', has: anyA((a) => a.prefill > 0), drives: 'prefill - cached = read size -> cyan dye + read axis', evidence: [['replay.js', /cl\(pre - ca, 20\)/]] },
  { key: 'tr_cached', name: 'cached', has: anyA((a) => a.cached > 0), drives: 'cached -> shrinks the read (prefill - cached); not drawn itself', evidence: [['replay.js', /cl\(pre - ca, 20\)/]] },
  { key: 'tr_output', name: 'output', has: anyA((a) => a.output > 0), drives: 'output = write size -> magenta dye + write axis + tip push', evidence: [['replay.js', /tok: cl\(out, 10\)/]] },
  { key: 'tr_dur', name: 'duration', has: (evs) => evs.some((e) => e.dur > 0), drives: 'duration -> how long a write swirls, dyes and rings', evidence: [['fluid-gpu.js', /const d0 = Math\.max\(0\.2 \/ evSp\(\), \(durMs \|\| 1000\) \/ 1000\)/], ['replay.js', /dur_ms/]] },
  { key: 'tr_gaps', name: 'gaps', has: (evs) => evs.length > 1, drives: 'gap -> calm / ring-down + idle drift: grey, dye settles (states.js, liquid; playback compresses idle gaps to 20 s, the drift uses the true gap)', evidence: [['replay.js', /GAP_CAP = 20/], ['waves.js', /\(1 - idle\)/], ['states.js', /this\.driftT = quiet \?/]] },
  { key: 'tr_ctx', name: 'context', has: anyA((a) => a.prefill > 0), drives: OVERLAY_ONLY, evidence: [['debugstate.js', /const ctxOf = /]], absent: [['waves.js', /ctxOf/], ['fluid-gpu.js', /ctxOf/]] },
  // s43: looping, dwelling and focus change DRIVE the orb's working states (states.js, under ?liquid=1); effort, motion and spread stay overlay-only
  ...((DRV) => ['effort', 'focus', 'motion', 'spread', 'looping', 'dwelling'].map((k) => ({ key: k, name: k, signal: true, has: anyA((a) => a.prefill != null || a.output != null), drives: DRV[k] ? DRV[k][0] : OVERLAY_ONLY, evidence: [['sessionsig.js', /export const SIGNALS/]].concat(DRV[k] ? [['states.js', DRV[k][1]]] : []), ...(DRV[k] ? null : { absent: [['waves.js', /sessionsig/], ['states.js', new RegExp('\\.' + k + '\\b')]] }) })))({
    focus: ['focus change (p <= .1) -> one ripple ring (states.js, liquid)', /s\.noiseP <= L\.ripple\.pMax/], looping: ['looping (the same calls repeating) -> a quiet eddy in the liquid (states.js; needs 8 calls and 4 high readings in a row)', /smoothstep\(L\.vortex\.lo, L\.vortex\.hi, held\)/], dwelling: ['dwelling -> faster idle settle (states.js, liquid)', /this\.settleRate = 1 \+ dw/] }),
];
export const channelsPresent = (evs) => TRACES.filter((c) => c.has(evs || [])).map((c) => c.name);
// the live value of every channel (null = nothing yet) for the TRACES rows and their sparklines
export function traceValues(evs, t, M, tracker, rate1) {
  const last = (f) => { let b = null, ta = -1e18; for (const e of evs || []) { if (!(e.ta <= t)) continue; const a = agentOf(e); if (a && f(a) != null && e.ta >= ta) { ta = e.ta; b = f(a); } } return b; };
  let end = null; for (const e of evs || []) if (e.ta <= t) end = Math.max(end == null ? -1e18 : end, e.ta + (e.dur || 0));
  const V = { tr_read: M.read.rate, tr_write: M.write.rate, tr_think: M.think.rate, tr_tools: M.tool.n60, tr_tokens: rate1, tr_prefill: last((a) => (a.prefill > 0 ? a.prefill : null)), tr_cached: last((a) => (a.prefill > 0 ? a.cached || 0 : null)), tr_output: last((a) => (a.output > 0 ? a.output : null)), tr_dur: M.lat.s, tr_gaps: end == null ? null : Math.max(0, t - end), tr_ctx: M.ctx.tokens };
  for (const k of ['effort', 'focus', 'motion', 'spread', 'looping', 'dwelling']) V[k] = tracker && tracker.cur ? tracker.cur[k] : null; return V;
}
// ---- layout: the HUD band is a top band; the side stacks start under it. Rects in px: { left, top, width, height, right, bottom }
export const hudBigPx = (w, compact) => (compact ? 20 : w >= 1700 ? 40 : w >= 1400 ? 34 : w >= 1200 ? 30 : 26);
// the calm orb's REAL projected radius in px: minimal-mode framing (camfit.js frameRpx, the same numbers as framing.test.mjs): ~44 % of the short side across, centred
const D_OUT = 2.06;
export function orbCalmR(w, h) {
  const Rpx = frameRpx(w, h, 0.5308, true), hx = Math.min(w / 2, FITD.frame * Rpx), hy = Math.min(h / 2, FITD.frame * Rpx);
  const m = Math.max(1.7 * Rpx / hy, 1.7 * Rpx / hx, D_OUT * Rpx / Math.min(hx, hy)), k = fitTarget(m);
  return Rpx * k;
}
export const HUD_GLOW = 24;   // the tile glow (box-shadow 22 px + 4 spread) bleeds this far outside a tile
// s27 (Depth #8): NO tile ever sits in the central zone over the calm orb: CLEAR = the orb's radius + glow, at least 14 % of the width, on each side of the centre line.
// Tiles go in a TOP band split into a left group (4) and a right group (3) with the central zone empty, when the band fits above the orb and each tile is >= MIN_TW wide; otherwise they split into a left column (4) and a right column (3) at the screen edges.
// Side-mode tiles shrink (down to 44 px) so the text stacks keep >= 55 % of the height (no push off-screen at heights <= 450 px).
export const MIN_TW = 76, clearHalf = (w, R) => Math.max(R + HUD_GLOW, 0.14 * w);
// s45 (owner 12-03): top0 = where the band starts; when the F3 tab bar is shown the band starts UNDER it (hudTop), so the tab names never cover the tiles
export const hudTop = (tabs) => (tabs ? TAB_H + 6 : 6);
export function hudLayout(w, h, compact = false, top0 = 6) {
  const hh = compact ? HUD_H_COMPACT : HUD_H, gap = 6, n = TILE_KEYS.length, nl = Math.ceil(n / 2), nr = n - nl, R = orbCalmR(w, h), orb = { left: w / 2 - R, right: w / 2 + R, top: h / 2 - R, bottom: h / 2 + R }, rect = (l, t, tw, th) => ({ left: l, top: t, width: tw, height: th, right: l + tw, bottom: t + th });
  const big = hudBigPx(w, compact), half = clearHalf(w, R), sideW = w / 2 - half - 6, twL = Math.floor((sideW - gap * (nl - 1)) / nl);
  if (top0 + hh + HUD_GLOW <= orb.top && twL >= MIN_TW) {
    const tw = twL, bg = Math.min(big, Math.max(16, Math.floor((tw - 12) / 3.1))), tiles = TILE_KEYS.map((k, i) => ({ key: k, ...(i < nl ? rect(6 + i * (tw + gap), top0, tw, hh) : rect(w - 6 - (n - i) * tw - (n - i - 1) * gap, top0, tw, hh)) }));
    return { mode: 'top', band: rect(6, top0, w - 12, hh), tiles, big: bg, orb, stackTop: top0 + hh + 6, clear: half };
  }
  const colW = Math.max(60, Math.min(170, Math.floor(w / 2 - R - HUD_GLOW - 12))), hs = Math.max(44, Math.min(hh, Math.floor((0.45 * h - top0) / nl) - gap)), bigS = hs < hh ? Math.max(14, Math.min(big, Math.round(big * hs / hh))) : big;
  const tiles = TILE_KEYS.map((k, i) => ({ key: k, ...(i < nl ? rect(6, top0 + i * (hs + gap), colW, hs) : rect(w - 6 - colW, top0 + (i - nl) * (hs + gap), colW, hs)) }));
  const bottom = Math.max(...tiles.map((t) => t.bottom));
  return { mode: 'side', band: rect(6, top0, w - 12, bottom - top0), tiles, big: bigS, orb, stackTop: bottom + 6, clear: half };
}
export const fmtTile = (key, v) => num(BY[key], v);
