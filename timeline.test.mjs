// node lab11/timeline.test.mjs : the SESSION TIMELINE bundles (lab11/timeline-data/*.json, from dataset/export_timeline.py) are consistent and pass the privacy scrub.
//  - every bundle (and index.json) passes dataset/scrub.py (role timeline / timeline-index); the dataset/ and lab11/ copies are identical;
//  - lane lengths agree: each orb span holds exactly n samples per channel, spans are ordered and non-overlapping, and together with the fast-forward gaps they cover the clock;
//  - every call, tool, action, activity segment and rating window lies on the session clock; owner ratings are absent.
import fs from 'fs'; import { execFileSync } from 'child_process';
const here = new URL('./', import.meta.url).pathname, D = here + 'timeline-data/', DS = here + '../dataset/timeline/';
let bad = 0; const ok = (c, m) => { if (!c) bad++; if (!c || process.env.V) console.log(c ? 'ok  ' : 'FAIL', m); };
const ix = JSON.parse(fs.readFileSync(D + 'index.json', 'utf8')), files = ['index.json', ...ix.sessions.map((s) => s.id + '.json')];
const HAVE_DS = fs.existsSync(here + '../dataset/scrub.py') && fs.existsSync(DS + 'index.json');   // a lab11-only snapshot has no ../dataset: those checks are skipped with a note, everything else still runs
if (!HAVE_DS) console.log('note: ../dataset/ is absent in this snapshot: skipping the dataset scrub.py run and the dataset/timeline copy comparison (the privacy scan below still runs on lab11/timeline-data)');
else {
try { const out = execFileSync('python3', ['-I', here + '../dataset/scrub.py', ...files.map((f) => D + f), ...files.map((f) => DS + f)], { encoding: 'utf8' }); ok(/ 0 failed/.test(out), 'scrub: ' + out.trim().split('\n').pop()); } catch (e) { ok(false, 'scrub failed: ' + String(e.stdout || e).slice(0, 400)); }
for (const f of files) ok(fs.readFileSync(D + f, 'utf8') === fs.readFileSync(DS + f, 'utf8'), `${f}: dataset/timeline and lab11/timeline-data copies identical`); }
{ const SECRET = /\/Users\/|https?:\/\/|@[a-z0-9-]+\.[a-z]|[A-Za-z0-9_.+-]+@[A-Za-z0-9-]+\.[a-z]{2,}/i; for (const f of files) ok(!SECRET.test(fs.readFileSync(D + f, 'utf8')), `${f}: no paths, URLs or emails in the bundle (built-in scan)`); }
for (const s of ix.sessions) {
  const b = JSON.parse(fs.readFileSync(D + s.id + '.json', 'utf8')), { t0, t1 } = b.clock, on = (t, slack = 1) => t >= t0 - 400 && t <= t1 + slack, sp = b.orb.spans, hz = b.orb.hz;
  ok(sp.every((x) => b.orb.channels.every((k) => x.ch[k].length === x.n)), `${s.id}: every orb span has n samples in all ${b.orb.channels.length} channels`);
  ok(sp.every((x, i) => i === 0 || x.t0 >= sp[i - 1].t0 + sp[i - 1].n / hz - 1e-6), `${s.id}: orb spans ordered, no overlap`);
  const cover = sp.reduce((a, x) => a + x.n / hz, 0) + b.orb.ff.skippedS, span = t1 - t0; ok(Math.abs(cover - span) < Math.max(30, 0.02 * span) + b.orb.ff.n * 2, `${s.id}: orb samples + fast-forward cover the clock (${cover.toFixed(0)} s vs ${span.toFixed(0)} s, ${b.orb.ff.n} skips)`);
  const c0 = b.calls.length ? Math.min(...b.calls.map((c) => c.t)) : t0, c1 = b.calls.length ? Math.max(...b.calls.map((c) => c.t + c.dur)) : t1, idleEnds = /^footage-/.test(s.id);   /* a recording can sit idle before its first and after its last model call: the orb lane then starts at the first call / ends within a few seconds of the last (the orb is at rest outside it) */
  ok(sp.length && sp[0].t0 <= (idleEnds ? Math.max(t0 + 15, c0 + 1) : t0 + 15) && Math.max(sp.at(-1).t0 + sp.at(-1).n / hz, ...((b.orb.ff && b.orb.ff.rest) || []).map((r) => r.t1)) >= (idleEnds ? Math.min(t1 - 1, c1 + 15) : t1 - 1), `${s.id}: orb lane spans the session (${sp[0] && sp[0].t0} .. ${sp.at(-1) && (sp.at(-1).t0 + sp.at(-1).n / hz).toFixed(0)} vs ${t0} .. ${t1})`);
  ok(b.calls.length === s.calls && b.calls.every((c) => on(c.t) && on(c.t + c.dur, 2)), `${s.id}: ${b.calls.length} calls on the clock`);
  ok(b.tools.every((e) => on(e.t, 600) && (e.t_end == null || e.t_end >= e.t)), `${s.id}: ${b.tools.length} tool events on the clock`);
  if (b.actions) ok(b.actions.every((e) => on(e.t, 10)), `${s.id}: ${b.actions.length} game actions on the clock`);
  ok(s.has_activity === !!b.activity && (!b.activity || b.activity.every((a, i) => a.t1 > a.t0 && on(a.t1, 2) && (i === 0 || a.t0 >= b.activity[i - 1].t0))), `${s.id}: activity ${b.activity ? b.activity.length + ' segments ordered on the clock' : 'absent'}`);
  ok(s.has_ratings === !!b.ratings && (!b.ratings || b.ratings.every((w) => w.t1 - w.t0 === 60 && on(w.t0) && (w.log || w.vision))), `${s.id}: ratings ${b.ratings ? b.ratings.length + ' 60 s windows on the clock' : 'absent'}`);
  ok(!JSON.stringify(b).includes('owner') && !JSON.stringify(b).includes('human'), `${s.id}: no owner ratings`);
}
// ---- the page's pure logic (timeline-core.js) and the served replay copies
const C = await import('./timeline-core.js'); const { buildPlan } = await import('./replay.js');
let diffStart = 0; const STR_OK = /^[A-Za-z0-9_.\-\/ ]{0,40}$/;
for (const s of ix.sessions) {
  const S = C.prep(JSON.parse(fs.readFileSync(D + s.id + '.json', 'utf8'))), span = S.hi - S.lo, w = C.interestingWindow(S), ws = w.b - w.a;
  ok(ws < span && (span <= 600 || ws < 0.25 * span) && w.t >= w.a && w.t <= w.b && w.a >= S.lo - 1e-6 && w.b <= S.hi + 1e-6, `${s.id}: default view ${C.fmt(w.a)}-${C.fmt(w.b)} (${ws.toFixed(0)} s of ${span.toFixed(0)} s), playhead inside, never the full span`);
  if (Math.abs(w.a - S.lo) > 1) diffStart++;
  const ms = C.moments(S); ok(ms.every((m) => C.MOMENT_KINDS[m.kind] && m.t1 >= m.t0 && m.t0 >= S.lo - 1 && m.t1 <= S.hi + 1 && m.score > 0) && ms.every((m, i) => i === 0 || m.score <= ms[i - 1].score), `${s.id}: ${ms.length} ranked moments on the clock (${[...new Set(ms.map((m) => m.kind))].join(', ')})`);
  const ev = C.eventTimes(S, ms); ok(ev.every((t, i) => i === 0 || t > ev[i - 1]) && (ev.length < 2 || (C.nextEvent(ev, ev[0], 1) === ev[1] && C.nextEvent(ev, ev[1], -1) === ev[0])), `${s.id}: ${ev.length} jump events sorted; next / previous step through them`);
  const v0 = { a: w.a, b: w.b }, tc = (w.a + w.b) / 2 + 13, z = C.zoomAt(v0, tc, 0.5, S.lo, S.hi), xr = (v, t) => (t - v.a) / (v.b - v.a);
  ok(Math.abs(xr(z, tc) - xr(v0, tc)) * 1200 < 1 && z.b - z.a < ws, `${s.id}: wheel zoom keeps the time under the cursor fixed (< 1 px at 1200 px)`);
  let v = v0; for (let i = 0; i < 40; i++) v = C.zoomAt(v, tc, 2, S.lo, S.hi); const full = Math.abs(v.a - S.lo) < 1e-6 && Math.abs(v.b - S.hi) < 1e-6; for (let i = 0; i < 60; i++) v = C.zoomAt(v, tc, 0.5, S.lo, S.hi);
  ok(full && v.b - v.a <= 5.0001 && v.a >= S.lo && v.b <= S.hi, `${s.id}: zoom reaches the whole session and 5 s, always clamped to [lo, hi]`);
  const nb = 400, bc = C.binCalls(S, S.lo, S.hi + 1e-6, nb); ok(bc.cnt.reduce((a, x) => a + x, 0) === S.calls.filter((c) => c.t >= S.lo && c.t < S.hi + 1e-6).length && bc.fresh.reduce((a, x) => a + x, 0) === S.calls.filter((c) => c.t >= S.lo).reduce((a, c) => a + c.fresh, 0), `${s.id}: LOD bins conserve every call and token (sum rule)`);
  const bt = C.binTools(S, S.lo, S.hi + 1, nb), src = S.actions || S.tools; ok(bt.cnt.reduce((a, x) => a + x, 0) === src.filter((e) => e.t >= S.lo && e.t < S.hi + 1).length && bt.err.reduce((a, x) => a + x, 0) === S.errors.filter((t) => t >= S.lo && t < S.hi + 1).length, `${s.id}: tool bins conserve ticks and errors`);
  // scrub pass: 20 seeks across the session, the readout model has no NaN, and idle stretches say so instead of a stale call
  let nan = 0, stale = 0; for (let i = 0; i < 20; i++) { const t = S.lo + (i + 0.5) / 20 * span, m = C.readoutModel(S, t), js = JSON.stringify(m); if (/NaN|null,"idle":NaN/.test(js) || !Number.isFinite(m.t)) nan++; if (!m.calls.live && m.calls.call) stale++; const ag = C.aggregates(S, Math.max(S.lo, t - 90), Math.min(S.hi, t + 90)); if (/NaN/.test(JSON.stringify(ag))) nan++; }
  ok(!nan && !stale, `${s.id}: scrub pass (20 seeks): no NaN in readout or window aggregates; gaps read "no call in progress"`);
  const gap = S.gaps[0]; if (gap) { const m = C.readoutModel(S, (gap.t0 + gap.t1) / 2); ok(m.calls.live === 0 && m.calls.idle > 0, `${s.id}: mid-gap readout = no call in progress (idle ${m.calls.idle.toFixed(0)} s)`); }
  const ex = C.exportWindow(S, w.a, w.b, { state_name: 'stuck', focus: s.focus, pins: [w.t] }), strs = []; (function walk(o) { if (typeof o === 'string') strs.push(o); else if (o && typeof o === 'object') for (const k in o) { strs.push(k); walk(o[k]); } })(ex);
  ok(Object.keys(ex).every((k) => C.EXPORT_KEYS.includes(k)) && strs.every((x) => STR_OK.test(x)) && ex.state_name === 'stuck' && ex.session === s.id && ex.range.t0 === +w.a.toFixed(2), `${s.id}: export = allow-listed keys, ${strs.length} short enum / id / tool strings only, carries the state name`);
  ok(!/[A-Z][a-z]+ [A-Z][a-z]+|\/Users|http|@/.test(JSON.stringify(ex)), `${s.id}: export has no names, paths, URLs or emails`);
  const h = C.parseHash(C.makeHash({ s: s.id, t: w.t, z: ws, v: w.a, A: w.a, B: w.b, sel: [w.a, w.b], n: 'grinding' }));
  ok(h.s === s.id && Math.abs(h.t - w.t) < 0.06 && Math.abs(h.z - ws) < 0.06 && Math.abs(h.v - w.a) < 0.06 && h.sel && h.n === 'grinding', `${s.id}: deep link round-trips session, playhead, span, pins, range, name`);
  const L = C.sessionLabel(s); ok(!/game_blockgame|_mind|_play/.test(L.short) && /\d/.test(L.dur) && (s.focus !== 'code_work' || s.lane_class !== 'game_blockgame_mind' || /working on its own code, not playing/.test(L.short)), `${s.id}: picker label "${L.short}"`);
  { const g = S.clock.gaps_removed_s || 0; ok(g === (s.gaps_removed_s || 0) && (g === 0 || (S.clock.gaps_capped > 0 && S.clock.gap_cap_s === 900 && / of pauses cut/.test(L.short))), `${s.id}: gap compression carried (${g ? S.clock.gaps_capped + ' pauses, ' + C.fmtDur(g) + ' removed' : 'none'}) and shown in the label`); }
  ok(typeof s.focus === 'string' && Array.isArray(s.mix) && s.mix.every((m) => m.share >= 0 && m.share <= 1), `${s.id}: index carries the honest class (${s.focus})`);
  if (!['cc_42'].includes(s.id) && fs.existsSync(here + 'traces/' + s.id + '.json') && !s.id.startsWith('game-')) { const raw = fs.readFileSync(here + 'traces/' + s.id + '.json', 'utf8'), tr = JSON.parse(raw);
    ok(!/mcp__/.test(raw) && !('notes' in tr) && tr.calls.every((c) => c.tools.every((x) => /^[A-Za-z]+$/.test(x.name))), `${s.id}: served replay copy has generic tool names only and no notes`);
    const p = buildPlan(tr.calls, false, { from: 0, len: 1e9 }, Infinity); const c0 = [...tr.calls].sort((a, b) => a.t - b.t), last = c0.at(-1), wr = p.plan.filter((q) => q.k === 'W' || q.k === 'R').at(-1);
    ok(p.idle.n === 0 && p.idle.savedS === 0 && Math.abs((wr ? wr.call.at : 0) - last.t / 1000) < 1e-6, `${s.id}: the sync embed's plan is uncompressed (orb clock = trace clock)`); }
}
// ---- c2 fixes (pure logic)
for (const s of ix.sessions) { const S = C.prep(JSON.parse(fs.readFileSync(D + s.id + '.json', 'utf8')));
  let holes = 0; for (const c of S.calls) { for (const t of [c.t, c.t + 0.3, c.t + 0.6]) if (t >= S.lo && t < S.hi - 1 && C.orbVal(S, 'push', t) == null) holes++; }
  ok(holes === 0, `${s.id}: no false "no data" hole in the orb lanes at any call start (the half-second rounding no longer shows)`);
  const z = S.calls.filter((c) => !(c.dur > 0)); let zl = 0; for (const c of z) { const m = C.readoutModel(S, c.t + 0.1); if (!(m.calls.live >= 1)) zl++; if (C.readoutModel(S, c.t + 0.3 + 0.3 + 0.2).calls.live > 0 && !S.calls.some((q) => q !== c && q.t < c.t + 0.8 && C.stim(q).w1 > c.t + 0.8)) zl++; }
  ok(zl === 0, `${s.id}: ${z.length} zero-length call(s) read as live for the 0.3 s the orb is given, and not longer`);
  ok(S.cuts.length === (S.clock.gaps_capped || 0), `${s.id}: ${S.cuts.length} compressed pauses located on the axis (the trace says ${S.clock.gaps_capped || 0})`);
  ok((S.lo > 1) === !!C.clockNote(S) && (S.lo > 1 || S.video || S.calls[0].t - S.lo < 1), `${s.id}: the "0:00 = first call" claim holds (first call at ${(S.calls[0].t - S.lo).toFixed(2)} s) or the axis says the window opens at ${C.fmt(S.lo)}`);
  ok(C.ORB.every(([k]) => S.chMax[k] && Number.isFinite(S.chMax[k].hi)) && (s.id !== 'game-75527e70093b' || S.chMax.dyeR.zero), `${s.id}: every orb channel has its scale; an all-zero channel is flagged (live play: no read dye)`);
  { const reads = S.calls.some((c) => c.fresh > 0); ok(S.chMax.dyeR.zero === !reads && (!S.chMax.dyeR.zero || C.zeroWhy(S, 'dyeR')) && (reads ? C.zeroWhy(S, 'dyeR') === null : true), `${s.id}: the read-colour lane is 0 exactly when the stream has no read events (${reads ? 'reads present, lane max ' + S.chMax.dyeR.hi.toPrecision(2) : 'no reads: labelled "' + C.zeroWhy(S, 'dyeR') + '"'})`); }
  const all = C.aggregates(S, S.lo, S.hi), none = C.aggregates(S, S.lo, S.lo + 1); ok(all.rated_covered >= 0 && all.rated_covered <= 1 && (!S.ratings || all.rated_windows > 0) && none.rated_windows <= 1, `${s.id}: rating coverage reported (${all.rated_windows} rated windows, ${(all.rated_covered * 100).toFixed(1)} % of the session)`);
  const ms = C.moments(S), kc = {}; for (const m of ms) kc[m.kind] = (kc[m.kind] || 0) + 1; ok(Object.values(kc).every((n) => n <= 4), `${s.id}: ranked moments hold at most 4 of any kind (${JSON.stringify(kc)})`);
  const big = C.exportWindow(S, S.lo, S.lo + 8000, { names: [{ t0: S.lo, t1: S.lo + 10, n: 'stuck' }] }); ok((S.hi - S.lo <= 7200 ? true : big.orb.samples.length === 0 && /7200/.test(big.orb.omitted)) && big.labels.length === 1 && big.labels[0].state === 'stuck', `${s.id}: a long export says why the orb samples are absent; labels ride along`);
  const nm = [{ t0: 10.04, t1: 55, n: 'stuck' }, { t0: 100, t1: 130.5, n: 'deep_write' }], h = C.parseHash(C.makeHash({ s: s.id, t: 12, z: 60, names: nm })); ok(h.names.length === 2 && h.names[1].n === 'deep_write' && Math.abs(h.names[0].t0 - 10) < 0.06 && !C.parseHash('#s=x&names=1-2:nope~3-1:stuck~a-b:stuck').names.length, `${s.id}: several named ranges round-trip through the link; junk is dropped`); }
{ const cc = Object.entries(C.STATE_COL).filter(([k]) => k !== 'split'); ok(cc.every(([k, bg]) => C.contrast(C.inkFor(bg), bg) >= 4.5), `state names: every band's ink has >= 4.5:1 contrast (${cc.map(([k, bg]) => k + ' ' + C.contrast(C.inkFor(bg), bg).toFixed(1)).join(', ')})`); }
{ const o = C.ORB.map((x) => x[2] + ' ' + x[1]).join(' '); ok(!/\brms\b|prefill|surface energy/i.test(o), 'orb lane labels are plain words (the jargon is in the i glosses)'); }
ok(diffStart >= 6, `interesting default differs from the session start in ${diffStart} of ${ix.sessions.length} sessions`);
// ---- c3 fixes
{ const PRODUCT = /claude|sonnet|opus|haiku|anthropic|blockgame/i;   // meridian tl3 #3: no company or product name on the page, in the picker, in a download or in a data string it shows
  for (const f of ['timeline.html', 'timeline.js', 'timeline-core.js', 'timeline-story.js', 'timeline.css']) { const t = fs.readFileSync(here + f, 'utf8').split('\n').map((l, i) => [l, i + 1]).filter(([l]) => PRODUCT.test(l.replace(/game_blockgame_(mind|play)/g, '')));   // the data's lane_class enums are mapped (LANE_PUBLIC) before they leave the page
    ok(!t.length, `${f}: no company / product name in its text${t.length ? ' (line ' + t[0][1] + ')' : ''}`); }
  const labels = ix.sessions.map((e) => C.sessionLabel(e).short).join(' | '); ok(!PRODUCT.test(labels), 'the session picker labels name no product');
  for (const s of ix.sessions) { const S = C.prep(JSON.parse(fs.readFileSync(D + s.id + '.json', 'utf8'))), o = C.exportWindow(S, S.lo, Math.min(S.hi, S.lo + 600), {}), txt = JSON.stringify(o);
    ok(!PRODUCT.test(txt), `${s.id}: an exported range names no product (lane_class "${o.lane_class}")`);
    // codex tl3 #3: one rule for a call's length on the lanes, the readout and the orb: read at t for 0.5 s, write from t + 0.3 for max(0.3, dur) s (dur missing = 0.5 s), as timeline-sim.mjs / replay.js give it
    if (S.size_unit !== 'tokens') continue;   // the play stream's decisions go through game-adapter.js, not planOf
    const SIM = await import('./timeline-sim.mjs'); const calls = S.calls.map((c) => ({ t: c.t * 1000, dur_ms: c.dur * 1000, prefill: c.fresh + c.cached, cached: c.cached, output: c.out })), plan = SIM.planOf(calls);
    let off = 0, n = 0; for (const c of S.calls) { const st = C.stim(c), w = plan.find((p) => p.k === 'W' && Math.abs(p.at - (c.t + 0.3)) < 1e-6 && c.out > 0); if (!w) continue; n++; if (Math.abs(w.dur - (st.w1 - st.w0)) > 1e-6) off++; }
    ok(off === 0 && n > 0, `${s.id}: all ${n} calls: the lane / readout length equals the orb model's write length (${S.calls.filter((c) => !(c.dur > 0)).length} zero-length ones included)`); }
  const S0 = C.prep(JSON.parse(fs.readFileSync(D + '2052fff1b8e8.json', 'utf8'))), rest = S0.orb.ff.rest.find((q) => q.t1 - q.t0 > 30);   // codex tl3 #4: range export keeps the orb values of coasted (rest) stretches
  if (rest) { const a = rest.t0 + 5, b = a + 10, o = C.exportWindow(S0, a, b, {}), n = o.orb.samples.length; ok(n >= 19 && o.orb.rest_ranges.length >= 1 && o.orb.samples.every((r) => r.length === 1 + C.ORB.length && r.slice(1).every((v) => v !== undefined)), `export of ${a.toFixed(0)}-${b.toFixed(0)} s (a rest stretch): ${n} orb samples at 2 Hz from the rest values, rest_ranges listed (it used to be 0)`); }
  ok(C.ORB.every(([k, , sub]) => /radii|puff|arbitrary|units|rad\/s|tokens|round|\(R\)|\(pu\)|\(au\)/.test(sub + ' ' + (C.ORB_UNIT[k] || '')) || k === 'ring'), 'rosetta tl3 #4: every orb lane states its unit (R / pu / au / rad/s / tokens) in its sublabel or gutter text');
  ok(['push', 'dyeR', 'dyeW', 'surfE', 'ring', 'swirl', 'ctx'].every((k) => C.ORB_UNIT[k]), 'every orb channel with a unit has a short gutter unit');
  const tl = fs.readFileSync(here + 'timeline.js', 'utf8'); ok(!/\/\/[^\n]*\bmx\.fillRect\(/.test(tl) && !/\/\/[^\n]*\bstrokeRect\(/.test(tl.replace(/\/\/ never thinner[^\n]*\n/, '')), 'codex tl3 #6: no line comment swallows the overview box fillRect / strokeRect');
  ok(/mx\.fillRect\(a, 1, w, MINIH - 2\)/.test(tl) && /mx\.strokeRect\(a \+ 0\.75/.test(tl), 'the overview box is drawn (its own statements)'); }
// ---- design pass 12-03: a calm visual system. No type below 11 px in the CSS or the canvas code; every text colour of the CSS is >= 4.5:1 on the darkest panel it sits on.
{ const css = fs.readFileSync(here + 'timeline.css', 'utf8'), js = fs.readFileSync(here + 'timeline.js', 'utf8'), small = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => +m[1]).filter((n) => n < 11);
  ok(!small.length, 'timeline.css: no font-size under 11 px' + (small.length ? ' (' + small.join(',') + ')' : ''));
  const jsSmall = [...js.matchAll(/(?:font = |fitText\([^)]*?, )[`'][^`']*?(\d+(?:\.\d+)?)px/g)].map((m) => +m[1]).filter((n) => n < 11); ok(!jsSmall.length, 'timeline.js: no canvas text under 11 px' + (jsSmall.length ? ' (' + jsSmall.join(',') + ')' : ''));
  const v = {}; for (const m of css.matchAll(/--(\w+):\s*(#[0-9a-f]{6})/gi)) v[m[1]] = m[2];
  for (const [fg, bg] of [['text', 'panel'], ['dim', 'panel'], ['dim', 'panel2'], ['dim', 'bg'], ['acc', 'panel'], ['ok', 'panel'], ['err', 'bg']]) ok(C.contrast(v[fg], v[bg]) >= 4.5, `--${fg} on --${bg} is ${C.contrast(v[fg], v[bg]).toFixed(1)}:1 (>= 4.5)`); }
console.log(bad ? `FAILED ${bad}` : `timeline ok (${ix.sessions.length} sessions)`); process.exit(bad ? 1 : 0);
