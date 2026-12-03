// node lab11/steady2.test.mjs : proof-1202 c2 STEADY (sim) #1: chainGeom's output rows are pooled + double-buffered, output identical to the allocating version.
//   GOLDEN = sha1 of the JSON of every frame's geometry (pts rows, tipV, tipOmega, tip, omega, arms) from the pre-pool chainGeom (commit dfc5239d); LAB=<dir/> runs another tree.
import { fileURLToPath } from 'url'; import crypto from 'crypto';
const A = process.env.LAB || fileURLToPath(new URL('./', import.meta.url)); const W = await import(A + 'waves.js'), C = await import(A + 'chain3d.js'), D = await import(A + 'dots.js');
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
W.setTruth(true); const E = new W.WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; E.layerTok = { core: 17235, mantle: 10341, crust: 6894, ref: 17235 }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 };
E.p.epi = { gain: 0.17, gr: 2.35, gw: 1, tokp: 1.5, rate: 2, taper: 0, phasor: 1, endr: 1, endw: 4, swing: 2.5 }; const basis = {}, h = crypto.createHash('sha1'); let prevRef = null, prevSnap = null, alias = 0, frames = 0;
for (let f = 0; f < 900; f++) { if (f % 120 === 5) E.push(f % 240 < 120 ? 'W' : 'R', E.t, 3000 + 400 * f, 2); E.advance(1 / 60);
  const g = C.chainGeom(E, [0, 0.94, 0.34], basis, { rest: D.REST, edgeAt: () => D.REST * 0.97, reach: 0.79, tilt: true, scale: 1, epi: { cap: 2.2, gmax: 4, pole: 1 } }), snap = JSON.stringify({ rows: [...g].map((r) => [r.p, r.v, r.len]), tipV: g.tipV, tipOmega: g.tipOmega, tip: g.tip, omega: g.omega, arms: g.arms.map(({ wAct, wActArm, ...r }) => r) });
  if (prevRef && JSON.stringify({ rows: [...prevRef].map((r) => [r.p, r.v, r.len]), tipV: prevRef.tipV, tipOmega: prevRef.tipOmega, tip: prevRef.tip, omega: prevRef.omega, arms: prevRef.arms.map(({ wAct, wActArm, ...r }) => r) }) !== prevSnap) alias++;   // last frame's geometry must still read what it read then (lastGeom never aliases the current one)
  h.update(snap); prevRef = g; prevSnap = snap; frames++; }
const sha = h.digest('hex'); console.log('  sha1', sha);
ok(sha === '348987cbc65675b9b1c4ac27c6b37815552cad16',   /* S42 repin: the arm law changed (log memory ladder, waves.js epiSum); chain3d.js and the pools are untouched (was 82630b65... from dfc5239d) */ `output identical to the allocating chainGeom over ${frames} frames`); ok(alias === 0, `the previous frame's geometry is untouched by the next call (${alias} aliasing frames)`);
// ---- #10 name normalisation, #7 frame guard
{ const R = await import(A + 'replay.js'); if (R.cleanName) { ok(R.cleanName('CC_04') === 'cc_04' && R.cleanName('../../Etc/passwd') === 'etcpasswd' && R.cleanName('a b$c-D_9') === 'abc-d_9' && R.cleanName(null) === '', '#10 replay name: lower-cased, only [a-z0-9_-]'); } else ok(false, '#10 cleanName exported (before the fix: uppercase kept)');
  const G = await import(A + 'frameguard.js').catch(() => null); if (!G) ok(false, '#7 frameguard.js (before the fix: no try/catch around update/render)'); else { let t = 0, notes = [], logs = 0; const g = G.makeGuard({ note: (s) => notes.push(s), log: () => logs++, now: () => t, every: 2000, hold: 3000 }); let calls = 0;
    for (let i = 0; i < 500; i++) { t = i * 16; g.run(() => { calls++; if (i < 200) throw new Error('boom ' + i); }); }
    ok(calls === 500 && g.errors === 200, '#7 a throwing frame never stops the loop: all 500 frames ran, 200 errors survived'); ok(logs <= 3 && logs >= 1, `#7 logging is rate-limited: ${logs} log lines for 200 errors in 3.2 s`);
    ok(notes[0] === 'render error: boom 0' && notes[notes.length - 1] === '', '#7 a "render error: <msg>" note is shown and cleared after 3 s without errors'); } }
const _ = 0; console.log(bad ? `FAILED ${bad}` : 'all ok'); process.exit(bad ? 1 : 0);
