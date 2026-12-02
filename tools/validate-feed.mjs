#!/usr/bin/env node
// lab11/tools/validate-feed.mjs: validate an Orb feed file against schemas/orb-feed.schema.json (no dependencies).
// usage: node tools/validate-feed.mjs feeds/session.json [more.json ...] [--schema path]
// exit 0 = valid (warnings allowed), 1 = errors. Extra checks beyond the schema: file name = source, duplicate ids, event order, privacy smells, stale generated.
import fs from 'fs'; import path from 'path';
const here = path.dirname(new URL(import.meta.url).pathname);
const args = process.argv.slice(2), si = args.indexOf('--schema');
const schemaPath = si >= 0 ? args.splice(si, 2)[1] : path.join(here, '..', 'schemas', 'orb-feed.schema.json');
if (!args.length) { console.error('usage: node tools/validate-feed.mjs <feed.json> [...] [--schema file]'); process.exit(2); }
const ROOT = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
const typeOk = (t, v) => t === 'array' ? Array.isArray(v) : t === 'null' ? v === null : t === 'integer' ? Number.isInteger(v) : t === 'object' ? v && typeof v === 'object' && !Array.isArray(v) : t === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeof v === t;
function check(s, v, p, out) {   // supports: $ref type enum const required properties items oneOf pattern min/max(Length|Items) minimum maximum exclusiveMinimum
  if (s.$ref) { s = { ...resolve(s.$ref), ...s, $ref: undefined }; }
  if (s.oneOf) { const ok = s.oneOf.some((o) => { const t = []; check(o, v, p, t); return !t.length; }); if (!ok) out.push(`${p}: does not match any allowed shape`); return; }
  if (s.const !== undefined && v !== s.const) out.push(`${p}: must be ${JSON.stringify(s.const)}, got ${JSON.stringify(v)}`);
  if (s.enum && !s.enum.includes(v)) out.push(`${p}: must be one of ${s.enum.join(' | ')}, got ${JSON.stringify(v)}`);
  if (s.type && !typeOk(s.type, v)) { out.push(`${p}: expected ${s.type}, got ${v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v}`); return; }
  if (typeof v === 'number') { if (s.minimum != null && v < s.minimum) out.push(`${p}: ${v} is below the minimum ${s.minimum}`); if (s.maximum != null && v > s.maximum) out.push(`${p}: ${v} is above the maximum ${s.maximum}`); if (s.exclusiveMinimum != null && v <= s.exclusiveMinimum) out.push(`${p}: ${v} must be greater than ${s.exclusiveMinimum}`); }
  if (typeof v === 'string') { if (s.maxLength != null && v.length > s.maxLength) out.push(`${p}: string is ${v.length} chars, max ${s.maxLength} (short names/hashes only, never content)`); if (s.minLength != null && v.length < s.minLength) out.push(`${p}: string too short`); if (s.pattern && !new RegExp(s.pattern).test(v)) out.push(`${p}: ${JSON.stringify(v.slice(0, 30))} does not match ${s.pattern}`); }
  if (Array.isArray(v)) { if (s.maxItems != null && v.length > s.maxItems) out.push(`${p}: ${v.length} items, max ${s.maxItems}`); if (s.items) v.forEach((x, i) => check(s.items, x, `${p}[${i}]`, out)); }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const r of s.required || []) if (!(r in v)) out.push(`${p}: missing required field "${r}"`);
    for (const k in s.properties || {}) if (k in v) check(s.properties[k], v[k], `${p}.${k}`, out);
    if (s.additionalProperties === false) for (const k in v) if (!(s.properties || {})[k]) out.push(`${p}: unknown field "${k}"`);
  }
}
const resolve = (ref) => ref.slice(2).split('/').reduce((o, k) => o[k], ROOT);
let bad = 0;
for (const f of args) {
  const errs = [], warns = []; let d;
  try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { console.log(`FAIL ${f}\n  not readable JSON: ${e.message}`); bad++; continue; }
  check(ROOT, d, '$', errs);
  if (d && typeof d === 'object' && Array.isArray(d.events)) {
    const base = path.basename(f, '.json'); if (['session', 'hub', 'play', 'demo'].includes(base) && d.source && base !== d.source) errs.push(`file is named ${base}.json but source is "${d.source}" (the Orb fetches <source>.json)`);
    const seen = new Set(); let prev = -Infinity;
    d.events.forEach((e, i) => { if (!e || typeof e !== 'object') return; if (seen.has(e.id)) errs.push(`$.events[${i}]: duplicate id "${e.id}" (ids must be unique and stable)`); seen.add(e.id); if (e.source && d.source && e.source !== d.source) errs.push(`$.events[${i}]: source "${e.source}" differs from feed source "${d.source}"`); if (typeof e.t_start === 'number') { if (e.t_start < prev) warns.push(`$.events[${i}]: not in t_start order (the Orb sorts, but exporters should)`); prev = e.t_start; }
      if (e.kind === 'context') warns.push(`$.events[${i}]: kind "context" events are not played by the Orb; send context totals in the ctx object`);
      if (typeof e.label === 'string' && /[\/\\]|\s{2,}/.test(e.label)) warns.push(`$.events[${i}]: label looks like a path or text; only short tool names please`); });
    if (typeof d.generated === 'number' && d.generated > 1e11) errs.push('$.generated: looks like epoch MILLISECONDS; use seconds');
    if (typeof d.generated === 'number' && d.generated < 1e11 && Date.now() / 1000 - d.generated > 120 && !f.includes('samples')) warns.push(`$.generated is ${Math.round((Date.now() / 1000 - d.generated) / 60)} min old: the Orb will show this feed as stale`);
    for (const e of d.events) if (e && e.t_start > 1e11) { errs.push('event t_start looks like epoch MILLISECONDS; use seconds'); break; }
  }
  console.log(errs.length ? `FAIL ${f}` : `OK   ${f}${d && d.events ? ` (${d.events.length} events)` : ''}`); errs.forEach((e) => console.log('  error: ' + e)); warns.forEach((w) => console.log('  warn:  ' + w)); if (errs.length) bad++;
}
process.exit(bad ? 1 : 0);
