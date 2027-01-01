import type { PlayerState } from '../shared/types.js';
import { getItemCount, transactItems } from '../items/ledger.js';
import { normalizeSoulAspects } from '../character/soulAspects.js';
import {
  breakthroughCost,
  breakthroughLabel,
  CULTIVATION_NODES_PER_TIER,
  cultivationNodeCost,
  cultivationNodeMinLevel,
  getProgress,
  isMaxRealm,
  minBreakthroughLevel,
} from '../character/growth.js';
import { previewCultivationStep } from '../character/cultivationPreview.js';
import { previewPillLevelUp } from '../reward/expPills.js';
import { grantHeavenlyTreasure, normalizeAffinities, resolveArtifactTemperament, type TreasureId } from '../equipment/natalArtifact.js';
import { grantDaoSeals } from '../economy/resourceSpine.js';
import {
  availableBranchPoints,
  DAO_BRANCHES,
  daoFoundationSummary,
  effectiveChosenBranches,
  normalizeDaoOpen,
  primaryDaoBranches,
  type DaoBranchId,
  type DaoFoundationSummary,
  type SecretDiscoveryId,
} from './daoOpen.js';

export type ProgressiveStage = 1 | 2 | 3;

export interface ProgressiveDisclosureView {
  stage: ProgressiveStage;
  stageName: string;
  headline: string;
  revealed: {
    expedition: boolean;
    caveMarket: boolean;
    soulAspects: boolean;
    daoCodex: boolean;
    demonForge: boolean;
  };
  nextUnlockHint: string | null;
}

// ═══════════════════════════════════════════════════════════════════════════
// 四幕纯净揭幕引擎（单一真相源：按玩家实际推进节奏逐幕展开玩法，老档自动直通）
//   Act 1 初入仙途：仙途主庭 + 秘境行 + 道友（先战后养，零杂音）
//   Act 2 辟府铸宝：洞府（本命法宝 + 摸鱼道场）+ 秘境灵枢
//   Act 3 悟道编阵：《道藏》（因果法阵）+ 名宿法相/寻访 + 坊市/工坊 + 破劫飞升
//   Act 4 万法归宗：天机劫盘（心魔劫）+ 定向猎装/修炼塔 + 煞境高难 + 万物赋予台
// ═══════════════════════════════════════════════════════════════════════════

export type GameAct = 1 | 2 | 3 | 4;

export interface ActCeremonySpec {
  act: GameAct;
  badge: string;
  title: string;
  poeticLine: string;
  unlocks: readonly { name: string; tag: string }[];
  ctaLabel: string;
  ctaTarget: NoviceGuideTarget;
}

export interface CultivationMetrics {
  maxTier: number;
  maxNodes: number;
  /** 综合修炼步数（每大境 11 步：10 层小节点 + 1 次破境） */
  maxSteps: number;
  maxLevel: number;
  realmLabel: string;
}

export interface NextRealmUnlockForecast {
  stage: number;
  requirementLabel: string;
  unlockSummary: string;
  shortTag: string;
  readyToBreak: boolean;
}

/**
 * 统计玩家所有已拥有角色中的最高境界与等级（全队最高口径，绝不因主养高品道友而锁死进度！）
 */
export function getCultivationMetrics(state: PlayerState): CultivationMetrics {
  let maxTier = 0;
  let maxNodes = 0;
  let maxSteps = 0;
  let maxLevel = 1;
  const stride = CULTIVATION_NODES_PER_TIER + 1;
  for (const raw of Object.values(state.roster ?? {})) {
    if (!raw || !raw.owned) continue;
    const r = getProgress(state, raw.templateId);
    const tier = Math.max(0, Math.floor(r.breakthroughTier ?? 0));
    const nodes = Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, Math.floor(r.cultivationNodes ?? 0)));
    const steps = tier * stride + nodes;
    const level = Math.max(1, Math.floor(r.level ?? 1));
    if (steps > maxSteps) {
      maxSteps = steps;
      maxTier = tier;
      maxNodes = nodes;
    }
    if (level > maxLevel) {
      maxLevel = level;
    }
  }
  const base = breakthroughLabel(maxTier);
  const realmLabel =
    maxNodes >= CULTIVATION_NODES_PER_TIER
      ? `${base}圆满`
      : maxNodes > 0
        ? `${base}${maxNodes}重`
        : `${base}初境`;
  return { maxTier, maxNodes, maxSteps, maxLevel, realmLabel };
}

export interface GameProgressionView {
  act: GameAct;
  actBadge: string;
  actTitle: string;
  nextActHint: string | null;
  /** 全队最高境界/等级度量（纵向境界解锁的唯一真相源） */
  cultivation: CultivationMetrics;
  /** 下一阶境界/等级解锁预告（淡墨单行，全满时为 null） */
  nextRealmUnlock: NextRealmUnlockForecast | null;
  /** 开放修仙：已择天道枝干（前 2 枝自动入驻主修道果） */
  chosenBranches: DaoBranchId[];
  primaryBranches: DaoBranchId[];
  /** 当前尚未拍板的大道道果数（每破 1 重天劫得 1 枚，最多开满 4 枝） */
  availableBranchPoints: number;
  /** 野生破格偷跑解锁标记 */
  earlyUnlocks: string[];
  /** 已发现的六大隐藏天机秘闻 */
  discoveredSecrets: SecretDiscoveryId[];
  /** 凡/地/天品道基汇总 */
  foundation: DaoFoundationSummary;
  /** 当前开放的秘境星图（按境界与破劫分阶梯展开） */
  unlockedRealmIds: string[];
  tabs: {
    home: boolean;
    trials: boolean;
    characters: boolean;
    workshop: boolean;
    codex: boolean;
  };
  features: {
    expedition: boolean;
    expeditionTalents: boolean;
    expeditionPrayer: boolean;
    expeditionSha: boolean;
    demonInfuse: boolean;
    karmaTribulation: boolean;
    ascension: boolean;
    ascensionThunderMarks: boolean;
    tower: boolean;
    dungeonsTower: boolean;
    natalArtifact: boolean;
    idleDojo: boolean;
    idleDojoCap24h: boolean;
    moyuGamble: boolean;
    caveMarket: boolean;
    marketDoubleTreasure: boolean;
    gearWorkshop: boolean;
    gearEnhance: boolean;
    gearForge: boolean;
    gearWash: boolean;
    soulAspects: boolean;
    gacha: boolean;
    gachaAspect: boolean;
    causalForge: boolean;
    twinForge: boolean;
    avatarRoam: boolean;
  };
}

export const ACT_CEREMONY_SPECS: Record<GameAct, ActCeremonySpec> = {
  1: {
    act: 1,
    badge: '炼气初入',
    title: '初入仙途',
    poeticLine: '工位没变，你已握住第一缕异界灵锋。',
    unlocks: [
      { name: '仙途主庭', tag: '个人道场' },
      { name: '盾鸣古廊', tag: '秘境初探' },
      { name: '道友养成', tag: '修炼与配装' },
    ],
    ctaLabel: '踏入秘境初战 →',
    ctaTarget: 'trials:expedition',
  },
  2: {
    act: 2,
    badge: '初踏仙途',
    title: '洞府初开',
    poeticLine: '首探归来灵气初聚，你的随身洞府已为你敞开摸鱼灵脉与淬灵强化台。',
    unlocks: [
      { name: '道友 · 名宿寻访', tag: '扩充五人九宫阵 · 前几抽必出新名宿' },
      { name: '洞府 · 摸鱼道场', tag: '分钟级离线灵脉 · 带薪摸鱼' },
      { name: '洞府 · 装备强化', tag: '淬炼首批灵器 · 战力立升' },
    ],
    ctaLabel: '步入洞府 · 开启灵脉 →',
    ctaTarget: 'workshop:dojo',
  },
  3: {
    act: 3,
    badge: '破境择道',
    title: '大道初分',
    poeticLine: '天劫既渡，大道道果凝成——阵道、法相、魔修、器灵四枝任你亲手拍板先后！',
    unlocks: [
      { name: '天道四枝星盘', tag: '自由择道 · 绝不排队' },
      { name: '定向锻造 & 修炼塔', tag: '破劫纵深 · 装备锻造与爬塔启封' },
      { name: '摸鱼连押加码', tag: '见好就收 · 高倍摸鱼奇遇' },
    ],
    ctaLabel: '前往仙途 · 拍板择道 →',
    ctaTarget: 'home',
  },
  4: {
    act: 4,
    badge: '万法归宗',
    title: '大道圆融',
    poeticLine: '诸道汇流、因果成环，万法归墟与元婴出窍尽在掌中。',
    unlocks: [
      { name: '四枝全通', tag: '因果 · 法相 · 心魔 · 器灵' },
      { name: '万法归墟', tag: '8层深渊 · 四法炼魔' },
      { name: '元婴出窍', tag: '遣婴云游 · 极渊寻宝' },
    ],
    ctaLabel: '深入万法归墟 →',
    ctaTarget: 'trials:expedition',
  },
};

function canAffordRealmStep(state: PlayerState): boolean {
  const xiuwei = getItemCount(state, 'xiuwei');
  for (const raw of Object.values(state.roster ?? {})) {
    if (!raw || !raw.owned) continue;
    const r = getProgress(state, raw.templateId);
    const tier = Math.max(0, Math.floor(r.breakthroughTier ?? 0));
    const nodes = Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, Math.floor(r.cultivationNodes ?? 0)));
    if (nodes < CULTIVATION_NODES_PER_TIER) {
      if (r.level >= cultivationNodeMinLevel(tier, nodes) && xiuwei >= cultivationNodeCost(tier, nodes)) {
        return true;
      }
    } else if (!isMaxRealm(tier) && r.level >= minBreakthroughLevel(tier) && xiuwei >= breakthroughCost(tier)) {
      return true;
    }
  }
  return false;
}

export function getGameProgression(state: PlayerState): GameProgressionView {
  const cleared = Math.max(0, state.chapterCleared ?? 0);
  const wins = Math.max(0, state.wins ?? 0);
  const metaMap = state.expeditionMeta?.highestClearedTierByRealm ?? {};
  const clearedRealms = Object.keys(metaMap);
  const cult = getCultivationMetrics(state);
  // 完整结束首趟秘境（凯旋/归卷）或已有胜场才结束 Act 1，绝不在首趟秘境半路打断玩家！
  const hasFinishedFirstRun =
    wins >= 1 ||
    state.expeditionRun?.phase === 'finished' ||
    clearedRealms.length > 0 ||
    (state.expeditionMeta?.seals ?? 0) > 0;
  const hasArtifact = Boolean(state.natalArtifact);
  const hasDojoTouched = Boolean(state.gathering) || Boolean(state.idleDojo?.quickDay);

  const open = normalizeDaoOpen(state.daoOpen);
  const chosenBranches = effectiveChosenBranches(state);
  const primaryBranches = primaryDaoBranches(state);
  const branchPoints = availableBranchPoints(state);
  const foundation = daoFoundationSummary(state);

  const hasBranch = (b: DaoBranchId) => chosenBranches.includes(b);
  const hasEarly = (k: string) => open.earlyUnlocks.includes(k);

  // 隐藏食谱联动：破劫一重后喂出【天机器灵】，哪怕未选阵道也提前开启 1 个器灵法阵槽（绝不在首重天劫前剧透《道藏》！）
  const artTemp = state.natalArtifact
    ? resolveArtifactTemperament(normalizeAffinities(state.natalArtifact.affinities))
    : null;
  const hasCelestialLoom = cleared >= 1 && artTemp?.id === 'celestial_loom';

  // 首趟秘境进行中强制冻结在 Act 1（已通过升级/资产越过 Act 1 的除外），避免战斗半路弹窗打断
  const midFirstRunFreeze = Boolean(
    state.expeditionRun &&
      state.expeditionRun.phase !== 'finished' &&
      cleared === 0 &&
      !hasArtifact &&
      !hasDojoTouched &&
      chosenBranches.length === 0 &&
      clearedRealms.length === 0 &&
      (state.expeditionMeta?.seals ?? 0) === 0 &&
      cult.maxTier === 0 &&
      cult.maxLevel < 10,
  );

  // 纵向境界/等级 × 实战双轨 OR 解锁阶梯（炼气阶梯：Lv.1/5/10/18/28/40/55/70/85/95 逐重启脉，老档单调不回退）
  const stage1Open =
    !midFirstRunFreeze &&
    (hasFinishedFirstRun ||
      hasArtifact ||
      hasDojoTouched ||
      cleared >= 1 ||
      chosenBranches.length > 0 ||
      cult.maxTier >= 1 ||
      cult.maxNodes >= 3 ||
      cult.maxLevel >= 10);

  const stage2Open =
    stage1Open &&
    (cult.maxTier >= 1 ||
      cult.maxNodes >= 4 ||
      cult.maxLevel >= 20 ||
      wins >= 2 ||
      hasArtifact ||
      cleared >= 1 ||
      chosenBranches.length > 0);

  const stage3Open =
    stage2Open && (cult.maxTier >= 1 || cult.maxLevel >= 100 || cleared >= 1 || chosenBranches.length >= 1);

  const stage4Open =
    stage3Open && (cult.maxTier >= 2 || cult.maxLevel >= 200 || cleared >= 2 || chosenBranches.length >= 2);

  const idleDojoCap24h = stage4Open && (cult.maxTier >= 3 || cult.maxLevel >= 320 || cleared >= 4);
  const marketDoubleTreasure = stage4Open && (cult.maxTier >= 4 || cult.maxLevel >= 460 || cleared >= 5);
  const avatarRoam = stage4Open && (cult.maxTier >= 5 || cult.maxLevel >= 640 || cleared >= 5);

  // 秘境星图严格与「境界脉络」承诺一致：破劫一重（或 Lv.35/筑基）立刻启卷 2~3（彻底消除 Lv.10→100 的 90 级真空！）
  // 破劫二重（或筑基 Lv.100）启卷 4~5；元婴境 Lv.640（或破劫七重）统一启终局卷 6 万法归墟！
  const midRealms1Open =
    cleared >= 1 ||
    cult.maxTier >= 1 ||
    cult.maxLevel >= 35 ||
    clearedRealms.includes('realm_oil_cavern') ||
    clearedRealms.includes('realm_raven_cliff');
  const midRealms2Open =
    cleared >= 2 ||
    cult.maxTier >= 2 ||
    cult.maxLevel >= 200 ||
    clearedRealms.includes('realm_blood_tomb') ||
    clearedRealms.includes('realm_mirror_realm');
  const maxClearedSha = Object.values(metaMap).reduce<number>(
    (m, v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(m, v) : m),
    -1,
  );
  const abyssOpen =
    cult.maxTier >= 5 ||
    cult.maxLevel >= 640 ||
    (cleared >= 6 && maxClearedSha >= 2) ||
    cleared >= 7 ||
    clearedRealms.includes('realm_void_abyss');

  const unlockedRealmIds: string[] = ['realm_shield_corridor'];
  if (midRealms1Open) {
    unlockedRealmIds.push('realm_oil_cavern', 'realm_raven_cliff');
  }
  if (midRealms2Open) {
    unlockedRealmIds.push('realm_blood_tomb', 'realm_mirror_realm');
  }
  if (abyssOpen) {
    unlockedRealmIds.push('realm_void_abyss');
  }

  // 计算下一阶境界解锁预告（仅一条淡墨预告，绝不堆满屏锁头）
  const readyToBreakNow = canAffordRealmStep(state);
  let nextRealmUnlock: NextRealmUnlockForecast | null = null;
  if (!stage1Open) {
    nextRealmUnlock = {
      stage: 1,
      requirementLabel: '完成首探 或 炼气 3 重（Lv.10）',
      unlockSummary: '洞府 · 摸鱼道场 · 装备强化 · 道友寻访',
      shortTag: 'Lv.10 · 洞府初开',
      readyToBreak: false,
    };
  } else if (!stage2Open) {
    nextRealmUnlock = {
      stage: 2,
      requirementLabel: '炼气 4 重（Lv.10+）或 再探 1 趟',
      unlockSummary: '本命法宝 · 坊市货栈 · 秘境灵枢 · 破劫飞升',
      shortTag: '炼气4重 · 本命法宝与坊市',
      readyToBreak: false,
    };
  } else if (!stage3Open) {
    nextRealmUnlock = {
      stage: 3,
      requirementLabel: '筑基境（Lv.100）或 破劫一重',
      unlockSummary: '定向锻造 · 修炼塔 · 摸鱼连押 · 丹窟与落鸦',
      shortTag: '筑基 / Lv.100 · 定向锻造与修炼塔',
      readyToBreak: readyToBreakNow,
    };
  } else if (!stage4Open) {
    nextRealmUnlock = {
      stage: 4,
      requirementLabel: cult.maxTier < 1 ? '破劫二重（Lv.30）或 筑基境（Lv.100）' : '开光境（Lv.200）或 破劫二重',
      unlockSummary: '词缀洗炼 · 流派祈愿 · 雷纹渡劫 · 古陵与幻界',
      shortTag: cult.maxTier < 1 ? '破劫二重 / 筑基 · 洗炼祈愿与古陵幻界' : '开光 / Lv.200 · 洗炼祈愿与雷纹渡劫',
      readyToBreak: readyToBreakNow,
    };
  } else if (cult.maxTier < 1) {
    nextRealmUnlock = {
      stage: 5,
      requirementLabel: '筑基境（Lv.100）',
      unlockSummary: '破劫三重（筑基）· 筑基灵器装等跃升 · 大道底蕴',
      shortTag: '筑基 / Lv.100 · 破劫三重与大境跃升',
      readyToBreak: readyToBreakNow,
    };
  } else if (cult.maxTier < 2) {
    nextRealmUnlock = {
      stage: 6,
      requirementLabel: '开光境（Lv.200）',
      unlockSummary: '破劫四重（开光）· 开光高阶器纹 · 灵脉进阶',
      shortTag: '开光 / Lv.200 · 破劫四重与高阶器纹',
      readyToBreak: readyToBreakNow,
    };
  } else if (!idleDojoCap24h) {
    nextRealmUnlock = {
      stage: 7,
      requirementLabel: '辟谷境（Lv.320）或 破劫五重',
      unlockSummary: '摸鱼道场 24h 灵脉离线蓄满上限',
      shortTag: '辟谷 / Lv.320 · 24h 灵脉上限',
      readyToBreak: readyToBreakNow,
    };
  } else if (!marketDoubleTreasure) {
    nextRealmUnlock = {
      stage: 8,
      requirementLabel: '金丹境（Lv.460）或 破劫六重',
      unlockSummary: '坊市双奇珍黑货 · 高阶培元丹产线',
      shortTag: '金丹 / Lv.460 · 坊市双奇珍',
      readyToBreak: readyToBreakNow,
    };
  } else if (!avatarRoam) {
    nextRealmUnlock = {
      stage: 9,
      requirementLabel: '元婴境（Lv.640）或 破劫七重',
      unlockSummary: '元婴出窍 · 身外化身云游走私秘宝',
      shortTag: '元婴 / Lv.640 · 化身云游',
      readyToBreak: readyToBreakNow,
    };
  } else if (!abyssOpen) {
    nextRealmUnlock = {
      stage: 10,
      requirementLabel: '元婴境（Lv.640）或 破劫七重',
      unlockSummary: '万法归墟 · 八层深渊',
      shortTag: '元婴 / Lv.640 · 万法归墟',
      readyToBreak: readyToBreakNow,
    };
  }

  if (!stage1Open) {
    return {
      act: 1,
      actBadge: '炼气初入',
      actTitle: '初入仙途',
      nextActHint: '踏入「盾鸣古廊」完成首探（或升至 Lv.10 炼气 3 重），开启【洞府 · 摸鱼道场 · 装备强化 · 道友寻访】',
      cultivation: cult,
      nextRealmUnlock,
      chosenBranches,
      primaryBranches,
      availableBranchPoints: branchPoints,
      earlyUnlocks: open.earlyUnlocks,
      discoveredSecrets: open.discoveredSecrets,
      foundation,
      unlockedRealmIds,
      tabs: { home: true, trials: true, characters: true, workshop: false, codex: false },
      features: {
        expedition: true,
        expeditionTalents: false,
        expeditionPrayer: false,
        expeditionSha: false,
        demonInfuse: false,
        karmaTribulation: false,
        ascension: false,
        ascensionThunderMarks: false,
        tower: false,
        dungeonsTower: false,
        natalArtifact: false,
        idleDojo: false,
        idleDojoCap24h: false,
        moyuGamble: false,
        caveMarket: false,
        marketDoubleTreasure: false,
        gearWorkshop: false,
        gearEnhance: false,
        gearForge: false,
        gearWash: false,
        soulAspects: false,
        gacha: false,
        gachaAspect: false,
        causalForge: false,
        twinForge: false,
        avatarRoam: false,
      },
    };
  }

  const causalOpen = hasBranch('causal') || hasEarly('causal_slot') || hasCelestialLoom;
  const aspectOpen = hasBranch('aspect') || hasEarly('aspect_early');
  const demonOpen = hasBranch('demon') || hasEarly('karma_rift');
  const demonInfuseOpen = hasBranch('demon') || hasEarly('demon_slot');
  const artifactOpen = hasBranch('artifact') || hasEarly('twin_early');

  // 判定当前宏观幕次（严守不提前跃迁 Act 3：必须渡过首重天劫或已择枝干方进 Act 3）
  let act: GameAct = 2;
  let actBadge = stage2Open ? '炼气定锚' : '炼气小成';
  let actTitle = stage2Open ? '辟府铸宝' : '洞府初开';
  let nextActHint: string | null = stage2Open
    ? '渡过「破劫飞升 · 第一重」获得首枚【大道道果】，从天道四枝中亲手决定你的修仙路线！'
    : '服丹升至 Lv.10 吐纳冲破【炼气 4 重】（或再探 1 趟秘境），解锁本命法宝、坊市货栈与破劫飞升！';

  if (chosenBranches.length >= 3 || cleared >= 4) {
    act = 4;
    actBadge = '万法归宗';
    actTitle = '大道圆融';
    nextActHint =
      branchPoints > 0
        ? `尚有 ${branchPoints} 枚【大道道果】待拍板，前往仙途择道展开余下枝干！`
        : chosenBranches.length < DAO_BRANCHES.length
          ? '继续渡过下一重破劫飞升，集齐天道四枝并冲击天品无暇道基！'
          : null;
  } else if (cleared >= 1 || chosenBranches.length >= 1) {
    act = 3;
    actBadge = '破境择道';
    actTitle = branchPoints > 0 ? '道果待择' : `已通 ${chosenBranches.length}/4 枝`;
    nextActHint =
      branchPoints > 0
        ? `✦ 你有 ${branchPoints} 枚【大道道果】待点亮！在仙途主庭任选下一条大道枝干`
        : `继续破劫夺道果（已开 ${chosenBranches.length}/4 枝），山海深处另有未载于典籍的机缘！`;
  }

  const gearEnhance = stage1Open;
  const gearForge = stage3Open;
  const gearWash = stage4Open;

  return {
    act,
    actBadge,
    actTitle,
    nextActHint,
    cultivation: cult,
    nextRealmUnlock,
    chosenBranches,
    primaryBranches,
    availableBranchPoints: branchPoints,
    earlyUnlocks: open.earlyUnlocks,
    discoveredSecrets: open.discoveredSecrets,
    foundation,
    unlockedRealmIds,
    tabs: {
      home: true,
      trials: true,
      characters: true,
      workshop: true,
      codex: causalOpen || artifactOpen,
    },
    features: {
      expedition: true,
      expeditionTalents: stage2Open,
      expeditionPrayer: stage4Open,
      expeditionSha: clearedRealms.length > 0 || demonOpen || hasEarly('sha_early'),
      demonInfuse: demonInfuseOpen,
      karmaTribulation: demonOpen,
      ascension: stage2Open,
      ascensionThunderMarks: stage4Open || Object.keys(state.realmGrades ?? {}).length >= 2,
      tower: stage3Open,
      dungeonsTower: artifactOpen,
      natalArtifact: stage2Open,
      idleDojo: true,
      idleDojoCap24h,
      moyuGamble: stage3Open || demonOpen,
      caveMarket: stage2Open,
      marketDoubleTreasure,
      gearWorkshop: gearEnhance || gearForge || gearWash,
      gearEnhance,
      gearForge,
      gearWash,
      soulAspects: aspectOpen,
      gacha: stage1Open,
      gachaAspect: aspectOpen,
      causalForge: causalOpen,
      twinForge: artifactOpen,
      avatarRoam,
    },
  };
}

/**
 * 兼容旧版 3 阶段披露读取（新前端已全面接入 getGameProgression 四幕引擎）
 */
export function getProgressiveDisclosure(state: PlayerState): ProgressiveDisclosureView {
  const cleared = Math.max(0, state.chapterCleared ?? 0);
  const wins = Math.max(0, state.wins ?? 0);
  const hasDao = (state.daoCodex?.discoveredResonances?.length ?? 0) > 0;
  const hasAspect = Object.keys(state.soulAspects?.owned ?? {}).length > 0;
  const hasExpeditionClear = state.expeditionRun?.outcome === 'cleared';

  if (cleared >= 2 || hasDao || hasExpeditionClear) {
    return {
      stage: 3,
      stageName: '万法归宗',
      headline: '炼魔台、20 项《道藏》共鸣与 72 尊名宿法相已全面开放',
      revealed: {
        expedition: true,
        caveMarket: true,
        soulAspects: true,
        daoCodex: true,
        demonForge: true,
      },
      nextUnlockHint: null,
    };
  }

  if (cleared >= 1 || wins >= 3 || hasAspect) {
    return {
      stage: 2,
      stageName: '秘境试炼',
      headline: '已开放洞府坊市、名宿法相附体与《道藏》共鸣推演',
      revealed: {
        expedition: true,
        caveMarket: true,
        soulAspects: true,
        daoCodex: true,
        demonForge: false,
      },
      nextUnlockHint: '通关第二章或在秘境中首次触发《道藏》共鸣，即可开启【万物炼魔台】',
    };
  }

  return {
    stage: 1,
    stageName: '初入仙途',
    headline: '先在九宫阵中体验出招与秘境初探，逐步解锁洞府与万法',
    revealed: {
      expedition: true,
      caveMarket: false,
      soulAspects: false,
      daoCodex: true,
      demonForge: false,
    },
    nextUnlockHint: '通关第一章或累计 3 场胜利，即可开启【洞府坊市】与【名宿法相】',
  };
}

export interface OnboardingMilestoneDef {
  id: 'ob_first_expedition' | 'ob_first_dao' | 'ob_first_aspect';
  title: string;
  goal: string;
  rewardLabel: string;
  rewards: readonly { itemId: string; count: number }[];
  checkReady: (state: PlayerState) => boolean;
}

/** 黄金前 15 分钟三步礼引：秘境首战 → 初悟道韵 → 唤醒并附体首尊名宿法相 */
export const ONBOARDING_MILESTONES: readonly OnboardingMilestoneDef[] = [
  {
    id: 'ob_first_expedition',
    title: '一 · 初探秘境',
    goal: '进入秘境行推进 1 层或取得首胜',
    rewardLabel: '调息丹 ×2 · 寻访帖 ×1',
    rewards: [
      { itemId: 'cons_battle_rations', count: 2 },
      { itemId: 'ticket', count: 1 },
    ],
    checkReady(state) {
      return (state.wins ?? 0) >= 1 || Boolean(state.expeditionRun && state.expeditionRun.depth >= 2) || state.expeditionRun?.phase === 'finished';
    },
  },
  {
    id: 'ob_first_dao',
    title: '二 · 初悟道韵',
    goal: '触发任意《道藏》共鸣或领悟万物赋予',
    rewardLabel: '悟道茶 ×2 · 寻访帖 ×1 · 寻访缘分 +50',
    rewards: [
      { itemId: 'cons_wudao_tea', count: 2 },
      { itemId: 'ticket', count: 1 },
      { itemId: 'fate_token', count: 50 },
    ],
    checkReady(state) {
      return (
        (state.daoCodex?.discoveredResonances?.length ?? 0) > 0 ||
        Boolean(state.twin?.hasTwin) ||
        (state.twin?.learned?.length ?? 0) > 0
      );
    },
  },
  {
    id: 'ob_first_aspect',
    title: '三 · 法相附体',
    goal: '唤醒并为任意道友附体 1 尊名宿法相',
    rewardLabel: '淬灵石 ×8 · 灵石 ×300',
    rewards: [
      { itemId: 'enhance_stone', count: 8 },
      { itemId: 'gold', count: 300 },
    ],
    checkReady(state) {
      const aspects = normalizeSoulAspects(state);
      return Object.keys(aspects.mounted).length > 0;
    },
  },
];

export function listOnboardingMilestones(state: PlayerState) {
  const claimed = new Set(state.onboardingClaims ?? []);
  return ONBOARDING_MILESTONES.map((m) => ({
    ...m,
    claimed: claimed.has(m.id),
    ready: !claimed.has(m.id) && m.checkReady(state),
  }));
}

export function claimOnboardingMilestone(
  state: PlayerState,
  id: OnboardingMilestoneDef['id'],
): { ok: boolean; state: PlayerState; message: string } {
  const def = ONBOARDING_MILESTONES.find((m) => m.id === id);
  if (!def) return { ok: false, state, message: '未知指引里程碑。' };
  const claimed = new Set(state.onboardingClaims ?? []);
  if (claimed.has(id)) return { ok: false, state, message: '该礼引奖励已领取。' };
  if (!def.checkReady(state)) return { ok: false, state, message: `尚未达成：${def.goal}` };
  const tx = transactItems(state, { gain: def.rewards });
  if (!tx.ok) return { ok: false, state, message: tx.message };
  return {
    ok: true,
    state: {
      ...tx.state,
      onboardingClaims: [...claimed, id],
    },
    message: `达成【${def.title}】！获赠 ${def.rewardLabel}。`,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 八步「仙途引路」新手主线指引（全局置顶单行任务带 + 一键直达目标页签 + 阶梯奖励）
// ═══════════════════════════════════════════════════════════════════════════

export type NoviceGuideTarget =
  | 'home'
  | 'workshop:dojo'
  | 'workshop:artifact'
  | 'characters'
  | 'trials:expedition'
  | 'codex'
  | 'gacha'
  | 'trials:ascension';

export type NoviceGuideStepId =
  | 'guide_4_expedition'
  | 'guide_3_grow'
  | 'guide_gacha_recruit'
  | 'guide_2_artifact'
  | 'guide_1_dojo'
  | 'guide_5_causal'
  | 'guide_6_aspect'
  | 'guide_7_ascension'
  | 'guide_8_treasure';

export interface NoviceGuideStepDef {
  id: NoviceGuideStepId;
  order: number;
  act: GameAct;
  title: string;
  actionHint: string;
  target: NoviceGuideTarget;
  targetLabel: string;
  rewardLabel: string;
  rewards: readonly { itemId: string; count: number }[];
  daoSeals?: number;
  treasureId?: TreasureId;
  checkReady: (state: PlayerState) => boolean;
}

/**
 * 正常游戏节奏「先战后养 · 四幕八步」仙途引路：
 *   第一幕（初入仙途）：① 初试锋芒（先打仗爽到） → ② 厉兵秣马（携战利品修炼升级）
 *   第二幕（辟府铸宝）：③ 铸就本命（滴血认主） → ④ 双界吐纳（开启挂机灵脉）
 *   第三幕（悟道编阵）：⑤ 编织因果（自编法阵） → ⑥ 法相附体 → ⑦ 破劫飞升（0体力雷劫）
 *   第四幕（万法归宗）：⑧ 祭炼奇珍（血煞魔珠祭炼法宝，全面步入终局）
 */
export const NOVICE_GUIDE_STEPS: readonly NoviceGuideStepDef[] = [
  {
    id: 'guide_4_expedition',
    order: 1,
    act: 1,
    title: '初试锋芒',
    actionHint: '完成第一趟「盾鸣古廊」秘境行（凯旋或平安撤离皆可），赢取首批装备、修为与培元丹',
    target: 'trials:expedition',
    targetLabel: '踏入秘境',
    rewardLabel: '修为 +80 · 小培元丹 ×4 · 悟道印 +12',
    rewards: [
      { itemId: 'xiuwei', count: 80 },
      { itemId: 'exp_pill_1', count: 4 },
      { itemId: 'equipment_fragments', count: 6 },
    ],
    daoSeals: 12,
    checkReady(state) {
      return (
        (state.wins ?? 0) >= 1 ||
        state.expeditionRun?.phase === 'finished' ||
        Object.keys(state.expeditionMeta?.highestClearedTierByRealm ?? {}).length > 0 ||
        (state.expeditionMeta?.seals ?? 0) > 0
      );
    },
  },
  {
    id: 'guide_3_grow',
    order: 2,
    act: 1,
    title: '厉兵秣马',
    actionHint: '携刚得修为与培元丹，在仙途主庭或道友页点 1 次「周天吐纳」或「服丹升级」',
    target: 'home',
    targetLabel: '回仙途突破',
    rewardLabel: '寻访帖 ×1 · 淬灵石 ×6 · 灵石 +150 · 修为 +50',
    rewards: [
      { itemId: 'ticket', count: 1 },
      { itemId: 'enhance_stone', count: 6 },
      { itemId: 'gold', count: 150 },
      { itemId: 'xiuwei', count: 50 },
    ],
    checkReady(state) {
      return (
        (state.expPillsUsed ?? 0) > 0 ||
        Object.values(state.roster ?? {}).some(
          (r) =>
            r.owned &&
            ((r.cultivationNodes ?? 0) > 0 || (r.breakthroughTier ?? 0) > 0),
        )
      );
    },
  },
  {
    id: 'guide_gacha_recruit',
    order: 3,
    act: 2,
    title: '广邀名宿',
    actionHint: '携刚获寻访帖赴「道友 · 寻访」招揽第 3 位名宿并上阵，九宫阵容初具规模！',
    target: 'gacha',
    targetLabel: '去寻访名宿',
    rewardLabel: '寻访帖 ×1 · 小培元丹 ×4 · 灵石 +160',
    rewards: [
      { itemId: 'ticket', count: 1 },
      { itemId: 'exp_pill_1', count: 4 },
      { itemId: 'gold', count: 160 },
    ],
    checkReady(state) {
      const ownedCount = Object.values(state.roster ?? {}).filter((r) => r && r.owned).length;
      return ownedCount >= 3 || (state.gachaLegendaryPity ?? 0) >= 1 || (state.gachaPity ?? 0) >= 1;
    },
  },
  {
    id: 'guide_1_dojo',
    order: 4,
    act: 2,
    title: '双界吐纳',
    actionHint: '步入刚揭幕的洞府·摸鱼道场，开启灵脉吐纳或点 1 次「带薪摸鱼」',
    target: 'workshop:dojo',
    targetLabel: '开启灵脉',
    rewardLabel: '寻访帖 ×1 · 灵石 +180 · 修为 +60',
    rewards: [
      { itemId: 'ticket', count: 1 },
      { itemId: 'gold', count: 180 },
      { itemId: 'xiuwei', count: 60 },
    ],
    checkReady(state) {
      return (
        Boolean(state.idleDojo?.manualStarted) ||
        Boolean(state.idleDojo?.quickDay) ||
        (state.idleDojo?.recentAnecdotes?.length ?? 0) > 0
      );
    },
  },
  {
    id: 'guide_2_artifact',
    order: 5,
    act: 2,
    title: '铸就本命',
    actionHint: '步入「洞府 · 本命法宝」，免费滴血认主铸就一宝四态随战器',
    target: 'workshop:artifact',
    targetLabel: '去铸本命',
    rewardLabel: '寻访帖 ×1 · 寻访缘分 +20 · 调息丹 ×2',
    rewards: [
      { itemId: 'ticket', count: 1 },
      { itemId: 'fate_token', count: 20 },
      { itemId: 'cons_battle_rations', count: 2 },
    ],
    checkReady(state) {
      return Boolean(state.natalArtifact);
    },
  },
  {
    id: 'guide_7_ascension',
    order: 6,
    act: 2,
    title: '破劫飞升',
    actionHint: '前往秘境·破劫飞升 0 体力渡过第 1 重天劫，夺得首枚【大道道果】！',
    target: 'trials:ascension',
    targetLabel: '去渡一重劫',
    rewardLabel: '天材地宝【血煞魔珠】×1 · 悟道印 +15',
    rewards: [],
    daoSeals: 15,
    treasureId: 'treasure_blood_orb',
    checkReady(state) {
      return (state.chapterCleared ?? 0) >= 1;
    },
  },
  {
    id: 'guide_5_causal',
    order: 7,
    act: 3,
    title: '破境择道',
    actionHint: '返回仙途主庭，在【天道四枝星盘】亲手点亮你的第 1 条主修大道！',
    target: 'home',
    targetLabel: '去主庭择道',
    rewardLabel: '悟道茶 ×2 · 灵石 +200',
    rewards: [
      { itemId: 'cons_wudao_tea', count: 2 },
      { itemId: 'gold', count: 200 },
    ],
    checkReady(state) {
      return (
        effectiveChosenBranches(state).length >= 1 ||
        (state.customLaws?.filter((l) => l.enabled !== false).length ?? 0) >= 1
      );
    },
  },
  {
    id: 'guide_6_aspect',
    order: 8,
    act: 3,
    title: '施展本道',
    actionHint: '体验所选大道核心：编 1 条因果法阵 / 附体 1 尊名宿法相 / 斩破 1 次活体心魔 / 铭刻万物道韵均可达成！',
    target: 'home',
    targetLabel: '前往体验',
    rewardLabel: '寻访帖 ×1 · 寻访缘分 +50 · 淬灵石 ×8',
    rewards: [
      { itemId: 'ticket', count: 1 },
      { itemId: 'fate_token', count: 50 },
      { itemId: 'enhance_stone', count: 8 },
    ],
    checkReady(state) {
      return (
        (state.customLaws?.filter((l) => l.enabled !== false).length ?? 0) >= 1 ||
        Object.keys(normalizeSoulAspects(state).mounted).length > 0 ||
        (state.karma?.demonClears ?? 0) >= 1 ||
        (state.twin?.arts?.length ?? 0) >= 1 ||
        effectiveChosenBranches(state).length >= 2
      );
    },
  },
  {
    id: 'guide_8_treasure',
    order: 9,
    act: 4,
    title: '祭炼奇珍',
    actionHint: '前往洞府·本命法宝，祭入天材地宝解锁神通（或吞噬闲置装升至 Lv.5）',
    target: 'workshop:artifact',
    targetLabel: '去炼奇珍',
    rewardLabel: '寻访帖 ×2 · 灵石 +400 · 悟道印 +20',
    rewards: [
      { itemId: 'ticket', count: 2 },
      { itemId: 'gold', count: 400 },
    ],
    daoSeals: 20,
    checkReady(state) {
      return Boolean(
        state.natalArtifact &&
          (state.natalArtifact.unlockedPowers.length > 0 || state.natalArtifact.level >= 5),
      );
    },
  },
];

export function isGuideTargetUnlocked(prog: GameProgressionView, target: NoviceGuideTarget): boolean {
  switch (target) {
    case 'home':
    case 'characters':
    case 'trials:expedition':
      return true;
    case 'workshop:dojo':
      return prog.tabs.workshop && prog.features.idleDojo;
    case 'workshop:artifact':
      return prog.tabs.workshop && prog.features.natalArtifact;
    case 'trials:ascension':
      return prog.features.ascension;
    case 'gacha':
      return prog.features.gacha;
    case 'codex':
      return prog.tabs.codex;
  }
}

export interface NoviceGuideStepView extends NoviceGuideStepDef {
  claimed: boolean;
  ready: boolean;
}

export interface NoviceGuideView {
  steps: NoviceGuideStepView[];
  claimedCount: number;
  totalCount: number;
  readyCount: number;
  completedAll: boolean;
  /** 当前最优先展示给玩家的单一焦点任务（优先可领奖，其次首个未完成） */
  currentStep: NoviceGuideStepView | null;
}

export function getNoviceGuideView(state: PlayerState): NoviceGuideView {
  const claimedSet = new Set(state.onboardingClaims ?? []);
  const prog = getGameProgression(state);
  const steps: NoviceGuideStepView[] = NOVICE_GUIDE_STEPS.map((step) => {
    const claimed = claimedSet.has(step.id);
    const ready = !claimed && step.checkReady(state);
    // 保证任意激活步骤的直达目标 100% 已解锁，绝不出现“指到锁住模块”或“留在原页无响应”的死链
    let effectiveTarget = step.target;
    let effectiveTargetLabel = step.targetLabel;
    let effectiveActionHint = step.actionHint;
    if (!claimed && !ready && step.id === 'guide_6_aspect') {
      const branches = effectiveChosenBranches(state);
      const primary = branches[0];
      if (primary === 'aspect' && prog.features.gacha) {
        effectiveTarget = 'gacha';
        effectiveTargetLabel = '去唤醒法相';
        effectiveActionHint = '前往「道友 · 寻访」唤醒名宿法相，或在道友详情页为主力附体 1 尊名宿法相！';
      } else if (primary === 'demon') {
        effectiveTarget = 'trials:expedition';
        effectiveTargetLabel = '去秘境引劫';
        effectiveActionHint = '前往「秘境行」加码引劫攒天机劫气，满 100 后 0 体力斩破活体心魔！';
      } else if (prog.tabs.codex) {
        effectiveTarget = 'codex';
        effectiveTargetLabel = primary === 'artifact' ? '去铭刻道韵' : '去道藏编阵';
        effectiveActionHint =
          primary === 'artifact'
            ? '前往「《道藏》」为武器/胸甲铭刻万物道韵，或点亮首条因果法阵即刻演武！'
            : '前往「《道藏》」点击一键载入启蒙回路或自编 1 条因果法阵，即刻验阵！';
      } else {
        effectiveTarget = 'trials:expedition';
        effectiveTargetLabel = '去秘境历练';
      }
    }
    if (!claimed && !ready && !isGuideTargetUnlocked(prog, effectiveTarget)) {
      if (effectiveTarget === 'workshop:artifact' || effectiveTarget === 'trials:ascension') {
        const canCultNow = previewCultivationStep(state, 'hero').ready;
        const canPillNow = previewPillLevelUp(state, 'hero', 1).ready;
        if (canCultNow || canPillNow) {
          effectiveTarget = 'home';
          effectiveTargetLabel = canCultNow ? '去仙途吐纳冲重' : '去仙途服丹升级';
          effectiveActionHint =
            step.target === 'workshop:artifact'
              ? '手头资源充裕！在仙途服丹升级并吐纳冲破【炼气 4 重】（或再探 1 趟秘境），立刻解封本命法宝！'
              : '手头资源充裕！在仙途服丹升级并吐纳冲破【炼气 4 重】（或再探 1 趟秘境），立刻解封破劫飞升！';
        } else {
          effectiveTarget = 'trials:expedition';
          effectiveTargetLabel = '去秘境历练';
          effectiveActionHint =
            step.target === 'workshop:artifact'
              ? '再探 1 趟秘境或吐纳冲破【炼气 4 重】解封洞府·本命法宝，再前往滴血认主'
              : '再探 1 趟秘境或吐纳冲破【炼气 4 重】解封破劫飞升，再 0 体力渡首重天劫';
        }
      } else if (effectiveTarget === 'workshop:dojo') {
        effectiveTarget = 'trials:expedition';
        effectiveTargetLabel = '踏入秘境';
        effectiveActionHint = '先完成首趟秘境（或升至 Lv.10 炼气 3 重）开启洞府灵脉，再点「带薪摸鱼」';
      } else {
        effectiveTarget = 'home';
        effectiveTargetLabel = '前往仙途';
      }
    }
    return {
      ...step,
      target: effectiveTarget,
      targetLabel: effectiveTargetLabel,
      actionHint: effectiveActionHint,
      claimed,
      ready,
    };
  });
  const claimedCount = steps.filter((s) => s.claimed).length;
  const readyCount = steps.filter((s) => s.ready).length;
  const currentStep =
    steps.find((s) => s.ready) ?? steps.find((s) => !s.claimed) ?? null;
  return {
    steps,
    claimedCount,
    totalCount: steps.length,
    readyCount,
    completedAll: claimedCount >= steps.length,
    currentStep,
  };
}

export function claimNoviceGuideStep(
  state: PlayerState,
  id: NoviceGuideStepId,
): { ok: boolean; state: PlayerState; message: string } {
  const def = NOVICE_GUIDE_STEPS.find((s) => s.id === id);
  if (!def) return { ok: false, state, message: '未知仙途引路任务。' };
  const claimed = new Set(state.onboardingClaims ?? []);
  if (claimed.has(id)) return { ok: false, state, message: '该步指引奖励已领取。' };
  if (!def.checkReady(state)) return { ok: false, state, message: `尚未达成：${def.actionHint}` };

  let next = state;
  if (def.rewards.length > 0) {
    const tx = transactItems(next, { gain: def.rewards });
    if (!tx.ok) return { ok: false, state, message: tx.message };
    next = tx.state;
  }
  if (def.daoSeals && def.daoSeals > 0) {
    next = grantDaoSeals(next, def.daoSeals);
  }
  if (def.treasureId) {
    next = grantHeavenlyTreasure(next, def.treasureId, 1);
  }
  next = {
    ...next,
    onboardingClaims: [...claimed, id],
  };
  return {
    ok: true,
    state: next,
    message: `✦ 达成第 ${def.order} 步【${def.title}】！获赠 ${def.rewardLabel}。`,
  };
}

/**
 * 破劫飞升境界门槛：防止首日炼气 5 重越界连穿筑基/开光天劫导致四幕塌缩与常识境界错位。
 * 第 1 重（问心劫）于炼气 4 重即开放；第 2~7 重依次锚定筑基/开光/辟谷/金丹/元婴/化神（或对应压境百级）。
 */
export function ascensionOrderRealmGate(
  state: PlayerState,
  order: number,
): { unlocked: boolean; requiredLabel: string; minTier: number; minLevel: number } {
  const o = Math.max(1, Math.min(10, Math.floor(order)));
  if (o <= 1) return { unlocked: true, requiredLabel: '炼气4重', minTier: 0, minLevel: 1 };
  const specs: Record<number, { minTier: number; minLevel: number; label: string }> = {
    2: { minTier: 1, minLevel: 30, label: '炼气中境（Lv.30）或 筑基境' },
    3: { minTier: 1, minLevel: 100, label: '筑基境（或 Lv.100）' },
    4: { minTier: 2, minLevel: 200, label: '开光境（或 Lv.200）' },
    5: { minTier: 3, minLevel: 320, label: '辟谷境（或 Lv.320）' },
    6: { minTier: 4, minLevel: 460, label: '金丹境（或 Lv.460）' },
    7: { minTier: 5, minLevel: 640, label: '元婴境（或 Lv.640）' },
    8: { minTier: 6, minLevel: 740, label: '元婴后期（Lv.740）或 化神境' },
    9: { minTier: 6, minLevel: 800, label: '元婴圆满（Lv.800）或 化神境' },
    10: { minTier: 6, minLevel: 860, label: '化神境（或 Lv.860）' },
  };
  const spec = specs[o] ?? specs[10]!;
  const cult = getCultivationMetrics(state);
  const alreadyCleared = (state.chapterCleared ?? 0) >= o;
  const unlocked = alreadyCleared || cult.maxTier >= spec.minTier || cult.maxLevel >= spec.minLevel;
  return { unlocked, requiredLabel: spec.label, minTier: spec.minTier, minLevel: spec.minLevel };
}
