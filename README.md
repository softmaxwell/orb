# The Orb

Maxwell's Orb, shared publicly. The Orb draws what an AI model is doing as a sphere of dots: reads swell it (cyan), thinking and writing spin it (writes add magenta), and the resident context is the ball itself. Fourier epicycle arms stir each layer of the ball, and every token event launches a wave that laps the globe. Created by Maxwell.

## Run it locally
```
python3 -m http.server 8000
```
Open `http://localhost:8000/index.html` (the Orb with its controls) or `http://localhost:8000/feeds.html` (one panel per live feed; `?src=demo` needs no data). It needs WebGL2 with float render targets (a recent Chrome or Chromium). No build step, no dependencies.

Try a sample feed:
```
node tools/play-sample.mjs samples/session-think-write.json --loop 40
```
then open `feeds.html?src=session`. Tests are pure JS: `node waves.test.mjs` (and the other `*.test.mjs`).

The default look is the author's tuned preset (`defaults.json`, `presets.json`).

## What is here
- `index.html`, `dash.js`, `*.js`: the page and the physics (waves, chain, fluid core, dots).
- `docs/orb-v2/`: the model notes, physics design and storyboard.
- `docs/FEED-CONTRACT.md`, `docs/FEEDING-THE-ORB.md`, `schemas/`, `samples/`, `tools/validate-feed.mjs`: how to feed the Orb.

## Contributing / feeding the Orb
The Orb runs on small JSON feeds of timings and sizes (no text). Read `docs/FEEDING-THE-ORB.md`, validate with `node tools/validate-feed.mjs <file>`, and start an exporter for your own data from `tools/feed-jsonl.mjs`. Issues and pull requests are welcome, especially more truthful feeds and exporters.

## License
MIT, see `LICENSE`.
