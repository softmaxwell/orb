// lab11/ctxradius.js: the orb's SIZE = CONTEXT HELD (slow), declared (truth fix #2, factcheck-codex; v2 spec: volume = context held). Pure, no DOM.
// The physical token ledger gives a cube-root volume ratio Rscale (clamped .6..1.6, fluid-gpu.js ledgerLut). Under liquid the body follows 1 + share (Rscale - 1) with an e-fold of tau seconds.
// DECLARED BUDGET: one event moves the global radius by at most BUDGET.perSecond (1 % of R) in the first second, and by at most BUDGET.steadyNominal (5 % of R) at rest, for the nominal context (>= NOMINAL_CTX tokens held). Below that the clamp bounds it by share * .6 = 15 %, slew <= 15 % / tau = 0.6 % per second.
export const CTX_RADIUS = { share: 0.25, tau: 25, min: 0.6, max: 1.6 };
export const BUDGET = { perSecond: 0.01, steadyNominal: 0.05 }, NOMINAL_CTX = 30000, MAX_EVENT_TOK = 20000;
export const ctxRadius = (Rscale) => 1 + CTX_RADIUS.share * (Rscale - 1);
export const ctxScale = (V, Vref) => Math.min(CTX_RADIUS.max, Math.max(CTX_RADIUS.min, Math.cbrt(V / Vref)));
export const SIZE_LABEL = 'size = context held (slow)';
// the radius contribution of ONE event of `tok` tokens on a context of `ctx` tokens (all fresh, vEff = 1): steady state and the first second
export function eventRadius(tok, ctx) { const steady = ctxRadius(ctxScale(ctx + tok, ctx)) - 1; return { steady, firstSecond: steady * (1 - Math.exp(-1 / CTX_RADIUS.tau)) }; }
