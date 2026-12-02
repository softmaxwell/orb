#!/usr/bin/env node
// lab11/tools/play-sample.mjs: replay a sample feed into feeds/<source>.json with timestamps shifted to "now", so the Orb plays it live.
// usage: node tools/play-sample.mjs samples/session-think-write.json [--loop 40] [--out feeds]   (Ctrl-C to stop; writes every 3 s)
// Events start ~3 s from now, keep their spacing, and are re-id'd each loop so the Orb plays them again.
import fs from 'fs'; import path from 'path';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a.splice(i, 2)[1] : d; };
const loop = +opt('--loop', 0), out = path.resolve(opt('--out', path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'feeds'))), src = a[0];
if (!src) { console.error('usage: node tools/play-sample.mjs <sample.json> [--loop seconds] [--out dir]'); process.exit(2); }
const s = JSON.parse(fs.readFileSync(src, 'utf8')); fs.mkdirSync(out, { recursive: true });
const t0 = Math.min(...s.events.map((e) => e.t_start), Infinity), begin = Date.now() / 1000 + 3; let round = 0, started = Date.now() / 1000;
const write = () => { const now = Date.now() / 1000; if (loop && now - started > loop) { started = now; round++; }
  const shift = (started + 3) - (t0 === Infinity ? 0 : t0), f = { ...s, generated: now, ctx: s.ctx && { ...s.ctx, t: now }, events: s.events.map((e) => ({ ...e, id: e.id + (round ? '.' + round : ''), t_start: +(e.t_start + shift).toFixed(2) })) };
  f.last_event = f.events.length ? (({ t_start, dur_s, kind, tokens, label }) => ({ t_start, dur_s, kind, tokens, label }))(f.events[f.events.length - 1]) : null;
  fs.writeFileSync(path.join(out, s.source + '.json.tmp'), JSON.stringify(f)); fs.renameSync(path.join(out, s.source + '.json.tmp'), path.join(out, s.source + '.json')); };
write(); console.log(`playing ${src} -> ${out}/${s.source}.json${loop ? ' (loop ' + loop + ' s)' : ''}`); setInterval(write, 3000);
