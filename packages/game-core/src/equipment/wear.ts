import type { Equipment, PlayerState } from '../shared/types.js';
import { wearTierForItemLevel } from './catalog/rarity.js';

/** 方案允许成员之间整套互换，但不能抢阵外装备或影铸源武器。 */
export function unavailableEquipment(state: PlayerState, replacing: readonly string[]) {
  const ids = new Set<string>();
  if (state.weaponSpirit) ids.add(state.weaponSpirit.itemId);
  for (const [owner,slots] of Object.entries(state.characterEquip ?? {})) {
    if (replacing.includes(owner)) continue;
    for (const id of Object.values(slots ?? {})) if (id) ids.add(id);
  }
  return ids;
}

export const WEAR_TIER_LABELS = ['炼气', '筑基', '金丹', '元婴', '化神'] as const;

export function wearTierLabel(tier: number): string {
  return WEAR_TIER_LABELS[tier] ?? '更高破境';
}

/** 天梯对齐 5 装档：炼气 / 筑基起 / 金丹起 / 元婴起 / 化神起（往后加境不改穿戴） */
export function wearBandFromRealm(breakthroughTier: number): number {
  const t = Math.max(0, breakthroughTier);
  if (t >= 6) return 4;
  if (t >= 5) return 3;
  if (t >= 4) return 2;
  if (t >= 1) return 1;
  return 0;
}

export function canWearEquipment(item: Equipment, breakthroughTier: number): boolean {
  return wearTierForItemLevel(item.itemLevel ?? 1) <= wearBandFromRealm(breakthroughTier);
}

export function wearBlockedReason(item: Equipment, breakthroughTier: number): string | undefined {
  if (canWearEquipment(item, breakthroughTier)) return undefined;
  const need = wearTierForItemLevel(item.itemLevel ?? 1);
  return `需${wearTierLabel(need)}方可穿戴（装等 ${item.itemLevel}）`;
}
