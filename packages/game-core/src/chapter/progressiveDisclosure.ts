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

/**
 * 3 阶段渐进披露（减少冷启动认知负荷，且绝不锁死老档）：
 * - Stage 1（初入仙途）：聚焦秘境首章、核心本体、九宫布阵与基础 6 槽装备
 * - Stage 2（秘境试炼，通第1章或满3胜）：显性开启洞府坊市、名宿法相附体与《道藏》追踪
 * - Stage 3（万法归宗，通第2章或拥有任意道藏/秘境通关）：全面开启万物炼魔台与高阶法相证道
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
  | 'workshop:dojo'
  | 'workshop:artifact'
  | 'characters'
  | 'trials:expedition'
  | 'codex'
  | 'gacha'
  | 'trials:ascension';

export type NoviceGuideStepId =
  | 'guide_1_dojo'
  | 'guide_2_artifact'
  | 'guide_3_grow'
  | 'guide_4_expedition'
  | 'guide_5_causal'
  | 'guide_6_aspect'
  | 'guide_7_ascension'
  | 'guide_8_treasure';

export interface NoviceGuideStepDef {
  id: NoviceGuideStepId;
  order: number;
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

export const NOVICE_GUIDE_STEPS: readonly NoviceGuideStepDef[] = [
  {
    id: 'guide_1_dojo',
    order: 1,
    title: '摸鱼吐纳',
    actionHint: '前往洞府·摸鱼道场，开启自动吐纳或点 1 次「带薪小憩」领启动资源',
    target: 'workshop:dojo',
    targetLabel: '去摸鱼道场',
    rewardLabel: '修为 +80 · 经验丹 ×4 · 灵石 +150',
    rewards: [
      { itemId: 'xiuwei', count: 80 },
      { itemId: 'exp_pill_1', count: 4 },
      { itemId: 'gold', count: 150 },
    ],
    checkReady(state) {
      return Boolean(state.gathering) || Boolean(state.idleDojo?.quickDay);
    },
  },
  {
    id: 'guide_2_artifact',
    order: 2,
    title: '铸就本命',
    actionHint: '前往洞府·本命法宝，免费「滴血认主」铸就随战法宝',
    target: 'workshop:artifact',
    targetLabel: '去铸本命',
    rewardLabel: '淬灵石 ×6 · 灵石 +120',
    rewards: [
      { itemId: 'enhance_stone', count: 6 },
      { itemId: 'gold', count: 120 },
    ],
    checkReady(state) {
      return Boolean(state.natalArtifact);
    },
  },
  {
    id: 'guide_3_grow',
    order: 3,
    title: '厉兵秣马',
    actionHint: '前往道友页点进任意角色，点击顶部「修炼」或「升 1 级」提升战力',
    target: 'characters',
    targetLabel: '去养道友',
    rewardLabel: '命缘币 ×120 · 调息丹 ×2',
    rewards: [
      { itemId: 'fate_token', count: 120 },
      { itemId: 'cons_battle_rations', count: 2 },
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
    id: 'guide_4_expedition',
    order: 4,
    title: '初探秘境',
    actionHint: '前往秘境行「盾鸣古廊」，推进至少 1 层或取得首胜',
    target: 'trials:expedition',
    targetLabel: '去秘境行',
    rewardLabel: '悟道印 +12 · 装备碎片 ×6',
    rewards: [{ itemId: 'equipment_fragments', count: 6 }],
    daoSeals: 12,
    checkReady(state) {
      return (
        (state.wins ?? 0) >= 1 ||
        Boolean(state.expeditionRun && (state.expeditionRun.depth >= 2 || state.expeditionRun.phase === 'finished'))
      );
    },
  },
  {
    id: 'guide_5_causal',
    order: 5,
    title: '编织因果',
    actionHint: '前往《道藏》装配 1 条自编【因×果×律】法阵（可点立刻演武 1 秒试剑）',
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
    title: '法相附体',
    actionHint: '在寻访或坊市获得残魂，并于道友详情挂载 1 尊零养成成本的「名宿法相」',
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
    title: '破劫飞升',
    actionHint: '前往秘境·破劫飞升突破第 1 重雷劫，永久抬升摸鱼台与秘境倍率',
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
