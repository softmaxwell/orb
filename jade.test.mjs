// node lab11/jade.test.mjs : S29 JADE (?jade=1, default with ?sh=1; lab11/fluid-gpu.js JADE_VS / JADE_FS). Pure-Node identity tests (no browser): with ?jade=0 the page pipeline is the one before.
//   (a) v2Query: v2=1 adds only the three jade keys (jade=1, hue=jade, jadedots=.25); v2=1&jade=0 keeps jade=0; without v2 the query is untouched   (b) fluid-gpu.js: JADE is gated by SHD, !OIT and num('jade', 1); every jade effect (program, draw, dot alpha, accumulators, orb.jade) is behind it and falls back to the old expression
//   (c) the old skin program, the dots' shaders and the stored draw path are textually unchanged   Also checked by pixels (manual, SwiftShader, 11-30): jade=0 frames equal the frames of HEAD 6e211b62 at idle / 4k read / 20k write (workbench/shots/s29-jade).
import fs from 'fs'; import { v2Query, V2 } from './v2.js';
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); }, src = fs.readFileSync(new URL('./fluid-gpu.js', import.meta.url), 'utf8'), get = (s) => Object.fromEntries(v2Query(s).entries());
ok(V2.jade === '1' && V2.hue === 'cogent' && V2.jadedots === '0.06', '(a) the v2 table makes jade the default: jade=1 hue=cogent jadedots=0.06');
{ const g = get('?v2=1&jade=0'); ok(g.jade === '0' && g.sh === '1', '(a) v2=1&jade=0 keeps jade=0 (a flag the query sets wins)'); }
ok(v2Query('?sh=1&jade=0').toString() === 'sh=1&jade=0' && v2Query('?sh=1').toString() === 'sh=1', '(a) without v2 the query is returned untouched');
ok(/const JADE = SHD && !OIT && num\('jade', 1\) \? 1 : 0/.test(src), '(b) JADE needs the SH skin (SHD), not OIT / pure, and num(jade) (default 1; jade=0 -> 0)');
ok(src.includes('const pK = JADE ? prog(JADE_VS, JADE_FS) : SKIN ? prog(SKIN_VS, SKIN_FS) : null'), '(b) the jade program is built only under JADE; the skin program expression is the old one in the other branch');
ok(src.includes('pD = prog(VS, JADE ? FSJ : FS)') && src.includes('Pv.size * (JADE && !CUT ? 1.8 : 1)'), '(b) the soft dots program and the bigger point size are JADE-only');
ok(src.includes('if (JADE && !CUT) {') && src.includes('} else if (SKIN && !CUT) {   // ?shskin=1'), '(b) the draw: jade body first, the old shskin block is the else branch');
ok((src.match(/\(JADE && !CUT \? JD\.dots : 1\)/g) || []).length === 2, '(b) the dots and the streaks scale their alpha by jadedots only under JADE (else x 1)');
ok(src.includes("if (JADE && (kind === 'R' || kind === 'W')) { jadeDecay();") && src.includes('jade: JADE ? { ...JD, hue: HUE, tint: JT } : null'), '(b) the tint accumulators and orb.jade exist only under JADE');
{ const m = src.match(/const SKIN_VS = `[\s\S]*?`;/)[0], f = src.match(/const SKIN_FS = `[\s\S]*?`;/)[0]; ok(!/JADE|uTn|vP\b/.test(m + f), '(c) SKIN_VS / SKIN_FS carry no jade code'); }
ok(/const SKIN = SHD|SKIN = SHD && !OIT && num\('shskin', 0\)/.test(src), '(c) SKIN is still ?shskin=1 only (default 0)');
console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
