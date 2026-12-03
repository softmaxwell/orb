// lab11/views.js: the alt views (spectrum, per-term timeline, step/replay, linked hover, crest leader). Every number is read from the WaveEngine via termview.js.
import { flashAlpha, spectrum, timeline, crestAngle, alive, Stepper, STAGES, stepToNextEvent, termColor, LK, lkSet, lkClear, lkHit, lkOn, termsAt } from './termview.js';
const BANDS = ['core', 'mantle', 'crust'], SPAN = 30;
export function createViews(ctx) {
  const { E, P, obs, stage, getGeo, getEdRows, cb } = ctx, box = document.getElementById('views'), st = new Stepper();
  const pulses = new Map(), cvS = box.querySelector('#vspec'), cvT = box.querySelector('#vtl'), cardEl = box.querySelector('#vcard'), capEl = box.querySelector('#vcap'), stageEl = box.querySelector('#vstage');
  const fx = document.createElement('canvas'); fx.id = 'fx2'; fx.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:51'; document.body.appendChild(fx); const g = fx.getContext('2d');
  const tip = document.createElement('div'); tip.id = 'vtip'; document.body.appendChild(tip);
  const fit = () => { fx.width = innerWidth; fx.height = innerHeight; }; fit(); addEventListener('resize', fit);
  let spec = [], tl = null, tlAt = -1e9, tlN = -1, hitBars = [], hitRows = [], hitMarks = [], cardRec = null, shown = null, maxA = 1, pinned = false, tipRec = null, lkKey = '';
  const rgbR = () => P.readColor, rgbW = () => P.writeColor, kcol = (kind) => (kind === 'R' ? rgbR() : rgbW());
  const sizeCv = (c, h) => { const dpr = Math.min(2, devicePixelRatio || 1), w = Math.max(40, Math.round(c.clientWidth)); if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.height = h + 'px'; } const x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); return [x, w, h]; };
  const vis = (el) => el && el.offsetParent !== null;
  const trackedRec = () => st.rec || (obs.log[0] && alive(E, obs.log[0].e) > 0.03 && E.t >= obs.log[0].ta ? obs.log[0] : null);
  // ---- hooks: pulse the bars of the band an event hits ----
  obs.hooks.fire = (rec, eff) => { for (const q of E.terms()) if (q.band === eff.band) pulses.set(q.idx, { e: rec.e, band: eff.band, t0: E.t, kind: rec.kind }); };   // a bar's pulse follows its event's own amplitude
  // ---- spectrum ----
  function drawSpec() {
    const [x, W, H] = sizeCv(cvS, 128); x.clearRect(0, 0, W, H); spec = spectrum(E); const n = spec.length; hitBars = [];
    const top = 16, bot = 30, ph = H - top - bot, gap = 6, bw = Math.min(40, (W - 28 - gap * (n - 1)) / Math.max(1, n)), x0 = 24 + (W - 24 - (bw * n + gap * (n - 1))) / 2;
    const want = Math.max(1, ...spec.map((b) => b.total)); maxA += 0.2 * (want * 1.08 - maxA); const sc = ph / maxA, tn = performance.now();
    x.font = '9px ui-monospace,Menlo,monospace'; x.fillStyle = '#7d889d'; x.textAlign = 'left'; x.fillText('amp ' + maxA.toFixed(2), 2, 10);
    x.strokeStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.moveTo(22, top + ph + .5); x.lineTo(W, top + ph + .5); x.stroke();
    spec.forEach((b, i) => { const bx = x0 + i * (bw + gap), hr = b.read * sc, hw = b.write * sc, y1 = top + ph - hr, y2 = y1 - hw, hot = lkHit(b), tc = termColor(b.idx);
      x.fillStyle = rgbR(); x.fillRect(bx, y1, bw, hr); x.fillStyle = rgbW(); x.fillRect(bx, y2, bw, hw);   // blue = read contribution (bottom), red = write contribution (top)
      const pu = pulses.get(b.idx); if (pu) { const a = flashAlpha(E, pu.e, pu.band, pu.t0, E.t); if (E.t < pu.t0 - 1e-6 || (E.t - pu.t0 > 0.3 && a < 0.004)) pulses.delete(b.idx); else { x.strokeStyle = kcol(pu.kind); x.globalAlpha = a; x.lineWidth = 2 + 5 * a; x.strokeRect(bx - 3 * a, y2 - 3 * a, bw + 6 * a, hr + hw + 6 * a); x.globalAlpha = 1; x.lineWidth = 1; } }
      x.strokeStyle = hot ? tc : 'rgba(255,255,255,.18)'; x.lineWidth = hot ? 3 : 1; x.strokeRect(bx + .5, y2 + .5, bw - 1, Math.max(1, hr + hw - 1)); x.lineWidth = 1;
      x.fillStyle = tc; x.fillRect(bx, top + ph + 3, bw, 3);   // the term's own colour, the same swatch in every view
      x.fillStyle = hot ? '#fff' : '#aeb8cc'; x.textAlign = 'center'; x.fillText(b.total.toFixed(2), bx + bw / 2, Math.max(9, y2 - 3)); x.fillText('k' + b.k, bx + bw / 2, top + ph + 16); x.fillStyle = '#7d889d'; x.fillText(b.band, bx + bw / 2, top + ph + 26);
      hitBars.push({ idx: b.idx, x: bx, w: bw, top: y2, y0: top, h: ph + bot, b }); });
    x.textAlign = 'left';
  }
  // ---- timeline ----
  const markersFor = () => { const out = []; for (const rec of obs.log) { if (E.t - rec.ta > SPAN + 2) break; for (const x of rec.eff) out.push({ band: x.band, t: rec.ta + (x.after || 0), rec }); } return out; };
  function drawTL() {
    const [x, W, H] = sizeCv(cvT, 156); x.clearRect(0, 0, W, H); const now = performance.now();
    if (!tl || now - tlAt > 100 || tlN !== E.events.length) { tl = timeline(E, E.t, SPAN, 100); tlAt = now; tlN = E.events.length; }
    const lw = 52, rh = 46, mk = markersFor(); hitRows = []; hitMarks = []; const X = (t) => lw + (t - (E.t - SPAN)) / SPAN * (W - lw - 6), tr = trackedRec();
    BANDS.forEach((band, r) => { const y0 = 6 + r * (rh + 4), data = tl[band], mx = Math.max(0.25, ...data.map((d) => Math.max(d.read, d.write))) * 1.08, Y = (v) => y0 + rh - 2 - (v / mx) * (rh - 8);
      const hot = LK.band === band || (LK.idx >= 0 && spec.some((b) => b.idx === LK.idx && b.band === band));
      x.fillStyle = hot ? 'rgba(255,196,70,.10)' : 'rgba(255,255,255,.03)'; x.fillRect(lw, y0, W - lw - 6, rh); if (hot) { x.strokeStyle = '#ffc446'; x.strokeRect(lw + .5, y0 + .5, W - lw - 7, rh - 1); }
      x.font = '10px ui-sans-serif,system-ui,sans-serif'; x.fillStyle = hot ? '#fff' : '#cfd6e4'; x.fillText(band, 3, y0 + 12); x.font = '8.5px ui-monospace,Menlo,monospace'; x.fillStyle = '#7d889d'; x.fillText('max ' + mx.toFixed(2), 3, y0 + 23);
      spec.filter((b) => b.band === band).forEach((b, i) => { x.fillStyle = termColor(b.idx); x.fillRect(3 + i * 11, y0 + 29, 9, 4); });   // term colour chips of this band
      for (const [key, col] of [['read', rgbR()], ['write', rgbW()]]) { x.strokeStyle = col; x.lineWidth = 1.5; x.beginPath(); data.forEach((d, i) => { const xx = X(tl.t[i]), yy = Y(d[key]); i ? x.lineTo(xx, yy) : x.moveTo(xx, yy); }); x.stroke(); }
      x.lineWidth = 1; hitRows.push({ band, x: 0, y: y0, w: W, h: rh, y0, mx });
      for (const m of mk) { if (m.band !== band || m.t < E.t - SPAN || m.t > E.t) continue; const key = m.rec.kind === 'R' ? 'read' : 'write', ix = Math.max(0, Math.min(99, Math.round((m.t - (E.t - SPAN)) / SPAN * 99))), xx = X(m.t), yy = Y(data[ix][key]), sel = m.rec === tr;
        x.fillStyle = kcol(m.rec.kind); x.strokeStyle = '#fff'; x.lineWidth = sel ? 2 : 1; x.beginPath(); x.arc(xx, yy, sel ? 5.5 : 3.6, 0, 6.2832); x.fill(); x.stroke(); x.lineWidth = 1; hitMarks.push({ x: xx, y: yy, rec: m.rec, band }); } });
    x.fillStyle = '#7d889d'; x.font = '9px ui-monospace,Menlo,monospace'; x.fillText('-30 s', lw, H - 2); x.fillText('now', W - 24, H - 2); x.fillStyle = rgbR(); x.fillText('read amp', 64, H - 2); x.fillStyle = rgbW(); x.fillText('write amp', 118, H - 2);
  }
  // ---- cards ----
  function stageClasses(root, rec) { root.classList.toggle('stepping', st.active && st.rec === rec); root.querySelectorAll('[data-st]').forEach((el) => { const s = el.dataset.st, on = st.active && st.rec === rec; el.classList.toggle('lit', on && st.lit(s)); el.classList.toggle('done', on && st.reached(s) && !st.lit(s)); el.classList.toggle('pend', on && !st.reached(s)); }); }
  function showCard(rec) { if (rec === shown && !st.active) return; shown = rec; cardEl.innerHTML = rec ? `<div class="ev ev-${rec.kind}">${rec.html}</div>` : '<span class="dim">waiting for an action (pause and press Step to make one)</span>'; if (rec) stageClasses(cardEl, rec); }
  function syncStageUI() {
    const rec = st.rec; stageEl.innerHTML = STAGES.map((s, i) => `<button class="stg ${st.lit(s) ? 'lit' : st.reached(s) ? 'done' : ''}" data-i="${i}">${i + 1} ${s}</button>`).join('<i>›</i>');
    if (rec) { stageClasses(cardEl, rec); stageClasses(rec.el, rec); } for (const r of obs.log.slice(0, 6)) if (r !== rec && r.el.classList.contains('stepping')) stageClasses(r.el, r);
  }
  function applyStage() {
    const rec = st.rec; shown = null; showCard(rec); syncStageUI(); const s = st.name; if (!rec || !s) return;
    if (s === 'ACTION') lkClear();
    if (s === 'TERM') lkSet(-1, rec.eff[0] ? rec.eff[0].band : null, 'step');
    if (s === 'PHYSICS') { obs.replayFlash(rec); }
    if (s === 'RESULT' && !rp) { cb.bt(0.25); cb.run(1.6, () => cb.bt(1)); }   // manual step: the wave runs for a moment in eased slow motion, then time eases back
    const seg = cardEl.querySelector(`[data-st="${s}"]`); if (seg) seg.scrollIntoView({ block: 'nearest' });
  }
  function endStep() { if (!rp) cb.bt(1); const r = st.rec; st.stage = -1; st.rec = null; if (r) stageClasses(r.el, r); if (cardRec || shown) { shown = null; } syncStageUI(); if (LK.src === 'step') lkClear(); }
  function goNext() { cb.setPaused(true); obs.hooks.mute = true; const ev = stepToNextEvent(E, P.pattern, P.readRate, P.writeRate); obs.hooks.mute = false; const rec = obs.log.find((r) => r.e === ev); if (!rec) { capEl.textContent = 'no action produced (check the traffic rates)'; return; } st.begin(rec); applyStage(); }
  function stepStage() { cb.setPaused(true); if (!st.active || st.stage >= STAGES.length - 1) { if (st.active) endStep(); goNext(); return; } st.next(); applyStage(); }
  // replay = bullet time: rewind to the action, ease the global clock down to 0.15x, light ACTION -> TERM -> PHYSICS -> RESULT in sequence while it runs, then ease back to 1x and catch up to the present
  let rp = null; const HOLD = [1.3, 1.5, 1.8, 3.2];
  function replay() { const rec = st.rec || obs.log[0]; if (!rec) return; const wasPaused = cb.isPaused(), tNow = cb.tNow(); if (rp) rp = null; cb.setPaused(true); const old = st.rec; if (old) stageClasses(old.el, old); E.setTime(rec.ta); obs.pending.length = 0; obs.clearStreams && obs.clearStreams();
    rp = { tNow, wasPaused, t0: performance.now(), phase: 'play' }; cb.bt(0.15); cb.run(1e9); st.begin(rec); lkClear(); applyStage(); }
  function rpTick() { if (!rp) return; const now = performance.now();
    if (rp.phase === 'play') { if (now - rp.t0 > HOLD[st.stage]) { if (st.stage >= STAGES.length - 1) { rp.phase = 'catch'; cb.bt(3); const r = st.rec; st.stage = -1; st.rec = null; if (r) stageClasses(r.el, r); syncStageUI(); if (LK.src === 'step') lkClear(); } else { st.next(); rp.t0 = now; applyStage(); } } }
    else if (rp.phase === 'catch' && (E.t >= rp.tNow - 0.05 || rp.wasPaused)) { cb.bt(1); cb.run(0); const r = rp; rp = null; if (!r.wasPaused) cb.setPaused(false); } }
  box.querySelector('#vstep').onclick = stepStage; box.querySelector('#vnext').onclick = () => { if (st.active) endStep(); goNext(); }; box.querySelector('#vreplay').onclick = replay;
  box.querySelector('#vpause').onclick = () => cb.setPaused(!cb.isPaused());
  stageEl.addEventListener('click', (ev) => { const b = ev.target.closest('.stg'); if (!b || !st.active) return; st.stage = +b.dataset.i; applyStage(); });
  // ---- linked hover ----
  const spot = (e) => { const r = e.target.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const setL = (idx, band, src, touch) => { if (touch) { if (LK.src === src && ((idx >= 0 && LK.idx === idx) || (idx < 0 && band && LK.band === band))) { pinned = false; lkClear(); return; } pinned = true; } lkSet(idx, band, src); };
  const leave = (src) => (e) => { if (e.pointerType === 'touch' && pinned) return; if (LK.src === src) lkClear(); tip.style.display = 'none'; tipRec = null; };
  cvS.addEventListener('pointermove', (e) => { const [px, py] = spot(e), h = hitBars.find((b) => px >= b.x - 2 && px <= b.x + b.w + 2); if (h) setL(h.idx, null, 'spec'); else if (LK.src === 'spec') lkClear(); });
  cvS.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; const [px] = spot(e), h = hitBars.find((b) => px >= b.x - 2 && px <= b.x + b.w + 2); if (h) setL(h.idx, null, 'spec', true); else { pinned = false; lkClear(); } });
  cvS.addEventListener('pointerleave', leave('spec'));
  const tlHit = (e) => { const [px, py] = spot(e); let m = null, bd = 11; for (const k of hitMarks) { const d = Math.hypot(px - k.x, py - k.y); if (d < bd) { bd = d; m = k; } } return { m, row: hitRows.find((r) => py >= r.y && py <= r.y + r.h), px, py }; };
  const showTip = (rec, e) => { if (!rec) { tip.style.display = 'none'; tipRec = null; return; } if (rec !== tipRec) { tip.innerHTML = `<div class="ev ev-${rec.kind}">${rec.html}</div>`; tipRec = rec; } tip.style.display = 'block'; const w = Math.min(340, innerWidth - 16); tip.style.width = w + 'px'; const hh = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, e.clientX - w / 2)) + 'px'; tip.style.top = Math.max(8, e.clientY - hh - 14) + 'px'; };
  cvT.addEventListener('pointermove', (e) => { const { m, row } = tlHit(e); if (row) setL(-1, row.band, 'tl'); else if (LK.src === 'tl') lkClear(); showTip(m && m.rec, e); });
  cvT.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; const { m, row } = tlHit(e); if (row) setL(-1, row.band, 'tl', true); showTip(m && m.rec, e); });
  cvT.addEventListener('pointerleave', leave('tl'));
  document.addEventListener('mouseover', (e) => { const t = e.target.closest && e.target.closest('.tm'); if (t) lkSet(-1, t.dataset.band, 'card'); });
  document.addEventListener('mouseout', (e) => { const t = e.target.closest && e.target.closest('.tm'); if (t && LK.src === 'card') lkClear(); });
  // ---- leader lines (fixed canvas over everything) ----
  const curve = (a, b, col, dash, lw = 1.8) => { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, bend = Math.min(60, L * 0.18); g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash || []); g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(mx - dy / L * bend, my + dx / L * bend, b[0], b[1]); g.stroke(); g.setLineDash([]); g.fillStyle = col; g.beginPath(); g.arc(b[0], b[1], 3, 0, 6.2832); g.fill(); };
  function drawLinks() {
    g.clearRect(0, 0, fx.width, fx.height); const geo = getGeo(), sr = stage.getBoundingClientRect(), cs = cvS.getBoundingClientRect(), ct = cvT.getBoundingClientRect();
    // S21 r3 (owner): no leader lines from the orb to the panels (linked hover keeps its highlights inside each view)
  }
  // ---- per frame ----
  function tick() {
    if (!box.open) { g.clearRect(0, 0, fx.width, fx.height); return; }
    rpTick(); drawSpec(); drawTL();
    if (st.active && !cb.isPaused() && !rp) endStep();
    const rec = st.rec || (hoverRec() || obs.log[0] || null); if (rec !== shown || (st.active && !shown)) { shown = null; showCard(rec); }
    { const sc = cb.scale(), b = document.getElementById('btbadge'); if (b) { b.style.opacity = Math.abs(sc - 1) > 0.02 ? Math.min(1, Math.abs(sc - 1) * 4) : 0; b.textContent = sc.toFixed(2) + '× time' + (rp ? ' · replay' : ''); } box.querySelector('#vomega').innerHTML = `core spin ω ${E.omegaCore().toFixed(2)} rad/s <span class="dim">= ${E.p.omegaIdle} idle + ${E.p.omegaGain}·ln(1 + activity / ${E.p.actRef}); activity ${(E.tokEma || 0).toFixed(0)} tok/s</span>`; }
    box.querySelector('#vpause').textContent = cb.isPaused() ? 'Play' : 'Pause';
    const k = LK.idx + '|' + LK.band + '|' + obs.log.length; if (k !== lkKey) { lkKey = k; const rows = getEdRows(); rows.forEach((r, i) => { const hit = lkHit({ idx: i, band: spec.find((b) => b.idx === i) ? spec.find((b) => b.idx === i).band : '' }); r.style.boxShadow = hit ? `inset 3px 0 0 ${termColor(i)}, 0 0 0 1px ${termColor(i)}` : `inset 3px 0 0 ${termColor(i)}`; });
      document.querySelectorAll('.tm').forEach((el) => { const on = LK.band ? el.dataset.band === LK.band : LK.idx >= 0 && spec.some((b) => b.idx === LK.idx && b.band === el.dataset.band); el.classList.toggle('lk', on); }); }
    const hv = spec.find((b) => lkHit(b)); capEl.innerHTML = hv ? `<b style="color:${termColor(hv.idx)}">${hv.band} k=${hv.k}</b> read amp ${hv.read.toFixed(3)} + write amp ${hv.write.toFixed(3)} = ${hv.total.toFixed(3)}; arm radius ρ ${hv.rho.toFixed(3)}${LK.idx < 0 && LK.band ? ' (hovering the whole ' + LK.band + ' band)' : ''}` : '<span class="dim">hover a bar, timeline row, circle on the orb or a TERM chip: the same term lights up everywhere. Heights are engine amplitudes.</span>';
    drawLinks();
  }
  const hoverRec = () => tipRec;
  return { tick, st, stepStage, nextEvent: () => { if (st.active) endStep(); goNext(); }, replay, goNext, applyStage, spectrum: () => spec, hits: () => ({ hitBars, hitRows, hitMarks }), pulses };
}
