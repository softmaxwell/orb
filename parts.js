// parts.js: map the game agent trace events to the five "cogent parts" and compute
// per-part activity signals in [0,1]. Pure (no DOM), causal: the signal at
// time `now` uses only events with e.t <= now.
//
// Mapping, justified from the farm/s* READMEs ("Other event types", "llm_call"):
//  BODY   (instant, tau 0.3 s): body_call (a call into the body API), world_diff
//         (the world changed because the body acted), death, said (speech is an
//         act in the world), fast_decision kind act/body (act outcome, watchdog).
//  FAST   (sub-second, tau 1 s): llm_call tier "fast" (the fast brain judge),
//         heard (input the reflex layer reacts to), fast_decision kinds fast,
//         timing, owner (owner-line outcome), debug (decision normalised),
//         recipient-less, log ([goal] transitions), handoff, task, sleep, guard,
//         runtime, heard/said-kind lines (the daemon-log copies).
//  ROUTER (seconds-minutes, tau 20 s): program_start/result/error, card_change,
//         builder_wake, builder_commit (builder work), fast_decision kinds
//         factory-route, card, cards, work (work queue), programs, router, bus,
//         builder, board.
//  MIND   (long, span of the call + tau 4 s): llm_call tier deep/builder (held
//         at 1 for the whole call duration), fast_decision kinds aide-turn,
//         aide-cli, turn, session_start, lobe, reflect, reflect_tool_calls,
//         mind, brain, model, ALERT (all are slow-brain turns or their failures).
//  MEMORY (lasting, tau 120 s): fast_decision kinds lesson (lesson review),
//         brief (brief stored), reflection, learning, story (story compaction),
//         context (its text lists the memory= budget), and aide-turn lines with
//         "kind=mem". These are PROXIES: the traces have no explicit memory
//         read/write event (see README: no memory event type exists).
// Deliberately unmapped: observation (5 s sensor heartbeat, not an action),
//  video_segment (recorder bookkeeping), milestone (external measurement),
//  any fast_decision kind not listed (reported by unmapped()).
// Note: the owner's sketch puts all llm_call tiers in MIND; here tier "fast"
//  goes to FAST because it is the reflex judge (mean 3.6 s in farm1+3, vs 5.5 s deep, 42 s builder).
//  Set opts.fastLlmToMind = true to follow the sketch literally.
// Causality caveat: an llm_call is held active until t+duration_ms, which a live
//  system knows only if it logs call start and end; the lane should emit both.

export const PARTS = ['body', 'fast', 'router', 'mind', 'memory'];
export const TAU = { body: 0.3, fast: 1, router: 20, mind: 4, memory: 120 };
// Per-part gain: slow parts get many events inside one tau, so scale down to avoid saturating at 1.
export const GAIN = { body: 1, fast: 1, router: 0.5, mind: 1, memory: 0.35 };

const KIND = {
  act: ['body', 0.6], body: ['body', 1],
  fast: ['fast', 1], timing: ['fast', 0.5], owner: ['fast', 1], debug: ['fast', 0.5],
  'recipient-less': ['fast', 0.5], log: ['fast', 0.5], handoff: ['fast', 0.7],
  task: ['fast', 0.7], sleep: ['fast', 0.5], guard: ['fast', 0.5], runtime: ['fast', 0.5],
  heard: ['fast', 1], said: ['body', 0.7],
  'factory-route': ['router', 1], card: ['router', 0.8], cards: ['router', 0.8],
  work: ['router', 0.8], programs: ['router', 0.6], router: ['router', 0.8],
  bus: ['router', 0.8], builder: ['router', 0.8], board: ['router', 0.4],
  'aide-turn': ['mind', 0.8], 'aide-cli': ['mind', 0.8], turn: ['mind', 0.8],
  session_start: ['mind', 0.8], lobe: ['mind', 0.8], reflect: ['mind', 0.8],
  reflect_tool_calls: ['mind', 0.5], mind: ['mind', 0.6], brain: ['mind', 0.6],
  model: ['mind', 0.6], ALERT: ['mind', 0.6],
  lesson: ['memory', 1], brief: ['memory', 1], reflection: ['memory', 0.8],
  learning: ['memory', 0.8], story: ['memory', 1], context: ['memory', 0.6],
};
const TYPE = {
  body_call: ['body', 0.8], world_diff: ['body', 0.6], death: ['body', 1], said: ['body', 0.7],
  heard: ['fast', 1],
  program_start: ['router', 1], program_result: ['router', 1], program_error: ['router', 1],
  card_change: ['router', 1], builder_wake: ['router', 0.8], builder_commit: ['router', 1],
};
const IGNORED_TYPES = new Set(['observation', 'video_segment', 'milestone']);

// classify(e, opts) -> {part, w} | null.  null = unmapped (use unmappedLabel).
export function classify(e, opts = {}) {
  const ty = e.type;
  if (ty === 'llm_call') {
    if (e.tier === 'fast' && !opts.fastLlmToMind) return { part: 'fast', w: 1, span: (e.duration_ms || 0) / 1000 };
    return { part: 'mind', w: 1, span: (e.duration_ms || 0) / 1000 };
  }
  if (ty === 'fast_decision') {
    const k = e.kind;
    if (k === 'aide-turn' && /kind=mem\b/.test(e.text || '')) return { part: 'memory', w: 1 };
    const m = KIND[k];
    return m ? { part: m[0], w: m[1] } : null;
  }
  const m = TYPE[ty];
  return m ? { part: m[0], w: m[1] } : null;
}
export function unmappedLabel(e) {
  if (IGNORED_TYPES.has(e.type)) return 'ignored:' + e.type;
  return e.type === 'fast_decision' ? 'fast_decision:' + e.kind : e.type;
}
export function isIgnored(e) { return IGNORED_TYPES.has(e.type); }
// unmapped(events) -> {label: count} for events that are neither mapped nor deliberately ignored.
export function unmapped(events, opts) {
  const out = {};
  for (const e of events) {
    if (classify(e, opts) || isIgnored(e)) continue;
    const l = unmappedLabel(e);
    out[l] = (out[l] || 0) + 1;
  }
  return out;
}

// makeParts(events, opts): events in any order, times in epoch ms.
// returns { at(nowMs) -> {body,fast,router,mind,memory (each 0..1), sediment (0..1)} }
// level = 1 - exp(-sum_i w_i * exp(-(now - t_i)/tau)); mind calls count as a
// full-strength source for as long as the call runs.
export function makeParts(events, opts = {}) {
  const tau = Object.assign({}, TAU, opts.tau);
  const items = [];
  for (const e of events) {
    const c = classify(e, opts);
    if (c && typeof e.t === 'number') items.push({ t: e.t, p: c.part, w: c.w, span: (c.span || 0) * 1000 });
  }
  items.sort((a, b) => a.t - b.t);
  return {
    items,
    at(now) {
      const sum = { body: 0, fast: 0, router: 0, mind: 0, memory: 0 };
      let nMem = 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.t > now) break;
        const end = it.t + it.span;
        const age = now <= end ? 0 : (now - end) / 1000;
        sum[it.p] += it.w * Math.exp(-age / tau[it.p]);
        if (it.p === 'memory') nMem += it.w;
      }
      const out = {};
      for (const p of PARTS) out[p] = 1 - Math.exp(-sum[p] * GAIN[p]);
      out.sediment = 1 - Math.exp(-nMem / 20);
      return out;
    },
  };
}
