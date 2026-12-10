// lab11/lighting.js: the live LIGHTING TOOL for the orb (visual only: no simulation state is touched).
// PURE part (Node-testable): DEFS (every slider with its default = the constant the shader used before this tool), PRESETS, encodeLook / decodeLook (the ?look=<base64> share link), uniformsOf (the numbers fluid-gpu.js uploads each frame).
// BROWSER part: initLighting() builds the slider panel (L key, ?light=1, the small "light" button in the soul view); values live in localStorage ('orbLook'), ?look= wins over storage.
export const DEFS = [
  // g = group, k = key, l = label, min, max, step, d = default (the old constant)
  { g: 'Light', k: 'keyAz', l: 'key azimuth', min: -180, max: 180, step: 1, d: -47.72631 },
  { g: 'Light', k: 'keyEl', l: 'key elevation', min: -10, max: 89, step: 1, d: 41.16887 },
  { g: 'Light', k: 'key', l: 'key intensity', min: 0, max: 3, step: 0.01, d: 1 },
  { g: 'Light', k: 'amb', l: 'fill / ambient', min: 0, max: 3, step: 0.01, d: 1 },
  { g: 'Light', k: 'keySurf', l: 'key on the surface', min: 0, max: 2, step: 0.01, d: 0.35 },   // 12-08: how much the key light lights the SKIN directly (before this the key / fill only reached the pixel through milkiness, 0 in the house look, so they did nothing); the cast shadow darkens exactly this term
  { g: 'Light', k: 'shadow', l: 'cast shadow', min: 0, max: 1, step: 0.01, d: 0 },   // 12-08: crests shadow the troughs behind them (fluid-gpu.js JADE_FS march over the height field; render only)
  { g: 'Light', k: 'exposure', l: 'exposure', min: 0.3, max: 2.5, step: 0.01, d: 1 },
  { g: 'Reflection', k: 'env', l: 'environment strength', min: 0, max: 3, step: 0.01, d: 1 },
  { g: 'Reflection', k: 'soft', l: 'edge softness', min: 0.05, max: 8, step: 0.05, d: 1 },
  { g: 'Reflection', k: 'box', l: 'softbox size', min: 0.4, max: 2, step: 0.01, d: 1 },
  { g: 'Reflection', k: 'specSize', l: 'highlight size', min: 0.15, max: 3, step: 0.01, d: 1 },
  { g: 'Reflection', k: 'specStr', l: 'highlight strength', min: 0, max: 6, step: 0.01, d: 0 },
  { g: 'Reflection', k: 'ripple', l: 'ripple reflections', min: 0, max: 3, step: 0.01, d: 1 },   // 12-06 (owner: 'the lights dont seem to be reflecting off of the ripples'): the fine ripples (droplets, shimmer, voice) bend the reflection and glint; on by default (looks saved before it have no key, so they get it too); 0 = the old look
  { g: 'Reflection', k: 'rimExp', l: 'rim exponent', min: 1, max: 10, step: 0.1, d: 5 },
  { g: 'Reflection', k: 'rimStr', l: 'rim strength', min: 0, max: 4, step: 0.01, d: 1 },
  { g: 'Body', k: 'absorb', l: 'absorption (clarity)', min: 0.1, max: 3, step: 0.01, d: 1 },
  { g: 'Body', k: 'scatter', l: 'milkiness', min: 0, max: 3, step: 0.01, d: 1 },
  { g: 'Body', k: 'sss', l: 'transmission glow', min: 0, max: 4, step: 0.01, d: 1 },
  { g: 'Body', k: 'pool', l: 'caustic pool', min: 0, max: 4, step: 0.01, d: 1 },
  { g: 'Sparkle', k: 'glitter', l: 'core glitter', min: 0, max: 4, step: 0.01, d: 1 },
  { g: 'Sparkle', k: 'sparkle', l: 'sparkle (whole body)', min: 0, max: 1, step: 0.01, d: 0 },
  { g: 'Sparkle', k: 'dots', l: 'dot brightness', min: 0, max: 3, step: 0.01, d: 1 },
  { g: 'Sparkle', k: 'dotSize', l: 'dot size', min: 0.5, max: 3, step: 0.01, d: 1 },
];
export const GROUPS = ['Light', 'Reflection', 'Body', 'Sparkle'];
export const DEFAULTS = Object.freeze(Object.fromEntries(DEFS.map((s) => [s.k, s.d])));
// the old hard-coded values (kept here for the tests): the key light was uL = (-0.55, 0.65, 0.5); softbox edges .56/.50 (u) and .34/.29 (v); Fresnel exponent 5
export const OLD = Object.freeze({ L: [-0.55, 0.65, 0.5], boxU: [0.56, 0.5], boxV: [0.34, 0.29], rimExp: 5 });
// HOUSE: the owner's look from the lighting tool (chat 12-06, his Share settings verbatim) + ripple reflections on. What a viewer sees with no saved look and no ?look=; DEFAULTS stays the old constants (share codes are relative to it)
export const HOUSE_1206 = Object.freeze({ ...DEFAULTS, keyAz: 128, keyEl: 41.16887, key: 1.44, amb: 0.68, exposure: 1.04, env: 0.65, soft: 6.65, box: 1.1, specSize: 1, specStr: 0, ripple: 1, rimExp: 8.4, rimStr: 1.03, absorb: 1.15, scatter: 0, sss: 1.1, pool: 0.59, glitter: 2.03, sparkle: 0.57, dots: 3, dotSize: 1.45 });
// HOUSE (owner 12-09, look exploration rounds 1-12, 'go with the one the judge picked and update the orb everywhere'): base 6 of lab11/look.html (fine dots, raking key, satin, more contrast, solid body, cast shadow) + the softbox softened (soft 8): HOUSE_1206 + those values; the look page's rounds stay on HOUSE_1206
export const HOUSE = Object.freeze({ ...HOUSE_1206, dotSize: 0.5, keyAz: 90, keyEl: 4, key: 3, amb: 0.1, exposure: 1.45, env: 0.9, soft: 8, specStr: 0.8, specSize: 1.6, rimStr: 0.5, sparkle: 0.2, glitter: 1, absorb: 2.4, scatter: 0.8, sss: 0.5, pool: 0.2, shadow: 1 });
export const PRESETS = {
  Maxwell: { ...HOUSE },   // the owner's own look (his Share settings, 12-06): the default for every new viewer
  Original: { ...DEFAULTS },
  // crisp mirror-like softbox, clear body (less absorption + no milk) so the dots glitter inside, thin bright rim, a small hard highlight
  'Wet gel': { keySurf: 0.35, shadow: 0, keyAz: -47.72631, keyEl: 41.16887, key: 1.15, amb: 0.8, exposure: 1.05, env: 1.55, soft: 0.3, box: 0.9, specSize: 0.45, specStr: 2.2, ripple: 1.2, rimExp: 6.5, rimStr: 2.4, absorb: 0.55, scatter: 0.25, sss: 1.2, pool: 1.3, glitter: 2.2, sparkle: 0.8, dots: 2.2, dotSize: 1.6 },
  Soft: { keySurf: 0.35, shadow: 0, keyAz: -47.72631, keyEl: 41.16887, key: 0.9, amb: 1.25, exposure: 1, env: 0.6, soft: 4, box: 1.3, specSize: 1, specStr: 0, ripple: 0.6, rimExp: 3, rimStr: 0.7, absorb: 1.2, scatter: 1.6, sss: 1.2, pool: 0.8, glitter: 0.6, sparkle: 0, dots: 0.9, dotSize: 1 },
};
export const LOOK = { ...DEFAULTS };   // the live values (one object, shared by the panel and fluid-gpu.js)
export function setLook(o) { for (const s of DEFS) { const v = o && o[s.k]; LOOK[s.k] = typeof v === 'number' && isFinite(v) ? Math.min(s.max, Math.max(s.min, v)) : s.d; } return LOOK; }
export function resetLook() { return setLook(DEFAULTS); }
const b64 = (s) => (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64')), unb64 = (s) => (typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary'));
export function encodeLook(look = LOOK) { const o = {}; for (const s of DEFS) if (Math.abs(look[s.k] - s.d) > 1e-9) o[s.k] = +(+look[s.k]).toFixed(4); return b64(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
export function decodeLook(str) { try { let t = String(str).replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '='; const o = JSON.parse(unb64(t)); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } }
// the key light as a unit vector in view space (x right, y up, z toward the viewer): azimuth from +z toward +x
export function keyDir(az, el) { const a = az * Math.PI / 180, e = el * Math.PI / 180; return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)]; }
// the uniforms fluid-gpu.js uploads: L (key dir), A, B, C, D (vec4 each, for JADE_FS), S (vec4, for the dots)
export function uniformsOf(k = LOOK) {
  return { L: keyDir(k.keyAz, k.keyEl), A: [k.key, k.amb, k.absorb, k.scatter], B: [k.env, k.soft, k.box, k.rimStr], C: [k.rimExp, 300 / (k.specSize * k.specSize), k.specStr, k.sss], D: [k.pool, k.exposure, k.ripple, k.shadow], S: [k.glitter, k.dots, k.sparkle, k.dotSize] };
}
// ---------------------------------------------------------------- browser panel
export function initLighting(win = (typeof window !== 'undefined' ? window : null)) {
  if (!win || !win.document || win.__lighting) return win && win.__lighting;
  const doc = win.document, q = new URLSearchParams(win.location.search), KEY = 'orbLook';
  const embedded = (() => { try { return win.parent !== win; } catch (e) { return true; } })() || q.has('sync');
  let saved = null; try { saved = JSON.parse(win.localStorage.getItem(KEY)); } catch (e) { saved = null; }
  const shared = q.has('look') ? decodeLook(q.get('look')) : null;
  setLook(shared || saved || HOUSE);
  const save = () => { try { win.localStorage.setItem(KEY, JSON.stringify(LOOK)); } catch (e) { /* private mode */ } };
  if (shared) save();
  const api = { LOOK, setLook, encodeLook, decodeLook, panel: null, open: false };
  win.__lighting = api;
  if (embedded && q.get('light') !== '1') return api;   // the timeline's embed: no panel (the look still applies)
  const phone = !!win.__phone || (win.innerWidth || 1e9) <= 520, soul = q.has('live') && q.get('soul') !== '0';
  const st = doc.createElement('style');
  st.textContent = '#lkp{position:fixed;z-index:30;background:rgba(10,12,16,.92);color:#cfd8dc;font:11px/1.25 system-ui,sans-serif;border:1px solid #2a323b;border-radius:8px;padding:6px 8px 8px;overflow-y:auto;display:none;-webkit-user-select:none;user-select:none}'
    + '#lkp.desk{top:8px;left:8px;width:244px;background:rgba(10,12,16,.82);max-height:calc(100vh - 16px)}#lkp.ph{left:0;right:0;bottom:0;width:auto;max-height:38vh;background:rgba(10,12,16,.88);border-radius:12px 12px 0 0;padding-bottom:calc(10px + env(safe-area-inset-bottom))}'
    + '#lkp h4{margin:7px 0 2px;font:600 10px system-ui;letter-spacing:.08em;text-transform:uppercase;color:#7fb7a8}#lkp .r span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#lkp .r{display:grid;grid-template-columns:112px 1fr 32px;gap:4px;align-items:center;height:18px}#lkp.ph .r{height:26px;grid-template-columns:110px 1fr 40px}'
    + '#lkp input[type=range]{width:100%;margin:0;height:14px;accent-color:#5fc9ae}#lkp .v{text-align:right;color:#8fa0aa;font-variant-numeric:tabular-nums}#lkp .b{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}'
    + '#lkp button{background:#1b232b;color:#cfd8dc;border:1px solid #33404b;border-radius:5px;font:11px system-ui;padding:3px 7px;cursor:pointer}#lkp.ph button{padding:7px 10px}#lkp button:hover{background:#26323c}#lkp .t{display:flex;justify-content:space-between;align-items:center}'
    + '#lkbtn{position:fixed;left:12px;bottom:12px;z-index:9;background:rgba(20,24,30,.55);color:#9fb0b8;border:1px solid #2a323b;border-radius:11px;font:11px system-ui;padding:3px 9px;opacity:.55;cursor:pointer}#lkbtn:hover{opacity:1}';
  doc.head.appendChild(st);
  const P = doc.createElement('div'); P.id = 'lkp'; P.className = phone ? 'ph' : 'desk'; api.panel = P;
  const rows = {}, mk = (tag, txt, cls) => { const e = doc.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; };
  const head = mk('div', null, 't'); head.append(mk('b', 'Lighting')); const x = mk('button', 'close'); head.append(x); P.append(head);
  const pr = mk('div', null, 'b'); P.append(pr);
  for (const g of GROUPS) { P.append(mk('h4', g)); for (const s of DEFS.filter((d) => d.g === g)) {
    const r = mk('div', null, 'r'), inp = doc.createElement('input'), val = mk('span', null, 'v'); inp.type = 'range'; inp.min = s.min; inp.max = s.max; inp.step = s.step; r.title = s.l + ' (default ' + s.d + ')';
    inp.addEventListener('input', () => { LOOK[s.k] = +inp.value; val.textContent = fmt(s, LOOK[s.k]); save(); });
    inp.addEventListener('dblclick', () => { LOOK[s.k] = s.d; sync(); save(); });
    r.append(mk('span', s.l), inp, val); P.append(r); rows[s.k] = [inp, val]; } }
  const fmt = (s, v) => (s.step >= 1 ? String(Math.round(v)) : v.toFixed(2));
  const sync = () => { for (const s of DEFS) { const [inp, val] = rows[s.k]; inp.value = LOOK[s.k]; val.textContent = fmt(s, LOOK[s.k]); } };
  const apply = (o) => { setLook(o); sync(); save(); };
  for (const n of Object.keys(PRESETS)) { const b = mk('button', n); b.onclick = () => apply(PRESETS[n]); pr.append(b); }
  const ac = mk('div', null, 'b'), flash = (b, t) => { const o = b.textContent; b.textContent = t; setTimeout(() => { b.textContent = o; }, 1200); };
  const copy = (txt, b, done) => { const ok = () => flash(b, done); try { if (win.navigator.clipboard) { win.navigator.clipboard.writeText(txt).then(ok, () => { fall(txt); ok(); }); return; } } catch (e) { /* fall through */ } fall(txt); ok(); };
  const fall = (txt) => { const t = doc.createElement('textarea'); t.value = txt; t.style.cssText = 'position:fixed;opacity:0'; doc.body.append(t); t.select(); try { doc.execCommand('copy'); } catch (e) { /* none */ } t.remove(); };
  const bR = mk('button', 'Reset'), bC = mk('button', 'Copy settings'), bS = mk('button', 'Share link'); ac.append(bR, bC, bS); P.append(ac);
  bR.onclick = () => apply(HOUSE); bC.onclick = () => copy(JSON.stringify(LOOK, null, 1), bC, 'copied');
  bS.onclick = () => { const u = new URL(win.location.href); u.searchParams.set('look', encodeLook(LOOK)); u.searchParams.delete('light'); copy(u.toString(), bS, 'link copied'); };
  const show = (on) => { api.open = on; P.style.display = on ? 'block' : 'none'; if (on) sync(); };
  x.onclick = () => show(false); doc.body.append(P); sync();
  win.addEventListener('keydown', (e) => { if (e.key !== 'l' && e.key !== 'L') return; if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target && e.target.tagName) && e.target.type !== 'range') return; show(!api.open); });
  if (soul) { const b = mk('button', 'light'); b.id = 'lkbtn'; b.onclick = () => show(!api.open); doc.body.append(b); }
  if (q.get('light') === '1') show(true);
  api.show = show; api.apply = apply;
  return api;
}
if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__noLighting) { try { initLighting(); } catch (e) { console.error('lighting', e); } }
