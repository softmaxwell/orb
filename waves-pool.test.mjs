// node --test lab11/waves-pool.test.mjs : Steady #1 (c4): E.terms() / E.chain() are pooled (ring of 4); the output is bit-identical to the unpooled code over a 60 s replay (hash pinned from the pre-pool waves.js), and a retained result survives the next 3 calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
const W = await import(process.env.WAVES || './waves.js');
export function replayHash(W) {
  W.setTruth(true); const E = new W.WaveEngine(); E.p.omegaIdle = 0; E.p.NR = 19432; E.p.NW = 15038; E.layerTok = { core: 17235, mantle: 10341, crust: 6894, ref: 17235 }; E.layerFrac = { core: 0.5, mantle: 0.3, crust: 0.2 };
  E.p.epi = { gain: 0.17, gr: 2.35, gw: 1, tokp: 1.5, rate: 2, taper: 0, phasor: 1, endr: 1, endw: 4, swing: 2.5 };
  const h = crypto.createHash('sha256'), rep = (k, v) => (k[0] === '_' ? undefined : typeof v === 'number' && !Number.isFinite(v) ? String(v) : v), bits = (o) => JSON.stringify(o, rep);
  for (let i = 0; i < 3600; i++) { if (i % 120 === 5) E.push(i % 240 === 5 ? 'W' : 'R', E.t, 3000, 2); E.advance(1 / 60); E.pen = 0.3 + i * 0.013; const T = E.terms(); h.update(bits(T)); h.update(bits(E.chain(E.pen, T))); h.update(bits(E.chain(1.1, T))); }
  return h.digest('hex');
}
test('terms/chain output over a 60 s replay is bit-identical to the unpooled engine', () => {
  const got = replayHash(W); if (process.env.PRINT) console.log('HASH', got);
  assert.equal(got, '7aeabf88e82b75a25ca03ed701ae214d678087fef5b14d9c979e15416f4ec0f5');   // S42 repin: the arm law changed (log memory ladder, epiSum); the pooling (termRing / chain ring) is untouched (was a6153f47...)
});
test('a retained result is not overwritten by the next 3 calls', () => {
  W.setTruth(true); const E = new W.WaveEngine(); E.advance(0.5); const T = E.terms(), J = E.chain(0.4, T), s = JSON.stringify([T, J]);
  for (let i = 0; i < 3; i++) { E.advance(0.1); E.chain(0.9 + i, E.terms()); } assert.equal(JSON.stringify([T, J]), s);
});
