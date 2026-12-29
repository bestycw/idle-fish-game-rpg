import type { PlayerState } from '../shared/types.js';
import { getProgress, isOwned } from '../character/growth.js';
import { normalizeFormation } from '../formation/formation.js';
import { gearDungeonScaleChapterCleared } from '../chapter/powerSpine.js';
import { getGearDungeon, itemLevelForGearTier } from './gearDungeons.js';
import { getLootTable } from './lootTables.js';
import { resolveEquipmentRollChances } from './gearEquipRolls.js';
import { gearLootRarityMix } from './gearRarityByTier.js';
import { wearBandFromRealm, wearTierLabel } from '../equipment/wear.js';
import { wearTierForItemLevel } from '../equipment/catalog/rarity.js';
import { resolveWorldPreset } from '../items/registry.js';

/** 追加判定只依赖首件成功，不依赖前一次追加成功；不是每场给小数件。 */
export function expectedEquipmentCount(chances: readonly number[]): number {
  const probability = (value: number) => typeof value !== 'number' || Number.isNaN(value) ? 0 : Math.max(0, Math.min(1, value));
  const first = probability(chances[0] ?? 0);
  let expected = first;
  for (const value of chances.slice(1)) {
    if (value <= 0) break;
    expected += first * probability(value);
  }
  return Math.round(expected * 10000) / 10000;
}

/** 只读来源事实：基础数量/品级不含气运，门槛严格按已有wearBand规则。 */
export function gearDungeonGrowthReadout(state: PlayerState, id: string) {
  const gear = getGearDungeon(id);
  if (!gear) return null;
  const table = getLootTable(gear.lootTableId);
  const itemLevel = itemLevelForGearTier(gearDungeonScaleChapterCleared(id), 0, gear.tier);
  const wearBand = wearTierForItemLevel(itemLevel);
  const members = Object.keys(normalizeFormation(state.formation)).filter(member => isOwned(state, member));
  const eligible = members.filter(member => wearBandFromRealm(getProgress(state, member).breakthroughTier) >= wearBand);
  return {
    id, tier: gear.tier, itemLevel, wearBand, wearLabel: wearTierLabel(wearBand),
    partyCount: members.length, eligibleCount: eligible.length, eligibleIds: eligible,
    stamina: gear.staminaCost, experience: [...table.characterExp],
    expectedEquipment: expectedEquipmentCount(resolveEquipmentRollChances(table, id)),
    rarityMix: gearLootRarityMix(gear, resolveWorldPreset(state)),
  };
}
