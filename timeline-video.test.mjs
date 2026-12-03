// node lab11/timeline-video.test.mjs : the video sync math (playhead -> video time, speed, pause, seeks)
import assert from 'assert'; import { paceRate, trimRate, videoTime, followPlan, tolerance, readout, MAX_RATE, MIN_RATE } from './timeline-video.js';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }, eq = (a, b, m) => { assert.strictEqual(a, b, m); n++; }, near = (a, b, e, m) => { assert.ok(Math.abs(a - b) <= e, `${m}: ${a} vs ${b}`); n++; };
// playhead -> video time
eq(videoTime(100, 0, 1700), 100, 'identity'); eq(videoTime(100, 20, 1700), 80, 'offset'); eq(videoTime(5, 20, 1700), 0, 'before the video starts holds at 0'); eq(videoTime(1800, 0, 1700), 1700, 'after the end holds at the duration'); eq(videoTime(12.34, 0), 12.34, 'unknown duration');
// paused: any scrub beyond 0.03 s seeks; an exact landing does not
let p = followPlan({ t: 600, on: false, cur: 10, dur: 1700 }); eq(p.seek, true, 'scrub seeks'); eq(p.target, 600, 'target'); eq(p.play, false, 'paused video is paused');
p = followPlan({ t: 600, on: false, cur: 600.01, dur: 1700 }); eq(p.seek, false, 'already there'); p = followPlan({ t: 600, on: false, cur: 600.05, dur: 1700 }); eq(p.seek, true, 'paused tolerance is tight');
// playing: plays, rate = speed, a small drift is left alone, a big one seeks
for (const s of [0.5, 1, 4, 16]) { p = followPlan({ t: 50, on: true, speed: s, cur: 50.1, dur: 1700 }); eq(p.play, true, 'plays at ' + s); eq(p.rate, s, 'rate ' + s); eq(p.seek, false, 'small drift ok at ' + s); }
p = followPlan({ t: 50, on: true, speed: 1, cur: 49.0, dur: 1700 }); eq(p.seek, true, 'drift over 0.35 s seeks'); near(p.skew, -1.0, 1e-9, 'skew');
eq(tolerance(true, 1) > tolerance(false, 1), true, 'playing is looser'); eq(tolerance(true, 16) > tolerance(true, 1), true, 'faster is looser');
// the orb holds the playhead (it has not moved): the video pauses instead of running ahead
p = followPlan({ t: 50, on: true, moved: false, cur: 50, dur: 1700 }); eq(p.play, false, 'held playhead pauses the video');
// before the start / at the end the video does not play
p = followPlan({ t: 5, on: true, offset: 20, cur: 0, dur: 1700 }); eq(p.play, false, 'before the video'); eq(p.target, 0, 'held at 0'); p = followPlan({ t: 1699.99, on: true, cur: 1699.9, dur: 1700 }); eq(p.play, false, 'at the end');
// rate clamps to what browsers allow
eq(followPlan({ t: 1, on: true, speed: 64 }).rate, MAX_RATE, 'max'); eq(followPlan({ t: 1, on: true, speed: 0.001 }).rate, MIN_RATE, 'min');
// the readout
eq(readout({ skewMax: 0 }).text, 'video synced ±0.1 s', 'floor of 0.1'); eq(readout({ skewMax: 0.14 }).text, 'video synced ±0.2 s', 'rounds up'); eq(readout({ skewMax: 0.8 }).ok, false, 'off'); eq(readout({ skewMax: 0, seeking: true }).text, 'video seeking', 'seeking'); eq(readout({ missing: true }).ok, false, 'missing');
// a slow machine: the playhead really runs at 2.5x when 4x was asked -> the video runs at 2.5x; within 8 % it snaps to the asked speed
eq(paceRate(4, 2.5), 2.5, 'pace wins when the playhead is slower'); eq(paceRate(4, 3.8), 4, 'snaps to the asked speed'); eq(paceRate(1, null), 1, 'no pace'); eq(followPlan({ t: 9, on: true, speed: 4, pace: 2.5, cur: 9 }).rate, 2.5, 'plan uses the pace');
eq(trimRate(1, 0), 1, 'no skew, no trim'); ok(trimRate(1, 0.2) < 1 && trimRate(1, -0.2) > 1, 'ahead slows, behind speeds up'); near(trimRate(1, 5), 0.85, 1e-9, 'trim capped at 15 %');
console.log('timeline-video tests passed:', n);
