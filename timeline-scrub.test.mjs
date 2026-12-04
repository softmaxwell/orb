// node lab11/timeline-scrub.test.mjs : the scrub (drag) mode state machine (timeline-core.js createScrubber / scrubStatus, timeline-ff.js pickCkIdx).
// drag -> nearest-checkpoint restores (no stepping), release (or a 250 ms rest) -> ONE exact seek, then live. Driven like timeline.js's tick: move() on drag moves, frame() once per animation frame.
import * as F from './timeline-ff.js'; import * as C from './timeline-core.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; if (!c || process.env.V) console.log(c ? 'ok  ' : 'FAIL', m); };
const cks = [0, 4.1, 8.3, 12.0, 30.0, 90.5];
// a fake orb: 'snap' restores the checkpoint at or before t (no steps); 'exact' restores and steps (counted)
const orb = () => { const o = { t: null, ck: null, steps: 0, restores: 0, log: [] };
  o.do = (a) => { const k = Math.max(0, F.pickCkIdx(cks, a.t)); if (a.kind === 'snap') { o.ck = cks[k]; o.t = cks[k]; o.restores++; o.log.push('snap'); } else { o.ck = cks[k]; o.steps += Math.ceil((a.t - cks[k]) * 60); o.t = a.t; o.log.push('exact'); } }; return o; };
{ // a drag across 60 s forward: every frame with a new playhead restores, no stepping; a stationary frame sends nothing
  const sc = C.createScrubber(), o = orb(); let now = 1000, sent = 0;
  for (let i = 0; i < 60; i++) { sc.move(i, now); const a = sc.frame(now); if (a) { sent++; ok(a.kind === 'snap', `drag move ${i}: snap`); o.do(a); } now += 16; }
  ok(sent === 60 && o.steps === 0, `60 moves in 60 frames -> 60 restores, ${o.steps} steps`);
  ok(sc.frame(now) === null && sc.dragging, 'a frame with no new move sends nothing while the drag rests < 250 ms');
  ok(o.ck === cks[F.pickCkIdx(cks, 59)] && o.t <= 59, 'the shown state is the nearest checkpoint at or before the playhead');
  const r = sc.release(); ok(r && r.kind === 'exact' && r.t === 59 && !sc.dragging, 'release -> one exact seek at the playhead'); o.do(r); ok(o.steps > 0 && o.t === 59, 'the exact seek steps from the checkpoint to the playhead');
  ok(sc.release() === null && sc.frame(now) === null, 'after release nothing more is sent (live from there)'); }
{ // several moves inside one frame are coalesced: only the latest playhead is sent (skipping the intermediate positions)
  const sc = C.createScrubber(); for (let i = 0; i < 25; i++) sc.move(i * 0.5, 100); const a = sc.frame(104); ok(a && a.kind === 'snap' && a.t === 12, 'coalesced to the latest position'); ok(sc.frame(105) === null, 'no repeat'); }
{ // backward drag works the same way
  const sc = C.createScrubber(), o = orb(); let now = 0; for (let t = 60; t >= 0; t -= 3) { sc.move(t, now); const a = sc.frame(now); if (a) o.do(a); now += 16; ok(o.steps === 0 && o.t <= t, `backward ${t}: restored at ${o.t}`); } }
{ // a drag that rests 250 ms ends with the exact seek by itself
  const sc = C.createScrubber(); sc.move(20, 0); ok(sc.frame(0).kind === 'snap', 'first frame snaps'); ok(sc.frame(200) === null && sc.dragging, 'still dragging at 200 ms'); const a = sc.frame(251); ok(a && a.kind === 'exact' && a.t === 20 && !sc.dragging, 'rest 250 ms -> exact'); ok(sc.frame(300) === null, 'then idle'); }
{ // a move after a rest starts a new drag
  const sc = C.createScrubber(); sc.move(5, 0); sc.frame(0); sc.frame(300); sc.move(7, 400); ok(sc.dragging && sc.frame(400).t === 7, 'a new drag after the rest'); }
{ // the same position again is not re-sent
  const sc = C.createScrubber(); sc.move(5, 0); sc.frame(0); sc.move(5, 10); ok(sc.frame(10) === null, 'unchanged playhead: nothing to restore'); }
{ ok(/scrubbing: orb at the nearest saved moment \(Δ 2\.0 s behind/.test(C.scrubStatus(14.0, 12.0)), 'status: honest about the offset'); ok(/sparse/.test(C.scrubStatus(40, 30)), 'status: names a gap above 5 s'); ok(!/sparse/.test(C.scrubStatus(14, 12)), 'status: no sparse note for a small gap'); ok(!/waiting/i.test(C.scrubStatus(14, 12) + C.scrubStatus(1, null)), 'status: never "waiting for the playhead"'); }
console.log(bad ? `FAILED ${bad}` : 'timeline-scrub ok'); process.exit(bad ? 1 : 0);
