// lab11/obs.js: observability for the orb dashboard. Every number shown is read from the WaveEngine (waves.js) at the moment of the event; nothing is decorative.
//   1. effectsOf(E, e)   exact per-cycle effect of one action under the truth model (Δamplitude, Δphase)
//   2. Now panel         current action + scrolling event log (time, action, read/write chip, tokens, cycle hit, effect)
//   3. flashes           the hit cycle's arms flash blue (read) / red (write) on the epicycle graph, ~1 s, with a label
import { flashAlpha, alive } from './termview.js';
import { WAVE_CAL } from './waves.js';
const BANDS_K = (T, band) => T.filter((q) => q.band === band).map((q) => q.k);
const rng = (ks) => (ks.length ? (ks.length === 1 ? 'k=' + ks[0] : 'k=' + ks[0] + '-' + ks[ks.length - 1]) : '');
// exact effect of action e on each band: arm deviation rho_j * c * cos/sin(k theta - w (t - ta)); at birth c_crust = A_C g_C u_c(0) = A_C g_C, phase offset 0; mantle gets kappa-share later, peaking at t*.
export function effectsOf(E, e) {
  const D = e.dur || 0, p = E.p, T = E.terms(), read = e.kind === 'R', out = [], wt = (q) => (read ? q.wr : q.ww);
  for (const band of ['crust', 'mantle']) { const arms = T.filter((q) => q.band === band); if (!arms.length) continue;
    const A = band === 'mantle' ? p.aM : p.aC, amps = arms.map((q) => A * WAVE_CAL * (e.s == null ? 1 : e.s) * wt(q)), lo = Math.min(...amps), hi = Math.max(...amps);   // S21 truth: both bands carry the action's own window (plateau 1) for exactly its duration
    out.push({ band, ks: arms.map((q) => q.k), kText: rng(arms.map((q) => q.k)), dAmp: hi, dAmpLo: lo, dPhaseDeg: 0, after: 0, peak: D, axis: read ? 'x' : 'y' }); }
  return out;
}
export function createObs(ctx) {
  const { E, P, stage, ui, edEl, getGeo, getChart, rgbOf } = ctx; const hooks = { fire: null, event: null }; const obs_log = []; const log = obs_log,  flashes = [], pending = [], grains = [], pulses = []; let cur = null, chartPulse = null, lastEv = -1e9;
  const now = document.createElement('div'); now.id = 'now';
  now.innerHTML = '<div class="nh"><b>Now</b><span class="feed" title="The events come from the traffic generator (pattern + read/write rate sliders) and the Read / Write buttons, not from a live agent.">demo feed</span><span class="nsum"></span></div><div class="ncur">waiting for an action</div><div class="nlog"></div>';
  stage.appendChild(now); const curEl = now.querySelector('.ncur'), logEl = now.querySelector('.nlog'), sumEl = now.querySelector('.nsum');
  const fx = document.createElement('canvas'); fx.id = 'fx'; document.body.appendChild(fx); const g = fx.getContext('2d');
  const fit = () => { fx.width = innerWidth; fx.height = innerHeight; }; fit(); addEventListener('resize', fit);
  const kind = (e) => (e.kind === 'R' ? 'read' : 'write'), col = (e) => rgbOf(e.kind).join(',');
  function pulseEl(el, k) { if (!el) return; const c = 'pulse-' + k; el.classList.remove('pulse-R', 'pulse-W'); void el.offsetWidth; el.classList.add(c); setTimeout(() => el.classList.remove(c), 800); }
  function fire(rec, eff) {   // a band highlight + (crust) the sand stream; both live exactly as long as the action (sim time, not wall clock)
    if (hooks.fire) hooks.fire(rec, eff);
    flashes.push({ band: eff.band, rec, e: rec.e, k: rec.kind, t0: E.t, label: `+${rec.tok.toLocaleString()} ${rec.word} → ${eff.band} ${eff.kText}` });
  }
  function onEvent(e) {
    const eff = effectsOf(E, e), tok = e.tok, rec = { t: E.t, ta: e.ta, e, kind: e.kind, word: kind(e), tok, eff };
    const el = document.createElement('div'); el.className = 'ev ev-' + e.kind; rec.el = el;
    const sx = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}`, c = Math.abs(E.p.speed), pen = ((E.pen % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), axis = e.kind === 'R' ? 'x (stretches arm)' : 'y (swings arm)';
    const lines = eff.map((x) => { const k0 = x.ks[0], dk = (1 + 0.08 * Math.sin(2.399963 * Math.abs(k0) + 0.6)), reach = pen / (c * dk || 1);
      const rule = `rule: the wave starts with the action and lasts exactly its ${e.dur.toFixed(2)} s; amplitude = A_${x.band === 'crust' ? 'C' : 'M'} × tokens / ${1000} (linear, no gain); ${e.kind === 'R' ? 'read adds to x' : 'write adds to y'}`;
      return `<div class="eline"><span class="sg" data-st="TERM"><span class="st">TERM</span> <span class="tm" data-band="${x.band}">${x.band} ${x.kText}</span></span> <span class="sg" data-st="PHYSICS"><span class="st">PHYSICS</span> ${tok.toLocaleString()} tokens → ${axis}: Δamp ${sx(x.dAmp)}${x.dAmpLo !== x.dAmp ? '..' + sx(x.dAmpLo) : ''} (× arm ρ), Δφ ${x.dPhaseDeg}° <span class="why">${rule}</span></span> <span class="sg" data-st="RESULT"><span class="st">RESULT</span> wave runs the full ${e.dur.toFixed(2)} s, leaves the pole, crest reaches the pen (θ ${(pen * 180 / Math.PI).toFixed(0)}°) in ~${reach.toFixed(1)} s: read/write trace in the chart, ripple on the orb surface (the dashed line from this card points at the crest)</span></div>`; }).join('');
    el.innerHTML = `<div class="ehead"><span class="et">${E.t.toFixed(1)}s</span><span class="chip c${e.kind}">${rec.word}</span><span class="sg" data-st="ACTION"><span class="etk st">ACTION</span> demo agent ${rec.word === 'read' ? 'reads' : 'writes'} ${tok.toLocaleString()} tokens <span class="why">wave force ×${e.s.toFixed(2)} = ${tok.toLocaleString()} / 1000 tokens (linear); runs ${e.dur.toFixed(2)} s = ${E.p.latency} s latency + ${tok.toLocaleString()} tok / ${(e.kind === 'R' ? E.p.tokRateR : E.p.tokRateW)} tok/s; the wave lives exactly that long</span></span></div>${lines}`;
    rec.html = el.innerHTML;
    logEl.prepend(el); while (logEl.children.length > 40) logEl.lastChild.remove(); log.unshift(rec); if (log.length > 200) log.pop();
    cur = rec; lastEv = performance.now(); if (hooks.event) hooks.event(rec);   // the sand is fed ONLY from these labelled actions
    if (!hooks.mute) for (const x of eff) { if (x.after > 0) pending.push({ at: e.ta + x.after, rec, x }); else fire(rec, x); }
    pulseEl(el, e.kind);
  }
  const wrap = E.push.bind(E); E.push = (k, t, tok, dur) => { const e = wrap(k, t, tok, dur); if (e) onEvent(e); return e; };
  function tick(paused) {   // once per frame, before drawing
    for (let i = pending.length - 1; i >= 0; i--) if (E.t >= pending[i].at) { const q = pending.splice(i, 1)[0]; fire(q.rec, q.x); }
    const el = (performance.now() - lastEv) / 1000, tr = `${P.pattern} traffic, read ${P.readRate} / write ${P.writeRate} tok/s`;
    { const t = E.t, run = E.events.filter((e) => t >= e.ta && t < e.ta + (e.dur || 0)), act = E.events.filter((e) => t >= e.ta && alive(E, e, t) > 0.02), left = (e) => { let x = Math.max(0, e.ta + (e.dur || 0) - t), u = 0; if (x === 0) { while (u < 60 && alive(E, e, t + u) > 0.02) u += 0.25; } return x || u; }, cardOf = (e) => obs_log.find((r) => r.e === e);
      if (run.length) { const e = run[run.length - 1], r = cardOf(e); curEl.innerHTML = `<span class="chip c${e.kind}">${kind(e)}</span> agent is <b>${e.kind === 'R' ? 'reading' : 'writing'} ${e.tok.toLocaleString()} tokens</b> <span class="dim">${left(e).toFixed(1)} s left</span>`; }
      else if (act.length) { curEl.innerHTML = `no action running; <b>still moving the surface</b>: ` + act.slice(-3).map((e) => `<span class="chip c${e.kind}">${kind(e)} ${e.tok.toLocaleString()}</span> ${t - e.ta - (e.dur || 0) < 0.01 ? '' : 'settling, '}${left(e).toFixed(1)} s left`).join('; '); }
      else curEl.innerHTML = `idle: no action in progress, the surface is at rest <span class="dim">(last action ${cur ? (t - cur.ta).toFixed(0) + ' s ago' : 'none yet'})</span>`; }
    sumEl.textContent = tr; now.style.display = 'none';   /* the floating Now card over the orb is gone (owner 11/10): the feed lives in the right panel (#vcard); this DOM only collects the log */ const ch = getChart(); if (ch) { now.style.left = ch.x + ch.w + 8 + 'px'; now.style.bottom = '12px'; now.style.width = Math.max(180, Math.min(420, stage.clientWidth - (ch.x + ch.w + 8) - 12)) + 'px'; now.style.height = Math.max(ch.h, 230) + 'px'; }
    g.clearRect(0, 0, fx.width, fx.height); const tS = E.t;
    // S21 r3 (owner): the dashed card -> orb flash leader is deleted
    for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i]; if (E.t < f.t0 - 1e-6 || (E.t - f.t0 > 0.3 && flashAlpha(E, f.e, f.band, f.t0, E.t) < 0.004)) flashes.splice(i, 1); }   // a flash ends when the event's own amplitude has faded, not on a timer
    while (pulses.length) pulses.pop();
  }
  // drawn by dash.js inside drawOverlay (stage-relative px): the hit band's arms flash in the event colour for 1 s
  const chartGlow = () => null;
  const replayFlash = (rec) => { for (const x of rec.eff) fire(rec, x); cur = rec; lastEv = performance.now(); };   // re-light an event's band flashes and sand streams (step / replay)
  const clearStreams = () => { flashes.length = 0; };
  // a labelled note in the event log for things that move the sand but are not wave actions (context compaction)
  const note = (word, text) => { const el = document.createElement('div'); el.className = 'ev ev-N'; el.innerHTML = `<div class="ehead"><span class="et">${E.t.toFixed(1)}s</span><span class="chip cN">${word}</span> ${text}</div>`; logEl.prepend(el); while (logEl.children.length > 40) logEl.lastChild.remove(); };
  return { hooks, note, clearStreams, replayFlash, onEvent, tick, chartGlow, log, flashes, grains, pending, effectsOf: (e) => effectsOf(E, e) };
}
