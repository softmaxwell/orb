**Live demo: https://softmaxwell.github.io/orb/** (keys: F3 / F7 views, H help, T traces, K chain, P pause)

# The Orb

Maxwell's Orb, shared publicly. A live liquid orb that visualises an AI coding agent's activity from call sizes and timings: reads swell it (cyan), thinking and writing spin it (writes add magenta), and the resident context is the ball itself. Fourier epicycle arms stir each layer of the ball, and every call launches a wave that laps the globe. Created by Maxwell.

**Status: experimental.** Things change and some numbers are rough.

## Run it
```
python3 -m http.server 8000
```
Open `http://localhost:8000/index.html?v2=1` (or the live link above). It needs WebGL2 with float render targets (a recent Chrome or Chromium). No build step, no dependencies.

Keys: **F3** / **F7** switch views, **H** help, **T** traces, **K** chain, **P** pause.

## What you are watching
The page replays a recorded session (`traces/*.json`). Sizes, timings and tool names only: no text. Timestamps are shifted, and call timing is estimated (the transcript records when a call ended, not when it started). The overlay's "signals (session dynamics, our traces)" block applies published session-dynamics formulas to these call sizes and timings.

## Try your own agent session (3 steps)
Nothing is uploaded: the converter runs locally and the page reads your file in your browser.
1. Convert a Claude Code transcript: `python3 tools/cc_traces.py ~/.claude/projects/<project>/<session>.jsonl my-session.json` (it copies token counts, shifted timestamps and tool names only; ids are replaced; tool names such as `mcp__server__tool` are kept, so check the file if those matter to you).
2. Open the page and press **Load session...** (bottom right) or drag `my-session.json` onto the page. Or host the file and open `index.html?trace=<url>` (the host must allow CORS), or drop it in `traces/` and open `index.html?v2=1&replay=my-session&from=&len=`.
3. Watch it replay. Add `&speed=4` to go faster.

## Tests
Pure JS, no browser: `node --test <file>.test.mjs` (for example `for f in *.test.mjs; do node --test $f; done`).

## Feeding the Orb
`docs/FEED-CONTRACT.md`, `schemas/`, `samples/` and `tools/validate-feed.mjs` describe the small JSON feed format; `node tools/play-sample.mjs samples/session-think-write.json --loop 40` plays a sample into `feeds/` for `feeds.html?src=session`.

## License
MIT, see `LICENSE`.
