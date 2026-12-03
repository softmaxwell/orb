// node lab11/game-adapter.test.mjs : game traces adapt to replay calls; real traces play through buildPlan; no sizes invented; names are strict.
import assert from 'node:assert'; import fs from 'node:fs'; import { adaptGame, isGameName, gameUrl } from './game-adapter.js'; import { buildPlan, cleanName } from './replay.js';
assert(isGameName('game-0123456789ab') && !isGameName('game-xyz') && !isGameName('../game-0123456789ab') && !isGameName('cc_04'));
assert.equal(gameUrl('game-0123456789ab'), '../dataset/traces/game-0123456789ab.json'); assert.equal(cleanName('GAME-0123456789ab'), 'game-0123456789ab');
const tr = { calls: [{ t: 0, dur_ms: 500, tier: 'controller', act: 'hold', result: 'none', evidence: 'none', n: 3, joined: false }, { t: 800, dur_ms: 12699, dur_modeled: true, tier: 'deep', act: 'run', result: 'none', evidence: 'none', n: 1, joined: false },
  { t: 20000, dur_ms: 3000, tier: 'deep', act: 'run', result: 'ok', evidence: 'task_ok', n: 1, joined: true, llm: { user: 400, client_data: 800, context: 1200, instructions: 400, ms: 3000 } }] };
const a = adaptGame(tr); assert.equal(a.calls.length, 3);
assert.deepEqual(a.calls.map((c) => c.prefill), [0, 0, 0], 'no token sizes are ever taken from a game event (sizes are action-equivalents)'); assert(a.calls.every((c) => c.output > 0 && c.est === true && c.action_sized));
assert.equal(a.calls[1].tier, 'deep'); assert.equal(a.calls[1].dur_modeled, true); assert.equal(a.calls[0].tools[0].name, 'hold');
assert.equal(adaptGame(null).calls.length, 0); assert.equal(adaptGame({ calls: [{ t: 1, act: '../x' }] }).calls[0].tool, 'x');
assert.equal(buildPlan(a.calls).plan.length, 3, 'plays through replay.buildPlan: every game event is action-sized, so each makes one phase');
const dir = new URL('../dataset/traces/', import.meta.url), fs_ = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^game-[0-9a-f]{12}\.json$/.test(f)) : [];
for (const f of fs_.slice(0, 3)) { const g = adaptGame(JSON.parse(fs.readFileSync(new URL(f, dir)))); assert(g.calls.length > 0 && buildPlan(g.calls).plan.length > 0, f);   /* truth fix #1: unsized game events make no phases (nothing invented); sized ones keep theirs */ }
console.log(`game-adapter ok (${fs_.length} real traces present, 3 played)`);
// action-sized magnitudes (GAME-TRACE.md "Action magnitude"): non-empty, follow the table, never token-labelled; a zero-size CODING trace still plays nothing
{ const { actionAE, AE, REFLEX_SCALE, FAIL_SCALE, kindOf, GAME_SIZE_TEXT, GAME_BADGE_TEXT } = await import('./game-adapter.js');
  const near = (a, b) => assert(Math.abs(a - b) < 0.011, `${a} vs ${b}`);
  near(actionAE({ tier: 'deep', act: 'run', dur_ms: 12699 }), 8 + 0.5 * 12.699);
  near(actionAE({ tier: 'fast', act: 'dig', dur_ms: 977 }), 8 + 0.5 * 0.977);   // brain decisions are think events whatever the act
  near(actionAE({ tier: 'controller', act: 'hold', dur_ms: 2000 }), (1 + 0.5 * 2) * REFLEX_SCALE);
  near(actionAE({ tier: 'controller', act: 'dig', dur_ms: 2000, result: 'ok' }), (3 + 2) * REFLEX_SCALE);
  near(actionAE({ tier: 'controller', act: 'dig', dur_ms: 2000, result: 'error' }), (3 + 2) * REFLEX_SCALE * FAIL_SCALE);
  assert.equal(kindOf({ tier: 'controller', act: 'place' }), 'building'); assert.equal(kindOf({ tier: 'controller', act: 'craft' }), 'crafting'); assert.equal(kindOf({ tier: 'controller', act: 'walk_to', obs: { dmg: 2 } }), 'combat'); assert.equal(kindOf({ tier: 'controller', act: 'hold' }), 'movement');
  assert(AE.think && AE.chat && AE.combat && AE.mining);
  const g = adaptGame({ calls: [{ t: 0, tier: 'controller', act: 'hold', dur_ms: 500 }, { t: 1000, tier: 'deep', act: 'run', dur_ms: 12699, dur_modeled: true }] });
  assert(g.action_sized && g.calls.every((c) => c.action_sized && c.prefill === 0 && c.output > 0 && c.ae > 0));
  const pl = buildPlan(g.calls); assert.equal(pl.plan.length, 2, 'game events play (non-empty)'); assert(pl.actionSized && pl.plan.every((p) => p.action_sized && p.k === 'W' && p.ae > 0));
  assert(pl.plan[1].ae > pl.plan[0].ae * 10, 'a deep think outweighs a reflex tick');
  assert.equal(buildPlan([{ t: 0, dur_ms: 500, prefill: 0, output: 0, est: true, tools: [] }]).plan.length, 0, 'a zero-size CODING trace plays nothing (903de534 rule kept)');
  assert(!/token/i.test(GAME_SIZE_TEXT.replace('no token sizes', '')) && /no token sizes/.test(GAME_SIZE_TEXT) && /action-sized \(no LLM sizes\)/.test(GAME_BADGE_TEXT)); }
console.log('game action-sized ok');
