import { deployedHasT3 } from '../equipment/loadout.js';
import { createRng } from '../shared/rng.js';
import type { PlayerState } from '../shared/types.js';

/** 单次星尘产出区间（控产：约日 2 次 ≈ 20 尘级） */
export const STARDUST_REALM_RANGE: [number, number] = [8, 12];

export type StardustRealmResult = {
  ok: true;
  state: PlayerState;
  gainedStardust: number;
};

/**
 * 历史兼容薄壳：已统一转产灵石（不再写入退役星尘或寻访缘分）。
 */
export function runStardustRealm(state: PlayerState): StardustRealmResult {
  const rng = createRng(state.seed + (state.wins + 1) * 17 + state.inventory.length * 3);
  const [lo, hi] = STARDUST_REALM_RANGE;
  const gainedStardust = Math.round(
    rng.int(lo, hi) * (deployedHasT3(state, 'fx_star_dust') ? 1.1 : 1),
  );
  const next = { ...state, gold: state.gold + gainedStardust * 8, seed: state.seed + 1 };
  return { ok: true, state: next, gainedStardust };
}
