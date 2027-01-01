import type { Equipment, PlayerState, StatKey, UnitRuntime } from '../shared/types.js';
import { getProgress } from '../character/growth.js';
import { GEM_DEFS } from './gems.js';
import { applyActiveSetBonuses, countEquippedSets } from './sets.js';
import { canWearEquipment } from './wear.js';

export type EquipmentBonuses = {
  atk: number;
  def: number;
  res: number;
  maxHp: number;
  spd: number;
  critRating: number;
  critDmgRating: number;
  penRating: number;
  masteryRating: number;
  tenacityRating: number;
  fortuneRating: number;
  dodge: number;
  lifesteal: number;
  critResist: number;
  block: number;
  counter: number;
  resilience: number;
  echo: number;
  thorns: number;
  steal: number;
  qiSiphon: number;
  qiRefund: number;
  finalDmgBonus: number;
};

/** 装备与角色底子合并后的运行态上限；比较与参考分也使用同一份。 */
export const EQUIPMENT_FINAL_CAPS = {
  dodge: .25, lifesteal: .12, critResist: .25, block: .3, counter: .2,
  resilience: .15, echo: .18, thorns: .15, steal: .12, qiSiphon: 6, qiRefund: 6,
} as const satisfies Partial<Record<keyof EquipmentBonuses, number>>;

export function emptyBonuses(): EquipmentBonuses {
  return {
    atk: 0, def: 0, res: 0, maxHp: 0, spd: 0,
    critRating: 0, critDmgRating: 0, penRating: 0,
    masteryRating: 0, tenacityRating: 0, fortuneRating: 0,
    dodge: 0, lifesteal: 0, critResist: 0, block: 0,
    counter: 0, resilience: 0, echo: 0, thorns: 0, steal: 0,
    qiSiphon: 0, qiRefund: 0,
    finalDmgBonus: 0,
  };
}

function applyAffixStat(bonus: EquipmentBonuses, stat: StatKey, value: number): void {
  const key = stat as keyof EquipmentBonuses;
  if (key in bonus) bonus[key] += value;
}

function applyItemToBonus(bonus: EquipmentBonuses, item: Equipment): void {
  const enhMult = 1 + item.enhanceLevel * 0.12;
  const isScaledMain = (k: string) => k === 'atk' || k === 'def' || k === 'res' || k === 'maxHp';
  for (const [k, v] of Object.entries(item.baseStats)) {
    const key = k as keyof EquipmentBonuses;
    if (key in bonus) {
      const rounded = Math.round(v * enhMult);
      bonus[key] +=
        item.enhanceLevel > 0 && isScaledMain(k) && v > 0 && rounded <= v
          ? Math.round(v * enhMult * 10) / 10
          : rounded;
    }
  }
  for (const a of item.affixes) applyAffixStat(bonus, a.stat, a.value);
  for (const a of item.rareAffixes ?? []) applyAffixStat(bonus, a.stat, a.value);
  if (item.gemId) {
    const gem = GEM_DEFS.find((g) => g.id === item.gemId);
    if (gem) applyAffixStat(bonus, gem.stat, gem.value);
  }
}

export function itemBonuses(item: Equipment): EquipmentBonuses {
  const bonus = emptyBonuses();
  applyItemToBonus(bonus, item);
  return bonus;
}

export function equippedItems(state: PlayerState, templateId?: string): Equipment[] {
  if (!templateId) return [];
  const equipMap = state.characterEquip?.[templateId] ?? {};
  const progress = getProgress(state, templateId);
  const items: Equipment[] = [];
  for (const id of Object.values(equipMap)) {
    if (!id) continue;
    const item = state.inventory.find((e) => e.id === id);
    if (!item) continue;
    if (!canWearEquipment(item, progress.breakthroughTier, progress.level)) continue;
    items.push(item);
  }
  return items;
}

export function sumEquipmentBonuses(state: PlayerState, templateId?: string): EquipmentBonuses {
  const bonus = emptyBonuses();
  const items = equippedItems(state, templateId);
  for (const item of items) applyItemToBonus(bonus, item);
  applyActiveSetBonuses(bonus, countEquippedSets(items.map((i) => i.setId)));
  return bonus;
}

export function applyBonusesToUnit(unit: UnitRuntime, bonus: EquipmentBonuses): UnitRuntime {
  const maxHp = unit.maxHp + bonus.maxHp;
  const hpRatio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 1;
  return {
    ...unit,
    atk: unit.atk + bonus.atk,
    def: unit.def + bonus.def,
    res: unit.res + bonus.res,
    spd: unit.spd + bonus.spd,
    critRating: unit.critRating + bonus.critRating,
    critDmgRating: unit.critDmgRating + bonus.critDmgRating,
    penRating: unit.penRating + bonus.penRating,
    masteryRating: unit.masteryRating + bonus.masteryRating,
    tenacityRating: unit.tenacityRating + bonus.tenacityRating,
    fortuneRating: unit.fortuneRating + bonus.fortuneRating,
    dodge: Math.min(EQUIPMENT_FINAL_CAPS.dodge, unit.dodge + bonus.dodge),
    lifesteal: Math.min(EQUIPMENT_FINAL_CAPS.lifesteal, unit.lifesteal + bonus.lifesteal),
    critResist: Math.min(EQUIPMENT_FINAL_CAPS.critResist, unit.critResist + bonus.critResist),
    block: Math.min(EQUIPMENT_FINAL_CAPS.block, unit.block + bonus.block),
    counter: Math.min(EQUIPMENT_FINAL_CAPS.counter, unit.counter + bonus.counter),
    resilience: Math.min(EQUIPMENT_FINAL_CAPS.resilience, unit.resilience + bonus.resilience),
    echo: Math.min(EQUIPMENT_FINAL_CAPS.echo, unit.echo + bonus.echo),
    thorns: Math.min(EQUIPMENT_FINAL_CAPS.thorns, unit.thorns + bonus.thorns),
    steal: Math.min(EQUIPMENT_FINAL_CAPS.steal, unit.steal + bonus.steal),
    qiSiphon: Math.min(EQUIPMENT_FINAL_CAPS.qiSiphon, (unit.qiSiphon ?? 0) + bonus.qiSiphon),
    qiRefund: Math.min(EQUIPMENT_FINAL_CAPS.qiRefund, (unit.qiRefund ?? 0) + bonus.qiRefund),
    finalDmgBonus: unit.finalDmgBonus + bonus.finalDmgBonus,
    maxHp,
    hp: Math.max(1, Math.round(maxHp * hpRatio)),
  };
}
