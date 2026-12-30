import type { PlayerState } from '../shared/types.js';
import { transactItems } from '../items/ledger.js';
import { normalizeSoulAspects } from '../character/soulAspects.js';
import { grantHeavenlyTreasure, type TreasureId } from '../equipment/natalArtifact.js';
import { grantDaoSeals } from '../economy/resourceSpine.js';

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
    badge: '第一幕',
    title: '初入仙途',
    poeticLine: '工位没变，你已握住第一缕异界灵锋。',
    unlocks: [
      { name: '仙途主庭', tag: '个人道场' },
      { name: '秘境行', tag: '轻肉鸽探索' },
      { name: '道友养成', tag: '修炼与配装' },
    ],
    ctaLabel: '踏入秘境初战 →',
    ctaTarget: 'trials:expedition',
  },
  2: {
    act: 2,
    badge: '第二幕',
    title: '辟府铸宝',
    poeticLine: '初战得机缘，随身洞府与双界灵脉已为你敞开。',
    unlocks: [
      { name: '洞府开启', tag: '全新主栏' },
      { name: '本命法宝', tag: '一宝四态随战' },
      { name: '摸鱼道场', tag: '离线自动吐纳' },
      { name: '秘境灵枢', tag: '永久天赋' },
    ],
    ctaLabel: '步入洞府 · 铸就本命 →',
    ctaTarget: 'workshop:artifact',
  },
  3: {
    act: 3,
    badge: '第三幕',
    title: '悟道编阵',
    poeticLine: '法宝既成、灵脉已通，天地因果脉络与古圣英灵向你显形。',
    unlocks: [
      { name: '《道藏》开启', tag: '自编因果连携' },
      { name: '名宿法相', tag: '72尊零养成附体' },
      { name: '破劫飞升', tag: '0体力雷劫验阵' },
      { name: '坊市与工坊', tag: '强化锻造交易' },
    ],
    ctaLabel: '翻阅《道藏》编阵 →',
    ctaTarget: 'codex',
  },
  4: {
    act: 4,
    badge: '第四幕',
    title: '万法归宗',
    poeticLine: '一劫既渡，深水劫海与万法炉鼎尽归掌中。',
    unlocks: [
      { name: '天机劫盘', tag: '心魔镜像BOSS' },
      { name: '定向猎装', tag: '套装与修炼塔' },
      { name: '煞境攀登', tag: '高难高爆率' },
      { name: '万物赋予台', tag: '三才隐藏共鸣' },
    ],
    ctaLabel: '前往秘境深入劫海 →',
    ctaTarget: 'trials:expedition',
  },
};

export function getGameProgression(state: PlayerState): GameProgressionView {
  const cleared = Math.max(0, state.chapterCleared ?? 0);
  const wins = Math.max(0, state.wins ?? 0);
  const clearedShaEntries = Object.values(state.expeditionMeta?.highestClearedTierByRealm ?? {});
  const hasExpeditionStarted =
    wins >= 1 ||
    Boolean(
      state.expeditionRun &&
        (state.expeditionRun.depth >= 2 || state.expeditionRun.phase === 'finished'),
    ) ||
    clearedShaEntries.length > 0;
  const hasArtifact = Boolean(state.natalArtifact);
  const hasDojoTouched = Boolean(state.gathering) || Boolean(state.idleDojo?.quickDay);
  const hasCustomLaw = (state.customLaws?.filter((l) => l.enabled !== false).length ?? 0) >= 1;
  const hasAspect = Object.keys(state.soulAspects?.owned ?? {}).length > 0;
  const hasDao = (state.daoCodex?.discoveredResonances?.length ?? 0) > 0;
  const hasDemonClears = (state.karma?.demonClears ?? 0) > 0;
  const hasHighSha = clearedShaEntries.some((v) => typeof v === 'number' && v >= 1);

  // Act 4：渡过第 1 重破劫 或 已有终局进度（老档无感直通）
  if (cleared >= 1 || hasDao || hasDemonClears || hasHighSha) {
    return {
      act: 4,
      actBadge: '第四幕',
      actTitle: '万法归宗',
      nextActHint: null,
      tabs: { home: true, trials: true, characters: true, workshop: true, codex: true },
      features: {
        expedition: true,
        expeditionTalents: true,
        expeditionPrayer: true,
        expeditionSha: true,
        karmaTribulation: true,
        ascension: true,
        dungeonsTower: true,
        natalArtifact: true,
        idleDojo: true,
        caveMarket: true,
        gearWorkshop: true,
        soulAspects: true,
        gacha: true,
        causalForge: true,
        twinForge: true,
      },
    };
  }

  // Act 3：已铸本命且开启灵脉（或已有 2 胜 / 法阵 / 法相进度）
  if ((hasArtifact && (hasDojoTouched || wins >= 2)) || hasCustomLaw || hasAspect || wins >= 3) {
    return {
      act: 3,
      actBadge: '第三幕',
      actTitle: '悟道编阵',
      nextActHint: '渡过「破劫飞升 · 第一重」开启终幕【心魔劫 · 猎装 · 万物赋予】',
      tabs: { home: true, trials: true, characters: true, workshop: true, codex: true },
      features: {
        expedition: true,
        expeditionTalents: true,
        expeditionPrayer: true,
        expeditionSha: false,
        karmaTribulation: false,
        ascension: true,
        dungeonsTower: false,
        natalArtifact: true,
        idleDojo: true,
        caveMarket: true,
        gearWorkshop: true,
        soulAspects: true,
        gacha: true,
        causalForge: true,
        twinForge: false,
      },
    };
  }

  // Act 2：首战推进 / 首胜（或已铸本命 / 已摸鱼）
  if (hasExpeditionStarted || hasArtifact || hasDojoTouched) {
    return {
      act: 2,
      actBadge: '第二幕',
      actTitle: '辟府铸宝',
      nextActHint: '铸就本命法宝并接通摸鱼灵脉，揭幕【《道藏》· 名宿法相 · 破劫飞升】',
      tabs: { home: true, trials: true, characters: true, workshop: true, codex: false },
      features: {
        expedition: true,
        expeditionTalents: true,
        expeditionPrayer: false,
        expeditionSha: false,
        karmaTribulation: false,
        ascension: false,
        dungeonsTower: false,
        natalArtifact: true,
        idleDojo: true,
        caveMarket: false,
        gearWorkshop: false,
        soulAspects: false,
        gacha: false,
        causalForge: false,
        twinForge: false,
      },
    };
  }

  // Act 1：初入仙途（纯净 3 栏：仙途 / 秘境 / 道友）
  return {
    act: 1,
    actBadge: '第一幕',
    actTitle: '初入仙途',
    nextActHint: '踏入「盾鸣古廊」完成首战推进，开启【洞府 · 本命法宝 · 摸鱼道场】',
    tabs: { home: true, trials: true, characters: true, workshop: false, codex: false },
    features: {
      expedition: true,
      expeditionTalents: false,
      expeditionPrayer: false,
      expeditionSha: false,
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
    actionHint: '踏入秘境「盾鸣古廊」推进 1 层或取得首胜，赢取开荒修为与经验丹',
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
        Boolean(
          state.expeditionRun &&
            (state.expeditionRun.depth >= 2 || state.expeditionRun.phase === 'finished'),
        ) ||
        Object.keys(state.expeditionMeta?.highestClearedTierByRealm ?? {}).length > 0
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
    id: 'guide_5_causal',
    order: 5,
    act: 3,
    title: '编织因果',
    actionHint: '前往刚揭幕的《道藏》装配首条自编【因×果×律】法阵并试剑验阵',
    target: 'codex',
    targetLabel: '去编法阵',
    rewardLabel: '悟道茶 ×2 · 灵石 +200',
    rewards: [
      { itemId: 'cons_wudao_tea', count: 2 },
      { itemId: 'gold', count: 200 },
    ],
    checkReady(state) {
      return (state.customLaws?.filter((l) => l.enabled !== false).length ?? 0) >= 1;
    },
  },
  {
    id: 'guide_6_aspect',
    order: 6,
    act: 3,
    title: '法相附体',
    actionHint: '前往寻访唤醒名宿残魂，并于道友详情挂载 1 尊零养成成本的「名宿法相」',
    target: 'gacha',
    targetLabel: '去寻法相',
    rewardLabel: '命缘币 ×150 · 淬灵石 ×8',
    rewards: [
      { itemId: 'fate_token', count: 150 },
      { itemId: 'enhance_stone', count: 8 },
    ],
    checkReady(state) {
      return Object.keys(normalizeSoulAspects(state).mounted).length > 0;
    },
  },
  {
    id: 'guide_7_ascension',
    order: 7,
    act: 3,
    title: '破劫飞升',
    actionHint: '前往秘境·破劫飞升 0 体力渡过第 1 重雷劫，开启第四幕深水终局',
    target: 'trials:ascension',
    targetLabel: '去渡雷劫',
    rewardLabel: '天材地宝【血煞魔珠】×1 · 悟道印 +15',
    rewards: [],
    daoSeals: 15,
    treasureId: 'treasure_blood_orb',
    checkReady(state) {
      return (state.chapterCleared ?? 0) >= 1;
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
