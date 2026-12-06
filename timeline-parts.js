// lab11/timeline-parts.js: what is ACTIVE at the playhead, by part (body / fast brain / factory / mind), from the REAL events only. PURE (no DOM), tested by timeline-parts.test.mjs.
//   body    the agent's actions (S.actions, controller or fast tier) and the body rows of parts-data (a body call, a world change, speech)
//   fast    a fast-tier model call in progress, and the fast rows of parts-data (reflex decisions, input the reflex layer reacts to)
//   factory the router rows of parts-data (programs started / finished, cards, builder work)
//   mind    a deep or builder model call in progress (S.calls with tier other than 'fast')
// Truth rule: a part is named active only while a real event of that part is inside its hold window; the mind is "quiet" only as ONE line among the four, never as the whole story.
export const HOLD = { body: 1.2, fast: 2.5, router: 5 };
export const LONG_THINK_S = 10;
export const PART_COL = { body: '#d9cfc0', fast: '#2dd4bf', router: '#a78bfa', mind: '#ff3ddf' };   // body = a warm neutral (not yellow), fast = the teal of delegating, factory = the purple of planning, mind = the magenta of writing
export const PART_NAME = { body: 'Body', fast: 'Fast brain', router: 'Factory', mind: 'Mind' };
const WORLD_KIND = { mining: 1, building: 1, crafting: 1, combat: 1 };
const ACT_WORD = { place: 'placing blocks', dig: 'digging', equip: 'equipping an item', walk_to: 'walking', run: 'running', stop: 'stopping', hold: 'talking' };
const KIND_WORD = { mining: 'digging', building: 'placing blocks', crafting: 'crafting', combat: 'fighting', movement: 'moving', chat: 'talking' };
const failed = (e) => e.result === 'error' || e.result === 'cancelled' || e.result === 'timeout' || e.ok === false;
const lastAtOrBefore = (arr, t, key) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if ((key ? arr[m][key] : arr[m]) <= t) lo = m + 1; else hi = m; } return lo - 1; };
// parts-data json { rows: [[t_s, part 0 body | 1 fast | 2 router, w, span_s]] } -> { body: [t], fast: [t], router: [t], bodyW, ... } (sorted times; a row's span is kept for fast: a fast call holds its duration)
export function loadParts(j) {
  if (!j || j.v !== 1 || !Array.isArray(j.rows)) return null;
  const P = { body: [], fast: [], router: [], fastEnd: [] };
  for (const r of j.rows) { const k = ['body', 'fast', 'router'][r[1]]; if (!k) continue; P[k].push(r[0]); if (k === 'fast') P.fastEnd.push(r[0] + (r[3] || 0)); }
  return P;
}
const actionWordOf = (e) => ACT_WORD[e.act] || KIND_WORD[e.kind] || 'acting';
// -> { body, fast, router, mind: { on, text } , lines: [{ part, name, on, text }], text } for the playhead t. S.actions / S.calls are time-sorted (timeline-core prep); P may be null (no parts-data: fast and factory are then not claimed either way and are left out)
export function partsAt(S, P, t) {
  const out = {}, A = (S && S.actions) || [], calls = (S && S.calls) || [];
  // body: the latest action that has started and is still inside max(its duration, HOLD.body); think / chat-hold of the deep tier is the mind, not the body
  let b = null; if (A.length) { for (let i = lastAtOrBefore(A, t, 't'), n = 0; i >= 0 && n < 40; i--, n++) { const e = A[i]; if (t - e.t > 40) break; if (e.kind === 'think') continue; if (t <= e.t + Math.max(e.dur || 0, HOLD.body)) { b = e; break; } } }
  let bodyRow = false; if (P && P.body.length) { const i = lastAtOrBefore(P.body, t); bodyRow = i >= 0 && t - P.body[i] <= HOLD.body; }
  out.body = b ? { on: true, text: actionWordOf(b) + (failed(b) ? ' (failed)' : '') } : bodyRow ? { on: true, text: 'acting in the world' } : { on: false, text: 'still' };
  // calls: tier 'fast' = the fast brain; any other tier = the mind. A call is live from its start for max(dur, 0.3) s.
  let fastCall = null, mindCall = null; for (let i = lastAtOrBefore(calls, t, 't'), n = 0; i >= 0 && n < 12; i--, n++) { const c = calls[i]; if (t >= c.t + Math.max(0.3, +c.dur || 0)) continue; if (c.tier === 'fast') { if (!fastCall) fastCall = c; } else if (!mindCall) mindCall = c; }
  if (P) { const i = lastAtOrBefore(P.fast, t); const row = i >= 0 && (t - P.fast[i] <= HOLD.fast || t <= P.fastEnd[i]); out.fast = fastCall ? { on: true, text: 'choosing the next move' } : row ? { on: true, text: 'reflex decisions' } : { on: false, text: 'idle' };
    const r = lastAtOrBefore(P.router, t); out.router = r >= 0 && t - P.router[r] <= HOLD.router ? { on: true, text: 'working through programs and cards' } : { on: false, text: 'idle' }; }
  else if (fastCall) out.fast = { on: true, text: 'choosing the next move' };
  out.mind = mindCall ? { on: true, text: +mindCall.dur >= LONG_THINK_S ? 'planning (a long think)' : 'thinking' } : { on: false, text: 'quiet' };
  out.lines = ['body', 'fast', 'router', 'mind'].filter((k) => out[k]).map((k) => ({ part: k, name: PART_NAME[k], on: out[k].on, text: out[k].text }));
  out.active = out.lines.filter((l) => l.on);
  out.text = out.active.length ? out.active.map((l) => l.name + ': ' + l.text).join(' · ') + (out.mind.on ? '' : ' · Mind: quiet') : 'Nothing is running right now: no action, no reflex, no program, no model call.';
  out.rows = out.active.length ? out.active.map((l) => l.name + ': ' + l.text).concat(out.mind.on ? [] : ['Mind: quiet']) : [out.text];   // one short line per part (the active ones, then the mind when it is quiet); the card puts the explanation on its own line below
  return out;
}
// the droplets: a real world action's RESULT arriving in (a, b]: [{ t, bad }]. Only world kinds (mining / building / crafting / combat) answer; the result lands when the action ends (capped at 1.5 s)
export function dropletsBetween(S, a, b) {
  const A = (S && S.actions) || [], out = []; if (!(b > a) || b - a > 2) return out;
  for (const e of A) { if (!WORLD_KIND[e.kind]) continue; const r = e.t + Math.min(Math.max(e.dur || 0, 0), 1.5); if (r > a && r <= b) out.push({ t: r, bad: failed(e) }); if (e.t > b) break; }
  return out;
}
// the VIDEO line at the playhead: what the agent is doing right now, in plain words, from the real action in progress (its `what` enum when the trace has one, else its act / kind). -> { text, event }: the action in progress; else the model call in progress; else a pause just after the last action; else waiting (event null)
const WHAT_LINE = { till: 'Tilling the soil', plant_wheat: 'Planting wheat', plant: 'Planting seeds', water: 'Placing water', fill: 'Filling the bucket', pickup: 'Picking things up', dig: 'Digging', place: 'Placing blocks', craft: 'Crafting', equip: 'Taking out a tool', walk: 'Walking' };
const ACT_LINE = { place: 'Placing blocks', dig: 'Digging', craft: 'Crafting', equip: 'Taking out a tool', walk_to: 'Walking', run: 'Running a program', stop: 'Stopping', open: 'Opening something', eat: 'Eating' };
const KIND_LINE = { mining: 'Digging', building: 'Placing blocks', crafting: 'Crafting', combat: 'Fighting', movement: 'Moving', chat: 'Telling its owner something' };
export const PAUSE_S = 12;
const lineOf = (e) => WHAT_LINE[e.what] || (e.kind === 'chat' ? KIND_LINE.chat : ACT_LINE[e.act] || KIND_LINE[e.kind] || 'Acting');
export function videoLineAt(S, t) {
  const A = (S && S.actions) || [];
  for (let i = lastAtOrBefore(A, t, 't'), n = 0; i >= 0 && n < 40; i--, n++) { const e = A[i]; if (t - e.t > 40) break; if (e.kind === 'think') continue;
    if (t <= e.t + Math.max(e.dur || 0, HOLD.body)) return { text: lineOf(e), event: e }; }
  const calls = (S && S.calls) || []; for (let i = lastAtOrBefore(calls, t, 't'), n = 0; i >= 0 && n < 12; i--, n++) { const c = calls[i]; if (t < c.t + Math.max(0.3, +c.dur || 0)) return { text: c.tier === 'fast' ? 'Choosing its next move' : 'Thinking it over', event: c }; }   // no action: a model call in progress is what it is doing
  for (let i = lastAtOrBefore(A, t, 't'), n = 0; i >= 0 && n < 40; i--, n++) { const e = A[i]; if (e.kind === 'think') continue; if (t - (e.t + (e.dur || 0)) <= PAUSE_S) { const w = lineOf(e); return { text: 'Pausing after: ' + w.charAt(0).toLowerCase() + w.slice(1), event: e }; } break; }
  return { text: 'Waiting: no action is running', event: null };
}
export const isGame = (S) => !!(S && S.actions && S.actions.length);
