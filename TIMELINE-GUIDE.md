# Timeline guide: browsing, loading and valuing agent traces

**Status: work in progress.** The timeline is a research tool built on eight sample sessions. Known limits are listed under [Limits](#limits). Live: <https://softmaxwell.github.io/orb/timeline.html> (the orb alone: <https://softmaxwell.github.io/orb/>).

Reader: a capable engineer who has not seen this code. Files named below sit at the repo root unless a path says otherwise. Everything is plain JavaScript modules plus Python scripts; there is no build step.

## Motivation

A marketplace of AI-agent traces needs a way to look at one trace and say what happened, and a way to say what it is worth. A trace is a long record of model calls and tool calls. A table of totals hides the shape of the work: long stretches of one kind of activity, loops, idle waits, bursts. The timeline puts those on one time axis, next to a rendering of the session (the orb) at the playhead, and next to judgments of how the session came across. The numbers that already exist for each trace (mix, duration, gaps, token volume, ratings) are candidate inputs to a value score. This guide shows how to use the viewer, put your own traces into it, make it work for thousands of traces, and where a value score would attach.

## Introduction

**Pieces.**

- `timeline.html` + `timeline.js` draw the page. `timeline-core.js` is the pure logic (windows, moments, aggregates, links, export), tested in Node by `timeline.test.mjs`.
- A **bundle** (`timeline-data/<id>.json`) holds one session's lanes. `timeline-data/index.json` lists all sessions (the picker reads it).
- The **orb** is a separate page (`index.html`) embedded in an iframe. The timeline steers it to the playhead with `postMessage`. It reads its own copy of the trace from `traces/<id>.json`.
- `timeline-sim.mjs` runs the orb's simulation headlessly in Node and writes the "orb channels" lane. `timeline-ff.js`, `snapshot.js`, `ck-codec.js` implement exact seeking: save the whole orb state at intervals, restore the nearest one, step forward.
- The **exporter** (`dataset/export_timeline.py`) turns traces plus labels into bundles. It lives in the research lab repository, not in this one.

**Bundle shape** (checked against `timeline-data/*.json` and `timeline-core.js prep()`):

```text
{ id, lane_class, replay, size_unit: "tokens"|"action_equivalents",
  clock:    { t0, t1, est_timing, [gap_cap_s, gaps_removed_s, gaps_capped] },   // seconds; 0 = first call
  calls:    [{ t, dur, fresh, cached, out, est }],           // one per model call; fresh = prompt - cached
  tools:    [{ t, name, ok: true|false|null, [t_end] }],     // generic tool names only
  actions:  [...],                                           // play sessions only, replaces tools
  activity: null | [{ t0, t1, activity, goal_kind, progress, confidence }],   // AI-labeled
  ratings:  null | [{ i, t0, t1, log, vision }],             // AI-rated 60 s windows
  orb:      { hz: 2, channels: [...9], spans: [{ t0, n, ch: { push: [...], ... } }], ff: { rest: [...] } } }
```

**Lanes** (top to bottom): *Calls* (bar per call: new input up, output down, log scale), *Tools* (tick per tool call, red if it failed), *Intentions* (AI-labeled activity bands, plus a progress strip: advancing / stuck / backtracking / unclear), *Perceived* (outside rating per 60 s window: thrash 1 to chill 7, plus a state such as productive, stuck, looping, idle), *Orb channels* (tip push, read dye, write dye, skin motion, ripples, swirl, context held, aspect).

**What kind of number each lane is.**

| Lane | Kind | Notes |
|---|---|---|
| Call sizes, tool names, ok/error | **Measured** | Token counts and tool names come from the transcript. |
| Call start and duration | **Estimated** | Transcripts record call ends. Starts are inferred (`cc_traces.py` header). Bundles carry `est_timing`. |
| Orb channels | **Model** | A deterministic simulation fed by the call sizes. It describes the rendering, not the agent. |
| Intentions, progress | **AI-judged** | One AI labeler read neutral summaries of 120 s segments. |
| Perceived, states | **AI-judged** | Independent AI raters (text and filmstrip) per 60 s window. |

## Limits

- **Deep seeks.** The page restores the orb from precomputed checkpoints (`timeline-data/ck/<id>.ck.json` plus shards). The lab ships them (about 9 MB for the eight sessions). **This public repo does not**, and the live demo returns 404 for them, so a jump far from the start falls back to a warm-up replay and the page labels the result approximate. Short seeks and playback are unaffected. Until checkpoints are published, treat the orb at a far jump as approximate.
- **One vendor of AI raters.** Every label and rating comes from AI models from a single vendor, so agreement may be inflated by shared bias. Against a human on 20 windows the raters saw much less "stuck" than the human (`TIMELINE-README.md`). Thrash-to-chill was the only scale that held up (human vs vision raters r = 0.81, human vs log raters r = 0.62).
- **Small sample.** Eight sessions: six agent sessions, one three-minute demo window, one play session. Vision ratings cover about three windows per session.
- **Estimated timing and cut pauses.** Pauses longer than the cap (900 s in `cc_traces.py`) are shortened; the page shows a badge. The longest sample lost 133 hours that way.
- **Orb after a jump** starts from the restored state, so the first seconds can be calmer than the true state.

## Use

Serve the repo root and open the page (the page fetches JSON, so `file://` will not work; the orb needs a browser with WebGL2):

```bash
python3 -m http.server 9030      # then open http://localhost:9030/timeline.html
```

`?s=<id>` picks a session. Each session opens zoomed into a computed "interesting" window (the densest 3 minutes that contain an activity change; `interestingWindow()`).

| Do | How |
|---|---|
| Pan | Drag, shift-wheel, `←` `→`, or drag the amber box in the overview strip |
| Zoom (5 s to whole session) | Wheel or pinch around the cursor, `+` `-`, `↑` `↓`, double-click |
| Whole session / interesting window | `0` or `Home` / `I` |
| Previous / next event | `[` `]` (activity or state change, error cluster, moment start, end of a long idle) |
| Previous / next call | `,` `.` |
| Play | `Space`; speeds 0.5x, 1x, 4x, 16x; the view follows the playhead |
| Pin two moments and compare | `A` and `B` pin the playhead; the **Compare** tab shows an orb frame and every lane's values side by side |
| Select a range | Shift-drag on the lanes; `Esc` clears. The **Range** tab shows duration, calls, tokens, tool mix, intention mix, mean perceived score |
| Ranked highlights | **Moments** tab: bursts, rated-thrashy windows, stuck or backtracking stretches, error clusters, long idle (at most 4 per kind) |
| Lane meaning | The (i) in a lane label; **How to read** opens caveats |
| Share | The URL hash always holds the view: `#s=<id>&t=<playhead s>&z=<span s>&v=<view start>[&A=&B=&sel=a-b&n=<state>]`. Values round to 0.1 s. **copy link** copies it |
| Export | Range tab, **export JSON**: format `orb-timeline-window/1`, allow-listed fields only (numbers, enums, generic tool names); windows over 7200 s omit the orb samples and say so |

Range names come from a fixed list (`STATE_NAMES`: exploring, reading_around, deep_write, grinding, testing, delegating, waiting, stuck, thrashing, looping, idle, wrapping_up, other). They are stored in the link, not in the data.

## Bring your own traces

**1. Trace format.** The orb's replay input is a JSON file of call sizes and timings. Times are milliseconds from the first call.

```json
{ "source": "sizes and timings only", "synthetic": false,
  "calls": [
    { "t": 0,    "prefill": 35818, "cached": 20037, "output": 120, "dur_ms": 583, "est": true,
      "tool": "Read", "tools": [{ "id": "c0_0", "name": "Read" }] },
    { "t": 4200, "prefill": 36100, "cached": 35900, "output": 900, "dur_ms": 9000, "est": true }
  ],
  "events": [ { "t": 4100, "kind": "tool_result", "tool": "Read", "tokens": 260, "est": true, "tool_use_id": "c0_0" } ] }
```

`prefill` is the whole prompt, `cached` the part read from cache, so fresh input is `prefill - cached`. `tools` is absent on a call that ended the turn. `est: true` flags reconstructed timing. `traces/cc_08.json` is a full example. A separate, smaller format feeds the live orb (`schemas/orb-feed.schema.json`); it is not what the timeline uses.

**2. Convert.**

- One coding agent's local transcripts (JSONL): `python3 tools/cc_traces.py SESSION.jsonl my.json [--gap-cap-s 900] [--first N --max-calls N]`. It reads only token counts, timestamps and tool names, replaces ids with synthetic ones, and shortens pauses over the cap. Start times and durations are estimates (see its header for the formulas).
- Action logs (a different kind of agent, such as a game player): `game-adapter.js` maps each action to one replay call sized in "action-equivalents" (a base plus a per-second rate per action kind, reflexes scaled by 0.25, failures by 0.5, capped at 60). These are not tokens, and the page says so. The input has `calls[] { t, dur_ms, act, tier, result, ... }` (shape in `dataset/GAME-TRACE.md` in the lab). Pass `--game` to `timeline-sim.mjs`.
- Anything else: write the JSON above yourself.

**3. Make the orb channels.** One headless run per trace, about 3 CPU seconds for a 32-minute trace (`traces/cc_08.json`, 102 calls) on a laptop:

```bash
node timeline-sim.mjs my.json > orb.json        # { hz: 2, channels, spans, ff: { rest } }
```

It maps each call to a read of the fresh tokens and a write of the output, runs the real wave and surface code at fixed 1/60 s steps, and samples nine channels at 2 Hz. Idle stretches over 60 s with a settled surface are "coasted" and stored compactly in `ff.rest` rather than sampled.

**4. Assemble the bundle.** The lab's exporter does this for its fixed list of sessions and adds labels and ratings from local files. For your own traces, the minimum is calls, tools and orb, with `activity` and `ratings` set to `null` (the demo window `cc_42` does exactly this; the page hides those lanes). This script writes the bundle, a sanitized replay copy and an index entry. It was run against `traces/cc_08.json` and loads in `timeline-core.js`:

```python
#!/usr/bin/env python3
# usage: mk_bundle.py trace.json orb.json <id> <outdir>
import json, sys, os
tr, orb, sid, out = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[3], sys.argv[4]
GENERIC = {'Read', 'Edit', 'Write', 'Grep', 'Glob', 'Task', 'WebFetch', 'WebSearch'}   # your agent's built-in tool names
gen = lambda n: n if n in GENERIC else 'other'
r2 = lambda x: round(x, 2)
done = {e['tool_use_id']: e['t'] / 1000 for e in tr.get('events', []) if e.get('kind') == 'tool_result'}
calls, tools = [], []
for c in tr['calls']:
    t, d = c['t'] / 1000, c['dur_ms'] / 1000
    calls.append({'t': r2(t), 'dur': r2(d), 'fresh': max(0, c['prefill'] - c['cached']), 'cached': c['cached'], 'out': c['output'], 'est': bool(c.get('est'))})
    for x in c.get('tools') or []:
        ev = {'t': r2(t + d), 'name': gen(x['name']), 'ok': None}          # None = unknown
        if x['id'] in done and done[x['id']] >= t + d: ev['t_end'] = r2(done[x['id']])
        tools.append(ev)
bundle = {'id': sid, 'lane_class': 'coding', 'replay': sid, 'size_unit': 'tokens',
          'clock': {'t0': 0, 't1': r2(max(c['t'] + c['dur'] for c in calls)), 'est_timing': True},
          'calls': calls, 'tools': tools, 'activity': None, 'ratings': None, 'orb': orb}
served = {'source': 'sizes and timings only', 'synthetic': False, 'events': [],
          'calls': [{**{k: c[k] for k in ('t', 'prefill', 'cached', 'output', 'dur_ms', 'est') if k in c},
                     'tools': [{'id': x['id'], 'name': gen(x['name'])} for x in c.get('tools') or []]} for c in tr['calls']]}
for c in served['calls']:
    if c['tools']: c['tool'] = c['tools'][0]['name']
for d, obj in (('timeline-data', bundle), ('traces', served)):
    os.makedirs(os.path.join(out, d), exist_ok=True); json.dump(obj, open(os.path.join(out, d, sid + '.json'), 'w'), separators=(',', ':'))
ix = os.path.join(out, 'timeline-data', 'index.json'); I = json.load(open(ix)) if os.path.exists(ix) else {'sessions': []}
I['sessions'] = [s for s in I['sessions'] if s['id'] != sid] + [{'id': sid, 'lane_class': 'coding', 't0': 0, 't1': bundle['clock']['t1'],
    'calls': len(calls), 'has_activity': False, 'has_ratings': False, 'est_timing': True, 'demo': False,
    'gaps_removed_s': 0, 'gaps_capped': 0, 'focus': 'unlabelled', 'mix': []}]
json.dump(I, open(ix, 'w'), separators=(',', ':'))
```

```bash
python3 mk_bundle.py my.json orb.json mine1 .      # run in the repo root; then reload timeline.html?s=mine1
```

If you have the lab's exporter, `python3 -I dataset/export_timeline.py` rebuilds the eight samples, and `--index` rebuilds only the index and the served trace copies. Its session list is hard-coded (`MINI`, `DEMO`, `PLAY`), so for your own sessions copy the functions `lanes_cc`, `orb`, `index_entry` rather than calling it.

**5. Serve.** Any static host. The page fetches `timeline-data/index.json`, `timeline-data/<id>.json`, `traces/<id>.json` (inside the orb iframe) and, if present, `timeline-data/ck/<id>.ck.json`. Checkpoints are optional and built with `node ck-all.mjs` in the lab (see [Scale](#scale-to-many-traces)).

## Scale to many traces

**What exists today.**

- **Picker and lazy loading.** `index.json` is read once; the picker label comes from each entry (`sessionLabel()`). A bundle is fetched only when picked, and a later pick cancels an earlier slow fetch.
- **Per-trace summary already in the index entry:** `t0`, `t1` (duration), `calls`, `focus` (the dominant activity group: code_work, commands, delegation, waiting, web_research, play, mixed, unlabelled; chosen when one group has at least half the labeled time), `mix` (top three activities with time shares), `has_activity`, `has_ratings`, `est_timing`, `gaps_removed_s`, `gaps_capped`.
- **More summaries computed on demand** for any range: `aggregates(S, a, b)` returns calls per minute, tokens in/cached/out, tool calls, error rate, tool mix, intention mix, mean perceived score (log and vision), and rater states. Idle gaps (over 60 s with nothing running) are in `S.gaps`.

**What to add.**

- **Search and filter.** No search exists. The index is a flat list, so a filter box over `focus`, `lane_class`, duration and `has_ratings` is a few lines in `timeline.js` where it fills the picker (`IX.sessions`). Past a few hundred entries, split the index into a small catalog (the fields above) and fetch a bundle on demand.
- **Catalog page.** A second page that renders `index.json` as a table or scatter (duration vs calls, colored by focus) with a link `timeline.html#s=<id>` per row. It needs no new data.
- **Storage layout.** Keep the three paths per trace, one directory each: `timeline-data/<id>.json`, `traces/<id>.json`, `timeline-data/ck/<id>.ck.json` plus `<id>.ck.<n>.bin.gz`. Ids must be unguessable if traces are private. The page's link parser only accepts `[a-z0-9_-]{1,40}`. On object storage, put the three prefixes on a CDN and keep the index in a database, serving a filtered slice.
- **Per-trace cost, measured on the samples.** Bundle size is dominated by the orb samples (about 50 bytes per 2 Hz sample): 25 KB for a 3-minute window, 340 KB for 4.6 hours of mixed work, 3.5 MB for 13.5 hours (70,000 samples). Rested stretches are cheap. Checkpoints for the eight samples total about 9 MB. The headless sim ran at roughly 3 CPU seconds for a 32-minute trace; checkpoint building costs more by design (one save per about 2.5 CPU seconds of stepping, resumable, 4 processes) and takes hours for a 40-hour session.
- **At marketplace scale** compute the orb lane on demand only for traces someone opens, and keep the cheap lanes (calls, tools, summary) precomputed. Ship checkpoints only for traces that get deep-seeked, or accept the approximate fallback.
- **Page limits.** The page loads one whole bundle into memory and draws it on a canvas with level-of-detail bins (`binCalls`, `binTools`). It was only exercised on the eight samples, the biggest at 3.5 MB. Larger bundles are untested; if they are slow, window the orb channel (the sim supports `--from S --len S`).

## Valuing traces

The pipeline already produces signals that could feed a value score. None of them is a value by itself, and none has been validated against what a buyer pays.

| Signal | Where | Kind | Caveat |
|---|---|---|---|
| Duration, calls, calls per minute | index, `aggregates` | Measured (timing estimated) | Gap capping changes duration |
| Token volume in/out, cache share | `aggregates` | Measured | Cost needs a price table per model; not in the data |
| Activity mix, focus | index `mix`, `focus` | AI-judged | One labeler; segments up to 120 s |
| Tool diversity | `aggregates.tools` | Measured | Tool names are generic buckets |
| Error rate | `aggregates.error_rate` | Measured when `ok` is known | `ok` is null for converted transcripts |
| Idle and gap share | `S.gaps`, `clock.gaps_removed_s` | Measured | Pauses were already shortened |
| Perceived thrash vs flow | `ratings[].log/vision.thrash_chill` | AI-judged | The most reliable scale, still AI |
| Looping or stuck share | rater state, activity `progress` | AI-judged | Raters under-report stuck |
| Rater agreement | `states`, state `split`, log vs vision gap | Derived from AI | Shared-vendor bias inflates it |
| Orb behavior (swirl, ripples, context) | orb lane | Model | Describes the rendering; treat as a feature, not a quality measure |
| Uniqueness vs corpus | not computed | Would be derived | Needs a corpus-wide embedding or tool-sequence distance |

**Sketch.** One score from fields the bundles hold, with missing signals dropped rather than zero-filled. Weights are placeholders. Run on the eight samples, it executes and returns scores between about 0.5 and 0.8; those numbers mean nothing yet.

```js
// value-sketch.mjs (run in the repo root)
import * as C from './timeline-core.js';
const clamp = (x) => Math.max(0, Math.min(1, x));
export function signals(S) {
  C.prep(S); const ag = C.aggregates(S, S.lo, S.hi), span = Math.max(1, S.hi - S.lo);
  const names = Object.values(ag.tools), n = names.reduce((a, b) => a + b, 0) || 1;
  const bits = -names.reduce((a, c) => a + (c / n) * Math.log2(c / n), 0);          // tool entropy (measured)
  const idle = S.gaps.reduce((a, g) => a + (g.t1 - g.t0), 0) / span;                 // idle share (measured)
  const rated = S.ratings || [], bad = rated.filter((w) => w.log && ['stuck', 'looping'].includes(w.log.state)).length / Math.max(1, rated.length);   // AI-judged
  return { toolBits: bits, idle, bad, rated: !!S.ratings, calm: ag.perceived_log_mean,
           errRate: S.tools.some((t) => t.ok != null) ? ag.error_rate : null };
}
export function value(g) {
  const parts = { richness: clamp(g.toolBits / 3), use: clamp(1 - g.idle),
                  flow: g.rated ? clamp(1 - g.bad) : null, calm: g.calm == null ? null : clamp((g.calm - 1) / 6),
                  clean: g.errRate == null ? null : clamp(1 - 3 * g.errRate) };
  const w = { richness: 1, use: 1, flow: 2, calm: 1, clean: 1 }; let s = 0, ws = 0;
  for (const k in parts) if (parts[k] != null) { s += w[k] * parts[k]; ws += w[k]; }
  return { score: +(s / ws).toFixed(3), parts, missing: Object.keys(parts).filter((k) => parts[k] == null) };
}
```

**Where it plugs in.**

1. **Index fields.** Compute `value` at export time and add `value` and `value_parts` to the index entry next to `focus` and `mix`. Update `index_entry()` in the exporter and the `timeline-index` allow-list (`dataset/scrub.py`), which rejects unknown fields. Then the picker, a catalog table and search can sort by it.
2. **Badge.** `sessionLabel()` builds the picker text, and the header badges (timing, gaps) are set in `load()`; a value badge with the `missing` list goes beside them.
3. **A lane.** Evaluate `value` per rolling window (the `aggregates(S, a, b)` call already works for any range) and draw it as another row in `timeline.js`, so a buyer sees where in the session the value sits. The Moments list could then be re-ranked by it.

**Honest limits.** Quality is not in these signals: nothing says the agent's work was correct or useful to someone else. The two judgments with the most weight in the sketch (`flow`, `calm`) are AI-judged by one vendor, and the raters under-detect stuck behavior. A score also needs ground truth (buyer outcomes, human review) and a corpus to normalize against; uniqueness in particular cannot be computed from one trace.

## Build-out ideas, ranked by effort

1. **Hours.** A filter and sort box over the index; a catalog table page; show the `value` badge from the sketch; publish checkpoints so deep seeks are exact.
2. **Days.** Value fields in the index and exporter; a corpus-wide uniqueness measure (tool-sequence n-grams or a shape vector, compared to neighbors); price table for cost; an exporter that takes an arbitrary trace directory instead of a fixed list; a CLI that runs convert, sim, bundle, index in one command.
3. **Weeks.** A rating pipeline you control (second vendor, human audit on a sample) so labels and ratings are not single-source; a value lane per window; an index service with search, pagination and per-trace access control.
4. **Research.** Calibrating the score against buyer outcomes; detecting stuck and looping from measured signals instead of AI judgment; privacy-preserving trace features that survive without content.

## Privacy

The bundles and replay copies hold only: call sizes and timings, generic tool names with ok or error, enum labels (activity, goal kind, progress, state), rater scores, action enums, and orb channel numbers. They hold no message text, file paths, commands, tool output or arguments, project or people names, or real dates (the clock starts at 0 and the orb replay uses a fixed fake epoch).

**What does the stripping, and where.**

- `tools/cc_traces.py` copies only numbers, shifted timestamps and tool-name strings; ids are replaced with synthetic ones; result sizes become one number (length divided by 4).
- The exporter reduces tool names to an allow-list; everything else becomes `other`, and server-prefixed names collapse to `tracker`, `browser` or `other`. It also drops the free-text `source` and `notes` from the served replay copy, and it validates every bundle against an allow-list (`dataset/scrub.py`, roles `timeline` and `timeline-index`) that rejects unexpected keys, bad ids and text.
- The timeline's range export rebuilds its output from allow-listed fields (`exportWindow()`), so a shared range cannot carry text.
- The AI labeler and raters saw local packets of neutral action descriptions and short reasoning snippets that were never shared; only the labels were kept.

**Before you share your own traces.**

1. Run your trace through the bundle script above (or the exporter). Do not publish the converter's raw output: `cc_traces.py` keeps tool names exactly as the agent wrote them, which can include custom or server-prefixed names, and its `notes` field is free text. The script maps names to a fixed list and drops notes.
2. Open the bundle and the served trace and search for slashes, dots, and any word you would not post. Apart from enum labels, tool names, ids and `lane_class` are the only strings.
3. Be aware that sizes and timings can still identify a session to someone who knows it (a distinctive burst pattern, a long run of one size). Dropping very short and very long outliers, rounding times, or coarsening token counts lowers the risk. Do this for marketplace listings.
4. Gap lengths and call counts are public in the index. If those are sensitive, publish only the summary fields you choose.

## Glossary

- **Trace** a record of one agent session reduced to model calls, tool calls and their sizes and timings. No content.
- **Call** one request to the model: a prompt of `prefill` tokens (`cached` of them reused), then `output` tokens written.
- **Bundle** the file `timeline-data/<id>.json` that holds every lane for one session.
- **Index** `timeline-data/index.json`: one summary entry per bundle, read by the picker.
- **Orb** a simulated liquid sphere whose surface, dye and spin respond to call sizes and timings. It is a rendering of activity, not a measurement of the agent.
- **Orb channels** nine numbers sampled at 2 Hz from a headless run of the orb's simulation: tip push, read dye, write dye, surface energy, ripples, height, swirl, context held, aspect.
- **Coast / rest** an idle stretch over 60 s in which the orb has settled; stored compactly in `orb.ff.rest`.
- **Checkpoint** a saved whole-orb simulation state, so a seek restores the nearest one and steps forward rather than replaying from the start.
- **Lane** one horizontal row on the shared time axis.
- **Playhead** the current time; the orb shows this moment.
- **Pin (A, B)** two saved moments for side-by-side comparison.
- **Moment** a computed highlight: burst, rated-thrashy window, stuck or backtracking stretch, error cluster, long idle.
- **Intention / activity** the AI labeler's judgment of what the agent was doing in a segment (editing, debugging, running commands, and so on).
- **Perceived** how outside AI raters judged a 60 s window: thrash (1) to chill (7), plus a state.
- **Log raters / vision raters** AI raters that read action summaries, or saw filmstrips of the orb.
- **Action-equivalent** the size unit for action logs (not tokens), from a fixed table in `game-adapter.js`.
- **Gap cap** the shortening of long pauses to a fixed length (900 s in the converter); recorded in `clock`.
- **Measured / model / AI-judged** the three kinds of number in this guide: read from the transcript, computed by simulation, or rated by AI.
