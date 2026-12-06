// lab11/timeline.js: the SESSION TIMELINE page (timeline.html). Reads timeline-data/index.json + timeline-data/<id>.json (dataset/export_timeline.py; format in TIMELINE-README.md)
// and stacks every lane on ONE time axis (the trace clock, seconds since the session's first call; real timestamps never exist in the data). Pure logic lives in timeline-core.js.
// Navigation: opens ZOOMED into a computed interesting moment; overview minimap (drag the box); wheel / pinch zoom (5 s .. whole session, never locked); drag pan; keys.
// Level of detail: zoomed out, calls and tools are aggregated per pixel bin (summed tokens / tool density) instead of overpainting; labels only where they fit.
// Orb: the embedded replay (index.html?v2=1&replay=<id>&sync=1) runs on the trace clock 1:1 (no idle compression) and is steered by postMessage {type:'orb-sync'};
//   it answers {type:'orb-clock', t (the ENGINE's simulated time), wall (when it was read), playing, settling} every 100 ms. "orb synced" is green only when the AGE-COMPENSATED clock is within tolerance, not settling, same play state
//   (timeline-ff.js syncVerdict). A seek rebuilds the state by fast-forward (replay.js); pause freezes it; the playhead waits for an orb that cannot keep up. Nothing here sends data off the machine.
import * as C from './timeline-core.js'; import * as F from './timeline-ff.js'; import { createVideo } from './timeline-video.js'; import { createScrubVideo, scrubVideoStatus } from './timeline-scrubvid.js'; import * as ST from './timeline-story.js'; import * as PT from './timeline-parts.js';
const { ORB, fmt, fmtDur, kfmt, human } = C;
const $ = (id) => document.getElementById(id), cv = $('cv'), cx = cv.getContext('2d'), mini = $('mini'), mx = mini.getContext('2d');
const COL = { read: '#3ddfff', write: '#ff3ddf', acc: '#ffc446', dim: '#a4afc5', grid: '#1c2433', text: '#e8edf6', err: '#ff6b6b', bg: '#0e1219', row: '#0a0d14', trans: '#e8edf7' };
const ACT = { planning: '#a78bfa', reviewing: '#8b7bd8', reading_code: '#3d9dff', searching: '#5cc8ff', editing: '#ff3ddf', writing_docs: '#d36bd0', running_tests: '#ffc446', running_commands: '#f59e0b',
  debugging: '#ff6b4a', delegating: '#2dd4bf', researching_web: '#4ade80', waiting_on_user: '#5b6474', waiting_on_tool: '#6b7280', idle: '#3f4856',
  exploring: '#38bdf8', navigating: '#22a3c9', gathering: '#eab308', crafting: '#f59e0b', building: '#fb923c', combat: '#ef4444', socialising: '#c084fc', following_instructions: '#a78bfa', idle_in_world: '#3f4856' };
const PROG = { advancing: '#4ade80', stuck: '#ff4d4d', backtracking: '#fb923c', unclear: '#4b5563' };
const STATE = C.STATE_COL;
// FIVE hues, one meaning each: cyan = taken in (reads), magenta = put out (writes, acting), amber = attention / commands / world work, red = failed, green = ok. Everything else is neutral grey.
const TC = { read: '#3ddfff', write: '#ff3ddf', run: '#ffc446', other: '#8fa0bd' };
const TOOL = { Bash: TC.run, Read: TC.read, Grep: TC.read, Glob: TC.read, LS: TC.read, Edit: TC.write, MultiEdit: TC.write, Write: TC.write, NotebookEdit: TC.write,
  Agent: TC.other, Task: TC.other, SendMessage: TC.other, tracker: TC.other, browser: TC.read, WebFetch: TC.read, WebSearch: TC.read, ToolSearch: TC.other, TodoWrite: TC.other, other: TC.other };
const KIND = { movement: '#8fa0bd', mining: '#d9cfc0', building: '#cfc4b2', crafting: '#bfb19c', combat: '#ff6b6b', chat: '#6b7890', think: '#ffffff' };
const MOMC = { burst: '#ffc446', thrash: '#ffc446', stuck: '#ff6b6b', errors: '#ff6b6b', idle: '#8d97ab' };
const LABW = 170, PADR = 12, MINIH = 40;
const VID = createVideo();
let P = null, partsOn = false, ckParts = false, IX = null, E = null, S = null, ROWS = [], view = { a: 0, b: 1 }, play = { on: false, speed: 1, t: 0, last: 0 }, hover = null, W = 800, H = 600, dpr = 1;
let START = null, MS = [], EVS = [], DEF = null, sel = null, pins = { A: null, B: null, snapA: null, snapB: null }, tab = 'now', names = [], orbClk = null, restoring = false, pauseAdopt = false, lastSeekMs = 0;
const nowAbs = () => performance.timeOrigin + performance.now();
const PW = () => W - LABW - PADR;
const X = (t) => LABW + (t - view.a) / (view.b - view.a) * PW(), T = (x) => view.a + (x - LABW) / PW() * (view.b - view.a);   // ONE time-to-x mapping for every lane
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- lane meta (gutter labels + info popovers) ----------
const INFO = {
  calls: () => ({ h: S.size_unit === 'tokens' ? 'Calls: model calls' : 'Brain calls: decisions', p: S.size_unit === 'tokens' ? ['One bar per model call. Up (cyan) = new input tokens: the prompt minus the part reused from cache. Down (magenta) = output tokens, drawn from 0.3 s after the call starts for its duration (a call that logged under 0.3 s still lasts 0.3 s, as the orb is given it).', 'Zoomed out, calls are summed per pixel bin (the rule is printed in the lane); several tool calls at the same instant are stacked in the tools lane and counted (×n).']
    : ['One bar per brain decision of the game agent, sized in action-equivalents (not tokens).'], u: 'Units: tokens. One bar per call is log scale; summed per-pixel bars (zoomed out) are square-root scale; the max is printed. How made: counted from the transcript; start times and durations are estimated.' }),
  tools: () => (S.actions ? { h: 'Game actions', p: ['One bar per in-game action: movement, mining, building, crafting, combat; white = a brain decision. Height = action size; faint = controller reflexes; red = failed. Dots: task succeeded (green) / failed (red).'], u: 'How made: the game agent\'s own action log (enums only).' }
    : { h: 'Tools', p: ['One tick per tool call, at the end of the call that issued it; a faint bar runs to its result. Red, full-height = error.', 'Zoomed out: a density band (height = tool calls per bin, colour = the commonest tool; red caps = errors).'], u: 'Generic tool names only (task tracker = "tracker", browser automation = "browser", anything else = "other").' }),
  intent: () => ({ h: 'Intentions: what it was doing', p: ['Coloured bands = the activity (editing, debugging, running commands ...). Opacity = labeler confidence. The thin strip underneath = progress: green advancing, red stuck, orange backtracking, grey unclear. ▼ on the axis = an activity change.'], u: 'How made: one blind AI activity labeler (an AI model) read a private packet per segment (≤120 s or 15 calls) and returned only enums.' }),
  perceived: () => ({ h: 'Perceived: how it came across', p: ['Each rated 60 s window, from 1 = thrash (frantic churn) to 7 = chill (calm and steady). ● white = log raters (read the action log); ◆ amber = vision raters (saw only orb filmstrips). Dashed = not rated in between.', 'Band below = the log raters\' state: productive, stuck, looping, idle/waiting; hatched = the raters split.'], u: 'How made: blind AI raters (two AI models), medians; owner ratings excluded. Raters under-report "stuck" (see caveats).' }),
  orb: (r) => { const o = ORB.find((x) => x[0] === r.ch); return { h: r.head ? 'Orb response: ' + o[1] + ' (one of 8 channels; click the label to show all)' : 'Orb: ' + o[1], p: [o[4] + '.', 'Row scaled to its session maximum (printed, with its unit: radii = orb radii, puffs = colour puffs where 1 is about one full 20,000-token read or write, units = relative units, comparable only within one session). Shaded = the agent idle over 60 s, orb at rest.'], u: 'How made: a MODEL of the orb: the orb\'s own animation code (its wave motion and skin physics) run without a screen on this session\'s calls, sampled at 2 samples per second (lab11/timeline-sim.mjs). It is not the embedded orb itself: overlapping colour puffs are added up here but merged in the orb, and the arm\'s slow start-up ramp is not copied. Timing and size agree; do not read it pixel for pixel.' }; },
  mini: () => ({ h: 'Overview', p: ['The whole session: call density (top), activity colours (bottom), candidate moments (ticks). The amber box is the part shown in the lanes: drag it, or click anywhere to jump.'], u: '' }),
};
// which lanes are shown: by default 3 (calls, actions, perceived) + ONE collapsed group for the orb channels; a lane with no data is hidden; Details adds the rest (intentions) and opens the group
let details = false, orbOpen = false;
function rowsFor(avail) {
  const tk = S.size_unit === 'tokens', ra = !!S.ratings, ac = !!S.activity, hasTools = !!((S.actions && S.actions.length) || S.tools.length);
  const base = [{ k: 'axis', h: 22, min: 22 }, { k: 'calls', h: 64, min: 40 }];
  if (hasTools) base.push({ k: 'tools', h: 52, min: 32 });
  if (ac && details) base.push({ k: 'intent', h: 46, min: 34 });
  if (ra) base.push({ k: 'perceived', h: 68, min: 50 });
  base.push({ k: 'orb', ch: 'surfE', head: true, h: 32, min: 24 });
  if (orbOpen) for (const [k] of ORB) base.push({ k: 'orb', ch: k, h: 28, min: 22 });
  const gaps = (base.length - 1) * 3, f = 1;   // pass 2: the lanes keep their natural height (never shrunk, never clipped): the Details view makes room for them and the centre column scrolls if the window is too short
  let y = 0; for (const r of base) { r.h = Math.round(r.k === 'axis' ? r.h : Math.max(r.min, r.h * f)); r.y = y; y += r.h + (r.k === 'axis' ? 0 : 3); }   // every lane keeps a readable minimum; the canvas scrolls if they do not all fit
  H = y + 4; return base;
}
// the gutter text of a lane: plain words by default, the research names behind Details. key = [colour, word] pairs drawn next to the name (the per-lane legend)
function laneMeta(r) {
  const tk = S.size_unit === 'tokens', pl = !!S.actions;
  if (r.k === 'calls') return details ? { name: tk ? 'calls' : 'brain calls', sub: tk ? 'tokens: \u2191 new in \u00b7 \u2193 out' : 'decisions \u00b7 action size', key: [] }
    : { name: tk ? 'Thinking' : 'Decisions', key: tk ? [[COL.read, 'read in'], [COL.write, 'written out']] : [[COL.write, 'one decision each']] };
  if (r.k === 'tools') return details ? { name: pl ? 'game actions' : 'tools', sub: pl ? 'red = failed' : 'tool calls \u00b7 red = error', key: [] }
    : pl ? { name: 'Actions', key: [[KIND.movement, 'moving'], [KIND.mining, 'mining, building'], [COL.err, 'failed']] } : { name: 'Tool use', key: [[TC.read, 'reading'], [TC.write, 'editing'], [TC.run, 'commands'], [COL.err, 'failed']] };
  if (r.k === 'intent') return { name: details ? 'intentions' : 'What it was doing', sub: 'by an AI labeler \u00b7 strip = progress', key: [] };
  if (r.k === 'perceived') return { name: details ? 'perceived' : 'How it came across', sub: details ? 'AI raters, 1 to 7' : 'AI raters: calm \u2194 frantic', key: [] };
  const o = ORB.find((x) => x[0] === r.ch);
  if (r.head) return { name: (orbOpen ? '\u25BE ' : '\u25B8 ') + 'Orb response', sub: orbOpen ? 'the 8 orb channels (click to fold)' : 'skin motion \u00b7 click for all 8', key: [] };
  return { name: o[1], sub: o[2], key: [] };
}

// ---------- data ----------
let loadSeq = 0;
async function load(id, h = null, auto = false) {
  const mine = ++loadSeq; const E1 = IX.sessions.find((s) => s.id === id), S1 = C.prep(await (await fetch(`timeline-data/${id}.json`)).json());
  if (mine !== loadSeq) return;   // threshold tl3 #6: a faster later pick wins; an older fetch finishing last never overwrites the session on screen
  E = E1; S = S1; P = null; partsOn = false; ckParts = false; 
  if (PT.isGame(S) && S.replay) { const base = encodeURIComponent(S.replay); try { const r = await fetch(`parts-data/${base}.json`); if (r.ok) P = PT.loadParts(await r.json()); } catch (e) { P = null; }   // game sessions: the parts rows (body ticks, fast-brain marks, factory bursts) drive the narration, the live strip and the orb's ?parts=1
    partsOn = !!P && new URLSearchParams(location.search).get('parts') !== '0'; if (partsOn) { for (const d of ['ck-parts', 'ck']) { try { const r = await fetch(`timeline-data/${d}/${base}.ck.json`); if (r.ok) { const j = await r.json(); if (j && j.done && j.cks && j.cks.length && (d === 'ck-parts' || j.parts)) { ckParts = true; break; } } } catch (e) { /* none */ } } }
    if (mine !== loadSeq) return; }
  MS = C.moments(S); EVS = C.eventTimes(S, MS); DEF = C.interestingWindow(S); sel = null; pins = { A: null, B: null, snapA: null, snapB: null }; names = [];
  $('lane').textContent = C.sessionLabel(E).short + (S.clock.est_timing ? ' · est. timing' : '');   // screen-reader / test hook: the honest session class
  $('timingbadge').textContent = S.clock.est_timing ? 'estimated timing' : 'measured timing';
  const gb = $('gapbadge'); gb.hidden = !(S.clock.gaps_removed_s > 0); if (!gb.hidden) { gb.textContent = `${S.clock.gaps_capped} pauses > ${Math.round(S.clock.gap_cap_s / 60)} min cut to ${Math.round(S.clock.gap_cap_s / 60)} min (${fmtDur(S.clock.gaps_removed_s)} removed)`; gb.title = 'The trace extractor shortened every pause longer than 15 minutes to 15 minutes, so the clock shows less elapsed time than really passed. Real elapsed time: about ' + fmtDur(S.hi - S.lo + S.clock.gaps_removed_s) + '.'; }
  view = { a: DEF.a, b: DEF.b }; play.t = DEF.t; const linked = !!(h && h.s === id); START = linked ? null : ST.openingFor(S); OPEN = START && START.beats ? START : null; narrKey = '';
  if (START) { play.t = START.t; view = C.clampView({ a: START.t - 20, b: START.t + 100 }, S.lo, S.hi); }   // the opening: a few seconds before the densest real mining / building stretch (ST.bestMoment); no moment = the computed interesting window
  if (!linked) auto = true;   // no deep link: the session opens playing (muted)
  tourStop(); if (auto) setPlayUi(true); else setPlayUi(false);
  if (h && h.s === id) { if (h.z) { const c = h.v != null ? h.v + h.z / 2 : h.t != null ? h.t : (DEF.a + DEF.b) / 2; view = C.clampView({ a: c - h.z / 2, b: c + h.z / 2 }, S.lo, S.hi); }
    if (h.t != null) play.t = Math.max(S.lo, Math.min(S.hi, h.t)); pins.A = h.A; pins.B = h.B; sel = h.sel; names = h.names.length ? h.names : (h.n && h.sel ? [{ t0: h.sel[0], t1: h.sel[1], n: h.n }] : []); }
  $('scrub').max = F.scrubMax(S.hi - S.lo);
  pinsPending = pins.A != null || pins.B != null; restoring = false;
  SV.attach(id);   // the orb scrub video (timeline-scrubvid.js): no video for this session = the checkpoint scrub mode
  setPosters(id, !linked && !!START); hidePayoff();
  VID.attach(S);   // gameplay video beside the orb (timeline-video.js), sessions with a `video` in their bundle only
  $('hooktxt').textContent = ST.hookFor(E); capHost(); orbSize(); renderCards(); renderMomentsStrip(); lastCap = null; showCap(null); nowKey = '';
  layout(); orbSize(); stripFit(); legend(); orbLoad(); renderPanel(); draw(); hashNow();   // forensic tl3 #3: the address bar is a shareable link from the first paint (the default moment), not only after a first click
}

// ---------- orb (postMessage sync) ----------
let orbReady = false, pinsPending = false, badSince = 0;
function orbLoad(t = play.t) {   // a fresh orb page: no state from what was shown before; it fast-forwards to `from` itself (replay.js)
  orbReady = false; orbClk = null; lastSeekMs = performance.now(); $('orb').style.visibility = 'hidden'; setSync();   // hidden until the embed has loaded and its overlays are off: no flash of its own text
  $('orb').src = `index.html?v2=1&replay=${encodeURIComponent(S.replay)}&sync=1&from=${t.toFixed(2)}&len=1000000&speed=${play.speed}&playing=${play.on ? 1 : 0}${partsOn ? '&parts=1' : ''}`;   // game sessions embed the orb with ?parts=1 (the body push, the fast-brain shimmer, the factory churn); ?parts=0 on this page turns it off
}
$('orb').addEventListener('load', () => {
  try { const d = $('orb').contentDocument, st = d.createElement('style');   // the embed shows the orb only: its own text overlays (replay badge, debug chip, HUD) are hidden, so nothing prints over anything
    st.textContent = '#replaybadge,#dbgchip,#dbg,#dbgtabs,#dbghud,#f3hint,#hud,#toast,#btbadge,#edBanner{display:none!important}'; d.head.appendChild(st); } catch (e) { /* same-origin only */ }
  orbReady = true; $('orb').style.visibility = ''; orbSend(true);
});
// orbSend seek: false | true (exact: restore + step) | 'scrub' (the nearest saved state, no stepping)
function orbSend(seek = false, t = play.t) { if (!orbReady || !S) return; if (seek === true) lastSeekMs = performance.now(); $('orb').contentWindow.postMessage({ type: 'orb-sync', t, speed: play.speed, playing: play.on, seek }, location.origin); }
let keyScrub = false;   // a HELD step / jump key scrubs (the orb follows each step), a single press seeks once
const SV = createScrubVideo();   // pre-rendered orb frames shown over the orb panel while the playhead is dragged
const SC = C.createScrubber();   // scrub mode (timeline-ff.js): while the playhead is dragged the orb shows the nearest saved state; on release / rest ONE exact seek
const scrubMove = (t) => { seek(t, false, true); };
const seekK = (t, rc) => (keyScrub ? seek(t, rc, true) : seek(t, rc));
const scrubRelease = () => { const a = SC.release(); if (a) { clearTimeout(seekTimer); seekPend = false; orbSend(true, a.t); setSync(); } };
const verdict = () => F.syncVerdict({ clk: orbClk, nowMs: nowAbs(), playT: play.t, playOn: play.on, speed: play.speed });
window.addEventListener('message', (ev) => { if (ev.origin !== location.origin || !ev.data) return; const m = ev.data;
  if (m.type === 'orb-need-reload') { if (!restoring) orbLoad(play.t); return; }   // the orb cannot continue to that time from its state: a fresh page replays it from the start
  if (m.type !== 'orb-clock' || !Number.isFinite(+m.t)) return;
  orbClk = { t: +m.t, wall: +m.wall || nowAbs(), playing: !!m.playing, speed: +m.speed || 1, asked: +m.asked || +m.speed || 1, rate: m.rate != null ? +m.rate : null, settling: !!m.settling, ff: m.ff || null, built: m.built || null, pre: m.pre || null, ck: m.ck || null, scrub: m.scrub || null };
  if (pauseAdopt && !play.on && m.ack && !m.settling && Math.abs(m.t - play.t) < 4 * Math.max(1, play.speed)) { pauseAdopt = false; play.t = Math.max(S.lo, Math.min(S.hi, m.t)); draw(); hashSoon(); }   // the paused orb froze at ITS time: the playhead shows exactly that
  const v = verdict(); if (!restoring && !seekPend && !SC.dragging && F.needReseek({ d: v.d, speed: play.speed, lastSeekMs, nowMs: nowAbs(), settling: orbClk.settling })) orbSend(true);
  if (pinsPending && orbReady && !orbClk.settling && !restoring) { pinsPending = false; restorePins(); }
  setSync(); });
function setSync() {
  svUpdate();
  const el = $('sync'); if (!orbReady || !orbClk) { el.className = 'off'; el.innerHTML = '<i></i>orb: loading the replay'; $('syncdetail').textContent = 'orb: loading the replay'; return; }
  const v = verdict(), c = orbClk, b = c.built;
  // how the orb got to this state, in plain words: a saved state is fetched and stepped on (exact), or the previous state was stepped on (exact); only a missing saved-state file ever gives "approximate"
  const how0 = b ? (b.exact ? (b.how === 'restore' ? `restored the saved state at ${Math.round(b.ckT)} s and stepped on to the playhead (exact)` : b.how === 'continue' ? 'stepped on from the previous state (exact)' : 'rebuilt from the session start (exact)') + (c.pre ? ` · ${c.pre.n} saved states, ${c.pre.mb} MB` : c.ck && c.ck.n > 1 ? ` · ${c.ck.n} states saved while replaying, ${c.ck.mb} MB` : '')
    : `APPROXIMATE: no saved-state file for this session, so the orb was rebuilt from only the previous ${Math.round(b.warm)} s of events (its swirl and colour history are not the true ones)`) : '';
  const how = how0 && partsOn && !ckParts ? how0 + ' · APPROXIMATE for the parts view: there are no saved states for ?parts=1 yet, so a seek steps on from a warm-up and the parts motion (body pushes, shimmer, churn) before it is not the true one' : how0;
  const slow = play.on && c.playing && c.rate != null && c.asked > 1 && c.rate < 0.85 * c.asked ? `orb runs at ${c.rate.toFixed(1)}× (${c.asked}× asked): it takes every 1/60 s step, so this machine cannot go faster; the playhead follows it` : '';
  const scrubbing = SC.dragging && !restoring, svOn = scrubbing && SV.shown, msg = scrubbing ? (svOn ? scrubVideoStatus(play.t, SV.meta) : C.scrubStatus(play.t, c.scrub ? c.scrub.ckT : null)) : restoring ? 'capturing the pinned frames' : c.settling ? (c.ff && c.ff.fetching ? 'fetching the saved orb state' : `orb stepping to the playhead${c.ff ? ' · ' + Math.round(c.ff.progress * 100) + ' %' : ''}`) : v.ok ? (slow ? 'orb synced (slower than asked)' : 'orb synced') : v.why === 'behind' ? 'orb behind (slow machine: the playhead waits for it)' : v.why === 'stale' ? 'orb not answering' : 'orb re-syncing';
  $('orbwrap').classList.toggle('busy', !!c.settling && !scrubbing);   // meridian tl3 #1: while the orb is still stepping to the playhead its picture is dimmed (it shows an earlier moment)
  el.className = (v.ok || scrubbing) && !restoring ? 'ok' : 'off'; el.title = how + ' · the orb\'s clock is its engine\'s simulated time, compensated for the age of the reading';
  if (scrubbing) { el.innerHTML = `<i></i>${msg}${!svOn && c.scrub ? ` · restored in ${c.scrub.ms} ms` : ''}`; el.title = msg; $('syncdetail').textContent = msg; return; }
  badSince = (v.ok || scrubbing || SV.shown) && !restoring ? 0 : badSince || performance.now(); document.body.classList.toggle('warn', !!badSince && performance.now() - badSince > 6000);   // the status lines under the panes show by themselves only when something has been wrong for 6 s
  const line = `${msg} · Δ ${v.d == null ? '?' : (v.d >= 0 ? '+' : '') + v.d.toFixed(1)} s · ${play.on ? play.speed + '× playing' : 'paused (orb frozen at its exact state)'}`;
  el.innerHTML = '<i></i>' + line; el.title = line + (how ? ' · ' + how : '');   // the footer under the orb stays ONE honest line; the long provenance (how the state was built) is in the Details drawer
  $('syncdetail').innerHTML = `${esc(line)}${slow ? '<br><span style="color:#ffd27a">' + esc(slow) + '</span>' : ''}${how && !c.settling ? '<br>' + esc(how) : ''}`;
}
const svUpdate = () => SV.update({ dragging: SC.dragging && !restoring, orbSynced: !!(orbReady && orbClk && !orbClk.settling && verdict().ok), t: play.t });   // dragging: the video frame at the playhead; after release it holds until the live orb is exactly synced
let seekTimer = 0, seekPend = false;   // seekPend: a debounced seek is about to be sent, so the orb's (old) reading is not a reason for an automatic re-seek
function seek(t, recentre = true, scrub = false) {
  if (tour && !internal) tourStop();
  play.t = Math.max(S.lo, Math.min(S.hi, t));
  if (recentre && (play.t < view.a || play.t > view.b)) { const sp = view.b - view.a; view = C.clampView({ a: play.t - sp / 2, b: play.t + sp / 2 }, S.lo, S.hi); }
  if (scrub) { clearTimeout(seekTimer); seekPend = false; SC.move(play.t, performance.now()); draw(); setSync(); return; }
  if (SC.dragging) SC.release();
  clearTimeout(seekTimer); seekPend = true; seekTimer = setTimeout(() => { seekPend = false; orbSend(true); }, 150); draw(); hashSoon();   // debounced: a scrub drag rebuilds the orb once it stops
}
// resolves true when the orb reports it is AT time t and settled (paused there, or playing in step); false after the timeout
function waitOrb(t, ms = 30000) {   // a seek is a fetch + restore + a few seconds of steps now; 30 s is only a cap against a stuck orb
  return new Promise((res) => { const t0 = performance.now(), chk = () => { const c = orbClk, now = nowAbs();
    if (c && !c.settling && now - c.wall < 1500 && (play.on ? verdict().ok && Math.abs(F.orbNowOf(c, now) - t) <= F.syncTol(play.speed) : !c.playing && Math.abs(c.t - t) <= 0.1)) return res(true);
    if (performance.now() - t0 > ms) return res(false); setTimeout(chk, 80); }; chk(); });
}

// ---------- layout ----------
function layout() {
  dpr = window.devicePixelRatio || 1; const wrap = $('cvwrap'); W = Math.max(500, wrap.clientWidth); ROWS = rowsFor(0); document.documentElement.style.setProperty('--lanesh', (MINIH + H + 4) + 'px');
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
  mini.width = Math.round(W * dpr); mini.height = Math.round(MINIH * dpr); mini.style.width = W + 'px'; mini.style.height = MINIH + 'px';
}
// the HERO STAGE (pass 2): everything below the stage (narration, live strip, transport, moments, and in Details the lanes at their full height) is measured, and the stage takes the rest of the window,
// so nothing is ever clipped. The orb is a square of the stage height; beside it the video (16:9) or, without video, the live feed. Shrunk only when the width cannot hold them.
let uiK = 1; const FEEDW = 360, GAPW = 18;
function orbSize() { orbSize1(); orbSize1(); }   // twice: the narration's height depends on the width the first pass sets
function orbSize1() {
  const K = Math.max(1, Math.min(1.5, Math.min(window.innerWidth / 1440, window.innerHeight / 900))); if (K !== uiK) { uiK = K; document.documentElement.style.setProperty('--k', K.toFixed(3)); if (S) draw(); }   // big screens: type, strip and stage all scale up (1920x1080 = 1.2)
  const Hh = window.innerHeight, Wd = window.innerWidth - (details ? (window.innerWidth < 1300 ? 340 : Math.round(380 * K)) : 0), hasV = !document.body.classList.contains('novideo'), foot = details ? 24 : 0;
  const h = (id) => { const e = $(id) || document.querySelector(id); return e && e.offsetParent !== null ? e.offsetHeight : 0; };
  const below = h('narr') + 10 + h('striprow') + 8 + 6 + h('ctl') + h('moments') + 6 + (details ? parseInt(getComputedStyle(document.documentElement).getPropertyValue('--lanesh')) + 4 : 0), top = document.querySelector('header').offsetHeight + 4;
  let sh = Math.max(230, Math.min(1000, Hh - top - below - 8)), side = sh - 4 - foot;
  const VF = 1, TCW = Math.round(76 * K), need = (sd) => (hasV ? sd * (1 + VF * 16 / 9) + 2 * GAPW + TCW : sd + GAPW + FEEDW);   /* pass 4: the orb and the video are the same height, with the shared timecode between them */
  if (need(side) + 36 > Wd) { side = Math.floor((Wd - 36 - (hasV ? 2 * GAPW + TCW : GAPW + FEEDW)) / (hasV ? 1 + VF * 16 / 9 : 1)); sh = side + 4 + foot; }
  const root = document.documentElement.style; root.setProperty('--stageh', sh + 'px'); root.setProperty('--vidh', Math.round(side * VF) + 'px'); root.setProperty('--stagew', Math.min(Wd - 36, Math.max(hasV ? 0 : 900, Math.round(need(side)))) + 'px');
}

// ---------- drawing ----------
function fitText(ctx, txt, maxW, size, weight = '') { let s = size; ctx.font = `${weight} ${s}px system-ui`; while (s > 11 && ctx.measureText(txt).width > maxW) { s -= 0.5; ctx.font = `${weight} ${s}px system-ui`; } return ctx.measureText(txt).width <= maxW; }   // shrinks to the 11 px floor, never below
function rowLabel(r) {
  if (r.k === 'axis') return;
  const m = laneMeta(r), maxW = LABW - 30, compact = r.h < 36, head = !!r.head, small = r.k === 'orb' && !head;
  let rt = null; if (details && small && compact) { const zw = C.zeroWhy(S, r.ch), mx0 = S.chMax[r.ch]; rt = r.ch === 'ctx' && S.size_unit !== 'tokens' ? 'n/a (play)' : mx0.zero ? (zw ? 'no ' + (r.ch === 'dyeR' ? 'reads' : 'writes') : 'always 0') : r.ch === 'aspect' ? `${(+mx0.lo).toFixed(2)}\u2013${(+mx0.hi).toFixed(2)}` : 'max ' + (r.ch === 'ctx' ? kfmt(mx0.hi) : (+mx0.hi).toPrecision(2)) + (C.ORB_UNIT[r.ch] ? ' ' + C.ORB_UNIT[r.ch] : ''); }   // Details: a short orb row prints its scale (max + unit) on the name line, right-aligned; the name shrinks to the room that is left
  cx.font = '11px system-ui'; const rtw = rt ? cx.measureText(rt).width + 8 : 0;
  cx.fillStyle = COL.text; fitText(cx, m.name, maxW - rtw, small ? 12 : 13, '600'); cx.fillText(m.name, 8, r.y + (compact ? r.h / 2 + 4 : 16));
  if (rt) { cx.fillStyle = COL.dim; cx.font = '11px system-ui'; cx.textAlign = 'right'; cx.fillText(rt, LABW - 26, r.y + r.h / 2 + 4); cx.textAlign = 'left'; }
  let line = r.y + 31;   // the second line: the research subtitle (Details) or the per-lane key (plain mode); the other one goes below it when the lane is tall enough
  const sub = (txt) => { cx.fillStyle = COL.dim; fitText(cx, txt, maxW, 11); cx.fillText(txt, 8, line); line += 13; };
  const key = () => { let x = 8; cx.font = '11px system-ui'; for (const [c, w] of m.key) { const tw = cx.measureText(w).width; if (x > 8 && x + 12 + tw > LABW - 20) { x = 8; line += 13; } if (line > r.y + r.h - 2) return; cx.fillStyle = c; cx.fillRect(x, line - 8, 8, 8); cx.fillStyle = COL.dim; cx.fillText(w, x + 12, line); x += 12 + tw + 9; } line += 13; };
  if (!compact) { if (details) { if (m.sub) sub(m.sub); if (m.key.length) key(); } else if (m.key.length) key(); else if (m.sub) sub(m.sub); }
  if (r.k === 'perceived' && r.Y && S.ratings) { cx.fillStyle = COL.dim; cx.font = '11px system-ui'; cx.textAlign = 'right'; const roomy = r.h >= 56; if (roomy) { cx.fillText('7 calm', LABW - 6, r.Y(7) + 4); cx.fillText('1 frantic', LABW - 6, r.Y(1) + 4); } cx.textAlign = 'left'; }
  if (r.h >= 24) { cx.strokeStyle = '#4a5878'; cx.fillStyle = '#b4c0d8'; cx.lineWidth = 1; cx.beginPath(); cx.arc(LABW - 12, r.y + 12, 7, 0, 7); cx.stroke(); cx.font = 'italic 600 11px Georgia,serif'; cx.textAlign = 'center'; cx.fillText('i', LABW - 12, r.y + 16); cx.textAlign = 'left'; }
}
function draw() {
  if (!S) return; tags = []; cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.fillStyle = COL.bg; cx.fillRect(0, 0, W, H);
  const nowMs = performance.now(); for (const r of ROWS) if (r.k !== 'axis') { cx.fillStyle = COL.row; cx.fillRect(LABW, r.y, PW(), r.h); const pl = pulseOf(r, nowMs); if (pl > 0) { cx.fillStyle = `rgba(255,196,70,${(pl * 0.16).toFixed(3)})`; cx.fillRect(LABW, r.y, PW(), r.h); } }
  cx.save(); cx.beginPath(); cx.rect(LABW, 0, PW(), H); cx.clip();
  if (sel) { cx.fillStyle = 'rgba(255,196,70,.10)'; cx.fillRect(X(sel[0]), 0, X(sel[1]) - X(sel[0]), H); cx.strokeStyle = 'rgba(255,196,70,.5)'; cx.strokeRect(X(sel[0]) + 0.5, 0.5, X(sel[1]) - X(sel[0]) - 1, H - 1); }
  for (const r of ROWS) { if (r.k === 'axis') axis(r); else if (r.k === 'calls') calls(r); else if (r.k === 'tools') (S.actions ? actions(r) : tools(r)); else if (r.k === 'intent') intent(r); else if (r.k === 'perceived') perceived(r); else if (!(r.head && orbOpen)) orbRow(r); }
  transitions(); cutsAndNames();
  for (const [k, c] of [['A', '#7dd3fc'], ['B', '#f0abfc']]) if (pins[k] != null && pins[k] >= view.a && pins[k] <= view.b) { const x = X(pins[k]); cx.strokeStyle = c; cx.setLineDash([3, 3]); cx.beginPath(); cx.moveTo(x, 12); cx.lineTo(x, H); cx.stroke(); cx.setLineDash([]); cx.fillStyle = c; cx.font = '700 11px system-ui'; cx.fillText(k, x + 3, ROWS[0].h + 11); }
  if (hover != null) { const hx = X(hover); cx.strokeStyle = 'rgba(255,255,255,.35)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(hx, ROWS[0].h); cx.lineTo(hx, H); cx.stroke(); }
  cx.restore();
  cx.fillStyle = COL.bg; cx.fillRect(0, 0, LABW, H); for (const r of ROWS) { rowLabel(r); const pl = pulseOf(r, nowMs); if (pl > 0) { cx.fillStyle = `rgba(255,196,70,${(pl * 0.9).toFixed(3)})`; cx.fillRect(0, r.y, 4, r.h); } }
  cx.fillStyle = COL.dim; cx.font = '11px system-ui'; cx.fillText(S.lo > 1 ? 'trace time' : 'time since first call', 8, 15);
  { const px = X(play.t); cx.save(); cx.beginPath(); cx.rect(LABW - 2, 0, PW() + 2 + PADR, H); cx.clip();   // the playhead is drawn AFTER the gutter; its clip starts just right of the (i) icons, so it never strikes through one
    cx.strokeStyle = COL.acc; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(px, 4); cx.lineTo(px, H); cx.stroke(); cx.fillStyle = COL.acc; cx.beginPath(); cx.moveTo(px - 5, 0); cx.lineTo(px + 5, 0); cx.lineTo(px, 7); cx.fill(); cx.restore(); }
  cx.save(); cx.beginPath(); cx.rect(LABW, 0, PW(), H); cx.clip(); drawTags(); cx.restore();   // the lane tags sit on top of the playhead (collision tl3 #2)
  drawMini(); drawStrip(); clock();
  $('scrub').value = F.tToScrub(play.t, S.lo, S.hi);
  if (tab === 'now') renderNow();
}
function clock() { const long = S.lo > 1 ? `${fmt(play.t)} (trace time)` : `${fmt(play.t)} / ${fmt(S.hi - S.lo)}`; $('clock').textContent = long; $('clock').title = `playhead ${fmt(play.t)} \u00b7 viewing ${fmt(view.a)}\u2013${fmt(view.b)} (${fmtDur(view.b - view.a)} of ${fmt(S.hi - S.lo)})`; momentsCur(); }
// a real event pulses the lane it belongs to (timeline-story.js eventsBetween): amber, 0.9 s, only while playing. The orb rows pulse on a model call (the only thing that drives the orb).
const pulses = {};
function pulseLane(lane) { pulses[lane] = performance.now(); if (lane === 'calls') pulses.orb = pulses.calls; }
function pulseOf(r, now) { if (!play.on) return 0; const k = r.k === 'tools' ? (S.actions ? 'actions' : 'tools') : r.k, t0 = pulses[k]; if (t0 == null) return 0; const a = 1 - (now - t0) / 900; return a > 0 ? a : 0; }
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 28800, 57600];
function axis(r) {
  const span = view.b - view.a, phx = X(play.t); cx.font = '11px ui-monospace,Menlo,monospace'; const lw = cx.measureText('00:00:00').width + 14, st = STEPS.find((s) => PW() / (span / s) >= lw) || 57600;
  cx.textAlign = 'center';
  for (let t = Math.ceil(view.a / st) * st; t <= view.b + 1e-6; t += st) { const x = X(t); cx.strokeStyle = COL.grid; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x, r.h - 4); cx.lineTo(x, H); cx.stroke(); if (x > LABW + lw / 2 - 4 && x < W - PADR - lw / 2 + 4 && Math.abs(x - phx) > lw / 2 + 4) { cx.fillStyle = COL.dim; cx.fillText(fmt(t), x, 14); } }   // a tick label the playhead would strike through is left out (its time is in the clock)
  cx.textAlign = 'left';
  for (const m of MS.slice(0, 6)) { if (m.t1 < view.a || m.t0 > view.b) continue; const x0 = Math.max(LABW, X(m.t0)), x1 = Math.min(W - PADR, Math.max(X(m.t1), X(m.t0) + 4)); cx.fillStyle = MOMC[m.kind]; cx.globalAlpha = 0.9; cx.fillRect(x0, r.h - 3, Math.max(3, x1 - x0), 3); cx.globalAlpha = 1; }   // forensic tl3 #4: the top candidate moments are marked on the default view (coloured bars on the axis; the Moments tab lists them)
  const sp = S.orb.spans; cx.fillStyle = 'rgba(255,255,255,.035)'; let prev = S.lo; for (const s of sp) { if (s.t0 > prev + 1) cx.fillRect(X(prev), r.h, X(s.t0) - X(prev), H); prev = s.t0 + s.n / S.orb.hz; } if (S.hi > prev + 1) cx.fillRect(X(prev), r.h, X(S.hi) - X(prev), H);
}
function transitions() {   // ▼ on the axis + a faint line through intentions / perceived at each activity or state change
  const r0 = ROWS[0], ri = ROWS.find((r) => r.k === 'intent') || ROWS.find((r) => r.k === 'perceived'), rp = ROWS.find((r) => r.k === 'perceived') || ri; let lastX = -1e9;
  for (const tr of S.transitions) { if (tr.t < view.a || tr.t > view.b) continue; const x = X(tr.t); if (x - lastX < 4) continue; lastX = x;
    cx.fillStyle = tr.lane === 'perceived' ? '#ffd27a' : COL.trans; cx.beginPath(); cx.moveTo(x - 4, r0.h - 7); cx.lineTo(x + 4, r0.h - 7); cx.lineTo(x, r0.h - 1); cx.fill();
    if (tr.lane !== 'brain' && ri) { cx.strokeStyle = 'rgba(232,237,247,.45)'; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x + 0.5, ri.y); cx.lineTo(x + 0.5, rp.y + rp.h); cx.stroke(); } }
}
function cutsAndNames() {   // compressed pauses (a break mark on the axis) and the named ranges
  const r0 = ROWS[0]; cx.font = '11px system-ui';
  for (const c of S.cuts) { if (c.t1 < view.a || c.t0 > view.b) continue; const x0 = Math.max(LABW, X(c.t0)), x1 = Math.min(W - PADR, X(c.t1)); cx.fillStyle = 'rgba(255,255,255,.05)'; cx.fillRect(x0, r0.h, Math.max(1, x1 - x0), H);
    const xm = (x0 + x1) / 2; cx.strokeStyle = '#ffb46b'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(xm - 3, r0.h - 10); cx.lineTo(xm + 1, r0.h - 6); cx.lineTo(xm - 1, r0.h - 6); cx.lineTo(xm + 3, r0.h - 2); cx.stroke(); }
  for (const nm of names) { if (nm.t1 < view.a || nm.t0 > view.b) continue; const x0 = X(nm.t0), x1 = X(nm.t1), w = Math.max(2, x1 - x0); cx.fillStyle = 'rgba(125,211,252,.10)'; cx.fillRect(x0, r0.h, w, H); cx.strokeStyle = '#7dd3fc'; cx.lineWidth = 1; cx.strokeRect(x0 + 0.5, r0.h + 0.5, w - 1, 12);
    const t = C.human(nm.n), vx = Math.max(x0, LABW) + 3; if (w > 20) { cx.fillStyle = '#bfe7fb'; cx.save(); cx.beginPath(); cx.rect(Math.max(x0, LABW), r0.h, w, 13); cx.clip(); cx.fillText(t, vx, r0.h + 10); cx.restore(); } }
}
function calls(r) {
  const mid = r.y + Math.round(r.h * 0.55), up = r.h * 0.55 - 4, dn = r.h * 0.45 - 4, pw = PW();
  cx.strokeStyle = COL.grid; cx.beginPath(); cx.moveTo(LABW, mid + 0.5); cx.lineTo(W, mid + 0.5); cx.stroke();
  const vis = S.calls.filter((c) => C.stim(c).w1 >= view.a && c.t <= view.b), BIN = 3, nb = Math.max(1, Math.floor(pw / BIN)), bx = (i, w) => { const a = Math.floor(X(view.a + i * w) * 2) / 2, c = X(view.a + (i + 1) * w); return [a, Math.max(1, c - a - 0.5)]; };   // bin i is drawn on the SAME X() as every other lane: [view.a + i w, view.a + (i + 1) w)
  if (vis.length > nb / 4) {   // LOD: summed per 3 px bin, drawn as areas (log of the bin sum, scaled to the largest visible bin)
    const b = C.binCalls(S, view.a, view.b, nb); let mi = 1, mo = 1; for (let i = 0; i < nb; i++) { if (b.fresh[i] > mi) mi = b.fresh[i]; if (b.out[i] > mo) mo = b.out[i]; }
    const li = Math.sqrt(mi), lo = Math.sqrt(mo);   // glance tl3 #3: log of a sum saturated into a solid wall; the square root keeps the pauses and bursts
    cx.fillStyle = COL.read; cx.globalAlpha = 0.8; for (let i = 0; i < nb; i++) if (b.fresh[i] > 0) { const h = Math.max(1, Math.sqrt(b.fresh[i]) / li * up), [x, w] = bx(i, b.w); cx.fillRect(x, mid - h, w, h); }
    cx.fillStyle = COL.write; for (let i = 0; i < nb; i++) if (b.out[i] > 0) { const h = Math.max(1, Math.sqrt(b.out[i]) / lo * dn), [x, w] = bx(i, b.w); cx.fillRect(x, mid + 1, w, h); }
    cx.globalAlpha = 1; label(r, `summed per ${BIN} px (≈ ${fmtDur(b.w)} each), square-root height · max ${kfmt(mi)} in / ${kfmt(mo)} out`);
  } else {
    const li = Math.log1p(S.maxIn), lo = Math.log1p(S.maxOut);
    for (const c of vis) { const st = C.stim(c), x0 = X(st.r0), xw = X(st.w0), w = Math.max(2, X(st.w1) - xw);   // the bars are drawn over the intervals the orb is given: the read at the call start, the write from +0.3 s for its duration (a 0-length call still lasts 0.3 s)
      if (c.fresh > 0) { const h = Math.log1p(c.fresh) / li * up; cx.fillStyle = COL.read; cx.globalAlpha = 0.9; cx.fillRect(x0, mid - h, Math.max(2, Math.min(X(st.r1) - x0, 4)), h); }
      if (c.out > 0) { const h = Math.log1p(c.out) / lo * dn; cx.fillStyle = COL.write; cx.globalAlpha = 0.45; cx.fillRect(xw, mid + 1, w, h); cx.globalAlpha = 0.95; cx.fillRect(xw, mid + 1, 2, h); } cx.globalAlpha = 1; }
    label(r, `one bar per call · max ${kfmt(S.maxIn)} in / ${kfmt(S.maxOut)} out`);
  }
}
let tags = [];   // lane tags are drawn AFTER the playhead (draw()), so the playhead never strikes through them
function label(r, txt) { tags.push([r, txt]); }
function drawTags() { if (!details) { tags = []; return; } cx.font = '11px system-ui'; for (const [r, txt] of tags) { const w = cx.measureText(txt).width; cx.fillStyle = 'rgba(10,12,18,.85)'; cx.fillRect(W - PADR - w - 8, r.y + 1, w + 6, 14); cx.fillStyle = COL.dim; cx.fillText(txt, W - PADR - w - 5, r.y + 12); } tags = []; }   // the research scale notes (units, bin sizes, maxima) show in Details only
function tools(r) {
  const y0 = r.y + 3, h = r.h - 6, pw = PW(), vis = S.tools.filter((e) => e.t >= view.a - 1 && e.t <= view.b), BIN = 3, nb = Math.max(1, Math.floor(pw / BIN));
  if (vis.length > nb / 5) {   // LOD: density band
    const b = C.binTools(S, view.a, view.b, nb); let m = 1; for (let i = 0; i < nb; i++) if (b.cnt[i] > m) m = b.cnt[i];
    for (let i = 0; i < nb; i++) { if (!b.cnt[i]) continue; const hh = Math.max(2, Math.sqrt(b.cnt[i] / m) * (h - 6)), xa = Math.floor(X(view.a + i * b.w) * 2) / 2, ww = Math.max(1, X(view.a + (i + 1) * b.w) - xa - 0.5); cx.fillStyle = (S.actions ? KIND : TOOL)[b.top[i]] || COL.dim; cx.globalAlpha = 0.85; cx.fillRect(xa, y0 + h - hh, ww, hh); cx.globalAlpha = 1;
      if (b.err[i]) { cx.fillStyle = COL.err; cx.fillRect(xa, y0, ww, 5); } }
    label(r, `density per ${BIN} px · colour = commonest tool · max ${m}`); return;
  }
  cx.font = '11px ui-monospace,Menlo,monospace'; let labEnd = -1e9;
  // meridian tl3 #2: ticks at the same instant (a parallel batch, or one call's tools: 44 % of all ticks share a timestamp) are no longer drawn on top of each other: they are STACKED as equal segments of one tick, the label counts them (x3), and an error in the group makes it the red full-height tick
  for (let i = 0; i < vis.length;) { let j = i + 1; const x = X(vis[i].t); while (j < vis.length && X(vis[j].t) - x < 1.5) j++; const g = vis.slice(i, j), n = g.length; i = j; const e = g[0];
    for (const q of g) if (q.t_end && X(q.t_end) - x > 2) { cx.fillStyle = (TOOL[q.name] || COL.dim) + '40'; cx.fillRect(x, y0 + h * 0.3, X(q.t_end) - x, h * 0.25); }
    const bad = g.some((q) => q.ok === false), body = h * 0.55, top = y0 + h * 0.15;
    if (bad) { cx.fillStyle = COL.err; cx.fillRect(x - 1, y0, 3, h); }
    else { const m = Math.max(1, Math.min(n, Math.floor(body / 3))), sh = body / m; for (let k = 0; k < m; k++) { cx.fillStyle = TOOL[g[Math.min(n - 1, Math.floor(k * n / m))].name] || COL.dim; cx.fillRect(x - 1, top + body - (k + 1) * sh + (m > 1 ? 0.5 : 0), 2, Math.max(1, sh - (m > 1 ? 1 : 0))); } }
    const nm = n > 1 ? `${e.name} ×${n}` : e.name, tw = cx.measureText(nm).width; if (x + 3 > labEnd + 4 && x + 3 + tw < W - PADR) { cx.lineWidth = 3; cx.lineJoin = 'round'; cx.strokeStyle = COL.row; cx.strokeText(nm, x + 3, y0 + h - 1); cx.fillStyle = bad ? '#ffb3b3' : '#b7c2d6'; cx.fillText(nm, x + 3, y0 + h - 1); labEnd = x + 3 + tw; } }   // halo: the label stays legible over the tick, the playhead and the grid
}
function actions(r) {
  const y0 = r.y + 3, h = r.h - 6;
  for (const e of S.actions) { if (e.t + e.dur < view.a || e.t > view.b) continue; const x = X(e.t), w = Math.max(1.5, X(e.t + e.dur) - x), bad = e.result === 'error' || e.result === 'cancelled' || e.result === 'timeout';
    const hh = e.kind === 'think' ? h : h * (0.25 + 0.75 * Math.min(1, e.ae / 12)); cx.fillStyle = bad ? COL.err : KIND[e.kind]; cx.globalAlpha = e.tier === 'controller' ? 0.45 : 0.95; cx.fillRect(x, y0 + h - hh, e.kind === 'think' ? 2 : w, hh); cx.globalAlpha = 1;
    if (e.evidence === 'task_ok' || e.evidence === 'task_fail') { cx.fillStyle = e.evidence === 'task_ok' ? '#4ade80' : COL.err; cx.beginPath(); cx.arc(x, y0 + 3, 3, 0, 7); cx.fill(); } }
}
function intent(r) {
  if (!S.activity) { cx.fillStyle = COL.dim; cx.font = '12px system-ui'; cx.fillText(S.actions ? 'no activity labels for live play: the game-actions lane above is the action record' : 'no activity labels for this session', LABW + 8, r.y + r.h / 2 + 4); return; }
  const bh = r.h - 12;
  for (const s of S.activity) { if (s.t1 < view.a || s.t0 > view.b) continue; const x0 = X(s.t0), w = Math.max(1, X(s.t1) - x0); cx.fillStyle = ACT[s.activity] || COL.dim; cx.globalAlpha = 0.35 + 0.55 * s.confidence; cx.fillRect(x0, r.y + 2, w, bh); cx.globalAlpha = 1;
    cx.fillStyle = PROG[s.progress]; cx.fillRect(x0, r.y + r.h - 8, w, 6);
    const vx0 = Math.max(x0, LABW), vw = Math.min(x0 + w, W - PADR) - vx0, nm = human(s.activity); cx.font = '600 11px system-ui'; const tw = cx.measureText(nm).width;
    if (vw >= 40 && tw + 8 <= vw) { cx.fillStyle = 'rgba(8,10,16,.55)'; cx.fillRect(vx0 + 2, r.y + 4, tw + 6, 15); cx.fillStyle = '#fff'; cx.fillText(nm, vx0 + 5, r.y + 15); } }
}
let hatch = null;
function perceived(r) {
  if (!S.ratings) { cx.fillStyle = COL.dim; cx.font = '11px system-ui'; cx.fillText('no outside ratings for this session', LABW + 8, r.y + r.h / 2 + 4); return; }
  const bandH = 14, y0 = r.y + 18, ph = r.h - bandH - 28, Y = (v) => y0 + ph - (v - 1) / 6 * ph;
  cx.strokeStyle = COL.grid; cx.lineWidth = 1; for (const v of [1, 4, 7]) { cx.beginPath(); cx.moveTo(LABW, Y(v) + 0.5); cx.lineTo(W, Y(v) + 0.5); cx.stroke(); }
  if (!hatch) { const p = document.createElement('canvas'); p.width = p.height = 6; const g = p.getContext('2d'); g.fillStyle = STATE.split; g.fillRect(0, 0, 6, 6); g.strokeStyle = '#e8d38a'; g.beginPath(); g.moveTo(0, 6); g.lineTo(6, 0); g.stroke(); hatch = cx.createPattern(p, 'repeat'); }
  const by = r.y + r.h - bandH - 2;
  for (const w of S.ratings) { if (!w.log || w.t1 < view.a || w.t0 > view.b) continue; const x0 = X(w.t0), ww = Math.max(2, X(w.t1) - x0); cx.fillStyle = w.log.state === 'split' ? hatch : STATE[w.log.state]; cx.fillRect(x0, by, ww, bandH);
    const nm = human(w.log.state === 'idle_waiting' ? 'idle' : w.log.state); cx.font = '11px system-ui'; const tw = cx.measureText(nm).width; if (tw + 6 < ww) { if (w.log.state === 'split') { cx.fillStyle = 'rgba(8,10,16,.82)'; cx.fillRect(x0 + 1, by + 1, tw + 5, bandH - 2); cx.fillStyle = '#fff'; } else cx.fillStyle = C.inkFor(STATE[w.log.state]); cx.fillText(nm, x0 + 3, by + 11); } }   // ink chosen per band colour: every name is >= 4.5:1
  const trace = (g, col, shape) => { const ws = S.ratings.filter((w) => w[g] && w[g].thrash_chill != null); cx.strokeStyle = col; cx.fillStyle = col;
    for (let i = 0; i < ws.length; i++) { const w = ws[i], y = Y(w[g].thrash_chill), x0 = X(w.t0), x1 = X(w.t1); cx.lineWidth = 2.5; cx.setLineDash([]); cx.beginPath(); cx.moveTo(x0, y); cx.lineTo(x1, y); cx.stroke();
      const nx = ws[i + 1]; if (nx) { const y2 = Y(nx[g].thrash_chill); cx.lineWidth = 1; if (Math.abs(nx.t0 - w.t1) < 1) { cx.beginPath(); cx.moveTo(x1, y); cx.lineTo(x1, y2); cx.stroke(); } else { cx.setLineDash([2, 4]); cx.globalAlpha = 0.5; cx.beginPath(); cx.moveTo(x1, y); cx.lineTo(X(nx.t0), y2); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1; } }
      const xm = (x0 + x1) / 2; cx.beginPath(); if (shape === 'dot') cx.arc(xm, y, 3.5, 0, 7); else { cx.moveTo(xm, y - 5); cx.lineTo(xm + 5, y); cx.lineTo(xm, y + 5); cx.lineTo(xm - 5, y); cx.closePath(); } cx.fill(); } };
  trace('log', '#e8edf7', 'dot'); trace('vision', COL.acc, 'diamond');
  r.Y = Y;   // the gutter tick labels (rowLabel) use the same scale
}
function orbRow(r) {
  const m = S.chMax[r.ch], y0 = r.y + 2, h = r.h - 4, Y = (v) => y0 + h - Math.max(0, Math.min(1, (v - m.lo) / ((m.hi - m.lo) || 1))) * h, col = ORB.find((o) => o[0] === r.ch)[3], hz = S.orb.hz;
  const pxPer = PW() / ((view.b - view.a) * hz);
  for (const sp of S.orb.spans) { const e = sp.t0 + sp.n / hz; if (e < view.a || sp.t0 > view.b) continue; const i0 = Math.max(0, Math.floor((view.a - sp.t0) * hz)), i1 = Math.min(sp.n, Math.ceil((view.b - sp.t0) * hz) + 1), arr = sp.ch[r.ch];
    if (pxPer >= 1) { cx.strokeStyle = col; cx.lineWidth = 1.3; cx.beginPath(); for (let i = i0; i < i1; i++) { const x = X(sp.t0 + i / hz), y = Y(arr[i]); i === i0 ? cx.moveTo(x, y) : cx.lineTo(x, y); } cx.stroke(); continue; }
    // min / max envelope per 1 px bin, binned on the same X() (bin k covers [LABW + k, LABW + k + 1)), drawn at the bin's own x: no rounding drift
    let k0 = null, lo = 0, hi = 0; cx.fillStyle = col; cx.globalAlpha = 0.85;
    const flush = () => { if (k0 != null) { const ya = Y(lo), yb = Y(hi); cx.fillRect(LABW + k0, yb, 1, Math.max(1, ya - yb)); } };
    for (let i = i0; i < i1; i++) { const k = Math.floor(X(sp.t0 + i / hz) - LABW), v = arr[i]; if (k !== k0) { flush(); k0 = k; lo = hi = v; } else { if (v < lo) lo = v; if (v > hi) hi = v; } }
    flush(); cx.globalAlpha = 1; }
  cx.strokeStyle = col; cx.lineWidth = 1.3; cx.setLineDash([4, 3]);   // coasted idle stretches (orb at rest): settled values; swirl from its 0.1 Hz samples
  for (const q of (S.orb.ff && S.orb.ff.rest) || []) { if (q.t1 < view.a || q.t0 > view.b) continue; cx.beginPath();
    if (r.ch === 'swirl') q.sw.forEach((v, i) => { const x = X(q.t0 + i / q.hz), y = Y(v); i ? cx.lineTo(x, y) : cx.moveTo(x, y); }); else { const v = C.restVal(q, r.ch, q.t0); cx.moveTo(X(q.t0), Y(v)); cx.lineTo(X(q.t1), Y(v)); } cx.stroke(); }
  cx.setLineDash([]);
}
function drawMini() {
  mx.setTransform(dpr, 0, 0, dpr, 0, 0); mx.fillStyle = COL.bg; mx.fillRect(0, 0, W, MINIH); const pw = PW(), XM = (t) => LABW + (t - S.lo) / (S.hi - S.lo) * pw, base = MINIH - 12, bh = MINIH - 20;
  mx.fillStyle = COL.text; mx.font = '600 12px system-ui'; mx.fillText('Whole session', 8, 16); mx.fillStyle = COL.dim; mx.font = '11px system-ui'; mx.fillText('drag the box to move', 8, 31);
  mx.fillStyle = COL.row; mx.fillRect(LABW, 2, pw, MINIH - 4);
  const nb = Math.max(1, Math.floor(pw / 2)), b = C.binCalls(S, S.lo, S.hi, nb); let m = 1; for (let i = 0; i < nb; i++) if (b.cnt[i] > m) m = b.cnt[i];
  mx.fillStyle = '#5f86b8'; for (let i = 0; i < nb; i++) if (b.cnt[i]) { const h = Math.max(1, Math.sqrt(b.cnt[i] / m) * bh); mx.fillRect(LABW + i * 2, base - h, 1.6, h); }
  if (S.activity) for (const s of S.activity) { mx.fillStyle = ACT[s.activity] || COL.dim; mx.fillRect(XM(s.t0), base + 2, Math.max(1, XM(s.t1) - XM(s.t0)), 6); }
  else if (S.actions) { mx.fillStyle = '#64748b'; for (const a of S.actions) mx.fillRect(XM(a.t), base + 2, 1, 6); }
  for (const mo of MS) { mx.fillStyle = MOMC[mo.kind]; mx.fillRect(XM(mo.t0) - 1, 2, 2, 5); }
  if (sel) { mx.fillStyle = 'rgba(255,196,70,.25)'; mx.fillRect(XM(sel[0]), 2, Math.max(1, XM(sel[1]) - XM(sel[0])), MINIH - 4); }
  const w = Math.max(10, XM(view.b) - XM(view.a)), a = Math.min(LABW + pw - w, Math.max(LABW, XM(view.a) - (w - (XM(view.b) - XM(view.a))) / 2));   // never thinner than 10 px so a 3-minute window in a 40-hour session can still be grabbed
  mx.fillStyle = 'rgba(255,196,70,.14)'; mx.fillRect(a, 1, w, MINIH - 2); mx.strokeStyle = COL.acc; mx.lineWidth = 1.5; mx.strokeRect(a + 0.75, 1.75, w - 1.5, MINIH - 3.5);
  for (const [k, c] of [['A', '#7dd3fc'], ['B', '#f0abfc']]) if (pins[k] != null) { mx.fillStyle = c; mx.fillRect(XM(pins[k]) - 1, 2, 2, MINIH - 4); }
  mx.fillStyle = '#fff'; mx.fillRect(XM(play.t) - 1, 0, 2, MINIH);
}

// ---------- panel ----------
const chip = (c) => `<i style="background:${c};display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px"></i>`;
const coverage = (ag) => `from ${ag.rated_windows} rated window${ag.rated_windows === 1 ? '' : 's'} covering ${Math.round(ag.rated_covered * 100)} % of this range · activity labelled for ${Math.round(ag.intent_covered * 100)} %`;   // a mean over a sliver is not shown as if it were the whole range
const secOpen = { now: true, orb: false, win: false };   // progressive disclosure: the user's own open / closed choice per section survives redraws
const sparkCache = new Map();
function spark(k, w = 132, h = 24) {   // a small sparkline of one orb channel over the visible window, with the playhead marked
  const key = `${S.id}|${k}|${view.a.toFixed(1)}|${view.b.toFixed(1)}`; let d = sparkCache.get(key);
  if (!d) { const n = 56, lo = S.chMax[k].lo != null && Number.isFinite(S.chMax[k].lo) ? Math.min(0, S.chMax[k].lo) : 0, hi = S.chMax[k].hi || 1, pts = []; for (let i = 0; i <= n; i++) { const v = C.orbVal(S, k, view.a + i / n * (view.b - view.a)); pts.push(`${(i / n * w).toFixed(1)},${(h - 2 - (h - 4) * Math.max(0, Math.min(1, ((v == null ? lo : v) - lo) / ((hi - lo) || 1)))).toFixed(1)}`); } d = pts.join(' '); if (sparkCache.size > 200) sparkCache.clear(); sparkCache.set(key, d); }
  const x = (play.t - view.a) / (view.b - view.a) * w, mark = x >= 0 && x <= w ? `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="0" y2="${h}" stroke="#ffc446" stroke-width="1.5"/>` : '';
  return `<svg class="sp" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><polyline points="${d}" fill="none" stroke="#a4afc5" stroke-width="1.3"/>${mark}</svg>`;
}
function renderNow() {
  if ($('readout').matches(':hover') && play.on) return;   // a click on a section title must not be rebuilt away under the pointer
  for (const d of $('readout').querySelectorAll('details[data-sec]')) secOpen[d.dataset.sec] = d.open;
  const t = hover != null ? hover : play.t, m = C.readoutModel(S, t), L = [];
  const callTxt = m.calls.live ? (S.size_unit === 'tokens' ? `in progress (${m.calls.live}): new input ${kfmt(m.calls.call.fresh)} tokens (+${kfmt(m.calls.call.cached)} reused from cache), output ${kfmt(m.calls.call.out)}, ${m.calls.call.dur.toFixed(1)} s${m.calls.call.dur < 0.3 ? ' (shown to the orb as 0.3 s)' : ''}${m.calls.call.est ? ' (est.)' : ''}` : `brain decision in progress, ${m.calls.call.out} action-eq.`)
    : `no call in progress${m.calls.idle != null ? ` (idle ${fmtDur(m.calls.idle)})` : ''}${m.calls.next != null ? `, next in ${fmtDur(m.calls.next)}` : ''}`;
  L.push(['calls', callTxt]);
  if (S.actions) { const a = m.near.at(-1); L.push(['actions', a ? `${human(a.act)} (${a.kind}, ${a.tier}) ${a.result} @${fmt(a.t)}` : 'none in the last 30 s']); }
  else L.push(['tools', m.near.length ? 'last 30 s: ' + m.near.map((e) => esc(e.name) + (e.ok === false ? ' <span style="color:#ff8a8a">✗</span>' : '')).join(' ') : 'none in the last 30 s']);
  L.push(['intent', m.act === undefined ? 'no labels for this session' : m.act ? `${chip(ACT[m.act.activity])}${human(m.act.activity)} · goal: ${human(m.act.goal_kind)} · ${m.act.progress} (confidence ${m.act.confidence})` : 'no data (between labelled segments)']);
  const g = (q) => (q ? `${q.thrash_chill} of 7 · ${human(q.state)}${q.state === 'split' ? ' (' + q.states.map(human).join(' / ') + ')' : ''}` : 'not rated');
  L.push(['perceived', (m.rate === undefined ? 'no ratings for this session' : m.rate ? `log raters: ${g(m.rate.log)}<br>vision raters: ${g(m.rate.vision)}` : 'no data (window not rated)') + (S.ratings ? '<br><span class="note">⚠ AI raters under-report stuck; scatter and hedging are not legible from the orb; only thrash↔chill holds up.</span>' : '')]);
  const orb = m.orbNone ? '<span class="note">no data at this time</span>' : (m.orbRest ? '<p class="note">The orb is at rest (agent idle over 60 s): surface settled, swirl coasting down.</p>' : '') + `<p class="note">Each line: the visible window (${fmtDur(view.b - view.a)}), the playhead in amber, the value now at the right. Each is a model of the orb, scaled to its session maximum.</p><div class="spkgrid">${ORB.map(([k, nm]) => `<span class="spn" title="${esc(ORB.find((o) => o[0] === k)[5])}">${nm}</span>${spark(k)}<span class="spv num">${m.orb[k] == null ? 'no data' : k === 'ctx' ? kfmt(m.orb[k]) : (+m.orb[k]).toFixed(2)}${C.ORB_UNIT[k] && k !== 'ctx' ? ' ' + C.ORB_UNIT[k] : ''}</span>`).join('')}</div>`;
  const ag = C.aggregates(S, view.a, view.b), top = Object.entries(ag.intent).slice(0, 2).map(([k, v]) => `${Math.round(v * 100)} % ${human(k)}`).join(', ');
  const win = `<div class="kv"><b>calls</b><span>${ag.calls} (${ag.calls_per_min}/min)${S.size_unit === 'tokens' ? ` · in ${kfmt(ag.tokens_in)} · out ${kfmt(ag.tokens_out)} tokens` : ''}</span><b>${S.actions ? 'actions' : 'tools'}</b><span>${ag.tool_calls} · errors ${ag.errors} (${Math.round(ag.error_rate * 100)} %)</span>`
    + `<b>intent</b><span>${top || 'no labels'}</span><b>perceived</b><span>${ag.perceived_log_mean != null ? 'log ' + ag.perceived_log_mean : 'not rated'}${ag.perceived_vision_mean != null ? ' · vision ' + ag.perceived_vision_mean : ''}${S.ratings ? '<br><span class="note">' + coverage(ag) + '</span>' : ''}</span></div>`;
  const sec = (id, title, body) => `<details data-sec="${id}"${secOpen[id] ? ' open' : ''}><summary class="sec">${title}</summary>${body}</details>`;
  $('readout').innerHTML = `<div class="atp">${hover != null ? 'at the cursor' : 'at the playhead'} · <b>${fmt(t)}</b> <span class="mono">(${t.toFixed(1)} s)</span></div>`
    + sec('now', 'What the lanes say here', `<div class="kv">${L.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div>`) + sec('orb', 'The orb, channel by channel', orb) + sec('win', `The visible window · ${fmtDur(ag.dur)}`, win);
}
function renderMoments() {
  $('readout').innerHTML = `<div class="sec">candidate moments · ranked</div><p class="note" style="margin:0 0 6px">Computed from the lanes: bursts of calls, windows rated thrashy, stuck / backtracking stretches, error clusters, long idle. Click to zoom in.</p>`
    + (MS.length ? MS.map((m, i) => `<button class="momrow" data-i="${i}">${chip(MOMC[m.kind]).replace('display:inline-block;', 'display:inline-block;flex:none;margin-top:3px;')}<span><span class="t">${fmt(m.t0)}</span> <b>${C.MOMENT_KINDS[m.kind]}</b><br><span class="note">${esc(m.label)}</span></span></button>`).join('') : '<p class="note">none found in this session</p>');
  for (const b of $('readout').querySelectorAll('.momrow')) b.onclick = () => { const m = MS[+b.dataset.i], pad = Math.max(20, (m.t1 - m.t0) * 0.3); view = C.clampView({ a: m.t0 - pad, b: m.t1 + pad }, S.lo, S.hi); seek(m.t0, false); };
}
async function snapOrb() {   // one orb frame: every canvas of the embedded page composited in DOM order, grabbed inside the page's own frame (same origin)
  try { const w = $('orb').contentWindow, d = $('orb').contentDocument, cs = [...d.querySelectorAll('canvas')]; if (!cs.length) return null;
    const grab = () => { const o = document.createElement('canvas'); o.width = o.height = 240; const g = o.getContext('2d'), vw = w.innerWidth, vh = w.innerHeight, sq = Math.min(vw, vh), ox = (vw - sq) / 2, oy = (vh - sq) / 2, k = 240 / sq; g.fillStyle = '#000'; g.fillRect(0, 0, 240, 240);
      let n = 0; for (const c of cs) { const r = c.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || getComputedStyle(c).display === 'none') continue; try { g.drawImage(c, (r.left - ox) * k, (r.top - oy) * k, r.width * k, r.height * k); n++; } catch (e) { /* tainted */ } }
      const px = g.getImageData(0, 0, 240, 240).data; let lit = 0; for (let i = 0; i < px.length; i += 400) if (px[i] + px[i + 1] + px[i + 2] > 30) lit++; return n && lit > 3 ? o.toDataURL('image/png') : null; };
    for (let tries = 0; tries < 4; tries++) { const u = await new Promise((res) => w.requestAnimationFrame(() => w.requestAnimationFrame(() => res(grab())))); if (u) return u; }
    return null;
  } catch (e) { return null; }
}
async function pin(k) {   // the frame is grabbed only once the orb REPORTS it is at the pinned time and settled (never the previous moment, never a half-built one)
  const t = play.t; pins[k] = t; pins['snap' + k] = null; pins['wait' + k] = true; hashSoon(); draw(); if (tab !== 'compare') setTab('compare'); else renderCompare();
  if (!verdict().ok) orbSend(true); const ok = await waitOrb(t); pins['snap' + k] = ok && pins[k] === t ? await snapOrb() : null; pins['wait' + k] = false; if (tab === 'compare') renderCompare(); }
async function restorePins() {   // pins that came from a link have numbers but no frame: capture them (the orb is sent to each pin, then back to the playhead)
  const ks = ['A', 'B'].filter((k) => pins[k] != null && !pins['snap' + k]); if (!ks.length || restoring) return; restoring = true; ks.forEach((k) => { pins['wait' + k] = true; }); setSync(); if (tab === 'compare') renderCompare();
  const was = play.on; if (was) { play.on = false; $('play').textContent = '▶ play'; $('play').classList.remove('on'); }
  for (const k of ks) { const t = pins[k]; orbSend(true, t); const ok = await waitOrb(t); pins['snap' + k] = ok ? await snapOrb() : null; pins['wait' + k] = false; if (tab === 'compare') renderCompare(); }
  restoring = false; orbSend(true); setSync(); }
function renderCompare() {
  const col = (k) => { const t = pins[k]; if (t == null) return null; const m = C.readoutModel(S, t), ag = C.aggregates(S, Math.max(S.lo, t - 30), Math.min(S.hi, t + 30)); return { t, m, ag }; };
  const A = col('A'), B = col('B'), cell = (x, f) => (x ? f(x) : '<span class="note">not pinned</span>');
  const rows = [['time', (x) => fmt(x.t)], ['calls ±30 s', (x) => `${x.ag.calls}${S.size_unit === 'tokens' ? ` · in ${kfmt(x.ag.tokens_in)} / out ${kfmt(x.ag.tokens_out)}` : ''}`], [S.actions ? 'actions' : 'tools ±30 s', (x) => Object.entries(x.ag.tools).slice(0, 3).map(([n, c]) => `${esc(n)} ${c}`).join(', ') + (x.ag.errors ? ` · <span style="color:#ff8a8a">${x.ag.errors} err</span>` : '') || '-'],
    ['intent', (x) => (x.m.act ? `${human(x.m.act.activity)} · ${x.m.act.progress}` : 'no data')], ['perceived', (x) => (x.m.rate ? `log ${x.m.rate.log ? x.m.rate.log.thrash_chill + ' ' + human(x.m.rate.log.state) : '-'}${x.m.rate.vision ? ' · vision ' + x.m.rate.vision.thrash_chill : ''}` : 'not rated')],
    ...ORB.map(([k, nm]) => [nm, (x) => (x.m.orb[k] == null ? 'no data' : k === 'ctx' ? kfmt(x.m.orb[k]) : (+x.m.orb[k]).toFixed(3) + (x.m.orbRest ? ' (at rest)' : ''))])];
  const img = (k) => (pins['snap' + k] ? `<img class="snap" alt="orb at ${k}" src="${pins['snap' + k]}">` : `<div class="snap note" style="display:flex;align-items:center;justify-content:center;text-align:center;padding:4px">${pins[k] == null ? 'press ' + k : pins['wait' + k] ? 'capturing: waiting until the orb is at ' + fmt(pins[k]) : 'no frame (the orb did not settle in time)'}</div>`);
  $('readout').innerHTML = `<div class="row" style="margin:2px 0 6px"><button id="pinA">pin A at playhead</button><button id="pinB">pin B</button><button id="goA">go A</button><button id="goB">go B</button></div>`
    + `<table class="cmp"><tr><th></th><th style="color:#7dd3fc">A</th><th style="color:#f0abfc">B</th></tr><tr><td>orb</td><td>${img('A')}</td><td>${img('B')}</td></tr>${rows.map(([n, f]) => `<tr><td>${n}</td><td>${cell(A, f)}</td><td>${cell(B, f)}</td></tr>`).join('')}</table>`;
  $('pinA').onclick = () => pin('A'); $('pinB').onclick = () => pin('B'); $('goA').onclick = () => pins.A != null && seek(pins.A); $('goB').onclick = () => pins.B != null && seek(pins.B);
}
function renderSelect() {
  const r = sel || [view.a, view.b], ag = C.aggregates(S, r[0], r[1]), bar = (o, colr) => Object.entries(o).slice(0, 6).map(([k, v]) => `<div style="display:flex;gap:6px;align-items:center"><span style="width:96px;overflow-wrap:anywhere">${esc(human(k))}</span><span style="flex:1;background:#1a2030;height:8px"><span style="display:block;height:8px;width:${Math.round((v <= 1 ? v : v / Math.max(...Object.values(o))) * 100)}%;background:${colr(k)}"></span></span><span class="mono">${v <= 1 && !Number.isInteger(v) ? Math.round(v * 100) + ' %' : v}</span></div>`).join('') || '<span class="note">none</span>';
  $('readout').innerHTML = `<div class="sec">${sel ? 'selected range' : 'visible window (shift-drag on the lanes to select a range)'}</div><div class="kv"><b>range</b><span>${fmt(r[0])}–${fmt(r[1])} (${fmtDur(ag.dur)})</span><b>calls</b><span>${ag.calls} · ${ag.calls_per_min}/min</span>`
    + (S.size_unit === 'tokens' ? `<b>tokens</b><span>in ${kfmt(ag.tokens_in)} (+${kfmt(ag.tokens_cached)} cached) · out ${kfmt(ag.tokens_out)}</span>` : '') + `<b>${S.actions ? 'actions' : 'tools'}</b><span>${ag.tool_calls} · errors ${ag.errors} (${Math.round(ag.error_rate * 100)} %)</span>`
    + `<b>perceived</b><span>average on the 1 (thrash) to 7 (chill) scale: log ${ag.perceived_log_mean ?? 'not rated'} · vision ${ag.perceived_vision_mean ?? 'not rated'}${S.ratings ? '<br><span class="note">' + coverage(ag) + '</span>' : ''}</span></div>`
    + `<div class="sec">${S.actions ? 'action' : 'tool'} mix</div>${bar(ag.tools, (k) => (S.actions ? KIND[k] : TOOL[k]) || COL.dim)}<div class="sec">intention mix (share of labelled time)</div>${bar(ag.intent, (k) => ACT[k] || COL.dim)}`
    + `<div class="sec">name this range (${names.length} named)</div><div class="row"><select id="sname" class="small" aria-label="state name"><option value="">(choose a name)</option>${C.STATE_NAMES.map((n) => `<option value="${n}">${human(n)}</option>`).join('')}</select><button id="nameit" title="give the range above this name; each name belongs to its own range, so naming one never changes another">name it</button>`
    + `<button id="exp" title="download this range as JSON: numbers, enums and generic tool names only. A range over 2 hours leaves the orb samples out (the file says so).">export JSON</button><button id="copy" title="copy a link to this exact view">copy link</button></div>`
    + (names.length ? `<div>${names.map((x, i) => `<div style="display:flex;gap:6px;align-items:center"><button class="small go" data-i="${i}" style="flex:1;text-align:left" title="go to this range">${chip('#7dd3fc')}<b>${human(x.n)}</b> <span class="mono">${fmt(x.t0)}–${fmt(x.t1)}</span></button><button class="small del" data-i="${i}" aria-label="remove this name">✕</button></div>`).join('')}</div>` : '<p class="note">No range named yet. Shift-drag a range on the lanes, pick a name, press "name it". Names come from a fixed list (no free text) and go into the link and the export.</p>');
  $('nameit').onclick = () => { const v = $('sname').value; if (!v) { $('sname').focus(); return; } names = names.filter((x) => !(Math.abs(x.t0 - r[0]) < 0.05 && Math.abs(x.t1 - r[1]) < 0.05)).concat([{ t0: r[0], t1: r[1], n: v }]).slice(-C.NAME_MAX); hashSoon(); draw(); renderSelect(); };
  for (const b of $('readout').querySelectorAll('.del')) b.onclick = () => { names.splice(+b.dataset.i, 1); hashSoon(); draw(); renderSelect(); };
  for (const b of $('readout').querySelectorAll('.go')) b.onclick = () => { const x = names[+b.dataset.i]; sel = [x.t0, x.t1]; const pad = Math.max(10, (x.t1 - x.t0) * 0.2); view = C.clampView({ a: x.t0 - pad, b: x.t1 + pad }, S.lo, S.hi); seek(x.t0, false); renderSelect(); };
  $('exp').onclick = () => { const mid = (r[0] + r[1]) / 2, cur = names.find((x) => mid >= x.t0 && mid < x.t1), o = C.exportWindow(S, r[0], r[1], { state_name: cur ? cur.n : null, names, focus: E.focus, pins: [pins.A, pins.B] }), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 1)], { type: 'application/json' })); a.download = `orb-timeline-${S.id}-${Math.round(r[0])}-${Math.round(r[1])}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  $('copy').onclick = async () => { hashNow(); try { await navigator.clipboard.writeText(location.href); $('copy').textContent = 'copied'; } catch (e) { $('copy').textContent = 'copy failed: select the address bar'; } };
}
function renderPanel() { if (!S) return; ({ now: renderNow, moments: renderMoments, compare: renderCompare, select: renderSelect })[tab](); }
function setTab(t) { tab = t; for (const b of document.querySelectorAll('#tabs button')) b.classList.toggle('on', b.dataset.tab === t); renderPanel(); }
for (const b of document.querySelectorAll('#tabs button')) b.onclick = () => setTab(b.dataset.tab);

function legend() {   // a full key: every colour on the lanes decodes here, in plain words (the jargon is behind each lane's ⓘ)
  const sw = (c, t) => `<span>${chip(c)}${t}</span>`, g = (t) => `<span class="g">${t}</span>`, top = (m, n) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
  const acts = {}; for (const x of S.activity || []) acts[x.activity] = (acts[x.activity] || 0) + (x.t1 - x.t0); const tl = {}; for (const e of S.actions ? [] : S.tools) tl[e.name] = (tl[e.name] || 0) + 1;
  const kinds = {}; for (const e of S.actions || []) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
  $('legend').innerHTML = g('calls') + (S.size_unit === 'tokens' ? sw(COL.read, 'new input ↑') + sw(COL.write, 'output ↓ (log scale)') : sw(COL.write, 'brain decision ↓ (action size)'))
    + g(S.actions ? 'actions' : 'tools') + sw(COL.err, S.actions ? 'failed' : 'error') + (S.actions ? top(kinds, 5).map((k) => sw(KIND[k], k)).join('') : top(tl, 6).map((k) => sw(TOOL[k] || COL.dim, k)).join(''))
    + (S.activity ? g('intentions') + top(acts, 6).map((k) => sw(ACT[k] || COL.dim, human(k))).join('') + `<span class="note">strip:</span>` + sw(PROG.advancing, 'advancing') + sw(PROG.stuck, 'stuck') + sw(PROG.backtracking, 'backtracking') + `<span><span class="sh">▼</span>activity change</span>` : '')
    + (S.ratings ? g('perceived') + `<span title="each rated 60 s window">1 = thrash (frantic) … 7 = chill (calm)</span>` + `<button id="cav" class="small" style="padding:0 6px;font-size:11px;color:#ffb46b;border-color:#5a4020" title="AI raters under-report stuck; scatter is read inversely from the orb; hedging is not legible; timing is estimated">⚠ rater caveats</button>` + `<span><span class="sh" style="color:#e8edf7">●</span>log raters</span><span><span class="sh" style="color:${COL.acc}">◆</span>vision raters</span>` + sw(STATE.productive, 'productive') + sw(STATE.stuck, 'stuck') + sw(STATE.looping, 'looping') + sw(STATE.idle_waiting, 'idle') + sw(STATE.split, 'raters split') : '')
    + (PT.isGame(S) ? g('on the orb') + `<span><svg viewBox="0 0 20 20" width="14" height="14" style="vertical-align:-2px;margin-right:4px"><circle cx="10" cy="10" r="3" fill="#04201a" opacity=".7"/><circle cx="10" cy="10" r="8" fill="none" stroke="#c4ecda" stroke-width="1.2"/></svg>a droplet = the world answered an action</span><span>the skin pushes out = the body acted</span>` + g('parts') + ['body', 'fast', 'router', 'mind'].map((k) => sw(PT.PART_COL[k], PT.PART_NAME[k] + ({ body: ' (its actions)', fast: ' (reflex decisions)', router: ' (programs, cards)', mind: ' (long model calls)' })[k])).join('') : '')
    + g('orb model') + C.ORB.map((o) => sw(o[3], o[1])).join('') + `<span class="note">radii = orb radii · puffs = colour puffs (1 ≈ the colour one full 20,000-token read or write leaves) · units = relative units · shaded = at rest · <span style="color:#ffb46b">⌇</span> a long pause was cut here · ⓘ explains a lane</span>`
    + (MS.length ? g('moments') + [...new Set(MS.slice(0, 6).map((m) => m.kind))].map((k) => sw(MOMC[k], C.MOMENT_KINDS[k])).join('') + `<span class="note">bars on the time axis (list: Moments tab)</span>` : '');
  if ($('cav')) $('cav').onclick = () => $('dlg').showModal();
}

// ---------- popover ----------
function showInfo(r, x, y) {
  const i = (r.k === 'orb' ? INFO.orb(r) : INFO[r.k]()); const p = $('pop'); p.innerHTML = `<h4>${esc(i.h)}</h4>${i.p.map((t) => `<p>${esc(t)}</p>`).join('')}${i.u ? `<p class="u">${esc(i.u)}</p>` : ''}`;
  p.style.display = 'block'; p.style.left = Math.min(window.innerWidth - 350, x + 12) + 'px'; p.style.top = Math.min(window.innerHeight - p.offsetHeight - 8, y) + 'px';
}
document.addEventListener('mousedown', (e) => { if (!$('pop').contains(e.target)) $('pop').style.display = 'none'; }, true);
$('legend').addEventListener('click', (e) => { if (e.target.closest('button')) return; $('legend').classList.toggle('open'); });   // short windows: the key is one line; click to open it over the lanes
$('help').onclick = () => $('dlg').showModal(); $('dlgclose').onclick = () => $('dlg').close();

// ---------- interaction ----------
let drag = null, mdrag = null;
const rowAt = (y) => ROWS.find((r) => y >= r.y && y < r.y + r.h);
cv.addEventListener('wheel', (e) => { e.preventDefault(); if (!S) return;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || (e.shiftKey && !e.ctrlKey)) { const d = (e.deltaX || e.deltaY) / PW() * (view.b - view.a); view = C.clampView({ a: view.a + d, b: view.b + d }, S.lo, S.hi); }
  else { const t = e.offsetX > LABW ? T(e.offsetX) : (view.a + view.b) / 2, f = Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)); view = C.zoomAt(view, t, f, S.lo, S.hi); }
  draw(); hashSoon(); }, { passive: false });
cv.addEventListener('mousedown', (e) => { if (!S) return; if (e.offsetX < LABW) { const r = rowAt(e.offsetY); if (r && r.head && e.offsetX < LABW - 24) { orbOpen = !orbOpen; layout(); orbSize(); draw(); return; } if (r && r.k !== 'axis') showInfo(r, e.clientX, e.clientY); return; }   // the orb-channel group label folds / opens the 8 channels; its (i) explains the lane
  $('tip').style.display = 'none'; drag = { x: e.offsetX, a: view.a, b: view.b, moved: false, sel: e.shiftKey, t0: T(e.offsetX), grab: !e.shiftKey && Math.abs(e.offsetX - X(play.t)) < 7 };   // grab: the press is on the playhead line: dragging it SCRUBS (the orb follows in real time) instead of panning
  if (drag.grab) scrubMove(T(e.offsetX)); cv.focus({ preventScroll: true }); });
const offX = (e) => e.clientX - cv.getBoundingClientRect().left;   // drags are tracked on the window: leaving the canvas mid-drag does not drop them
window.addEventListener('mouseup', (e) => { if (mdrag && mdrag.grab) scrubRelease();
  else if (mdrag && S && (play.t < view.a || play.t > view.b)) { const m = (view.b - view.a) * 0.04; seek(Math.max(view.a + m, Math.min(view.b - m, play.t)), false); }   // threshold tl3 #2: a dragged overview box never leaves the playhead (and the orb) outside the view: the playhead moves to its nearest edge
  if (drag && S && drag.grab) scrubRelease();
  else if (drag && S) { if (!drag.moved && e.target === cv && e.offsetX > LABW && !drag.sel) seek(T(e.offsetX), false); if (drag.sel && drag.moved) { if (tab !== 'select') setTab('select'); else renderSelect(); hashSoon(); } } drag = null; mdrag = null; mini.style.cursor = 'grab'; });
window.addEventListener('mousemove', (e) => { if (!S) return; const ox = offX(e);
  if (mdrag && mdrag.grab) { const t = Math.max(S.lo, Math.min(S.hi, miniT(ox))), sp = view.b - view.a; view = C.clampView({ a: t - sp / 2, b: t + sp / 2 }, S.lo, S.hi); scrubMove(t); hashSoon(); return; }
  if (mdrag) { const d = (ox - mdrag.x) / PW() * (S.hi - S.lo), sp = view.b - view.a; view = C.clampView({ a: mdrag.a + d, b: mdrag.a + d + sp }, S.lo, S.hi); draw(); hashSoon(); return; }
  if (drag && drag.grab) { drag.moved = true; scrubMove(Math.max(S.lo, Math.min(S.hi, T(ox)))); return; }
  if (drag) { const dx = ox - drag.x; if (Math.abs(dx) > 3) drag.moved = true;
    if (drag.moved && drag.sel) { const t1 = Math.max(S.lo, Math.min(S.hi, T(ox))); sel = [Math.min(drag.t0, t1), Math.max(drag.t0, t1)]; }
    else if (drag.moved) { const dt = dx / PW() * (drag.b - drag.a); view = C.clampView({ a: drag.a - dt, b: drag.b - dt }, S.lo, S.hi); hashSoon(); } }
  if (e.target !== cv) { if (drag) draw(); return; }
  hover = e.offsetX > LABW && !drag ? T(e.offsetX) : null; cv.style.cursor = e.offsetX < LABW ? (rowAt(e.offsetY) && rowAt(e.offsetY).head && e.offsetX < LABW - 24 ? 'pointer' : rowAt(e.offsetY) && rowAt(e.offsetY).k !== 'axis' ? 'help' : 'default') : drag && drag.moved && !drag.sel ? 'grabbing' : 'crosshair'; draw(); tipShow(e); });
cv.addEventListener('mouseleave', () => { hover = null; $('tip').style.display = 'none'; draw(); });
cv.addEventListener('dblclick', (e) => { if (e.offsetX > LABW) { view = C.zoomAt(view, T(e.offsetX), 0.5, S.lo, S.hi); draw(); hashSoon(); } });
// touch: one finger pans, two fingers pinch-zoom
let touch = null;
cv.addEventListener('touchstart', (e) => { const ts = [...e.touches].map((t) => t.clientX); touch = { ts, v: { ...view } }; }, { passive: true });
cv.addEventListener('touchmove', (e) => { if (!touch || !S) return; e.preventDefault(); const ts = [...e.touches].map((t) => t.clientX), r = cv.getBoundingClientRect(), sp = touch.v.b - touch.v.a;
  if (ts.length === 1 && touch.ts.length === 1) { const d = (ts[0] - touch.ts[0]) / PW() * sp; view = C.clampView({ a: touch.v.a - d, b: touch.v.b - d }, S.lo, S.hi); }
  else if (ts.length >= 2 && touch.ts.length >= 2) { const d0 = Math.abs(touch.ts[1] - touch.ts[0]) || 1, d1 = Math.abs(ts[1] - ts[0]) || 1, cxm = (touch.ts[0] + touch.ts[1]) / 2 - r.left, tc = touch.v.a + (cxm - LABW) / PW() * sp; view = C.zoomAt(touch.v, tc, d0 / d1, S.lo, S.hi); }
  draw(); }, { passive: false });
cv.addEventListener('touchend', () => { touch = null; hashSoon(); });
// minimap: drag the box, or click to centre the view there
const miniT = (x) => S.lo + (x - LABW) / PW() * (S.hi - S.lo);
mini.addEventListener('mousedown', (e) => { if (!S || e.offsetX < LABW) { if (S) showInfo({ k: 'mini' }, e.clientX, e.clientY); return; } const t = miniT(e.offsetX), sp = view.b - view.a;
  if (t < view.a || t > view.b) { view = C.clampView({ a: t - sp / 2, b: t + sp / 2 }, S.lo, S.hi); scrubMove(t); mdrag = { x: e.offsetX, a: view.a, grab: true }; mini.style.cursor = 'grabbing'; draw(); return; }   // a press outside the box moves the view AND the playhead, and dragging on scrubs (the orb follows in real time)
  mdrag = { x: e.offsetX, a: view.a }; mini.style.cursor = 'grabbing'; draw(); });
$('scrub').addEventListener('input', (e) => scrubMove(F.scrubToT(e.target.value, S.lo, S.hi)));
$('scrub').addEventListener('change', scrubRelease); $('scrub').addEventListener('pointerup', scrubRelease); $('scrub').addEventListener('keyup', scrubRelease); $('scrub').addEventListener('blur', scrubRelease);
const zoomBy = (f) => { view = C.zoomAt(view, play.t >= view.a && play.t <= view.b ? play.t : (view.a + view.b) / 2, f, S.lo, S.hi); draw(); hashSoon(); };
const pan = (fr) => { const d = (view.b - view.a) * fr; view = C.clampView({ a: view.a + d, b: view.b + d }, S.lo, S.hi); draw(); hashSoon(); };
const fit = () => { view = { a: S.lo, b: S.hi }; draw(); hashSoon(); };
const toInteresting = () => { view = { a: DEF.a, b: DEF.b }; seek(DEF.t, false); };
const jump = (dir) => { const t = C.nextEvent(EVS, play.t, dir); if (t == null) return; const sp = view.b - view.a; if (t < view.a + sp * 0.1 || t > view.b - sp * 0.1) view = C.clampView({ a: t - sp / 2, b: t + sp / 2 }, S.lo, S.hi); seekK(t, false); };
const step = (dir) => { const t = C.stepCall(S, play.t, dir); if (t != null) seekK(t, true); };
$('zin').onclick = () => zoomBy(0.5); $('zout').onclick = () => zoomBy(2); $('fit').onclick = fit; $('interesting').onclick = toInteresting; $('prev').onclick = () => jump(-1); $('next').onclick = () => jump(1);
for (const b of document.querySelectorAll('#speeds button')) b.onclick = () => setSpeed(+b.dataset.s);
function setSpeed(s) { if (tour && !internal) tourStop(); play.speed = s; for (const b of document.querySelectorAll('#speeds button')) b.classList.toggle('on', +b.dataset.s === s); orbSend(false); setSync(); }
function toggle() { if (tour && !internal) tourStop(); play.on = !play.on; $('play').textContent = play.on ? '❚❚ pause' : '▶ play'; $('play').classList.toggle('on', play.on); play.last = performance.now();
  if (play.on && play.t >= S.hi - 0.01) { play.t = view.a; orbSend(true); } else { orbSend(false); pauseAdopt = !play.on; }   // pause / resume NEVER re-seeks: the orb freezes at (and continues from) its exact state; a pause adopts the orb's own time as the playhead
  setSync(); }
$('play').onclick = toggle;
window.addEventListener('keydown', (e) => {
  if (!S || $('dlg').open) return; const tg = e.target.tagName; if (tg === 'SELECT' || tg === 'INPUT' || tg === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;   // the scrub bar (an INPUT) keeps its own arrow / Home / End keys
  const k = e.key, onBtn = tg === 'BUTTON';
  const act = { ArrowLeft: () => (tour ? tourGo(-1) : pan(-0.2)), ArrowRight: () => (tour ? tourGo(1) : pan(0.2)), '+': () => zoomBy(0.5), '=': () => zoomBy(0.5), '-': () => zoomBy(2), _: () => zoomBy(2), ArrowUp: () => zoomBy(0.5), ArrowDown: () => zoomBy(2),
    '[': () => jump(-1), ']': () => jump(1), ',': () => step(-1), '.': () => step(1), '0': fit, Home: fit, i: toInteresting, I: toInteresting, a: () => pin('A'), A: () => pin('A'), b: () => pin('B'), B: () => pin('B'), Escape: () => { hidePayoff(); tourStop(); $('cards').classList.remove('open'); sel = null; draw(); renderPanel(); hashSoon(); } }[k];
  if (k === ' ' && !onBtn) { e.preventDefault(); toggle(); return; }
  if (act) { e.preventDefault(); keyScrub = e.repeat && (k === ',' || k === '.' || k === '[' || k === ']'); act(); keyScrub = false; } });
window.addEventListener('keyup', (e) => { if (SC.dragging && (e.key === ',' || e.key === '.' || e.key === '[' || e.key === ']')) scrubRelease(); });
// ---------- delivery layer (design passes 12-03 and 12-04): picker, key moments, narration, captions, cause-and-effect marks, live strip, feed, the 60-second story, Details ----------
function setPlayUi(on) { play.on = on; $('play').textContent = on ? '❚❚ pause' : '▶ play'; $('play').classList.toggle('on', on); play.last = performance.now(); }
function renderCards() {   // a compact picker (a popover, two labelled groups); the header button names the current session
  const nav = $('cards'), cs = ST.cardsFor(IX.sessions), cur = cs.find((c) => S && c.id === S.id), card = (c) => `<button class="card${cur && c.id === cur.id ? ' cur' : ''}" data-id="${esc(c.id)}" title="${esc(c.name + ': ' + c.desc)}" aria-pressed="${!!cur && c.id === cur.id}"><span class="n"><span>${esc(c.name)}</span>${c.video ? '<span class="v">video</span>' : ''}<span class="m">${esc(c.dur)}</span></span><span class="d">${esc(c.desc)}</span></button>`;
  nav.innerHTML = [...new Set(cs.map((c) => c.group))].map((g) => `<h4>${esc(g)}</h4><div class="row">${cs.filter((c) => c.group === g).map(card).join('')}</div>`).join('');
  for (const b of nav.querySelectorAll('.card')) b.onclick = () => { nav.classList.remove('open'); $('cardtoggle').setAttribute('aria-expanded', 'false'); pickSession(b.dataset.id); };
  $('cardtoggle').textContent = 'Session: ' + (cur ? cur.name : '…') + ' ▾';
}
$('cardtoggle').onclick = (e) => { e.stopPropagation(); const o = $('cards').classList.toggle('open'); $('cardtoggle').setAttribute('aria-expanded', String(o)); };
document.addEventListener('click', (e) => { if (!$('cards').contains(e.target) && e.target !== $('cardtoggle')) { $('cards').classList.remove('open'); $('cardtoggle').setAttribute('aria-expanded', 'false'); } });
function pickSession(id) { if (S && id === S.id) return; $('pick').value = id; tourStop(); load(id, null, true); hashSoon(); }
let KM = [], curMom = -1;
function renderMomentsStrip() {
  KM = ST.keyMoments(S, MS); curMom = -1; const box = $('moments'); box.hidden = !KM.length;
  box.innerHTML = KM.length ? '<span class="lbl">Key moments</span>' + KM.map((m, i) => `<button class="mom ${m.kind === 'errors' || m.kind === 'stuck' ? 'bad' : m.kind === 'idle' ? 'calm' : ''}" data-i="${i}" title="jump to ${fmt(m.t)}: ${esc(m.caption)}"><i></i><span class="t">${fmt(m.t)}</span><span class="c">${esc(m.caption)}</span></button>`).join('') : '';
  for (const b of box.querySelectorAll('.mom')) b.onclick = () => jumpMoment(+b.dataset.i);
  momFade();
}
function momFade() { const b = $('moments'); b.classList.toggle('fade-r', b.scrollWidth - b.clientWidth - b.scrollLeft > 4); b.classList.toggle('fade-l', b.scrollLeft > 4); }   // chips never truncate: they scroll sideways, with a fade at the edge that has more
$('moments').addEventListener('scroll', momFade);
function jumpMoment(i) { const m = KM[i]; if (!m) return; tourStop(); const sp = Math.max(60, Math.min(120, view.b - view.a)); view = C.clampView({ a: m.t - sp * 0.2, b: m.t + sp * 0.8 }, S.lo, S.hi); seek(m.t, false); }
function momentsCur() { if (!KM.length) return; let c = -1; for (let i = 0; i < KM.length; i++) if (play.t >= KM[i].t - 0.5 && play.t <= KM[i].t1 + 6) c = i; if (c === curMom) return; curMom = c; [...$('moments').querySelectorAll('.mom')].forEach((b, i) => b.classList.toggle('cur', i === c)); }
// the action label on the video (or on the orb when there is no video): REAL events only (ST.captionAt)
let lastCap = null, prevPulseT = null, nowAt = 0, nowKey = '', narrKey = '', lastRing = 0, OPEN = null;
const capEl = $('cap');
function capHost() { const host = S && S.video ? $('vidwrap') : $('orbwrap'); if (capEl.parentNode !== host) host.appendChild(capEl); }
function showCap(c) { if (!c) { capEl.classList.remove('show'); return; } capEl.className = 'show k-' + c.kind; capEl.innerHTML = '<i></i>' + esc(c.text); capEl.classList.add('flash'); setTimeout(() => capEl.classList.remove('flash'), 380); }
// the mark on the orb at a real event: one thin ring, in the colour of the event (cyan = it took something in, magenta = it wrote or ran a tool, amber = it acted in the world); at most one per 0.35 s of wall time
function ringOrb(ev) {
  const nowM = performance.now(); if (nowM - lastRing < 350) return false; const k = ev.kind, col = k === 'call' ? (ev.read ? COL.read : COL.write) : k === 'tool' ? COL.write : (k === 'mining' || k === 'building' || k === 'crafting' || k === 'combat') ? COL.acc : null; if (!col) return false;
  lastRing = nowM; const r = $('ring'); r.style.color = col; r.classList.remove('go'); void r.offsetWidth; r.classList.add('go'); return true;
}
// DROPLETS are real skin physics inside the orb (?parts=1: parts-orb.js DROP_PART rows, state s.prt.dr): a world action's result lands near the chain tip as a dimple and a spreading ripple. The timeline draws nothing of its own; it only shows the one-time label when the first real result arrives.
let dropNoted = false;
function noteDrop() { if (dropNoted) return; dropNoted = true; const n = $('dropnote'); n.classList.add('show'); setTimeout(() => n.classList.remove('show'), 7000); }
/* ONE LINK (pass 4): on a real action the orb's ring, the video's action label, the shared timecode and a tick on the activity strip all pulse in the same frame */
let stripPulseAt = -1e9, stripPulseT = 0, lastTc = '', posterDone = false;
function linkPulse(now) {
  stripPulseAt = now; stripPulseT = play.t;
  if (capEl.classList.contains('show')) { capEl.classList.remove('pulse'); void capEl.offsetWidth; capEl.classList.add('pulse'); }
  const tc = $('tc'); tc.classList.add('tick'); setTimeout(() => tc.classList.remove('tick'), 300);
}
function setPosters(id, ok) {
  const b = 'timeline-data/video/', on = ok && ST.hasVideo({ id }), p = $('orbposter'); posterDone = false;
  if (on) { const u = b + 'poster-orb-' + id + '.jpg'; p.onerror = () => p.classList.add('gone'); if (!p.src.endsWith(u)) p.src = u; p.classList.remove('gone');   /* a session without an orb poster (no orb scrub video yet): hide it, the page waits for the live orb */
    $('vid').poster = b + 'poster-game-' + id + '.jpg'; }
  else { p.classList.add('gone'); p.removeAttribute('src'); $('vid').removeAttribute('poster'); }
  $('orbwrap').classList.add('loading'); $('vidwrap').classList.add('loading');
}
function loadFade() {
  if (!posterDone && orbReady && orbClk && !orbClk.settling) { posterDone = true; $('orbposter').classList.add('gone'); $('orbwrap').classList.remove('loading'); }
  const vw = $('vidwrap'); if (vw.classList.contains('loading') && $('vid').readyState >= 2) vw.classList.remove('loading');
}

function causeFrame(now) {
  const c = ST.captionAt(S, play.t); if ((c ? c.key : null) !== (lastCap ? lastCap.key : null)) { lastCap = c; showCap(c); }
  if (play.on && prevPulseT != null) { const game = PT.isGame(S); for (const ev of ST.eventsBetween(S, prevPulseT, play.t)) { pulseLane(ev.lane); if (!(game && partsOn) && ringOrb(ev)) linkPulse(now); }
    if (game && partsOn && PT.dropletsBetween(S, prevPulseT, play.t).length) { noteDrop(); linkPulse(now); }   // a game session: the world answering a real action = a droplet in the orb's skin (the ring is for sessions without a world)
  }
  prevPulseT = play.t; loadFade();
  const tcs = fmt(play.t); if (tcs !== lastTc) { lastTc = tcs; $('tcv').textContent = tcs; }
  if (OPEN && !(play.t >= OPEN.t - 0.5 && play.t <= OPEN.t + OPEN.dur + 0.5)) OPEN = null;   // the opening clip is shown once, where it starts
  narrate(); if (document.body.classList.contains('novideo') && now - nowAt > 250) { nowAt = now; nowCard(); }
}
// the narration bar: in the story a step's beats; in the opening clip its beats; otherwise two plain standing lines. Each says what to look at on the video (or the feed) AND on the orb.
function narrate() {
  let head, v, o, key;
  if (tour && tour.plan[tour.cur]) { const st = tour.plan[tour.cur], b = ST.beatAt(st.beats, play.t - st.t); head = `<span class="k">Step ${st.i + 1} / ${tour.plan.length}</span> · ${esc(st.caption)}`; v = b.v; o = b.o; }
  else if (OPEN) { const b = ST.beatAt(OPEN.beats, play.t - OPEN.t); head = `<span class="k">Right now</span> · ${esc(OPEN.title)}`; v = b.v; o = b.o; }
  else { head = esc(ST.HOOK_SUB); v = S && S.video ? 'The label on the screen names each action as it happens.' : 'The list on the right shows what the agent is doing.'; o = PT.isGame(S) ? (partsOn ? 'The orb\'s skin pushes when the body acts, and a droplet lands when the world answers.' : 'The orb\'s skin pushes when the body acts.') : 'A ring crosses the orb at each action, and it swells while the agent thinks.'; }
  const pn = PT.isGame(S) ? PT.partsAt(S, P, play.t) : null;   // a game session: the orb lines name what is ACTIVE by part, one part per line, from the real events at the playhead (never the mind alone); the explanation sits on its own line below
  if (pn) { if (!tour && !OPEN) { head = '<span class="k">Right now</span> · what is active, by part'; v = PT.videoLineAt(S, play.t).text + (S && S.video ? '' : ' (from the action log)'); } o = pn.rows.join('\n') + (o && !/quiet|calm|no model call|no action/i.test(o) ? '\n' + o : ''); }
  key = head + '|' + v + '|' + o + '|' + (S && S.video ? 1 : 0); if (key === narrKey) return; narrKey = key;
  $('nhead').innerHTML = head; $('nvl').textContent = S && S.video ? 'Video' : 'Feed'; const nv = $('nvid'), no = $('norb'); nv.hidden = !v; no.hidden = !o; nv.lastChild.textContent = v || ''; no.lastChild.textContent = o || '';
}
// the plain live feed beside the orb when there is no video (generic tool names and activity labels only: no content)
function nowCard() {
  const c = lastCap, m = C.readoutModel(S, play.t), items = ST.feedItems(S, play.t, 7), big = $('nowbig');
  const pn = PT.isGame(S) ? PT.partsAt(S, P, play.t) : null, age = (a) => (a < 1.5 ? 'now' : a < 90 ? Math.round(a) + ' s ago' : Math.round(a / 60) + ' min ago'), key = (c ? c.key : '') + '|' + (m.calls.live ? 1 : 0) + '|' + items.map((i) => i.text + Math.round(play.t - i.t)).join(',') + '|' + (m.act ? m.act.activity : '') + '|' + (pn ? pn.text : '');
  if (key === nowKey) return; nowKey = key;
  if (pn) { big.textContent = pn.rows.join('\n'); big.classList.toggle('idle', !pn.active.length); } else { big.textContent = c ? c.text : m.calls.live ? 'thinking…' : 'between calls'; big.classList.toggle('idle', !c && !m.calls.live); }
  $('feed').innerHTML = items.map((i) => `<li class="k-${i.kind}${i.fail ? ' fail' : ''}"><i></i><span class="ago">${age(play.t - i.t)}</span><span>${esc(i.text)}</span></li>`).join('') || '<li><span class="ago"></span><span>nothing yet</span></li>';
  $('nowwhy').textContent = (m.act ? 'Working on: ' + human(m.act.activity) + '. ' : '') + 'The orb swells while it thinks; cyan haze when it reads, magenta when it writes.';
}
// ---- the live strip under the narration: what the agent does (top) and how the orb responds (bottom), 16 s back and 8 s ahead of the playhead, drawn from the same data as the lanes
let SH = 150, OV0 = 98; const strip = $('strip'), sx = strip.getContext('2d'), SLAB = 132, SPAST = 16, SFUT = 8, PB0 = 92;   // a game session's strip is taller: the parts band (PB0..) sits between the orb row and the whole-session row
 let SW = 700, ovCache = null;
function stripFit() { SH = PT.isGame(S) ? 192 : 150; OV0 = SH - 52; strip.style.height = SH + 'px'; const dp = window.devicePixelRatio || 1; SW = Math.max(320, strip.clientWidth || 700); strip.width = Math.round(SW * dp); strip.height = Math.round(SH * dp); ovCache = null; }
const stripT = (x) => { const pw = SW - SLAB - 14, t = play.t; return t - SPAST + (x - SLAB) / pw * (SPAST + SFUT); };
const stripOvT = (x) => S.lo + Math.max(0, Math.min(1, (x - SLAB) / (SW - SLAB - 14))) * (S.hi - S.lo);
const isBad = (e) => e.result === 'error' || e.result === 'cancelled' || e.result === 'timeout' || e.ok === false;
/* the whole-session density, binned to the strip width: events per bin (what it does), the share of each bin spent thinking, and the bins that hold a failure */
function overview(pw) {
  if (ovCache && ovCache.id === S.id && ovCache.pw === pw) return ovCache;
  const n = Math.max(20, Math.floor(pw / 3)), span = S.hi - S.lo || 1, act = new Float32Array(n), think = new Float32Array(n), fail = new Uint8Array(n), bi = (t) => Math.max(0, Math.min(n - 1, Math.floor((t - S.lo) / span * n)));
  if (S.actions && S.actions.length) { for (const e of S.actions) { if (e.kind === 'think' || e.kind === 'chat') continue; const world = e.kind === 'mining' || e.kind === 'building' || e.kind === 'crafting' || e.kind === 'combat'; if (!world && e.tier === 'controller') continue; act[bi(e.t)] += world ? 1 : 0.35; if (isBad(e)) fail[bi(e.t)] = 1; } }
  else for (const e of S.tools) { act[bi(e.t)] += 1; if (isBad(e)) fail[bi(e.t)] = 1; }
  for (const c of S.calls) { const d = Math.max(0.3, +c.dur || 0), b0 = bi(c.t), b1 = bi(c.t + d); for (let k = b0; k <= b1; k++) { const l = S.lo + k / n * span, h = l + span / n, ov = Math.min(h, c.t + d) - Math.max(l, c.t); if (ov > 0) think[k] = Math.min(1, think[k] + ov / (span / n)); } }
  let mx = 0; for (const v of act) mx = Math.max(mx, v);
  return (ovCache = { id: S.id, pw, n, act, think, fail, mx: mx || 1 });
}
// the parts band (a game session): the four parts as four thin rows on the same 24 s window: body ticks (its actions), fast-brain marks (reflex decisions and fast calls), factory bursts (programs, cards), mind bars (deep / builder calls)
function drawPartsBand(a, b, pw, XS) {
  const rh = 10, rows = ['body', 'fast', 'router', 'mind'], inr = (t) => t >= a - 0.5 && t <= b + 0.5;
  sx.fillStyle = COL.row; sx.fillRect(SLAB, PB0, pw, rh * 4 + 2); sx.font = `600 ${10.5 * uiK}px system-ui`;
  rows.forEach((k, i) => { sx.fillStyle = PT.PART_COL[k]; sx.fillRect(14, PB0 + 2 + i * rh, 6, 6); sx.fillText(PT.PART_NAME[k], 26, PB0 + 9 + i * rh); });
  sx.save(); sx.beginPath(); sx.rect(SLAB, PB0, pw, rh * 4 + 2); sx.clip();
  const tick = (k, t, w, al) => { sx.fillStyle = PT.PART_COL[k]; sx.globalAlpha = al; sx.fillRect(XS(t) - 1, PB0 + 1 + rows.indexOf(k) * rh, w, rh - 2); sx.globalAlpha = 1; };
  if (P) { for (const t of P.body) { if (t > b + 0.5) break; if (inr(t)) tick('body', t, 3, 0.95); } for (const t of P.fast) { if (t > b + 0.5) break; if (inr(t)) tick('fast', t, 3, 0.95); } for (const t of P.router) { if (t > b + 0.5) break; if (inr(t)) tick('router', t, 3, 0.55); } }
  else for (const e of S.actions) { if (e.t > b) break; if (e.t >= a && e.kind !== 'think') tick('body', e.t, 3, 0.95); }
  for (const c of S.calls) { if (c.t > b) break; const d = Math.max(0.3, +c.dur || 0); if (c.t + d < a) continue; const k = c.tier === 'fast' ? 'fast' : 'mind'; sx.fillStyle = PT.PART_COL[k]; sx.globalAlpha = k === 'mind' ? 0.8 : 0.45; sx.fillRect(XS(c.t), PB0 + 1 + rows.indexOf(k) * rh, Math.max(2, XS(c.t + d) - XS(c.t)), rh - 2); sx.globalAlpha = 1; }
  sx.restore();
}
function drawStrip() {
  if (!S) return; const dp = window.devicePixelRatio || 1, w = SW, t = play.t, a = t - SPAST, b = t + SFUT, pw = w - SLAB - 14, XS = (u) => SLAB + (u - a) / (b - a) * pw, nowM = performance.now();
  sx.setTransform(dp, 0, 0, dp, 0, 0); sx.clearRect(0, 0, w, SH);
  sx.font = `600 ${13 * uiK}px system-ui`; sx.fillStyle = '#e8edf6'; sx.fillText('What it does', 14, 30); sx.fillText('The orb reacts', 14, 70); sx.fillText('Whole session', 14, OV0 + 26);
  sx.font = `${11 * uiK}px system-ui`; sx.fillStyle = COL.dim; sx.fillText(S.actions ? 'actions + thinking' : 'tools + thinking', 14, 44); sx.fillText(PT.isGame(S) ? 'swell + skin' : 'swell + ripple', 14, 84 - 4); sx.fillText('red = failed', 14, OV0 + 42);
  sx.fillStyle = COL.row; sx.fillRect(SLAB, 6, pw, 40); sx.fillRect(SLAB, 52, pw, 28);
  sx.save(); sx.beginPath(); sx.rect(SLAB, 0, pw, 90); sx.clip();
  const keep = (e0, e1) => e1 >= a && e0 <= b;
  for (const c of S.calls) { if (c.t > b) break; const d = Math.max(0.3, +c.dur || 0); if (!keep(c.t, c.t + d)) continue; sx.fillStyle = 'rgba(255,61,223,.45)'; sx.fillRect(XS(c.t), 34, Math.max(2, XS(c.t + d) - XS(c.t)), 10); sx.fillStyle = 'rgba(255,61,223,.95)'; sx.fillRect(XS(c.t), 31, 2, 16); if (c.fresh > 0) { sx.fillStyle = COL.read; sx.fillRect(XS(c.t) - 1, 8, 3, 36); } }
  if (S.actions && S.actions.length) { for (const e of S.actions) { if (e.t > b) break; if (e.t < a || e.kind === 'think' || e.kind === 'chat') continue; const world = e.kind === 'mining' || e.kind === 'building' || e.kind === 'crafting' || e.kind === 'combat'; if (!world && e.tier === 'controller') continue; const bad = isBad(e); sx.fillStyle = bad ? COL.err : KIND[e.kind] || COL.dim; sx.fillRect(XS(e.t) - 1, world ? 10 : 24, 3, world ? 20 : 6); if (bad) { sx.beginPath(); sx.arc(XS(e.t) + 0.5, 9, 3.5, 0, 6.3); sx.fill(); } } }
  else for (const e of S.tools) { if (e.t > b) break; if (e.t < a) continue; const bad = e.ok === false; sx.fillStyle = bad ? COL.err : TOOL[e.name] || COL.dim; sx.fillRect(XS(e.t) - 1, 10, 3, 20); if (bad) { sx.beginPath(); sx.arc(XS(e.t) + 0.5, 9, 3.5, 0, 6.3); sx.fill(); } }
  const hi = S.chMax.push ? S.chMax.push.hi || 1 : 1, hs = S.chMax.surfE ? S.chMax.surfE.hi || 1 : 1, step = 3; sx.beginPath(); sx.moveTo(SLAB, 80);
  for (let x = 0; x <= pw; x += step) { const v = C.orbVal(S, 'push', a + x / pw * (b - a)); sx.lineTo(SLAB + x, 80 - 24 * Math.max(0, Math.min(1, (v || 0) / hi))); } sx.lineTo(SLAB + pw, 80); sx.closePath(); sx.fillStyle = 'rgba(255,61,223,.30)'; sx.fill();
  sx.beginPath(); for (let x = 0; x <= pw; x += step) { const v = C.orbVal(S, 'surfE', a + x / pw * (b - a)), y = 80 - 24 * Math.sqrt(Math.max(0, Math.min(1, (v || 0) / hs))); x ? sx.lineTo(SLAB + x, y) : sx.moveTo(SLAB, y); } sx.strokeStyle = 'rgba(232,237,246,.9)'; sx.lineWidth = 1.5; sx.stroke();
  const age = nowM - stripPulseAt;
  if (age < 800) { const k = age / 800, x = XS(stripPulseT); sx.strokeStyle = `rgba(196,236,218,${(1 - k).toFixed(3)})`; sx.lineWidth = 2; sx.beginPath(); sx.arc(x, 20, 6 + 20 * k, 0, 6.3); sx.stroke(); sx.fillStyle = `rgba(196,236,218,${(0.5 * (1 - k)).toFixed(3)})`; sx.fillRect(x - 2, 4, 4, 82); }
  sx.restore();
  if (PT.isGame(S)) drawPartsBand(a, b, pw, XS);
  const px = XS(t); sx.strokeStyle = COL.acc; sx.lineWidth = 2; sx.beginPath(); sx.moveTo(px, 2); sx.lineTo(px, PT.isGame(S) ? OV0 - 4 : 90); sx.stroke(); sx.fillStyle = COL.acc; sx.font = '600 11px system-ui'; sx.fillText('now', px + 5, 16);
  /* the whole-session row: density, thinking, failures, key moments, the playhead and the 24 s window above */
  const o = overview(pw), y1 = SH - 8, hmax = 34, bw = pw / o.n; sx.fillStyle = COL.row; sx.fillRect(SLAB, OV0 + 4, pw, SH - OV0 - 8);
  for (let k = 0; k < o.n; k++) { const x = SLAB + k * bw, hh = Math.sqrt(o.act[k] / o.mx) * hmax; if (o.think[k] > 0.02) { sx.fillStyle = `rgba(255,61,223,${(0.18 + 0.5 * o.think[k]).toFixed(3)})`; sx.fillRect(x, y1 - 5, Math.ceil(bw), 5); } if (hh > 0.5) { sx.fillStyle = 'rgba(255,196,70,.75)'; sx.fillRect(x, y1 - 7 - hh, Math.max(1, Math.ceil(bw) - 0.5), hh); } if (o.fail[k]) { sx.fillStyle = COL.err; sx.fillRect(x, OV0 + 8, Math.max(2, Math.ceil(bw)), 6); } }
  const OX = (u) => SLAB + (u - S.lo) / (S.hi - S.lo) * pw;
  sx.fillStyle = 'rgba(232,237,246,.10)'; sx.fillRect(OX(Math.max(S.lo, a)), OV0 + 4, Math.max(2, OX(Math.min(S.hi, b)) - OX(Math.max(S.lo, a))), SH - OV0 - 8);
  for (const m of KM) { const x = OX(m.t); sx.fillStyle = m.kind === 'errors' || m.kind === 'stuck' ? COL.err : '#fff'; sx.beginPath(); sx.moveTo(x, OV0 + 16); sx.lineTo(x + 5, OV0 + 22); sx.lineTo(x, OV0 + 28); sx.lineTo(x - 5, OV0 + 22); sx.closePath(); sx.fill(); }
  sx.strokeStyle = COL.acc; sx.lineWidth = 2; sx.beginPath(); sx.moveTo(OX(t), OV0 + 2); sx.lineTo(OX(t), SH - 4); sx.stroke();
}
strip.addEventListener('click', (e) => { if (!S) return; const r = strip.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (x < SLAB) return; seek(y >= OV0 ? stripOvT(x) : stripT(x), true); });
// ---- the 60-second story: the key moments in order, each seeked exactly, then played at 1x with its narration (beats) on screen
let tour = null, internal = 0, tourSeq = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TOURLBL = '▶ Watch the 60-second story';
function tourStop() { if (!tour) return; tour = null; document.body.classList.remove('touring'); $('tourbar').hidden = true; $('tourbtn').textContent = TOURLBL; $('tourbtn').classList.add('primary'); narrKey = ''; }
async function tourStart() {
  if (!S) return; if (tour) { tourStop(); return; }
  const plan = ST.tourPlan(S, MS); if (!plan.length) { $('tourbtn').title = 'this session has no key moments to tell a story from'; return; }
  const my = ++tourSeq, alive = () => tour && tour.my === my, t0 = performance.now(); tour = { my, plan, cur: 0 }; OPEN = null; narrKey = '';
  $('tourbtn').textContent = '■ Stop the story'; $('tourbtn').classList.remove('primary'); $('tourbar').hidden = false;
  document.body.classList.add('touring'); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); $('tourtxt').textContent = 'getting the orb ready';
  internal++; try { if (play.speed !== 1) setSpeed(1); if (!play.on) toggle(); } finally { internal--; }
  await waitFirstFrame(20000); if (!alive()) return;
  for (let i = 0; i < plan.length;) { if (!alive()) return; const st = plan[i]; tour.cur = i; tour.req = null;
    $('tourtxt').innerHTML = `<b>${i + 1} / ${plan.length}</b>`; $('tourback').disabled = i === 0; $('tournext').textContent = i === plan.length - 1 ? 'Finish' : 'Next \u25B6';
    internal++; try { view = C.clampView({ a: st.t - 25, b: st.t + 95 }, S.lo, S.hi); seek(st.t, false); } finally { internal--; }
    await sleep(250); if (tour && tour.req == null) await waitOrb(st.t, 15000); if (!alive()) return;
    const until = st.t + st.dur, cap = performance.now() + (st.dur * 2500 + 4000) * (window.__tourCapMul || 1);   // a step gives up after 2.5x its length in wall time (a machine too slow to play it); __tourCapMul is a test hook for the 0.17x headless renderer
    while (alive() && tour.req == null && play.t < until && performance.now() < cap) { $('tourprog').style.width = Math.min(100, (i + Math.max(0, Math.min(1, (play.t - st.t) / st.dur))) / plan.length * 100) + '%'; await sleep(120); }
    if (!alive()) return; i = tour.req != null ? tour.req : i + 1; }
  if (alive()) tourEnd();
}
/* the story never plays over a blank orb: it waits for the live orb's first frame, or for the rendered scrub-video frame to stand in for it */
function waitFirstFrame(ms) { return new Promise((res) => { const t0 = performance.now(), chk = () => { if (posterDone || (SV.ready && SV.shown) || performance.now() - t0 > ms) return res(); setTimeout(chk, 100); }; chk(); }); }
function hidePayoff() { const p = $('payoff'); if (p.hidden) return; p.hidden = true; if (!tour) $('tourbtn').classList.add('primary'); }
function tourEnd() { tourStop(); if (play.on) toggle(); $('payoff').hidden = false; $('tourbtn').classList.remove('primary'); $('payreplay').focus(); }
$('payreplay').onclick = () => { hidePayoff(); tourStart(); }; $('payclose').onclick = hidePayoff;
$('tourbtn').onclick = tourStart; $('tourstop').onclick = tourStop;
const tourGo = (d) => { if (!tour) return false; const n = tour.cur + d; if (n < 0) return true; tour.req = n; return true; };   // Next / Back (and the arrow keys): the loop above picks the request up within 120 ms; past the last step it ends the story
$('tournext').onclick = () => tourGo(1); $('tourback').onclick = () => tourGo(-1);
/* the colour legend: a first-run overlay on the orb (three icons, one word each), then on hover or focus of the ? */
{ const ow = $('orbwrap'); let first = true; try { first = !localStorage.getItem('tlKeySeen2'); localStorage.setItem('tlKeySeen2', '1'); } catch (e) { first = true; }
  if (first) { ow.classList.add('keyon'); setTimeout(() => ow.classList.remove('keyon'), 9000); }
  $('keybtn').onclick = () => { const o = ow.classList.toggle('keyon'); $('keybtn').setAttribute('aria-expanded', String(o)); }; }
function setDetails(on) { details = !!on; document.body.classList.toggle('details', details); $('detailsbtn').setAttribute('aria-pressed', String(details)); if (S) { layout(); orbSize(); stripFit(); legend(); renderPanel(); draw(); } else orbSize(); }
$('detailsbtn').onclick = () => setDetails(!details);
// hover tooltip: what the thing under the cursor is, in plain words
function tipText(r, t) {
  const dt = 6 / PW() * (view.b - view.a), near = (arr, k = 't') => { let b = null, bd = dt; for (const e of arr) { const d = Math.abs(e[k] - t); if (d < bd) { bd = d; b = e; } } return b; };
  if (r.k === 'tools' && S.actions) { const e = near(S.actions.filter((a) => a.t >= t - dt && a.t <= t + dt && a.kind !== 'think')); return e && `${fmt(e.t)} · ${ST.actionWord(e)}${e.result === 'error' || e.result === 'cancelled' || e.result === 'timeout' ? ' (failed)' : ''}`; }
  if (r.k === 'tools') { const e = near(S.tools); return e && `${fmt(e.t)} · ${ST.toolWord(e.name)} (${e.name})${e.ok === false ? ' · failed' : ''}`; }
  if (r.k === 'calls') { const e = S.calls.find((c) => t >= c.t - dt && t <= c.t + Math.max(0.3, +c.dur || 0) + dt); return e && `${fmt(e.t)} · ${S.size_unit === 'tokens' ? 'model call' : 'brain decision'}${Number.isFinite(+e.dur) ? ' · ' + (+e.dur).toFixed(1) + ' s' : ''}`; }
  if (r.k === 'intent' && S.activity) { const e = S.activity.find((a) => t >= a.t0 && t <= a.t1); return e && `${human(e.activity)} · ${e.progress}`; }
  if (r.k === 'perceived' && S.ratings) { const w = S.ratings.find((q) => t >= q.t0 && t <= q.t1 && q.log); return w && `rated ${w.log.thrash_chill} of 7 · ${human(w.log.state)}`; }
  return null;
}
function tipShow(e) { const r = rowAt(e.offsetY), tip = $('tip'); const txt = r && e.offsetX > LABW && !drag ? tipText(r, T(e.offsetX)) : null; if (!txt) { tip.style.display = 'none'; return; } tip.textContent = txt; tip.style.display = 'block'; tip.style.left = Math.min(window.innerWidth - tip.offsetWidth - 8, e.clientX + 14) + 'px'; tip.style.top = Math.max(4, e.clientY - 34) + 'px'; }
// tick: the orb paces the playhead only when it is a little behind; an orb reading far behind (a fresh orb page that has not yet reached the playhead) is re-seeked by needReseek, it never drags the playhead back to ~0 (first-load race seen 12-04)
function tick(now) { { const a = SC.frame(now); if (a) { if (a.kind === 'snap') { if (!svUpdate().snap) { /* the video shows the frame: the orb is not asked for a checkpoint state */ } else orbSend('scrub', a.t); } else { clearTimeout(seekTimer); seekPend = false; orbSend(true, a.t); } setSync(); } }
  if (play.on && S) { const hold = SC.dragging || (orbReady && orbClk && orbClk.settling && nowAbs() - orbClk.wall < 3000);   // the orb is rebuilding the state at the playhead: the playhead waits; and it never runs ahead of an orb that cannot keep up
    if (!hold) { play.t += (now - play.last) / 1000 * play.speed; if (orbClk && !orbClk.settling && nowAbs() - orbClk.wall < 1500) { const on = F.orbNowOf(orbClk, nowAbs()); if (play.t - on < 10 + 2 * play.speed) play.t = F.pacedPlayT(play.t, on, play.speed); } } if (play.t >= S.hi) { play.t = S.hi; toggle(); } if (play.t > view.b - (view.b - view.a) * 0.05) { const sp = view.b - view.a; view = C.clampView({ a: play.t - sp * 0.1, b: play.t + sp * 0.9 }, S.lo, S.hi); } draw(); hashSoon(); setSync(); } play.last = now; if (S) { VID.follow({ t: play.t, on: play.on, speed: play.speed }); causeFrame(now); } requestAnimationFrame(tick); }
setInterval(setSync, 500);
// ---------- deep links ----------
let hashT = 0;
function hashNow() { if (!S) return; history.replaceState(null, '', location.pathname + C.makeHash({ s: S.id, t: play.t, z: view.b - view.a, v: view.a, A: pins.A, B: pins.B, sel, names })); }
function hashSoon() { if (play.on) { if (!hashT) hashT = setTimeout(() => { hashT = 0; hashNow(); }, 500); return; } clearTimeout(hashT); hashT = setTimeout(() => { hashT = 0; hashNow(); }, 250); }   // throttled while playing (a debounce never fires during play)
window.addEventListener('hashchange', () => { const h = C.parseHash(location.hash); if (!h.s || !IX.sessions.some((s) => s.id === h.s)) return;
  if (h.s !== (S && S.id)) { $('pick').value = h.s; load(h.s, h); return; }
  if (h.t == null && h.z == null) return; const mine = C.makeHash({ s: S.id, t: play.t, z: view.b - view.a, v: view.a, A: pins.A, B: pins.B, sel, names }); if (mine === location.hash) return;   // our own replaceState does not fire hashchange; a pasted / edited link in the same session applies
  // forensic tl3 #6: IN PLACE (no reload of the session or the orb page): the view, the pins, the selection and the names are applied and the orb is steered to the playhead
  if (h.z) { const c = h.v != null ? h.v + h.z / 2 : h.t != null ? h.t : (view.a + view.b) / 2; view = C.clampView({ a: c - h.z / 2, b: c + h.z / 2 }, S.lo, S.hi); }
  pins = { A: h.A, B: h.B, snapA: null, snapB: null }; sel = h.sel; names = h.names.length ? h.names : (h.n && h.sel ? [{ t0: h.sel[0], t1: h.sel[1], n: h.n }] : []); pinsPending = pins.A != null || pins.B != null;
  if (h.t != null) seek(h.t, false); else draw(); renderPanel(); });
new ResizeObserver(() => { orbSize(); if (S) { layout(); stripFit(); draw(); } }).observe($('center'));
window.addEventListener('resize', () => { orbSize(); if (S) { layout(); orbSize(); stripFit(); draw(); } });
(async () => {
  IX = await (await fetch('timeline-data/index.json')).json(); orbSize();
  for (const s of IX.sessions) { const l = C.sessionLabel(s); $('pick').add(new Option(l.short + (s.est_timing ? ' · est. timing' : ''), s.id)); }
  const h = C.parseHash(location.hash), qp = new URLSearchParams(location.search), q = qp.get('s'), want = h.s || q || ((ST.DEFAULT_ORDER || [ST.DEFAULT_SESSION]).find((id) => IX.sessions.some((s) => s.id === id)) || null);   // no link: open on the best story (recorded gameplay)
  if (want && IX.sessions.some((s) => s.id === want)) $('pick').value = want;
  if (qp.get('details')) setDetails(true);
  $('pick').onchange = () => { $('pick').blur(); pickSession($('pick').value); };   // threshold tl3 #3: focus leaves the list, so Space / Home / arrows work at once
  await load($('pick').value, h); requestAnimationFrame(tick);
})();
window.__tl = { get px() { return X(play.t); }, get dragging() { return SC.dragging; }, vid: VID.el, seek: (t) => seek(t, true), get t() { return play.t; }, get orbClk() { return orbClk; }, get story() { return tour ? tour.cur : -1; }, get open() { return !!OPEN; } };   // test hook (workbench/proof-timeline/verify-c3.mjs): seek the page's playhead (and so the orb) to an EXACT time
