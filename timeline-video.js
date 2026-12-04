// lab11/timeline-video.js: the GAMEPLAY VIDEO beside the orb on the session timeline (sessions whose bundle has `video: { src, offset_s, w, h, fps }`).
// The video follows the PLAYHEAD exactly: video.currentTime = playhead - offset_s. Scrubbing seeks it at the next frame, play / pause / the speed buttons set play, pause and playbackRate.
// PURE logic first (no DOM, tested by timeline-video.test.mjs), then a small DOM binding used by timeline.js (attach on session load, follow() once per animation frame).
export const MAX_RATE = 16, MIN_RATE = 0.0625, STALL_MS = 300;
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
// playhead time -> video time (seconds), held inside [0, dur]
export const videoTime = (t, offset = 0, dur = Infinity) => clamp(t - offset, 0, Number.isFinite(dur) ? dur : Infinity);
// how far the video may stray before a hard seek: tight while paused (so every scrub lands on its frame), looser while playing (the orb paces the playhead; faster speeds drift more)
export const tolerance = (playing, speed) => (playing ? 0.3 + 0.05 * speed : 0.03);
// One decision per animation frame. In: playhead t, play.on, speed, whether the playhead MOVED lately (the orb may hold it while it rebuilds its state), offset, the video's current time and duration.
// Out: the target video time, whether to seek, whether the video should be playing, the playbackRate.
// pace = the playhead's MEASURED rate (s of playhead per s of wall time, null if unknown): the orb paces the playhead and a slow machine cannot hold 4x or 16x, so the video runs at the
// rate the playhead really runs at (snapped to the asked speed when within 8 %), never the asked one when they differ.
export const paceRate = (speed, pace) => (pace == null || !(pace > 0) || Math.abs(pace / speed - 1) < 0.08 ? speed : pace);
// a gentle correction while playing: ahead of the playhead -> run a little slower, behind -> a little faster (at most 15 %), so most drift is absorbed without a seek
export const trimRate = (rate, skew) => rate * (1 - clamp(skew * 0.6, -0.15, 0.15));
export function followPlan({ t, on, speed = 1, moved = true, offset = 0, cur = 0, dur = Infinity, pace = null }) {
  const target = videoTime(t, offset, dur), inside = t - offset >= 0 && target < dur - 0.05, playing = !!on && !!moved && inside, rate = clamp(paceRate(speed || 1, pace), MIN_RATE, MAX_RATE);
  const skew = cur - target; return { target, skew, seek: Math.abs(skew) > tolerance(playing, rate), play: playing, rate };
}
// the readout under the video: the worst skew seen over the last second (a rolling max), in plain words
export function readout({ skewMax, seeking = false, waiting = false, hold = false, missing = false }) {
  if (missing) return { ok: false, text: 'video not found' };
  if (seeking) return { ok: false, text: 'video seeking' };
  if (waiting) return { ok: false, text: 'video buffering' };
  if (hold) return { ok: true, text: 'video waits for the orb' };
  const q = Math.max(0.1, Math.ceil(skewMax * 10 - 1e-9) / 10);
  return skewMax > 0.5 ? { ok: false, text: `video off by ${q.toFixed(1)} s` } : { ok: true, text: `video synced ±${q.toFixed(1)} s` };
}
// ---------- DOM binding ----------
export function createVideo(doc = document) {
  const $ = (id) => doc.getElementById(id), box = $('vidwrap'), pane = $('vidpane'), v = $('vid'), note = $('vidnote'), body = doc.body;
  let on = false, offset = 0, dur = Infinity, lastT = null, lastMove = 0, hist = [], paceS = [], seeking = false, missing = false, src = null;
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.addEventListener('seeking', () => { seeking = true; }); v.addEventListener('seeked', () => { seeking = false; });
  v.addEventListener('loadedmetadata', () => { dur = v.duration; }); v.addEventListener('error', () => { missing = true; paint(); });
  const paint = () => { const now = performance.now(); hist = hist.filter((h) => now - h[0] < 1000); const r = readout({ skewMax: Math.max(0, ...hist.map((h) => h[1])), seeking, waiting: !seeking && v.readyState < 2 && !missing, missing, hold: !!state.hold });
    note.innerHTML = '<i></i>' + r.text + (missing ? '' : ` · at ${fmt(v.currentTime)}`); note.className = r.ok ? 'ok' : 'off'; };
  const fmt = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0'); };
  const state = { hold: false };
  return {
    // a session loaded: show the video panel when the bundle has one
    attach(S) { on = !!(S && S.video); box.hidden = !on; pane.hidden = !on; body.classList.toggle('novideo', !on); lastT = null; hist = [];
      if (!on) { if (src) { v.pause(); v.removeAttribute('src'); v.load(); src = null; } return; }
      offset = +S.video.offset_s || 0; dur = Infinity; missing = false; box.style.aspectRatio = `${S.video.w || 16} / ${S.video.h || 9}`;
      if (src !== S.video.src) { src = S.video.src; v.src = src; } },
    // once per animation frame: steer the video to the playhead { t, on, speed }
    follow(p) { if (!on) return; const now = performance.now(); if (lastT === null || Math.abs(p.t - lastT) > 1e-6) { lastMove = now; } lastT = p.t;
      paceS.push([now, p.t, p.speed, p.on]); paceS = paceS.filter((q) => now - q[0] < 1500 && q[2] === p.speed && q[3] === p.on);   // the playhead's real rate over the last 1.5 s of this speed
      const q0 = paceS[0], pace = q0 && now - q0[0] > 700 && now - lastMove < STALL_MS ? (p.t - q0[1]) / ((now - q0[0]) / 1000) : null;
      const d = followPlan({ t: p.t, on: p.on, speed: p.speed, moved: now - lastMove < STALL_MS || !p.on, offset, cur: v.currentTime, dur, pace }); if (d.play && !d.seek) d.rate = clamp(trimRate(d.rate, d.skew), MIN_RATE, MAX_RATE); state.hold = p.on && !d.play && p.t - offset >= 0 && d.target < dur - 0.05;
      if (v.playbackRate !== d.rate) v.playbackRate = d.rate;
      if (d.seek) { try { v.currentTime = d.target; hist = []; } catch (e) { /* metadata not loaded yet: the next frame retries */ } }   // a seek resets the skew history: the old skew is what the seek just fixed
      if (d.play && v.paused) v.play().catch(() => {}); else if (!d.play && !v.paused) v.pause();
      if (!seeking && !d.seek) hist.push([now, Math.abs(d.skew)]); paint(); },
    get el() { return v; },
  };
}
