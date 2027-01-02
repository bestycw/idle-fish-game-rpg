/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 《摸鱼修仙》统一数值与技能效能算法中枢（Single Source of Truth · V24）
 *
 * 解决历史痛点：
 * 1. 人物主动技能（倍率 / 目标覆盖 / 耗气循环 / 追击 / 控制与减益 / 星章质变）与名宿法相
 *    全部纳入统一战力评估，升星改招式、换法相、换高倍率主C 立刻在战力与实战同口径兑现；
 * 2. 破劫 1~10 重、雷纹 0~3 纹、每日天劫 T0~T16、战斗护盾封顶与长战战意升温
 *    全部从同一套严格单调算法派生，彻底消灭前后端倍率脱节、四重倒挂三重与 25 回合无限磨盾！
 * ═══════════════════════════════════════════════════════════════════════════
 */

import type { PlayerState, Role, SkillDef, UnitRuntime } from '../shared/types.js';
import { composeSkillFor } from '../character/skillCompose.js';
import { getProgress } from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import { getSoulAspectDef, normalizeSoulAspects } from '../character/soulAspects.js';

// ─── 1. 战斗核心护盾封顶 & 战意升温（反无限磨盾超时） ────────────────────────────────

/** 单体护盾硬上限 = 最大生命的 85%（保留重盾战术爽感，彻底消灭 200%+ 无解铁桶拖满 25 回合） */
export const MAX_SHIELD_HP_RATIO = 0.85;

/** 第 10 回合起激活「战意沸腾」：每回合伤害 +8%（封顶 +160%），治疗/获盾递减 -4%（保底 45%） */
export const ESCALATION_START_TURN = 10;

export function maxUnitShield(unit: Pick<UnitRuntime, 'maxHp'>): number {
  return Math.max(1, Math.floor(unit.maxHp * MAX_SHIELD_HP_RATIO));
}

export function isEscalationBattle(state: Pick<import('../shared/types.js').BattleState, 'expeditionRealmLawId' | 'tribulationOrder' | 'antiFtkTurn1'>): boolean {
  return Boolean(state.expeditionRealmLawId || state.tribulationOrder || state.antiFtkTurn1);
}

export function addShieldCapped(
  unit: Pick<UnitRuntime, 'maxHp' | 'shield'>,
  rawAmount: number,
  turn = 1,
  enforceCapAndEscalation = true,
): number {
  if (rawAmount <= 0) return 0;
  if (!enforceCapAndEscalation) {
    unit.shield += rawAmount;
    return rawAmount;
  }
  const scaled = Math.max(1, Math.floor(rawAmount * turnEscalationSustainMult(turn)));
  const cap = maxUnitShield(unit);
  const headroom = Math.max(0, cap - unit.shield);
  const applied = Math.min(scaled, headroom);
  unit.shield += applied;
  return applied;
}

export function turnEscalationDamageMult(turn: number): number {
  if (turn < ESCALATION_START_TURN) return 1;
  return Math.min(2.6, 1 + (turn - (ESCALATION_START_TURN - 1)) * 0.08);
}

export function turnEscalationSustainMult(turn: number): number {
  if (turn < ESCALATION_START_TURN) return 1;
  return Math.max(0.45, 1 - (turn - (ESCALATION_START_TURN - 1)) * 0.04);
}

// ─── 2. 人物技能实战效能评估（主动倍率 × 目标覆盖 × 耗气循环 × 追击 × 机制词） ─────────

export interface SkillCombatProfile {
  /** 综合技能战力乘区（>= 1.0，升星改招/降耗气/解锁追击/拓面严格单调递增） */
  factor: number;
  /** 普攻+技能混合循环输出/功能系数 */
  cycleMult: number;
  /** 追击期望加成 */
  followUpBonus: number;
  /** 控制/破甲/印记/净疗/特殊效果机制分 */
  kitBonus: number;
  /** 相对 0 星底板技能的升星技能提升百分比（如 0.18 = +18%） */
  starSkillGainPct: number;
  /** 当前技能名称 */
  skillName: string;
}

const HARD_CC_SET = new Set(['stun', 'sleep', 'havoc', 'charm', 'silence']);
const SETUP_DEBUFF_SET = new Set(['shred', 'mark_prey', 'bleed', 'poison', 'burn', 'slow', 'qi_drought', 'heal_block']);

function targetPatternWeight(skill: SkillDef): number {
  const isHeal = skill.tags.includes('heal');
  const isGuard = skill.tags.includes('guard');
  if (isHeal) {
    if (skill.targetPattern === 'all') return 1.95;
    if (skill.targetPattern === 'row_front' || skill.targetPattern === 'row_back') return 1.55;
    return 1.22;
  }
  if (isGuard) {
    return skill.targetPattern === 'all' ? 1.85 : 1.32;
  }
  switch (skill.targetPattern) {
    case 'all':
      return 2.35;
    case 'cross':
      return 1.95;
    case 'row_front':
    case 'row_back':
      return 1.72;
    case 'col_focus':
      return 1.52;
    default:
      return 1.0;
  }
}

function rawSkillEfficiencyScore(skill: SkillDef, role: Role): {
  rawScore: number;
  cycleMult: number;
  followUpBonus: number;
  kitBonus: number;
} {
  // 标准气力循环周期：普攻 + 挨打均每动回约 28 气，耗气越低技能占比越高
  const qiCost = Math.max(15, skill.qiCost || 50);
  const turnsPerCycle = 1 + qiCost / 28;
  const targetWeight = targetPatternWeight(skill);
  const skillPower = Math.max(0.4, skill.multiplier) * targetWeight;
  const cycleMult = ((turnsPerCycle - 1) * 1.0 + skillPower) / turnsPerCycle;

  const followUpBonus = skill.followUp
    ? Math.max(0, skill.followUp.chance) * Math.max(0.5, skill.followUp.multiplier ?? 1) * 0.42
    : 0;

  let kitBonus = 0;
  for (const st of skill.applyStatus ?? []) {
    const chance = st.chance ?? 1;
    const durScale = Math.min(1.5, 0.8 + (st.duration ?? 1) * 0.18);
    if (HARD_CC_SET.has(st.statusId)) {
      kitBonus += 0.13 * chance * durScale;
    } else if (SETUP_DEBUFF_SET.has(st.statusId)) {
      kitBonus += 0.08 * chance * durScale;
    } else if (st.statusId === 'shield') {
      kitBonus += 0.11 * chance;
    } else {
      kitBonus += 0.06 * chance;
    }
  }
  for (const fx of skill.effects ?? []) {
    const fxChance = fx.chance ?? 1;
    if (fx.kind === 'execute' || fx.kind === 'vs_shield' || fx.kind === 'vs_high_hp' || fx.kind === 'first_cast' || fx.kind === 'surround') {
      const mBonus = Math.max(0.15, (fx.multiplier ?? 1.2) - 1);
      kitBonus += mBonus * 0.24 * fxChance;
    } else if (fx.kind === 'ally_grant_qi' || fx.kind === 'cleanse' || fx.kind === 'purge' || fx.kind === 'heal_low_hp') {
      kitBonus += 0.075 * fxChance;
    } else {
      kitBonus += 0.055 * fxChance;
    }
  }
  if (skill.tags.includes('pierce')) kitBonus += 0.04;
  if (skill.tags.includes('heal') && (role === 'st_heal' || role === 'aoe_heal')) kitBonus += 0.05;
  if (skill.tags.includes('guard') && role === 'tank') kitBonus += 0.05;

  const rawScore = cycleMult + followUpBonus + kitBonus;
  return { rawScore, cycleMult, followUpBonus, kitBonus };
}

/**
 * 计算单名角色当前的技能实战效能剖面：
 * - 以 1.00 为基线，将真实合成技能（底板 + 升星 + 破境）平滑映射至 1.06 ~ 1.72 乘区；
 * - 升星每解锁一次倍率、省气、追击、新状态或新效果，战力立即诚实上涨！
 */
export function evaluateUnitSkillProfile(state: PlayerState, templateId: string): SkillCombatProfile {
  const template = getTemplate(templateId);
  if (!template) {
    return { factor: 1, cycleMult: 1, followUpBonus: 0, kitBonus: 0, starSkillGainPct: 0, skillName: '' };
  }
  const progress = getProgress(state, templateId);
  const composed = composeSkillFor(template, progress);
  const base0 = composeSkillFor(template, { ...progress, star: 0, starBranch: undefined });

  const cur = rawSkillEfficiencyScore(composed, template.role);
  const ref0 = rawSkillEfficiencyScore(base0, template.role);

  // 将真实技能总分（典型区间 1.15 ~ 2.75）+ 星阶真意熟练度映射为稳健战力乘区（1.04 ~ 1.82），
  // 确保每次升星（含 ★3 分支待选期）与改招、拓面、降耗气、解锁追击均在战力上严格单调兑现！
  const starMasteryBonus = Math.max(0, progress.star ?? 0) * 0.016;
  const factor = Number(Math.max(1.0, 0.84 + cur.rawScore * 0.24 + starMasteryBonus).toFixed(4));
  const starSkillGainPct =
    ref0.rawScore > 0 ? Number(Math.max(0, (cur.rawScore - ref0.rawScore) / ref0.rawScore).toFixed(4)) : 0;

  return {
    factor,
    cycleMult: Number(cur.cycleMult.toFixed(3)),
    followUpBonus: Number(cur.followUpBonus.toFixed(3)),
    kitBonus: Number(cur.kitBonus.toFixed(3)),
    starSkillGainPct,
    skillName: composed.name,
  };
}

/** 名宿法相实战效能乘区（1/2/3 阶：+5% / +10% / +16%，绝品法相额外 +3%） */
export function evaluateUnitSoulAspectFactor(state: PlayerState, templateId: string): number {
  const aspects = normalizeSoulAspects(state);
  const mountedId = aspects.mounted[templateId];
  if (!mountedId) return 1;
  const owned = aspects.owned[mountedId];
  const def = getSoulAspectDef(mountedId);
  if (!owned || !def) return 1;
  const rankBonus = owned.rank >= 3 ? 0.16 : owned.rank === 2 ? 0.1 : 0.05;
  const rarityBonus = def.rarity === 'legendary' ? 0.03 : def.rarity === 'epic' ? 0.015 : 0;
  return 1 + rankBonus + rarityBonus;
}

// ─── 3. 统一破劫 1~10 重 × 雷纹 0~3 纹 × 每日天劫标定曲线 ─────────────────────────

export interface AscensionOrderSpec {
  order: number;
  bossHp: number;
  bossAtk: number;
  bossDef: number;
  mobHp: number;
  mobAtk: number;
  shieldPct: number;
}

/**
 * 十重破劫统一静态基准表（严格单调递增：Order 1 < 2 < 3 < 4 < 5 < 6 < 7 < 8 < 9 < 10）：
 * - 锚定各阶段标准 5 人队（含技能循环 + 对应档装备）实战输出与承伤；
 * - 彻底消灭旧版四重（3800）倒挂低于三重（6400）及六/七重被白板 6 回合平推的断层。
 */
export const ASCENSION_ORDER_BENCHMARKS: readonly AscensionOrderSpec[] = [
  { order: 1, bossHp: 1100, bossAtk: 78, bossDef: 36, mobHp: 420, mobAtk: 54, shieldPct: 0.14 },
  { order: 2, bossHp: 2800, bossAtk: 175, bossDef: 82, mobHp: 980, mobAtk: 118, shieldPct: 0.15 },
  { order: 3, bossHp: 6400, bossAtk: 340, bossDef: 155, mobHp: 2250, mobAtk: 225, shieldPct: 0.16 },
  { order: 4, bossHp: 11800, bossAtk: 510, bossDef: 220, mobHp: 4100, mobAtk: 340, shieldPct: 0.16 },
  { order: 5, bossHp: 24000, bossAtk: 820, bossDef: 350, mobHp: 8200, mobAtk: 530, shieldPct: 0.16 },
  { order: 6, bossHp: 64000, bossAtk: 1580, bossDef: 620, mobHp: 22000, mobAtk: 1020, shieldPct: 0.17 },
  { order: 7, bossHp: 105000, bossAtk: 2150, bossDef: 860, mobHp: 36000, mobAtk: 1360, shieldPct: 0.17 },
  { order: 8, bossHp: 145000, bossAtk: 2620, bossDef: 1060, mobHp: 49000, mobAtk: 1650, shieldPct: 0.17 },
  { order: 9, bossHp: 188000, bossAtk: 3080, bossDef: 1240, mobHp: 64000, mobAtk: 1920, shieldPct: 0.17 },
  { order: 10, bossHp: 235000, bossAtk: 3500, bossDef: 1420, mobHp: 80000, mobAtk: 2180, shieldPct: 0.16 },
] as const;

export function ascensionOrderBenchmark(order: number): AscensionOrderSpec {
  const idx = Math.max(0, Math.min(ASCENSION_ORDER_BENCHMARKS.length - 1, Math.floor(order) - 1));
  return ASCENSION_ORDER_BENCHMARKS[idx]!;
}

export interface ThunderMarkMultiplierSet {
  marks: 0 | 1 | 2 | 3;
  /** 敌方气血倍率 */
  hpMult: number;
  /** 敌方攻击倍率 */
  atkMult: number;
  /** 敌方双防倍率 */
  defMult: number;
  /** 综合威胁读数（严格等于 sqrt(hpMult × atkMult)，前后端 100% 同源展示！） */
  pressureMult: number;
  /** 额外开战护盾比例 */
  extraShieldPct: number;
  /** 额外暴击评级 */
  critBonus: number;
}

export const THUNDER_MARK_MULTIPLIERS: readonly ThunderMarkMultiplierSet[] = [
  { marks: 0, hpMult: 1.0, atkMult: 1.0, defMult: 1.0, pressureMult: 1.0, extraShieldPct: 0, critBonus: 0 },
  { marks: 1, hpMult: 1.45, atkMult: 1.24, defMult: 1.18, pressureMult: 1.34, extraShieldPct: 0.04, critBonus: 12 },
  { marks: 2, hpMult: 1.98, atkMult: 1.48, defMult: 1.38, pressureMult: 1.71, extraShieldPct: 0.08, critBonus: 22 },
  { marks: 3, hpMult: 2.55, atkMult: 1.75, defMult: 1.58, pressureMult: 2.11, extraShieldPct: 0.12, critBonus: 32 },
] as const;

/** 计算考虑压境雷纹减压后的实际雷纹倍率（前端展示与核心开战共用唯一出口） */
export function resolveThunderMarkMultipliers(marks: number, reliefRatio = 0): ThunderMarkMultiplierSet {
  const clamped = Math.max(0, Math.min(3, Math.floor(marks))) as 0 | 1 | 2 | 3;
  const base = THUNDER_MARK_MULTIPLIERS[clamped]!;
  if (clamped === 0 || reliefRatio <= 0) return base;
  const keep = Math.max(0.5, 1 - Math.min(0.25, reliefRatio));
  const hpMult = Number((1 + (base.hpMult - 1) * keep).toFixed(2));
  const atkMult = Number((1 + (base.atkMult - 1) * keep).toFixed(2));
  const defMult = Number((1 + (base.defMult - 1) * keep).toFixed(2));
  const pressureMult = Number(Math.sqrt(hpMult * atkMult).toFixed(2));
  return {
    ...base,
    hpMult,
    atkMult,
    defMult,
    pressureMult,
  };
}

/**
 * 每日天劫统一按境平滑标定曲线（T0 炼气 → T16 大罗）：
 * 消除旧表 T2→T3 悬崖断层，平滑锚定各境标准 5 人队（含技能循环 + 构筑克制）强度。
 */
const DAILY_TRIAL_TIER_BENCHMARKS: readonly { hp: number; atk: number; def: number }[] = [
  { hp: 1.9, atk: 1.75, def: 1.45 },   // T0 炼气
  { hp: 8.2, atk: 7.8, def: 6.2 },     // T1 筑基
  { hp: 21.5, atk: 20.5, def: 15.8 },  // T2 开光
  { hp: 48.0, atk: 44.0, def: 33.0 },  // T3 辟谷
  { hp: 118.0, atk: 102.0, def: 75.0 },// T4 金丹
  { hp: 265.0, atk: 222.0, def: 162.0 },// T5 元婴
  { hp: 560.0, atk: 430.0, def: 315.0 },// T6 化神
];

export function dailyTrialTierBenchmark(rawTier: number): { hp: number; atk: number; def: number } {
  const t = Math.max(0, Math.floor(rawTier));
  if (t < DAILY_TRIAL_TIER_BENCHMARKS.length) {
    return DAILY_TRIAL_TIER_BENCHMARKS[t]!;
  }
  const top = DAILY_TRIAL_TIER_BENCHMARKS[DAILY_TRIAL_TIER_BENCHMARKS.length - 1]!;
  const extra = t - (DAILY_TRIAL_TIER_BENCHMARKS.length - 1);
  return {
    hp: Math.round(top.hp * Math.pow(1.48, extra)),
    atk: Math.round(top.atk * Math.pow(1.42, extra)),
    def: Math.round(top.def * Math.pow(1.38, extra)),
  };
}
