// overlay.js: the orb's F3 debug overlay (OVERLAY-SPEC-1201). DOM text only, ~10 Hz, no GPU work, disables itself on error.
// Minecraft-F3 layout: text hugs the left and right screen edges, each line has its own tight translucent backing, the centre (the orb) stays clear.
// Reads ONE contract object, orb.debugState() (debugstate.js); unsupplied fields are null and print '-'.
// Tiers: 0 off -> 1 glance strip -> 2 columns (left agent/trace + signals, right perf (top, 3 lines) + orb physics/render) -> 3 causal view (left verdict + causes, right perf + signals).
// Fields: EVERY printed value/label comes from overlay-fields.js (registry: label, unit, gloss, precision); the help tier (H) is generated from it. Keys (printed on every tier): F3 / F7 cycle, Shift+F3 back, Esc off, P pause the orb clock (every tier, PAUSED badge), C copy debugState JSON, L log (30 events), H or ? help + glossary (hover any row for its definition). F3+D (on-orb vectors) is NOT built (spec: optional).
// Narrow viewports: smaller font, and the lowest-priority rows (priority 3, then 2) are dropped so the stacks never reach the middle.
import { EST_TEXT, assemble, attachDebugState, throttleShState, unthrottleShState, feedTracker, frameStats, ledgerOf } from './debugstate.js';
import { SignalTracker, SIGNALS, spark } from './sessionsig.js';
import { TRACES, TILE_KEYS, hudModel, tilesFired, flashI, flashLevel, traceValues, channelsPresent, hudLayout, fmtTile, FLASH_MS, OVERLAY_ONLY, toolNamesOn } from './hud.js';
import { FIELDS, HELP_PAGES, helpFields, BY, fv, lab, num, labelOf, hoverOf, helpLine, helpHead, shapeLines, wrapWords, colChars, KEYS_LINE, KEYS_ROWS, layoutOf, NARROW_W } from './overlay-fields.js';
const BUDGET_MS = 16.7, SH_HZ = 2;   // one 60 fps frame; the skin state is sampled at 2 Hz
export const COST_BUDGET_MS = 1;
const ljust = (s, n) => String(s).padEnd(n), NAMES = ['off', 'glance', 'columns', 'causal'];
const CSS = `#dbg{position:absolute;inset:0;z-index:15;pointer-events:none;overflow:hidden;font:11px/14px ui-monospace,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums;color:#e6ecf7}
#dbg .st{position:absolute;top:6px;display:flex;flex-direction:column;align-items:flex-start;max-width:36%;overflow:hidden}#dbg .st.r{right:6px;align-items:flex-end}#dbg .st.l{left:6px}#dbg .st.s{left:6px;max-width:36%}
#dbg .ln{pointer-events:auto;display:block;width:fit-content;max-width:100%;white-space:pre;overflow:hidden;background:rgba(0,0,0,.45);padding:0 4px;height:var(--lh,14px);line-height:var(--lh,14px)}#dbg .ln.sp{background:none;height:5px}
#dbg .h{color:#6fd6ff;font-weight:700}#dbg .dim{color:#9aa5ba}#dbg .ok{color:#6fe39a}#dbg .warn{color:#ffc446}#dbg .bad{color:#ff6b5a}#dbg .R{color:#3ddfff}#dbg .W{color:#ff6fe6}#dbg .hl{font-weight:700;background:rgba(255,255,255,.22)}
#dbgchip{position:absolute;right:8px;bottom:6px;z-index:15;font:10px ui-monospace,Menlo,monospace;color:#cfd6e4;opacity:.5;border:1px solid #556;border-radius:4px;padding:1px 5px;cursor:pointer;user-select:none}#dbgchip:hover{opacity:.9}
#dbghud{position:absolute;left:0;right:0;top:0;z-index:15;pointer-events:none;font-family:ui-monospace,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums;color:#e6ecf7}
#dbghud .ht{position:absolute;pointer-events:auto;cursor:help;overflow:hidden;box-sizing:border-box;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.16);border-radius:6px;padding:3px 7px;--c:#c8d0e0;display:flex;flex-direction:column;justify-content:space-between}
#dbghud .ht.R{--c:#3ddfff}#dbghud .ht.W{--c:#ff6fe6}#dbghud .ht.S{--c:#e3eaf7}
#dbghud .hg{position:absolute;inset:0;border-radius:6px;border:2px solid var(--c);box-shadow:0 0 22px 4px var(--c),inset 0 0 20px var(--c);opacity:0;pointer-events:none}
#dbghud .hn{font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--c);white-space:nowrap;overflow:hidden}#dbghud .hn i{font-style:normal;font-weight:400;color:#9aa5ba;margin-left:6px}
#dbghud .hb{font-weight:700;line-height:1;white-space:nowrap;color:var(--c);text-shadow:0 0 8px rgba(0,0,0,.8)}#dbghud .ht.z .hb{opacity:.45}
#dbghud .hl{font-size:10.5px;color:#aeb8cc;white-space:nowrap;overflow:hidden}#dbghud.cp .hn i,#dbghud.cp .hl{display:none}#dbghud.cp .ht{justify-content:center}
#dbg .tb{font-weight:700;color:#fff}#dbg .tb.R{color:#3ddfff}#dbg .tb.W{color:#ff6fe6}#dbg .td{color:#9aa5ba}
#replaybadge{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);z-index:15;pointer-events:none;font:10px ui-monospace,Menlo,monospace;color:rgba(255,214,120,.8);white-space:nowrap}`;
export function mountOverlay(o) {
  const doc = o.doc || document, q = new URLSearchParams(o.search != null ? o.search : location.search), host = o.host || doc.getElementById('stage') || doc.body;
  let helpRowsMax = 30, tier = (() => { const u = q.has('dbg') ? Math.max(0, Math.min(3, +q.get('dbg') | 0)) : null; let ss = null; try { const x = sessionStorage.getItem('orbdbg'); if (x != null && x !== '') ss = Math.max(0, Math.min(3, +x | 0)); } catch (e) { /* private mode */ } return u != null && (u > 0 || ss == null) ? u : (ss || 0); })()   /* c3 Stage #7: a user-typed dbg>0 wins; the v2-injected dbg=0 never overrides the tier saved in sessionStorage, so the tier survives a reload */, rate = Math.max(2, Math.min(30, +q.get('dbgrate') || 10)), dead = false, logOn = false, help = false, last = -1e9, toast = '', toastT = 0, raf = 0, maxRows = 40, trRowsMax = 40, fs = 11, chars = 64, cw = 0;   /* chars = characters that fit one stack, from the MEASURED monospace char width and the host's real width (layout()) */
  const clk = o.now || (() => performance.now()), baseRate = rate;   // clk injectable for tests
  const tracker = new SignalTracker({ winS: 10 }), ring = new Float32Array(120), ocost = new Float32Array(60); let nf = 0, fi = 0, ci = 0, nc = 0, lastRaf = 0, over = 0, cur = null;
  const st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
  const root = doc.createElement('div'); root.id = 'dbg'; host.appendChild(root); const chip = doc.createElement('div'); chip.id = 'dbgchip'; chip.textContent = 'F3 details'; chip.title = 'F3 (or F7) opens the details overlay. ' + KEYS_LINE; host.appendChild(chip); const rbadge = doc.createElement('div'); rbadge.id = 'replaybadge'; rbadge.style.display = 'none'; host.appendChild(rbadge);   /* c3 Stage #9: always-on tier-0 badge so a replay is never mistaken for live */
  const badgeText = (D) => (D && D.replay ? `REPLAY · ${D.replay.name}${D.replay.win ? ' · ' + D.replay.win : ''} · loop ${D.replay.cycle || 1} · ${D.replay.est ? EST_TEXT + ' · ' : ''}real session, timestamps shifted` : ''); const syncBadge = (D) => { const t = badgeText(D); if (rbadge.textContent !== t) { rbadge.textContent = t; rbadge.title = D && D.replay && D.replay.est ? hoverOf('EST') : ''; rbadge.style.pointerEvents = rbadge.title ? 'auto' : 'none'; } const d = t ? '' : 'none'; if (rbadge.style.display !== d) rbadge.style.display = d; };
  const mk = (cls) => { const d = doc.createElement('div'); if (cls) d.className = cls; return d; };
  const stacks = { s: mk('st s'), l: mk('st l'), r: mk('st r') }; root.append(stacks.s, stacks.l, stacks.r);
  const pools = { s: [], l: [], r: [] };
  // ---- s36: the BIG-NUMBER HUD band (hud.js): tiles are DOM children of the host, outside #dbg, so the text stacks stay exactly as before
  const toolNames = toolNamesOn(q.toString());   /* s27: real whitelisted tool names by default; ?toolnames=0 = anonymous classes */
  const hudQ = q.get('hud') === '1'; let tracesOn = q.has('traces') ? q.get('traces') !== '0' : !!o.tracesDefault;
  const hudOn = () => (tier >= 1 && !help) || (tier === 0 && hudQ),   /* help is a full-height glossary: it replaces the HUD while open */ trOn = () => tracesOn && tier >= 2 && !help;
  const hudEl = mk('hud'); hudEl.id = 'dbghud'; hudEl.style.display = 'none'; host.appendChild(hudEl);
  const TILE = { read: ['READ', 'R'], write: ['WRITE', 'W'], think: ['THINK', ''], tool: ['TOOL', 'S'], ctx: ['CONTEXT', ''], cache: ['CACHE', ''], lat: ['LATENCY', ''] }, tiles = {};
  for (const k of TILE_KEYS) { const el = mk('ht ' + TILE[k][1]), g = mk('hg'), n = mk('hn'), b = mk('hb'), l = mk('hl'); n.appendChild(doc.createTextNode(TILE[k][0])); const u = mk(''); u.appendChild(doc.createTextNode('')); n.appendChild(u); b.appendChild(doc.createTextNode('-')); l.appendChild(doc.createTextNode('')); el.append(g, n, b, l); el.title = hoverOf('hud' + { read: 'Read', write: 'Write', think: 'Think', tool: 'Tool', ctx: 'Ctx', cache: 'Cache', lat: 'Lat' }[k]); hudEl.appendChild(el); tiles[k] = { el, g, n, u, b, l, f: null, level: 0, txt: ['', '', ''], z: null }; }
  const hudSt = { lastT: null, M: null, V: null, present: new Set(), hist: {}, sampT: -1e9, anim: 0 };
  const setT = (node, v) => { if (node.firstChild.nodeValue !== v) node.firstChild.nodeValue = v; };
  const glow = (now) => { let any = false; for (const k of TILE_KEYS) { const T = tiles[k], lv = flashLevel(T.f, now); T.level = lv; T.g.style.opacity = lv > 0 ? lv.toFixed(3) : '0'; if (lv > 0) any = true; else T.f = null; } return any; };
  const animate = () => { hudSt.anim = 0; if (dead) return; if (glow(clk()) && typeof requestAnimationFrame === 'function') hudSt.anim = requestAnimationFrame(animate); };
  const ik0 = (v) => (v == null ? '-' : num(BY.hudRead, v)), n60s = (v) => String(Math.round(v)), agoS = (a) => (a == null ? '' : a < 1.5 ? 'now' : `${Math.round(a)} s ago`);
  function updateHud(now, D) {
    const E = D && D.E; if (!E) return; const led = ledgerOf(E), evs = led ? led.a : E.events || [], t = E.t;
    if (hudSt.lastT == null || t < hudSt.lastT - 1) hudSt.lastT = t;   // first sight or an engine reset: no backlog flash
    let fired = false; for (let i = Math.max(0, evs.length - 200); i < evs.length; i++) { const e = evs[i]; if (e.ta > hudSt.lastT && e.ta <= t) for (const k of tilesFired(e)) { const I = flashI(e.tok), T = tiles[k]; if (!T.f || I >= flashLevel(T.f, now)) T.f = { t0: now, I }; fired = true; } }
    hudSt.lastT = t;
    const M = hudSt.M = hudModel(evs, t, { toolNames }), pres = hudSt.present = new Set(channelsPresent(evs)), has = (n) => pres.has(n);
    const rate1 = D.orb && cur && cur.agent && cur.agent.rate ? cur.agent.rate.tokPerS1 : null; hudSt.V = traceValues(evs, t, M, tracker, rate1);
    if (now - hudSt.sampT >= 500) { hudSt.sampT = now; for (const c of TRACES) { if (c.signal) continue; const a = hudSt.hist[c.key] || (hudSt.hist[c.key] = []); a.push(hudSt.V[c.key]); if (a.length > 30) a.shift(); } }
    const rw = (k, key) => { const m = M[k], p = has(k); return p ? [fmtTile(key, m.rate), BY[key].unit, `last ${ik0(m.last)} tok ${agoS(m.ago)} · ${n60s(m.n60)} ev / 60 s`, m.rate > 0 ? 0 : 1] : ['-', BY[key].unit, lab('trNone'), 1]; };
    const rows = { read: rw('read', 'hudRead'), write: rw('write', 'hudWrite'), think: rw('think', 'hudThink'),
      tool: has('tool calls') ? [M.tool.cls || '-', BY.hudTool.unit, `${n60s(M.tool.n60)} calls / 60 s · ${M.tool.total} total ${agoS(M.tool.ago)}${M.tool.live ? ' · running' : ''}`, M.tool.live ? 0 : 1] : ['-', BY.hudTool.unit, lab('trNone'), 1],
      ctx: M.ctx.measured ? [fmtTile('hudCtx', M.ctx.pct) + '%', BY.hudCtx.unit, `${ik0(M.ctx.tokens)} tok of ${'200k'}`, 0] : ['preset', BY.hudCtx.unit, 'not measured', 1],
      cache: M.cache.pct != null ? [fmtTile('hudCache', M.cache.pct) + '%', BY.hudCache.unit, 'cached / prefill, 60 s', 0] : ['–', BY.hudCache.unit, 'no reads in last 60 s', 1],
      lat: M.lat.s != null ? [fmtTile('hudLat', M.lat.s) + 's', BY.hudLat.unit, 'last call', 0] : ['-', BY.hudLat.unit, lab('trNone'), 1] };
    for (const k of TILE_KEYS) { const T = tiles[k], r = rows[k]; setT(T.b, r[0]); setT(T.u, r[1]); setT(T.l, r[2]); if (T.z !== r[3]) { T.z = r[3]; T.el.className = 'ht ' + TILE[k][1] + (r[3] ? ' z' : ''); } }
    glow(now); if (fired && !hudSt.anim && typeof requestAnimationFrame === 'function') hudSt.anim = requestAnimationFrame(animate);
  }
  const traceLines = (s) => { const H = hudSt, L = [['', '', 2], [lab('trTitle', 'TRACES · what we monitor on this cogent'), 'h', 1, 'trTitle']]; if (!H.V) return L;
    const sw = Math.max(8, Math.min(30, chars - 33));
    for (const c of TRACES) { const k = c.key, nm = lab(k), ok = H.present.has(c.name), kc = k === 'tr_read' ? 'R' : k === 'tr_write' ? 'W' : '';
      if (!ok) { L.push([`${ljust(nm, 12)}${lab('trNone')}`, 'td', 2, k, 't']); continue; }
      const h = c.signal ? tracker.hist[k] || [] : H.hist[k] || [];
      const tn = k === 'tr_tools' && H.M && H.M.tool.cls ? ' ' + H.M.tool.cls : '';   /* the latest tool's generic name (whitelist) */
      L.push([`${ljust(nm, 12)}${ljust(fv(k, H.V[k], { bare: true }) + tn, Math.max(14, fv(k, H.V[k], { bare: true }).length + tn.length + 1))}${spark(h, tn ? Math.max(4, sw - tn.length) : sw)}`.trimEnd(), 'tb ' + kc, 1, k, 't']);
      L.push([c.drives === OVERLAY_ONLY ? '  → ' + lab('trDrives', OVERLAY_ONLY) : '  → ' + lab('trDrives', 'drives: ' + c.drives.replace(/^[^>]*-> /, '')), 'td', 2, k]); }
    return L; };
  // lines are [text, class, priority]; priority 1 = always, 2 = normal, 3 = first to go on small screens. Over-capacity: drop the lowest priority rows from the bottom up.
  const fit = (lines, maxRows) => { if (lines.length <= maxRows) return lines; const a = lines.map((l, i) => ({ l, i })); for (const pr of [3, 2]) { for (let k = a.length - 1; k >= 0 && a.length > maxRows; k--) if ((a[k].l[2] || 2) === pr) a.splice(k, 1); } return a.slice(0, maxRows).map((x) => x.l); };
  const put = (key, lines, nofit) => { const p = pools[key], el = stacks[key]; lines = shapeLines(lines, chars); lines = key === 's' || nofit ? lines : fit(lines, key === 'r' && trOn() ? trRowsMax : maxRows);   /* every row is split at field gaps / word boundaries to the real stack width: nothing is clipped */
    while (p.length < lines.length) { const d = mk('ln'); d.appendChild(doc.createTextNode('')); el.appendChild(d); p.push({ d, t: '', c: '' }); }
    for (let i = 0; i < p.length; i++) { const r = p[i], l = lines[i]; if (!l) { if (r.t !== null) { r.d.style.display = 'none'; r.t = null; } continue; } if (r.t === null) { r.d.style.display = ''; r.t = ''; }
      const txt = l[0], c = txt === '' ? 'sp' : l[1] || ''; if (r.t !== txt) { r.d.firstChild.nodeValue = txt; r.t = txt; const hk = l[3] || labelOf(txt); if (r.k !== hk) { r.d.title = hk ? hoverOf(hk) : ''; r.k = hk; } } if (r.c !== c) { r.d.className = 'ln ' + c; r.c = c; } } };
  // ---- shared row builders. EVERY value goes through fv(key, v) and every label/header through lab(key) (overlay-fields.js), so one quantity has one name, one unit and one precision in every tier (proof-1202 c2 Depth).
  // a line is [text, class, priority, hoverKey?, tag?]; tag 'v' = the verdict sentence, 't' = a table row (its lead is an index or an event, not a label)
  const badge = (s) => (s.paused ? [[lab('PAUSED', 'PAUSED  (P resumes)'), 'warn', 1, 'PAUSED']] : []);
  const statusKey = (a) => (!a ? 'NC' : a.status === 'stale' ? 'STALE' : a.status === 'replay' ? 'REPLAY' : 'DEMO');
  const headRow = (s) => { const a = s.agent, p = s.perf, f = s.faults, sk = statusKey(a), p95 = p.frameMs && p.frameMs.p95 != null ? ` (${fv('frameP95', p.frameMs.p95)})` : '';
    return [`${f.length ? lab('faults') + ' ' + f[0] + '  ' : ''}${lab(sk)}${a && a.feedAgeS != null ? ' ' + fv('feedAge', a.feedAgeS) : ''} | ${fv('fps', p.fps)}${p95}`, f.length ? 'warn' : '', 1, sk]; };
  const nowLine = (a) => (a && a.now ? [`${lab('nowTok')} ${a.now.kind} ${fv('nowTok', a.now.tokens, { bare: true, w: 6 })}  ${fv('nowAge', a.now.ageS)}  ${fv('nowDur', a.now.durS)} ${a.now.label ? lab('tool', a.now.label) : ''}`, a.now.kind, 1, 'nowTok'] : [`${lab('nowTok')} -  (idle)`, 'dim', 1, 'nowTok']);
  const inLine = (a) => [`${fv('inRate1', a.rate.tokPerS1)}  ${fv('inRate10', a.rate.tokPerS10)}  ${fv('evPerMin', a.rate.eventsPerMin)}`, '', 2];
  const ctxLine = (a) => [`${fv(a.ctx.source !== 'preset' ? 'ctxTok' : 'ctxPreset', a.ctx.tokens)}  ${fv('readShare', a.rate.readShare)}`, '', 2];
  const swirlLine = (c) => (c ? [`${fv('swirl', c.omega)}  ${fv('tipOmega', c.tipOmega)}`, '', 1] : [`${lab('swirl')} -  (chain not supplied)`, 'dim', 2]);
  const ringsLine = (su, ind = '') => (su && su.rings ? [`${ind}${fv('rings', su.rings.n)}${su.rings.top ? '  ' + fv('ringTop', su.rings.top.amp) + '  ' + fv('ringAge', su.rings.top.ageS) : ''}${su.rings.source === 'events' ? ' (from events)' : ''}`, '', 2] : [`${ind}${lab('rings')} -`, 'dim', 2]);
  const surfWord = (su) => (su && su.moving != null ? (su.moving ? 'moving' : 'still') : null);
  const surfLine = (su) => (surfWord(su) ? [`${lab('surface')} ${surfWord(su)}  ${fv('surfE', su.energy)}  ${fv('asp', su.aspect)}  ${fv('nan', su.nan)}`, su.nan > 0 ? 'bad' : '', 2] : [`${lab('surface')} -  (needs ?sh=1)`, 'dim', 2]);
  const keysRows = () => KEYS_ROWS.map((t) => [lab('keys', t), 'dim', 1, 'keys']);
  const noTrace = () => (o.noTrace ? o.noTrace() : null);
  const traceRow = (nt) => [lab('noTrace', nt), 'bad', 1, 'noTrace'];
  const verdictRows = (s, W = chars) => { const cls = s.verdict.startsWith('MOVING') ? 'warn' : 'ok', R = []; let ln = ''; for (const w of s.verdict.split(' ')) { if (ln && ln.length + 1 + w.length > W) { R.push([ln, cls, 1, 'verdict', 'v']); ln = ''; } ln += (ln ? ' ' : '') + w; } if (ln) R.push([ln, cls, 1, 'verdict', 'v']); return R; };   // word-wrapped
  const glance = (s) => {
    const a = s.agent, c = s.chain, su = s.surface, nt = noTrace(), L = [headRow(s)];
    if (nt) L.push(traceRow(nt));
    L.push(...badge(s));
    if (a) L.push(nowLine(a), ctxLine(a), inLine(a)); else L.push([lab('NC', 'no agent data supplied'), 'dim', 1, 'NC']);
    L.push([`${fv('swirl', c ? c.omega : null)} | ${fv('rings', su && su.rings ? su.rings.n : null)} | ${lab('surface')} ${surfWord(su) || '-'}`, '', 1]);
    L.push(...verdictRows(s), ...keysRows()); return L; };
  const sigLines = () => { const L = [['', '', 2], [lab('signals', `signals (session dynamics, our traces) · ${tracker.winS} s windows`), 'h', 1, 'signals'], [lab('OURS', "OURS: published session-dynamics formulas on our call sizes/timings"), 'dim', 2, 'OURS']], tr = tracker;
    const SPAN = { effort: 1, focus: 2, motion: 5, spread: 1 };   /* true spans in sessionsig.js: effort/spread = this window, focus = last 2 (a pair), motion = 5 (4 pair energies) */
    for (const [k] of SIGNALS) { const v = tr.cur[k], h = tr.hist[k]; const rc = k === 'looping' || k === 'dwelling', span = rc ? Math.min(12, Math.max(4, tr.cur.windows || 0)) : SPAN[k], lb = lab(k, `${BY[k].label} ${span}x${tr.winS}s${rc && tr.cur.valid != null && tr.cur.valid < Math.min(12, tr.cur.windows || 0) ? ` ${tr.cur.valid}ok` : ''}`);
      const note = k === 'motion' && v == null ? lab('motionNeed', ` needs ${SPAN.motion}x${tr.winS}s, have ${tr.cur.windows || 0}`) : '', sw = note ? 0 : Math.max(0, Math.min(30, chars - 40));
      L.push([`${ljust(lb, 19)}${note ? fv(k, v, { bare: true, w: 3 }) : ljust(fv(k, v, { bare: true, w: 6 }), 21)}${note}${sw ? spark(h, sw) : ''}`.trimEnd(), v == null ? 'dim' : rc && v > 0.5 ? 'warn' : '', 1, k, 't']); }
    L.push([`${fv('windowsN', tr.cur.windows || 0)}  ${fv('winS', tr.winS)}`, 'dim', 3], [`${fv('noiseP', tr.cur.noiseP)}`, 'dim', 3]); return L; };
  const recentRows = (a, hl, n, pr = 2) => (a.recent || []).slice(0, n).map((r, i) => [`${hl.has(r.id) ? '>' : ' '} -${fv('recentAge', r.ageS, { bare: true, w: 6 })} ${r.kind}#${lab('evId', r.id)} ${fv('recentTok', r.tokens, { bare: true, w: 6 })} ${r.label ? lab('tool', r.label) : ''}`, hl.has(r.id) ? r.kind + ' hl' : r.kind, i < 3 ? pr : 3, 'recent', 't']);
  const hlSet = (s) => new Set((s.causes || []).filter((c) => c.lastEventId).map((c) => c.lastEventId));
  const left = (s) => { const a = s.agent, nt = noTrace(), L = [[lab('headAgent', 'AGENT / TRACE'), 'h', 1, 'headAgent']].concat(badge(s)); if (nt) L.push(traceRow(nt)); L.push(...verdictRows(s)); if (!a) return L.concat([[lab('NC', 'no agent data supplied'), 'dim', 1, 'NC']], keysRows());
    const sp = a.source.indexOf(' ('), sk = statusKey(a); L.push(sp > 0 ? [lab('src', `src ${a.source.slice(0, sp)}`), 'ok', 1, 'src'] : [`${lab('src', 'src ' + a.source)}  ${lab(sk)} ${fv('feedAge', a.feedAgeS)}`, a.status === 'stale' ? 'warn' : '', 2, 'src'], sp > 0 ? [lab('src', a.source.slice(sp + 1)), 'dim', 2, a.source.includes(EST_TEXT) ? 'EST' : 'src'] : ['', 'dim', 3], nowLine(a),
      [`${fv('queueN', a.queue ? a.queue.n : null)}  ${fv('queueNext', a.queue ? a.queue.nextInS : null)}`, '', 3]);
    L.push([lab('recent', logOn ? 'recent (long log, L to unpin)' : 'recent (L: long log)'), 'h', 2, 'recent'], ...recentRows(a, hlSet(s), logOn ? 30 : 8));
    L.push(inLine(a), ctxLine(a), [`${fv('layerCrust', a.ctx.layers.crust.tok)}  ${fv('layerMantle', a.ctx.layers.mantle.tok)}  ${fv('layerCore', a.ctx.layers.core.tok)}`, '', 3],
      [a.detail ? lab('tool', `tool ${a.detail.tool || '-'}  turn ${a.detail.turnKind || '-'}  tier ${a.detail.tier || '-'}`) : lab('tool', 'tool: n/a (no field)'), 'dim', 2, 'tool']);
    return L.concat(sigLines(), keysRows()); };
  const budget = (p, oc) => { const sim = p.simMsStep || 0, tot = sim + oc, seg = (m) => Math.min(14, Math.round((m / BUDGET_MS) * 14)), a = seg(sim), b = Math.max(oc > 0 ? 1 : 0, seg(oc)); return [`${lab('budgetTot')} [${'S'.repeat(a)}${'o'.repeat(b)}${'.'.repeat(Math.max(0, 14 - a - b))}] ${fv('budgetTot', tot, { bare: true })} ${fv('budgetLim', BUDGET_MS)}`, tot > 16 ? 'bad' : tot > 12 ? 'warn' : 'ok', 1, 'budgetTot']; };
  const perf = (s) => { const p = s.perf, fm = p.frameMs || {}, f = s.faults; return [headRow(s), [`${fv('frameP50', fm.p50)}  ${fv('frameP95', fm.p95)}  ${fv('frameMax', fm.max)}`, p.fps != null && p.fps < 55 ? 'bad' : 'ok', 1],
    [`${fv('simMs', p.simMsStep)}  ${fv('grainMs', p.grainMsStep)}  ${fv('overlayMs', p.overlayMs)}${rate < (+q.get('dbgrate') || 10) ? ' (halved)' : ''}`, p.overlayMs > 1 ? 'bad' : p.overlayMs > 0.5 ? 'warn' : '', 1], budget(p, p.overlayMs || 0)].concat(f.length ? [[lab('faults') + ' ' + f.join(', '), 'bad', 1, 'faults']] : []); };
  // s27: when the TRACES panel + its neighbours do not fit, the low-priority '-> drives' lines are dropped by fit(); the title then SAYS so (never a silent drop): every channel row stays
  const withTraces = (pre, s) => { const T = traceLines(s), all = pre.concat(T, keysRows()); if (shapeLines(all, chars).length > trRowsMax) { const i = all.findIndex((l) => l[3] === 'trTitle'); if (i >= 0) all[i] = [lab('trTitle', 'TRACES · drives hidden at this size · hover for details'), 'h', 1, 'trTitle']; } return all; };
  const right = (s) => { if (trOn()) return withTraces(perf(s), s); const c = s.chain, su = s.surface, L = perf(s).concat([['', '', 2], [lab('headPhys', 'ORB PHYSICS / RENDER'), 'h', 1, 'headPhys'], [`${lab('renderer')} ${s.renderer.kind || '-'}`, 'ok', 1, 'renderer'], [`${fv('t', s.t)}  ${s.paused ? lab('PAUSED') : 'running'}`, s.paused ? 'warn' : '', 1]]);
    if (c) { L.push(swirlLine(c), [`${fv('axis', c.axis)}  ${fv('tipR', c.tipR)}`, '', 2], [`${fv('tipAt', c.tip)}  ${fv('tipV', c.tipV)}`, '', 3], [`${lab('arm')} band     ${lab('armRate')} ${lab('armDrive')} (${BY.armRate.unit})  ${lab('armLen')} (${BY.armLen.unit})`, 'dim', 3, 'arm']);
      for (const r of c.arms || []) L.push([`  ${fv('armIdx', r.i, { bare: true })} ${ljust(r.band, 7)} ${fv('armRate', r.wAct != null ? r.wAct : r.w, { bare: true, nounit: true, w: 7 })} ${fv('armDrive', r.w, { bare: true, nounit: true, w: 6 })} ${fv('armLen', r.len, { bare: true, nounit: true, w: 6 })}`, '', 3, 'arm', 't']); } else L.push(swirlLine(null));
    const b = s.bands; if (b) L.push([`${fv('bandCrust', b.crust.omega)}  ${fv('bandMantle', b.mantle.omega)}`, '', 2], [`${fv('bandCore', b.core.omega)}  ${fv('inject', b.injectRate)}`, '', 2]); else L.push([`${lab('bandCrust')} -`, 'dim', 3]);
    if (su) { L.push([`${lab('SH', 'surface (SH)')}  ${fv('surfHz', SH_HZ)}`, 'h', 2, 'SH'], surfLine(su), [`  ${fv('peakMax', su.peak ? su.peak.max : null)}  ${fv('peakMin', su.peak ? su.peak.min : null)}`, '', 3], ringsLine(su, '  '),
      [su.law ? `  ${fv('lawL', su.law.L)}  ${fv('lawGM', su.law.GM)}  ${fv('lawNU', su.law.NU)}  ${fv('lawW', su.law.wave)}` : `  ${lab('lawL')} -`, '', 3], su.contact ? [`  ${fv('contactX', su.contact.x)}  ${fv('contactVt', su.contact.vt)}  ${fv('contactVr', su.contact.vr)}`, '', 3] : [`  ${lab('contactX')} - (?epipush=1)`, 'dim', 3]); }
    L.push([`${fv('dotsLive', s.perf.dots ? s.perf.dots.live : null)}  ${fv('dotsCap', s.perf.dots ? s.perf.dots.cap : null)}  ${fv('gpuMs', s.perf.gpuMs)}  ${fv('renderMs', s.perf.renderMs)}`, 'dim', 3], [lab('flags', `flags ${s.renderer.flags || '(none)'}`), 'dim', 3, 'flags'], ...keysRows()); return L; };
  const causal = (s) => { const L = badge(s), nt = noTrace(); if (nt) L.push(traceRow(nt)); L.push(...verdictRows(s));
    L.push([lab('why'), 'h', 1, 'why'], [lab('causeId', 'rows: input -> motion, then the event behind it'), 'dim', 3, 'causeId']);
    for (const c of s.causes) { const drv = c.driverVal != null ? fv('causeDrv', c.driverVal, { unit: c.driverUnit }) : lab('causeDrv', '<- ' + c.driver), ck = BY['c_' + c.id] ? 'c_' + c.id : 'causeMag';
      L.push([`${lab(ck, ljust(c.id, 7))}${fv('causeMag', c.mag, { bare: true, unit: c.unit, w: 6 })}  ${drv}`, c.mag == null ? 'dim' : '', c.mag == null ? 3 : 1, ck]);
      if (c.lastEventId) L.push([`  ${lab('byTok')} ${c.drivingKind || '?'}#${lab('evId', c.lastEventId)} ${fv('byTok', c.drivingTokens, { bare: true })} ${fv('byAge', c.lagS, { bare: true })} ago${c.share != null ? ' ' + fv('byShare', c.share, { bare: true }) : ''}${c.heur ? ' ' + lab('byHeur') : ''}`, c.drivingKind || '', 2, 'byTok', 't']);
      else if (c.mag != null) L.push([`  ${lab('byTok')} ${lab('noEvent', c.sumN ? `no single event (sum of ${c.sumN})` : 'no event yet')}`, 'dim', 2, 'noEvent']); }
    L.push([lab('rule', 'rule swirl = sum(len*w)/sum(len)'), 'dim', 3, 'rule'], [lab('rule', 'rule rings = tip speed x arc swept (v2 tip contact)'), 'dim', 3, 'rule']);
    L.push(s.events.length ? [lab('active') + ' ' + s.events.map((e) => `${e.kind}#${lab('evId', e.id)} ${fv('byTok', e.tokens, { bare: true })}`).join('; '), 'dim', 2, 'active'] : [lab('active') + ' none', 'dim', 2, 'active'], ...keysRows()); return L; };
  // compact agent column + recent list for tier 3: the same rows, same names as tiers 1 and 2; the cause rows' event ids are findable here (> marks them)
  const agentMini = (s) => (s.agent ? [['', '', 2], [lab('headAgent', 'AGENT'), 'h', 2, 'headAgent'], nowLine(s.agent), inLine(s.agent), ctxLine(s.agent), [lab('recent', 'recent (> = driving a cause)'), 'h', 2, 'recent'], ...recentRows(s.agent, hlSet(s), 5)] : []);
  let helpPage = 0;   // H opens page 0 ("Tiles & traces"), H again cycles Orb physics, Signals, Keys, then closes
  const helpRows = (cap) => { const P = HELP_PAGES[helpPage] || HELP_PAGES[0], row = (f) => helpLine(f, chars).map((t) => [t, '', 1, f.key]), rowsAll = helpFields(P.id).flatMap(row), nxt = HELP_PAGES[helpPage + 1] ? 'H next: ' + HELP_PAGES[helpPage + 1].name : 'H closes help',
    head = [[`HELP ${helpPage + 1}/${HELP_PAGES.length}: ${P.name}`, 'h', 1], ...(P.id === 'keys' ? KEYS_ROWS.map((t) => [t, 'dim', 1, 'keys']) : []), ...wrapWords('(hover any row or tile for its full definition)', chars).map((t) => [t, 'dim', 1]), [helpHead(chars), 'h', 1]], all = head.concat(rowsAll), half = Math.ceil(all.length / 2);
    let l = all.slice(0, half), r = [[`${P.name} (cont.)`, 'h', 1]].concat(all.slice(half), [[nxt, 'dim', 1]]); const trim = (a) => { if (a.length <= cap) return a; const n = a.length - cap + 1; return a.slice(0, cap - 1).concat([[`(+${n} more: enlarge the window)`, 'dim', 1]]); }; return { l: trim(l), r: trim(r), total: all.length, page: P.id }; };
  // ---- update
  // measured width of one monospace character at the current font size (a hidden 40-char probe); falls back to 0.602 em where the DOM cannot measure (tests)
  let probe = null; const measureCw = () => { try { if (!probe) { probe = doc.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;left:0;top:0'; probe.textContent = 'M'.repeat(40); root.appendChild(probe); } const r = probe.getBoundingClientRect ? probe.getBoundingClientRect() : null; return r && r.width > 0 ? r.width / 40 : 0; } catch (e) { return 0; } };
  const topOf = (w, h) => (hudOn() ? hudLayout(w, h, tier === 0).stackTop : 6), geomOf = () => { const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight; return layoutOf(w, h, tier, help, {}, topOf(w, h), trOn() ? 1 : 0); };
  function layout() { const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight, top = topOf(w, h), L = layoutOf(w, h, tier, help, {}, top, trOn() ? 1 : 0), HL = hudLayout(w, h, tier === 0); hudEl.style.display = hudOn() ? '' : 'none'; hudEl.style.height = h + 'px'; for (const t of HL.tiles) { const st = tiles[t.key].el.style; st.left = t.left + 'px'; st.top = t.top + 'px'; st.width = t.width + 'px'; st.height = t.height + 'px'; } hudEl.className = tier === 0 ? 'cp' : ''; for (const k of TILE_KEYS) { tiles[k].b.style.fontSize = (k === 'tool' && toolNames ? Math.round(HL.big * 0.62) : HL.big) + 'px'; } fs = L.fs; root.style.fontSize = fs + 'px'; root.style.lineHeight = L.lh + 'px'; root.style.setProperty('--lh', L.lh + 'px');
    const wp = w < 560 ? 0.36 : 0.34; cw = measureCw(); chars = colChars(w, fs, wp, cw);
    for (const k in stacks) { stacks[k].style.maxWidth = (w < 560 ? 36 : 34) + '%'; stacks[k].style.top = top + 'px'; } maxRows = L.maxRows; trRowsMax = L.trRows; helpRowsMax = L.helpRowsMax; }   // each stack <= 36 % wide x 62 % tall (the centre >= 28 % of the width stays empty); help replaces the side stacks and may use 90 % of the height
  const chipText = (s) => (tier ? (cur && cur.paused ? 'PAUSED · ' : '') + 'dbg ' + NAMES[tier] + (help ? ' + help' : '') : 'F3 details');
  function show() { layout(); const V = geomOf().vis; stacks.s.style.display = V.s ? '' : 'none'; stacks.l.style.display = stacks.r.style.display = V.l ? '' : 'none'; chip.textContent = chipText(null); chip.style.opacity = tier ? '.6' : ''; }
  function update(now) {
    const t0 = clk(), D = o.getSrc(), src = { ...D, tier, frames: frameStats(ring, Math.min(nf, ring.length)), overlayMs: over, tracker, recentN: logOn ? 30 : 8 }, orb = D.orb;
    if (tier >= 1 && orb) throttleShState(orb);   // sampled (~2 Hz) at every tier: the tier-1 verdict reads the same skin state
    feedTracker(tracker, D.E);
    try { updateHud(now, D); } catch (e) { /* the HUD never breaks the overlay */ }
    const s = cur = (orb && orb.debugState && !orb.debugState.__ours ? orb.debugState() : assemble(src, {}));
    if (tier >= 1 && (host.clientWidth || innerWidth) <= NARROW_W) put('s', glance(s)); else if (tier >= 1 && help) { const H = helpRows(helpRowsMax); put('l', H.l, true); put('r', H.r, true); } else if (tier === 1) put('s', glance(s)); else if (tier === 2) { put('l', left(s)); put('r', right(s)); } else { put('l', causal(s)); put('r', (trOn() ? withTraces(perf(s).concat([swirlLine(s.chain), surfLine(s.surface), ringsLine(s.surface)]), s) : perf(s).concat([swirlLine(s.chain), surfLine(s.surface), ringsLine(s.surface)], agentMini(s).concat(sigLines()), keysRows()))); }
    if (toast && now - toastT < 2000) chip.textContent = toast; else { if (toast) toast = ''; chip.textContent = chipText(s); }
    const c = clk() - t0; ocost[ci++ % ocost.length] = c; nc = Math.min(nc + 1, ocost.length); over = over ? over * 0.8 + c * 0.2 : c;
    if (nc >= 30) { const a = []; for (let j = 0; j < 30; j++) a.push(ocost[(ci - 1 - j + ocost.length * 2) % ocost.length]); a.sort((x, y) => x - y); const p95 = a[(30 * 0.95) | 0]; /* p95 of the LAST 30 updates */ if (p95 > COST_BUDGET_MS && rate > 2) { rate = Math.max(2, rate / 2); nc = 0; ci = 0; } else if (p95 < COST_BUDGET_MS * 0.6 && rate < baseRate) { rate = Math.min(baseRate, rate * 2); nc = 0; ci = 0; } }   // halve while p95 is over budget (down to 2 Hz), restore (x2 up to the base rate) once it is clearly under: never stuck after one halving
    o.onCost && o.onCost(c);
  }
  function loop(now) { raf = 0; if (dead || !tier) return; try { if (lastRaf) { ring[fi++ % ring.length] = now - lastRaf; nf++; } lastRaf = now; if (now - last >= 1000 / rate) { last = now; update(now); } } catch (e) { fail(e); return; } raf = requestAnimationFrame(loop); }
  // S16f (review 8): signals and the event ledger are collected continuously (4 Hz, a few microseconds), also while the overlay is closed, so opening it shows the history of the whole session, not from the first open
  let colT = 0; const collect = () => { if (dead) return; try { const D = o.getSrc(); syncBadge(D); if (D && D.E) { ledgerOf(D.E); feedTracker(tracker, D.E); if (!tier && hudQ) updateHud(clk(), D); } } catch (x) { /* the overlay never breaks the page */ } };
  if (o.collect !== false && typeof setInterval === 'function') { collect(); colT = setInterval(collect, 250); if (colT && colT.unref) colT.unref(); }
  function fail(e) { dead = true; if (colT) clearInterval(colT); try { const nt = doc.createElement('div'); nt.id = 'dbgnote'; nt.style.cssText = 'position:absolute;right:8px;bottom:6px;z-index:15;pointer-events:none;font:11px ui-monospace,Menlo,monospace;color:#ffc446;background:rgba(0,0,0,.55);padding:1px 6px;border-radius:4px'; nt.textContent = 'debug overlay off: ' + String(e && e.message || e).slice(0, 80); host.appendChild(nt); if (typeof setTimeout === 'function') { const tm = setTimeout(() => { try { nt.remove(); } catch (x) { /* gone */ } }, 6000); if (tm && tm.unref) tm.unref(); } } catch (x) { /* the note is best effort */ }   // proof-1202 c4 Steady #7: a visible one-line note (6 s) instead of vanishing silently
  try { console.error('[orb overlay] disabled after error:', e); root.remove(); chip.remove(); rbadge.remove(); hudEl.remove(); removeEventListener('keydown', onKey, true); unthrottleShState(o.getSrc().orb); } catch (x) { /* nothing */ } }
  function setTier(n) { tier = ((n % 4) + 4) % 4; try { sessionStorage.setItem('orbdbg', tier); } catch (e) { /* private mode */ } if (!tier) { if (raf) cancelAnimationFrame(raf), raf = 0; unthrottleShState(o.getSrc().orb); } else { lastRaf = 0; nf = 0; fi = 0; last = -1e9; try { attachDebugState(o.getSrc().orb, o.getSrc); } catch (e) { /* none */ } }
    show(); if (tier && !raf && !dead) raf = requestAnimationFrame(loop); }
  // K: the epicycle chain overlay on / off (default ON), remembered in sessionStorage ('orbchain'); the page exposes it through o.chain {get,set}
  const chainOn = () => (o.chain ? !!o.chain.get() : true), setChain = (v) => { try { sessionStorage.setItem('orbchain', v ? '1' : '0'); } catch (e) { /* private mode */ } if (o.chain) o.chain.set(!!v); toast = 'chain ' + (v ? 'on' : 'off'); toastT = performance.now(); };
  try { if (o.chain && sessionStorage.getItem('orbchain') === '0') o.chain.set(false); } catch (e) { /* none */ }
  const copy = () => { try { const j = JSON.stringify(cur || (o.getSrc().orb && o.getSrc().orb.debugState && o.getSrc().orb.debugState()), null, 1); const done = () => { toast = 'copied'; toastT = performance.now(); }; if (navigator.clipboard) navigator.clipboard.writeText(j).then(done, () => { toast = 'copy blocked'; toastT = performance.now(); }); else { toast = 'no clipboard'; toastT = performance.now(); } } catch (e) { toast = 'copy failed'; toastT = performance.now(); } };
  function onKey(e) {
    if (dead) return; const k = e.key, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target && e.target.tagName);
    if (k === 'F3' || k === 'F7') { e.preventDefault(); setTier(tier + (e.shiftKey ? -1 : 1)); return; }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (k === 'k' || k === 'K') { setChain(!chainOn()); return; }   /* the chain overlay (epicycles) on / off, any tier */
    if (k === 'Escape' && tier) { setTier(0); return; }
    if (tier >= 1) { const u = k.toLowerCase(); if (u === 'p') { o.setPaused && o.setPaused(); e.preventDefault(); } else if (u === 'c') { copy(); } else if (u === 'l') { logOn = !logOn; } else if (u === 't') { tracesOn = !tracesOn; show(); if (cur) update(performance.now()); } else if (u === 'h' || k === '?') { if (!help) { help = true; helpPage = 0; } else if (++helpPage >= HELP_PAGES.length) { help = false; helpPage = 0; } show(); if (cur) update(performance.now()); } }
  }
  addEventListener('keydown', onKey, true); chip.style.pointerEvents = 'auto'; chip.onclick = () => setTier(tier + 1); addEventListener('resize', layout);
  show(); if (tier) setTier(tier);
  return { setTier, setChain, get chain() { return chainOn(); }, get toolNames() { return toolNames; }, get rate() { return rate; }, get tier() { return tier; }, update, get dead() { return dead; }, get overlayMs() { return over; }, tracker, snapshot: () => cur, hud: { el: hudEl, tiles, state: hudSt, level: (k) => tiles[k].level, text: (k) => [tiles[k].b.firstChild.nodeValue, tiles[k].u.firstChild.nodeValue, tiles[k].l.firstChild.nodeValue], get traces() { return trOn(); }, setTraces: (v) => { tracesOn = !!v; show(); }, layout: () => ({ hud: hudLayout(host.clientWidth || innerWidth, host.clientHeight || innerHeight, tier === 0), geom: geomOf() }) } };
}
// auto-mount on the dash page: index.html includes this file; it waits for window.__dash (dash.js's debug handle) and reads only through it
if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__noOverlay) {
  let tries = 0; const go = () => { const d = window.__dash; if (!d) { if (tries++ < 100) setTimeout(go, 200); return; }
    const getSrc = () => ({ geom: d.geom, orb: d.orb, E: d.E, P: d.P, fps: d.fps, simMs: d.simMs, paused: !!(d.ed && d.ed.paused), replay: window.__replay ? { est: !!window.__replay.est, name: window.__replay.name, win: window.__replay.win || '', idle: window.__replay.idle || null, cycle: (window.__replay.cycles | 0) + 1 } : null, wall: window.__replayOn ? (window.__replayEpoch || 0) + d.E.t : null, effectsOf: d.OBS && d.OBS() ? d.OBS().effectsOf : null, flags: location.search.replace(/^\?/, '').replace(/&/g, ' ') });
    try { window.__overlay = mountOverlay({ tracesDefault: true, getSrc, chain: { get: () => !!d.P.epi, set: (v) => { d.P.epi = v ? 1 : 0; } }, setPaused: () => d.ed && d.ed.setPaused(!d.ed.paused), noTrace: () => { const r = window.__replayState; return r && r.status === 'none' ? `no trace: ${r.name}${r.why ? ' (' + r.why + ')' : ''}` : null; } }); } catch (e) { console.error('[orb overlay] mount failed', e); } };
  go();
}
