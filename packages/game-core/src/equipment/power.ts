import {
  clampRealmTier,
  deriveGrowthStats,
  getProgress,
  overLevelCount,
  realmLevelSpan,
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
 * 修仙大境「诚实跃迁 · 仙道战力」体系（V22.3）：
 * - 前期 Lv.1~20 去除虚高伪等级乘区，使单级提升、装备强化与周天吐纳的战力读数严格贴合实战；
 * - 纳入本境经脉重数共鸣（每点亮一重 +7% 仙道战力），点亮炼气一重即获 +50~+90 显性爽感；
 * - 跨大境破境倍率严格高于本境十脉满重（1.70×），确保任何境突破都迎来 2×+ 震撼跨越：
 *   炼气(百~万) → 筑基(数万~数十万) → 开光/辟谷(百万) → 金丹(千万) → 元婴(破亿!) → 化神~大罗(数亿~千亿，告别万亿虚膨)
 * - 数学严格单调：任意升级、吐纳、换装、强化或压境破境必严格上涨，永不倒跌！
 * ═══════════════════════════════════════════════════════════════════════════
 */
export const REALM_POWER_MULTIPLIERS: readonly number[] = [
  1,         // 0  炼气
  4.0,       // 1  筑基
  14,        // 2  开光
  48,        // 3  辟谷
  165,       // 4  金丹
  600,       // 5  元婴
  1950,      // 6  化神
  6000,      // 7  炼虚
  17500,     // 8  合体
  48000,     // 9  大乘
  125000,    // 10 渡劫
  310000,    // 11 散仙
  740000,    // 12 地仙
  1700000,   // 13 天仙
  3800000,   // 14 金仙
  8400000,   // 15 太乙
  18000000,  // 16 大罗
] as const;

function levelPowerMagnitude(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  // 前期极克制（+1.2%/级），杜绝 +1 攻虚涨 +119 战力；中后期温和亚线性增长
  if (lv <= 20) return 1 + (lv - 1) * 0.012;
  return 1.228 * Math.pow(lv / 20, 0.72);
}

/** 单角色「仙道战力」读数（纳入大境量级、经脉重数、千级等级、压境底蕴、本命法宝、名宿法相与永久道心） */
export function displayCharacterPower(state: PlayerState, templateId: string): number {
  const base = characterPower(state, templateId);
  if (base <= 0) return 0;
  const prog = getProgress(state, templateId);
  const tier = clampRealmTier(prog.breakthroughTier ?? 0);
  const nodes = Math.max(0, Math.min(10, prog.cultivationNodes ?? 0));
  const lv = Math.max(1, prog.level ?? 1);
  const realmMult = REALM_POWER_MULTIPLIERS[tier] ?? REALM_POWER_MULTIPLIERS[REALM_POWER_MULTIPLIERS.length - 1]!;
  // 每重周天吐纳提供 +9.5% 仙道经脉共鸣（满十重 1.95×，严格低于下一大境 3.2×~4.0× 跃迁，初境一重即显 +35~+55 战力爽感）
  const meridianMult = 1 + nodes * 0.095;
  const lvMult = levelPowerMagnitude(lv);

  // 压境威压（柔和上浮，且始终小于跨大境跃迁，确保破境瞬间永远剧烈暴涨！）
  const over = overLevelCount(lv, tier);
  const pressMult = over > 0 ? 1 + 0.14 * Math.log(1 + over / (0.65 * realmLevelSpan(tier))) : 1;
  const foundationMult = 1 + Math.max(0, prog.foundationPct ?? 0) * 1.5;

  // 跨系统仙道加持（本命法宝等级 + 挂载名宿法相阶数 + 斩心魔永久道心）
  const artifactLv = Math.max(0, state.natalArtifact?.level ?? 0);
  const artifactMult = 1 + artifactLv * 0.025;
  const mountedAspectId = state.soulAspects?.mounted?.[templateId];
  const aspectRank = mountedAspectId ? Math.max(1, state.soulAspects?.owned?.[mountedAspectId]?.rank ?? 1) : 0;
  const aspectMult = aspectRank > 0 ? 1 + 0.08 + aspectRank * 0.06 : 1;
  const daoHeart = Math.max(0, Math.min(10, state.karma?.demonClears ?? 0));
  const daoHeartMult = 1 + daoHeart * 0.03;

  return Math.max(
    base,
    Math.round(
      base *
        realmMult *
        meridianMult *
        lvMult *
        pressMult *
        foundationMult *
        artifactMult *
        aspectMult *
        daoHeartMult,
    ),
  );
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
