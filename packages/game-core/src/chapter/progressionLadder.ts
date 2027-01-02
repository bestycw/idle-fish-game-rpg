import type { PlayerState, Rarity } from '../shared/types.js';
import { realmStartLevel } from '../character/realmLadder.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 《摸鱼修仙》全游统一渐进梯度真源（6-Band Progression Ladder）
 *
 * 原则：禁止各系统各自打补丁！坊市货架、秘境装备品阶、六阶秘宝池、天材地宝三阶、
 * 本命法宝四境、道藏因果积木与功能解锁节奏，全部挂靠本文件单一阶梯真源：
 * - Band 0 (初入仙途): 首探进行中 — 专注九宫首战、绿→蓝基础换装
 * - Band 1 (洞府初开): 首探完成 / 炼气3重(Lv.6) — 开放洞府摸鱼道场、装备强化、道友寻访（核心三板斧）
 * - Band 2 (坊市破劫): 炼气4重(Lv.10) / 胜3场 — 开放初阶坊市（日常核心）与破劫飞升（筹备并渡第一/二劫，启卷二油火丹窟）
 * - Band 3 (筑基铸宝): 破入筑基境(Lv.40) / 渡第三劫 — 开放本命法宝（凡器）、天道四枝星盘、秘境灵枢、定向锻造、修炼塔、一煞、初阶地珍与道藏基础积木
 * - Band 4 (灵宝入道): 破入开光境(Lv.120) / 渡第四劫 — 解封法宝四态与四脉、词缀洗炼、流派祈愿、雷纹渡劫、卷三~五/二煞、中阶玄珍、传说橙装与道藏进阶积木
 * - Band 5 (金丹万法): 破入金丹境(Lv.400) / 渡第六劫 — 解封双奇珍坊市、传说天宝、三煞+鸿蒙秘宝与道藏终局禁忌（元婴Lv.600/七劫再启元婴云游与万法归墟）
 * ═══════════════════════════════════════════════════════════════════════════
 */

export type ProgressionBand = 0 | 1 | 2 | 3 | 4 | 5;

export interface LadderMetrics {
  cleared: number;
  wins: number;
  maxTier: number;
  maxLevel: number;
  maxNodes: number;
  clearedRealms: string[];
  maxClearedSha: number;
  hasFinishedFirstRun: boolean;
}

export const REALM_LADDER_RANK: Record<string, 0 | 1 | 2 | 3> = {
  realm_shield_corridor: 0,
  realm_oil_cavern: 1,
  realm_raven_cliff: 2,
  realm_blood_tomb: 2,
  realm_mirror_realm: 2,
  realm_void_abyss: 3,
};

/**
 * 首探完成单一真源：通关任意卷、或打赢至少 1 战后平安撤离（含归卷持久化 firstRunCompleted）、
 * 或老档已有胜场/灵印记录均视为完成首探；0 战免费撤退或首战败北不误标完成。
 */
export function hasCompletedFirstExpedition(state: PlayerState): boolean {
  const wins = Math.max(0, Math.floor(state.wins ?? 0));
  const metaMap = state.expeditionMeta?.highestClearedTierByRealm ?? {};
  const run = state.expeditionRun;
  const finishedValidInRun = Boolean(
    run?.phase === 'finished' &&
      (run.outcome === 'cleared' ||
        (run.outcome === 'retreated' && (run.battlesWon ?? 0) >= 1)),
  );
  return (
    wins >= 1 ||
    Boolean(state.expeditionMeta?.firstRunCompleted) ||
    finishedValidInRun ||
    Object.keys(metaMap).length > 0 ||
    (state.expeditionMeta?.seals ?? 0) > 0
  );
}

export function readLadderMetrics(state: PlayerState): LadderMetrics {
  const cleared = Math.max(0, Math.floor(state.chapterCleared ?? 0));
  const wins = Math.max(0, Math.floor(state.wins ?? 0));
  let maxTier = 0;
  let maxLevel = 1;
  let maxNodes = 0;
  for (const prog of Object.values(state.roster ?? {})) {
    if (!prog?.owned) continue;
    maxTier = Math.max(maxTier, Math.floor(prog.breakthroughTier ?? 0));
    maxLevel = Math.max(maxLevel, Math.floor(prog.level ?? 1));
    maxNodes = Math.max(maxNodes, Math.floor(prog.cultivationNodes ?? 0));
  }
  const metaMap = state.expeditionMeta?.highestClearedTierByRealm ?? {};
  const clearedRealms = Object.keys(metaMap);
  const maxClearedSha = Object.values(metaMap).reduce<number>(
    (m, v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(m, v) : m),
    -1,
  );
  const hasFinishedFirstRun = hasCompletedFirstExpedition(state);

  return {
    cleared,
    wins,
    maxTier,
    maxLevel,
    maxNodes,
    clearedRealms,
    maxClearedSha,
    hasFinishedFirstRun,
  };
}

/** 计算全游统一的 6 档渐进梯度（Band 0~5） */
export function getProgressionBand(state: PlayerState): ProgressionBand {
  const m = readLadderMetrics(state);

  // 首探进行中且尚未达成任何后续里程碑，严守 Band 0（护住 progressiveRealmUnlock.test.ts:172 首探中途 wins:1 冻结守卫）
  const midFirstRunFreeze = Boolean(
    state.expeditionRun &&
      state.expeditionRun.phase !== 'finished' &&
      !state.expeditionMeta?.firstRunCompleted &&
      m.cleared === 0 &&
      m.clearedRealms.length === 0 &&
      (state.expeditionMeta?.seals ?? 0) === 0 &&
      m.maxTier === 0 &&
      m.maxLevel < 6 &&
      !state.natalArtifact &&
      !(state.idleDojo?.manualStarted || state.idleDojo?.quickDay),
  );
  if (midFirstRunFreeze) return 0;

  // Band 5: 金丹万法（金丹 tier>=4 / 渡第6劫 / 压境达元婴门槛 Lv.600 / 通万法归墟）
  if (
    m.maxTier >= 4 ||
    m.cleared >= 6 ||
    m.maxLevel >= realmStartLevel(5) ||
    m.clearedRealms.includes('realm_void_abyss')
  ) {
    return 5;
  }
  // Band 4: 灵宝入道（开光 tier>=2 / 渡第4劫 / 压境达辟谷门槛 Lv.240）
  if (m.maxTier >= 2 || m.cleared >= 4 || m.maxLevel >= realmStartLevel(3)) {
    return 4;
  }
  // Band 3: 筑基铸宝（严守破入筑基境 tier>=1 / 渡第3劫 / 压境达开光门槛 realmStartLevel(2)）
  if (m.maxTier >= 1 || m.cleared >= 3 || m.maxLevel >= realmStartLevel(2)) {
    return 3;
  }
  // Band 2: 坊市破劫（炼气 4 重 / Lv.10 / 累计 3 胜 — 与主卡「Lv.10 启 4 重」严丝合缝！）
  if (m.maxNodes >= 4 || m.maxLevel >= 10 || m.wins >= 3) {
    return 2;
  }
  // Band 1: 洞府初开（完成首探 / 炼气 3 重 / Lv.6 / 已启摸鱼道场）
  if (
    m.hasFinishedFirstRun ||
    m.maxNodes >= 3 ||
    m.maxLevel >= 6 ||
    Boolean(state.idleDojo?.manualStarted || state.idleDojo?.quickDay)
  ) {
    return 1;
  }
  return 0;
}

export interface ExpeditionGearLootSpec {
  rarityWeights: Partial<Record<Rarity, number>>;
  setIdChance: number;
  sigChance: number;
  allowAdvancedPool: boolean;
}

/**
 * 秘境装备品阶梯度真源：
 * - 首探：小怪白/绿，Boss 稳出稀有蓝装（0 史诗、0 传说），建立清晰的绿→蓝首跳体感
 * - 卷一 0 煞：小怪白/绿，精英绿/蓝，Boss 蓝装主力 + 12% 史诗惊喜
 * - 卷二 0 煞 / 任意一煞：正式跨入史诗紫装 + 套装成型期（0 传说）
 * - 卷三~五 0 煞 / 二煞：史诗主力 + 开启 10%~14% 传说橙装与高级器纹
 * - 三煞+ / 万法归墟：高比例传说与终局神装
 */
export function resolveExpeditionGearLootSpec(params: {
  realmId: string;
  shaTier: number;
  isBoss: boolean;
  isElite: boolean;
  isMaiden: boolean;
  sigPity: number;
}): ExpeditionGearLootSpec {
  const rank = REALM_LADDER_RANK[params.realmId] ?? 1;
  const sha = Math.max(0, Math.floor(params.shaTier));
  const pityHit = params.sigPity >= 2;

  if (params.isMaiden) {
    if (params.isBoss) {
      return { rarityWeights: { uncommon: 25, rare: 75 }, setIdChance: 0.25, sigChance: 0, allowAdvancedPool: false };
    }
    if (params.isElite) {
      return { rarityWeights: { uncommon: 75, rare: 25 }, setIdChance: 0.15, sigChance: 0, allowAdvancedPool: false };
    }
    return { rarityWeights: { common: 65, uncommon: 35 }, setIdChance: 0, sigChance: 0, allowAdvancedPool: false };
  }

  // 等效掉落阶梯：0=卷一0煞 · 1=卷二0煞/一煞 · 2=卷三~五0煞/二煞 · 3=三~四煞/归墟 · 4=五煞+
  const lootTier =
    sha >= 5
      ? 4
      : sha >= 3 || rank >= 3
        ? 3
        : sha >= 2 || rank >= 2
          ? 2
          : sha >= 1 || rank >= 1
            ? 1
            : 0;

  if (params.isBoss) {
    if (lootTier >= 4) {
      return { rarityWeights: { epic: 42, legendary: 58 }, setIdChance: 0.88, sigChance: pityHit ? 1 : 0.5, allowAdvancedPool: true };
    }
    if (lootTier === 3) {
      return { rarityWeights: { epic: 65, legendary: 35 }, setIdChance: 0.82, sigChance: pityHit ? 1 : 0.42, allowAdvancedPool: true };
    }
    if (lootTier === 2) {
      return { rarityWeights: { rare: 10, epic: 76, legendary: 14 }, setIdChance: 0.76, sigChance: pityHit ? 1 : 0.34, allowAdvancedPool: true };
    }
    if (lootTier === 1) {
      return { rarityWeights: { rare: 32, epic: 68 }, setIdChance: 0.68, sigChance: pityHit ? 1 : 0.26, allowAdvancedPool: true };
    }
    // 卷一 0 煞：稳出蓝装 + 12% 惊喜紫装，绝不首趟就半身紫毕业
    return { rarityWeights: { rare: 88, epic: 12 }, setIdChance: 0.45, sigChance: pityHit ? 1 : 0.14, allowAdvancedPool: false };
  }

  if (params.isElite) {
    if (lootTier >= 3) {
      return { rarityWeights: { epic: 72, legendary: 28 }, setIdChance: 0.64, sigChance: 0.2, allowAdvancedPool: true };
    }
    if (lootTier === 2) {
      return { rarityWeights: { rare: 35, epic: 58, legendary: 7 }, setIdChance: 0.55, sigChance: 0.16, allowAdvancedPool: true };
    }
    if (lootTier === 1) {
      return { rarityWeights: { uncommon: 15, rare: 55, epic: 30 }, setIdChance: 0.46, sigChance: 0.12, allowAdvancedPool: true };
    }
    return { rarityWeights: { uncommon: 48, rare: 48, epic: 4 }, setIdChance: 0.25, sigChance: 0.05, allowAdvancedPool: false };
  }

  // 普通小怪
  if (lootTier >= 3) {
    return { rarityWeights: { uncommon: 25, rare: 55, epic: 20 }, setIdChance: 0.28, sigChance: 0, allowAdvancedPool: false };
  }
  if (lootTier >= 2) {
    return { rarityWeights: { common: 15, uncommon: 50, rare: 30, epic: 5 }, setIdChance: 0.2, sigChance: 0, allowAdvancedPool: false };
  }
  return { rarityWeights: { common: 52, uncommon: 42, rare: 6 }, setIdChance: 0.1, sigChance: 0, allowAdvancedPool: false };
}

export type MaxBlessingPoolTier = 'mystic' | 'earth' | 'immortal' | 'primordial';

/**
 * 秘境六阶秘宝池最高品阶真源：
 * - 首探 & 卷一 0 煞：严守 凡/灵/玄（mystic）
 * - 卷二 0 煞 / 任意一煞：解封 地品（earth）
 * - 卷三~五 0 煞 / 二煞：解封 仙品（immortal）
 * - 三煞+ / 万法归墟 / 高阶异象：解封 鸿蒙禁忌（primordial）
 */
export function resolveMaxBlessingTier(params: {
  realmId: string;
  shaTier: number;
  isMaiden?: boolean;
  isAnomaly?: boolean;
  infusionCount?: number;
}): MaxBlessingPoolTier {
  if (params.isMaiden) return 'mystic';
  const rank = REALM_LADDER_RANK[params.realmId] ?? 1;
  const sha = Math.max(0, Math.floor(params.shaTier));
  const inf = Math.max(0, Math.floor(params.infusionCount ?? 0));

  if (sha >= 3 || rank >= 3 || (params.isAnomaly && (sha >= 2 || rank >= 2)) || (sha >= 2 && inf >= 2)) {
    return 'primordial';
  }
  if (sha >= 2 || rank >= 2 || (params.isAnomaly && (sha >= 1 || rank >= 1))) {
    return 'immortal';
  }
  if (sha >= 1 || rank >= 1) {
    return 'earth';
  }
  return 'mystic';
}

/** 坊市货架解锁规格（挂靠 Band 2~5 + 功能标志，杜绝未解锁系统提前售卖无用材料） */
export interface CaveMarketShelfSpec {
  band: ProgressionBand;
  /** 日常核心 5 样：培元丹匣、修为囊、淬灵石、寻访帖、当境过渡装（Band 2 起） */
  showCoreFive: boolean;
  /** 秘境补给（调息丹 / 悟道茶）：Band 3（渡第一劫 / 筑基）起 */
  showExpeditionSupplies: boolean;
  /** 器胚碎片：定向锻造开启后（Band 3） */
  showFragments: boolean;
  /** 引魔香：Band 4（二煞 / 劫气 / 卷三+）起 */
  showCharm: boolean;
  /** 天材地宝黑货最高阶（0=不上架，1=初阶地宝，2=中阶灵宝，3=传说天宝） */
  treasureMaxTier: 0 | 1 | 2 | 3;
  /** 金丹双珍席位（Band 5） */
  showDoubleTreasure: boolean;
}

export function resolveCaveMarketShelfSpec(state: PlayerState): CaveMarketShelfSpec {
  const band = getProgressionBand(state);
  const treasureMaxTier: 0 | 1 | 2 | 3 = band >= 5 ? 3 : band >= 4 ? 2 : band >= 3 ? 1 : 0;
  return {
    band,
    showCoreFive: band >= 2,
    showExpeditionSupplies: band >= 3,
    showFragments: band >= 3,
    showCharm: band >= 4,
    treasureMaxTier,
    showDoubleTreasure: band >= 5,
  };
}

/** 本命法宝功能阶梯（Lv.1 凡器极简起步 → Lv.10 灵宝开四态与四脉 → Lv.20 仙器开双槽） */
export interface NatalArtifactFeatureStage {
  /** 凡器起即可喂装升级并镶嵌第 1 枚奇珍神通 */
  canFeedAndInfuse: boolean;
  /** 灵宝（Lv.10 或 Band 4+）起解封「一宝四态自由切换」 */
  canSwitchForms: boolean;
  /** 灵宝（Lv.10 或 Band 4+）起展开「器灵四脉塑灵 & 品格孕育」 */
  canShapeVeins: boolean;
  /** 仙器（Lv.20）起解封双奇珍神通槽混搭 */
  hasDualPowerSlot: boolean;
}

export function resolveNatalArtifactStage(
  artifactLevel: number,
  player?: PlayerState,
): NatalArtifactFeatureStage {
  const lv = Math.max(1, Math.floor(artifactLevel));
  const band = player ? getProgressionBand(player) : 0;
  const spiritUnlocked = lv >= 10 || band >= 4;
  return {
    canFeedAndInfuse: true,
    canSwitchForms: spiritUnlocked,
    canShapeVeins: spiritUnlocked,
    hasDualPowerSlot: lv >= 20,
  };
}
