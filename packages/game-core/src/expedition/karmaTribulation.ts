import type { BattleState, PlayerState, UnitRuntime } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { prepareShadows } from '../traits/shadows.js';
import { prepareTwin } from '../traits/twin.js';
import { extractBattleTelemetry } from '../traits/combatDummy.js';
import { getItemCount, transactItems } from '../items/ledger.js';
import { grantHeavenlyTreasure, rollHeavenlyTreasure, type TreasureId } from '../equipment/natalArtifact.js';
import { normalizeExpeditionMeta } from './realms.js';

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

export const HEART_DEMON_REWARDS = {
  gold: 260,
  fateToken: 60,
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
  lastDemonRecord?: {
    won: boolean;
    affixName: string;
    turns: number;
    ruleSharePct: number;
    rewardNote: string;
    treasureId?: TreasureId;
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
  return {
    heat,
    demonClears,
    lucidRunsLeft,
    ...(raw.lastDemonRecord && typeof raw.lastDemonRecord.affixName === 'string'
      ? { lastDemonRecord: { ...raw.lastDemonRecord } }
      : {}),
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
  const prev = normalizeKarmaState(player.karma);
  if (prev.heat < KARMA_DEMON_THRESHOLD) {
    return {
      ok: false,
      state: player,
      message: `天机劫气尚未达 ${KARMA_DEMON_THRESHOLD}（当前 ${prev.heat}），可通过深入秘境或「观星引劫」召唤心魔劫。`,
    };
  }

  const affix = previewHeartDemonAffix(player);
  const battleSeed = ((opts.seed ?? (player.seed * 31337 + prev.demonClears * 997 + 42)) >>> 0) || 1;
  const playerParty = buildPlayerParty(player);
  if (!playerParty.length) {
    return { ok: false, state: player, message: '请先在九宫阵盘上阵至少 1 名角色。' };
  }

  // 构建镜像心魔阵：克隆玩家当前出战阵容，按已斩魔重数平滑设定压迫感（0.82 起步，重数越高越硬核）
  const mirrorScale = 0.82 + Math.min(8, prev.demonClears) * 0.045;
  const mirrorEnemies: UnitRuntime[] = buildPlayerParty(player).map((u, idx) => {
    const atkMult = mirrorScale * (affix.id === 'greed_flame' ? 1.12 : 1);
    const hpMult = mirrorScale * (affix.id === 'karma_thorn' ? 1.22 : 1);
    const spdMult = affix.id === 'shadow_echo' ? 1.18 : 1;
    const maxHp = Math.max(80, Math.round(u.maxHp * hpMult));
    const startShield = affix.id === 'mirror_shell' ? Math.max(1, Math.floor(maxHp * 0.24)) : 0;
    const startQi = affix.id === 'greed_flame' ? Math.min(u.maxQi, u.qi + 25) : u.qi;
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
      qi: startQi,
      critResist: u.critResist + (affix.id === 'karma_thorn' ? 0.15 : 0),
      dodge: Math.min(0.45, u.dodge + (affix.id === 'shadow_echo' && idx === 0 ? 0.15 : 0)),
      // 心魔不自带玩家自编法阵与法相，避免双边死循环，聚焦用策略克制执念词缀
      t3State: {},
      soulAspect: undefined,
      statuses: [],
    };
  });

  const battle = createBattle(playerParty, battleSeed, 0, {
    encounterDisplayName: `心魔劫·第${prev.demonClears + 1}重（${affix.name}）`,
  });
  battle.enemy.units = mirrorEnemies;

  prepareTwin(player, battle);
  prepareShadows(player, battle);

  battle.log.push(`✦ 【心魔劫·第${prev.demonClears + 1}重】执念「${affix.name}」显现：${affix.blurb}`);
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
        turns: finished.turn,
        ruleSharePct: telemetry.ruleDamageSharePct,
        rewardNote: `劫气暂退至 ${cooledHeat} · ${affix.counterHint}`,
      },
    };
    return {
      ok: true,
      won: false,
      state: { ...player, seed: player.seed + 1, karma: nextKarma },
      battle: finished,
      affix,
      message: `心魔【${affix.name}】占得上风（${finished.turn}回合），劫气已缓落至 ${cooledHeat}。克制思路：${affix.counterHint}`,
    };
  }

  // 斩魔证道成功！
  const rng = createRng(battleSeed ^ 0x9e3779b9);
  const treasure = rollHeavenlyTreasure(rng, true);
  const tx = transactItems(player, {
    gain: [
      { itemId: 'gold', count: HEART_DEMON_REWARDS.gold },
      { itemId: 'fate_token', count: HEART_DEMON_REWARDS.fateToken },
      { itemId: 'enhance_stone', count: HEART_DEMON_REWARDS.enhanceStones },
    ],
  });
  let next = tx.ok ? tx.state : player;
  next = grantHeavenlyTreasure(next, treasure.id, 1);
  const prevMeta = normalizeExpeditionMeta(next.expeditionMeta);
  next = {
    ...next,
    seed: next.seed + 1,
    wins: next.wins + 1,
    expeditionMeta: {
      ...prevMeta,
      seals: prevMeta.seals + HEART_DEMON_REWARDS.daoSeals,
    },
  };

  const nextClears = prev.demonClears + 1;
  const nextLucid = Math.min(3, prev.lucidRunsLeft + 1);
  const rewardNote = `天材地宝【${treasure.name}】· 灵石 +${HEART_DEMON_REWARDS.gold} · 命缘币 +${HEART_DEMON_REWARDS.fateToken} · 悟道印 +${HEART_DEMON_REWARDS.daoSeals} · 淬灵石 +${HEART_DEMON_REWARDS.enhanceStones}`;
  const nextKarma: KarmaTribulationState = {
    heat: 0,
    demonClears: nextClears,
    lucidRunsLeft: nextLucid,
    lastDemonRecord: {
      won: true,
      affixName: affix.name,
      turns: finished.turn,
      ruleSharePct: telemetry.ruleDamageSharePct,
      rewardNote,
      treasureId: treasure.id,
    },
  };

  return {
    ok: true,
    won: true,
    state: { ...next, karma: nextKarma },
    battle: finished,
    treasureId: treasure.id,
    affix,
    message: `✦ 斩破第 ${nextClears} 重心魔劫！获${rewardNote}，并得「道心通明」顺风祝福！`,
  };
}
