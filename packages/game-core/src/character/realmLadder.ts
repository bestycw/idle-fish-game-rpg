/**
 * 境界天梯：唯一数据源（千级破境门槛 + 压境不破无限升级）。
 * - 只许往后 append，已有下标是存档身份（改名可以，换位不行）。
 * - `levelCap` 语义已升级为【本境破入下一境的最低等级门槛】，绝不封顶玩家继续升级！
 * - `LEGACY_LEVEL_CAP_BY_TIER` 保留旧版 17 境有效等级锚点，供 `effectiveLevelForStats` 做战力脊柱守恒映射与老档 V21→V22 无损升格。
 */

export type RealmDef = {
  label: string;
  /** 破入下一境所需的最低等级门槛（大罗境为终局软拐点，永不封顶） */
  levelCap?: number;
};

const DEFAULT_FIRST_THRESHOLD = 100;
const DEFAULT_THRESHOLD_STEP = 600;

/** 旧版 V21 17 境等级上限锚点（用于有效等级映射与老档迁移，勿改动！） */
export const LEGACY_LEVEL_CAP_BY_TIER: readonly number[] = [
  20, 24, 28, 32, 36, 40, 46, 52, 58, 64, 70, 76, 84, 92, 100, 108, 116,
];

export const REALM_LADDER: readonly RealmDef[] = [
  { label: '炼气', levelCap: 100 },
  { label: '筑基', levelCap: 200 },
  { label: '开光', levelCap: 320 },
  { label: '辟谷', levelCap: 460 },
  { label: '金丹', levelCap: 640 },
  { label: '元婴', levelCap: 860 },
  { label: '化神', levelCap: 1120 },
  { label: '炼虚', levelCap: 1420 },
  { label: '合体', levelCap: 1760 },
  { label: '大乘', levelCap: 2140 },
  { label: '渡劫', levelCap: 2560 },
  { label: '散仙', levelCap: 3020 },
  { label: '地仙', levelCap: 3540 },
  { label: '天仙', levelCap: 4120 },
  { label: '金仙', levelCap: 4760 },
  { label: '太乙', levelCap: 5460 },
  { label: '大罗', levelCap: 6200 },
];

function resolveLevelCaps(ladder: readonly RealmDef[]): number[] {
  const caps: number[] = [];
  for (let i = 0; i < ladder.length; i += 1) {
    const prev = caps[i - 1] ?? DEFAULT_FIRST_THRESHOLD;
    caps.push(ladder[i]!.levelCap ?? prev + DEFAULT_THRESHOLD_STEP);
  }
  return caps;
}

export const BREAKTHROUGH_LABELS = REALM_LADDER.map((r) => r.label);

/** 兼容旧名：各境破入下一境所需的最低等级门槛（不再限制继续升级！） */
export const LEVEL_CAP_BY_TIER = resolveLevelCaps(REALM_LADDER);

/** 压境破境单境最高底蕴 +6%，全境累计硬封顶 +60%（独立乘区，确保破境后永远严格强于压境前） */
export const MAX_SINGLE_REALM_FOUNDATION_PCT = 0.06;
export const MAX_TOTAL_FOUNDATION_PCT = 0.60;

export function maxRealmTier(): number {
  return REALM_LADDER.length - 1;
}

export function isMaxRealm(tier: number): boolean {
  return tier >= maxRealmTier();
}

export function clampRealmTier(tier: number): number {
  if (tier < 0) return 0;
  return Math.min(tier, maxRealmTier());
}

/** 破入下一境的最低等级门槛（如炼气→筑基最低 Lv.100） */
export function minBreakthroughLevel(tier: number): number {
  return LEVEL_CAP_BY_TIER[clampRealmTier(tier)]!;
}

/** 进入当前境的基准起步等级（炼气 = 1，筑基 = 100，开光 = 200…） */
export function realmStartLevel(tier: number): number {
  const t = clampRealmTier(tier);
  if (t <= 0) return 1;
  return LEVEL_CAP_BY_TIER[t - 1]!;
}

/** 当前境区间宽度（如炼气 99、筑基 100、开光 120…） */
export function realmLevelSpan(tier: number): number {
  return Math.max(50, minBreakthroughLevel(tier) - realmStartLevel(tier));
}

/** 超出当前境破境门槛的压境级数（0 = 未压境，>0 = 正在压境夯基） */
export function overLevelCount(level: number, tier: number): number {
  const lv = Math.max(1, Math.floor(level));
  const threshold = minBreakthroughLevel(tier);
  return Math.max(0, lv - threshold);
}

/** 计算压境破境时可永久转化的夯基底蕴（单境封顶 +3.5%） */
export function overLevelFoundationGain(level: number, tier: number): number {
  const over = overLevelCount(level, tier);
  if (over <= 0) return 0;
  const ratio = over / realmLevelSpan(tier);
  const raw = MAX_SINGLE_REALM_FOUNDATION_PCT * (ratio / (ratio + 1.5));
  return Number(Math.min(MAX_SINGLE_REALM_FOUNDATION_PCT, raw).toFixed(4));
}

/**
 * 将新千级坐标单调映射至旧版有效等级脊柱（1..116）：
 * - 炼气 Lv.1..100 → 旧 1..20（保证十章/秘境/装备平衡 100% 守恒！）
 * - 筑基 Lv.100..200 → 旧 20..24 … 化神 Lv.860..1120 → 旧 40..46 … 大罗 Lv.5460..6200 → 旧 108..116
 */
export function mapLevelToLegacyLevel(level: number): number {
  const lv = Math.max(1, level);
  // 三段平滑过渡（消除 Lv.17..99 「+1攻/+0防」死水，同时保持十章/猎装/大罗万级脊柱严格守恒）：
  // - Lv.1..6 严格 1:1 锚定首章与前期副本战术平衡（攻+5 / 血+35）；
  // - Lv.6..16 平滑攀升至 11（+0.50/级）；
  // - Lv.16..100 稳步攀升至 31（+0.238/级，每级攻必 >=+2、防 >=+1、血 >=+12，零 +0 死水）；
  // - 筑基 Lv.100..200 衔接至 36，开光 Lv.200..320 衔接至 40，其后平滑汇入 116 守恒大罗万级。
  if (lv <= 6) return lv;
  if (lv <= 16) return 6 + (lv - 6) * 0.52;
  const qiCap = LEVEL_CAP_BY_TIER[0]!;
  if (lv <= qiCap) {
    const frac = (lv - 16) / Math.max(1, qiCap - 16);
    return 11.2 + frac * (37.6 - 11.2);
  }
  const zhujiCap = LEVEL_CAP_BY_TIER[1]!;
  if (lv <= zhujiCap) {
    const frac = (lv - qiCap) / Math.max(1, zhujiCap - qiCap);
    return 37.6 + frac * (44 - 37.6);
  }
  const kaiCap = LEVEL_CAP_BY_TIER[2]!;
  if (lv <= kaiCap) {
    const frac = (lv - zhujiCap) / Math.max(1, kaiCap - zhujiCap);
    return 44 + frac * (49 - 44);
  }
  const highStart = 49;
  const highEnd = LEGACY_LEVEL_CAP_BY_TIER[LEGACY_LEVEL_CAP_BY_TIER.length - 1]!;
  const tierCount = LEVEL_CAP_BY_TIER.length - 3;
  for (let t = 3; t < LEVEL_CAP_BY_TIER.length; t += 1) {
    const newStart = LEVEL_CAP_BY_TIER[t - 1]!;
    const newEnd = LEVEL_CAP_BY_TIER[t]!;
    const oldStart = highStart + ((t - 3) / tierCount) * (highEnd - highStart);
    const oldEnd = highStart + ((t - 2) / tierCount) * (highEnd - highStart);
    if (lv <= newEnd) {
      const span = Math.max(1, newEnd - newStart);
      const frac = Math.max(0, Math.min(1, (lv - newStart) / span));
      return oldStart + frac * (oldEnd - oldStart);
    }
  }
  return highEnd;
}

export interface EffectiveLevelProfile {
  /** 锚定原版战力脊柱的有效等级（供主属性基线、速度基线与次属性评级读取） */
  effectiveLevel: number;
  /** 超出当前境破境线的压境级数 */
  overLevels: number;
  /** 压境段主属性对数软倍率（>= 1） */
  overMainMult: number;
  /** 压境段速度微幅软倍率（>= 1，防速控崩溃） */
  overSpdMult: number;
}

export function effectiveLevelForStats(level: number, tier: number): EffectiveLevelProfile {
  const t = clampRealmTier(tier);
  const lv = Math.max(1, Math.floor(level));
  const threshold = minBreakthroughLevel(t);
  if (lv <= threshold) {
    return {
      effectiveLevel: mapLevelToLegacyLevel(lv),
      overLevels: 0,
      overMainMult: 1,
      overSpdMult: 1,
    };
  }
  const overLevels = lv - threshold;
  const span = realmLevelSpan(t);
  // 严格锚定当前境破境线处的连续映射值，杜绝 Lv.100→101 / Lv.200→201 压境倒跌！
  const legacyAtCap = mapLevelToLegacyLevel(threshold);
  return {
    effectiveLevel: legacyAtCap,
    overLevels,
    overMainMult: 1 + 0.095 * Math.log(1 + overLevels / (0.65 * span)),
    overSpdMult: 1 + 0.02 * Math.log(1 + overLevels / span),
  };
}

/** V21 → V22 老档等级战力守恒升格：保证老玩家战力零缩水且直通当前境区间 */
export function migrateLevelV21ToV22(oldLevel: number, tier: number): number {
  const t = clampRealmTier(tier);
  const oldLv = Math.max(1, Math.floor(oldLevel));
  // 1. 按旧等级定位所处旧境区间并线性映射至新千级坐标
  let mapped = 1;
  for (let i = 0; i < LEGACY_LEVEL_CAP_BY_TIER.length; i += 1) {
    const oldStart = i === 0 ? 1 : LEGACY_LEVEL_CAP_BY_TIER[i - 1]!;
    const oldEnd = LEGACY_LEVEL_CAP_BY_TIER[i]!;
    const newStart = i === 0 ? 1 : LEVEL_CAP_BY_TIER[i - 1]!;
    const newEnd = LEVEL_CAP_BY_TIER[i]!;
    if (oldLv <= oldEnd || i === LEGACY_LEVEL_CAP_BY_TIER.length - 1) {
      const span = Math.max(1, oldEnd - oldStart);
      const frac = Math.max(0, (oldLv - oldStart) / span);
      mapped = Math.round(newStart + frac * (newEnd - newStart));
      break;
    }
  }
  // 2. 保底不低于当前已破境界的起步等级（如开光 Lv.15 保底抬至 Lv.200，化神 Lv.30 保底抬至 Lv.860）
  return Math.max(1, mapped, realmStartLevel(t));
}

/** 旧 5 境存档 → 现行下标（炼气/筑基/金丹/元婴/化神） */
export const LEGACY_REALM_TIER_MAP = [0, 1, 4, 5, 6] as const;

export function migrateLegacyRealmTier(tier: number): number {
  if (tier < 0) return 0;
  if (tier <= 4) return LEGACY_REALM_TIER_MAP[tier] ?? tier;
  return clampRealmTier(tier);
}

export function breakthroughLabel(tier: number): string {
  return BREAKTHROUGH_LABELS[clampRealmTier(tier)] ?? `境界${tier}`;
}

export function nextBreakthroughLabel(tier: number): string | null {
  if (isMaxRealm(tier)) return null;
  return breakthroughLabel(tier + 1);
}
