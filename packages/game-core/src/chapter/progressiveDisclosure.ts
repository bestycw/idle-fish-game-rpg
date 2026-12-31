import type { PlayerState } from '../shared/types.js';
import { transactItems } from '../items/ledger.js';
import { normalizeSoulAspects } from '../character/soulAspects.js';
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

export interface GameProgressionView {
  act: GameAct;
  actBadge: string;
  actTitle: string;
  nextActHint: string | null;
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
  /** 当前开放的秘境星图（卷 1 通关后卷 2~5 并行开放！） */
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
    dungeonsTower: boolean;
    natalArtifact: boolean;
    idleDojo: boolean;
    caveMarket: boolean;
    gearWorkshop: boolean;
    soulAspects: boolean;
    gacha: boolean;
    causalForge: boolean;
    twinForge: boolean;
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
    badge: '炼气定锚',
    title: '辟府铸宝',
    poeticLine: '首探归来满载灵器，你的随身洞府与第一重破劫天阶已悄然开启。',
    unlocks: [
      { name: '洞府 · 本命法宝', tag: '吞噬闲置装备 · 随战成长' },
      { name: '双界摸鱼 & 破劫一重', tag: '挂机稳涨修为 · 蓄势渡劫' },
    ],
    ctaLabel: '步入洞府 · 铸就本命 →',
    ctaTarget: 'workshop:artifact',
  },
  3: {
    act: 3,
    badge: '破境择道',
    title: '大道初分',
    poeticLine: '天劫既渡，大道道果凝成——阵道、法相、魔修、器灵四枝任你亲手拍板先后！',
    unlocks: [
      { name: '天道四枝星盘', tag: '自由择道 · 绝不排队' },
      { name: '秘境并行星图', tag: '四卷并行自由开荒' },
      { name: '雷纹渡劫补证', tag: '凡 / 地 / 天品道基' },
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

export function getGameProgression(state: PlayerState): GameProgressionView {
  const cleared = Math.max(0, state.chapterCleared ?? 0);
  const wins = Math.max(0, state.wins ?? 0);
  const metaMap = state.expeditionMeta?.highestClearedTierByRealm ?? {};
  const clearedRealms = Object.keys(metaMap);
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
  // 铸就本命法宝或累计 2 胜/破劫后，再顺势展开坊市、工坊、灵枢与寻访（分浪释放，不一次性轰炸！）
  const act2Expanded = hasArtifact || wins >= 2 || cleared >= 1 || chosenBranches.length > 0;

  const hasBranch = (b: DaoBranchId) => chosenBranches.includes(b);
  const hasEarly = (k: string) => open.earlyUnlocks.includes(k);

  // 隐藏食谱联动：喂出【天机器灵】哪怕未选阵道也提前开启 1 个器灵法阵槽！
  const artTemp = state.natalArtifact
    ? resolveArtifactTemperament(normalizeAffinities(state.natalArtifact.affinities))
    : null;
  const hasCelestialLoom = artTemp?.id === 'celestial_loom';

  // 秘境星图开放：通关盾鸣古廊或已有 2 胜/破劫后，中段 4 卷并行开放自由选路！
  const midRealmsOpen = clearedRealms.includes('realm_shield_corridor') || cleared >= 1 || wins >= 2;
  const abyssOpen = cleared >= 3 || chosenBranches.length >= 3 || clearedRealms.length >= 3;
  const unlockedRealmIds: string[] = ['realm_shield_corridor'];
  if (midRealmsOpen) {
    unlockedRealmIds.push(
      'realm_oil_cavern',
      'realm_raven_cliff',
      'realm_blood_tomb',
      'realm_mirror_realm',
    );
  }
  if (abyssOpen) {
    unlockedRealmIds.push('realm_void_abyss');
  }

  const inAct1 = !hasFinishedFirstRun && !hasArtifact && !hasDojoTouched && cleared === 0 && chosenBranches.length === 0;

  if (inAct1) {
    return {
      act: 1,
      actBadge: '炼气初入',
      actTitle: '初入仙途',
      nextActHint: '踏入「盾鸣古廊」完成首战推进，开启【洞府 · 本命法宝 · 摸鱼道场 · 破劫飞升】',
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
        dungeonsTower: false,
        natalArtifact: false,
        idleDojo: false,
        caveMarket: false,
        gearWorkshop: false,
        soulAspects: false,
        gacha: false,
        causalForge: false,
        twinForge: false,
      },
    };
  }

  const causalOpen = hasBranch('causal') || hasEarly('causal_slot') || hasCelestialLoom;
  const aspectOpen = hasBranch('aspect') || hasEarly('aspect_early');
  const demonOpen = hasBranch('demon') || hasEarly('karma_rift');
  const demonInfuseOpen = hasBranch('demon') || hasEarly('demon_slot');
  const artifactOpen = hasBranch('artifact') || hasEarly('twin_early');

  // 判定当前宏观幕次（兼容 App 揭幕仪式，同时完全由开放择道与破劫驱动）
  let act: GameAct = 2;
  let actBadge = '炼气定锚';
  let actTitle = '辟府铸宝';
  let nextActHint: string | null =
    '渡过「破劫飞升 · 第一重」获得首枚【大道道果】，从天道四枝中亲手决定你的修仙路线！';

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

  return {
    act,
    actBadge,
    actTitle,
    nextActHint,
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
      expeditionTalents: act2Expanded,
      expeditionPrayer: cleared >= 1 || causalOpen || demonOpen,
      expeditionSha: demonOpen || hasEarly('sha_early'),
      demonInfuse: demonInfuseOpen,
      karmaTribulation: demonOpen,
      ascension: true,
      dungeonsTower: artifactOpen,
      natalArtifact: true,
      idleDojo: true,
      caveMarket: act2Expanded,
      gearWorkshop: act2Expanded,
      soulAspects: aspectOpen,
      gacha: act2Expanded,
      causalForge: causalOpen,
      twinForge: artifactOpen,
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
    rewardLabel: '调息丹 ×2 · 命缘币 ×100',
    rewards: [
      { itemId: 'cons_battle_rations', count: 2 },
      { itemId: 'fate_token', count: 100 },
    ],
    checkReady(state) {
      return (state.wins ?? 0) >= 1 || Boolean(state.expeditionRun && state.expeditionRun.depth >= 2) || state.expeditionRun?.phase === 'finished';
    },
  },
  {
    id: 'ob_first_dao',
    title: '二 · 初悟道韵',
    goal: '触发任意《道藏》共鸣或领悟万物赋予',
    rewardLabel: '悟道茶 ×2 · 命缘币 ×150',
    rewards: [
      { itemId: 'cons_wudao_tea', count: 2 },
      { itemId: 'fate_token', count: 150 },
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
    actionHint: '完成第一趟「盾鸣古廊」秘境行（凯旋或平安撤离皆可），赢取首批装备、修为与经验丹',
    target: 'trials:expedition',
    targetLabel: '踏入秘境',
    rewardLabel: '修为 +80 · 经验丹 ×4 · 悟道印 +12',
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
    actionHint: '携刚得修为与经验丹，在仙途主庭或道友页点 1 次「修炼」或「升 1 级」',
    target: 'characters',
    targetLabel: '去修炼升级',
    rewardLabel: '淬灵石 ×6 · 灵石 +150',
    rewards: [
      { itemId: 'enhance_stone', count: 6 },
      { itemId: 'gold', count: 150 },
    ],
    checkReady(state) {
      return Object.values(state.roster ?? {}).some(
        (r) =>
          r.owned &&
          (r.level > 1 || (r.cultivationNodes ?? 0) > 0 || (r.breakthroughTier ?? 0) > 0),
      );
    },
  },
  {
    id: 'guide_2_artifact',
    order: 3,
    act: 2,
    title: '铸就本命',
    actionHint: '步入刚揭幕的「洞府 · 本命法宝」，免费滴血认主铸就一宝四态随战器',
    target: 'workshop:artifact',
    targetLabel: '去铸本命',
    rewardLabel: '命缘币 ×120 · 调息丹 ×2',
    rewards: [
      { itemId: 'fate_token', count: 120 },
      { itemId: 'cons_battle_rations', count: 2 },
    ],
    checkReady(state) {
      return Boolean(state.natalArtifact);
    },
  },
  {
    id: 'guide_1_dojo',
    order: 4,
    act: 2,
    title: '双界吐纳',
    actionHint: '在仙途主庭或洞府·摸鱼道场，开启灵脉吐纳或点 1 次「带薪小憩」',
    target: 'workshop:dojo',
    targetLabel: '开启灵脉',
    rewardLabel: '命缘币 ×100 · 灵石 +180',
    rewards: [
      { itemId: 'fate_token', count: 100 },
      { itemId: 'gold', count: 180 },
    ],
    checkReady(state) {
      return Boolean(state.gathering) || Boolean(state.idleDojo?.quickDay);
    },
  },
  {
    id: 'guide_7_ascension',
    order: 5,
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
    order: 6,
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
    order: 7,
    act: 3,
    title: '施展本道',
    actionHint: '体验所选大道核心：编 1 条因果法阵 / 附体 1 尊名宿法相 / 斩心魔 / 铭刻万物道韵均可达成！',
    target: 'home',
    targetLabel: '前往体验',
    rewardLabel: '命缘币 ×150 · 淬灵石 ×8',
    rewards: [
      { itemId: 'fate_token', count: 150 },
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
    order: 8,
    act: 4,
    title: '祭炼奇珍',
    actionHint: '前往洞府·本命法宝，祭入天材地宝解锁神通（或吞噬闲置装升至 Lv.5）',
    target: 'workshop:artifact',
    targetLabel: '去炼奇珍',
    rewardLabel: '命缘币 ×200 · 灵石 +400 · 悟道印 +20',
    rewards: [
      { itemId: 'fate_token', count: 200 },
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
  const steps: NoviceGuideStepView[] = NOVICE_GUIDE_STEPS.map((step) => {
    const claimed = claimedSet.has(step.id);
    return {
      ...step,
      claimed,
      ready: !claimed && step.checkReady(state),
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
