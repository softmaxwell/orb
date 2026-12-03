// lab11/minimal.js: proof-1202 c2 Codex Glance #7. With the F3 overlay OFF, the v2 default presentation is MINIMAL: only the orb (and its chain) plus a tiny "F3 details" hint. The control panel, numeric readouts (hud),
// inset, chart, legend, side diagram and term bars are hidden unless ?ui=1. Pure helpers: dash.js applies them; minimal.test.mjs checks them. (Test mode ?test and non-v2 pages are untouched.)
export const minimalUi = (search = '') => { const q = new URLSearchParams(search); return !!+q.get('v2') && q.get('ui') !== '1' && !q.has('test'); };
export const MINIMAL_P = { chart: 0, inset: 0, legend: 0, side: 0, spec: 0, hud: 0, joints: 0 };   // the page's checkbox ids forced off
export const MINIMAL_CSS = '#panel,#hud,#edBanner,#help,#tip,#nogl:empty{display:none!important}#app{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr)!important}#stage{box-shadow:none!important}'
  + '#f3hint{position:fixed;left:8px;bottom:6px;z-index:5;font:10px ui-sans-serif,system-ui,sans-serif;color:rgba(255,255,255,.45);cursor:pointer;user-select:none}#f3hint:hover{color:rgba(255,255,255,.85)}';
export function applyMinimal(doc, P, getOverlay) {   // doc = document; P = the page's parameter object; getOverlay() = window.__overlay (or undefined)
  const st = doc.createElement('style'); st.textContent = MINIMAL_CSS; doc.head.appendChild(st); Object.assign(P, MINIMAL_P);
  const h = doc.createElement('div'); h.id = 'f3hint'; h.textContent = 'F3 · details (4 views)'; h.title = 'F3 opens the details overlay (4 views: Glance, Details, Why, Help) (add ?ui=1 for the full control panel)'; h.onclick = () => { const o = getOverlay(); if (o && o.setView) o.setView(1); else if (o && o.setTier) o.setTier(2); }; doc.body.appendChild(h);
  return { hint: h, sync() { const o = getOverlay(), on = !!(o && o.tier > 0); if (h.style.display !== (on ? 'none' : '')) h.style.display = on ? 'none' : ''; } };
}
