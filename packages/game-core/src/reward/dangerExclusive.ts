import type { Equipment, PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { generateSignature, recordNamedLoot } from '../equipment/sourceLoot.js';
import {
  dangerExclusiveItemLevel, dangerExclusiveRarityWeights, DANGER_EXCLUSIVE_REPEAT_CHANCE, regionExclusiveGear,
} from '../equipment/sourceExclusives.js';

/**
 * 险境首领专属：该档首次首领胜利必得，之后每次首领胜利按概率掉落。
 * 只在一次性结算中调用；随机数只取决于结算前种子，刷新不会重新抽取。
 */
export function grantDangerExclusive(state: PlayerState, regionOrder: number, dangerLevel: number, firstClear: boolean) {
  const def = regionExclusiveGear(regionOrder);
  if (!def) return { state, item: null as Equipment | null };
  const rng = createRng(state.seed * 31 + regionOrder * 977 + dangerLevel * 13 + 5);
  if (!firstClear && rng.next() >= DANGER_EXCLUSIVE_REPEAT_CHANCE) return { state, item: null };
  const item = generateSignature(rng, def.id, {
    itemLevel: dangerExclusiveItemLevel(regionOrder),
    rarityWeights: dangerExclusiveRarityWeights(dangerLevel),
    setIdChance: 0,
  }, true, undefined, true);
  const discoveredNamedGearIds = recordNamedLoot(state, [item]);
  return { state: { ...state, inventory: [...state.inventory, item], discoveredNamedGearIds, seed: state.seed + 1 }, item };
}
