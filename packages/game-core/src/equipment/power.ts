import {
  deriveGrowthStats,
  getProgress,
} from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import { normalizeFormation } from '../formation/formation.js';
import type { Equipment, PlayerState } from '../shared/types.js';
import {
  emptyBonuses,
  equippedItems,
  itemBonuses,
  sumEquipmentBonuses,
  EQUIPMENT_FINAL_CAPS,
  type EquipmentBonuses,
} from './bonuses.js';
import { getT3Def } from './catalog/t3.js';
import { RATING_PARAMS, type RatingStat } from '../combat/ratings.js';
import { CONDITION_OUTGOING_CAP, CONDITION_TAKEN_CAP, getConditionDef } from './catalog/conditions.js';
import { activeSetEffectIds } from './sets.js';

const W: Record<keyof EquipmentBonuses, number> = {
  atk: 8,
  def: 6,
  res: 6,
  maxHp: 1,
  spd: 12,
  critRating: 4,
  critDmgRating: 3,
  penRating: 4,
  masteryRating: 3,
  tenacityRating: 3,
  fortuneRating: 0.2,
  dodge: 80,
  lifesteal: 90,
  critResist: 40,
  block: 80,
  counter: 40,
  resilience: 0,
  echo: 90,
  thorns: 0,
  steal: 0,
  qiSiphon: 0,
  qiRefund: 0,
  finalDmgBonus: 200,
};

/** 条件词战斗仍按真实 %；战力读数勿再 ×12 抬成「一件顶半身」 */
const CONDITION_PER_PCT = 4;
const COMBAT_T3_SCORE = 80;

/**
 * 全队战力读数缩表（与 `CHAPTER_BANDS` 同倍率）。
 * 只影响展示 / 脊柱 / 门槛，不改战斗内属性。
 */
export const COMBAT_POWER_SCALE = 0.38;

export function powerFromBonuses(bonus: EquipmentBonuses, items: Equipment[]): number {
  let n = 0;
  for (const [k, w] of Object.entries(W) as [keyof EquipmentBonuses, number][]) {
    let value = bonus[k];
    if (k in RATING_PARAMS) {
      const { k: denominator, cap } = RATING_PARAMS[k as RatingStat];
      value = Math.min(Math.max(0, value), denominator * cap / (1 - cap));
    } else if (k in EQUIPMENT_FINAL_CAPS) {
      value = Math.min(Math.max(0, value), EQUIPMENT_FINAL_CAPS[k as keyof typeof EQUIPMENT_FINAL_CAPS]);
    }
    n += value * w;
  }
  let outgoing = 0, incoming = 0, fromBack = 0;
  const effects = new Set(activeSetEffectIds(items.map(item => item.setId)));
  for (const item of items) {
    for (const c of item.conditions ?? []) {
      if (c.defId === 'dmg_taken_reduce') incoming = Math.max(incoming, c.value);
      else if (c.defId === 'dmg_taken_from_back') fromBack = Math.max(fromBack, c.value);
      else if (getConditionDef(c.defId)?.axis === 'outgoing') outgoing += c.value;
    }
    if (item.effectAffixId) effects.add(item.effectAffixId);
  }
  n += (Math.min(CONDITION_OUTGOING_CAP, outgoing) + Math.min(CONDITION_TAKEN_CAP, incoming) + fromBack) * 100 * CONDITION_PER_PCT;
  for (const id of effects) if (getT3Def(id)?.scope === 'combat') n += COMBAT_T3_SCORE;
  return Math.max(0, Math.round(n * COMBAT_POWER_SCALE));
}

export function itemPower(item: Equipment): number {
  return powerFromBonuses(itemBonuses(item), [item]);
}

export function equippedPower(state: PlayerState, templateId: string): number {
  return powerFromBonuses(sumEquipmentBonuses(state, templateId), equippedItems(state, templateId));
}

function addBonuses(a: EquipmentBonuses, b: EquipmentBonuses): EquipmentBonuses {
  const out = emptyBonuses();
  for (const k of Object.keys(out) as (keyof EquipmentBonuses)[]) {
    out[k] = a[k] + b[k];
  }
  return out;
}

function growthToBonuses(state: PlayerState, templateId: string): EquipmentBonuses {
  const template = getTemplate(templateId);
  if (!template) return emptyBonuses();
  const g = deriveGrowthStats(template, getProgress(state, templateId));
  return {
    ...emptyBonuses(),
    atk: g.atk,
    def: g.def,
    res: g.res,
    maxHp: g.maxHp,
    spd: g.spd,
    critRating: g.critRating,
    critDmgRating: g.critDmgRating,
    penRating: g.penRating,
    masteryRating: g.masteryRating,
    tenacityRating: g.tenacityRating,
    fortuneRating: g.fortuneRating,
    dodge: g.dodge,
    lifesteal: g.lifesteal,
    critResist: g.critResist,
    block: g.block,
    counter: g.counter,
    resilience: g.resilience,
    echo: g.echo,
    thorns: g.thorns,
    steal: g.steal,
    finalDmgBonus: g.finalDmgBonus,
  };
}

/** 裸体面板加权。不含装备。 */
export function nakedPower(state: PlayerState, templateId: string): number {
  return powerFromBonuses(growthToBonuses(state, templateId), []);
}

/** 角色战力 = 裸体面板 + 装备（含套装 / 条件 / 战斗 T3）。 */
export function characterPower(state: PlayerState, templateId: string): number {
  const items = equippedItems(state, templateId);
  return powerFromBonuses(
    addBonuses(growthToBonuses(state, templateId), sumEquipmentBonuses(state, templateId)),
    items,
  );
}

export function partyPower(state: PlayerState, templateIds: string[]): number {
  return templateIds.reduce((s, id) => s + characterPower(state, id), 0);
}

/** 当前布阵出战五人（normalize 后）的内部战斗脊柱战力读数（供十章/猎装推荐对照，保持绝对守恒） */
export function deployedPartyPower(state: PlayerState): number {
  return partyPower(state, Object.keys(normalizeFormation(state.formation)));
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 兰彻斯特实战效能律 · 诚实仙道战力（V23.0）：
 * - 彻底废弃纯装饰的大境倍率表，杜绝「破境面板 ×4.91、实战伤害仅 +1.5%」的面板虚涨；
 * - 物理第一性原理：当攻防血同涨 k 倍时，真实战斗效能（EHP × DPS）严格为 k²；
 * - M_outer 仅纳入真实在战斗内生效的跨系统乘区（斩心魔永久道心 +2%/重、鸿蒙至宝 Lv.30 终伤 +12%），
 *   基础底蕴 foundationPct 已实装在 deriveGrowthStats 内不重复叠算；
 * - 自然涌现修仙量级（炼气百~数万 → 筑基数十万 → 金丹千万 → 元婴破亿 → 大罗百亿），
 *   且任意升级、吐纳、换装、强化与大境破境严格同口径单调递增！
 * ═══════════════════════════════════════════════════════════════════════════
 */
export function displayCharacterPower(state: PlayerState, templateId: string): number {
  const base = characterPower(state, templateId);
  if (base <= 0) return 0;

  const daoHeart = Math.max(0, Math.min(10, state.karma?.demonClears ?? 0));
  const artifactDomain = (state.natalArtifact?.level ?? 0) >= 30 ? 0.12 : 0;
  const outerRealMult = 1 + daoHeart * 0.02 + artifactDomain;
  const effectiveBase = base * outerRealMult;

  return Math.max(1, Math.round((effectiveBase * effectiveBase) / 85));
}

/** 当前出战全队「仙道战力」总读数 */
export function displayPartyPower(state: PlayerState): number {
  const ids = Object.keys(normalizeFormation(state.formation));
  return ids.reduce((sum, id) => sum + displayCharacterPower(state, id), 0);
}

/** 震撼修仙战力紧凑格式化（如 820 / 28.6万 / 5,280万 / 1.08亿 / 3.82万亿） */
export function formatPower(power: number): string {
  const n = Math.max(0, Math.round(power));
  if (n < 10_000) return n.toLocaleString('en-US');
  if (n < 100_000_000) {
    const wan = n / 10_000;
    if (wan >= 1000) return `${Math.round(wan).toLocaleString('en-US')}万`;
    if (wan >= 100) return `${wan.toFixed(1).replace(/\.0$/, '')}万`;
    return `${wan.toFixed(1).replace(/\.0$/, '')}万`;
  }
  if (n < 1_000_000_000_000) {
    const yi = n / 100_000_000;
    if (yi >= 100) return `${Math.round(yi).toLocaleString('en-US')}亿`;
    return `${yi.toFixed(2).replace(/\.?0+$/, '')}亿`;
  }
  const wanyi = n / 1_000_000_000_000;
  return `${wanyi.toFixed(2).replace(/\.?0+$/, '')}万亿`;
}
