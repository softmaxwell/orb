// lab11/timeline-scrubvid.js: the ORB SCRUB VIDEO of the session timeline (timeline-data/video/orb-<id>.mp4 + orb-<id>.json, rendered on the GPU box by workbench/tools/orb-scrubvid.mjs).
// One frame of the real orb (the ?sync=1 embed, default look, deterministic fixed 1/60 s stepping) every `dt` trace seconds, encoded all-intra-ish (a keyframe every 2 frames) so a seek is instant.
// While the playhead is DRAGGED the <video> over the orb panel shows the frame at the playhead; on release the video stays until the live orb's exact seek reports synced, then it crossfades away.
// A session without a video (no meta, or the file fails) falls back to the nearest-checkpoint scrub mode. PURE logic first (tested by timeline-scrubvid.test.mjs), then the DOM binding used by timeline.js.
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
// meta = { dt, n, fps, w, h }: frame k (0-based) shows trace time k*dt, and sits at video time (k + 0.5) / fps (the middle of its frame slot, so a seek never lands on the boundary of its neighbour)
export const validMeta = (m) => !!m && m.dt > 0 && m.n > 0 && m.fps > 0;
export const frameIndex = (t, m) => clamp(Math.round(t / m.dt), 0, m.n - 1);
export const frameTime = (t, m) => frameIndex(t, m) * m.dt;                       // the trace time of the frame shown for playhead time t
export const videoTime = (t, m) => (frameIndex(t, m) + 0.5) / m.fps;               // the <video>.currentTime that shows it
// which picture the orb panel shows. dragging: the video frame when the video is usable, else the live orb (checkpoint scrub) | afterwards the video holds until the live orb is exactly synced, then it fades out
// -> { show: bool (the video overlay is visible), mode: 'video'|'checkpoint'|'live', snap: bool (send the checkpoint scrub to the orb) }
export function scrubView({ hasVideo, ready, dragging, orbSynced, shown }) {
  const usable = !!hasVideo && !!ready;
  if (dragging) return usable ? { show: true, mode: 'video', snap: false } : { show: false, mode: 'checkpoint', snap: true };
  if (usable && !orbSynced) return { show: true, mode: 'video', snap: false };   // not dragging but the live orb is not yet exactly at the playhead (first load, a jump, a re-sync): the rendered orb frame for the playhead stands in, so the panel is never visibly behind (pass 3)
  return { show: false, mode: 'live', snap: false };
}
// the status line while scrubbing with the video: honest about the step and the offset between the playhead and the frame shown
export function scrubVideoStatus(playT, m) {
  const ft = frameTime(playT, m), d = playT - ft;
  return `scrubbing: rendered orb at ${m.dt < 1 ? m.dt.toFixed(1) : String(+m.dt.toFixed(2))} s steps (frame at ${ft.toFixed(1)} s, ${d >= 0 ? '' : '+'}${Math.abs(d).toFixed(1)} s ${d >= 0 ? 'behind' : 'ahead of'} the playhead)`;
}
// ---------- DOM binding ----------
export function createScrubVideo(doc = document) {
  const wrap = doc.getElementById('orbwrap'); let v = null, meta = null, ready = false, shown = false, id = null, gen = 0;
  const ensure = () => { if (v) return v; v = doc.createElement('video'); v.id = 'orbvid'; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
    v.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;opacity:0;pointer-events:none;transition:opacity .2s ease';
    wrap.appendChild(v); v.addEventListener('error', () => { ready = false; meta = null; }); return v; };
  return {
    // a session loaded: fetch its meta; no meta (404 / bad json) = no video = the checkpoint scrub mode
    async attach(sessionId, base = 'timeline-data/video/') { id = sessionId; const my = ++gen; meta = null; ready = false; shown = false; if (v) { v.style.opacity = '0'; v.removeAttribute('src'); v.load(); }
      try { const r = await fetch(`${base}orb-${encodeURIComponent(sessionId)}.json`); if (!r.ok) return false; const m = await r.json(); if (my !== gen || !validMeta(m)) return false;
        const el = ensure(); meta = m; el.src = `${base}orb-${encodeURIComponent(sessionId)}.mp4`; el.addEventListener('loadeddata', () => { if (my === gen) ready = true; }, { once: true }); el.load(); return true; } catch (e) { return false; } },
    get meta() { return meta; }, get ready() { return ready && !!meta; }, get shown() { return shown; }, get el() { return v; },
    // once per frame / status refresh: { dragging, orbSynced, t } -> the scrubView; shows / hides the overlay and seeks the video
    update({ dragging, orbSynced, t }) { const a = scrubView({ hasVideo: !!meta, ready: ready && !!meta, dragging, orbSynced, shown });
      if (a.show) { const el = ensure(), vt = videoTime(t, meta); if (Math.abs(el.currentTime - vt) > 1e-4 && !(el.seeking && Math.abs((el._want ?? -1) - vt) < 1e-6)) { el._want = vt; try { el.currentTime = vt; } catch (e) { /* retried next frame */ } } }
      if (a.show !== shown) { shown = a.show; if (v) v.style.opacity = shown ? '1' : '0'; } return a; },
  };
}
