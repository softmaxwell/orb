// node lab11/timeline-snap.test.mjs : EXACT SEEK of the timeline's ?sync=1 orb (waves.js / fluid-gpu.js / surface-sh.js / states.js snapshot + restore, timeline-ff.js checkpoints). Pure Node: the REAL fluid-gpu.js orb runs on a mock WebGL context (orb-node.mjs),
// so its CPU simulation (swirl bands, paddle phases, skin, crest rings, dye puffs, token ledger, working states ...) steps for real; the dots' GPU textures do nothing (and never feed the CPU state back).
//  seek(t) = restore the nearest checkpoint at or before t (or continue a clean live state) and step on in fixed 1/60 s steps; it must equal a STRAIGHT replay from the session start to t over the WHOLE state tree (tolerance 1e-9; the code is deterministic: expect 0).
//  Two sessions, several t, backwards / forwards seeks, a pause, and a free-play (variable dt) detour before a seek. Also: a negative control (a restore that skips the chain frame must differ: the test can see an omission) and the ledger-after-reset fix.
//  V=1 prints per-group numbers; the cost lines (memory, build time, seek latency) are always printed.
import fs from 'fs';
import { makeRig } from './orb-node.mjs'; import { maxDiff, approxBytes } from './snapshot.js'; import * as F from './timeline-ff.js'; import { ledgerOf } from './debugstate.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); };
const here = new URL('./', import.meta.url).pathname, HORIZON = +(process.env.HORIZON || 45), TOL = 1e-9;
const sub = (s, k) => k.split('.').reduce((a, x) => a && a[x], s);
const groups = { 'engine (arm / core phases, events, EMAs)': 'E', 'swirl bands + paddle phases': ['orb.band', 'orb.omL', 'orb.PHs', 'orb.evs'], 'dye puffs + emitters + veins': ['orb.JT', 'orb.VW'], 'ring bank + skin (surface modes, frame, drive)': ['orb.pulses', 'orb.ringLog', 'orb.surf', 'orb.shc', 'orb.EPS', 'orb.DFS'], 'token ledger + queue + scale': ['orb.ledger', 'orb.queue', 'orb.sc', 'orb.layerFrac'], 'working-state driver': 'orb.std', 'chain frame + player': ['basis', 'sp'] };
function groupDiffs(a, b) { const r = {}; for (const [name, ks] of Object.entries(groups)) { let d = 0, at = ''; for (const k of [].concat(ks)) { const o = maxDiff(sub(a, k), sub(b, k)); if (o.d > d) { d = o.d; at = k + o.at; } } r[name] = { d, at }; } return r; }
function seek(R, ck, st, t) {   // exactly replay.js goTo's plan + chunk loop (no async)
  const plan = F.planSeek({ ck, SP: R.SP, t, clean: st.clean, msStep: 0.001 }); if (plan.how === 'approx') throw new Error('unexpected approx');
  const t0 = performance.now(); let tr = 0, nr = 0; if (plan.how === 'restore') { R.restore(plan.ck.snap); tr = performance.now() - t0; }
  st.clean = true; let steps = 0;
  while (R.SP.stepsTo(t) > 0) { const k = F.chunkSteps(R.SP, ck, t, 90, true); for (let j = 0; j < k; j++) R.update(F.FF_DT); steps += k; if (ck.due(R.SP.t)) { const a = performance.now(); ck.add(R.SP.t, R.snap()); st.snapMs += performance.now() - a; nr++; } }
  return { how: plan.how, ckT: plan.ck && plan.ck.t, steps, restoreMs: tr, totalMs: performance.now() - t0, made: nr };
}
const costs = [];
for (const id of ['2052fff1b8e8', 'cc_04']) {
  const tr = JSON.parse(fs.readFileSync(here + 'traces/' + id + '.json', 'utf8')), calls = tr.calls, T = [7.31, 23.93, 31.47, 38.61, HORIZON - 0.78];   // non-integer step counts: no float tie at a step boundary
  // A: the straight replay, its state captured on the way
  const A = await makeRig(calls); A.begin(0); const ref = {}; let tA = performance.now(); for (const t of T) { A.run(t); ref[t] = A.state(); } const straightMs = performance.now() - tA;
  // B: the checkpointed orb
  const B = await makeRig(calls), ck = F.createCheckpoints(), st = { clean: true, snapMs: 0 }; B.begin(0); ck.add(0, B.snap());
  const cmp = (t, how, label) => { const d = maxDiff(B.state(), ref[t]), g = groupDiffs(B.state(), ref[t]); ok(d.d <= TOL, `${id}: ${label} t=${t} (${how.how}${how.ckT != null ? ' from ' + how.ckT.toFixed(2) + ' s' : ''}, ${how.steps} steps) = the straight replay, worst difference ${d.d} ${d.d ? d.at : ''}`); if (process.env.V) for (const [n, v] of Object.entries(g)) console.log(`      ${n}: ${v.d}`); return d.d; };
  let r = seek(B, ck, st, T[4]); cmp(T[4], r, 'first fast-forward (builds the checkpoints)'); const buildMs = r.totalMs;
  ok(ck.n >= 4 && Math.abs(ck.list[1].t - ck.every) < 0.05, `${id}: checkpoints every ${ck.every} s: ${ck.list.map((c) => c.t.toFixed(1)).join(' ')}`);
  r = seek(B, ck, st, T[0]); cmp(T[0], r, 'seek BACK'); const rb = r;
  r = seek(B, ck, st, T[2]); cmp(T[2], r, 'seek FORWARD');
  r = seek(B, ck, st, T[1]); cmp(T[1], r, 'seek back again');
  // a pause: nothing steps (no pump, no advance); then the resume = a seek forward continues the frozen state
  const frozen = B.state(); for (let k = 0; k < 120; k++) { /* paused page: update() is not called */ } ok(maxDiff(B.state(), frozen).d === 0, `${id}: a pause (120 idle frames) does not move the state`);
  r = seek(B, ck, st, T[3]); cmp(T[3], r, 'after the pause, seek forward');
  // free play at the page's own variable dt makes the state dirty: the next seek restores a checkpoint instead of continuing it
  for (let k = 0; k < 140; k++) B.update(0.0213 + 0.004 * Math.sin(k)); st.clean = false;
  r = seek(B, ck, st, T[3]); ok(r.how === 'restore', `${id}: after free play the seek RESTORES a checkpoint (${r.how})`); cmp(T[3], r, 'after free play (variable dt)');
  r = seek(B, ck, st, T[1]); cmp(T[1], r, 'seek back after the detour');
  // the negative control: a restore that forgets the chain frame is NOT exact (the comparison can see an omission)
  { const C = await makeRig(calls); C.begin(0); const c = ck.nearest(T[2]); C.restore(c.snap); for (const k of Object.keys(C.basis)) delete C.basis[k]; C.run(T[2]); const d = maxDiff(C.state(), ref[T[2]]).d; ok(d > 1e-6, `${id}: negative control: a restore without the chain frame differs by ${d.toExponential(2)} (the test would see an omission)`); }
  const per = ck.bytes / ck.n, msStep = straightMs / A.SP.stepsTo ? 0 : 0, steps = Math.round(HORIZON * 60);
  costs.push({ id, n: ck.n, kB: per / 1024, buildExtraMs: st.snapMs / (ck.n - 1), restoreMs: rb.restoreMs, stepMs: straightMs / Math.round(T[4] * 60), seekBackMs: rb.totalMs, seekSteps: rb.steps });
}
// the debug ledger keeps recording after a hard reset (the old reset deleted the engine's push wrapper: the working states then saw an empty history)
{ const R = await makeRig(JSON.parse(fs.readFileSync(here + 'traces/cc_04.json', 'utf8')).calls); const L = ledgerOf(R.E); R.begin(0); R.run(5); const before = L.a.length; R.begin(0); ok(L.a.length === 0, 'hardResetEngine clears the ledger'); R.run(5); ok(L.a.length === before && before > 0, `the ledger records again after a hard reset (${L.a.length} entries, ${before} before)`); }
for (const c of costs) console.log(`COST ${c.id}: checkpoint ${c.kB.toFixed(0)} KB each (${c.n} saved at ${F.CK_EVERY} s); snapshot ${c.buildExtraMs.toFixed(1)} ms each; restore ${c.restoreMs.toFixed(1)} ms; a seek back to 7 s = restore + ${c.seekSteps} steps ${c.seekBackMs.toFixed(0)} ms (${c.stepMs.toFixed(1)} ms per engine step in Node on the mock GL)`);
console.log(bad ? `FAILED ${bad}` : 'timeline-snap ok'); process.exit(bad ? 1 : 0);
