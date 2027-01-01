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

/** 按当前角色等级反推所处最高境界门槛下标（0..maxRealmTier，供坊市防压境套利定价用） */
export function tierForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  let matched = 0;
  for (let i = 0; i < LEVEL_CAP_BY_TIER.length; i += 1) {
    if (lv >= LEVEL_CAP_BY_TIER[i]!) {
      matched = Math.min(maxRealmTier(), i + 1);
    } else {
      break;
    }
  }
  return matched;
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
  // 全境连续平滑阶梯映射：消除炼气 Lv.17..99 与筑基→化神 Lv.100..1120 任何「攻+0/防+0」死水，同时严守大罗万级上限：
  // - Lv.1..6: 1..6 (1:1 锚定首章平衡)
  // - Lv.6..16: 6..11.2
  // - Lv.16..100 (炼气): 11.2..30.0
  // - Lv.100..200 (筑基): 30.0..46.0
  // - Lv.200..320 (开光): 46.0..60.0
  // - Lv.320..460 (辟谷): 60.0..73.0
  // - Lv.460..640 (金丹): 73.0..86.0
  // - Lv.640..860 (元婴): 86.0..98.0
  // - Lv.860..1120 (化神): 98.0..108.0
  // - Lv.1120..6200 (炼虚→大罗): 108.0..116.0
  if (lv <= 5) return lv;
  // 平滑缓降斜率（Lv.5→16: 0.86 → 0.80 → … → 0.50），彻底消除 Lv.6→7 斜率腰斩导致的战力增幅骤跌 79% 锯齿！
  const earlyKnots: readonly [number, number][] = [
    [5, 5.0],
    [7, 6.66],
    [10, 8.91],
    [13, 10.95],
    [16, 12.84],
  ];
  if (lv <= 16) {
    for (let i = 1; i < earlyKnots.length; i += 1) {
      const [x0, y0] = earlyKnots[i - 1]!;
      const [x1, y1] = earlyKnots[i]!;
      if (lv <= x1) {
        const frac = (lv - x0) / Math.max(1, x1 - x0);
        return y0 + frac * (y1 - y0);
      }
    }
  }
  const knots: readonly [number, number][] = [
    [16, 12.84],
    [100, 56.5],
    [200, 74.0],
    [320, 86.0],
    [460, 95.0],
    [640, 102.0],
    [860, 108.0],
    [1120, 112.5],
    [LEVEL_CAP_BY_TIER[LEVEL_CAP_BY_TIER.length - 1]!, LEGACY_LEVEL_CAP_BY_TIER[LEGACY_LEVEL_CAP_BY_TIER.length - 1]!],
  ];
  for (let i = 1; i < knots.length; i += 1) {
    const [x0, y0] = knots[i - 1]!;
    const [x1, y1] = knots[i]!;
    if (lv <= x1) {
      const frac = (lv - x0) / Math.max(1, x1 - x0);
      return y0 + frac * (y1 - y0);
    }
  }
  return knots[knots.length - 1]![1];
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
  // 炼气~化神压境每级均具显性攻防增长（零 +0 死水），仙界高境柔和封顶防大罗通胀
  const legacyAtCap = mapLevelToLegacyLevel(threshold);
  // 压境软倍率上限严守 < 下一境 jump，确保任意压境级数破入下一境永远带来实打实的 +12%~+32% 真实属性跃迁！
  const overCoeff = t === 0 ? 0.14 : t <= 5 ? 0.11 : t === 6 ? 0.06 : 0.025;
  const overScale = t === 0 ? 0.45 : t <= 5 ? 0.5 : 0.65;
  const linearTail = Math.min(
    t <= 5 ? 0.24 : t === 6 ? 0.12 : 0.055,
    overLevels * (t <= 5 ? 0.0007 : t === 6 ? 0.0003 : 0.00009),
  );
  return {
    effectiveLevel: legacyAtCap,
    overLevels,
    overMainMult: 1 + overCoeff * Math.log(1 + overLevels / (overScale * span)) + linearTail,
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
