#!/usr/bin/env node
// tools/feed-jsonl.mjs: GENERIC EXAMPLE exporter. Reads a local JSONL file, one event per line:
//   {"t": <epoch s>, "dur": <seconds>, "kind": "read"|"write"|"think", "tokens": <int>, "subj": "<any string; hashed here, never exported>"}
// and writes feeds/<source>.json (schema 1, see docs/FEED-CONTRACT.md). Copy this file and change parseLine() to read your own log format.
// usage: node tools/feed-jsonl.mjs --file events.jsonl [--source session|hub|play] [--every 4] [--once]
import fs from 'fs'; import { publish, trim, clampShare, shortId } from './feed-common.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FILE = arg('--file'), SOURCE = arg('--source', 'hub'), EVERY = Math.max(3, +arg('--every', 4)), ONCE = process.argv.includes('--once');
if (!FILE) { console.error('usage: node tools/feed-jsonl.mjs --file events.jsonl [--source hub] [--every 4] [--once]'); process.exit(2); }
const parseLine = (line) => { const o = JSON.parse(line); if (!['read', 'write', 'think'].includes(o.kind) || !(o.t > 0)) return null;
  return { id: shortId(line), source: SOURCE, t_start: +o.t, dur_s: Math.max(0.4, +o.dur || 0.4), kind: o.kind, tokens: Math.max(1, Math.round(+o.tokens || 1)), label: o.kind, subj: shortId('subj:' + (o.subj || o.kind)) }; };
function pass() {
  const events = []; let R = 0, W = 0;
  for (const line of fs.readFileSync(FILE, 'utf8').split('\n')) { if (!line.trim()) continue; try { const e = parseLine(line); if (e) { events.push(e); if (e.kind === 'read') R += e.tokens; else if (e.kind === 'write') W += e.tokens; } } catch { /* skip bad lines */ } }
  const now = Date.now() / 1000, ev = trim(events, now);
  const feed = { schema: 1, source: SOURCE, label: 'example feed', status: 'live', generated: now, ctx: { tokens: Math.round((R + W) / 4), read_share: clampShare(R, W), t: now, basis: 'sum of tokens / 4 (example)' }, last_event: null, events: ev, note: 'kinds, sizes and timings only; no text' };
  if (ev.length) { const { t_start, dur_s, kind, tokens, label } = ev[ev.length - 1]; feed.last_event = { t_start, dur_s, kind, tokens, label }; }
  publish(SOURCE, feed); console.log(new Date().toISOString().slice(11, 19), `${SOURCE}: ${ev.length} events`);
}
pass(); if (!ONCE) setInterval(pass, EVERY * 1000);
