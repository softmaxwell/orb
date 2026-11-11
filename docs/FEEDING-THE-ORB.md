# Feeding the Orb

The Orb draws what a model is doing as a sphere of dots: reads swell it (cyan), thinking and writing spin it (writes add magenta), and the resident context is the ball itself. It runs on **feeds**: small JSON files of timings and sizes. This page is for anyone building better feeds. Contract: `FEED-CONTRACT.md`. Schema: `../schemas/orb-feed.schema.json`.

## Quick start (all paths relative to the `` directory)
1. **Run the page locally:** `python3 -m http.server 8000`, then open `http://localhost:8000/index.html` (the Orb with controls) or `http://localhost:8000/feeds.html` (the real-feeds view, one panel per source). It needs WebGL2 with float render targets (a real Chrome or Chromium).
2. **Point it at a feed:** the page fetches `feeds/<source>.json` (`session`, `hub`, `play`: three generic slot names). Pick a panel with `feeds.html?src=session` (or `hub`, `play`, `demo`, `all`). Use `?feedBase=<url prefix>/` to read feeds from another folder or host (CORS applies). `?replay=60` replays the last 60 s of a feed on first load. `?test=1` stops the animation loop (for scripted tests).
3. **Use the samples:** `samples/session-idle.json`, `session-read-burst.json`, `session-think-write.json`. Replay one live with fresh timestamps: `node tools/play-sample.mjs samples/session-think-write.json --loop 40`, which writes `feeds/session.json` every 3 s; open `feeds.html?src=session`. (Don't leave sample output in `feeds/` that you commit.)
4. **Validate your feed:** `node tools/validate-feed.mjs feeds/session.json` (several files at once is fine). Errors name the field and what was expected; warnings are for things that work but look wrong (stale, path-like labels, `context` events).
5. **Run the tests:** from the repo root, `node waves.test.mjs` (and the other `*.test.mjs`: truth, views, grains, spin, dots, fourier, editor). They are pure JS and need no browser.
6. **Look settings:** the default look is the author's tuned preset. `presets.json` holds named presets (`owner-1111`, and `demo-feed` with only the demo traffic params); pick one in the panel's "Presets..." box or open `index.html?preset=owner-1111`. The full parameter set is also the URL hash (`index.html#<URL-encoded JSON>`).

## The bundled exporters (`tools/`)
Both write `feeds/<source>.json` atomically (see `feed-common.mjs`; set `ORB_FEED_DIR` to write elsewhere). Neither sends anything over the network.
- **Session transcript exporter** (`feed-session.mjs --file <transcript.jsonl>`): tails a Claude Code transcript (`.jsonl`) every 4 s. Each `tool_use` is paired with its `tool_result`: duration = timestamp difference; read tokens = result length / 4; write tokens = tool-input length / 4. Tool names are classified read (Read, Grep, Glob, Web*, Agent...) or write (Edit, Write, NotebookEdit); Bash is classified by a regex on the command (looked at locally, never exported). **think** events = an assistant message's `output_tokens` minus the tokens of its write tool inputs, with an invented duration of tokens / 80 per second. `subj` = hash of the file path (or tool name). Context = the latest main-chain `usage` (input + cache read + cache creation), `read_share` from the running read/write token totals.
- **Generic JSONL example** (`feed-jsonl.mjs --file events.jsonl --source hub`): the template for your own exporter. It reads a local file with one JSON object per line, `{"t": <epoch s>, "dur": <s>, "kind": "read|write|think", "tokens": <n>, "subj": "<any string, hashed locally>"}`, and writes a valid feed. Copy it and replace the line parser with whatever your system logs.

## Where the feeds can get more truthful
The current numbers are estimates from text length. In priority order, the Orb gets more truthful with:
1. **Real per-tool token counts.** Tokens of each tool result (read) and each tool input (write) as the model's tokenizer counts them, not chars / 4. Images and binary results counted properly.
2. **Think vs output split.** Reasoning tokens separately from visible output tokens, with real start and end times of the thinking block, instead of the invented tokens / 80 s duration.
3. **Cache vs fresh input.** Per request: fresh input, cache read, cache creation, output. The Orb could then show the resident context (cached) separately from what is newly read, and show cache expiry.
4. **Subject fingerprints.** A stable lowercase-hex hash (up to 12 digits) of what each event touched (file, URL, table, tool target), and ideally a coarser project/topic hash, so attention moves visibly when the subject changes. Hash locally with a salt; never send the thing itself.
5. **Multi-agent feeds.** A source (or an `agent` hash field plus a parent id) for sub-agents and parallel tool calls, so several orbs or layers can be shown for one task. Today sidechain usage is excluded from context and sub-agent work is just one `Agent` read.
6. **Real context accounting.** Exact context size per request for every source (a source without usage rows can only estimate), including compaction events and what was dropped.
7. **Latency targets.** Event visible in the file within **2 s** of finishing, ideally streamed at event start (a `t_start` with a provisional `dur_s`, updated at the end). File written at least every **3 s** for live sources, atomically. Clock in UTC epoch seconds, synced. Today: session 4 s write plus 3 s page poll, a slow source that writes in batches is shown late (the Orb replays a batch with its original spacing).
8. **Transport.** Beyond JSON files on a share: an SSE or WebSocket stream of the same event objects would remove polling lag. The Orb would need a small fetch-to-stream adapter in `feeds.js`.

## Things you will hit
- The Orb plays only `read`, `write`, `think`; `context` events in `events[]` are ignored (use `ctx`).
- Event `id` must be unique and stable; reusing an id silences the event, a changing id replays it.
- The first fetch after page load is treated as history and is not played; to test, add events after the page is open, or use `?replay=`.
- Sources are hard-coded to `session`, `hub`, `play`, `demo`.
- `subj` must be lowercase hex (1 to 12 digits); anything else is ignored by the Orb (no attention tilt for that event).
- Never put paths, commands or any text in `label`; the validator warns on obvious cases but cannot catch everything.
