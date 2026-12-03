// lab11/feeds.js: the orb on REAL feeds. One panel per source (this session / a hub lane / the Play cogent / labelled demo), each = a WaveEngine (the chain, the surface table) + a dots orb (dots-orb.js) fed ONLY by that source's events.
// Event schema (tools/feed-common.mjs): { id, source, t_start (epoch s), dur_s, kind: read|write, tokens, label } plus ctx { tokens, read_share }. A new event (unseen id) is played when it arrives, with its real duration and size;
// events that arrive in the same poll keep their relative spacing (gaps > 15 s are compressed). The page is delayed by at most the poll interval: it never invents an event. Demo = the labelled fallback generator.
import { WaveEngine, axisOf, uOf } from './waves.js';
import { viewMat, project } from './view.js';
import { createGLOrb as createOldOrb, glSupport } from './dots-gpu.js';
import { createGLOrb as createFluidOrb } from './fluid-gpu.js';
const createGLOrb = (cv, o) => (new URLSearchParams(location.search).get('core') === 'old' ? createOldOrb : createFluidOrb)(cv, o);   // S22: the fluid core is the default; ?core=old keeps the kinematic dots for A/B
import { chainGeom } from './chain3d.js';
const q = new URLSearchParams(location.search), TEST = q.has('test'), REPLAY = +(q.get('replay') || 0), BASE = q.get('feedBase') || 'feeds/', LABELS = q.get('labels') === '1';   // S16f (proof c1, privacy): trace/feed labels (tool names, file names, prompts) are shown ONLY with ?labels=1; default off, never on the demo path
export const labelText = (on, x) => (on && x ? String(x) : '');
const D = await fetch('defaults.json').then((r) => r.json()).catch(() => ({}));
const SRC = { session: { name: 'session', title: 'This session', poll: 3000, stale: 25 }, hub: { name: 'hub', title: 'Hub lane', poll: 10000, stale: 150 }, play: { name: 'play', title: 'Play cogent', poll: 10000, stale: 180 }, demo: { name: 'demo', title: 'Demo (not live)', poll: 0, stale: 0 } };
const ORDER = ['session', 'hub', 'play', 'demo'], grid = document.getElementById('grid'), pick = document.getElementById('pick');
let sel = (q.get('src') || 'all');
const panels = {};
class Panel {
  constructor(key) {
    this.key = key; this.cfg = SRC[key]; this.el = document.createElement('div'); this.el.className = 'pn'; this.cv = document.createElement('canvas'); this.hd = document.createElement('div'); this.hd.className = 'hd'; this.ov = document.createElement('canvas'); this.ov.style.pointerEvents = 'none'; this.el.append(this.cv, this.ov, this.hd);
    this.E = new WaveEngine({ coreDepth: D.coreDepth, tMantle: D.tMantle, tCrust: D.tCrust, gCore: D.gCore, NR: D.NR || 60000, NW: D.NW || 40000, speed: D.wspeed || 1.1 }); this.seen = new Set(); this.queue = []; this.feed = null; this.err = ''; this.first = 1; this.lastEv = null; this.t = 0; this.ctxKey = '';
    this.orb = null; this.fed = 0; this.mount();
  }
  mount() { grid.appendChild(this.el); this.size(); this.orb = createGLOrb(this.cv, { feedCtx: this.key !== 'demo', ctxDots: 24000, maxDots: +(q.get('maxdots') || 300000) }); this.orb.set({ ...D, size: D.size || 2.6, camD: D.camD || 12, showSand: 1, gfGravity: D.gfGravity, gfFriend: D.gfFriend, gfEnemy: D.gfEnemy }); this.orb.setTraffic({ NR: this.key === 'demo' ? 30000 : 0, NW: this.key === 'demo' ? 18000 : 0 }, true); this.orb.reset(); this.hookDemo(); }
  size() { this.dpr = TEST ? 1 : Math.min(2, devicePixelRatio || 1); this.cv.width = Math.max(2, Math.round(this.el.clientWidth * this.dpr)); this.cv.height = Math.max(2, Math.round(this.el.clientHeight * this.dpr)); this.ov.width = this.cv.width; this.ov.height = this.cv.height; }
  hookDemo() { const E = this.E, push = E.push.bind(E); E.push = (k, t, tok, dur) => { const e = push(k, t, tok, dur); if (e && this.key === 'demo') this.orb.addCall(k, e.tok, e.dur * 1000); return e; }; }
  ingest(feed, nowS) {
    this.feed = feed; const ev = (feed.events || []).filter((e) => e.kind === 'read' || e.kind === 'write' || e.kind === 'think'); const fresh = [];
    for (const e of ev) if (!this.seen.has(e.id)) { this.seen.add(e.id); fresh.push(e); }
    if (this.first) { this.first = 0; const keep = fresh.filter((e) => REPLAY > 0 && e.t_start + e.dur_s > nowS - REPLAY); fresh.length = 0; fresh.push(...keep); }   // history is not replayed unless ?replay=<seconds>
    fresh.sort((a, b) => a.t_start - b.t_start); let t0 = fresh.length ? fresh[0].t_start : 0, at = 0, prev = t0;
    for (const e of fresh) { at += Math.min(15, Math.max(0, e.t_start - prev)); prev = e.t_start; this.queue.push({ at: this.t + at, e }   /* no +0.05 s guard: ingest runs from the poll callback BETWEEN frames, and tick() drains the queue (at <= t) at the start of the next frame, so a due event plays on the next frame (1 frame) and ordering is the queue's sort by t_start */); }
    const c = feed.ctx; if (c && c.tokens != null && this.orb) { const key = Math.round(c.tokens / 500); if (key !== this.ctxKey) { const rs = c.read_share ?? 0.7, tot = Math.min(2e6, c.tokens); this.E.p.NR = tot * rs; this.E.p.NW = tot * (1 - rs); const was = this.ctxKey === ''; this.ctxKey = key; was ? (this.orb.setTraffic({ NR: tot * rs, NW: tot * (1 - rs) }, true), this.orb.reset()) : this.orb.setContextTokens(tot * rs, tot * (1 - rs)); } }
  }
  status(nowMs) {
    if (this.key === 'demo') return ['demo', 'demo feed: generated, not a real agent'];
    if (!this.feed) return ['nc', this.err || 'no feed yet']; if (this.feed.status === 'not_connected') return ['nc', 'not connected'];
    const age = nowMs / 1000 - this.feed.generated; return age <= this.cfg.stale ? ['live', 'live, feed ' + age.toFixed(0) + ' s old'] : ['stale', 'stale, feed ' + (age > 120 ? (age / 60).toFixed(0) + ' min' : age.toFixed(0) + ' s') + ' old'];
  }
  tick(dt, nowMs) {
    this.t += dt; while (this.queue.length && this.queue[0].at <= this.t) { const { e } = this.queue.shift(); this.play(e); }
    const E = this.E; if (this.orb && this.orb.epiPush) E.p.epi = this.orb.epiPush.arm;   // ?epipush=1 (S29): the events scale this panel's arms (waves.js EPI)
    E.extOm = this.orb && this.orb.armOmegas ? this.orb.armOmegas() : null; if (this.key === 'demo') E.traffic(dt, 'steady', D.readRate || 3000, D.writeRate || 3000); E.advance(dt);
    const ax = axisOf(D.chainYaw ?? 23, D.chainPitch ?? 66), U = uOf(ax); E.layerFrac = this.orb.layerFrac ? this.orb.layerFrac() : null; E.layerTok = this.orb.layerTok ? this.orb.layerTok() : null; this.orb.setAxis(ax); this.pts = this.geom(ax); this.orb.setDriver(this.pts); this.orb.step(dt);
    const M = viewMat(D.tilt ?? -20, D.yaw ?? -2, D.roll ?? 0), Rpx = 0.40 * Math.min(this.el.clientWidth, this.el.clientHeight) * (D.zoom || 0.9) * 1.1; const g = this.orb.render({ M, Rpx, dpr: this.dpr }); this.draw(g, M, Rpx, ax, U);
    this.label(nowMs);
  }
  geom(ax) { this.basis = this.basis || {}; const ep = this.orb.epiPush; return chainGeom(this.E, this.orb.axis || ax, this.basis, { rest: 0.84, edgeAt: ep && !ep.norm ? undefined : this.orb.edgeAt, scale: this.orb.scale, ...(ep ? { reach: D.reach || 0.79, epi: { cap: ep.cap, gmax: ep.gmax, pole: ep.pole } } : null) }); }   // S16d (reviewer 3, F2): the dash page passes reach .79 (defaults.json); without it the pole sat on the edge and the real end arm on top of it: an idle tip OUTSIDE the skin (+.17 R at the initial pose), a permanent lobe under it, the surface never still   // one frame for the driver and the drawing: the chain turns about the swirl axis
  draw(g, M, Rpx, ax, U) {   // the chain (nucleus -> six nested arms), tinted read / write, through the same projection as the dots
    const o = this.ov.getContext('2d'), d = this.dpr, pts = this.pts || this.geom(ax), cam = g.cam; o.setTransform(d, 0, 0, d, 0, 0); o.clearRect(0, 0, this.el.clientWidth, this.el.clientHeight); const J = this.E.chain(0, this.E.terms());
    let prev = project(M, [0, 0, 0], Rpx, g.cx, g.cy, cam); o.lineWidth = 2; o.lineCap = 'round'; pts.forEach((q, i) => { const p = project(M, q.p, Rpx, g.cx, g.cy, cam); o.strokeStyle = ['#0aa8c8', '#0aa8c8', '#5a6bd0', '#5a6bd0', '#ff3ddf', '#ff3ddf'][i % 6]; o.beginPath(); o.moveTo(prev[0], prev[1]); o.lineTo(p[0], p[1]); o.stroke(); prev = p; });
    o.fillStyle = '#ff00dc'; o.beginPath(); o.arc(prev[0], prev[1], 3.5, 0, 6.3); o.fill(); }
  play(e) { this.lastEv = { kind: e.kind, tok: e.tokens, label: LABELS ? e.label : null, at: Date.now(), agent: e.agent || null }; const k = e.kind === 'read' ? 'R' : e.kind === 'think' ? 'T' : 'W'; const ev = this.E.push(k, this.E.t, e.tokens, e.dur_s); if (e.agent && ev) ev.agent = e.agent; if (this.key !== 'demo') this.orb.addCall(k, e.tokens, e.dur_s * 1000, (typeof e.subj === 'string' && /^[0-9a-f]{1,12}$/i.test(e.subj)) ? parseInt(e.subj.slice(0, 8), 16) : undefined); }
  label(nowMs) {
    if (nowMs - (this.lt || 0) < 250) return; this.lt = nowMs; const [cls, txt] = this.status(nowMs), s = this.orb.stats(), le = this.lastEv, k = (n) => (n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'k' : String(Math.round(n)));
    const fl = this.feed && this.feed.last_event; const last = le ? `${le.kind} ${k(le.tok)} tok ${le.label || ''} (${((nowMs - le.at) / 1000).toFixed(0)} s ago)` : fl ? `last real event: ${fl.kind} ${k(fl.tokens)} tok ${labelText(LABELS, fl.label)} (${((Date.now() / 1000 - fl.t_start) / 60).toFixed(0)} min ago)` : 'no event yet';
    const ctx = this.key === 'demo' ? s.tokens : this.feed && this.feed.ctx ? this.feed.ctx.tokens : 0;
    this.hd.innerHTML = `<div class="t">${this.cfg.title}<span class="chip ${cls}">${cls === 'nc' ? 'not connected' : cls}</span></div><div class="m"></div>`; this.hd.querySelector('.m').textContent = `${txt}\ncontext ${k(ctx)} tokens = ${k(s.grains)} dots (1 dot = ${s.ratio.toFixed(1)} tok), ${s.mode}\n${last}${this.feed && this.feed.ctx && /ESTIMATE/.test(this.feed.ctx.basis || '') ? '\ncontext size is an estimate' : ''}`;
  }
}
async function poll(p) {
  try { const r = await fetch(`${BASE}${p.cfg.name}.json?t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) { p.err = r.status === 404 ? 'no feed file (exporter not running)' : 'HTTP ' + r.status; p.feed = null; return; } p.err = ''; p.ingest(await r.json(), Date.now() / 1000); } catch (e) { p.err = 'feed unreachable'; }
}
function layout() {
  const keys = sel === 'all' ? ['session', 'hub', 'play'] : [sel]; grid.className = 'n' + keys.length; for (const k of ORDER) { const p = panels[k]; if (!p) continue; p.el.style.display = keys.includes(k) ? '' : 'none'; }
  for (const k of keys) if (!panels[k]) { panels[k] = new Panel(k); if (SRC[k].poll) { poll(panels[k]); panels[k].timer = setInterval(() => poll(panels[k]), SRC[k].poll); } }
  for (const k of ORDER) if (panels[k]) panels[k].size(); pick.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === sel));
}
for (const [k, label] of [['all', 'All three'], ['session', 'Session'], ['hub', 'Hub lane'], ['play', 'Play cogent'], ['demo', 'Demo']]) { const b = document.createElement('button'); b.textContent = label; b.dataset.k = k; b.onclick = () => { sel = k; const q2 = new URLSearchParams(location.search); q2.set('src', k); history.replaceState(null, '', '?' + q2); layout(); }; pick.appendChild(b); }
const msg = glSupport(); if (msg) { grid.textContent = msg; } else {
  layout(); new ResizeObserver(() => { for (const k in panels) panels[k].size(); }).observe(grid);
  let last = performance.now(); const frame = (t) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; if (dt > 0) for (const k in panels) if (panels[k].el.style.display !== 'none') panels[k].tick(dt, Date.now()); if (!TEST) requestAnimationFrame(frame); }; if (!TEST) requestAnimationFrame(frame);
  window.__feeds = { panels, advance(n) { for (let i = 0; i < n; i++) for (const k in panels) if (panels[k].el.style.display !== 'none') panels[k].tick(1 / 60, Date.now() + i * 16); }, poll, sel: () => sel };
}
