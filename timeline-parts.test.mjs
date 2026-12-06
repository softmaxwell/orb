// node lab11/timeline-parts.test.mjs: the by-part narration and the droplets are backed by real events
import fs from 'node:fs'; import * as C from './timeline-core.js'; import * as P from './timeline-parts.js'; import * as T from './timeline-story.js';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const load = (id) => C.prep(JSON.parse(fs.readFileSync(new URL(`./timeline-data/${id}.json`, import.meta.url))));
if (!fs.existsSync(new URL('./timeline-data/footage-farm3.json', import.meta.url))) { console.log('timeline-parts: farm sessions held back in this copy (owner D-ORB-1204c); skipped'); process.exit(0); }
const S = load('footage-farm3'), PD = P.loadParts(JSON.parse(fs.readFileSync(new URL('./parts-data/footage-farm3.json', import.meta.url))));
ok(PD && PD.body.length > 100 && PD.router.length > 50, 'parts rows load');
let nBody = 0, nBodyBad = 0, nAll = 0, nQuietWhileActive = 0, nWord = 0, nFast = 0, nFastBad = 0, nRt = 0, nRtBad = 0, nMind = 0, nMindBad = 0, nNone = 0;
const calls = S.calls, A = S.actions;
const live = (c, t) => t >= c.t && t < c.t + Math.max(0.3, +c.dur || 0);
for (let t = 0; t < S.hi; t += 0.5) {
  const p = P.partsAt(S, PD, t); nAll++;
  if (/quiet/.test(p.text) && (p.body.on || (p.fast && p.fast.on) || (p.router && p.router.on))) { if (!/Mind: quiet$/.test(p.text)) nQuietWhileActive++; }
  if (p.body.on) { nBody++; const real = A.some((e) => e.kind !== 'think' && t >= e.t && t <= e.t + Math.max(e.dur, P.HOLD.body)) || PD.body.some((x) => x <= t && t - x <= P.HOLD.body); if (!real) nBodyBad++; }
  if (p.fast && p.fast.on) { nFast++; if (!(calls.some((c) => c.tier === 'fast' && live(c, t)) || PD.fast.some((x, i) => x <= t && (t - x <= P.HOLD.fast || t <= PD.fastEnd[i])))) nFastBad++; }
  if (p.router && p.router.on) { nRt++; if (!PD.router.some((x) => x <= t && t - x <= P.HOLD.router)) nRtBad++; }
  if (p.mind.on) { nMind++; if (!calls.some((c) => c.tier !== 'fast' && live(c, t))) nMindBad++; } else if (calls.some((c) => c.tier !== 'fast' && live(c, t))) nMindBad++;
  if (!p.active.length) { nNone++; if (/active|acting|thinking/.test(p.text)) nQuietWhileActive++; }
  if (!/^(Body|Fast brain|Factory|Mind|Nothing)/.test(p.text)) nWord++;
}
ok(nBody > 50 && nBodyBad === 0, `body is named only on a real action or body row (${nBody} of ${nAll} samples)`);
ok(nFast > 5 && nFastBad === 0, `fast brain only on a fast call or reflex row (${nFast})`);
ok(nRt > 20 && nRtBad === 0, `factory only on a router row (${nRt})`);
ok(nMind > 5 && nMindBad === 0, `mind is active exactly while a deep call runs (${nMind})`);
ok(nQuietWhileActive === 0, 'never "quiet" while body, fast brain or factory is active (mind quiet is one line at the end)');
ok(nWord === 0, 'every line starts with a part name');
// the owner's three moments
const find = (f) => { for (let t = 20; t < S.hi; t += 0.5) if (f(P.partsAt(S, PD, t), t)) return t; return null; };
const tAct = find((p) => p.body.on && p.fast && p.fast.on && !p.mind.on), tRt = find((p) => p.router && p.router.on && p.body.on), tDeep = find((p) => p.mind.on && /long think/.test(p.mind.text));
ok(tAct != null && tRt != null && tDeep != null, `three active moments exist in farm3 (acting ${tAct}, factory ${tRt}, deep think ${tDeep})`);
console.log(' acting :', P.partsAt(S, PD, tAct).text, '\n factory:', P.partsAt(S, PD, tRt).text, '\n think  :', P.partsAt(S, PD, tDeep).text);
// droplets: one per real world action result, nothing else
{ let n = 0, back = 0; const world = A.filter((e) => ['mining', 'building', 'crafting', 'combat'].includes(e.kind)); for (let t = 0; t < S.hi; t += 0.25) { const d = P.dropletsBetween(S, t, t + 0.25); n += d.length; for (const x of d) if (!world.some((e) => Math.abs(e.t + Math.min(e.dur, 1.5) - x.t) < 1e-6)) back++; }
  ok(n === world.length && back === 0, `a droplet per world action result (${n} = ${world.length}), none without one`);
  ok(P.dropletsBetween(S, 0, 100).length === 0, 'a jump (a long interval) is not a droplet'); }
ok(P.partsAt(S, null, 100).lines.every((l) => l.part === 'body' || l.part === 'mind' || l.part === 'fast'), 'without parts-data the factory is not claimed');
for (const [id, beats] of Object.entries(T.STORY || {})) for (const st of beats) for (const b of st.beats) ok(!/orb is quiet|orb is calm/i.test(b.o), `${id}: no beat calls the orb quiet or calm`);
// the Right-now card: one part per line, and the VIDEO line comes from the real action at the playhead
{ let n = 0, bad1 = 0, none = 0, bad2 = 0, act = 0, call = 0, pause = 0; const inAct = (e, t) => e.kind !== 'think' && t >= e.t && t <= e.t + Math.max(e.dur || 0, P.HOLD.body), liveC = (c, t) => t >= c.t && t < c.t + Math.max(0.3, +c.dur || 0);
  for (let t = 0; t < S.hi; t += 0.5) { const v = P.videoLineAt(S, t), p = P.partsAt(S, PD, t), e = v.event; n++;
    const running = A.some((x) => inAct(x, t));
    if (running) { act++; if (!e || !A.includes(e) || !inAct(e, t)) bad1++; if (e && e.what === 'till' && v.text !== 'Tilling the soil') bad1++; if (e && e.what === 'plant_wheat' && v.text !== 'Planting wheat') bad1++; }
    else if (/^(Thinking|Choosing)/.test(v.text)) { call++; if (!e || !S.calls.includes(e) || !liveC(e, t)) bad1++; }
    else if (/^Pausing after: /.test(v.text)) { pause++; if (!e || !A.includes(e) || t - (e.t + e.dur) > P.PAUSE_S) bad1++; }
    else { none++; if (e || S.calls.some((c) => liveC(c, t)) || A.some((x) => x.kind !== 'think' && t - (x.t + x.dur) <= P.PAUSE_S && t >= x.t)) bad1++; }
    if (!p.rows.every((r) => /^(Body|Fast brain|Factory|Mind|Nothing)/.test(r)) || p.rows.some((r) => r.includes(' · '))) bad2++; }
  ok(n > 100 && bad1 === 0, `the VIDEO line is always backed by a real event at the playhead (${act} action, ${call} model call, ${pause} pause-after-action, ${none} waiting, of ${n})`);
  ok(bad2 === 0, 'every Right-now part is its own line (no run-on)');
  const seen = new Set(); for (let t = 0; t < S.hi; t += 0.5) seen.add(P.videoLineAt(S, t).text);
  ok(['Tilling the soil', 'Planting wheat'].every((w) => seen.has(w)), 'farm3 shows Tilling the soil and Planting wheat from its real actions: ' + [...seen].join(' / '));
  ok(A.some((e) => e.what === 'till' && P.videoLineAt(S, e.t + 0.001).event === e) && A.some((e) => e.what === 'plant_wheat' && P.videoLineAt(S, e.t + 0.001).event === e), 'at a till action the line says tilling, at a till_sow it says planting wheat'); }
// key moments: from the real milestone events of each farm session, plain labels, at most 6, spread over the session
for (const id of ['footage-farm1', 'footage-farm2', 'footage-farm3']) { const F = load(id), km = T.keyMoments(F, C.moments(F));
  ok(F.milestones && F.milestones.length >= 3, `${id}: the trace carries real milestones (${F.milestones && F.milestones.length})`);
  ok(km.length >= 3 && km.length <= 6 && km.every((m) => m.kind === 'milestone' && m.names.every((nm) => F.milestones.some((x) => x.name === nm && Math.abs(x.t - m.t0) < 10)) && m.caption === m.names.map((nm) => T.MILESTONE_LABEL[nm]).join(' + ')), `${id}: every key moment label comes from a real milestone event: ${km.map((m) => m.caption).join(' | ')}`);
  ok(!km.some((m) => /mines and builds/i.test(m.caption)), `${id}: no generic "mines and builds" moment`);
  ok(km.every((m, i) => i === 0 || m.t > km[i - 1].t), `${id}: chronological`); }
{ const F = load('footage-farm3'), km = T.keyMoments(F, C.moments(F)); ok(km.length === 5 && km[0].t0 < 100 && km.at(-1).t0 > 1400, 'farm3: 5 chips (the tilled and water events merge) spread from the goal to the harvest'); }
// the milestones in the served bundles match the recorded trace, when the footage is on this machine
for (const [id, d] of [['footage-farm1', 'farm1-20261204-1958'], ['footage-farm2', 'farm2-20261204-2029'], ['footage-farm3', 'farm3-20261204-2100']]) { const f = process.env.FOOTAGE_DIR ? `${process.env.FOOTAGE_DIR}/${d}/trace.jsonl` : ''; if (!f || !fs.existsSync(f)) { console.log('skip raw check ' + id); continue; }
  const raw = fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.includes('"milestone"')).map((l) => JSON.parse(l)).filter((e) => e.type === 'milestone'), F = load(id);
  ok(raw.length === F.milestones.length && raw.every((e) => F.milestones.some((m) => m.name === e.name && Math.abs(m.t - e.video_s) < 0.1)), `${id}: milestones equal the ${raw.length} recorded milestone events`); }
process.exit(bad ? 1 : 0);
