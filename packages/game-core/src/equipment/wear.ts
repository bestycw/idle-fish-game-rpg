import type { Equipment, PlayerState } from '../shared/types.js';
import { realmStartLevel } from '../character/realmLadder.js';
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

/** 压境与共鸣穿戴兜底：达到对应大境等级门槛（取自 realmLadder 唯一真源）亦可自然穿戴 */
export function wearBandFromLevel(level?: number): number {
  const lv = Math.max(1, Math.floor(level ?? 1));
  if (lv >= realmStartLevel(6)) return 4;
  if (lv >= realmStartLevel(5)) return 3;
  if (lv >= realmStartLevel(4)) return 2;
  if (lv >= realmStartLevel(1)) return 1;
  return 0;
}

export function canWearEquipment(item: Equipment, breakthroughTier: number, level?: number): boolean {
  const band = Math.max(wearBandFromRealm(breakthroughTier), wearBandFromLevel(level));
  return wearTierForItemLevel(item.itemLevel ?? 1) <= band;
}

export function wearBlockedReason(item: Equipment, breakthroughTier: number, level?: number): string | undefined {
  if (canWearEquipment(item, breakthroughTier, level)) return undefined;
  const need = wearTierForItemLevel(item.itemLevel ?? 1);
  return `需${wearTierLabel(need)}方可穿戴（品阶 ${item.itemLevel}）`;
}
