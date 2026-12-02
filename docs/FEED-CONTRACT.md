# Orb feed contract (schema 1)

This is exactly what the Orb accepts today, read from `feeds.js` and the exporters in `tools/`. Machine-readable version: `schemas/orb-feed.schema.json`. Check a file with `node tools/validate-feed.mjs <file>`.

## Privacy rule (hard)
Never any text content: no prompts, model output, tool output, file contents, file paths or commands. Only **kinds, sizes, timings, short tool names and hashes**. The classification happens on the machine that owns the transcript; only the numbers leave it.

## File layout and refresh
- One JSON file per source: `feeds/<source>.json`, `<source>` in `session | hub | play` (plus `demo`, which is generated inside the page and has no file). The page fetches `<feedBase><source>.json?t=<now>` with `cache: no-store`. `feedBase` defaults to `feeds/`; override with `?feedBase=<url prefix ending in />`. A 404 shows "no feed file (exporter not running)".
- The exporter rewrites the whole file each pass, atomically (write `.tmp`, then rename). The Orb polls every **3 s** (session) or **10 s** (hub, play). Existing exporters write every 4 s (session), 45 s (hub), 60 s (play).
- **Rolling window:** each file carries only events that ended within the last 600 s (`ORB_WINDOW_S`), oldest first, at most 400. Re-send the whole window every write. The Orb de-duplicates by event `id`, so repeats are harmless.
- **First poll is history, not replayed.** Events present on the first fetch are marked seen and not played (unless `?replay=<seconds>`, which replays events that ended in the last N seconds). Only events that appear on later polls are played.
- **Freshness chip:** `live` if `now - generated` is at most 25 s (session), 150 s (hub) or 180 s (play); otherwise `stale`. `status: "not_connected"` shows a "not connected" chip and plays nothing.
- **Timestamps and units:** all times are epoch **seconds** (floats ok), never milliseconds. Durations are seconds. Tokens are plain counts (approximate is fine).

## Top-level object
| field | type | notes |
|---|---|---|
| `schema` | `1` | required |
| `source` | `session`/`hub`/`play` | required, must equal the file name |
| `label` | string | panel caption, no secrets |
| `status` | `live` / `not_connected` | required |
| `generated` | epoch s | required, when the file was written |
| `ctx` | object | context totals, see below |
| `last_event` | object or null | copy of the newest event `{t_start, dur_s, kind, tokens, label}`, shown as "last real event ... min ago" when the window is empty |
| `events` | array | required, the rolling window |
| `needs`, `note` | optional | human-only text |

### `ctx` (the resident context)
`{ tokens, read_share, t, basis }`
- `tokens`: total tokens in the model's context now (fresh input + cache read + cache creation). Capped at 2,000,000. Applied when it moves by 500 or more.
- `read_share` (0..1): how much of that context is read vs written. Exporters clamp to 0.15..0.9; default 0.7. Splits the resident ball into a cyan (read) and magenta (write) share.
- `t`: epoch s of the measurement. `basis`: free text; if it contains `ESTIMATE` the Orb prints an estimate warning.

### `events[]`
`{ id, source, t_start, dur_s, kind, tokens, label, subj? }`
- `id`: string, stable across polls (same event, same id). Unseen id = play once. Session uses a hash of the tool-use id; hub uses `h<seq>`.
- `source`: same as the file.
- `t_start`: epoch s, when the event began. `dur_s`: seconds, minimum 0.4 by convention.
- `kind`: `read | think | write | context` (see below).
- `tokens`: size of the event in tokens.
- `label`: short tool name only (max 14 chars: `Read`, `Edit`, `Bash`, `Grep`, `mcp`, `think`).
- `subj` (optional): lowercase hex hash, 1 to 12 digits, of the thing the event touched.

## What each field does in the Orb
- **read**: radial swell of the surface (a crest at the tip, height grows with tokens) plus **cyan tokens** (dots) at the tip. Reads never spin the orb.
- **think**: spin of the layers, **no dots** (nothing is deposited). Reaches the fluid only through the arm rates.
- **write**: spin plus **magenta tokens** at the tip.
- **context** (the `ctx` object): the **resident ball** of dots, 1 dot = N tokens (the label shows the ratio), with the read/write split by `read_share` and the layers (core, mantle, crust) filled by age. `kind: "context"` events inside `events[]` are accepted by the schema but **ignored** by the Orb: `ctx` is the ONLY way to set the resident ball (the page only plays read, write, think).
- **tokens**: crest height and number of dots (the "token to force sensitivity" slider scales how much a small event matters).
- **dur_s**: how long the event animates (crest rises, laps the globe in about 4.5 s, decays in about 2 s).
- **t_start / pacing**: events that arrive in the same poll keep their relative spacing; gaps longer than 15 s are compressed to 15 s. The page is delayed by at most one poll interval and never invents an event.
- **subj**: attention axis tilt. Events with the same hash arrive at the same place; a different subject tilts the axis. Parsed as hex; invalid values are ignored.
- **label**: shown in the panel text only; no effect on the animation.

## Known gaps in the contract
- `subj` is produced by the exporters as the first 12 hex chars of a sha256. The Orb accepts only `^[0-9a-f]{1,12}$` (the first 8 digits are used) and ignores anything else, so an invalid value never breaks the attention axis.
- Only the sources `session`, `hub`, `play`, `demo` exist (hard-coded in `feeds.js`). A new source needs a one-line addition to `SRC` and `ORDER` in `feeds.js`.
- No per-event cached vs fresh split, no multi-agent field, no event-level subject beyond `subj`. See "what we want from the data team" in `FEEDING-THE-ORB.md`.
