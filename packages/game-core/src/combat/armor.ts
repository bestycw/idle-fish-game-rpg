/** 减法护甲 + 原始伤害相对底线：保留破甲价值，避免厚甲频繁压成1点。 */
export const ARMOR_WEIGHT = 0.5;
export const MIN_DAMAGE_RATIO = 0.2;

export function damageAfterArmor(rawDamage: number, effectiveDefense: number): number {
  if (!Number.isFinite(rawDamage) || rawDamage <= 0) return 0;
  return Math.max(rawDamage * MIN_DAMAGE_RATIO, rawDamage - Math.max(0, effectiveDefense) * ARMOR_WEIGHT);
}
