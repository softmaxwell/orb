// node lab11/restore.test.mjs : proof-1202 final audit #6: a GL context restore keeps the activity (dye puffs / emitters, swirl events, queued deposits, ledger, clock, rng). Source-structure test (no GL in Node): the mirror is taken at 'webglcontextlost' (CPU only), restored AFTER the page's own re-apply listeners (which call orb.reset()), and covers every activity container.
import fs from 'fs'; let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m); }, src = fs.readFileSync(new URL('./fluid-gpu.js', import.meta.url), 'utf8');
const mir = src.match(/function mirror\(\) \{[^\n]*\}\n/)[0], res = src.match(/function restoreMirror\(m\) \{[\s\S]*?\n  \}\n/)[0], lost = src.match(/addEventListener\('webglcontextlost'[^\n]*/)[0], rest = src.match(/addEventListener\('webglcontextrestored'[^\n]*/)[0];
ok(!/\bgl\./.test(mir), 'mirror() makes no GL call (the context is dead when it runs; it only copies CPU state)');
for (const k of ['now', 'seq', 'rng', 'Vref', 'ledger', 'evs', 'queue', 'ringLog', 'JT', 'VW', 'axisT']) ok(new RegExp('\\b' + k + '\\b').test(mir) && new RegExp('\\b' + k + '\\b').test(res), `mirror and restoreMirror both carry ${k}`);
ok(/pf: JT\.pf\.map\(cp\)/.test(mir) && /em: JT\.em\.map\(cp\)/.test(mir), 'dye puffs and emitters are deep-copied (their direction arrays too)');
ok(lost.includes('inner.mirror()'), 'the snapshot is taken at webglcontextlost'); ok(rest.indexOf('inner = buildGLOrb') < rest.indexOf("dispatchEvent(new CustomEvent('orb-restored'") && rest.indexOf("dispatchEvent(new CustomEvent('orb-restored'") < rest.indexOf('inner.restoreMirror(snap)'), 'the new orb is built, the page re-applies its settings (orb.reset() inside), THEN the mirror is restored');
ok(/mirror, restoreMirror,/.test(src), 'the orb exports mirror / restoreMirror');
// functional: the same copy discipline on a stand-in (cp must not alias the live arrays)
const cp = (o) => ({ ...o, ...(o.d ? { d: o.d.slice() } : null) }), a = { d: [1, 0, 0], a: 2 }, b = cp(a); a.d[0] = 9; ok(b.d[0] === 1, 'a copied puff does not alias the live direction');
console.log(bad ? `${bad} FAILED` : 'all ok'); process.exit(bad ? 1 : 0);
