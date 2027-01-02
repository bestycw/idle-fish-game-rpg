import {
  deriveGrowthStats,
  effectiveLevelForStats,
  getProgress,
  minBreakthroughLevel,
} from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import { normalizeFormation } from '../formation/formation.js';
import {
  affinityScaleBonus,
  normalizeAffinities,
  normalizeNatalArtifact,
} from './natalArtifact.js';
import {
  evaluateUnitSkillProfile,
  evaluateUnitSoulAspectFactor,
} from '../combat/numericalModel.js';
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
import { activeSetEffectIds, countEquippedSets } from './sets.js';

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

/** 条件词战斗仍按真实 %；战力读数收敛至温和权重，杜绝单件史诗饰品抵 4 名同级道友造成 12× 队内断层 */
const CONDITION_PER_PCT = 2.0;
const COMBAT_T3_SCORE = 42;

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
  // 百分比战力乘区与 4 件套按角色体量等比例估值（仅在凑齐 4 件套或中后期高面板 n >= 2500 生效，杜绝元婴/化神境 4 件套仅显 +0.1% 误导拆套，同时零扰动开荒单测！）
  if (items.length >= 4 && n > 0) {
    const setCounts = countEquippedSets(items.map((item) => item.setId));
    let active4Sets = 0;
    for (const c of setCounts.values()) {
      if (c >= 4) active4Sets += 1;
    }
    if (active4Sets > 0 || n >= 2500) {
      const pctBoost =
        Math.min(0.22, Math.max(0, bonus.finalDmgBonus) * 0.55) +
        Math.min(0.1, Math.max(0, bonus.block) * 0.28) +
        Math.min(0.08, Math.max(0, bonus.resilience) * 0.35) +
        active4Sets * 0.04;
      if (pctBoost > 0) {
        n *= 1 + pctBoost;
      }
    }
  }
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
  const prog = getProgress(state, templateId);
  const g = deriveGrowthStats(template, prog);
  // 连续身法与五维评级计算（消除 Math.round(spd) / Math.floor(rating) 离散跳变造成的 ±50%~69% 升级战力锯齿！）
  const lv = Math.max(1, prog.level);
  const tier = Math.max(0, prog.breakthroughTier);
  const eff = effectiveLevelForStats(lv, tier);
  const effLv = eff.effectiveLevel;
  const firstBreakLv = minBreakthroughLevel(0);
  const breakthroughLvRamp = lv >= 15 ? Math.min(1, (lv - 15) / Math.max(1, firstBreakLv - 15)) : 0;
  let smoothSpdFactor = (1 + (effLv - 1) * 0.01 + tier * (0.01 + 0.06 * breakthroughLvRamp)) * eff.overSpdMult;
  if (tier > 0 && lv >= minBreakthroughLevel(tier - 1)) {
    const prevEff = effectiveLevelForStats(lv, tier - 1);
    const prevSpdFloor =
      (1 + (prevEff.effectiveLevel - 1) * 0.01 + (tier - 1) * (0.01 + 0.06 * breakthroughLvRamp)) *
      prevEff.overSpdMult *
      (lv >= firstBreakLv ? 1.06 : 1);
    if (smoothSpdFactor < prevSpdFloor) smoothSpdFactor = prevSpdFloor;
  }
  const intSpdBase = Math.max(1, Math.round(template.baseSpd * smoothSpdFactor));
  const smoothSpd = Math.max(1, template.baseSpd * smoothSpdFactor + (g.spd - intSpdBase));
  const smoothCrit = g.critRating + ((effLv - 1) * 0.4 - Math.floor((effLv - 1) * 0.4));
  const smoothCritDmg = g.critDmgRating + ((effLv - 1) * 0.3 - Math.floor((effLv - 1) * 0.3));
  const smoothPen = g.penRating + ((effLv - 1) * 0.25 - Math.floor((effLv - 1) * 0.25));
  const smoothMastery = g.masteryRating + ((effLv - 1) * 0.35 - Math.floor((effLv - 1) * 0.35));
  const smoothTenacity = g.tenacityRating + ((effLv - 1) * 0.2 - Math.floor((effLv - 1) * 0.2));
  return {
    ...emptyBonuses(),
    atk: g.atk,
    def: g.def,
    res: g.res,
    maxHp: g.maxHp,
    spd: smoothSpd,
    critRating: smoothCrit,
    critDmgRating: smoothCritDmg,
    penRating: smoothPen,
    masteryRating: smoothMastery,
    tenacityRating: smoothTenacity,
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
 * 兰彻斯特实战效能律 × 技能效能算法 · 诚实仙道战力（V24）：
 * - 物理第一性原理：当攻防血与有效输出效能同涨 k 倍时，真实战斗效能（EHP × EDPS）严格为 k²；
 * - 正式纳入人物技能效能（composeSkillFor：倍率 × 覆盖面 × 耗气循环 × 追击 × 控制/减益/星章质变）
 *   与已附体名宿法相（1~3 阶），确保升星改招、换高阶主 C、挂法相立刻在战力上真实兑现；
 * - M_outer 诚实纳入真实在战斗内生效的跨系统乘区：
 *   1) 斩心魔永久道心（+2%/重）
 *   2) 本命法宝 Lv.1~30 平滑增幅（绑定主力同步实装攻血/四脉/已装神通，全队 Lv.30 展开鸿蒙灵域）
 * - 自然涌现修仙量级，且任意升级、吐纳、升星改技、换装、挂法相、法宝铸造/升级与大境破境严格同口径单调递增！
 * ═══════════════════════════════════════════════════════════════════════════
 */
export function displayCharacterPower(state: PlayerState, templateId: string): number {
  const base = characterPower(state, templateId);
  if (base <= 0) return 0;

  const skillFactor = evaluateUnitSkillProfile(state, templateId).factor;
  const aspectFactor = evaluateUnitSoulAspectFactor(state, templateId);
  const daoHeart = Math.max(0, Math.min(10, state.karma?.demonClears ?? 0));
  const art = normalizeNatalArtifact(state.natalArtifact);
  let artifactMultBonus = 0;
  if (art) {
    const aff = normalizeAffinities(art.affinities);
    const fengB = affinityScaleBonus(aff.feng);
    const gangB = affinityScaleBonus(aff.gang);
    const lingB = affinityScaleBonus(aff.ling);
    const shaB = affinityScaleBonus(aff.sha);
    const isOwner = art.ownerId === templateId || (!state.formation?.[art.ownerId] && templateId === 'hero');
    if (isOwner) {
      // 对齐 applyNatalArtifactOnStart 真实面板缩放 + 法宝主动追击价值（Lv.1 起立涨，Lv.29 贴合实测 +28% DPS）
      const passiveAvg = 0.025 + art.level * 0.0082 + (fengB * 0.25 + gangB * 0.25 + lingB * 0.12 + shaB * 0.15);
      const powerSlotBonus = art.equippedPowers.length * 0.025 + art.unlockedPowers.length * 0.008;
      artifactMultBonus += passiveAvg + powerSlotBonus;
    } else {
      // 队友享受法宝群疗/立盾/压制与高阶灵域共鸣（平滑随等级增长）
      artifactMultBonus += 0.006 + art.level * 0.0022 + art.equippedPowers.length * 0.008;
    }
    if (art.level >= 30) {
      artifactMultBonus += 0.06;
    }
  }
  const outerRealMult = 1 + daoHeart * 0.02 + artifactMultBonus;
  const effectiveBase = base * skillFactor * aspectFactor * outerRealMult;

  return Math.max(1, Math.round((effectiveBase * effectiveBase) / 85));
}

/** 当前出战全队「仙道战力」总读数 */
export function displayPartyPower(state: PlayerState): number {
  const ids = Object.keys(normalizeFormation(state.formation));
  return ids.reduce((sum, id) => sum + displayCharacterPower(state, id), 0);
}

/** 震撼修仙战力紧凑格式化（10万以下精确到个位如 12,480 杜绝单级升级数值停滞；10万起如 28.5万 / 5,280万 / 1.08亿） */
export function formatPower(power: number): string {
  const n = Math.max(0, Math.round(power));
  if (n < 100_000) return n.toLocaleString('en-US');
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
