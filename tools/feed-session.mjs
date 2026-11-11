// tools/feed-session.mjs: THIS SESSION feed. Tails a Claude Code transcript (JSONL) and writes feeds/session.json every few seconds.
//   tool_use Read/Grep/Glob/WebFetch/WebSearch/Agent/mcp = read; Edit/Write/NotebookEdit = write; Bash is classified read or write by its command (the text is looked at here, on this Mac, and never leaves it).
//   tokens: read = tool-result length / 4, write = tool-input length / 4. Context = the latest main-chain usage (input + cache read + cache creation). duration = tool_use -> tool_result timestamps.
// usage: node feed-session.mjs [--file <transcript.jsonl>] [--every 4] [--once]
import fs from 'fs'; import { publish, trim, clampShare, shortId } from './feed-common.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FILE = arg('--file', process.env.ORB_SESSION_FILE);
if (!FILE) { console.error('usage: node tools/feed-session.mjs --file <transcript.jsonl> [--every 4] [--once]'); process.exit(2); }
const EVERY = Math.max(3, +arg('--every', 4)), ONCE = process.argv.includes('--once');
const READ = new Set(['Read', 'Grep', 'Glob', 'WebFetch', 'WebSearch', 'LS', 'ToolSearch', 'Agent', 'Task', 'TaskOutput', 'Monitor']), WRITE = new Set(['Edit', 'Write', 'NotebookEdit', 'MultiEdit']);
const BASH_W = /(^|[\s;&|(])(rm|mv|cp|mkdir|touch|tee|rsync|scp|chmod|ln|git\s+(add|commit|push|checkout|merge|rebase|reset|stash|apply|restore)|npm\s+(i|install)|pip3?\s+install|sed\s+-i|python3?\s+-)\b|>>?\s*[^&\s]|\bcat\s*>/;
const kindOf = (name, input) => { if (WRITE.has(name)) return 'write'; if (name === 'Bash') return BASH_W.test(String(input && input.command || '')) ? 'write' : 'read'; return 'read'; };
const lenOf = (c) => (typeof c === 'string' ? c.length : Array.isArray(c) ? c.reduce((a, b) => a + (typeof b === 'string' ? b.length : b && b.text ? b.text.length : b && b.type === 'image' ? 4000 : 0), 0) : 0);
const inChars = (name, input) => { let n = 0; for (const [k, v] of Object.entries(input || {})) if (typeof v === 'string' && k !== 'description') n += v.length; return n; };
const short = (n) => (n.startsWith('mcp__') ? 'mcp' : n.slice(0, 14));
const st = { last: null, off: 0, rest: '', pending: new Map(), events: [], ctx: 0, t: 0, R: 0, W: 0, seen: new Set() };
function ingest(line) {
  let o; try { o = JSON.parse(line); } catch { return; } const ts = Date.parse(o.timestamp) / 1000; if (!ts) return;
  if (o.type === 'assistant' && o.message && Array.isArray(o.message.content)) {
    const u = o.message.usage; if (u && !o.isSidechain) { const c = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0); if (c > 0) { st.ctx = c; st.t = ts; } }
    { const out = (u && u.output_tokens) || 0; let wr = 0; for (const b of o.message.content) if (b.type === 'tool_use' && kindOf(b.name, b.input) === 'write') wr += Math.ceil(inChars(b.name, b.input) / 4);
      const thk = Math.max(0, out - wr); if (!o.isSidechain && thk >= 20) { const dur = Math.max(0.4, +(thk / 80).toFixed(2)), id = shortId('t' + (o.uuid || ts)); if (!st.seen.has(id)) { st.seen.add(id); const ev = { id, source: 'session', t_start: ts - dur, dur_s: dur, kind: 'think', tokens: thk, label: 'think' }; st.events.push(ev); if (!st.last || ev.t_start > st.last.t_start) st.last = { t_start: ev.t_start, dur_s: ev.dur_s, kind: ev.kind, tokens: ev.tokens, label: ev.label }; } } }   // THINK = output tokens minus the tokens written into tool inputs (kinds, sizes and timings only)
    for (const b of o.message.content) if (b.type === 'tool_use') st.pending.set(b.id, { t: ts, name: b.name, subj: shortId('subj:' + String((b.input && (b.input.file_path || b.input.path || b.input.notebook_path)) || b.name)), kind: kindOf(b.name, b.input), inTok: Math.ceil(inChars(b.name, b.input) / 4) });
  } else if (o.type === 'user' && o.message && Array.isArray(o.message.content)) {
    for (const b of o.message.content) if (b.type === 'tool_result' && st.pending.has(b.tool_use_id)) {
      const p = st.pending.get(b.tool_use_id); st.pending.delete(b.tool_use_id); const tok = Math.max(10, p.kind === 'write' ? p.inTok : Math.ceil(lenOf(b.content) / 4)), id = shortId(b.tool_use_id);
      if (st.seen.has(id)) continue; st.seen.add(id); if (p.kind === 'write') st.W += tok; else st.R += tok;
      const ev = { id, source: 'session', t_start: p.t, dur_s: Math.max(0.4, +(ts - p.t).toFixed(2)), kind: p.kind, tokens: tok, label: short(p.name), subj: p.subj }; st.events.push(ev); if (!st.last || ev.t_start > st.last.t_start) st.last = { t_start: ev.t_start, dur_s: ev.dur_s, kind: ev.kind, tokens: ev.tokens, label: ev.label };
    }
  }
}
function pass() {
  const size = fs.statSync(FILE).size; if (size < st.off) { st.off = 0; st.rest = ''; }
  if (st.off === 0 && size > 4e6) st.off = size - 4e6;   // first pass: only the last 4 MB (more than the 10 minute window)
  const fd = fs.openSync(FILE, 'r'); const n = size - st.off, buf = Buffer.alloc(n); fs.readSync(fd, buf, 0, n, st.off); fs.closeSync(fd); st.off = size;
  const lines = (st.rest + buf.toString('utf8')).split('\n'); st.rest = lines.pop(); if (st.off && lines.length && !st.started) { lines.shift(); st.started = 1; } for (const l of lines) if (l) ingest(l);
  const now = Date.now() / 1000; st.events = trim(st.events, now);
  const feed = { schema: 1, source: 'session', label: 'this session', status: 'live', generated: now, ctx: { tokens: st.ctx, read_share: clampShare(st.R, st.W), t: st.t, basis: 'latest assistant usage: input + cache read + cache creation' }, last_event: st.last, events: st.events, note: 'kinds, sizes and timings only; no text' };
  publish('session', feed); return feed;
}
const run = () => { try { const f = pass(); console.log(new Date().toISOString().slice(11, 19), `session: ${f.events.length} events in the last 10 min, ctx ${f.ctx.tokens}`); } catch (e) { console.error('pass failed:', String(e.message).slice(0, 160)); } };
run(); if (!ONCE) setInterval(run, EVERY * 1000);
