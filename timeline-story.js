// lab11/timeline-story.js: how the session timeline DELIVERS its content to a first-time viewer (design pass 12-03). PURE logic, no DOM (tested by timeline-story.test.mjs).
//   hookFor / sessionCard   the one-line hook and the plain card for each session (no ids, no research jargon, no product or vendor names)
//   bestMoment              where the page opens: the densest real mining / building / crafting stretch of a play session (else the interesting window)
//   captionAt               a short plain caption for what the agent is doing AT the playhead, from REAL events only (actions, tool calls, model calls); null when nothing is happening
//   eventsBetween           the real events that START in (a, b]: they pulse the lane they belong to
//   keyMoments / tourPlan   the captioned key moments (the strip) and the <= 60 s tour built from them
// Truth rule: a caption or a pulse is only ever produced from an event that is in the data at that time. Nothing is invented to look busy.
const HAS_VIDEO_ID = /^footage-/;   // the bundle carries `video` only for the recorded-footage sessions; the index does not say so, so the card relies on the id convention (timeline-video.js reads the real field)
export const hasVideo = (e) => !!(e && (e.has_video || HAS_VIDEO_ID.test(e.id)));
const isPlay = (e) => !!e && /_play$/.test(e.lane_class || ''), isMind = (e) => !!e && /_mind$/.test(e.lane_class || '');
const dur = (s) => (s >= 5400 ? (s / 3600).toFixed(1) + ' h' : s >= 3600 ? '1 h ' + Math.round((s - 3600) / 60) + ' min' : s >= 90 ? Math.round(s / 60) + ' min' : Math.round(s) + ' s');
export const DEFAULT_SESSION = 'footage-farm3';
export const DEFAULT_ORDER = ['footage-farm3', 'footage-s2'];   // the first one present in the index opens by default (the public copy may hold some sessions back)
export const DEFAULT_HOOK = 'An AI agent playing a block-building game. The orb shows its mind at work.';
// the one-line hook above the stage, by session kind
export function hookFor(e) {
  if (!e) return DEFAULT_HOOK;
  if (isPlay(e)) return DEFAULT_HOOK;
  if (isMind(e)) return 'An AI agent that plays a block-building game, thinking: the orb shows its mind at work.';
  if (e.lane_class === 'coding' || e.demo) return 'An AI agent writing software. The orb shows its mind at work.';
  if (e.lane_class === 'ops') return 'An AI agent running operations tasks. The orb shows its mind at work.';
  return 'An AI agent at work. The orb shows its mind at work.';
}
export const HOOK_SUB = 'See when an AI is thinking or acting: the orb swells as it thinks and ripples as it acts.';
// the card for the picker: { name, desc, badge, dur, order, group }; sorted by order (best story first). Each card says what you will see, in one line (no two cards read alike).
const TOP_WORD = { editing: 'editing', debugging: 'debugging', gathering: 'gathering', building: 'building', following_instructions: 'following instructions', running_commands: 'running commands', delegating: 'delegating', reviewing: 'reviewing', planning: 'planning', reading_code: 'reading code', searching: 'searching' };
const topWord = (e) => { const m = (e.mix || [])[0]; return m ? TOP_WORD[m.activity] || String(m.activity).replace(/_/g, ' ') : ''; };
export function sessionCard(e) {
  const d = dur(e.t1 - e.t0), n = e.calls ? e.calls + ' model calls' : '';
  if (e.id === 'footage-farm3') return { name: 'Watch it play: a farm', desc: 'It tills, plants and harvests wheat; watch the orb as it thinks.', badge: 'video', dur: d, order: 0, group: 'Games' };
  if (e.id === 'footage-s2') return { name: 'Mines and builds', desc: 'Digs and places blocks while the orb swells as it thinks.', badge: 'video', dur: d, order: 1, group: 'Games' };
  if (e.id === 'footage-farm1') return { name: 'Builds a farm, second run', desc: 'It clears a plot and sets the water, then goes for wood and stone.', badge: 'video', dur: d, order: 1.1, group: 'Games' };
  if (e.id === 'footage-farm2') return { name: 'Builds a farm, third run', desc: 'A slow start: the water goes down only after 26 minutes.', badge: 'video', dur: d, order: 1.2, group: 'Games' };
  if (isPlay(e)) return { name: 'A longer play session', desc: 'Played live, orb only: no recording of the screen.', badge: '', dur: d, order: 2, group: 'Games' };
  if (isMind(e) && e.focus === 'play') return { name: 'Its thinking, while playing', desc: 'What it weighed up between moves.', badge: '', dur: d, order: 3, group: 'Games' };
  if (isMind(e)) return { name: 'Tinkering' + (topWord(e) ? ': ' + topWord(e) : ''), desc: 'Working on its own code, not playing' + (n ? ' (' + n + ')' : '') + '.', badge: '', dur: d, order: 5, group: 'Software and operations' };
  if (e.demo) return { name: 'Coding in 3 minutes', desc: 'The quickest look at an agent editing code.', badge: '', dur: d, order: 4, group: 'Software and operations' };
  if (e.lane_class === 'coding') return { name: 'A software session', desc: 'Hours of writing and testing code' + (n ? ' (' + n + ')' : '') + '.', badge: '', dur: d, order: 4, group: 'Software and operations' };
  if (e.lane_class === 'ops') return { name: 'An operations session', desc: 'Running commands and checks' + (n ? ' (' + n + ')' : '') + '.', badge: '', dur: d, order: 6, group: 'Software and operations' };
  if (e.lane_class === 'games_dev') return { name: 'Building a game', desc: 'Days of work on a game, with helpers' + (n ? ' (' + n + ')' : '') + '.', badge: '', dur: d, order: 7, group: 'Software and operations' };
  return { name: 'A work session', desc: 'An AI agent at work.', badge: '', dur: d, order: 8, group: 'Software and operations' };
}
export const cardsFor = (sessions) => sessions.map((e) => ({ id: e.id, ...sessionCard(e), video: hasVideo(e) })).sort((a, b) => a.order - b.order);

// ---------- real-event captions ----------
const WORLD = { mining: 'mining', building: 'building', crafting: 'crafting', combat: 'fighting' };
const TOOL_WORDS = { Read: 'reading', Grep: 'searching', Glob: 'searching', LS: 'looking around', Edit: 'editing', MultiEdit: 'editing', Write: 'writing', NotebookEdit: 'editing', Bash: 'running a command',
  Agent: 'delegating', Task: 'delegating', SendMessage: 'messaging a helper', WebFetch: 'reading the web', WebSearch: 'searching the web', browser: 'using a browser', tracker: 'updating its notes', TodoWrite: 'updating its notes', ToolSearch: 'looking up a tool' };
export const toolWord = (n) => TOOL_WORDS[n] || 'using a tool';
export const actionWord = (e) => WORLD[e.kind] || (e.kind === 'think' ? 'thinking' : e.kind === 'movement' ? 'moving' : e.kind === 'chat' ? 'chatting' : String(e.act || e.kind || 'acting').replace(/_/g, ' '));
const failed = (e) => e.result === 'error' || e.result === 'cancelled' || e.result === 'timeout' || e.ok === false;
const lastAtOrBefore = (arr, t, key = 't') => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m][key] <= t) lo = m + 1; else hi = m; } return lo - 1; };
const CAP_HOLD = 1.6;   // a short action keeps its caption this long after it starts (so it can be read), and never longer than that
// -> { text, lane: 'actions'|'tools'|'calls', kind, key } | null.  `key` identifies the event (a new key = a new caption)
export function captionAt(S, t) {
  if (!S) return null;
  if (S.actions && S.actions.length) {
    const A = S.actions; let best = null;
    for (let i = lastAtOrBefore(A, t); i >= 0 && t - A[i].t < 40; i--) { const e = A[i]; const end = Math.max(e.t + CAP_HOLD, e.t + (e.kind === 'think' ? e.dur : Math.min(e.dur, CAP_HOLD)));
      if (t > end) { if (t - e.t > 40) break; continue; }
      if (WORLD[e.kind]) { const c = { text: WORLD[e.kind] + (failed(e) ? ' (failed)' : ''), lane: 'actions', kind: e.kind, key: 'a' + e.t + e.act, rank: 3 }; if (!best || c.rank > best.rank) best = c; }
      else if (e.kind === 'think') { const c = { text: 'thinking…', lane: 'calls', kind: 'think', key: 'k' + e.t, rank: 2 }; if (!best || c.rank > best.rank) best = c; }
      else if (e.kind === 'movement' && e.tier !== 'controller' && e.act === 'run') { const c = { text: 'moving' + (failed(e) ? ' (blocked)' : ''), lane: 'actions', kind: 'movement', key: 'm' + e.t, rank: 1 }; if (!best || c.rank > best.rank) best = c; } }
    if (best) return { text: best.text, lane: best.lane, kind: best.kind, key: best.key };
    const calls = S.calls || [], k = lastAtOrBefore(calls, t);   // no action caption: a model call in progress is real "thinking" (the orb is answering it)
    if (k >= 0 && t < calls[k].t + Math.max(0.3, +calls[k].dur || 0)) return { text: 'thinking\u2026', lane: 'calls', kind: 'think', key: 'k' + calls[k].t };
    return null;
  }
  const calls = S.calls || [], k = lastAtOrBefore(calls, t);
  const tl = S.tools || [], j = lastAtOrBefore(tl, t);
  if (j >= 0 && t - tl[j].t < CAP_HOLD) { const e = tl[j]; return { text: (TOOL_WORDS[e.name] || 'using a tool') + (failed(e) ? ' (failed)' : ''), lane: 'tools', kind: 'tool', key: 'x' + e.t + e.name }; }
  if (k >= 0 && t < calls[k].t + Math.max(0.3, +calls[k].dur || 0)) return { text: 'thinking…', lane: 'calls', kind: 'think', key: 'k' + calls[k].t };
  return null;
}
// the real events starting in (a, b] (a <= b, a short interval): [{ lane, key }]. Only a forward step of the playhead is a pulse; a jump or a drag is not "the agent acting".
export function eventsBetween(S, a, b) {
  if (!S || !(b > a) || b - a > 2) return [];
  const out = [], inR = (x) => x > a && x <= b;
  for (const c of S.calls || []) { if (c.t > b) break; if (inR(c.t)) out.push({ lane: 'calls', key: 'k' + c.t, kind: 'call', read: c.fresh > 0 }); }
  if (S.actions && S.actions.length) { for (const e of S.actions) { if (e.t > b) break; if (inR(e.t) && e.kind !== 'think' && (e.tier !== 'controller' || WORLD[e.kind])) out.push({ lane: 'actions', key: 'a' + e.t + e.act, kind: e.kind }); } }
  else for (const e of S.tools || []) { if (e.t > b) break; if (inR(e.t)) out.push({ lane: 'tools', key: 'x' + e.t + e.name, kind: 'tool' }); }
  return out;
}

// the plain live feed (sessions without video): the newest `n` real events that STARTED in the last `span` s, newest first, generic words only; a run of the same word is one line with a count.
// -> [{ t, text, kind: 'think'|'tool'|'work'|'move', fail }]
export function feedItems(S, t, n = 7, span = 60) {
  if (!S) return []; const out = [];
  for (const c of S.calls || []) { if (c.t > t) break; if (c.t > t - span) out.push({ t: c.t, text: 'thinking\u2026', kind: 'think', fail: false }); }
  if (S.actions && S.actions.length) { for (const e of S.actions) { if (e.t > t) break; if (e.t <= t - span || e.kind === 'think' || e.kind === 'chat' || (e.tier === 'controller' && !WORLD[e.kind])) continue; out.push({ t: e.t, text: actionWord(e), kind: WORLD[e.kind] ? 'work' : 'move', fail: failed(e) }); } }
  else for (const e of S.tools || []) { if (e.t > t) break; if (e.t > t - span) out.push({ t: e.t, text: toolWord(e.name), kind: 'tool', fail: failed(e) }); }
  out.sort((a, b) => b.t - a.t); const merged = [];
  for (const x of out) { const p = merged.at(-1); if (p && p.base === x.text && p.kind === x.kind && p.fail === x.fail) { p.n++; p.text = x.text + ' \u00d7' + p.n; } else merged.push({ ...x, base: x.text, n: 1 }); }
  return merged.slice(0, n).map(({ base, n: k, ...r }) => r);
}

// ---------- where to open ----------
// densest 24 s stretch of real mining / building / crafting actions (ok or not); opens a few seconds before, so the first caption is the agent deciding. null when the session has none.
export function bestMoment(S) {
  if (!S || !S.actions) return null;
  const W = S.actions.filter((e) => WORLD[e.kind] && e.kind !== 'combat'); if (W.length < 4) return null;
  let best = null; for (let i = 0; i < W.length; i++) { let j = i; while (j < W.length && W[j].t - W[i].t < 24) j++; const n = j - i, bad = W.slice(i, j).filter(failed).length, sc = n - 0.5 * bad; if (!best || sc > best.sc) best = { sc, n, t: W[i].t }; }
  return best && best.n >= 4 ? { t: Math.max(S.lo, best.t - 6), n: best.n } : null;
}

// ---------- key moments + the tour ----------
const ISPLAY = (S) => !!(S && S.actions && S.actions.length);
// plain-words caption for a computed moment (timeline-core moments(): burst / thrash / stuck / errors / idle); the jargon label stays in the Details view
export function momentCaption(m, S) {
  const play = ISPLAY(S);
  switch (m.kind) {
    case 'milestone': return [{ dt: 0, v: `On ${w}: ${m.caption}.`, o: 'Each action pushes the orb\'s skin; a droplet lands when the world answers.' }];
    case 'burst': return play ? 'It makes many decisions in a row' : 'A burst of quick steps';
    case 'errors': return m.t0 - S.lo < 60 ? 'A shaky start: its first actions fail' : play ? 'A run of failed actions' : 'A run of failed tool calls';
    case 'stuck': return 'It gets stuck, then backs up';
    case 'thrash': return 'Raters saw frantic activity';
    case 'idle': return 'A long pause';
    default: return 'A moment worth a look';
  }
}
// clusters of real world actions (mining / building / crafting) in a play session: { t0, t1, n, kinds }
export function actionClusters(S, gap = 8, min = 4) {
  if (!ISPLAY(S)) return []; const W = S.actions.filter((e) => WORLD[e.kind] && e.kind !== 'combat'), out = [];
  for (const e of W) { const c = out.at(-1); if (c && e.t - c.t1 < gap) { c.t1 = Math.max(c.t1, e.t + e.dur); c.n++; c.kinds[e.kind] = (c.kinds[e.kind] || 0) + 1; } else out.push({ t0: e.t, t1: e.t + e.dur, n: 1, kinds: { [e.kind]: 1 } }); }
  return out.filter((c) => c.n >= min);
}
// the world-measured milestones the the game agent lane logs (S.milestones: [{ t, name }]) in plain words
export const MILESTONE_LABEL = { goal_given: 'It is given the goal', first_tilled_block: 'First soil tilled', water_placed: 'Water placed', first_seed_planted: 'First wheat planted', first_harvest: 'First harvest', followup: 'A follow-up request arrives', nudge: 'It is nudged to carry on' };
// a session with real milestones: its key moments ARE those milestones (events at the same moment, within 10 s, share one chip), at most `max`, thinned evenly (first and last kept) when there are more
export function milestoneMoments(S, max = 6) {
  const ms = ((S && S.milestones) || []).filter((m) => MILESTONE_LABEL[m.name] && m.t >= S.lo && m.t <= S.hi).sort((a, b) => a.t - b.t), g = [];
  for (const m of ms) { const c = g.at(-1); if (c && m.t - c.t < 10) c.names.push(m.name); else g.push({ t: m.t, names: [m.name] }); }
  let pick = g; if (g.length > max) { pick = []; for (let i = 0; i < max; i++) pick.push(g[Math.round(i * (g.length - 1) / (max - 1))]); }
  return pick.map((c) => ({ t: Math.max(S.lo, c.t - 3), t0: c.t, t1: c.t + 8, caption: c.names.map((n) => MILESTONE_LABEL[n]).join(' + '), kind: 'milestone', names: c.names, score: 2 }));
}
// <= max captioned moments, chronological, at least `sep` s apart: [{ t, t0, t1, caption, kind }]. Real clusters first (they are the visible story), then the computed moments by score.
export function keyMoments(S, ms, max = 5, sep = 45, minT = 0) {
  if (S && S.milestones && S.milestones.length) { const mm = milestoneMoments(S, Math.max(max, 6)).filter((m) => m.t >= S.lo + minT); if (mm.length) return mm; }
  const pool = [];
  for (const c of actionClusters(S)) { const k = c.kinds.building ? 'building' : 'mining'; pool.push({ t: Math.max(S.lo, c.t0 - 4), t0: c.t0, t1: c.t1, caption: k === 'building' ? 'It mines and builds' : 'It mines for a while', kind: 'work', score: 1.2 + Math.min(0.5, c.n / 40) }); }
  for (const m of ms || []) pool.push({ t: m.t0, t0: m.t0, t1: m.t1, caption: momentCaption(m, S), kind: m.kind, score: m.score });
  for (const p of pool) if (p.kind === 'errors') p.score *= 0.85;   // a run of failures is real, but the good stretches lead the story
  pool.sort((a, b) => b.score - a.score || a.t - b.t); const kept = [];
  for (const p of pool) { if (kept.length >= max) break; if (p.t < S.lo + minT) continue; if (kept.some((k) => Math.abs(k.t - p.t) < sep)) continue; kept.push(p); }
  return kept.sort((a, b) => a.t - b.t);
}
// ---------- the opening clip + the 60-second story ----------
// OPENING: for the recorded session a hand-picked stretch where the agent visibly acts AND the orb visibly reacts, found from the trace: it is crossing the water (movement actions the whole time, video motion high),
// and at 0:29 a long model call starts (1,994 tokens written over 50 s), which is the orb's swell + a skin ripple (orb model: swell 0 -> 0.5, skin energy 0 -> 3.2). Every sentence below is checked against the data by timeline-story.test.mjs.
// A beat is { dt: seconds after the step starts, v: what to look at on the video (or the Right-now feed), o: what to look at on the orb }; the latest beat whose dt has passed is on screen.
export const OPENING = {
  'footage-s2': { t: 27, dur: 15, title: 'It is on the move, then it starts to think', beats: [
    { dt: 0, v: 'The agent is moving through the world.', o: 'Mind: quiet, no model call is running. Only the body moves.' },
    { dt: 2.1, v: 'It keeps moving while it thinks.', o: 'It starts to think: watch the orb swell and its skin ripple.' } ] },
};
OPENING['footage-farm3'] = { t: 376, dur: 15, title: 'It tills the ground, then thinks', beats: [
  { dt: 0, v: 'The agent tills the ground with its hoe, block after block.', o: 'Mind: quiet, no model call is running. The body is tilling.' },
  { dt: 9.1, v: 'The tilling has stopped: it is deciding what to do next.', o: 'A short thought starts: watch the orb swell.' },
  { dt: 13.6, v: 'It has stopped moving.', o: 'A long write begins and the orb swells further.' } ] };
export const STORY = {
  'footage-farm3': [
    { t: 376, dur: 15, caption: 'It tills the ground', kind: 'work', beats: OPENING['footage-farm3'].beats },
    { t: 937, dur: 15, caption: 'It plants wheat', kind: 'work', beats: [
      { dt: 0, v: 'The agent takes out its seeds and starts planting.', o: 'Mind: quiet, the last long write has ended. The body plants.' },
      { dt: 4, v: 'It walks around the plot.', o: 'Mind: still quiet, no model call. The body walks.' },
      { dt: 9.2, v: 'It keeps walking around the plot.', o: 'A long write starts and the orb swells.' } ] },
    { t: 1486, dur: 15, caption: 'It harvests', kind: 'work', beats: [
      { dt: 0, v: 'The agent stands among the grown wheat.', o: 'The orb is still swollen: a long write is about to end.' },
      { dt: 2.8, v: 'It breaks the ripe wheat and puts seeds back: look at the plot.', o: 'Each action shows as a label on the video.' },
      { dt: 12.4, v: 'It tells its owner what it did.', o: 'It reads new input: a faint cyan haze spreads over the orb.' } ] },
    { t: 1640, dur: 15, caption: 'Standing by the farm', kind: 'calm', beats: [
      { dt: 0, v: 'The agent stands by the farm. No action is running.', o: 'No model call and no action are running.' },
      { dt: 8, v: 'Still standing by the farm.', o: 'Still no model call and no action.' } ] },
  ],
  'footage-s2': [
    { t: 27, dur: 15, caption: 'It starts to think', kind: 'think', beats: OPENING['footage-s2'].beats },
    { t: 121, dur: 15, caption: 'Between thoughts', kind: 'calm', beats: [
      { dt: 0, v: 'It keeps walking across the hillside.', o: 'Mind: quiet, no model call is running.' },
      { dt: 8, v: 'Still walking.', o: 'Mind: still quiet, no model call is running.' } ] },
    { t: 286, dur: 15, caption: 'It reads, then builds', kind: 'work', beats: [
      { dt: 0, v: 'The agent looks out over the grass and trees.', o: 'The orb is swollen: a long thought is still running.' },
      { dt: 1.75, v: 'Still looking out over the grass.', o: 'It reads new information and the orb flares for a moment.' },
      { dt: 9.5, v: 'Now it digs and puts blocks down: look at the bottom of the screen.', o: 'Each action shows as a label on the video; the orb stays swollen.' } ] },
    { t: 1464, dur: 15, caption: 'It digs', kind: 'work', beats: [
      { dt: 0, v: 'The agent looks down at the ground.', o: 'Mind: quiet, no model call is running.' },
      { dt: 2.4, v: 'It starts to dig: watch the hole.', o: 'It reads new input: a faint cyan haze spreads over the orb.' },
      { dt: 8.6, v: 'It keeps digging.', o: 'A long thought starts and the orb swells again.' } ] },
  ],
};
// plain-words beats for a computed moment, for sessions without a hand-written story. `v` is about the video when there is one, otherwise the Right-now feed on the right.
const where = (S) => (S && S.video ? 'the video' : 'the Right-now list');
export function narrate(m, S) {
  const play = ISPLAY(S), w = where(S);
  const orbTail = S && S.size_unit === 'tokens' ? 'Cyan haze means it is reading, magenta means it is writing.' : 'The orb swells while it decides.';
  switch (m.kind) {
    case 'work': return [{ dt: 0, v: `Look at ${w}: it is mining and building, and each action gets a label.`, o: 'Each action pushes the orb\'s skin; a droplet lands when the world answers.' }];
    case 'burst': return [{ dt: 0, v: play ? `On ${w}, decisions arrive one after another.` : `On ${w}, it works in quick steps.`, o: 'The orb stays busy through the whole burst. ' + orbTail }];
    case 'errors': return [{ dt: 0, v: `On ${w}, several actions fail in a row.`, o: 'The orb keeps moving while it tries again.' }];
    case 'stuck': return [{ dt: 0, v: `On ${w}, it tries the same thing again and makes no progress.`, o: 'The orb keeps moving the whole time, so movement alone does not mean progress.' }];
    case 'thrash': return [{ dt: 0, v: `On ${w}, the activity looks frantic.`, o: 'Independent AI raters called this stretch frantic.' }];
    case 'idle': return [{ dt: 0, v: `On ${w}, nothing is happening: the agent is waiting.`, o: 'The orb settles and rests.' }];
    default: return [{ dt: 0, v: `Look at ${w} for what it is doing.`, o: orbTail }];
  }
}
// the beat on screen at `dt` seconds into a step (beats are in dt order)
export const beatAt = (beats, dt) => { let b = beats[0]; for (const x of beats) if (dt >= x.dt) b = x; return b; };
// the opening: a hand-picked clip when there is one; else the densest real work stretch; else null (the computed interesting window). -> { t, dur, title, beats } | null
export function openingFor(S) {
  if (!S) return null; const o = OPENING[S.id]; if (o && o.t >= S.lo && o.t + o.dur <= S.hi) return o;
  const bm = bestMoment(S); return bm ? { t: bm.t, dur: 15, title: S.milestones && S.milestones.length ? 'It works in the world' : 'It mines and builds', beats: narrate({ kind: 'work' }, S) } : null;
}
// the story: up to 4 stops in time order, 60 s in all. Each stop: seek (exact) to `t`, play at 1x for `dur` seconds, with its beats on screen (`title` is the short name).
export const TOUR_TOTAL_S = 60;
export function tourPlan(S, ms) {
  const hand = STORY[S && S.id]; if (hand && hand.every((h) => h.t >= S.lo && h.t + h.dur <= S.hi)) return hand.map((h, i) => ({ i, ...h }));
  let km = keyMoments(S, ms, 4, 45, 15); if (!km.length) km = keyMoments(S, ms, 4); if (!km.length) return [];   // a story does not open on the first seconds of the session (setup noise) unless there is nothing else
  const each = TOUR_TOTAL_S / km.length; return km.map((m, i) => ({ i, t: m.t, dur: each, caption: m.caption, kind: m.kind, beats: narrate(m, S) }));
}
// the time string used in the strip / captions
export const clock = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
