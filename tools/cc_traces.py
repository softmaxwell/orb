#!/usr/bin/env python3
"""Convert a local Claude Code transcript (.jsonl) into a Orb trace (same format as traces/*.json).

python3 tools/cc_traces.py SESSION.jsonl OUT.json [--first N] [--max-calls N] [--gap-cap-s 900]

PRIVACY: only numbers, shifted timestamps and tool-name strings are read into the output. No message text, paths, commands or
tool output is copied. Tool-result sizes are reduced to one number (length // 4, an estimate). Tool-use ids are replaced by
synthetic ones (c<j>_<k>) so no transcript id survives.

MAPPING (per assistant API call = all transcript lines sharing one message.id; the main thread only, no sidechains, no
"<synthetic>" model messages):
  prefill = input_tokens + cache_creation_input_tokens + cache_read_input_tokens   (the whole prompt; scenarios.fresh = prefill - cached)
  cached  = cache_read_input_tokens
  fresh   = input_tokens + cache_creation_input_tokens                              (what the model really had to read)
  output  = max output_tokens seen on the call's lines
  t       = ESTIMATED start: the later of the previous call's end and the previous user-line timestamp (the tool_result or the
            human prompt that triggered the call), minus the session start
  dur_ms  = ESTIMATED: timestamp of the call's last transcript line - t   (lines are written as content blocks finish; no ttft)
  tool/tools = tool_use names the call emitted (first name / [{id,name}]); absent when the call ended the turn
  events  = one tool_result per tool_use at the timestamp of the user line that carried it (measured); tokens = est.
Gaps longer than --gap-cap-s (default 900 s) are shortened to that (recorded in notes) so one overnight pause does not dominate.
"""
import json, sys, os, argparse
from datetime import datetime

def ts(s):
    return datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp() * 1000

def size_of(c):
    if isinstance(c, str): return len(c)
    if isinstance(c, list): return sum(size_of(x.get('text') if isinstance(x, dict) and x.get('type') == 'text' else (x.get('content') if isinstance(x, dict) else '')) for x in c)
    return 0

def convert(path, first=0, max_calls=None, gap_cap_s=900):
    msgs = {}; order = []; users = []; others = []   # others: timestamps of any non-assistant line (queued prompts, attachments, notifications)     # users: (ts, [(tool_use_id, tokens_est)], is_prompt)
    for line in open(path):
        try: d = json.loads(line)
        except Exception: continue
        if d.get('isSidechain') or not d.get('timestamp'): continue
        try: t = ts(d['timestamp'])
        except Exception: continue
        m = d.get('message') or {}
        if d.get('type') != 'assistant': others.append(t)
        if d.get('type') == 'assistant' and m.get('id') and m.get('usage') and m.get('model') != '<synthetic>':
            e = msgs.get(m['id'])
            if e is None:
                e = msgs[m['id']] = {'t0': t, 't1': t, 'u': {}, 'out': 0, 'tools': [], 'seen': set()}; order.append(m['id'])
            e['t1'] = max(e['t1'], t); u = m['usage']
            e['out'] = max(e['out'], u.get('output_tokens') or 0)
            for k in ('input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'):
                e['u'][k] = max(e['u'].get(k, 0), u.get(k) or 0)
            for b in (m.get('content') if isinstance(m.get('content'), list) else []):
                if b.get('type') == 'tool_use' and b.get('id') not in e['seen']:
                    e['seen'].add(b['id']); e['tools'].append((b['id'], str(b.get('name') or 'tool')))
        elif d.get('type') == 'user':
            c = m.get('content'); res = []
            if isinstance(c, list):
                for b in c:
                    if isinstance(b, dict) and b.get('type') == 'tool_result':
                        res.append((b.get('tool_use_id'), max(1, size_of(b.get('content')) // 4)))
            users.append((t, res, not res))
    if not order: raise SystemExit('no assistant calls in ' + path)
    others.sort(); calls = []; prev_end = None; ui = 0; last_user = None
    for mid in order:
        e = msgs[mid]
        while ui < len(others) and others[ui] <= e['t0']:
            last_user = others[ui]; ui += 1
        s = max([x for x in (prev_end, last_user) if x is not None] or [e['t0']])
        s = min(s, e['t1']); modeled = False
        fr_ = e['u'].get('input_tokens', 0) + e['u'].get('cache_creation_input_tokens', 0)
        if e['t1'] - s > 180000:   # the previous event is far older than the call: no usable start. Model it from the counts instead.
            s = e['t1'] - (1000 + fr_ / 15 + e['out'] * 1000 / 60); modeled = True
        calls.append({'s': s, 'e': e['t1'], 'e0': e, 'mid': mid, 'mod': modeled}); prev_end = e['t1']
    calls = calls[first:first + max_calls] if max_calls else calls[first:]
    # timeline compression of long gaps (applies to calls and user lines alike)
    cap = gap_cap_s * 1000; cuts = []     # (original time after which a gap was shortened, amount removed)
    base = calls[0]['s']; shift = []; acc = 0; last = base
    pts = sorted([c['s'] for c in calls] + [c['e'] for c in calls])
    removed = 0; amt = []
    for p in pts:
        if p - last > cap: removed += (p - last) - cap; amt.append((p, removed))
        last = max(last, p)
    def T(x):
        r = 0
        for p, rem in amt:
            if x >= p: r = rem
        return x - base - r
    out_calls = []; events = []
    for j, c in enumerate(calls):
        e = c['e0']; u = e['u']; fr = u.get('input_tokens', 0) + u.get('cache_creation_input_tokens', 0); ca = u.get('cache_read_input_tokens', 0)
        t0 = T(c['s']); t1 = T(c['e'])
        rec = {'t': int(round(t0)), 'prefill': fr + ca, 'cached': ca, 'output': e['out'], 'dur_ms': max(1, int(round(t1 - t0))), 'est': True}
        if c['mod']: rec['dur_modeled'] = True
        if e['tools']:
            rec['tool'] = e['tools'][0][1]
            rec['tools'] = [{'id': 'c%d_%d' % (j, k), 'name': n} for k, (_, n) in enumerate(e['tools'])]
        out_calls.append(rec)
    idmap = {}
    for j, c in enumerate(calls):
        for k, (tid, n) in enumerate(c['e0']['tools']): idmap[tid] = ('c%d_%d' % (j, k), n)
    lo, hi = calls[0]['s'], calls[-1]['e'] + 3600000
    for t, res, prompt in users:
        for tid, tok in res:
            if tid in idmap and lo <= t <= hi:
                nxt = [c['s'] for c in calls if c['s'] > t]
                tt = min(T(t), T(nxt[0])) if nxt else T(t)   # a result inside a shortened gap lands no later than the next call's start
                events.append({'t': int(round(tt)), 'kind': 'tool_result', 'tool': idmap[tid][1], 'tokens': tok, 'est': True, 'tool_use_id': idmap[tid][0]})
    events.sort(key=lambda x: x['t'])
    # tool_results that precede the call start estimate (parallel tools finishing out of order) are kept as measured
    fresh_all = [c['prefill'] - c['cached'] for c in out_calls]
    pr = [c['prefill'] for c in out_calls]
    notes = ('SOURCE claude-code transcript (local), content stripped. MEASURED: token counts (prefill = input+cache_creation+cache_read, '
             'cached = cache_read, output = max output_tokens), tool names, tool_result timestamps, call-end timestamps. '
             'ESTIMATED (est): every call start t (= later of previous call end and previous user line), dur_ms (= end - est. start; '
             'no time-to-first-token is recorded), tool_result tokens (= result length // 4). Time zero = first call est. start. '
             'Calls flagged dur_modeled (%d) had no usable previous event within 180 s; their start = end - (1 s + fresh/15 ms + output/60 s), from the counts alone. '
             'Gaps > %d s were shortened to %d s (%.0f s removed in total).' % (sum(1 for c in calls if c['mod']), gap_cap_s, gap_cap_s, removed / 1000))
    return {'source': 'claude-code transcript (local), content stripped', 'synthetic': False, 'notes': notes,
            'calls': out_calls, 'events': events, 'status': [{'t': 0, 'status': 'awake', 'connected': True, 'synthetic': False}],
            'contextMax': 1000000 if max(pr) > 200000 else 200000, 'prefillRange': [min(pr), max(pr)]}

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('dst')
    ap.add_argument('--first', type=int, default=0); ap.add_argument('--max-calls', type=int); ap.add_argument('--gap-cap-s', type=int, default=900)
    a = ap.parse_args()
    tr = convert(a.src, a.first, a.max_calls, a.gap_cap_s)
    json.dump(tr, open(a.dst, 'w'), separators=(',', ':'))
    print(a.dst, len(tr['calls']), 'calls', len(tr['events']), 'events', round(tr['calls'][-1]['t'] / 1000), 's')
