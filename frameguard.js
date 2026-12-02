// proof-1202 c2 Steady #7: the frame loop's try/catch, pure so it is testable in Node. guard(body, o) runs body(); on a throw it keeps the loop alive (the caller re-requests the frame), sets a small
// 'render error: <msg>' note through o.note(text) (cleared after o.hold ms without an error) and logs at most once per o.every ms through o.log (default console.error).
export function makeGuard({ note = () => {}, log = (...a) => console.error(...a), now = () => Date.now(), every = 2000, hold = 3000 } = {}) {
  let lastLog = -Infinity, lastErr = -Infinity, shown = false, errors = 0, logged = 0;
  return {
    run(body) { try { body(); } catch (e) { errors++; const t = now(); lastErr = t; if (t - lastLog >= every) { lastLog = t; logged++; log('[dash] frame error', e); } note('render error: ' + String((e && e.message) || e).slice(0, 120)); shown = true; return false; }
      if (shown && now() - lastErr >= hold) { shown = false; note(''); } return true; },
    get errors() { return errors; }, get logged() { return logged; },
  };
}

// proof-1202 c4 Steady #7: after a GL context loss the orb is rebuilt (fluid-gpu.js createGLOrb) with a blank state. The rebuilt orb announces itself with a bubbling 'orb-restored' event on its canvas (NEEDS(render): the emitter);
// onOrbRestore(target, replay, note) runs replay() (the page's startup calls: orb.setTraffic(trafficOf(), true), orb.set(P), orb.reset(), ...) on every such event and says so through note(). A throwing replay is contained (a note, the page keeps running).
export function onOrbRestore(target, replay, note = () => {}) {
  if (!target || typeof target.addEventListener !== 'function') return () => {};
  const h = (ev) => { try { replay(ev); note('GPU reset: settings re-applied'); } catch (e) { note('GPU reset: re-apply failed (' + String((e && e.message) || e).slice(0, 80) + ')'); } };
  target.addEventListener('orb-restored', h); return () => target.removeEventListener('orb-restored', h);
}
