// lab11/game-adapter.js: OPT-IN adapter so replay.js can play game traces (dataset/traces/game-<hash>.json, format: dataset/GAME-TRACE.md).
// ?trace=game-<12 hex>  (replay.js fetches ../dataset/traces/<name>.json and maps it here). Nothing changes for ?replay=<name>.
// Mapping (pure): each game event -> one replay call { t, dur_ms, prefill:0, cached:0, output, est:true, action_sized:true, ae, tools:[{id,name}] }.
// MAGNITUDE = ACTION-EQUIVALENTS ("ae"), NOT TOKENS. The game has no LLM sizes (journal join coverage is 0), so nothing here is a token count: each event's drive comes from the action itself
// (kind, duration, result) per the ONE table in dataset/GAME-TRACE.md ("Action magnitude"), mirrored by ACTION_KIND / AE below. `output` only carries ae * AE_RENDER (an internal render scale so the
// wave engine, which sizes events in its own unit, gets a drive); it is flagged action_sized and the overlay / badge say "game actions (no token sizes)". Token traces never come through here.
export const GAME_NAME = /^game-[0-9a-f]{12}$/;
export const isGameName = (nm) => GAME_NAME.test(String(nm || ''));
export const gameUrl = (nm) => `../dataset/traces/${nm}.json`;
export const GAME_SIZE_TEXT = 'game actions (no token sizes)';
export const GAME_BADGE_TEXT = 'a block-building game session \u00b7 action-sized (no LLM sizes)';
export const AE_RENDER = 20;   // render units per action-equivalent (internal; never shown as tokens)
export const ACTION_KIND = { walk_to: 'movement', run: 'movement', stop: 'movement', hold: 'movement', equip: 'movement', open: 'movement', eat: 'movement', dig: 'mining', place: 'building', craft: 'crafting', attack: 'combat', fight: 'combat', chat: 'chat', say: 'chat' };
// kind -> [base ae, ae per second of duration]; think = deep/fast brain decisions
export const AE = { movement: [1, 0.5], mining: [3, 1], building: [3, 1], combat: [4, 1.5], crafting: [2, 0.8], chat: [1, 0.3], think: [8, 0.5] };
export const REFLEX_SCALE = 0.25, FAIL_SCALE = 0.5, AE_MAX = 60;
export const kindOf = (e) => { if (e.tier === 'deep' || e.tier === 'fast') return 'think'; const a = String(e.act || 'hold'); return (e.obs && e.obs.dmg > 0) ? 'combat' : ACTION_KIND[a] || 'movement'; };
export function actionAE(e) {   // PURE: one event -> action-equivalents (0 only for a malformed event)
  if (!e) return 0; const k = kindOf(e), [b, ps] = AE[k], s = Math.max(0, (+e.dur_ms || 0) / 1000);
  let ae = b + ps * s; if (e.tier === 'controller') ae *= REFLEX_SCALE; if (e.result === 'error' || e.result === 'cancelled' || e.result === 'timeout') ae *= FAIL_SCALE;
  return Math.min(AE_MAX, Math.round(ae * 100) / 100); }
export function adaptGame(tr) {
  const ev = tr && Array.isArray(tr.calls) ? tr.calls : [];
  const calls = ev.map((e, i) => {
    const name = String(e.act || 'hold').replace(/[^a-z_]/g, '') || 'hold', ae = actionAE({ ...e, dur_ms: Math.max(1, +e.dur_ms || 1) });
    return { t: +e.t || 0, dur_ms: Math.max(1, +e.dur_ms || 1), prefill: 0, cached: 0, output: Math.round(ae * AE_RENDER), ae, kind: kindOf(e), action_sized: true,
      est: true, dur_modeled: !!e.dur_modeled, tool: name, tools: [{ id: `c${i}_0`, name }], tier: e.tier, result: e.result, evidence: e.evidence, joined: !!e.joined, n: e.n || 1 };
  });
  return { source: 'game', synthetic: false, action_sized: true, calls, events: [], status: [] };
}
