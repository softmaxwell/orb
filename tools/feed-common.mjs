// tools/feed-common.mjs: shared bits of the orb feed exporters (schema + publishing). NO prompt / tool text ever goes into a feed: only kinds, sizes, timings and short tool names.
// EVENT SCHEMA (schema 1), one JSON file per source (feeds/<source>.json):
//   { schema: 1, source: 'session'|'hub'|'play', label, status: 'live'|'not_connected', generated: <epoch s>, ctx: { tokens, read_share, t, basis }, events: [ { id, source, t_start: <epoch s>, dur_s, kind: 'read'|'write'|'think'|'context', tokens, label } ], note }
import { createHash } from 'crypto'; import fs from 'fs'; import path from 'path'; 
export const HERE = path.dirname(new URL(import.meta.url).pathname), LAB = path.resolve(HERE, '..'), LOCAL = process.env.ORB_FEED_DIR ? path.resolve(process.env.ORB_FEED_DIR) : path.join(LAB, 'feeds');
export const WINDOW_S = +(process.env.ORB_WINDOW_S || 600);
export const shortId = (s) => createHash('sha256').update(String(s)).digest('hex').slice(0, 12);   // lowercase hex, 12 chars (the Orb parses subj as hex)
export function publish(name, obj) {   // atomic local write
  fs.mkdirSync(LOCAL, { recursive: true }); const f = path.join(LOCAL, name + '.json'); fs.writeFileSync(f + '.tmp', JSON.stringify(obj)); fs.renameSync(f + '.tmp', f);
}
export const trim = (events, now) => events.filter((e) => e.t_start + e.dur_s > now - WINDOW_S).sort((a, b) => a.t_start - b.t_start).slice(-400);
export const clampShare = (r, w) => (r + w > 0 ? Math.min(0.9, Math.max(0.15, r / (r + w))) : 0.7);
