// lab11/overlay-fields.js: THE field registry of the F3 overlay (proof-1202 c2 Depth, structural fix). Pure data + pure helpers, no DOM.
// EVERY value the overlay prints is rendered through fv(key, value) (label + value + unit, precision all from the row below), every header / note / status word through lab(key). So a name,
// a unit and a precision are identical in every tier by construction, the help tier (H) is generated from this same table, and overlay-fields.test.mjs walks it.
// Row: { key, label, unit | unitless (the reason), gloss (ONE plain sentence for a newcomer, <= 44 chars), more (hover text), tiers [1,2,3], d (decimals) | fmt ('ik' compact tokens | 'pct' | 'sig' | 'int' | 'vec' | 'text'), sign, src (path in orb.debugState() | null + local) }
// unit '*' = chosen per row by the caller (cause table); the caller must pass {unit}.
export const KEYS_LINE = 'F3/F7 next · ⇧F3 back · H help · P pause · C copy · L log · T traces · K chain · Esc close';
export const KEYS_ROWS = ['F3/F7 next · ⇧F3 back · H help · P pause', 'C copy · L log · T traces · K chain · Esc close'];
const T123 = [1, 2, 3], T23 = [2, 3], T2 = [2], T3 = [3];
const R = [];
let PG = 'keys';   // help page of the rows defined below (H cycles the pages)
const def = (key, label, unit, gloss, tiers, src, x = {}) => R.push({ key, label, unit: x.unitless ? null : unit, unitless: x.unitless || null, gloss, more: x.more || gloss, tiers, src: src || null, local: !src, d: x.d == null ? 2 : x.d, fmt: x.fmt || null, sign: !!x.sign, kind: x.kind || 'num', lead: x.lead || null, nohelp: false, page: PG });
const word = (key, label, gloss, tiers, more, x = {}) => def(key, label, null, gloss, tiers, x.src || null, { unitless: 'a word, not a number', kind: x.kind || 'word', more, ...x });
// ---- status words (what the first word of the top row means)
word('REPLAY', 'REPLAY', 'events come from a recorded real session', T123, 'REPLAY = the page plays a recorded real agent session (timestamps shifted); DEMO = synthetic events', { src: 'agent.status' });
word('EST', 'estimated call timing · modeled read/write phases', 'call timing in this trace is reconstructed', T123, 'ESTIMATED TIMING: every call in this trace is flagged est (cc_08: all 102). Its start time and duration are RECONSTRUCTED, not measured; each call is then modeled as a 0.5 s read followed by a write that starts 0.3 s after the call begins and streams its output evenly over the call duration. Token sizes are real; the phase boundaries and the streaming rate are modeled.');
word('DEMO', 'DEMO', 'events are synthetic (no recorded session)', T123, 'DEMO = the page makes up its own events; nothing real is shown');
word('NC', 'NC', 'no agent data supplied to this page', T123, 'NC = not connected: the page has no agent object at all');
word('STALE', 'STALE', 'the live feed has gone quiet (feed too old)', T123, 'STALE = a live feed has not delivered for a while; the numbers are old');
word('PAUSED', 'PAUSED', 'orb clock frozen; P resumes it', T123, 'PAUSED = the orb clock is stopped so you can read; the page still draws. Press P to resume', { src: 'paused' });
word('faults', '!', 'a problem flag (bad cells, stale feed, low fps)', T123, '! = a fault: nan cells, feed error or stale, fps under the 55 fps line, or a clamped time step', { src: 'faults', lead: '!' });
word('noTrace', 'no trace', 'the replay file could not be loaded', T123, 'no trace: <name> = ?replay= named a trace that is missing, empty or malformed; nothing is replayed');
word('verdict', 'MOVING', 'one sentence: why it moves or is still', T123, 'MOVING because / STILL because = computed from the same numbers shown on screen (event, rings, swirl, skin)', { src: 'verdict', lead: 'STILL', fmt: 'text' });
// ---- perf
def('fps', '', 'fps', 'frames drawn per second; under 55 is flagged', T123, 'perf.fps', { d: 0, lead: 'fps' });
def('feedAge', 'age', 's', 'seconds since the live feed last delivered', T123, 'agent.feedAgeS', { d: 0 });
def('frameP50', 'frame p50', 'ms', 'typical (median) time between frames', T23, 'perf.frameMs.p50', { d: 0 });
def('frameP95', 'p95', 'ms', 'slow frames: 95 in 100 are faster than this', T123, 'perf.frameMs.p95', { d: 0 });
def('frameMax', 'max', 'ms', 'the single slowest recent frame', T23, 'perf.frameMs.max', { d: 0 });
def('simMs', 'sim', 'ms/step', 'physics cost of one engine step', T23, 'perf.simMsStep', { d: 1 });
def('grainMs', 'grain', 'ms/step', 'dot-particle cost of one step', T23, 'perf.grainMsStep', { d: 1 });
def('overlayMs', 'overlay', 'ms', 'what this panel itself costs per refresh', T23, 'perf.overlayMs', { d: 2, more: 'overlay = this panel\'s own cost per refresh; it halves its refresh rate while over 1 ms' });
def('budgetTot', 'frame budget', 'ms', 'bar: S sim, o overlay, . free, of one frame', T23, null, { d: 1, more: 'frame budget = sim ms (S) + overlay ms (o) out of one 60 fps frame; . = headroom' });
def('budgetLim', 'of', 'ms', 'length of one frame at 60 fps', T23, null, { d: 1 });
def('gpuMs', 'gpu', 'ms', 'GPU time per frame (not measured: shows -)', T23, 'perf.gpuMs', { d: 1 });
def('renderMs', 'render', 'ms', 'draw time per frame (not measured: shows -)', T23, 'perf.renderMs', { d: 1 });
word('renderer', 'renderer', 'which renderer draws the orb', T23, 'renderer = jade liquid, sand skin or dots', { src: 'renderer.kind' });
def('t', 't', 's', 'engine clock; frozen while paused', T23, 't', { d: 1 });
word('flags', 'flags', 'URL options this page runs with', T3.concat(T2), 'flags = the query string, e.g. sh=1 jade=1', { src: 'renderer.flags' });
def('dotsLive', 'dots', 'live', 'dot particles alive now', T23, 'perf.dots.live', { fmt: 'ik' });
def('dotsCap', 'cap', 'dots', 'most dot particles allowed', T23, 'perf.dots.cap', { fmt: 'ik' });
// ---- agent
def('nowTok', 'now', 'tok', 'the event playing now: R read or W write, size', T123, 'agent.now.tokens', { d: 0, more: 'now = the live event: kind (R read, W write), its size in tokens, its age and its length' });
def('nowAge', 'age', 's', 'seconds since that event started', T123, 'agent.now.ageS', { d: 1 });
def('nowDur', 'dur', 's', 'how long that event lasts in all', T123, 'agent.now.durS', { d: 1 });
def('inRate1', 'in (1 s)', 'tok/s', 'tokens flowing into the orb, last second', T123, 'agent.rate.tokPerS1', { d: 0 });
def('inRate10', '(10 s)', 'tok/s', 'the same, averaged over 10 seconds', T123, 'agent.rate.tokPerS10', { d: 0 });
def('evPerMin', 'events', 'ev/min', 'events started in the last minute', T123, 'agent.rate.eventsPerMin', { d: 0 });
def('ctxTok', 'ctx', 'tok', 'tokens the agent holds in its context now', T123, 'agent.ctx.tokens', { fmt: 'ik' });
def('ctxPreset', 'ctx (preset)', 'tok', 'preset context size, not measured from the trace', T123, 'agent.ctx.tokens', { fmt: 'ik', more: 'shown when agent.ctx.source is preset: the page controls (tokens in context) set this number; events add visual deposits but do not update it; a trace that records the call prefill shows ctx (measured) instead' });
def('readShare', 'read', '%', 'share of recent tokens that were reads', T123, 'agent.rate.readShare', { fmt: 'pct', more: 'read = share of the last minute\'s tokens that were reads (cyan R); the rest are writes (magenta W)' });
def('layerCrust', 'crust', 'tok', 'newest context layer: fast outer arms', T2, 'agent.ctx.layers.crust.tok', { fmt: 'ik' });
def('layerMantle', 'mantle', 'tok', 'middle context layer', T2, 'agent.ctx.layers.mantle.tok', { fmt: 'ik' });
def('layerCore', 'core', 'tok', 'oldest context layer: big slow arms', T2, 'agent.ctx.layers.core.tok', { fmt: 'ik' });
def('sizeCtx', 'size = context held (slow)', 'x R0', 'orb size follows context held, slowly (25 s)', T2, 'chain.scale.rs', { d: 3, more: 'the orb radius over its rest radius. It follows the physical token ledger (volume = context held) with an e-fold of 25 s and a quarter of the cube-root volume, so one event moves it by at most 1 % of R in the first second (ctxradius.js BUDGET).' });
word('src', 'src', 'where events come from, and its status', T2, 'src = the event source (demo or replayed trace) and its status', { src: 'agent.source' });
word('tool', 'tool', 'tool name of the live event (n/a if none)', T2, 'tool / turn / tier = the live event\'s tool, turn kind and tier when the feed carries them', { src: 'agent.detail.tool' });
def('queueN', 'queue', 'ev', 'events waiting to be played into the orb', T2, 'agent.queue.n', { d: 0 });
def('queueNext', 'next in', 's', 'seconds until the next queued event', T2, 'agent.queue.nextInS', { d: 1 });
word('recent', 'recent', 'newest events first (L pins 30); > marks a cause', T23, 'recent = the newest events, newest first: age, kind#id, tokens. A ">" row is the event driving a cause row', { kind: 'head' });
def('recentAge', 'ago', 's', 'seconds since that event started', T23, 'agent.recent[].ageS', { d: 1 });
word('evId', 'id', 'event id: the same #id in the cause rows', T23, 'id = identifier of one event (e.g. e17), printed kind#id; not a quantity', { src: 'agent.recent[].id' });
def('recentTok', 'tok', 'tok', 'size of that event', T23, 'agent.recent[].tokens', { fmt: 'ik' });
PG = 'phys';
// ---- chain (swirl)
def('swirl', 'swirl', 'rad/s', 'spin of the whole orb (omega); + is counter-clockwise', T123, 'chain.omega', { sign: true, more: 'swirl (omega) = sum(len*w)/sum(len) over the six chain arms, rad/s about the swirl axis; omega is the same quantity' });
def('tipOmega', 'tip turn', 'rad/s', 'how fast the tip circles (arms turn only)', T23, 'chain.tipOmega', { sign: true });
def('axis', 'axis', 'unit vector', 'direction the orb spins about (length 1)', T2, 'chain.axis', { fmt: 'vec' });
def('tipR', 'tipR', 'R', 'tip distance from the centre; 1 R = the skin', T2, 'chain.tipR', { more: 'tipR = distance of the chain tip from the centre in orb radii R (above 1 R it pokes out)' });
def('tipAt', 'tip at', 'u', 'where the tip is (x, y, z), in chain units', T2, 'chain.tip', { fmt: 'vec' });
def('tipV', 'tip speed', 'u/s', 'how fast the tip moves through space', T2, 'chain.tipV', { d: 2 });
word('arm', 'arm', 'table: the six chain arms, one per row', T2, 'arm = chain arm index, its context band, its rate about the swirl axis (rad/s) and length (chain units u)', { kind: 'head' });
def('armIdx', '#', null, 'arm number, 0 to 5 (0 = oldest core)', T2, 'chain.arms[].i', { d: 0, fmt: 'int', unitless: 'an index, not a quantity' });
def('armRate', 'actual', 'rad/s', 'actual spin about the swirl axis, with swing', T2, 'chain.arms[].wAct', { d: 2, more: 'actual = drive x (1 + swing) for the end arm while a write is growing it; the other arms equal their drive rate' });
def('armDrive', 'drive', 'rad/s', 'base drive spin about the swirl axis, no swing', T2, 'chain.arms[].w', { d: 2 });
def('armLen', 'len', 'u', 'this arm\'s length in chain units', T2, 'chain.arms[].len', { d: 2 });
// owner 2026-12-02 (F3 Chain): the epicycle chain read arm by arm (debugState().chain.links, END first). Reads grow an arm, writes swing it and set its spin.
word('chHead', 'CHAIN', 'section: what each chain arm is doing, end arm first', T2, 'CHAIN = one row per epicycle arm, the end (smallest, fastest, shortest memory) first down to the core (biggest, slowest, the whole session): memory rung, size vs rest, spin, and the read / write share of its recent input', { kind: 'head', lead: 'CHAIN', src: 'chain.links' });
word('chRule', 'reads/writes', 'reads grow an arm; writes swing it, set its spin', T2, 'reads GROW an arm (x = the read input along the arm); writes SWING it and set its SPIN (y = the write input); with no writes the arms coast down', { src: 'chain.links' });
word('chRung', 'rung', 'arm memory: end = last seconds, core = session', T2, 'each arm is a memory rung: it averages the agent over its time constant. Work ladder end -> core 5 s / 30 s / 2 min / 10 min / 1 h / session; game 1 s / 5 s / 30 s / 3 min / 10 min / session; ?ladder= sets it. The core is the biggest and slowest arm, the end the smallest and fastest', { src: 'chain.links[].mem' });
def('chSize', 'size', 'x rest', 'arm length vs its rest length; reads grow it', T2, 'chain.links[].size', { d: 1, more: 'size = the drawn arm length over its rest length (1.0 = at rest), the same number the chain drawing uses; a read grows the arm, a write swings it and lengthens it less' });
def('chSpin', 'spin', 'rad/s', 'how fast the arm turns; writes set it', T2, 'chain.links[].spin', { d: 2, more: 'spin = the arm\'s actual turning rate (the drawing\'s number): the speed only (rad/s): which way it looks like it turns depends on the side you view the chain from, and each band\'s second arm turns the other way, a dot = still; writes set it, with no writes the arms coast down' });
def('chRead', 'R', '%', 'share of its recent input that was reads', T2, 'chain.links[].readShare', { fmt: 'pct', more: 'R = reads\' share of this arm\'s current input (read x / (read x + write y)); the row is cyan when reads dominate' });
def('chWrite', 'W', '%', 'share of its recent input that was writes', T2, 'chain.links[].writeShare', { fmt: 'pct', more: 'W = writes\' share of this arm\'s current input; the row is magenta when writes dominate' });
word('chBar', 'bar', '8 cells: input now, solid = read, shaded = write', T2, 'bar = 8 cells: filled cells = how much input the arm has now (fewer = coasting); solid cells are read, shaded cells write; dots are empty', { src: 'chain.links[].level' });
def('bandCrust', 'band crust', 'rad/s', 'spin rate of the newest-tokens band', T2, 'bands.crust.omega', { d: 2 });
def('bandMantle', 'mantle', 'rad/s', 'spin rate of the middle band', T2, 'bands.mantle.omega', { d: 2 });
def('bandCore', 'core', 'rad/s', 'spin rate of the oldest band', T2, 'bands.core.omega', { d: 2 });
def('inject', 'inject', 'tok/s', 'tokens per second fed into the bands', T2, 'bands.injectRate', { fmt: 'ik' });
// ---- surface (SH skin)
word('surface', 'surface', 'the liquid skin: moving or still (needs sh=1)', T123, 'surface = the liquid skin, simulated as spherical harmonics (SH); moving or still comes from its energy', { src: 'surface.moving' });
word('SH', 'SH', 'spherical harmonics: the skin\'s building blocks', T23, 'SH = spherical-harmonic bank; the skin height is a sum of modes up to degree L', { kind: 'head', lead: 'surface (SH)' });
def('surfHz', 'sampled', 'Hz', 'how often the skin state is re-read', T23, null, { d: 0 });
def('surfE', 'E', 'rel', 'skin energy, relative; 0 = flat and still', T23, 'surface.energy', { d: 4, more: 'E = surface energy of the skin height field, relative units (rel); falls to 0 as the liquid settles' });
def('asp', 'asp', 'ratio', 'egg shape: tallest / widest; 1 = round ball', T23, 'surface.aspect', { d: 2 });
def('nan', 'nan', 'cells', 'broken (not-a-number) skin cells; must be 0', T23, 'surface.nan', { d: 0 });
def('peakMax', 'peak max', 'R', 'highest skin bump above the rest radius', T2, 'surface.peak.max', { d: 3 });
def('peakMin', 'min', 'R', 'deepest skin dent below the rest radius', T2, 'surface.peak.min', { d: 3 });
def('rings', 'rings', 'pulses', 'splash rings alive on the skin', T123, 'surface.rings.n', { d: 0, more: 'rings = splash ring pulses launched by events and still travelling over the skin' });
def('ringTop', 'top', 'R', 'strength of the biggest ring', T23, 'surface.rings.top.amp', { d: 2 });
def('ringAge', 'age', 's', 'seconds since that ring was launched', T23, 'surface.rings.top.ageS', { d: 1 });
def('lawL', 'law L', 'modes', 'skin law: top SH degree (how fine the ripples)', T2, 'surface.law.L', { d: 0, more: 'law = the liquid\'s fixed physics constants: L (top SH degree), GM (drag), NU (viscosity), w (wave speed)' });
def('lawGM', 'GM', '1/s', 'damping: how fast the skin waves die out', T2, 'surface.law.GM', { d: 0, more: 'GM = damping rate of the skin waves, in 1/s (surface-sh.js: g_l = GM + NU(l-1)(2l+1))' });
def('lawNU', 'NU', '1/s', 'viscous damping: smooths the small ripples', T2, 'surface.law.NU', { d: 0, more: 'NU = viscous damping rate, in 1/s per mode step (grows with the ripple degree l)' });
def('lawW', 'wave w', 'rad/s', 'angular rate of the skin waves (rad/s)', T2, 'surface.law.wave', { d: 0 });
def('contactX', 'contact x', 'R', 'how far the tip pushes the skin', T2, 'surface.contact.x', { d: 2 });
def('contactVt', 'vt', 'R/s', 'tip slide speed along the skin', T2, 'surface.contact.vt', { d: 1 });
def('contactVr', 'vr', 'R/s', 'tip speed into the skin', T2, 'surface.contact.vr', { d: 1 });
PG = 'signals';
// ---- session-dynamics signals
word('signals', 'signals', 'session dynamics signals from our call sizes/timings', T23, 'signals = published session-dynamics formulas applied to our own call sizes and timings; no text involved', { kind: 'head' });
word('OURS', 'OURS', 'marker: published formulas, our own data', T23, 'OURS = computed here from our own call sizes and timings, not external data', { kind: 'note' });
def('effort', 'effort', 'calls/win', 'how busy the agent is: calls per window', T23, 'agent.signals.effort', { d: 2, fmt: 'sig' });
def('focus', 'focus change', 'energy dist x1000', 'focus change: how far the read/write mix moved (energy distance x1000)', T23, 'agent.signals.focus', { d: 2, fmt: 'sig' });
def('motion', 'motion', '% vs recent', '% change vs recent (log ratio x100)', T23, 'agent.signals.motion', { d: 2, fmt: 'sig' });
def('spread', 'spread', 'size var x1000', 'how varied the call sizes are (variation x1000)', T23, 'agent.signals.spread', { d: 2, fmt: 'sig' });
def('looping', 'looping', '0..1', '0 to 1: the same calls repeating at a fixed period', T23, 'agent.signals.looping', { d: 2, fmt: 'sig', more: 'LOOP detector: of the last 12 calls, the share that repeat the call 1 to 4 steps earlier (same tool names, output and fresh-input size within 15 and 30 percent); about .1 for ordinary work, 1 for a strict poll or retry loop; 0 once the last call is over 2 min old or fewer than 3 in 10 name a tool; - with fewer than 8 calls in 10 min (the row span is the recurrence window of dwelling, not of looping)' });
def('dwelling', 'dwelling', '0..1', '0 to 1: staying on one call size', T23, 'agent.signals.dwelling', { d: 2, fmt: 'sig', more: 'a 0..1 fraction of recurrence points (above .5 flagged), over the last up to 12 signal windows (the row label shows N x window seconds, and Kok when only K have events); empty windows keep their position and are masked (never recurrent, never adjacent); needs 4 windows with events, else -' });
def('windowsN', 'windows', 'done', 'finished signal windows so far', T23, 'agent.signals.windows', { d: 0 });
def('winS', 'each', 's', 'length of one signal window', T23, null, { d: 0 });
def('noiseP', 'noise p', 'prob', 'chance the signals are pure noise', T23, 'agent.signals.noiseP', { d: 2 });
def('motionNeed', 'motion needs', 'windows', 'windows needed before motion shows', T23, null, { d: 0 });
// ---- causal view
word('why', 'why is it moving', 'cause table: each input and the motion it made', T3, 'why is it moving = the cause table: input -> motion, with the event that drove each row', { kind: 'head' });
def('causeMag', 'motion (cause)', '*', 'the motion itself (unit differs per row)', T3, 'causes[].mag', { d: 2, fmt: 'mag', more: 'causeMag = the size of that effect; its unit is printed after it (rad/s, R, ratio, dots, share)' });
def('causeDrv', '<-', '*', 'the input behind it (unit printed)', T3, 'causes[].driverVal', { fmt: 'drv', d: 2 });
def('byTok', 'by', 'tok', 'size of the event that drove the row', T3, 'causes[].drivingTokens', { fmt: 'ik' });
def('byShare', 'share of drive', '%', 'share of the row\'s drive from this event', T3, 'causes[].share', { fmt: 'pct' });
def('byAge', 'ago (by event)', 's', 'how long ago that event started', T3, 'causes[].lagS', { d: 1 });
word('byHeur', '(heuristic)', 'no exact link: shown is the newest/biggest recent', T3, 'heuristic = the page cannot say which event drove this row; the event shown is the newest or biggest recent one, a guess', { kind: 'note' });
word('causeId', 'cause rows', 'the row names: swirl, tip, rings, swell, push, aspect, dots, color, idle', T3, 'cause rows = one row per input: swirl, tip, rings (splash), swell, push, aspect (egg), dots, color, idle', { kind: 'head' });
// one definition per cause row id (causes[].id): the row's hover and the help tier use these
word('c_swirl', 'row: swirl', 'whole-orb spin (omega), fed by token injection', T3, 'swirl row = the whole-orb spin omega (rad/s), set by how many tokens flow into each context band', { kind: 'cause' });
word('c_tip', 'row: tip', 'the chain tip circling (arms turn, lengths fixed)', T3, 'tip row = how fast the tip of the six-arm chain circles, rad/s', { kind: 'cause' });
word('c_rings', 'row: rings', 'splash ring on the skin; size set by tip speed', T3, 'rings row = height of the biggest splash ring (R); kicked by the paddle (tip speed) when an event moves the tip', { kind: 'cause' });
word('c_swell', 'row: swell', 'broad bulge of the skin after a hit', T3, 'swell row = tallest broad bulge of the skin (R), the slow liquid modes pushed by the tip or by the token rate', { kind: 'cause' });
word('c_push', 'row: push', 'how far the tip pushes into the skin', T3, 'push row = depth the tip presses into the skin (R); larger events lengthen the arms', { kind: 'cause' });
word('c_aspect', 'row: aspect', 'egg shape: tallest / widest, 1 = round', T3, 'aspect row = how egg-shaped the skin is (ratio of tallest to widest; 1 = a round ball)', { kind: 'cause' });
word('c_dots', 'row: dots', 'dot particles alive; events spawn new ones', T3, 'dots row = dot particles alive now; each event spawns dots in proportion to its tokens', { kind: 'cause' });
word('c_color', 'row: color', 'read vs write mix of recent tokens', T3, 'color row = share of recent tokens that were reads (cyan) rather than writes (magenta); it sets the orb colour mix', { kind: 'cause' });
word('c_idle', 'row: idle', 'nothing driving it: the orb is coasting', T3, 'idle row = shown when no event is driving the orb; arms coast and the skin settles', { kind: 'cause' });
word('noEvent', 'no single event', 'row has no one driving event: it sums several', T3, 'no single event (sum of N) = this row is the total effect of the last N events, so no one event id can be named', { kind: 'note' });
word('rule', 'rule', 'the formula behind the cause rows', T3, 'rule = the law each cause follows', { kind: 'note' });
word('active', 'active', 'events running right now', T3, 'active = events currently in progress: id, kind, tokens', { kind: 'head', src: 'events' });
word('keys', 'keys', 'key bindings (printed on every tier)', T123, KEYS_LINE, { kind: 'head' });
word('headAgent', 'AGENT', 'section: what the agent is doing', T23, 'AGENT = the agent\'s events and context', { kind: 'head', lead: 'AGENT' });
word('headPhys', 'ORB PHYSICS', 'section: the orb\'s own physics and drawing', T2, 'ORB PHYSICS / RENDER = chain, bands, skin and cost', { kind: 'head', lead: 'ORB PHYSICS' });
PG = 'tiles';
// ---- s36 HUD band tiles (hud.js): big numerals at the top; the tile name is a trace channel
def('hudRead', 'READ', 'tok/s', 'tokens per second being read right now', T123, null, { fmt: 'ik', more: 'READ tile: live input tokens per second (reads playing now); below it the last read size and the reads in the last 60 s. Flashes cyan when a read starts' });
def('hudWrite', 'WRITE', 'tok/s', 'tokens per second being written right now', T123, null, { fmt: 'ik', more: 'WRITE tile: live output tokens per second (writes playing now); below it the last write size and the writes in the last 60 s. Flashes magenta when a write starts' });
def('hudThink', 'THINK', 'tok/s', 'tokens per second being thought right now', T123, null, { fmt: 'ik', more: 'THINK tile: live thinking tokens per second; shows not in this trace when the trace has no thinking events' });
def('hudTool', 'TOOL', 'calls/60 s', 'tool calls in the last minute, with the tool name', T123, null, { fmt: 'int', more: 'TOOL tile: the generic name of the latest tool call (Read, Edit, Bash, ...; anything not on the whitelist shows as other; ?toolnames=0 shows anonymous classes c0..c7) and the tool calls in the last 60 s' });
def('hudCtx', 'CONTEXT', '% full', 'how full the context window is', T123, null, { fmt: 'pct', more: 'CONTEXT tile: the latest measured prefill over the 200k window; shows preset when the trace carries no prefill' });
def('hudCache', 'CACHE', '% hit', 'share of the prompt served from cache', T123, null, { fmt: 'pct', more: 'CACHE tile: cached / prefill over the last 60 s; shows n/a when the trace has no prefill' });
def('hudLat', 'LATENCY', 's', 'how long the last call took', T123, null, { d: 1, more: 'LATENCY tile: the duration of the latest write (the call), in seconds' });
// ---- s36 TRACES panel (hud.js TRACES): one row per trace channel; unit is what the live value counts
def('tr_read', 'read', 'tok/s', 'fresh input tokens flowing in now', T23, null, { fmt: 'ik' });
def('tr_write', 'write', 'tok/s', 'output tokens being written now', T23, null, { fmt: 'ik' });
def('tr_think', 'think', 'tok/s', 'thinking tokens flowing now', T23, null, { fmt: 'ik' });
def('tr_tools', 'tool calls', 'calls/60 s', 'tool calls started in the last minute', T23, null, { fmt: 'int' });
def('tr_tokens', 'tokens', 'tok/s', 'all tokens flowing into the orb, last second', T23, null, { fmt: 'ik' });
def('tr_prefill', 'prefill', 'tok', 'input size of the latest call (its context)', T23, null, { fmt: 'ik' });
def('tr_cached', 'cached', 'tok', 'part of the prefill served from cache', T23, null, { fmt: 'ik' });
def('tr_output', 'output', 'tok', 'tokens the latest call wrote', T23, null, { fmt: 'ik' });
def('tr_dur', 'duration', 's', 'how long the latest call ran', T23, null, { d: 1 });
def('tr_gaps', 'gaps', 's idle', 'quiet time since the last event ended', T23, null, { d: 1 });
def('tr_ctx', 'context', 'tok', 'tokens the agent holds in context now', T23, null, { fmt: 'ik' });
word('trTitle', 'TRACES', 'section: what we monitor on this cogent', T23, 'TRACES = every channel the feed / replay carries, its live value, a 30-sample sparkline and the orb effect it drives', { kind: 'head', lead: 'TRACES' });
word('trDrives', '-> drives', 'the orb effect this channel controls', T23, '-> drives: the visible effect on the orb (from the code paths in hud.js), or overlay only', { lead: '->' });
word('trNone', 'not in this trace', 'this trace does not carry the channel', T23, 'not in this trace = the replay / feed has no such field, so the row is empty', { lead: 'not in' });
PG = 'signals';   // s43: the state rows share the Signals help page (they are driven by those signals)
// ---- s43 working states (lab11/states.js): every state row names its signal; no signal -> '-'
const LVL = 'a level from 0 to 1';
word('stHead', 'STATE', 'section: the working state the orb shows, with its signal', T23, 'STATE = idle drift, tool wait, looping vortex, focus ripple; each row shows the fact that drives it (lab11/states.js)', { kind: 'head', lead: 'STATE' });
word('stName', 'state', 'busy, idle, waiting on tool, asleep, or - (no events)', T123, 'state = busy (a call in flight), idle (no call: colour drifts to grey, dye settles), waiting on tool (calm inner swirl), asleep (only from a workspace status), - (no events yet)', { src: 'state.name' });
def('stGap', 'no call for', 's', 'TRUE idle time since the last call ended (trace clock)', T123, 'state.gapS', { d: 0, fmt: 'dur', more: 'no call for = the TRUE idle time from the trace; a replay shortens long idle gaps to 20 s of playback, the drift still advances at the true rate' });
def('stGapPlay', '(replay compressed to', 's)', 'playback length of this idle gap in the replay', T123, 'state.gapPlayS', { d: 0 });
def('stDrift', 'drift', null, 'idle drift toward sleep: grey colour, dye settles down', T123, 'state.drift', { d: 2, unitless: LVL, more: 'drift = 1 - exp(-(gap - 3 s) (1 + dwelling) / 60 s), eased; grey up to 72 %, the dye and veins sink to a partial sediment; a faint 7 s breath stays while awake. The full heap needs a sleep status' });
def('stToolName', 'waiting on tool', null, 'the tool whose result is still pending', T123, 'state.tool.name', { fmt: 'text', unitless: 'a tool name' });
def('stToolS', 'for', 's', 'seconds since that call ended with no result yet', T123, 'state.tool.s', { d: 0 });
def('stSwirl', 'inner swirl', null, 'tool-wait level: a calm slow inner swirl', T123, 'state.tool.level', { d: 2, unitless: LVL, more: 'inner swirl = the tool-wait level (ease in 1.2 s, out 0.6 s): a broad differential turn of the veins at 0.3 rad/s; not grey, not settling' });
def('stLoop', 'looping', null, 'the same calls repeating, from the orb\'s own signal tracker', T23, 'state.looping', { d: 2, unitless: LVL, more: 'looping (orb) = the LOOP detector (sessionsig loopScore) on the orb\'s own call stream; needs 8 calls in the last 10 min, else -' });
def('stVortex', '-> vortex', null, 'quiet recirculation of the body\'s own flow, from looping', T23, 'state.vortex', { d: 2, unitless: LVL, lead: '->', more: 'vortex = smoothstep(.7, .95, MIN of the last 4 looping readings) (1 - drift), eased 3 s; a small slow closed eddy in the body flow map, no light' });
def('stDwell', 'dwelling', null, 'staying on one call size (orb tracker)', T23, 'state.dwelling', { d: 2, unitless: LVL });
def('stSettle', '-> settle x', null, 'how much faster the idle drift settles', T23, 'state.settle', { d: 2, unitless: 'a rate multiplier', lead: '->' });
def('stFocus', 'focus change', 'x1000', 'focus change of the orb tracker\'s newest window', T23, 'state.focus', { d: 2, fmt: 'sig' });
def('stRipple', '-> ripple', null, 'one ring running outward on a real focus change', T23, 'state.ripple', { d: 2, unitless: LVL, lead: '->', more: 'ripple = fires when a new window\'s focus change beats the reshuffle noise (p <= .1); amp .35 + focus / 400, decays 1.6 s' });
word('stSleep', 'sleep heap', 'needs a workspace sleep status; no trace has one', T23, 'sleep heap = the full settled heap is reserved for a real workspace status asleep; local traces carry none, so it cannot show here', { src: 'state.status' });
word('stForced', 'FORCED', 'debug: the state vector is forced, not measured', T123, 'FORCED = orb.states.force() set the vector by hand (frames, tests); no signal drives it', { src: 'state.forced' });
export const FIELDS = R, BY = Object.fromEntries(R.map((r) => [r.key, r]));
export const STATUS_WORDS = ['REPLAY', 'DEMO', 'NC', 'STALE', 'PAUSED'];
// ---- formatting (the ONE place precision lives)
const ik = (n) => (n == null ? '-' : n >= 1e4 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n)));
export const used = []; let recording = false; export const setRecording = (on) => { recording = !!on; used.length = 0; };
const DRV_INT = /^(tok|tok\/s|arms|queued|dots)$/;
export function num(f, v, unit) {
  if (v == null || (typeof v === 'number' && !(v === v))) return '-';
  if (f.fmt === 'drv') return DRV_INT.test(unit || '') ? ik(v) : v.toFixed(f.d);   // significant figures from the registry: 0.30 u/s, 1.10 x (the same toFixed(2) the tier-2 tip speed uses), counts compact
  if (f.fmt === 'ik') return ik(v); if (f.fmt === 'pct') return String(Math.round(v * 100)); if (f.fmt === 'int') return String(Math.round(v));
  if (f.fmt === 'mag') return Math.abs(v) < 100 ? v.toFixed(f.d) : String(Math.round(v));
  if (f.fmt === 'sig') return Math.abs(v) < 10 ? v.toFixed(f.d) : String(Math.round(v));
  if (f.fmt === 'vec') return '(' + v.map((x) => (x == null ? '-' : x.toFixed(f.d))).join(', ') + ')';
  if (f.fmt === 'text') return String(v);
  if (f.fmt === 'dur') { const r = Math.round(v); return r >= 60 ? `${Math.floor(r / 60)} min ${r % 60}` : String(r); }   // s43: 192 -> '3 min 12' (+ unit s)
  return (f.sign && v >= 0 ? '+' : '') + v.toFixed(f.d);
}
// fv(key, value, { w: pad width, bare: no label, nounit: no unit (table cell; the header carries it), unit: for '*' rows }) -> "label value unit"
export function fv(key, v, o = {}) {
  const f = BY[key]; if (!f) throw new Error('overlay-fields: unknown field ' + key);
  const unit0 = f.unit === '*' ? o.unit : f.unit; let n = num(f, v, unit0); if (o.w) n = n.padStart(o.w);
  const unit = unit0, parts = [];
  if (f.label && !o.bare) parts.push(f.label); parts.push(n); if (unit && !o.nounit && n.trim() !== '-') parts.push(unit);
  const s = parts.join(' ');
  if (recording) used.push({ key, text: s, num: n, label: f.label && !o.bare ? f.label : '', unit: unit || null });
  return s;
}
// lab(key): a label / word / header printed as text (also recorded)
export function lab(key, text) { const f = BY[key]; if (!f) throw new Error('overlay-fields: unknown field ' + key); const s = text == null ? f.label : text; if (recording) used.push({ key, text: s, num: null, label: s, unit: null }); return s; }
// the hover target of a printed row: the field whose label / lead is the longest prefix of the (trimmed) text
const LEADS = R.flatMap((f) => [f.label, f.lead].filter(Boolean).map((l) => [l, f.key])).sort((a, b) => b[0].length - a[0].length);
export function labelOf(text) { const t = String(text).replace(/^[\s!>]+/, '').replace(/^! ?/, ''); for (const [l, k] of LEADS) if (t.startsWith(l) && (t.length === l.length || /[^A-Za-z]/.test(t[l.length]))) return k; return null; }
export const hoverOf = (k) => { const f = BY[k]; return f ? f.more + (f.unit ? ' [' + f.unit + ']' : f.kind === 'num' ? ' [unitless: ' + f.unitless + ']' : '') : ''; };
// ---- text shaping (pure): word wrap and fit-to-width. Nothing is ever cut mid-word.
export const wrapWords = (text, w) => { const out = []; let ln = ''; for (const word of String(text).split(/\s+/).filter(Boolean)) { if (ln && ln.length + 1 + word.length > w) { out.push(ln); ln = ''; } ln += (ln ? ' ' : '') + word; } if (ln || !out.length) out.push(ln); return out; };
// a row wider than `chars` is split at its field gaps (two or more spaces), then at word boundaries; continuations are indented two more spaces. Table rows (tag 't') and blank rows are left alone.
export function shapeLine(l, chars) {
  const t = l[0]; if (!t || t.length <= chars || l[4] === 't') return [l];
  const ind = /^ */.exec(t)[0], segs = t.slice(ind.length).split(/ {2,}/), rows = [], pf = () => (rows.length ? ind + '  ' : ind); let cur = '';
  for (const sg of segs) {
    if (cur && (pf() + cur + '  ' + sg).length <= chars) { cur += '  ' + sg; continue; }
    if (cur) { rows.push(pf() + cur); cur = ''; }
    if ((pf() + sg).length <= chars) { cur = sg; continue; }
    const ws = wrapWords(sg, chars - (ind + '  ').length); for (let k = 0; k < ws.length; k++) { if (k < ws.length - 1) rows.push(pf() + ws[k]); else cur = ws[k]; }
  }
  if (cur) rows.push(pf() + cur);
  return rows.map((x, i) => [x, l[1], l[2], l[3], l[4]]);
}
export const shapeLines = (lines, chars) => lines.flatMap((l) => shapeLine(l, chars));
// characters that fit in a stack of width w (px) at font size fs: .ln has 4 px padding each side; cw = measured monospace char width (fallback 0.602 em)
export const colChars = (w, fs, wp, cw) => Math.max(20, Math.floor((w * wp - 8) / (cw || fs * 0.602)));
// ---- help rows: name | unit | meaning, each cell word-wrapped to its column, so nothing is cut and the meaning never touches the unit
const NAME_W = 15, UNIT_W = 12;
const nameOf = (f) => (f.label === '<-' ? 'driver (<-)' : f.label || f.lead || f.key);
export function helpLine(f, chars = 66) {
  const u = f.unit ? f.unit : f.kind === 'num' ? 'unitless' : '', gw = Math.max(16, chars - NAME_W - UNIT_W - 2);
  const a = wrapWords(nameOf(f), NAME_W - 1), b = u ? wrapWords(u, UNIT_W - 1) : [], c = wrapWords(f.gloss, gw), n = Math.max(a.length, b.length, c.length), out = [];
  for (let i = 0; i < n; i++) out.push(((a[i] || '').padEnd(NAME_W) + (b[i] || '').padEnd(UNIT_W) + (c[i] || '')).trimEnd());
  return out;
}
// help pages: H cycles them; each fits one screen at 1280x800
export const HELP_PAGES = [{ id: 'tiles', name: 'Tiles & traces' }, { id: 'phys', name: 'Orb physics' }, { id: 'signals', name: 'Signals' }, { id: 'keys', name: 'Keys' }];
export const helpFields = (id) => FIELDS.filter((f) => f.page === id);
export const helpHead = (chars = 66) => 'name'.padEnd(NAME_W) + 'unit'.padEnd(UNIT_W) + 'meaning';
export const HELP_HEAD = [helpHead()];
// ---- layout (pure, no DOM): font, row caps and the stack rectangles for a viewport. A stack is <= 34 % wide (36 % when narrow) and sits at one edge, so the centre >= 28 % stays clear.
export const NARROW_W = 390;
export function layoutOf(w, h, tier, help, rows = {}, top = 6, tracesRows = 0) {
  const fs = w < 560 ? 8.5 : help && tier >= 1 ? 9.5 : w < 900 ? 9.5 : tier === 1 ? Math.max(11, Math.min(16, Math.floor(w * 0.0105))) : 11, lh = Math.round(fs * 1.27), wp = w < 560 ? 0.36 : 0.34;
  let maxRows = Math.max(6, Math.floor((h * 0.62) / lh)); if (top > 6) maxRows = Math.max(6, Math.floor((h * 0.62 - (top - 6)) / lh)); const trRows = Math.max(6, Math.floor((h - top - 14) / lh)); if (w < 560) maxRows = Math.max(6, Math.floor((h * 0.45) / lh));
  const helpRowsMax = Math.max(8, Math.floor((h - top - 6) / lh)), narrow = w <= NARROW_W, vis = narrow ? { s: tier >= 1, l: false, r: false } : { s: tier === 1 && !help, l: tier >= 2 || (tier >= 1 && help), r: tier >= 2 || (tier >= 1 && help) };   // s27: at <= 390 px wide the two text stacks are hidden, only the glance strip shows
  const cap = (k) => (help && tier >= 1 ? helpRowsMax : tracesRows && k === 'r' ? trRows : k === 's' ? 12 : maxRows), box = {};
  for (const k of ['s', 'l', 'r']) { const n = Math.min(rows[k] != null ? rows[k] : cap(k), cap(k)), pw = Math.round(w * wp); box[k] = vis[k] ? { left: k === 'r' ? w - 6 - pw : 6, top, width: pw, height: n * lh, right: k === 'r' ? w - 6 : 6 + pw, bottom: top + n * lh } : null; }
  return { fs, lh, maxRows, trRows, helpRowsMax, vis, box };
}
export const overlaps = (a, b) => !!(a && b) && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
// ---- views / tab bar (owner 2026-12-02: the main view is the 2nd of 4 and was not discoverable). Display order Glance, Details, Why, Help; the first F3 press opens Glance.
export const VIEWS = [{ name: 'Glance', tier: 1, help: false }, { name: 'Details', tier: 2, help: false }, { name: 'Why', tier: 3, help: false }, { name: 'Help', tier: 2, help: true }];
export const VIEW_CYCLE = [-1, 0, 1, 2, 3];   // design pass 12-03: the FIRST press opens the clean Glance (big tiles + a few plain lines); then Details, Why, Help, then closed again
export const viewOf = (tier, help) => (!tier ? -1 : help ? 3 : Math.max(0, Math.min(2, tier - 1)));
export const stepView = (cur, dir = 1) => VIEW_CYCLE[(VIEW_CYCLE.indexOf(cur) + dir + VIEW_CYCLE.length) % VIEW_CYCLE.length];
export const arrowView = (cur, dir) => (cur < 0 ? cur : (cur + dir + VIEWS.length) % VIEWS.length);
export const TAB_H = 20, TAB_HINT = 'F3 next · ← → switch · Esc close', CLOSED_HINT = 'F3 · details (4 views)';
export const tabBarBox = (w) => { const hint = w >= 1100, pw = w < 560 ? w - 12 : Math.round(w * 0.36); return { left: 6, top: 4, width: pw, height: TAB_H - 4, right: 6 + pw, bottom: TAB_H, hint }; };
