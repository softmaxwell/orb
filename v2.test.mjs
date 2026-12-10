// node lab11/v2.test.mjs : pure-Node tests of the ?v2=1 switch (lab11/v2.js, S15 11-20) and of the places that must stay in step with it. No browser, no sims.
//   (a) without v2 (or v2=0, a valueless v2, v2=true) the query comes back untouched   (b) v2=1 = truth lit sh shcarry shdeep phshort shbig shwave=4 + shrshare .6 + phgains 1,.8,.3,.1   (c) a flag the query sets itself wins whatever its position
//   (d) the gains belong to the short ladder (phshort=0 leaves them out)   (e) fluid-gpu.js / dash.js read their flags from v2Query and the paddle step carries the per-band gain
import fs from 'fs';
import { v2Query, V2, V2_GAINS, GEL_1208 } from './v2.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); }, rd = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const get = (s) => Object.fromEntries(v2Query(s).entries()), sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))), same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
// (a)
for (const q of ['', '?test=1', '?truth=1&sh=1&shcarry=1', '?v2=0&sh=1', '?v2&sh=1', '?v2=true', '?v2=', '?src=demo&maxdots=300000&phshort=1&shbig=1']) ok(v2Query(q).toString() === new URLSearchParams(q).toString(), `no v2 (${q || 'empty query'}): the query is returned untouched`);
// (b)
{ const g = get('?v2=1'), want = { v2: '1', relief: '3', liqwg2: '6', liqws2: '2', liqz: '0.5', truth: '1', lit: '1', sh: '1', shcarry: '1', shdeep: '1', phshort: '1', shbig: '1', shwave: '4', shrshare: '0.8', shlitm0: '0.01', shlitm1: '0.06', epipush: '1', jade: '1', hue: 'cogent', jadedots: '0.06', liquid: '1', replay: 'cc_42', from: '1595', len: '180', speed: '1', dbg: '0', phgains: '1,0.8,0.3,0.1' };
  ok(same(g, want), `v2=1: ${Object.entries(g).map(([k, v]) => k + '=' + v).join(' ')}`);
  ok(V2.shrshare === '0.8' && V2.shlitm0 === '0.01' && V2.shlitm1 === '0.06' && V2_GAINS === '1,0.8,0.3,0.1' && ['truth', 'lit', 'sh', 'shcarry', 'shdeep', 'phshort', 'shbig'].every((k) => V2[k] === '1') && V2.shwave === '4', 'the table: eight flags + ring share .6 + relief mask .01 / .06 + gains 1,.8,.3,.1');
  ok(same(get('?test=1&v2=1&src=demo'), { test: '1', v2: '1', src: 'demo', ...Object.fromEntries(Object.entries(want).filter(([k]) => k !== 'v2')) }), 'v2=1 keeps the other flags of the query (test, src) and adds the v2 ones'); }
// (c)
ok(get('?v2=1&shwave=0').shwave === '0' && get('?shwave=0&v2=1').shwave === '0', 'v2=1&shwave=0 and shwave=0&v2=1: the wave presets are off, whatever the order');
ok(get('?v2=1&shrshare=1').shrshare === '1' && get('?v2=1&shrshare=0.8').shrshare === '0.8', 'v2=1&shrshare=1 / .8: the ring share flips back');
ok(get('?v2=1&shlitm0=0.03&shlitm1=0.12').shlitm0 === '0.03' && get('?v2=1&shlitm0=0.03&shlitm1=0.12').shlitm1 === '0.12', 'v2=1&shlitm0=.03&shlitm1=.12: the S12 relief mask is one query away');
ok(get('?v2=1&phgains=1,1,1,1').phgains === '1,1,1,1' && get('?v2=1&phgains=0.5').phgains === '0.5', 'v2=1&phgains=1,1,1,1: the gains flip off (and any other list is kept as written)');
ok(['truth', 'lit', 'sh', 'shcarry', 'shdeep', 'phshort', 'shbig', 'shwave'].every((k) => get(`?v2=1&${k}=0`)[k] === '0' && Object.keys(V2).filter((j) => j !== k).every((j) => get(`?v2=1&${k}=0`)[j] === V2[j])), 'each of the eight flags can be switched off on its own, the rest stays on');
ok(same(sorted(get('?v2=1&shrshare=1&phgains=1,1,1,1')), sorted({ v2: '1', ...V2, shrshare: '1', phgains: '1,1,1,1' })), 'v2=1&shrshare=1&phgains=1,1,1,1 = the eight flags with the ring share 1 and unit gains (the build before the v2 defaults)');
ok(V2.epipush === '1' && get('?v2=1').epipush === '1' && get('?v2=1&epipush=0').epipush === '0' && get('?epipush=0&v2=1').epipush === '0' && same(get('?v2=1&epipush=0'), { ...get('?v2=1'), epipush: '0' }), 'S29: v2=1 switches epipush on, v2=1&epipush=0 (either order) is the build before, nothing else changes');
// (d)
ok(!('phgains' in get('?v2=1&phshort=0')) && get('?v2=1&phshort=0').phshort === '0' && get('?v2=1&phshort=0&phgains=1,.8,.3,.1').phgains === '1,.8,.3,.1', 'phshort=0: no gain default (the legacy ladder keeps unit gains); an explicit phgains is still taken');
// (e) the pages and the paddle step (source level: the page itself is checked in a browser by shots/s28-v2/)
{ const f = rd('./fluid-gpu.js'), d = rd('./dash.js'), fe = rd('./feeds.js');
  ok(/import \{ v2Query \} from '\.\/v2\.js'/.test(f) && /const QS = v2Query\(location\.search\)/.test(f) && !/new URLSearchParams\(location\.search\), num/.test(f), 'fluid-gpu.js reads every orb flag from v2Query (index.html and feeds.html both create the orb there)');
  ok(/import \{ v2Query \} from '\.\/v2\.js'/.test(d) && /const TRUTH_Q = v2Query\(\)\.get\('truth'\) === '1'/.test(d) && !/\/\[\?&\]truth=1\//.test(d), 'dash.js decides ?truth=1 (the wave engine idle constants) through v2Query');
  ok(/createFluidOrb/.test(fe) && !/truth/.test(fe), 'feeds.js has no flag of its own that v2 sets: its orb comes from fluid-gpu.js');
  ok(/const q2 = new URLSearchParams\(location\.search\); q2\.set\('src', k\); history\.replaceState\(null, '', '\?' \+ q2\)/.test(fe) && !/replaceState\(null, '', '\?src=' \+ k/.test(fe), 'feeds.html: a panel button keeps the other params of the query (v2=1 ...), the panels made after the click read location.search when their orb is built');
  ok(/PHs\.Om\[k\] \+= \(PHc\.gains\[k\] \* s - PHs\.Om\[k\]\) \* \(1 - Math\.exp\(-dt \/ PHc\.tau\[k\]\)\)/.test(f) && /gain: PHc\.gains\.slice\(\)/.test(f) && /\bph: \{[^}]*?tau: \[1\.5, 8, 40, 200\], gains: \[1, 1, 1, 1\],/.test(f) && /PHc\.gains = QS\.has\('phgains'\)/.test(f), 'stepPhys: Om_k += (gain_k s - Om_k)(1 - exp(-dt / tau_k)); GPU.ph.gains default 1,1,1,1 beside the legacy tau; PHc.gains set per orb after the copy; physState().gain'); }
console.log(bad ? `V2 TESTS FAILED (${bad})` : 'v2 tests ok'); if (bad) process.exit(1);
// (timeline) the default replay applies only when neither replay= nor trace= is given
ok(['relief', 'kick', 'kickhold', 'liqwg2', 'liqws2', 'liqz', 'putty', 'puttytau'].every((k) => get('?v2=1&sync=1')[k] === GEL_1208[k]) && get('?v2=1&sync=1&liqz=0.5').liqz === '0.5' && get('?v2=1').liqz === '0.5' && !get('?v2=1').putty, '12-09: v2=1 = held honey; sync=1 (the timeline and its checkpoints) keeps the 12-08 gel unless a key is given');
ok(get('?v2=1').replay === 'cc_42' && get('?v2=1&replay=cc_08').replay === 'cc_08' && !('replay' in get('?v2=1&trace=game-75527e70093b')) && get('?v2=1&trace=game-75527e70093b').trace === 'game-75527e70093b', 'v2 default replay only without replay= / trace=');
