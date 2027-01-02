import type { BattleState, PlayerState, UnitRuntime } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { prepareShadows } from '../traits/shadows.js';
import { prepareTwin } from '../traits/twin.js';
import { extractBattleTelemetry } from '../traits/combatDummy.js';
import { getItemCount, transactItems } from '../items/ledger.js';
import { getTreasureProgressionStage, grantHeavenlyTreasure, rollHeavenlyTreasure, type TreasureId } from '../equipment/natalArtifact.js';
import { equippedItems } from '../equipment/bonuses.js';
import { normalizeExpeditionMeta } from './realms.js';
import {
  buildCausalGraph,
  CORRUPTED_DEMON_PARTS,
  CORRUPTED_DEMON_PART_MAP,
  type CorruptedDemonPartId,
} from '../traits/causalForge.js';
import {
  consumeActiveSmuggledBlessing,
  grantSecretDiscovery,
  normalizeDaoOpen,
} from '../chapter/daoOpen.js';
import { detectActiveHiddenAspectDuos } from '../traits/shadows.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 天机劫气（0~100 跨局因果气压表）× 心魔劫（镜像反演 BOSS · 0 体力斩魔证道）
 * - 零新增货币：所有奖励全部精准回流五大核心资源支柱 + 天材地宝
 * - 风险完全可控：可免费「观星引劫 +25」主动搏高档红利，也可花 80 灵石「静心焚香 -30」稳健降压
 * - 斩破心魔劫：清空劫气 + 获「道心通明」顺风祝福 + 必掉天材地宝 + 永久道心（全队 +2%/重 · 摸鱼台 +8%/重）
 * ═══════════════════════════════════════════════════════════════════════════
 */

export const KARMA_MAX_HEAT = 100;
export const KARMA_DEMON_THRESHOLD = 90;
export const KARMA_STOKE_GAIN = 25;
export const KARMA_PACIFY_GOLD = 80;
export const KARMA_PACIFY_DROP = 30;
export const MAX_DAO_HEART_CLEARS = 10;
export const HEART_DEMON_DAILY_LIMIT = 1;

function karmaDayKey(now = Date.now()): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const HEART_DEMON_REWARDS = {
  gold: 260,
  ticket: 1,
  /** @deprecated 保留字段为 0 */
  fateToken: 0,
  enhanceStones: 6,
  daoSeals: 18,
} as const;

export type KarmaTierId = 'calm' | 'stirring' | 'blazing' | 'tribulation';

export interface KarmaTierSpec {
  id: KarmaTierId;
  label: string;
  minHeat: number;
  maxHeat: number;
  enemyPressureBonus: number;
  lootBonus: number;
  treasureChanceBonus: number;
  luckBonus: number;
  enemyStartShieldPct: number;
  blurb: string;
}

export const KARMA_TIERS: readonly KarmaTierSpec[] = [
  {
    id: 'calm',
    label: '天清气朗',
    minHeat: 0,
    maxHeat: 29,
    enemyPressureBonus: 0,
    lootBonus: 0,
    treasureChanceBonus: 0,
    luckBonus: 0,
    enemyStartShieldPct: 0,
    blurb: '天机平稳，常规收益与秘境压力。',
  },
  {
    id: 'stirring',
    label: '暗流涌动',
    minHeat: 30,
    maxHeat: 59,
    enemyPressureBonus: 0.08,
    lootBonus: 0.15,
    treasureChanceBonus: 0.12,
    luckBonus: 1,
    enemyStartShieldPct: 0,
    blurb: '敌压 +8%，秘境收益 +15%，魔主奇珍掉率 +12%，秘宝气运微升。',
  },
  {
    id: 'blazing',
    label: '天机灼烈',
    minHeat: 60,
    maxHeat: 89,
    enemyPressureBonus: 0.18,
    lootBonus: 0.32,
    treasureChanceBonus: 0.25,
    luckBonus: 2,
    enemyStartShieldPct: 0.08,
    blurb: '敌压 +18% 且获 8% 劫盾；秘境收益 +32%，奇珍掉率 +25%，高阶秘宝大幅上浮！',
  },
  {
    id: 'tribulation',
    label: '心魔临凡',
    minHeat: 90,
    maxHeat: 100,
    enemyPressureBonus: 0.28,
    lootBonus: 0.5,
    treasureChanceBonus: 0.55,
    luckBonus: 3,
    enemyStartShieldPct: 0.14,
    blurb: '可 0 体力直面【心魔劫】斩魔必掉奇珍；若硬闯常规秘境，敌压 +28% 但收益 +50% 且魔主必掉奇珍！',
  },
] as const;

export type HeartDemonAffixId = 'greed_flame' | 'mirror_shell' | 'karma_thorn' | 'shadow_echo';

export interface HeartDemonAffixDef {
  id: HeartDemonAffixId;
  name: string;
  blurb: string;
  counterHint: string;
}

export const HEART_DEMON_AFFIXES: readonly HeartDemonAffixDef[] = [
  {
    id: 'greed_flame',
    name: '贪嗔炽盛',
    blurb: '镜像心魔开战全员 +25 灵气且攻击 +12%，首轮爆发凶猛。',
    counterHint: '推荐装配【建木护脉】开局护盾，或前排堆抗压护盾扛过首轮。',
  },
  {
    id: 'mirror_shell',
    name: '妄念化盾',
    blurb: '镜像心魔开战全员披挂 24% 生命劫盾，极耐常规直伤。',
    counterHint: '推荐本命法宝切【青金裂甲】或自编【穿盾破壁 / 破敌盾】因果反杀！',
  },
  {
    id: 'karma_thorn',
    name: '因果反噬',
    blurb: '镜像心魔气血 +22% 且抗暴提升，拖得越久攻势越盛。',
    counterHint: '推荐【血珠蚀心】叠流血配合【引爆异常】或【混沌斩灭】快速收割。',
  },
  {
    id: 'shadow_echo',
    name: '无相掠影',
    blurb: '镜像心魔全员速度 +18% 且首领附带 15% 闪避与额外回气。',
    counterHint: '推荐【雷液九折 / 丹心回春】多段因果连携（因果规则无视闪避！）破局。',
  },
] as const;

export interface KarmaTribulationState {
  heat: number;
  demonClears: number;
  lucidRunsLeft: number;
  /** 每日斩魔全额奖励计数（防 0 体力无限刷资源，超限后仍可 0 体力斩魔清劫气与替换魔化零件） */
  demonDay?: string;
  demonClearsToday?: number;
  /** 从活体心魔尸体上剥离的魔化破格零件（上限存 2 枚，可在《道藏》装配！） */
  strippedParts?: CorruptedDemonPartId[];
  /** 刚斩破心魔待三选一剥离的魔化零件候选 */
  pendingStripChoices?: CorruptedDemonPartId[];
  lastDemonRecord?: {
    won: boolean;
    affixName: string;
    counterLawName?: string;
    turns: number;
    ruleSharePct: number;
    rewardNote: string;
    treasureId?: TreasureId;
  };
}

export interface LivingDemonCounterSpec {
  id: 'blood_feast' | 'wither_spring' | 'shatter_thunder' | 'devour_shade' | 'mirror_gaze';
  name: string;
  detectedStyle: string;
  blurb: string;
  switchFormTip: string;
}

/** 活体心魔：按玩家主动构筑加权计分（自编法阵 +3、法宝神通/法相/赋予 +2、4件套 +2、单件随机器纹 0 分防误判），精准反演克制魔律！ */
export function inspectLivingDemonCounter(player: PlayerState): LivingDemonCounterSpec {
  const graph = buildCausalGraph(player);
  const scores: Record<'blood_feast' | 'wither_spring' | 'shatter_thunder' | 'devour_shade', number> = {
    blood_feast: 0,
    wither_spring: 0,
    shatter_thunder: 0,
    devour_shade: 0,
  };

  for (const node of graph.nodes) {
    // 单件随机装备 T3 记 0 分，绝不因随手穿了 1 件噬血锋把全队误判成流血流！
    const w = node.kind === 'custom_law' ? 3 : node.kind === 'aspect' || node.kind === 'art' ? 2 : 0;
    if (w <= 0) continue;
    const events = new Set([...node.listens, ...node.emits]);
    if (events.has('on_dot_apply')) scores.blood_feast += w;
    if (events.has('on_overheal')) scores.wither_spring += w;
    if (events.has('on_shield_break') || events.has('on_ally_shield_break')) scores.shatter_thunder += w;
    if (events.has('on_shadow_vanish')) scores.devour_shade += w;
  }

  // 本命法宝已装配奇珍神通（主动构筑 +2）
  for (const pid of player.natalArtifact?.equippedPowers ?? []) {
    if (pid === 'treasure_blood_orb') scores.blood_feast += 2;
    else if (pid === 'treasure_crimson_heart') scores.wither_spring += 2;
    else if (pid === 'treasure_taiyi_gold' || pid === 'treasure_jianmu_branch') scores.shatter_thunder += 2;
    else if (pid === 'treasure_lunar_mirror') scores.devour_shade += 2;
  }

  // 出战角色已激活的 4 件套（主动成套 +2/+1）
  const deployedIds = Object.keys(player.formation ?? {}).filter(
    (id) => player.formation[id] != null && player.roster?.[id]?.owned,
  );
  for (const tid of deployedIds) {
    const counts = new Map<string, number>();
    for (const item of equippedItems(player, tid)) {
      if (item.setId) counts.set(item.setId, (counts.get(item.setId) ?? 0) + 1);
    }
    if ((counts.get('set_jishi') ?? 0) >= 4) scores.wither_spring += 2;
    if ((counts.get('set_tiebi') ?? 0) >= 4) scores.shatter_thunder += 2;
    if ((counts.get('set_suoxin') ?? 0) >= 4) scores.blood_feast += 1;
  }

  const ranked = (
    Object.entries(scores) as Array<[keyof typeof scores, number]>
  ).sort((a, b) => b[1] - a[1]);
  const [topId, topScore] = ranked[0]!;

  if (topScore >= 3) {
    if (topId === 'blood_feast') {
      return {
        id: 'blood_feast',
        name: '逆反魔律 · 血煞反哺',
        detectedStyle: '流血 / 异常流',
        blurb: '心魔看穿了你的异常套路：开战披挂 20% 煞盾并抗暴 +12%，越拖越耐打。',
        switchFormTip: '建议本命法宝免费切为【翻天镇印】破盾压制，或改用穿盾律！',
      };
    }
    if (topId === 'wither_spring') {
      return {
        id: 'wither_spring',
        name: '逆反魔律 · 枯泉窃生',
        detectedStyle: '溢疗 / 丹鼎续航流',
        blurb: '心魔窃取你的续航气息：开战全员 +18 灵气、速度 +12%，抢先压低血线。',
        switchFormTip: '建议本命法宝免费切为【诛邪剑胚】抢先秒核，或配先手护盾！',
      };
    }
    if (topId === 'shatter_thunder') {
      return {
        id: 'shatter_thunder',
        name: '逆反魔律 · 碎壁雷罚',
        detectedStyle: '破盾 / 护盾反震流',
        blurb: '心魔针对你的盾阵：全员攻击 +10%、闪避 +10%，以快打慢绕开重盾。',
        switchFormTip: '建议本命法宝免费切为【太虚玄镜】折射必中因果！',
      };
    }
    if (topId === 'devour_shade') {
      return {
        id: 'devour_shade',
        name: '逆反魔律 · 噬影化魔',
        detectedStyle: '万影分身流',
        blurb: '心魔觊觎你的影卫：全员气血 +18% 且开局带 15% 护盾抗住群攻。',
        switchFormTip: '建议本命法宝免费切为【乾坤丹鼎】打持久拉锯战！',
      };
    }
  }
  return {
    id: 'mirror_gaze',
    name: '逆反魔律 · 镜心照影',
    detectedStyle: '通用均衡阵',
    blurb: '心魔模拟你的出手节拍：攻速与护盾均衡抬升，考验《道藏》连携纯度。',
    switchFormTip: '在《道藏》拼成【太极闭环】或切【翻天镇印】可直接压制！',
  };
}

export function normalizeKarmaState(raw?: Partial<KarmaTribulationState>): KarmaTribulationState {
  if (!raw || typeof raw !== 'object') {
    return { heat: 0, demonClears: 0, lucidRunsLeft: 0 };
  }
  const heat =
    typeof raw.heat === 'number' && Number.isFinite(raw.heat)
      ? Math.max(0, Math.min(KARMA_MAX_HEAT, Math.round(raw.heat)))
      : 0;
  const demonClears =
    typeof raw.demonClears === 'number' && Number.isFinite(raw.demonClears)
      ? Math.max(0, Math.floor(raw.demonClears))
      : 0;
  const lucidRunsLeft =
    typeof raw.lucidRunsLeft === 'number' && Number.isFinite(raw.lucidRunsLeft)
      ? Math.max(0, Math.min(3, Math.floor(raw.lucidRunsLeft)))
      : 0;
  const strippedParts = Array.isArray(raw.strippedParts)
    ? [...new Set(raw.strippedParts.filter((id): id is CorruptedDemonPartId => CORRUPTED_DEMON_PART_MAP.has(id as CorruptedDemonPartId)))].slice(-4)
    : undefined;
  const pendingStripChoices = Array.isArray(raw.pendingStripChoices)
    ? [...new Set(raw.pendingStripChoices.filter((id): id is CorruptedDemonPartId => CORRUPTED_DEMON_PART_MAP.has(id as CorruptedDemonPartId)))].slice(0, 3)
    : undefined;
  const demonDay = typeof raw.demonDay === 'string' ? raw.demonDay : undefined;
  const demonClearsToday =
    typeof raw.demonClearsToday === 'number' && Number.isInteger(raw.demonClearsToday) && raw.demonClearsToday >= 0
      ? Math.min(20, raw.demonClearsToday)
      : 0;
  return {
    heat,
    demonClears,
    lucidRunsLeft,
    ...(demonDay ? { demonDay, demonClearsToday } : {}),
    ...(strippedParts?.length ? { strippedParts } : {}),
    ...(pendingStripChoices?.length ? { pendingStripChoices } : {}),
    ...(raw.lastDemonRecord && typeof raw.lastDemonRecord.affixName === 'string'
      ? { lastDemonRecord: { ...raw.lastDemonRecord } }
      : {}),
  };
}

/** 斩破活体心魔后，三选一现场剥离 1 枚原卡池买不到的【魔化破格零件】塞进《道藏》！（最多持有 2 枚，可随时替换） */
export function claimStrippedDemonPart(
  player: PlayerState,
  partId: CorruptedDemonPartId,
): { ok: boolean; state: PlayerState; message: string } {
  const def = CORRUPTED_DEMON_PART_MAP.get(partId);
  if (!def) return { ok: false, state: player, message: '未知魔化零件。' };
  const prev = normalizeKarmaState(player.karma);
  const choices = prev.pendingStripChoices ?? [];
  if (!choices.includes(partId)) {
    return { ok: false, state: player, message: '请先斩破活体心魔，方可剥离魔化零件。' };
  }
  const existing = prev.strippedParts ?? [];
  let nextParts: CorruptedDemonPartId[];
  if (existing.includes(partId)) {
    nextParts = existing;
  } else {
    const equippedIds = new Set<string>();
    for (const law of player.customLaws ?? []) {
      equippedIds.add(law.cause);
      equippedIds.add(law.effect);
      equippedIds.add(law.modifier);
    }
    const merged = [...existing, partId];
    if (merged.length <= 4) {
      nextParts = merged;
    } else {
      // 优先保留当前已编入《道藏》法阵的魔化零件，避免静默挤出导致槽位失配
      const pinned = merged.filter((id) => id === partId || equippedIds.has(id));
      const rest = merged.filter((id) => !pinned.includes(id));
      nextParts = [...rest, ...pinned].slice(-Math.max(4, pinned.length));
    }
  }
  return {
    ok: true,
    state: {
      ...player,
      karma: {
        ...prev,
        strippedParts: nextParts,
        pendingStripChoices: undefined,
      },
    },
    message: `✦ 已从心魔尸身剥离【${def.name}】！快去《道藏》因果法阵装配它！`,
  };
}

export function getKarmaTier(heat: number): KarmaTierSpec {
  const clamped = Math.max(0, Math.min(KARMA_MAX_HEAT, Math.round(heat)));
  if (clamped >= 90) return KARMA_TIERS[3]!;
  if (clamped >= 60) return KARMA_TIERS[2]!;
  if (clamped >= 30) return KARMA_TIERS[1]!;
  return KARMA_TIERS[0]!;
}

/** 永久道心对全队基础攻血的倍率（每斩 1 重心魔 +2%，上限 10 重 = +20%） */
export function daoHeartStatMultiplier(player: PlayerState): number {
  const clears = Math.min(MAX_DAO_HEART_CLEARS, normalizeKarmaState(player.karma).demonClears);
  return Number((1 + clears * 0.02).toFixed(2));
}

/** 永久道心对双界摸鱼台效率的额外加成倍率（每斩 1 重心魔 +8%，上限 10 重 = +80%） */
export function daoHeartDojoMultiplier(player: PlayerState): number {
  const clears = Math.min(MAX_DAO_HEART_CLEARS, normalizeKarmaState(player.karma).demonClears);
  return Number((1 + clears * 0.08).toFixed(2));
}

/** 预测当前即将面对的心魔执念词缀（稳定可预览，方便战前换神通/法阵克制） */
export function previewHeartDemonAffix(player: PlayerState): HeartDemonAffixDef {
  const karma = normalizeKarmaState(player.karma);
  const idx = Math.abs((player.seed ?? 0) + karma.demonClears * 3) % HEART_DEMON_AFFIXES.length;
  return HEART_DEMON_AFFIXES[idx] ?? HEART_DEMON_AFFIXES[0]!;
}

export interface KarmaView {
  state: KarmaTribulationState;
  tier: KarmaTierSpec;
  demonReady: boolean;
  nextAffix: HeartDemonAffixDef;
  daoHeartStatBonusPct: number;
  daoHeartDojoBonusPct: number;
  canPacify: boolean;
}

export function getKarmaView(player: PlayerState): KarmaView {
  const state = normalizeKarmaState(player.karma);
  const tier = getKarmaTier(state.heat);
  const cappedClears = Math.min(MAX_DAO_HEART_CLEARS, state.demonClears);
  return {
    state,
    tier,
    demonReady: state.heat >= KARMA_DEMON_THRESHOLD,
    nextAffix: previewHeartDemonAffix(player),
    daoHeartStatBonusPct: cappedClears * 2,
    daoHeartDojoBonusPct: cappedClears * 8,
    canPacify: state.heat > 0 && getItemCount(player, 'gold') >= KARMA_PACIFY_GOLD,
  };
}

/** 主动「观星引劫」：免费 +25 天机劫气，用于主动吃高档红利或召唤心魔劫 */
export function stokeKarmaHeat(player: PlayerState): { ok: boolean; state: PlayerState; message: string } {
  const prev = normalizeKarmaState(player.karma);
  if (prev.heat >= KARMA_MAX_HEAT) {
    return { ok: false, state: player, message: '天机劫气已达极巅（100），可直接 0 体力渡【心魔劫】！' };
  }
  const nextHeat = Math.min(KARMA_MAX_HEAT, prev.heat + KARMA_STOKE_GAIN);
  const nextTier = getKarmaTier(nextHeat);
  return {
    ok: true,
    state: { ...player, karma: { ...prev, heat: nextHeat } },
    message:
      nextHeat >= KARMA_DEMON_THRESHOLD
        ? `✦ 观星引劫！劫气冲至 ${nextHeat}【心魔临凡】，0 体力【心魔劫】已现世！`
        : `✦ 观星引劫！天机劫气升至 ${nextHeat}/100（${nextTier.label} · 秘境收益 +${Math.round(nextTier.lootBonus * 100)}%）。`,
  };
}

/** 主动「静心焚香」：花 80 灵石压降 30 劫气，稳健摸鱼零受苦 */
export function pacifyKarmaHeat(player: PlayerState): { ok: boolean; state: PlayerState; message: string } {
  const prev = normalizeKarmaState(player.karma);
  if (prev.heat <= 0) {
    return { ok: false, state: player, message: '当前天清气朗（劫气 0），无需焚香镇劫。' };
  }
  const tx = transactItems(player, { cost: [{ itemId: 'gold', count: KARMA_PACIFY_GOLD }] });
  if (!tx.ok) {
    return { ok: false, state: player, message: `灵石不足（需 ${KARMA_PACIFY_GOLD} 灵石焚香镇劫）。` };
  }
  const nextHeat = Math.max(0, prev.heat - KARMA_PACIFY_DROP);
  const nextTier = getKarmaTier(nextHeat);
  return {
    ok: true,
    state: { ...tx.state, karma: { ...prev, heat: nextHeat } },
    message: `清香袅袅，天机劫气降至 ${nextHeat}/100（${nextTier.label}）。`,
  };
}

/** 秘境结算后自动结算天机劫气增减（并消耗 1 局道心通明祝福，若本局启用） */
export function settleExpeditionKarma(
  player: PlayerState,
  opts: {
    outcome: 'cleared' | 'retreated' | 'defeated';
    shaTier: number;
    infusionCount: number;
    pushedDeeperCount?: number;
  },
): { state: PlayerState; delta: number; heat: number; tier: KarmaTierSpec } {
  const prev = normalizeKarmaState(player.karma);
  const delta =
    opts.outcome === 'cleared'
      ? 12 + Math.min(20, opts.shaTier * 2) + opts.infusionCount * 4 + (opts.pushedDeeperCount ?? 0) * 8
      : opts.outcome === 'retreated'
        ? 5 + (opts.pushedDeeperCount ?? 0) * 5
        : -18;
  const nextHeat = Math.max(0, Math.min(KARMA_MAX_HEAT, prev.heat + delta));
  const tier = getKarmaTier(nextHeat);
  return {
    state: { ...player, karma: { ...prev, heat: nextHeat } },
    delta,
    heat: nextHeat,
    tier,
  };
}

/** 消耗 1 局「道心通明」顺风祝福（进入秘境时调用） */
export function consumeLucidBlessing(player: PlayerState): { state: PlayerState; active: boolean } {
  const prev = normalizeKarmaState(player.karma);
  if (prev.lucidRunsLeft <= 0) return { state: player, active: false };
  return {
    state: { ...player, karma: { ...prev, lucidRunsLeft: prev.lucidRunsLeft - 1 } },
    active: true,
  };
}

/**
 * 0 体力直面【心魔劫 · 斩我证道】：
 * 克隆玩家当前真实阵容为「镜像心魔阵」并叠加当期心魔执念词缀进行决战！
 */
export function challengeHeartDemon(
  player: PlayerState,
  opts: { seed?: number } = {},
): {
  ok: boolean;
  won?: boolean;
  state: PlayerState;
  battle?: BattleState;
  treasureId?: TreasureId;
  affix?: HeartDemonAffixDef;
  message: string;
} {
  if (player.battleSession?.phase === 'running') {
    return { ok: false, state: player, message: '请先结束当前战斗再直面心魔劫。' };
  }
  const prev = normalizeKarmaState(player.karma);
  if (prev.heat < KARMA_DEMON_THRESHOLD) {
    return {
      ok: false,
      state: player,
      message: `天机劫气尚未达 ${KARMA_DEMON_THRESHOLD}（当前 ${prev.heat}），可通过深入秘境或「观星引劫」召唤心魔劫。`,
    };
  }

  const affix = previewHeartDemonAffix(player);
  const counterLaw = inspectLivingDemonCounter(player);
  const battleSeed = ((opts.seed ?? (player.seed * 31337 + prev.demonClears * 997 + 42)) >>> 0) || 1;
  const heroDisplayName = player.narrative?.heroName?.trim() || '云行者';
  const playerParty = buildPlayerParty(player).map((u) =>
    u.isHero && u.name === '主角' ? { ...u, name: heroDisplayName } : u,
  );
  if (!playerParty.length) {
    return { ok: false, state: player, message: '请先在九宫阵盘上阵至少 1 名角色。' };
  }

  // 构建活体镜像心魔阵：克隆玩家出战阵容并挂载按《道藏》因果图反演出的克制魔律
  const mirrorScale = 0.82 + Math.min(8, prev.demonClears) * 0.045;
  const mirrorEnemies: UnitRuntime[] = playerParty.map((u, idx) => {
    const atkMult =
      mirrorScale *
      (affix.id === 'greed_flame' ? 1.12 : 1) *
      (counterLaw.id === 'shatter_thunder' ? 1.1 : 1);
    const hpMult =
      mirrorScale *
      (affix.id === 'karma_thorn' ? 1.22 : 1) *
      (counterLaw.id === 'devour_shade' ? 1.18 : 1);
    const spdMult =
      (affix.id === 'shadow_echo' ? 1.18 : 1) *
      (counterLaw.id === 'wither_spring' ? 1.12 : 1);
    const maxHp = Math.max(80, Math.round(u.maxHp * hpMult));
    const counterShieldPct =
      counterLaw.id === 'blood_feast' ? 0.2 : counterLaw.id === 'devour_shade' ? 0.15 : 0;
    const startShield =
      (affix.id === 'mirror_shell' ? Math.max(1, Math.floor(maxHp * 0.24)) : 0) +
      (counterShieldPct > 0 ? Math.max(1, Math.floor(maxHp * counterShieldPct)) : 0);
    // 镜像心魔与我方同享开局 20 气基准（绝不沿用 buildPlayerParty 原始 100 满气导致首回合连放 4 大招！）
    const startQi =
      20 +
      (affix.id === 'greed_flame' ? 18 : 0) +
      (counterLaw.id === 'wither_spring' ? 12 : 0);
    return {
      ...u,
      uid: `heart_demon_${idx}_${u.templateId}`,
      name: `心魔·${u.name}`,
      isHero: false,
      atk: Math.max(10, Math.round(u.atk * atkMult)),
      def: Math.max(5, Math.round(u.def * mirrorScale)),
      res: Math.max(5, Math.round(u.res * mirrorScale)),
      maxHp,
      hp: maxHp,
      spd: Math.max(10, Math.round(u.spd * spdMult)),
      shield: startShield,
      qi: Math.min(u.maxQi, startQi),
      critResist:
        u.critResist +
        (affix.id === 'karma_thorn' ? 0.15 : 0) +
        (counterLaw.id === 'blood_feast' ? 0.12 : 0),
      dodge: Math.min(
        0.45,
        u.dodge +
          (affix.id === 'shadow_echo' && idx === 0 ? 0.15 : 0) +
          (counterLaw.id === 'shatter_thunder' ? 0.1 : 0),
      ),
      t3State: {},
      soulAspect: undefined,
      statuses: [],
    };
  });

  const battle = createBattle(playerParty, battleSeed, 0, {
    encounterDisplayName: `活体心魔·第${prev.demonClears + 1}重（${affix.name}）`,
  });
  battle.enemy.units = mirrorEnemies;
  battle.antiFtkTurn1 = true;

  prepareTwin(player, battle);
  prepareShadows(player, battle, false, undefined, { allowSmuggledBlessing: true });

  // 战前锁定敌我初始快照（确保全屏战盘第 0 帧真实还原 20/100 开局气与护盾，而非误显 0/100）
  battle.initialUnitsSnapshot = {
    player: battle.player.units.map((u) => ({
      uid: u.uid,
      hp: u.hp,
      maxHp: u.maxHp,
      shield: u.shield,
      qi: u.qi,
    })),
    enemy: battle.enemy.units.map((u) => ({
      uid: u.uid,
      hp: u.hp,
      maxHp: u.maxHp,
      shield: u.shield,
      qi: u.qi,
    })),
  };

  battle.log.push(`✦ 【活体心魔·第${prev.demonClears + 1}重】执念「${affix.name}」显现：${affix.blurb}`);
  battle.log.push(`✦ 心魔识破你的【${counterLaw.detectedStyle}】→ 演化「${counterLaw.name}」：${counterLaw.blurb}`);
  const finished = runAutoBattle(battle, battleSeed);
  const won = finished.status === 'won';
  const telemetry = extractBattleTelemetry(finished);

  if (!won) {
    const cooledHeat = Math.max(0, prev.heat - 25);
    const nextKarma: KarmaTribulationState = {
      ...prev,
      heat: cooledHeat,
      lastDemonRecord: {
        won: false,
        affixName: affix.name,
        counterLawName: counterLaw.name,
        turns: finished.turn,
        ruleSharePct: telemetry.ruleDamageSharePct,
        rewardNote: `劫气暂退至 ${cooledHeat} · ${counterLaw.switchFormTip}`,
      },
    };
    let lossNext = player;
    const usedBlessingOnLoss = consumeActiveSmuggledBlessing(lossNext);
    lossNext = usedBlessingOnLoss.state;
    const clearedStealth = lossNext.daoOpen?.bossKeyBuffReady
      ? { ...normalizeDaoOpen(lossNext.daoOpen), bossKeyBuffReady: false }
      : lossNext.daoOpen;
    return {
      ok: true,
      won: false,
      state: { ...lossNext, seed: lossNext.seed + 1, karma: nextKarma, ...(clearedStealth ? { daoOpen: clearedStealth } : {}) },
      battle: finished,
      affix,
      message: `活体心魔【${affix.name}·${counterLaw.name}】占得上风（${finished.turn}回合），劫气已缓落至 ${cooledHeat}。${counterLaw.switchFormTip}`,
    };
  }

  // 斩魔证道成功！每日最多 3 次全额资源+奇珍（防 0 体力无限印钞），超限后仍清劫气+三选一剥离魔化件
  const today = karmaDayKey();
  const clearsToday = prev.demonDay === today ? (prev.demonClearsToday ?? 0) : 0;
  const fullPayout = clearsToday < HEART_DEMON_DAILY_LIMIT;

  const rng = createRng(battleSeed ^ 0x9e3779b9);
  const stage = getTreasureProgressionStage(player);
  const treasure = fullPayout
    ? rollHeavenlyTreasure(rng, {
        minTier: 2,
        maxTier: Math.max(2, stage) as 1 | 2 | 3,
        preferLegendary: stage >= 3 || prev.demonClears >= 2,
      })
    : undefined;
  let next: PlayerState = player;
  if (fullPayout) {
    const tx = transactItems(next, {
      gain: [
        { itemId: 'gold', count: HEART_DEMON_REWARDS.gold },
        { itemId: 'ticket', count: HEART_DEMON_REWARDS.ticket },
        { itemId: 'enhance_stone', count: HEART_DEMON_REWARDS.enhanceStones },
      ],
    });
    if (tx.ok) next = tx.state;
    if (treasure) next = grantHeavenlyTreasure(next, treasure.id, 1);
    const prevMeta = normalizeExpeditionMeta(next.expeditionMeta);
    next = {
      ...next,
      expeditionMeta: {
        ...prevMeta,
        seals: prevMeta.seals + HEART_DEMON_REWARDS.daoSeals,
      },
    };
  }
  if (next.daoOpen?.bossKeyBuffReady) {
    next = { ...next, daoOpen: { ...normalizeDaoOpen(next.daoOpen), bossKeyBuffReady: false } };
  }
  const usedBlessingOnWin = consumeActiveSmuggledBlessing(next);
  next = usedBlessingOnWin.state;
  const graphHands = buildCausalGraph(next).topologyHands;
  if (graphHands.includes('taiji_loop')) next = grantSecretDiscovery(next, 'secret_topology_taiji').state;
  if (graphHands.includes('infinity_loops')) next = grantSecretDiscovery(next, 'secret_topology_infinity').state;
  if (graphHands.includes('one_sword')) next = grantSecretDiscovery(next, 'secret_topology_one_sword').state;
  if (detectActiveHiddenAspectDuos(next, playerParty).length > 0) {
    next = grantSecretDiscovery(next, 'secret_aspect_destiny').state;
  }

  next = { ...next, seed: next.seed + 1, wins: fullPayout ? next.wins + 1 : next.wins };
  const nextClears = fullPayout ? prev.demonClears + 1 : prev.demonClears;
  // 每日超限后仅清劫气与重选剥离件，不再白嫖刷新 3 趟「道心通明」
  const nextLucid = fullPayout ? Math.min(3, prev.lucidRunsLeft + 1) : prev.lucidRunsLeft;
  const stripChoices = CORRUPTED_DEMON_PARTS.map((p) => p.id);
  const rewardNote =
    fullPayout && treasure
      ? `天材地宝【${treasure.name}】· 可剥离 1 枚【魔化破格零件】进《道藏》· 灵石 +${HEART_DEMON_REWARDS.gold} · 寻访帖 +${HEART_DEMON_REWARDS.ticket} · 悟道印 +${HEART_DEMON_REWARDS.daoSeals}`
      : `今日 ${HEART_DEMON_DAILY_LIMIT} 次全额赏金已领满（劫气已归零，仍可剥离/更换魔化零件！）`;
  const nextKarma: KarmaTribulationState = {
    heat: 0,
    demonClears: nextClears,
    lucidRunsLeft: nextLucid,
    demonDay: today,
    demonClearsToday: clearsToday + 1,
    strippedParts: prev.strippedParts,
    pendingStripChoices: stripChoices,
    lastDemonRecord: {
      won: true,
      affixName: affix.name,
      counterLawName: counterLaw.name,
      turns: finished.turn,
      ruleSharePct: telemetry.ruleDamageSharePct,
      rewardNote,
      treasureId: treasure?.id,
    },
  };

  return {
    ok: true,
    won: true,
    state: { ...next, karma: nextKarma },
    battle: finished,
    treasureId: treasure?.id,
    affix,
    message: fullPayout
      ? `✦ 斩破第 ${nextClears} 重活体心魔！请从心魔尸身三选一剥离 1 枚【魔化破格零件】塞进《道藏》！`
      : `✦ 心魔伏诛、劫气归零（今日全额赏金 ${HEART_DEMON_DAILY_LIMIT}/${HEART_DEMON_DAILY_LIMIT} 已满，仍可剥离替换魔化零件）！`,
  };
}
