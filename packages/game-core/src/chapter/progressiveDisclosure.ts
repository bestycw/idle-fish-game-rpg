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
  realmStartLevel,
  tryInfuseXiuweiToLevel,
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
import { getProgressionBand, hasCompletedFirstExpedition } from './progressionLadder.js';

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
      { name: '道友 · 寻访', tag: '扩充五人九宫阵 · 初入长河良缘相迎' },
      { name: '洞府 · 摸鱼道场', tag: '离线灵脉随时可收 · 带薪摸鱼可连押加码' },
      { name: '洞府 · 装备强化', tag: '淬炼首批装备 · 战力立升' },
    ],
    ctaLabel: '步入洞府 · 开启灵脉 →',
    ctaTarget: 'workshop:dojo',
  },
  3: {
    act: 3,
    badge: '筑基择道',
    title: '大道初分',
    poeticLine: '筑基初成，大道道果凝结——本命法宝、天道四枝星盘与修炼塔已为你全面启封！',
    unlocks: [
      { name: '本命法宝 & 天道四枝', tag: '滴血认主铸器 · 四大道果自由拍板先后' },
      { name: '秘境灵枢 & 定向锻造 & 修炼塔', tag: '悟道印永久强化 · 启初阶地珍与一煞挑战' },
      { name: '高阶摸鱼加码', tag: '每日 4 次 · 连押倍率跃升至 ×2.0 / ×3.5' },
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
  const hasArtifact = Boolean(state.natalArtifact);
  const hasDojoTouched = Boolean(state.gathering) || Boolean(state.idleDojo?.quickDay);

  const open = normalizeDaoOpen(state.daoOpen);
  const chosenBranches = effectiveChosenBranches(state);
  const primaryBranches = primaryDaoBranches(state);
  const branchPoints = availableBranchPoints(state);
  const foundation = daoFoundationSummary(state);

  const hasBranch = (b: DaoBranchId) => chosenBranches.includes(b);
  const hasEarly = (k: string) => open.earlyUnlocks.includes(k);

  // 隐藏食谱联动：筑基（Band 3）后喂出【天机器灵】，哪怕未选阵道也提前开启 1 个器灵法阵槽（绝不在筑基前剧透《道藏》！）
  const artTemp = state.natalArtifact
    ? resolveArtifactTemperament(normalizeAffinities(state.natalArtifact.affinities))
    : null;
  const band = getProgressionBand(state);
  const hasCelestialLoom = band >= 3 && artTemp?.id === 'celestial_loom';

  // 全游 6 档统一梯度（progressionLadder Band 0~5 · 彻底解耦第一劫与 Lv.40 筑基，告别炼气期提前 27 级引爆终局系统）：
  // - Band 0 (Act 1): 首探进行中
  // - Band 1 (Act 2a): 洞府摸鱼道场 + 装备强化 + 道友寻访（核心三板斧）
  // - Band 2 (Act 2b · 炼气4重 / Lv.10 / 3胜): 初阶坊市（日常核心） + 破劫飞升（渡第一/二劫，启卷二油火丹窟）
  // - Band 3 (Act 3a · 破入筑基 Lv.40 / 渡第三劫): 本命法宝（凡器） + 天道四枝星盘 + 秘境灵枢 + 定向锻造 + 修炼塔 + 一煞 + 初阶地珍
  // - Band 4 (Act 3b · 破入开光 Lv.120 / 渡第四劫): 法宝灵宝四态与四脉 + 词缀洗炼 + 流派祈愿 + 雷纹渡劫 + 卷三~五 / 二煞 + 中阶玄珍
  // - Band 5 (Act 4 · 破入金丹 Lv.400 / 渡第六劫): 双奇珍坊市 + 传说天宝 + 24h 灵脉（辟谷）+ 元婴云游与归墟（元婴/七劫）
  const stage1Open = band >= 1;
  const stage2aOpen = band >= 2;
  const stage2bOpen = band >= 3;
  const stage3Open = band >= 3;
  const stage4Open = band >= 4;

  const idleDojoCap24h = band >= 4 && (cult.maxTier >= 3 || cult.maxLevel >= realmStartLevel(3) || cleared >= 5);
  const marketDoubleTreasure = band >= 5;
  const avatarRoam = band >= 4 && (cult.maxTier >= 5 || cult.maxLevel >= realmStartLevel(5) || cleared >= 7);

  // 秘境星图严格贴合 6 档梯度：渡第一劫或破入筑基启卷二油火丹窟 → Band 4（开光）开落鸦/血煞/镜花 → 元婴/七劫开万法归墟
  const oilOpen = cleared >= 1 || band >= 3 || clearedRealms.includes('realm_oil_cavern');
  const midRealms2Open =
    band >= 4 ||
    clearedRealms.includes('realm_raven_cliff') ||
    clearedRealms.includes('realm_blood_tomb') ||
    clearedRealms.includes('realm_mirror_realm');
  const maxClearedSha = Object.values(metaMap).reduce<number>(
    (m, v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(m, v) : m),
    -1,
  );
  const abyssOpen =
    cult.maxTier >= 5 ||
    cult.maxLevel >= realmStartLevel(5) ||
    (cleared >= 6 && maxClearedSha >= 2) ||
    cleared >= 7 ||
    clearedRealms.includes('realm_void_abyss');

  const unlockedRealmIds: string[] = ['realm_shield_corridor'];
  if (oilOpen) {
    unlockedRealmIds.push('realm_oil_cavern');
  }
  if (midRealms2Open) {
    unlockedRealmIds.push('realm_raven_cliff', 'realm_blood_tomb', 'realm_mirror_realm');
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
      requirementLabel: '完成首探 或 炼气 3 重',
      unlockSummary: '洞府 · 摸鱼道场 · 装备强化 · 道友寻访',
      shortTag: '首探 / 炼气3重 · 洞府初开',
      readyToBreak: false,
    };
  } else if (!stage2aOpen) {
    nextRealmUnlock = {
      stage: 2,
      requirementLabel: '炼气 4 重（Lv.10）或 累计 3 胜',
      unlockSummary: '初阶坊市货栈 · 破劫飞升（筹备第一劫）',
      shortTag: '炼气4重 · 坊市与第一劫',
      readyToBreak: false,
    };
  } else if (!stage2bOpen) {
    nextRealmUnlock = {
      stage: 3,
      requirementLabel: `筑基境（Lv.${realmStartLevel(1)}）`,
      unlockSummary: '本命法宝 · 天道四枝 · 秘境灵枢 · 定向锻造 · 修炼塔与初阶地珍',
      shortTag: `筑基境 Lv.${realmStartLevel(1)} · 铸本命与择道`,
      readyToBreak: readyToBreakNow,
    };
  } else if (!stage4Open) {
    nextRealmUnlock = {
      stage: 4,
      requirementLabel: `开光境（Lv.${realmStartLevel(2)}）`,
      unlockSummary: '法宝四态四脉 · 词缀洗炼 · 祈愿雷纹 · 落鸦/古陵/幻界与中阶玄珍',
      shortTag: `开光境 Lv.${realmStartLevel(2)} · 灵宝与中段三卷`,
      readyToBreak: readyToBreakNow,
    };
  } else if (!idleDojoCap24h) {
    nextRealmUnlock = {
      stage: 7,
      requirementLabel: `辟谷境（Lv.${realmStartLevel(3)}）`,
      unlockSummary: '摸鱼道场 24h 灵脉离线蓄满上限',
      shortTag: `辟谷境 Lv.${realmStartLevel(3)} · 24h 灵脉上限`,
      readyToBreak: readyToBreakNow,
    };
  } else if (!marketDoubleTreasure) {
    nextRealmUnlock = {
      stage: 8,
      requirementLabel: `金丹境（Lv.${realmStartLevel(4)}）`,
      unlockSummary: '坊市双奇珍黑货 · 传说天宝解封 · 高阶培元丹产线',
      shortTag: `金丹境 Lv.${realmStartLevel(4)} · 传说天宝与双珍`,
      readyToBreak: readyToBreakNow,
    };
  } else if (!avatarRoam || !abyssOpen) {
    nextRealmUnlock = {
      stage: 9,
      requirementLabel: `元婴境（Lv.${realmStartLevel(5)}）`,
      unlockSummary: '元婴出窍化身云游 · 万法归墟八层深渊',
      shortTag: `元婴境 Lv.${realmStartLevel(5)} · 化身云游与归墟`,
      readyToBreak: readyToBreakNow,
    };
  }

  if (!stage1Open) {
    return {
      act: 1,
      actBadge: '炼气初入',
      actTitle: '初入仙途',
      nextActHint: '踏入「盾鸣古廊」完成首探（或炼气 3 重），开启【洞府 · 摸鱼道场 · 装备强化 · 道友寻访】',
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

  // 判定当前宏观幕次（严守不提前跃迁 Act 3：必须破入筑基 Band 3 或已择枝干方进 Act 3，炼气期渡第一劫留守 Act 2！）
  let act: GameAct = 2;
  let actBadge = stage2aOpen ? '炼气定锚' : '炼气小成';
  let actTitle = stage2aOpen ? '坊市破劫' : '洞府初开';
  let nextActHint: string | null = stage2aOpen
    ? cleared >= 1
      ? `冲破炼气十重并升至 Lv.${realmStartLevel(1)} 破入【筑基境】，启封本命法宝、天道四枝星盘与修炼塔！`
      : `免费迎战第一劫·问心启封卷二，并冲刺 Lv.${realmStartLevel(1)} 破入筑基境解锁本命法宝与天道四枝！`
    : '服丹冲至炼气 4 重（Lv.10，或累计 3 胜），解锁初阶坊市货栈与破劫飞升！';

  if (chosenBranches.length >= 3 || band >= 5 || cleared >= 6) {
    act = 4;
    actBadge = '万法归宗';
    actTitle = '大道圆融';
    nextActHint =
      branchPoints > 0
        ? `尚有 ${branchPoints} 枚【大道道果】待拍板，前往仙途择道展开余下枝干！`
        : chosenBranches.length < DAO_BRANCHES.length
          ? '继续破境飞升，集齐天道四枝并冲击天品无暇道基！'
          : null;
  } else if (band >= 3 || chosenBranches.length >= 1) {
    act = 3;
    actBadge = '筑基择道';
    actTitle = branchPoints > 0 ? '道果待择' : `已通 ${chosenBranches.length}/4 枝`;
    nextActHint =
      branchPoints > 0
        ? `✦ 你有 ${branchPoints} 枚【大道道果】待点亮！在仙途主庭任选下一条大道枝干`
        : `继续破境夺道果（已开 ${chosenBranches.length}/4 枝），山海深处另有未载于典籍的机缘！`;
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
      expeditionTalents: stage2bOpen,
      expeditionPrayer: stage4Open,
      expeditionSha: stage2bOpen || demonOpen || hasEarly('sha_early'),
      demonInfuse: demonInfuseOpen,
      karmaTribulation: demonOpen,
      ascension: stage2aOpen,
      ascensionThunderMarks: stage4Open || Object.keys(state.realmGrades ?? {}).length >= 2,
      tower: stage3Open,
      dungeonsTower: artifactOpen,
      natalArtifact: stage2bOpen,
      idleDojo: true,
      idleDojoCap24h,
      // V25 摸鱼高光前移：洞府首开（Act 2）即可体验「带薪摸鱼 · 连押加码（突发需求评审会）」！
      moyuGamble: true,
      caveMarket: stage2aOpen,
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
    rewardLabel: '悟道茶 ×2 · 寻访帖 ×1',
    rewards: [
      { itemId: 'cons_wudao_tea', count: 2 },
      { itemId: 'ticket', count: 1 },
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
  | 'workshop:market'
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
    rewardLabel: '修为 +80 · 小培元丹 ×4 · 灵石 +120',
    rewards: [
      { itemId: 'xiuwei', count: 80 },
      { itemId: 'exp_pill_1', count: 4 },
      { itemId: 'gold', count: 120 },
    ],
    checkReady(state) {
      return hasCompletedFirstExpedition(state);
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
    title: '广邀道友',
    actionHint: '携刚获寻访帖赴「道友 · 寻访」招揽第 3 位道友并上阵，九宫阵容初具规模！',
    target: 'gacha',
    targetLabel: '去寻访道友',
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
    id: 'guide_7_ascension',
    order: 5,
    act: 2,
    title: '破劫飞升',
    actionHint: '前往秘境·破劫飞升免费迎战第一劫·问心，启封卷二「油火丹窟」并赢取筑基冲刺重赏！',
    target: 'trials:ascension',
    targetLabel: '去渡第一劫',
    rewardLabel: '寻访帖 ×2 · 小培元丹 ×4 · 淬灵石 ×6 · 修为 +150',
    rewards: [
      { itemId: 'ticket', count: 2 },
      { itemId: 'exp_pill_1', count: 4 },
      { itemId: 'enhance_stone', count: 6 },
      { itemId: 'xiuwei', count: 150 },
    ],
    checkReady(state) {
      return (state.chapterCleared ?? 0) >= 1;
    },
  },
  {
    id: 'guide_2_artifact',
    order: 6,
    act: 3,
    title: '铸就本命',
    actionHint: '破入筑基境（Lv.40）启封「洞府 · 本命法宝」，免费滴血认主铸就你的随战本命器',
    target: 'workshop:artifact',
    targetLabel: '去铸本命',
    rewardLabel: '初阶地珍【太乙青金】×1 · 悟道印 +15 · 寻访帖 ×1',
    rewards: [{ itemId: 'ticket', count: 1 }],
    daoSeals: 15,
    treasureId: 'treasure_taiyi_gold',
    checkReady(state) {
      return Boolean(state.natalArtifact);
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
    actionHint: '体验所选大道核心：编 1 条法阵 / 附体 1 尊名宿 / 斩破 1 次心魔 / 铭刻道韵均可达成！',
    target: 'home',
    targetLabel: '前往体验',
    rewardLabel: '寻访帖 ×2 · 淬灵石 ×8',
    rewards: [
      { itemId: 'ticket', count: 2 },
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
    case 'workshop:market':
      return prog.tabs.workshop && prog.features.caveMarket;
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
        effectiveActionHint = '前往「秘境行」加码引劫攒天机劫气，满 90 后 0 体力斩破活体心魔！';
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
      if (effectiveTarget === 'workshop:artifact') {
        const canCultNow = previewCultivationStep(state, 'hero').ready;
        const canPillNow = previewPillLevelUp(state, 'hero', 1).ready;
        const canInfuseNow = tryInfuseXiuweiToLevel(state, 'hero').ok;
        const hero = getProgress(state, 'hero');
        const heroNodes = Math.min(CULTIVATION_NODES_PER_TIER, Math.max(0, Math.floor(hero.cultivationNodes ?? 0)));
        const nextReqLv =
          heroNodes < CULTIVATION_NODES_PER_TIER
            ? cultivationNodeMinLevel(0, heroNodes)
            : minBreakthroughLevel(0);
        const missingXiuweiOnly = hero.breakthroughTier === 0 && hero.level >= nextReqLv && !canCultNow;
        if (canCultNow) {
          effectiveTarget = 'home';
          effectiveTargetLabel = '去仙途吐纳破境';
          effectiveActionHint = `冲破炼气十重并升至 Lv.${realmStartLevel(1)} 破入【筑基境】，即可启封本命法宝与天道四枝！`;
        } else if (missingXiuweiOnly) {
          const d = new Date();
          const todayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const boughtXiuweiToday =
            state.caveMarket?.day === todayKey ? (state.caveMarket.purchased?.offer_xiuwei ?? 0) : 0;
          const xiuweiStockLimit = prog.cultivation.maxTier >= 4 ? 1 : 2;
          const marketTier = Math.max(prog.cultivation.maxTier, Math.floor(prog.cultivation.maxLevel / 120));
          const xiuweiCount = Math.round(90 * Math.min(5, 1 + marketTier * 0.45));
          const xiuweiGoldCost = Math.max(180, Math.round(xiuweiCount * (prog.cultivation.maxTier >= 4 ? 2.0 : 2.2)));
          const canBuyXiuwei =
            prog.features.caveMarket &&
            boughtXiuweiToday < xiuweiStockLimit &&
            getItemCount(state, 'gold') >= xiuweiGoldCost;
          const needXiuwei =
            heroNodes < CULTIVATION_NODES_PER_TIER
              ? cultivationNodeCost(0, heroNodes)
              : breakthroughCost(0);
          const shortXiuwei = Math.max(1, needXiuwei - getItemCount(state, 'xiuwei'));
          if (canBuyXiuwei) {
            effectiveTarget = 'workshop:market';
            effectiveTargetLabel = '去坊市买修为囊';
            effectiveActionHint = `等级已达筑基要求，仅缺 ${shortXiuwei} 修为（需 ${needXiuwei}）！可直奔坊市购入凝神修为囊冲刺破境！`;
          } else {
            effectiveTarget = 'trials:expedition';
            effectiveTargetLabel = '去秘境攒修为';
            effectiveActionHint = `等级已达筑基要求，仅缺 ${shortXiuwei} 修为（需 ${needXiuwei}）！赴秘境历练或洞府吐纳攒足修为即可破入筑基！`;
          }
        } else if (canPillNow || canInfuseNow) {
          effectiveTarget = 'home';
          effectiveTargetLabel = canPillNow ? '去仙途服丹冲筑基' : '去仙途化修为冲筑基';
          effectiveActionHint = `冲破炼气十重并升至 Lv.${realmStartLevel(1)} 破入【筑基境】，即可启封本命法宝与天道四枝！`;
        } else {
          effectiveTarget = 'trials:expedition';
          effectiveTargetLabel = '去秘境历练';
          effectiveActionHint = `历练攒丹与修为，升至 Lv.${realmStartLevel(1)} 破入【筑基境】后即刻启封本命法宝！`;
        }
      } else if (effectiveTarget === 'trials:ascension') {
        const canCultNow = previewCultivationStep(state, 'hero').ready;
        const canPillNow = previewPillLevelUp(state, 'hero', 1).ready;
        const canInfuseNow = tryInfuseXiuweiToLevel(state, 'hero').ok;
        if (canCultNow || canPillNow || canInfuseNow) {
          effectiveTarget = 'home';
          effectiveTargetLabel = canCultNow
            ? '去仙途吐纳冲重'
            : canPillNow
              ? '去仙途服丹升级'
              : '去仙途化修为升级';
          effectiveActionHint = '手头资源充裕！在仙途升至 Lv.10 并吐纳冲破【炼气 4 重】（或累计 3 胜），立刻解封破劫飞升与初阶坊市！';
        } else {
          effectiveTarget = 'trials:expedition';
          effectiveTargetLabel = '去秘境历练';
          effectiveActionHint = '再探秘境累计 3 胜（或升至 Lv.10 冲破炼气 4 重）解封破劫飞升，免费迎战第一劫';
        }
      } else if (effectiveTarget === 'workshop:dojo') {
        effectiveTarget = 'trials:expedition';
        effectiveTargetLabel = '踏入秘境';
        effectiveActionHint = '先完成首趟秘境（或升至 Lv.6 炼气 3 重）开启洞府灵脉，再点「带薪摸鱼」';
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
    message: `✦ 仙途机缘【${def.title}】达成！获赠 ${def.rewardLabel}。`,
  };
}

export interface AscensionOrderGateSpec {
  order: number;
  unlocked: boolean;
  /** 列表与详情共用的唯一标题真源（彻底杜绝 Lv.19/24/30 多口径冲突） */
  realmTitle: string;
  /** 境界长卷短标真源 */
  scrollLabel: string;
  tierLabel: string;
  requiredLabel: string;
  minTier: number;
  minLevel: number;
  recommendedPower?: number;
  recommendedPartySize?: number;
}

/**
 * 破劫飞升境界门槛与标题唯一真源（驱动列表、详情、锁钮与仙途长卷四处同源）：
 * - 第一劫（问心）：炼气 4 重开启，推荐 5 人满阵与战力 18,000+
 * - 第二劫（破障）：炼气后期（Lv.24）或筑基境开启
 * - 第三~十劫：依次严格挂靠 realmStartLevel(1..6)（筑基 Lv.40 → 开光 Lv.120 → 辟谷 Lv.240 → 金丹 Lv.400 → 元婴 Lv.600 → 化神 Lv.860）
 */
export function ascensionOrderRealmGate(
  state: PlayerState,
  order: number,
): AscensionOrderGateSpec {
  const o = Math.max(1, Math.min(10, Math.floor(order)));
  const zhujiLv = realmStartLevel(1);
  const kaiguangLv = realmStartLevel(2);
  const biguLv = realmStartLevel(3);
  const jindanLv = realmStartLevel(4);
  const yuanyingLv = realmStartLevel(5);
  const huashenLv = realmStartLevel(6);
  const specs: Record<
    number,
    {
      minTier: number;
      minLevel: number;
      label: string;
      realmTitle: string;
      scrollLabel: string;
      tierLabel: string;
      recommendedPower?: number;
      recommendedPartySize?: number;
    }
  > = {
    1: {
      minTier: 0,
      minLevel: 10,
      label: '炼气4重（Lv.10）',
      realmTitle: '第一劫 · 问心',
      scrollLabel: '一重·炼气初境',
      tierLabel: '第一劫',
      recommendedPower: 34000,
      recommendedPartySize: 5,
    },
    2: {
      minTier: 1,
      minLevel: 24,
      label: '炼气后期（Lv.24）或 筑基境',
      realmTitle: '第二劫 · 破障 (Lv.24)',
      scrollLabel: '二重·炼气后期',
      tierLabel: '第二劫',
    },
    3: {
      minTier: 1,
      minLevel: zhujiLv,
      label: `筑基境（Lv.${zhujiLv}）`,
      realmTitle: `第三劫 · 试锋 (筑基 Lv.${zhujiLv})`,
      scrollLabel: '三重·筑基境',
      tierLabel: '第三劫',
    },
    4: {
      minTier: 2,
      minLevel: kaiguangLv,
      label: `开光境（Lv.${kaiguangLv}）`,
      realmTitle: `第四劫 · 凝魂 (开光 Lv.${kaiguangLv})`,
      scrollLabel: '四重·开光境',
      tierLabel: '第四劫',
    },
    5: {
      minTier: 3,
      minLevel: biguLv,
      label: `辟谷境（Lv.${biguLv}）`,
      realmTitle: `第五劫 · 渡尘 (辟谷 Lv.${biguLv})`,
      scrollLabel: '五重·辟谷境',
      tierLabel: '第五劫',
    },
    6: {
      minTier: 4,
      minLevel: jindanLv,
      label: `金丹境（Lv.${jindanLv}）`,
      realmTitle: `第六劫 · 明镜 (金丹 Lv.${jindanLv})`,
      scrollLabel: '六重·金丹境',
      tierLabel: '第六劫',
    },
    7: {
      minTier: 5,
      minLevel: yuanyingLv,
      label: `元婴境（Lv.${yuanyingLv}）`,
      realmTitle: `第七劫 · 踏罡 (元婴 Lv.${yuanyingLv})`,
      scrollLabel: '七重·元婴初境',
      tierLabel: '第七劫',
    },
    8: {
      minTier: 6,
      minLevel: 720,
      label: '元婴后期（Lv.720）或 化神境',
      realmTitle: '第八劫 · 归元 (元婴 Lv.720)',
      scrollLabel: '八重·元婴后期',
      tierLabel: '第八劫',
    },
    9: {
      minTier: 6,
      minLevel: 800,
      label: '元婴圆满（Lv.800）或 化神境',
      realmTitle: '第九劫 · 问道 (元婴 Lv.800)',
      scrollLabel: '九重·元婴圆满',
      tierLabel: '第九劫',
    },
    10: {
      minTier: 6,
      minLevel: huashenLv,
      label: `化神境（Lv.${huashenLv}）`,
      realmTitle: `第十劫 · 劫域门 (化神 Lv.${huashenLv})`,
      scrollLabel: '十重·化神境',
      tierLabel: '第十劫',
    },
  };
  const spec = specs[o] ?? specs[10]!;
  const cult = getCultivationMetrics(state);
  const alreadyCleared = (state.chapterCleared ?? 0) >= o;
  const unlocked =
    o <= 1 ? true : alreadyCleared || cult.maxTier >= spec.minTier || cult.maxLevel >= spec.minLevel;
  return {
    order: o,
    unlocked,
    realmTitle: spec.realmTitle,
    scrollLabel: spec.scrollLabel,
    tierLabel: spec.tierLabel,
    requiredLabel: spec.label,
    minTier: spec.minTier,
    minLevel: spec.minLevel,
    recommendedPower: spec.recommendedPower,
    recommendedPartySize: spec.recommendedPartySize,
  };
}
