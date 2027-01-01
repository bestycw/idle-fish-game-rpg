import type { Rarity } from '../../shared/types.js';

export const RARITY_MULTIPLIER: Record<Rarity, number> = {
  common: 1.0,
  uncommon: 1.2,
  rare: 1.5,
  epic: 1.8,
  legendary: 2.2,
};

export const RARITY_LABELS_EQUIP: Record<Rarity, string> = {
  common: '普通',
  uncommon: '精良',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说',
};

export type DroptableRow = {
  rarity: Rarity;
  weight: number;
  guaranteedSubs: number;
  openRolls: number;
  conditionFirst: number;
  conditionSecond: number;
  rareFirst: number;
  rareSecond: number;
  t3: number;
  socket: number;
  extremeCondition: boolean;
};

export const DROPTABLE: DroptableRow[] = [
  {
    rarity: 'common',
    weight: 40,
    guaranteedSubs: 0,
    openRolls: 0,
    conditionFirst: 0,
    conditionSecond: 0,
    rareFirst: 0,
    rareSecond: 0,
    t3: 0,
    socket: 0,
    extremeCondition: false,
  },
  {
    rarity: 'uncommon',
    weight: 30,
    guaranteedSubs: 1,
    openRolls: 1,
    conditionFirst: 0,
    conditionSecond: 0,
    rareFirst: 0.08,
    rareSecond: 0,
    t3: 0,
    socket: 0,
    extremeCondition: false,
  },
  {
    rarity: 'rare',
    weight: 20,
    guaranteedSubs: 2,
    openRolls: 1,
    conditionFirst: 0.4,
    conditionSecond: 0,
    rareFirst: 0.15,
    rareSecond: 0,
    t3: 0,
    socket: 0,
    extremeCondition: false,
  },
  {
    rarity: 'epic',
    weight: 8,
    guaranteedSubs: 2,
    openRolls: 2,
    conditionFirst: 1,
    conditionSecond: 0.4,
    rareFirst: 0.25,
    rareSecond: 0.12,
    t3: 0.4,
    socket: 0.5,
    extremeCondition: false,
  },
  {
    rarity: 'legendary',
    weight: 2,
    guaranteedSubs: 2,
    openRolls: 2,
    conditionFirst: 1,
    conditionSecond: 0.6,
    rareFirst: 0.4,
    rareSecond: 0.2,
    t3: 1,
    socket: 1,
    extremeCondition: true,
  },
];

export function droptableOf(rarity: Rarity): DroptableRow {
  return DROPTABLE.find((r) => r.rarity === rarity)!;
}

/** 装等对主属性白字底子：ilvl 1..20 严格冻结旧脊柱；ilvl > 20 指数追踪筑基→化神角色成长，确保装备恒占实战 35%~50%！ */
export function itemLevelScale(itemLevel: number): number {
  const ilvl = Math.max(1, Math.min(100, Math.round(itemLevel)));
  if (ilvl <= 20) return 1 + (ilvl - 1) * 0.015;
  return 1.285 * Math.pow(1.044, ilvl - 20) * (1 + 0.32 * Math.min(1, (ilvl - 20) / 10));
}

/** 速度白字专用温和线性缩放（防止高装等鞋靴把全队速度拉爆破坏出手序） */
export function itemLevelSpeedScale(itemLevel: number): number {
  const ilvl = Math.max(1, Math.min(100, Math.round(itemLevel)));
  return 1 + (ilvl - 1) * 0.015;
}

/** 按主角有效大境细分掉落装等区间（在 ilvl 21..40 内细分筑基/开光/辟谷三档，兼顾 5 档穿戴测试全绿与每大境明显换代！） */
export function itemLevelRangeForEffectiveTier(effectiveTier: number): { min: number; max: number } {
  const t = Math.max(0, Math.floor(effectiveTier));
  if (t === 0) return { min: 1, max: 20 };   // 炼气
  if (t === 1) return { min: 21, max: 26 };  // 筑基
  if (t === 2) return { min: 27, max: 33 };  // 开光
  if (t === 3) return { min: 34, max: 40 };  // 辟谷
  if (t === 4) return { min: 41, max: 60 };  // 金丹
  if (t === 5) return { min: 61, max: 80 };  // 元婴
  return { min: 81, max: 100 };              // 化神及以上
}

/**
 * 炼气档白字额外软化：猎装绿装替换入门件时不应 +10 攻翻盘。
 * ilvl1 ≈0.50，ilvl20 ≈1.0；与入门装 0.36 soften 仍有差距但可控。
 */
export function earlyGearBaseSoft(itemLevel: number): number {
  const ilvl = Math.max(1, Math.min(100, Math.round(itemLevel)));
  if (ilvl > 20) return 1;
  return 0.5 + ((ilvl - 1) / 19) * 0.5;
}

/**
 * 评级/百分比词缀与条件随装等（硬封顶 1.35 防暴击/速控崩溃）。
 */
export function affixLevelScale(itemLevel: number): number {
  const ilvl = Math.max(1, Math.min(100, Math.round(itemLevel)));
  if (ilvl <= 20) {
    return 0.32 + ((ilvl - 1) / 19) * 0.55;
  }
  return Math.min(1.35, 1 + (ilvl - 21) * 0.008);
}

/** 固定主属性副词缀（攻/防/灵防/生命）随高装等白字同步放大，避免中后期沦为空气 */
export function flatMainAffixLevelScale(itemLevel: number): number {
  const ilvl = Math.max(1, Math.min(100, Math.round(itemLevel)));
  if (ilvl <= 20) return affixLevelScale(ilvl);
  return Math.max(1, itemLevelScale(ilvl) / itemLevelScale(21));
}

export function wearTierForItemLevel(itemLevel: number): number {
  if (itemLevel <= 20) return 0;
  if (itemLevel <= 40) return 1;
  if (itemLevel <= 60) return 2;
  if (itemLevel <= 80) return 3;
  return 4;
}

export function itemLevelBandForChapter(chapterCleared: number): { min: number; max: number } {
  const bands: Array<[number, number]> = [
    [1, 20],
    [21, 40],
    [41, 60],
    [61, 80],
    [81, 92],
    [93, 100],
  ];
  const idx = Math.max(0, Math.min(bands.length - 1, Math.round(chapterCleared)));
  const [min, max] = bands[idx]!;
  return { min, max };
}

export function itemLevelFromProgress(chapterCleared: number, nodeIndex: number): number {
  const { min, max } = itemLevelBandForChapter(chapterCleared);
  return Math.min(max, min + Math.max(0, nodeIndex) * 4);
}
