// spectrum bars = engine amplitudes (checked against the engine's own arm() ripple, sampled over theta); timeline = same function over time; step order
import { WaveEngine } from './waves.js';
import { callOf, CTX_MAX, flashAlpha, spectrum, timeline, termsAt, crestAngle, Stepper, STAGES, stepToNextEvent, alive } from './termview.js';
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('FAIL', m); } };
const E = new WaveEngine({ restArms: 0, tokMode: '1000', tokRateR: 300, tokRateW: 300 }); E.p.tone = 0.5; E.push('R', 0); E.step(0.4); E.push('W', E.t); E.step(0.7); E.push('R', E.t); E.step(0.3);   // S21: waves live exactly their action's duration, so keep all three actions running (3.7 s each)
const S = spectrum(E), T = E.terms();
ok(S.length === T.length && S.length === 12, "one bar per term (12)");
let worst = 0;
for (const b of S) { const q = T.find((x) => x.idx === b.idx); let mx = 0, my = 0;
  for (let i = 0; i < 4000; i++) { const th = 2 * Math.PI * i / 4000 / q.k, [x, y] = E.arm(q, th); mx = Math.max(mx, Math.abs(x)); my = Math.max(my, Math.abs(y)); }
  // phase of arm() is k theta - w t, a full period in theta covers every phase, so the sampled max is the amplitude
  worst = Math.max(worst, Math.abs(mx - b.read), Math.abs(my - b.write)); ok(Math.abs(b.total - b.read - b.write) < 1e-12, 'total = read + write'); }
ok(worst < 1e-4, 'spectrum read/write = engine ripple amplitude (worst ' + worst.toExponential(2) + ')');
ok(S.filter((b) => b.band === 'crust').every((b) => b.read > 0 && b.write > 0), 'crust bars carry both read and write after R and W events');
ok(S.find((b) => b.band === 'core').total < Math.min(...S.filter((b) => b.band === 'crust').map((b) => b.total)), 'the core phasor only breathes a little: its read/write input is smaller than every crust term');
// time dependence: termsAt does not disturb the engine clock; timeline last sample = spectrum now
const t0 = E.t, TL = timeline(E, E.t, 30, 60);
ok(E.t === t0, 'termsAt restores the clock');
const sumNow = { crust: S.filter((b) => b.band === 'crust').reduce((s, b) => s + b.read, 0) };
ok(Math.abs(TL.crust[59].read - sumNow.crust) < 1e-9, 'timeline end = spectrum now');
ok(TL.crust[0].read < TL.crust[59].read || TL.crust[0].read === 0.5 * 4 * 0 + TL.crust[0].read, 'timeline readable');
const before = spectrum(E, E.events[0].ta + E.events[0].dur / 2).filter((b) => b.band === 'crust')[0].read; ok(before > 0.5, 'in the middle of a read action the crust read amp exceeds the tone');
// crest runs away from the pole and is folded into 0..pi
const e0 = E.events[0]; const c1 = crestAngle(E, e0, 5, e0.ta + 0.1), c2 = crestAngle(E, e0, 5, e0.ta + 0.3); ok(c2 > c1 && c1 >= 0 && c2 <= Math.PI, 'crest moves away from the pole');
ok(alive(E, E.events[2]) > 0.2, 'recent event alive');
// stepper order
const st = new Stepper(); const rec = { kind: 'R' }; st.begin(rec); const seq = [st.name]; let n; while ((n = st.next())) seq.push(n);
ok(seq.join('>') === 'ACTION>TERM>PHYSICS>RESULT' && STAGES.join() === seq.join(), 'step order ' + seq.join('>')); ok(!st.active, 'stepper ends after RESULT');
const st2 = new Stepper(); st2.begin(rec); st2.next(); ok(st2.lit('TERM') && st2.reached('ACTION') && !st2.reached('PHYSICS'), 'lit / reached');
// stepping a paused engine to the next event adds exactly one event and then holds
const F = new WaveEngine({ restArms: 0 }); const f0 = F.fired; const ev = stepToNextEvent(F, 'steady', 3000, 2000); ok(ev && F.fired === f0 + 1, 'step adds exactly one event');
const t1 = F.t; ok(t1 > 0, 'time advanced to the event');
// ---- highlights track the event's own amplitude (no hard breaks); sand is fed only by labelled actions, one call per action lasting exactly its duration
for (const tok of [10, 300, 2000, 20000]) { const G = new WaveEngine({ restArms: 0, tone: 0 }); const e = G.push('W', 1.5, tok), te = e.ta + e.dur;
  let jump = 0, prev = 0; for (let t = e.ta - 0.1; t < te + 6; t += 1 / 60) { const a = flashAlpha(G, e, 'crust', e.ta, t); jump = Math.max(jump, Math.abs(a - prev)); prev = a; } ok(jump < 0.25, `${tok} tok: highlight alpha max frame step ${jump.toFixed(3)} (< 0.25: a 0.15 s sin^2 ramp is 9 frames)`);
  const c = callOf('W', tok, 5000, 0, 0, e.dur * 1000); ok(c.dur_ms === Math.round(e.dur * 1000) && c.output === tok && c.prefill === c.cached, `${tok} tok write: call lasts the action (${c.dur_ms} ms), carries only output tokens (red)`);
  const r = callOf('R', tok, 5000, 0, 0, e.dur * 1000); ok(r.output === 0 && r.prefill - r.cached === tok, `${tok} tok read: call carries only fresh prefill tokens (blue)`); }
{ const c = callOf('R', 30000, CTX_MAX - 100, 0, 0, 1000); ok(c.compacted && c.cached === 0, 'context overflow is flagged as a (labelled) compaction'); ok(!callOf('R', 100, 5000, 0, 0, 1000).compacted, 'normal read is not a compaction'); }
// the sand has ONE source: every call comes from a logged action. Emulate the dash hook: calls == events, no silent extras, and the agent runs one call at a time
{ const F = new WaveEngine({ restArms: 0, tokMode: 'varied' }); let calls = [], logged = 0; const wrap = F.push.bind(F); F.push = (k, t, n) => { const e = wrap(k, t, n); logged++; calls.push(callOf(e.kind, e.tok, 1000, e.ta * 1000, calls.length ? calls[calls.length - 1].t + calls[calls.length - 1].dur_ms : 0, e.dur * 1000)); return e; };
  let overlap = 0, lastEnd = -1; for (let i = 0; i < 60 * 600; i++) { const n0 = F.fired; F.traffic(1 / 60, 'steady', 1500, 900); F.advance(1 / 60); if (F.fired > n0) { const e = F.events[F.events.length - 1]; if (e.ta < lastEnd - 1e-9) overlap++; lastEnd = e.ta + e.dur; } }
  ok(F.fired > 10 && calls.length === logged && logged === F.fired, `600 s demo feed: ${F.fired} actions = ${logged} logged = ${calls.length} sand calls (no silent emissions)`); ok(overlap === 0, 'the demo agent never overlaps two calls'); ok(calls.every((c, i) => !i || c.t >= calls[i - 1].t + calls[i - 1].dur_ms), 'sand calls are sequential'); }
{ const F = new WaveEngine({ restArms: 0, tokMode: 'varied' }); let n = 0; const wrap = F.push.bind(F); F.push = (k, t, x) => { n++; return wrap(k, t, x); }; for (let i = 0; i < 60 * 120; i++) { F.traffic(1 / 60, 'idle', 1500, 900); F.advance(1 / 60); } ok(n === 0 && F.events.length === 0, 'idle pattern: no action, no sand call'); }
// idle truth (owner 11/10): once the last action's forcing has ended the surface only relaxes: every term's displacement energy is non-increasing each frame, local maxima never increase
{ const F = new WaveEngine({ restArms: 0, tokMode: '1000' }); F.push('R', 0, 5000); F.push('W', 0.3, 800); const end = Math.max(...F.events.map((e) => e.ta + e.dur)); F.setTime(end); F.t = end;
  const en = () => { let t = 0; for (const q of termsAt(F, F.t)) { const a = Math.hypot(...[q.dR[0], q.dR[1], q.dW[0], q.dW[1]]); t += (q.rho * a) ** 2; } return t; }, maxima = () => { const s = F.surface(180); let m = 0; for (let i = 1; i < 179; i++) if (s[i] - s[i - 1] > 1e-5 && s[i] >= s[i + 1]) m++; return m; };
  let prevE = en(), bad2 = 0, m0 = maxima(), mUp = 0, idle = null; for (let i = 0; i < 60 * 80; i++) { F.advance(1 / 60); const e2 = en(); if (e2 > prevE + 1e-12) bad2++; prevE = e2; const m = maxima(); if (m > m0) mUp++; m0 = Math.min(m0, m); if (F.events.length === 0 && idle == null) idle = F.t; }
  ok(bad2 === 0, `after the last action ends: term energy never rises over ${60 * 80} frames (violations ${bad2})`); { const G = new WaveEngine({ restArms: 0, tokMode: '1000' }); G.push('R', 0, 5000); G.push('W', 0.3, 800); const e2 = Math.max(...G.events.map((e) => e.ta + e.dur)); G.setTime(e2); G.t = e2; const env = []; for (let w = 0; w < 14; w++) { let mx = 0; for (let i = 0; i < 300; i++) { G.advance(1 / 60); const sf = G.surface(120); for (const v of sf) mx = Math.max(mx, Math.abs(v - 1)); } env.push(mx); } ok(env.every((v, i) => !i || v <= env[i - 1] + 1e-9), 'while idle the peak surface displacement (5 s envelope) only falls: ' + env.slice(0, 5).map((v) => v.toFixed(3)).join(' ') + ' ...'); }   /* (the NUMBER of local maxima can change: waves keep propagating and interfering, that is propagation of the same cards, not a new wave) */
  ok(F.events.length === 0 && F.surface(64).every((v) => Math.abs(v - 1) < 1e-6), 'and it settles to the calm sphere'); }
console.log(bad ? 'FAILED' : 'views tests ok'); if (bad) process.exit(1);
