# Orb session timeline

The timeline puts eight sample AI-agent work sessions on one time axis, so you can see what the agent did, what it was trying to do, how an outside observer judged it, and what the orb showed at each moment.

**Open it:** serve the repo root with any static server (`python3 -m http.server 9030`) and open `timeline.html`. `?s=<id>` picks a session. There is no build step.

## Controls
- **Where it opens:** each session opens ZOOMED into a computed interesting moment (the busiest 3 min that holds an activity change; `timeline-core.js interestingWindow`), never the whole span. **★ interesting** (key `I`) returns there; **whole session** (`0` / `Home`) shows everything.
- **Moving around:** the overview strip above the lanes shows the whole session; drag its amber box or click to jump. Wheel or pinch zooms around the cursor (5 s .. whole session, never locked), shift-wheel or drag pans. Keys: `←` `→` pan, `+` `−` zoom, `[` `]` previous / next event (activity or state change, error cluster, candidate moment, end of a long idle), `,` `.` previous / next call, `Space` play.
- **Playback:** 0.5×, 1×, 4×, 16×. The view follows the playhead.
- **Panel tabs:** *Now* (every lane's value at the playhead or cursor, plus numbers for the visible window); *Moments* (ranked candidates: bursts, rated-thrashy windows, stuck / backtracking stretches, error clusters, long idle; click to zoom); *Compare* (pin A and B with the `A` / `B` keys: an orb frame and every lane's values side by side); *Range* (shift-drag on the lanes: duration, calls, tokens, tool mix, intention mix, mean perceived; name the state from a fixed list; **export JSON**; **copy link**).
- **Links:** the URL hash always holds the view: `#s=<id>&t=<playhead s>&z=<span s>&v=<view start>[&A=&B=&sel=a-b&n=<state name>]`. `?s=<id>` still works.
- **Lane info:** the ⓘ in each lane's label opens what it is, its units and how it was made. **How to read · caveats** opens the full key and caveats.
- **The orb panel:** the real orb page (`index.html?v2=1&replay=<id>&sync=1`), steered to the playhead by `postMessage` (`{type:'orb-sync', t, speed, playing, seek}`; it answers `{type:'orb-clock', t, playing, settling}` every 250 ms). In sync mode the replay runs on the trace clock 1:1 (no idle compression, no loop, `replay.js buildPlan(..., cap = Infinity)`), pausing freezes the whole orb, and a jump while paused replays the 1.5 s before the target and freezes on it. The indicator under the orb is green ("orb synced") only within ±0.5 s.
  - After a jump the orb starts from rest at the new point, so its first seconds are calmer than the true state.

## Sessions
| id | lane class | span | what it is |
|---|---|---|---|
| 9e78ef2d11b9 | coding | 4.6 h | coding / coordination session |
| 79f54f3d54e6 | ops | 13.5 h | operations session |
| 8476d561099d | games_dev | 40.9 h | game-development session (long idle gaps; 133 h of pauses over 15 min were cut by the extractor) |
| 2052fff1b8e8 | game_blockgame (mind) | 1.8 h | the game agent's "mind" transcript |
| 489021dc76e8 | game_blockgame (mind) | 6 min | the game agent's "mind" transcript |
| c6a598d5b986 | game_blockgame (mind) | 18 min | the game agent's "mind" transcript |
| cc_42 | coding (demo) | 3 min | the orb's standard demo window, from 26:35 |
| game-75527e70093b | game_blockgame (play) | 34 min | one real a block-building game play session, action by action |

## Lanes (top to bottom)
- **Calls:** one bar per model call.
  - Up (cyan): the fresh input tokens, which are the prompt minus its cached part.
  - Down (magenta): the output tokens. The bar's width is the call's duration.
  - Both use a log scale. Play sessions have no token counts, so their bars are brain decisions sized in action-equivalents.
- **Tools:** one tick per tool call, placed at the end of the call that issued it. A faint bar runs to the tool's result where that is known. Errors are red, full-height ticks.
  - Tool names are generic the coding agent names only. The task tracker shows as `tracker`, browser automation as `browser`, and anything else as `other`.
  - The play session shows **game actions** in this lane instead: movement, mining, building, crafting, combat and think. Height is the action's size and controller reflexes are faint. Failed actions are red, and dots mark when a task succeeded or failed.
- **Intentions:** what the agent was doing (the activity), as coloured bands. Opacity is the labeler's confidence, and a thin strip underneath shows progress: advancing, stuck, backtracking or unclear. Hovering also shows the goal kind (fix_bug, build_feature, ops, and so on).
- **Perceived:** how an outside observer judged each 60 s window.
  - The line runs from thrash (1, frantic churn) to chill (7, calm and steady). White is the median of the log raters; amber is the median of the vision raters.
  - The band underneath is the log raters' state: productive, stuck, looping, idle/waiting, or split when they disagree.
  - Hovering also shows focus↔scatter and confidence↔hedging.
- **Orb channels:** the orb's own internal signals, from the real simulation run headlessly on the same session at 2 Hz. Each row is scaled to its session maximum.
  - tip push: how far the arm chain's tip pushes the surface out, in orb radii;
  - read dye / write dye: the cyan and magenta dye still visible, as deposited mass that fades with a 10 s time constant;
  - skin motion (surface energy) and ripples (typical ring-wave height, root-mean-square, in orb radii);
  - swirl: the rotation of the whole orb, in rad/s;
  - context: the tokens held, taken from the latest call's prompt size. This is blank for play sessions;
  - aspect: how egg-shaped the orb is.
  - Shaded stretches mean the agent was idle for more than 60 s and the whole orb (surface, swirl, tip filters) had settled, so the simulation COASTS: the engine keeps integrating (the swirl winds down exactly as on the page) while the settled surface holds. Those stretches are stored compactly (`orb.ff.rest`) and drawn dashed; nothing is skipped or invented. The surface forcing uses the page's own law, including the event gate (`chain3d.js eventGate`).

## How the intentions and perception were produced
- **Activity labels:** one blind AI labeler (an AI model) read a local, never-shared packet per segment. A segment is at most 120 s or 15 calls. The packet held the ordered actions with neutral descriptions, result sizes, ok/error, the timing and short reasoning snippets. Only the labels were kept.
- **Outside ratings:** independent blind AI raters each scored 60 s windows. Log raters (two AI models) read the same kind of packets; vision raters (two AI models) saw only filmstrips of the orb. None of them saw the activity labels or each other's scores.
  - The vision raters cover only the ~3 windows per session that the owner also rated.
  - The owner's own ratings are not included in this export.
- **Timing:** most call start times and durations are **estimated** from the transcripts. Transcripts record when a call ended, not when it started.
  - Play-session brain-decision durations are population medians, not measurements.
  - The clock starts at zero at the first call. Real dates and times are not in the data.

## Gameplay footage sessions (footage-s1, footage-s2)
Two recorded play sessions (28 min each) with the real gameplay video beside the orb. The video is a lane-less PANEL (`timeline-video.js`, `timeline-video.css`): `video.currentTime = playhead - video.offset_s`, so scrubbing seeks it at the next animation frame, play / pause / the speed buttons play, pause and set `playbackRate` (0.5x to 16x), and it waits while the orb is still rebuilding its state at the playhead. The readout under it ("video synced ±0.1 s") is the worst video-vs-playhead skew over the last second. Layout: next to the orb at 1400 px and wider, stacked above the orb below that.
- **Clock:** 0:00 is the video's first frame (the session clock is the video clock), not the first model call.
- **Calls:** `llm_call` events: fresh input = prefill - cached, output, duration, tier fast | deep | builder. The deep and builder model reports no token counts, so their output is MODELED (40 tokens/s x duration, `est`) and their input is 0. footage-s1 was recorded without the `llm_call` patch: its calls are modeled from the daemon-log durations (fast judge rounds, deep turns, builder wake -> commit) with footage-s2's measured fast-call sizes.
- **Actions lane:** body calls (controller), programs (fast), builder wake -> commit (deep), the agent's replies to its owner (chat, text dropped). Pure queries (count, findBlocks, blockAt, ...) are left out. No text, names or model strings reach the data.
- **Build:** `python3 -I dataset/export_timeline.py --footage` (converter: `dataset/footage_traces.py`; source dir `$FOOTAGE_DIR`, a local folder of recorded sessions). Video: `ffmpeg -i video.mp4 -vf scale=640:360 -r 10 -c:v libx264 -preset slow -crf 33 -maxrate 150k -bufsize 600k -g 10 -keyint_min 10 -sc_threshold 0 -pix_fmt yuv420p -movflags +faststart -an timeline-data/video/<id>.mp4` (keyframe every 1 s, 30 MB each). Serve with a static server that supports HTTP Range (GitHub Pages does; `python3 -m http.server` does not, so a seek past the buffered part waits for the whole file).
- **Checks:** `node timeline-video.test.mjs` (sync math); `OUT=<dir> node footage-verify.mjs` (headless: seeks, playback skew, layout at 3 window sizes).
- **Farm sessions (12-04):** `footage-farm1..3` (the farm-building runs; `export_timeline.py --farm`, same encode recipe, posters via `workbench/design-pass-1203/make-posters.mjs footage-farm3,...`) replace `footage-s1` (no llm_call events: retired from the picker, files kept). `footage-farm3` (tills, plants, harvests) is the default session with a hand-picked opening at 6:16 and a story re-derived from its trace (`timeline-story.test.mjs` checks every beat). One absolute token law: sizes straight from the trace, no per-agent scaling. Not built: the GPU orb scrub videos (`orb-<id>.mp4`) for them: the scrub falls back to the nearest saved checkpoint (no orb poster either).

## The presentation layer (design pass 12-03)
The page is a viewer's story first, the research instrument second. Pure logic: `timeline-story.js` (tested by `timeline-story.test.mjs`); look: `timeline.css` (type scale 20/14/13/12/11 px, nothing below 11 px; five hues: cyan = taken in, magenta = put out, amber = attention, red = failed, green = ok; every text colour >= 4.5:1).
- **Hero stage:** the orb (and the recorded video beside it) take about 55 % of the window height (46 % on a short window); a session without video shows the orb alone, centred, with a plain "Right now" card.
- **Opens on a story:** no link = the best recorded-play session, a few seconds before its densest real mining / building stretch, playing muted. One plain hook line; a card per session (plain name, one line, length, a "video" badge).
- **Cause and effect:** a caption over the video (or the orb) names what the agent is doing at the playhead ("mining", "building", "thinking...", "reading", "editing") and the lane it belongs to pulses amber. Both come only from real events in the data at that time (`captionAt`, `eventsBetween`; the test checks that every caption sits on a real event).
- **Less wall:** 3 lanes by default (calls, actions, perceived); the 8 orb channels are one folded group ("Orb response", click to open); a lane with no data is hidden; **Details** (top right) adds the intentions lane, the research names and units, the scale notes, the numbers panel (Now / Moments / Compare / Range), the sync provenance, the badges and the full key. Per-lane keys sit in the lane label; the old 25-chip legend is in Details.
- **Guided start:** "Key moments" strip above the lanes (click = jump) and a 60-second **Tour** (up to 4 moments in time order, each an exact seek then 1x play with a caption; any click, key or drag stops it).
- Unchanged: exact seeks, the honest status lines (one line under the orb and the video, the long provenance in Details), units, the info glosses, the real-time scrub (orb scrub videos + checkpoints).
- Orb page F3: the first press opens the clean **Glance** (the big tiles + a few plain lines); then Details, Why, Help, closed. `workbench/design-pass-1203/f3-edge.mjs` checks that nothing crosses the edges at 1280 / 1440 / 1920.

### Design pass 2 (12-04): payoff first, one focal point, less analyst noise
- **Opens on a hand-picked 15 s clip** of the recorded session (0:24: the agent is moving; at 0:29 a long call starts and the orb swells), with a two-line narration (what to look at on the video, what to look at on the orb). `OPENING` / `STORY` in `timeline-story.js`; `timeline-story.test.mjs` checks every sentence against the data (movement spans 0:24, a 1,994-token call starts at 0:29, the "between thoughts" step has no call running, the read and the digging land at their beats).
- **"Watch the 60-second story"** is the big start button next to the narration. Four 15 s steps, each an exact seek then 1x play; every step carries beats (a sentence for the video or the feed, a sentence for the orb) that change as the step plays. Sessions without a hand-written story get beats generated from their key moments (`narrate`).
- **Cause and effect:** at a real event (call start, tool call, world action) a thin ring opens from the orb and fades (0.9 s; cyan = read, magenta = wrote / ran a tool, amber = acted in the world; no glow, no fill), the action label shows on the video, and the **live strip** under the narration marks it (16 s back, 8 s ahead of the playhead: what it does on top, how the orb reacts below; click it to jump).
- **Layout:** the stage takes whatever the window has left after the narration, strip, transport and key moments are measured, so nothing is clipped at 1100x700, 1440x900 or 1920x1080. The orb is the hero (a square of the stage height; the video beside it is 74 % as tall). The session picker is a compact popover in two groups. Without video, the stage is the orb plus a plain live feed (generic words, newest first).
- **Lanes, the numbers and the sync status are Details only.** They have a guaranteed height there (the centre column scrolls rather than clipping them); the numbers panel is sections that expand, with a sparkline per orb channel; the colour key is a collapsed section. The sync / seek status lines under the panes show by themselves only after 6 s of trouble.
- **Type:** three text sizes (15 / 13 / 11) plus display sizes for the hook, the live label and the big word. No text under 11 px, Details included.
- Orb page: the Glance (first F3) is 15 px type at >= 900 px wide; the replay badge, the closed hint and the timeline link are larger (the link is a proper button).

## Known caveats
- **Mind sessions are mostly code editing:** the game-agent "mind" sessions are the agent's own transcript. Much of what it does there is editing its own code and plans, not playing. The play session is the real in-game record.
- **Raters miss "stuck":** compared with a human on 20 windows, the AI raters see far less stuck or looping behaviour (the human saw 8 of 20). They seem to trust the agent's confident narration. Treat a "productive" stretch with healthy suspicion.
- **Scatter is read inversely from the orb:** the AI viewers read big orange loops and chain jumps as "scattered". The human read scatter from burstiness and momentum. The two anti-correlate (r = -0.40). Confidence vs hedging was not legible from the orb to anyone.
- **Thrash↔chill is the reliable scale:** it is the only scale that holds up. The human and the vision raters agree at r = 0.81, and the log raters reach r = 0.62.
- **Small, single-vendor rater pool:** every rater is an AI model from one vendor, so their agreement may be inflated by shared bias.
- **The orb panel is exact, not approximate (c3 fix):** it is the real orb page, stepped in fixed 1/60 s steps from a state SAVED at export time (see "Checkpoints"). A jump to any time restores the nearest saved state and steps at most a couple of seconds on, so it equals a straight replay from the session start: bit for bit in the exporter's Node run (`ck-build.mjs` verifies random seeks of every session against the straight replay's state hash; `ck-codec.test.mjs`), and to floating-point rounding (largest difference over the whole state tree < 1e-8) in the browser, where a second JavaScript engine does the stepping (`workbench/proof-timeline/verify-c3.mjs`). Playback at 0.5x / 1x / 4x / 16x runs the same fixed steps, only more or fewer per wall second; when the machine cannot step 16x per second the status line says how fast the orb really runs and the playhead follows it. If a session's checkpoint file is missing the page says "APPROXIMATE" instead (the old warm-up). The orb channel rows are the full uncompressed simulation on the trace clock (a model, see the lane's i).
- **Links round to 0.1 s:** the address bar stores the playhead, the view, the pins A / B and the selection to a tenth of a second, so a pasted link can differ from the original view by up to 0.05 s (a pin's saved frame is then taken at the rounded time). That is deliberate: short links, and a tenth of a second is below what the 2 Hz orb rows resolve.

## Checkpoints (precomputed orb states)
`dataset/export_timeline.py` runs `ck-build.mjs` for every session (resumable; `ck-all.mjs` runs all at 4 processes): the real `fluid-gpu.js` orb on a mock WebGL context (`orb-node.mjs`, configured exactly as the orb page runs it: `ck-page.json` is its parameters and ?query captured from the page by `workbench/proof-timeline/capture-page.mjs`; every pushed event also feeds the orb's sand, as dash.js's OBS hook does) is stepped from the session start in the page's own fixed 1/60 s steps and its whole simulation state (`timeline-ff.js pageSnapshot`) is saved whenever the steps since the last save have cost about 2.5 s of CPU: a busy orb (the skin moves; its bake is ~5 ms a step) every few trace seconds, a settled one (0.4 ms a step) every minute or so. States are encoded by `ck-codec.js` (lossless JSON + binary, shared objects kept), 16 to a gzipped shard, `timeline-data/ck/<id>.ck.json` (index: times, shard sizes, verification hashes) + `<id>.ck.<n>.bin.gz`. Left out, with no effect on the simulation: `gridHp` / `gridV` (re-baked from the restored skin / overwritten by the first step) and `E.hist` (the debug panel's tip trail). A seek = fetch one shard, restore, step to the playhead (replay.js `goTo`): while the fixed steps run the page shadows every WebGL method with a no-op (the GPU dots never feed back into the simulation state), so a step costs what it costs in Node and a seek takes about the budget (measured in a software-GL headless browser: 0.6-2.4 s, against 26-51 s with GL on); the last step runs with the real GL so the picture is baked from the final state. `node ck-build.mjs <id> --verify --out timeline-data/ck` re-checks a session against its recorded straight-replay hashes.

## Files
- `timeline.html`, `timeline.js` (drawing, interaction, orb sync), `timeline-core.js` (pure logic: default window, moments, events, LOD bins, aggregates, export, links, labels; Node-tested by `timeline.test.mjs`), `timeline-sim.mjs` (orb channels), `timeline-data/` (bundles + index).
- The picker's descriptive labels come from `index.json`'s `focus` (the dominant activity group, from the labeler's time-weighted mix; `export_timeline.py profile()`) and `mix` (top-3 activities). `python3 -I dataset/export_timeline.py --index` rebuilds only the index and the served trace copies.
- Each bundle's `clock` carries `gap_cap_s`, `gaps_removed_s`, `gaps_capped` where the extractor shortened long pauses; the page shows them as a badge.
- The embedded orb fetches `traces/<id>.json`: a SANITIZED copy (`served_trace()`: sizes, timings, generic tool names; no notes, no `mcp__*` names). The play session's copy is served there too.

## What's in the data (privacy)
Each bundle (`timeline-data/<id>.json`) holds only:
- call sizes and timings;
- generic tool names and ok/error;
- the activity, goal-kind and progress enums;
- rater scores;
- game action enums;
- orb channel numbers.

It holds no transcript text, file paths, project names, people or real timestamps. Every file is validated against an allow-list (`dataset/scrub.py`, role `timeline`).

## A question for you
**Help name the states a cogent can be in while it works, and how each should look on the orb.**

The raw material is all here. Activity says what it was doing, perceived says how it came across, and the orb lanes show what we currently render. Candidate states could be "deep in a long write", "reading around", "stuck retrying", "waiting on a person" and "delegating". Some questions to start from:
- Which states can you tell apart in the traces?
- Which ones does the orb already show?
- Which ones does it blur together? Waiting vs stalled is a known one.
- What motion, colour or shape would make each state readable at a glance?
