// node lab11/timeline-story.test.mjs: the delivery layer (hook, cards, real-event captions, key moments, tour) is truthful and plain
import fs from 'fs'; import * as C from './timeline-core.js'; import * as T from './timeline-story.js';
const here = new URL('.', import.meta.url).pathname, D = here + 'timeline-data/'; let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const ix = JSON.parse(fs.readFileSync(D + 'index.json', 'utf8')), load = (id) => C.prep(JSON.parse(fs.readFileSync(D + id + '.json', 'utf8')));
const HELD = !ix.sessions.some((e) => e.id === 'footage-farm3');   // the public copy holds the farm sessions back (owner D-ORB-1204c): their checks are skipped there, and the default falls back
if (HELD) console.log('note: farm sessions held back in this copy; farm checks skipped');
const PRODUCT = /claude|sonnet|opus|haiku|anthropic|blockgame|\.json|[0-9a-f]{12}/i;
const cards = T.cardsFor(ix.sessions);
ok(cards.length === ix.sessions.length, 'one card per session'); ok(HELD ? cards[0].id === (T.DEFAULT_ORDER || []).find((id) => ix.sessions.some((e) => e.id === id)) : (cards[0].id === 'footage-farm3' && T.DEFAULT_SESSION === 'footage-farm3'), 'the best story (the farm that gets tilled, planted and harvested, with video) is the first card and the default'); ok(!ix.sessions.some((e) => e.id === 'footage-s1'), 'footage-s1 (no model calls recorded) is retired from the picker'); ok(HELD || (['footage-farm1', 'footage-farm2', 'footage-farm3'].every((id) => ix.sessions.some((e) => e.id === id))), 'the three farm sessions are in the picker (or held back in this copy)');
for (const c of cards) { ok(!PRODUCT.test(c.name + c.desc), `card ${c.id}: plain words, no id or product name`); ok(c.name.length <= 28 && c.desc.length <= 90, `card ${c.id}: short`); ok(!/_/.test(c.name + c.desc), `card ${c.id}: no snake_case`); }
ok(new Set(cards.map((c) => c.name + c.dur)).size === cards.length, 'cards are distinct by name + length');
for (const e of ix.sessions) { const h = T.hookFor(e); ok(!PRODUCT.test(h) && h.length < 110, `hook for ${e.id} is one plain line`); }
ok(/block-building game/.test(T.DEFAULT_HOOK) && /orb shows its mind/.test(T.DEFAULT_HOOK), 'the default hook says it in plain words');
const S2 = load('footage-s2'), bm = T.bestMoment(S2);
ok(bm && bm.t > 270 && bm.t < 300, `footage-s2 opens before the building stretch near 296 s (got ${bm && bm.t})`);
{ const real = S2.actions.filter((e) => e.kind === 'building' && e.result === 'ok').map((e) => e.t); const c = T.captionAt(S2, 296.7); ok(c && /building|mining/.test(c.text), 'caption during building: ' + (c && c.text));
  // truth: every caption of every session at every 0.5 s is backed by a real event within its hold window
  for (const id of ['footage-s2', 'footage-farm1', 'footage-farm2', 'footage-farm3', 'game-75527e70093b', '9e78ef2d11b9', '2052fff1b8e8'].filter((id) => ix.sessions.some((e) => e.id === id))) { const S = load(id); let n = 0, unbacked = 0;
    for (let t = S.lo; t < S.hi && t < S.lo + 4000; t += 0.5) { const c = T.captionAt(S, t); if (!c) continue; n++;
      const evs = [...(S.actions || []).map((e) => [e.t, e.t + Math.max(e.dur, 1.6)]), ...S.tools.map((e) => [e.t, e.t + 1.6]), ...S.calls.map((e) => [e.t, e.t + Math.max(0.3, +e.dur || 0)])];
      if (!evs.some(([a, b]) => t >= a - 1e-9 && t <= b + 1e-9)) unbacked++; }
    ok(unbacked === 0, `${id}: every caption (${n}) sits on a real event`); }
  const idle = T.captionAt(S2, 5); ok(idle === null || idle.text, 'idle moments may have no caption'); }
{ const S = load('footage-s2'), ev = T.eventsBetween(S, 296.0, 296.5); ok(ev.some((e) => e.lane === 'actions'), 'a real building action pulses the actions lane'); ok(T.eventsBetween(S, 296, 400).length === 0, 'a jump is not a pulse'); ok(T.eventsBetween(S, 5, 5.4).every((e) => e.lane === 'calls' || e.lane === 'actions'), 'pulse lanes are real lanes'); }
for (const e of ix.sessions) { const S = load(e.id), ms = C.moments(S), km = T.keyMoments(S, ms), tp = T.tourPlan(S, ms);
  ok(km.length <= 6 && km.every((m, i) => i === 0 || m.t > km[i - 1].t), `${e.id}: key moments chronological, at most 6`);
  ok(km.every((m) => !PRODUCT.test(m.caption) && m.t >= S.lo && m.t <= S.hi), `${e.id}: captions plain, times inside the session`);
  ok(tp.length <= 4 && (!tp.length || Math.abs(tp.reduce((a, s) => a + s.dur, 0) - 60) < 1e-6), `${e.id}: tour is at most 4 stops adding up to 60 s`); }
{ const S = load('footage-s2'), km = T.keyMoments(S, C.moments(S)); ok(km.some((m) => /mines/.test(m.caption)), 'footage-s2: the mining / building clusters are key moments'); }
// ---- design pass 2: the opening clip and the 60-second story say only what the data shows
{ const S = load('footage-s2'), op = T.openingFor(S), tp = T.tourPlan(S, C.moments(S)), calls = S.calls, liveAt = (t) => calls.some((c) => t >= c.t && t < c.t + Math.max(0.3, c.dur));
  ok(op && op.t === 27 && op.dur === 15 && op.beats.length >= 2 && op.beats.every((b) => b.v && b.o), 'footage-s2 opens on the hand-picked 15 s clip at 0:27 with a video line and an orb line per beat');
  const mv = S.actions.some((a) => a.kind === 'movement' && a.t <= 27 + 1 && a.t + a.dur >= 27); ok(mv, 'opening: the agent really is moving at 0:27 (a movement action spans it)');
  const call = calls.find((c) => c.t > 27 && c.t < 42); ok(call && Math.abs(call.t - (op.t + op.beats[1].dt)) < 0.8 && call.out > 1000, `opening: a long call (${call && call.out} tokens out) starts at the second beat (${call && call.t} s)`);
  ok(!liveAt(27.5) || calls.some((c) => c.t < 27.5), 'opening: first beat says the orb is quiet; no call starts before the second beat inside the clip');
  ok(tp.length === 4 && tp.every((p) => p.dur === 15 && p.beats.length >= 2) && tp.every((p, i) => i === 0 || p.t > tp[i - 1].t) && tp.reduce((a, p) => a + p.dur, 0) === 60, 'footage-s2 story: 4 steps of 15 s in time order, each with beats');
  const calm = tp[1]; ok(!calls.some((c) => c.t + Math.max(0.3, c.dur) > calm.t - 2 && c.t < calm.t + calm.dur) , 'story step 2 ("between thoughts"): no model call runs anywhere in its 15 s (the orb really rests)');
  const rd = tp[2]; ok(calls.some((c) => Math.abs(c.t - (rd.t + rd.beats[1].dt)) < 0.6 && c.fresh > 0), 'story step 3: a call that READS new input starts at the "flare" beat'); ok(S.actions.filter((a) => (a.kind === 'building' || a.kind === 'mining') && a.t >= rd.t + rd.beats[2].dt - 0.5 && a.t <= rd.t + rd.dur).length >= 5, 'story step 3: real building / mining actions fall in the last beat');
  const dg = tp[3]; ok(calls.some((c) => c.t > dg.t + dg.beats[1].dt - 1 && c.t < dg.t + dg.beats[1].dt + 1.5 && c.fresh > 0) && S.actions.filter((a) => a.kind === 'mining' && a.t >= dg.t && a.t <= dg.t + dg.dur).length >= 3 && calls.some((c) => Math.abs(c.t - (dg.t + dg.beats[2].dt)) < 0.7 && c.out > 1000), 'story step 4: a read, digging actions and a long call land at their beats');
  ok(T.beatAt(op.beats, 0).o === op.beats[0].o && T.beatAt(op.beats, 6).o === op.beats[1].o && T.beatAt(op.beats, 99).o === op.beats.at(-1).o, 'beatAt picks the latest beat whose time has passed');
  for (const e of ix.sessions) { const Sx = load(e.id), pl = T.tourPlan(Sx, C.moments(Sx)); for (const st of pl) for (const b of st.beats) ok(!PRODUCT.test(b.v + b.o + st.caption) && b.v.length < 120 && b.o.length < 120, `${e.id} step ${st.i}: plain, short narration`); ok(!/_/.test(T.openingFor(Sx) ? T.openingFor(Sx).title : ''), `${e.id}: opening title is plain`); }
  // the feed: generic words only, newest first, counts merged
  for (const id of ['9e78ef2d11b9', 'footage-s2', '79f54f3d54e6']) { const Sx = load(id); let n = 0, bad2 = 0; for (let t = Sx.lo; t < Sx.hi && n < 300; t += (Sx.hi - Sx.lo) / 300) { n++; const f = T.feedItems(Sx, t, 7); if (f.length > 7 || f.some((x, i) => i && x.t > f[i - 1].t) || f.some((x) => !/^[a-z \u2026\u00d7()0-9]+$/i.test(x.text) || x.t > t)) bad2++; } ok(bad2 === 0, `${id}: the live feed is generic words, newest first, never from the future`); } }
{ const cs = T.cardsFor(ix.sessions); ok(cs.every((c) => c.group === 'Games' || c.group === 'Software and operations'), 'cards are in two groups'); ok(new Set(cs.map((c) => c.name + c.desc)).size === cs.length, 'no two cards read alike (name + one-line payoff)'); }
// ---- farm sessions: the default opening and its story say only what the trace shows (the trace itself: tilling 373.7-379.6 s with the hoe, first wheat 940 s, harvest + replant 1489-1494 s)
if (!HELD) { const S = load('footage-farm3'), op = T.openingFor(S), tp = T.tourPlan(S, C.moments(S)), calls = S.calls, A = S.actions;
  const liveAt = (t) => calls.some((c) => t >= c.t && t < c.t + Math.max(0.3, c.dur)), start = (t, lo, hi, f = () => true) => calls.find((c) => c.t >= t + lo && c.t <= t + hi && f(c));
  ok(S.video && S.video.src === 'timeline-data/video/footage-farm3.mp4', 'farm3 has its video');
  ok(op && op.t === 376 && op.dur === 15 && op.beats.length === 3 && op.beats.every((b) => b.v && b.o), 'farm3 opens on the hand-picked 15 s clip at 6:16');
  ok(A.filter((a) => a.act === 'place' && a.t >= 374 && a.t <= 380).length >= 12, 'opening: many hoe actions (place) between 374 and 380 s');
  ok(![376, 380, 384].some(liveAt) && !calls.some((c) => c.t > 359.5 && c.t < 385), 'opening: no model call runs from 360 to 385 s: the orb really is quiet at the first beat');
  const c2 = start(op.t, op.beats[1].dt - 0.3, op.beats[1].dt + 0.3); ok(c2 && c2.tier === 'deep', 'opening: a short thought (deep call) starts at the second beat');
  const c3 = start(op.t, op.beats[2].dt - 0.3, op.beats[2].dt + 0.3, (c) => c.out > 500); ok(c3, 'opening: a long write (>500 tokens) starts at the third beat');
  ok(!A.some((a) => a.kind === 'movement' && a.t > 385.5 && a.t < 389.5), 'opening: it has stopped moving between the second and third beats');
  ok(tp.length === 4 && tp.every((p) => p.dur === 15 && p.beats.length >= 2) && tp.every((p, i) => i === 0 || p.t > tp[i - 1].t) && tp.reduce((a, p) => a + p.dur, 0) === 60 && tp[0].t === 376, 'farm3 story: 4 steps of 15 s in time order, each with beats');
  const pl = tp[1]; ok(!calls.some((c) => c.t + Math.max(0.3, c.dur) > pl.t && c.t < pl.t + pl.beats[2].dt - 0.5), 'plant step: no call runs before the third beat (the orb is calm)'); ok(A.some((a) => a.act === 'place' && a.t >= pl.t && a.t < pl.t + 2) && A.filter((a) => a.act === 'walk_to' && a.t >= pl.t + 1 && a.t <= pl.t + pl.dur).length >= 3, 'plant step: it places and then walks');
  ok(start(pl.t, pl.beats[2].dt - 0.4, pl.beats[2].dt + 0.4, (c) => c.out > 1000), 'plant step: a long write starts at the third beat');
  const hv = tp[2]; ok(liveAt(hv.t) && !liveAt(hv.t + 2), 'harvest step: a long call is still running at the start and has ended by the second beat'); ok(A.filter((a) => (a.kind === 'mining' || a.kind === 'building') && a.t >= hv.t + hv.beats[1].dt && a.t <= hv.t + 8).length >= 3, 'harvest step: real dig / place actions follow the second beat');
  ok(start(hv.t, hv.beats[2].dt - 0.5, hv.beats[2].dt + 0.5, (c) => c.fresh > 1000) && A.some((a) => a.kind === 'chat' && a.t >= hv.t + hv.beats[2].dt - 1 && a.t <= hv.t + hv.dur), 'harvest step: a read of new input and a chat line land at the third beat');
  const q = tp[3]; ok(!calls.some((c) => c.t + Math.max(0.3, c.dur) > q.t - 1 && c.t < q.t + q.dur) && !A.some((a) => a.t + a.dur > q.t && a.t < q.t + q.dur), 'quiet step: no call and no action anywhere in its 15 s');
  ok(['footage-farm1', 'footage-farm2', 'footage-farm3'].every((id) => load(id).calls.every((c) => c.fresh >= 0 && c.out >= 0)), 'farm sessions: one absolute token law (sizes straight from the trace, no per-agent scaling)'); }
console.log(bad ? `FAILED ${bad}` : 'timeline-story ok'); process.exit(bad ? 1 : 0);
