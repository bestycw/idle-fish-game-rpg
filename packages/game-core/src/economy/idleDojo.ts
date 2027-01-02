import { transactItems } from '../items/ledger.js';
import { expToNextLevel, getProgress, grantCharacterExpAndLevel, realmStartLevel, syncRosterResonance } from '../character/growth.js';
import { grantCrossedMilestones } from '../character/milestones.js';
import { realmExpPillFor } from '../reward/expPills.js';
import { GATHER_CAP, GATHER_HOUR, HERB_ID, normalizeGathering } from '../reward/gathering.js';
import { ascensionTierCount, normalizeExpeditionMeta } from '../expedition/realms.js';
import { daoHeartDojoMultiplier, normalizeKarmaState } from '../expedition/karmaTribulation.js';
import { checkOverLevelSecrets, grantSecretDiscovery, hasDaoBranch, isPrimaryDaoBranch, normalizeDaoOpen, preserveLegacyDaoOpen } from '../chapter/daoOpen.js';
import { getCultivationMetrics, getGameProgression } from '../chapter/progressiveDisclosure.js';
import { getProgressionBand } from '../chapter/progressionLadder.js';
import { createRng } from '../shared/rng.js';
import type { PlayerState } from '../shared/types.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * 双界摸鱼台（工位道场 · 统一离线/挂机核心产区）
 * 收编原本分散的「山野巡采 / 矿脉采集 / 星尘秘境 / 心境挂机」为唯一挂机入口：
 * - 境界倍率直接绑定【破劫飞升】已破重数（0重 ×1.00 → 10重 ×4.00）
 * - 统一产出五大核心基础资源：修为 + 灵石 + 淬灵石 + 装备碎片 + 悟道印（每满 2 时辰触发摸鱼奇闻）
 * - 每日 3 次 0 体力「带薪小憩」即时结算 2 小时收益
 * ═══════════════════════════════════════════════════════════════════════════
 */

export interface IdleDojoState {
  quickDay?: string;
  quickCount?: number;
  recentAnecdotes?: string[];
  /** 带薪摸鱼赌局（Push-Your-Luck）：当前连押轮次 0=未押 1=稳健(×1.0) 2=神游(×1.8) */
  gambleStreak?: 0 | 1 | 2;
  /** 第 3 轮大成奇珍每日仅限 1 次防印钞 */
  gambleTreasureDay?: string;
  /** 老板键假文档每日静默热区限次追踪 */
  stealthDay?: string;
  stealthTapsToday?: number;
  /** 零损耗小数累积器：确保 720×1m / 72×10m / 12×1h / 1×12h 全部 7 项资源严格守恒 */
  carryXiuwei?: number;
  carryGold?: number;
  carryStones?: number;
  carryFragments?: number;
  carryHerbs?: number;
  carryPillHours?: number;
  carrySealUnits?: number;
  carryBonusExpFrac?: number;
  carryGatherMinutes?: number;
  /** 魔修道主修挂机劫气小数累积器（确保 1m/10m/60m/720m 严格守恒） */
  carryDemonHeat?: number;
  /** 玩家主动触发过开启吐纳（用于精确响应新手第 4 步「双界吐纳」而不被首战自动开启误跳过） */
  manualStarted?: boolean;
}

export interface DojoRealmTier {
  order: number;
  title: string;
  workstation: string;
  multiplier: number;
}

export const DOJO_REALM_TIERS: readonly DojoRealmTier[] = [
  { order: 0, title: '格子间 · 凡躯', workstation: '工位微末初觉灵气', multiplier: 1.0 },
  { order: 1, title: '工位 · 一阶道场', workstation: '准点合盖，吐纳初成', multiplier: 1.15 },
  { order: 2, title: '茶水间 · 二阶道场', workstation: '一盏清茶，看破杂务', multiplier: 1.32 },
  { order: 3, title: '会议室 · 三阶道场', workstation: '神游会海，暗结灵脉', multiplier: 1.52 },
  { order: 4, title: '摸鱼 · 四阶道场', workstation: '键盘声起，灵石自来', multiplier: 1.75 },
  { order: 5, title: '带薪 · 五阶道场', workstation: '身在工位，神游山海', multiplier: 2.0 },
  { order: 6, title: '神游 · 六阶道场', workstation: '一目十行，神念御剑', multiplier: 2.3 },
  { order: 7, title: '踏罡 · 七阶道场', workstation: '日程如棋，进退自如', multiplier: 2.65 },
  { order: 8, title: '归元 · 八阶道场', workstation: '尘世修行，身心归一', multiplier: 3.05 },
  { order: 9, title: '问道 · 九阶道场', workstation: '喧嚣城中，独辟洞天', multiplier: 3.5 },
  { order: 10, title: '双界 · 飞升道场', workstation: '工位未改，已是真仙', multiplier: 4.0 },
] as const;

export const IDLE_DOJO_QUICK_LIMIT = 3;
export const IDLE_DOJO_QUICK_HOURS = 2;

const MOYU_ANECDOTES: readonly string[] = [
  '带薪如厕半炷香，观水波涟漪忽悟一丝剑意。',
  '周会神游天外，于 PPT 折线图中参透一道雷脉走向。',
  '茶水间独饮半盏粗茶，心神澄明，气海自行运转一周天。',
  '午休伏案小憩，神魂借风游历山海，顺手牵回几块灵矿。',
  '改需求之余偷闲吐纳，杂念尽消，修为暗涨一截。',
  '下班铃响前一息合上屏幕，道心稳固，偶得前人散落灵印。',
  '通勤地铁人潮汹涌，独你闭目行气，竟抵得上半日苦修。',
  '雨打写字楼玻璃，听声辨韵，隐约触及一丝水火相生之理。',
  '清完待办清单长舒一口气，丹田灵气回流，淬炼器胚微光。',
  '借午后咖啡提神，顺势运转吐纳诀，周身经脉畅通无阻。',
];

function todayKey(now = Date.now()): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function normalizeIdleDojo(raw?: IdleDojoState): IdleDojoState {
  if (!raw || typeof raw !== 'object') return {};
  const quickDay = typeof raw.quickDay === 'string' ? raw.quickDay : undefined;
  const quickCount =
    typeof raw.quickCount === 'number' && Number.isInteger(raw.quickCount) && raw.quickCount >= 0
      ? Math.min(IDLE_DOJO_QUICK_LIMIT + 1, raw.quickCount)
      : 0;
  const recentAnecdotes = Array.isArray(raw.recentAnecdotes)
    ? raw.recentAnecdotes.filter((s): s is string => typeof s === 'string').slice(-6)
    : [];
  const gambleStreak = raw.gambleStreak === 1 || raw.gambleStreak === 2 ? raw.gambleStreak : 0;
  const gambleTreasureDay = typeof raw.gambleTreasureDay === 'string' ? raw.gambleTreasureDay : undefined;
  const stealthDay = typeof raw.stealthDay === 'string' ? raw.stealthDay : undefined;
  const stealthTapsToday =
    typeof raw.stealthTapsToday === 'number' && Number.isInteger(raw.stealthTapsToday) && raw.stealthTapsToday >= 0
      ? Math.min(3, raw.stealthTapsToday)
      : 0;
  const cleanCarry = (v: unknown, max: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(max, Number(v.toFixed(12))) : 0;
  const carryXiuwei = cleanCarry(raw.carryXiuwei, 200);
  const carryGold = cleanCarry(raw.carryGold, 500);
  const carryStones = cleanCarry(raw.carryStones, 20);
  const carryFragments = cleanCarry(raw.carryFragments, 20);
  const carryHerbs = cleanCarry(raw.carryHerbs, 20);
  const carryPillHours = cleanCarry(raw.carryPillHours, 8);
  const carrySealUnits = cleanCarry(raw.carrySealUnits, 4);
  const carryBonusExpFrac = cleanCarry(raw.carryBonusExpFrac, 1);
  const carryDemonHeat = cleanCarry(raw.carryDemonHeat, 20);
  const carryGatherMinutes =
    typeof raw.carryGatherMinutes === 'number' && Number.isInteger(raw.carryGatherMinutes) && raw.carryGatherMinutes >= 0
      ? raw.carryGatherMinutes % 60
      : 0;
  return {
    quickDay,
    quickCount,
    recentAnecdotes,
    ...(gambleStreak ? { gambleStreak } : {}),
    ...(gambleTreasureDay ? { gambleTreasureDay } : {}),
    ...(stealthDay ? { stealthDay, stealthTapsToday } : {}),
    ...(carryXiuwei > 0 ? { carryXiuwei } : {}),
    ...(carryGold > 0 ? { carryGold } : {}),
    ...(carryStones > 0 ? { carryStones } : {}),
    ...(carryFragments > 0 ? { carryFragments } : {}),
    ...(carryHerbs > 0 ? { carryHerbs } : {}),
    ...(carryPillHours > 0 ? { carryPillHours } : {}),
    ...(carrySealUnits > 0 ? { carrySealUnits } : {}),
    ...(carryBonusExpFrac > 0 ? { carryBonusExpFrac } : {}),
    ...(carryDemonHeat > 0 ? { carryDemonHeat } : {}),
    ...(carryGatherMinutes > 0 ? { carryGatherMinutes } : {}),
    ...(raw.manualStarted ? { manualStarted: true } : {}),
  };
}

/** 辟谷境（tier >= 3）、压境达辟谷门槛或破劫三重起，摸鱼道场离线蓄满上限由 12h 跃升至 24h */
export function effectiveDojoCapHours(player: PlayerState): number {
  const cult = getCultivationMetrics(player);
  return cult.maxTier >= 3 || cult.maxLevel >= realmStartLevel(3) || ascensionTierCount(player) >= 3 ? 24 : GATHER_CAP;
}

/** 洞府初开（Act 2+）立刻开放带薪摸鱼连押加码，与前端 progressiveDisclosure.features.moyuGamble 100% 同源 */
export function canUseMoyuGamble(player: PlayerState): boolean {
  return getGameProgression(player).features.moyuGamble;
}

/** 破入筑基境（Band 3）后解锁高阶摸鱼加码（每日次数 3→4，2/3 轮倍率跃升 ×2.0 / ×3.5） */
export function hasUpgradedMoyuGamble(player: PlayerState): boolean {
  return getProgressionBand(player) >= 3 || hasDaoBranch(player, 'demon');
}

export function effectiveQuickLimit(player: PlayerState): number {
  return hasUpgradedMoyuGamble(player) ? IDLE_DOJO_QUICK_LIMIT + 1 : IDLE_DOJO_QUICK_LIMIT;
}

/** V22.1 G4：摸鱼台倍率与大境界/压境等级双轨取高（严格挂靠 realmLadder 唯一真源），避免纯修/压境玩家产率卡死 ×1.0 */
export function realmDojoOrder(player: PlayerState): number {
  const cult = getCultivationMetrics(player);
  const t = cult.maxTier;
  const lv = cult.maxLevel;
  for (let order = 10; order >= 1; order -= 1) {
    if (t >= order || lv >= realmStartLevel(order)) return order;
  }
  return 0;
}

export function getDojoRealmTier(player: PlayerState): DojoRealmTier {
  const order = Math.max(0, Math.min(10, Math.max(ascensionTierCount(player), realmDojoOrder(player))));
  return DOJO_REALM_TIERS[order] ?? DOJO_REALM_TIERS[0]!;
}

export interface IdleDojoYield {
  xiuwei: number;
  gold: number;
  enhanceStones: number;
  fragments: number;
  herbs: number;
  daoSeals: number;
  expPills: number;
}

/** 每 N 小时稳产 1 颗当境培元丹（V25 合并原雾露灵草 2:1 中转产能，6h→3h 直出培元丹，告别多余灵草中转） */
export const DOJO_PILL_PERIOD_HOURS = 3;
export const GATHER_MINUTE = 60_000;

export interface IdleDojoHourlyRates {
  xiuwei: number;
  gold: number;
  enhanceStones: number;
  fragments: number;
  herbs: number;
  daoSeals: number;
  expPills: number;
}

function sealRatePerHour(multiplier: number, causalPrimary: boolean): number {
  const base = 0.5 + (multiplier >= 2 ? 0.25 : 0);
  return causalPrimary ? base + 0.25 : base;
}

export function computeIdleDojoHourlyRates(multiplier: number, causalPrimary = false): IdleDojoHourlyRates {
  return {
    xiuwei: Number((24 * multiplier).toFixed(2)),
    gold: Number((60 * multiplier).toFixed(2)),
    enhanceStones: Number((1.2 * multiplier).toFixed(2)),
    fragments: Number((0.9 * multiplier).toFixed(2)),
    herbs: 0,
    daoSeals: Number(sealRatePerHour(multiplier, causalPrimary).toFixed(2)),
    expPills: Number((1 / DOJO_PILL_PERIOD_HOURS).toFixed(3)),
  };
}

/**
 * 严格守恒的分钟级连续浮点小时核算（720×1m / 72×10m / 36×20m / 12×1h / 1×12h 全部 7 项资源总产出完全一致！）：
 * - 全部 7 项资源（修为/灵石/淬灵石/碎片/灵草/悟道印/培元丹）统一采用 floor(carry + h * rate) + 余数结转；
 * - 彻底杜绝 10~20 分钟碎片收菜吞材（-100%）与 1 分钟连点印钞（2.5×修为）。
 */
export function computeIdleDojoYield(
  hours: number,
  multiplier: number,
  opts?: {
    causalPrimary?: boolean;
    allowFragments?: boolean;
    allowSeals?: boolean;
    carryXiuwei?: number;
    carryGold?: number;
    carryStones?: number;
    carryFragments?: number;
    carryHerbs?: number;
    carryPillHours?: number;
    carrySealUnits?: number;
  },
): IdleDojoYield {
  const h = Math.max(0, Number.isFinite(hours) ? hours : 0);
  if (h < 1 / 60 - 1e-6) {
    return { xiuwei: 0, gold: 0, enhanceStones: 0, fragments: 0, herbs: 0, daoSeals: 0, expPills: 0 };
  }
  const allowFragments = opts?.allowFragments !== false;
  const allowSeals = opts?.allowSeals !== false;
  const rates = computeIdleDojoHourlyRates(multiplier, Boolean(opts?.causalPrimary));
  const xiuweiTotal = (opts?.carryXiuwei ?? 0) + h * rates.xiuwei;
  const goldTotal = (opts?.carryGold ?? 0) + h * rates.gold;
  const stoneTotal = (opts?.carryStones ?? 0) + h * rates.enhanceStones;
  const fragTotal = allowFragments ? (opts?.carryFragments ?? 0) + h * rates.fragments : 0;
  const herbTotal = (opts?.carryHerbs ?? 0) + h * rates.herbs;
  const sealTotal = allowSeals ? (opts?.carrySealUnits ?? 0) + h * sealRatePerHour(multiplier, Boolean(opts?.causalPrimary)) : 0;
  const pillHoursTotal = (opts?.carryPillHours ?? 0) + h;
  return {
    xiuwei: Math.max(0, Math.floor(xiuweiTotal + 1e-6)),
    gold: Math.max(0, Math.floor(goldTotal + 1e-6)),
    enhanceStones: Math.max(0, Math.floor(stoneTotal + 1e-6)),
    fragments: allowFragments ? Math.max(0, Math.floor(fragTotal + 1e-6)) : 0,
    herbs: Math.max(0, Math.floor(herbTotal + 1e-6)),
    daoSeals: allowSeals ? Math.max(0, Math.floor(sealTotal + 1e-6)) : 0,
    expPills: Math.max(0, Math.floor((pillHoursTotal + 1e-6) / DOJO_PILL_PERIOD_HOURS)),
  };
}

export interface IdleDojoView {
  tier: DojoRealmTier;
  nextTier?: DojoRealmTier;
  demonClears: number;
  daoHeartMultiplier: number;
  effectiveMultiplier: number;
  active: boolean;
  readyHours: number;
  /** 离线已蓄积分钟数（满 1 分钟即可一键收菜，适配上班碎片回流） */
  readyMinutes: number;
  /** 是否已有可领取的离线收益（满 1 分钟即为 true） */
  canCollect: boolean;
  capHours: number;
  nextMs: number;
  hourlyYield: IdleDojoYield;
  hourlyRates: IdleDojoHourlyRates;
  pendingYield: IdleDojoYield;
  quickLeft: number;
  quickLimit: number;
  quickYield: IdleDojoYield;
  recentAnecdotes: string[];
}

export function getIdleDojoView(player: PlayerState, now = Date.now()): IdleDojoView {
  const tier = getDojoRealmTier(player);
  const nextTier = DOJO_REALM_TIERS[tier.order + 1];
  const demonClears = normalizeKarmaState(player.karma).demonClears;
  const daoHeartMultiplier = daoHeartDojoMultiplier(player);
  // 综合倍率软上限 4.50×，防止晚期化神 0 体力日增过百级
  const effectiveMultiplier = Number(Math.min(4.5, tier.multiplier * daoHeartMultiplier).toFixed(2));
  const capHours = effectiveDojoCapHours(player);
  const job = normalizeGathering(player.gathering);
  const elapsed = job && now >= job.since ? now - job.since : 0;
  const cappedElapsedMs = Math.min(capHours * GATHER_HOUR, elapsed);
  const readyMinutes = job ? Math.floor(cappedElapsedMs / GATHER_MINUTE) : 0;
  const readyHours = Math.floor(readyMinutes / 60);
  const elapsedHours = readyMinutes / 60;
  const canCollect = Boolean(job && readyMinutes >= 1);
  const nextMs = !job || readyMinutes >= capHours * 60 ? 0 : GATHER_MINUTE - (elapsed % GATHER_MINUTE);

  const dojo = normalizeIdleDojo(player.idleDojo);
  const causalPrimary = isPrimaryDaoBranch(player, 'causal');
  const day = todayKey(now);
  const usedToday = dojo.quickDay === day ? (dojo.quickCount ?? 0) : 0;

  const prog = getGameProgression(player);
  const allowFragments = prog.features.gearForge;
  const allowSeals = prog.features.expeditionTalents;
  const rawRates = computeIdleDojoHourlyRates(effectiveMultiplier, causalPrimary);
  const quickLimit = effectiveQuickLimit(player);
  return {
    tier,
    nextTier,
    demonClears,
    daoHeartMultiplier,
    effectiveMultiplier,
    active: Boolean(job),
    readyHours,
    readyMinutes,
    canCollect,
    capHours,
    nextMs,
    hourlyYield: computeIdleDojoYield(1, effectiveMultiplier, { causalPrimary, allowFragments, allowSeals }),
    hourlyRates: {
      ...rawRates,
      fragments: allowFragments ? rawRates.fragments : 0,
      daoSeals: allowSeals ? rawRates.daoSeals : 0,
    },
    pendingYield: computeIdleDojoYield(elapsedHours, effectiveMultiplier, {
      causalPrimary,
      allowFragments,
      allowSeals,
      carryXiuwei: dojo.carryXiuwei ?? 0,
      carryGold: dojo.carryGold ?? 0,
      carryStones: dojo.carryStones ?? 0,
      carryFragments: dojo.carryFragments ?? 0,
      carryHerbs: dojo.carryHerbs ?? 0,
      carryPillHours: dojo.carryPillHours ?? 0,
      carrySealUnits: dojo.carrySealUnits ?? 0,
    }),
    quickLeft: Math.max(0, quickLimit - usedToday),
    quickLimit,
    quickYield: {
      ...computeIdleDojoYield(IDLE_DOJO_QUICK_HOURS, effectiveMultiplier, {
        causalPrimary,
        allowFragments,
        allowSeals,
      }),
      expPills: 1,
    },
    recentAnecdotes: dojo.recentAnecdotes ?? [],
  };
}

function applyDojoPayout(
  player: PlayerState,
  payout: IdleDojoYield,
  anecdoteSeed: number,
  extraMeta?: Partial<IdleDojoState>,
  nextGathering?: PlayerState['gathering'],
  overrideAnecdote?: string,
  settledHours = 0,
  pillTierCap?: number,
): { ok: boolean; state: PlayerState; message: string; anecdote: string } {
  const prog = getGameProgression(player);
  const allowFragments = prog.features.gearForge;
  const allowSeals = prog.features.expeditionTalents;
  const effectiveFragments = allowFragments ? payout.fragments : 0;
  const effectiveSeals = allowSeals ? payout.daoSeals : 0;
  const cult = getCultivationMetrics(player);
  const rawPillRank = Math.max(cult.maxTier, ascensionTierCount(player));
  const pillRank = pillTierCap != null ? Math.min(rawPillRank, pillTierCap) : rawPillRank;
  const pill = realmExpPillFor(pillRank, pillTierCap != null ? Math.min(cult.maxLevel, 600) : cult.maxLevel);
  const pillItemId = pill.id;
  const pillLabel = pill.label;
  const gains = [
    ...(payout.xiuwei > 0 ? [{ itemId: 'xiuwei', count: payout.xiuwei }] : []),
    ...(payout.gold > 0 ? [{ itemId: 'gold', count: payout.gold }] : []),
    ...(payout.enhanceStones > 0 ? [{ itemId: 'enhance_stone', count: payout.enhanceStones }] : []),
    ...(effectiveFragments > 0 ? [{ itemId: 'equipment_fragments', count: effectiveFragments }] : []),
    ...(payout.herbs > 0 ? [{ itemId: HERB_ID, count: payout.herbs }] : []),
    ...(payout.expPills > 0 ? [{ itemId: pillItemId, count: payout.expPills }] : []),
  ];
  const tx = transactItems(player, { gain: gains });
  if (!tx.ok) return { ok: false, state: player, message: tx.message, anecdote: '' };

  let next = tx.state;
  // 摸鱼道场按连续小时比例反哺主角道脉经验（带小数累积器，勤收/整收严格守恒且控制在 ~18~23 级/日）
  const heroNow = getProgress(next, 'hero');
  const prevDojoRaw = normalizeIdleDojo(next.idleDojo);
  const effHours = settledHours > 0 ? settledHours : Math.max(1, payout.expPills * 2);
  const rawExpFrac = (prevDojoRaw.carryBonusExpFrac ?? 0) + effHours * 0.0125;
  const stepExpNeed = expToNextLevel(heroNow.level, heroNow.breakthroughTier);
  const directDojoExp = Math.floor(stepExpNeed * rawExpFrac + 1e-6);
  const nextCarryExpFrac =
    stepExpNeed > 0 ? Number(Math.max(0, rawExpFrac - directDojoExp / stepExpNeed).toFixed(12)) : 0;
  let dojoLevelsGained = 0;
  let milestoneNote = '';
  if (directDojoExp > 0) {
    const leveled = grantCharacterExpAndLevel(next, 'hero', directDojoExp);
    const synced = checkOverLevelSecrets(syncRosterResonance(leveled.state));
    const ms = grantCrossedMilestones(next, synced);
    next = ms.state;
    milestoneNote = ms.note;
    dojoLevelsGained = leveled.levelsGained;
  }
  const totalSeals = effectiveSeals;
  if (totalSeals > 0) {
    const meta = normalizeExpeditionMeta(next.expeditionMeta);
    next = { ...next, expeditionMeta: { ...meta, seals: meta.seals + totalSeals } };
  }
  // 主修劫海魔修道：按连续小数累积器严格守恒聚劫（1m/10m/60m/720m 合计 12h 恒定 +12 劫气，告别粒度偏差）
  let nextCarryDemonHeat = prevDojoRaw.carryDemonHeat ?? 0;
  if (isPrimaryDaoBranch(player, 'demon')) {
    const prevK = normalizeKarmaState(next.karma);
    let heatGain = 0;
    if (settledHours > 0) {
      const heatTotal = nextCarryDemonHeat + settledHours * 1.0;
      heatGain = Math.floor(heatTotal + 1e-6);
      nextCarryDemonHeat = Number(Math.max(0, heatTotal - heatGain).toFixed(8));
    } else {
      heatGain = 8;
    }
    if (heatGain > 0) {
      next = { ...next, karma: { ...prevK, heat: Math.min(100, prevK.heat + heatGain) } };
    }
  }

  const isQiMonster = (player.roster?.hero?.breakthroughTier ?? 0) === 0 && (player.roster?.hero?.level ?? 1) >= 200;
  const anecdoteBase =
    overrideAnecdote ??
    (isQiMonster && Math.abs(anecdoteSeed) % 3 === 0
      ? '巡山金丹老祖路过茶水间，神念一扫竟没看透你这炼气老怪深浅，拱手称前辈。'
      : MOYU_ANECDOTES[Math.abs(anecdoteSeed) % MOYU_ANECDOTES.length]!);
  const parts = [
    `修为 +${payout.xiuwei}`,
    `灵石 +${payout.gold}`,
    ...(dojoLevelsGained > 0 ? [`全队连升 +${dojoLevelsGained} 级`] : directDojoExp > 0 ? [`全队经验 +${directDojoExp}`] : []),
    ...(payout.expPills > 0 ? [`${pillLabel} ×${payout.expPills}`] : []),
    ...(payout.enhanceStones > 0 ? [`淬灵石 +${payout.enhanceStones}`] : []),
    ...(effectiveFragments > 0 ? [`器胚碎片 +${effectiveFragments}`] : []),
    ...(totalSeals > 0 ? [`悟道印 +${totalSeals}`] : []),
  ];
  const anecdote = `${anecdoteBase}（${parts.join(' · ')}）`;

  const prevDojo = normalizeIdleDojo(next.idleDojo);
  const nextDojo: IdleDojoState = {
    ...prevDojo,
    carryBonusExpFrac: nextCarryExpFrac,
    carryDemonHeat: nextCarryDemonHeat,
    ...extraMeta,
    recentAnecdotes: [...(prevDojo.recentAnecdotes ?? []), anecdote].slice(-6),
  };

  next = {
    ...next,
    idleDojo: nextDojo,
    ...(nextGathering ? { gathering: nextGathering } : {}),
  };

  return {
    ok: true,
    state: next,
    message: milestoneNote ? `✦ 摸鱼收获：${parts.join(' · ')}；${milestoneNote}` : `✦ 摸鱼收获：${parts.join(' · ')}`,
    anecdote,
  };
}

/** 开启双界摸鱼台自动吐纳（若尚未开启，同时标记手动启脉以完成新手第 4 步） */
export function startIdleDojo(player: PlayerState, now = Date.now()): PlayerState {
  const prevDojo = normalizeIdleDojo(player.idleDojo);
  return {
    ...player,
    gathering: player.gathering ?? { since: now, hours: 0 },
    idleDojo: { ...prevDojo, manualStarted: true },
  };
}

/** 一键收取双界摸鱼台已积累的离线/挂机收益 */
export function collectIdleDojo(
  player: PlayerState,
  now = Date.now(),
): { ok: boolean; state: PlayerState; message: string } {
  if (player.battleSession) {
    return { ok: false, state: player, message: '请先结束当前战斗再收取挂机收益。' };
  }
  const job = normalizeGathering(player.gathering);
  if (!job) {
    const started = startIdleDojo(player, now);
    return { ok: true, state: started, message: '✦ 工位道场已开启自动吐纳，满 1 分钟即可随手收取！' };
  }
  const view = getIdleDojoView(player, now);
  if (!view.canCollect || view.readyMinutes <= 0) {
    return { ok: false, state: player, message: '灵气刚启蓄势（满 1 分钟即可随手收取），也可点「带薪摸鱼」立即结算 2 小时！' };
  }
  const capHours = effectiveDojoCapHours(player);
  const settledHours = view.readyMinutes / 60;
  const prevDojo = normalizeIdleDojo(player.idleDojo);
  const causalPrimary = isPrimaryDaoBranch(player, 'causal');
  const rates = computeIdleDojoHourlyRates(view.effectiveMultiplier, causalPrimary);
  const remCarry = (prev: number | undefined, rate: number, paid: number) =>
    Number(Math.max(0, (prev ?? 0) + settledHours * rate - paid).toFixed(12));
  const collectProg = getGameProgression(player);
  const allowCollectFrags = collectProg.features.gearForge;
  const allowCollectSeals = collectProg.features.expeditionTalents;
  const nextCarryXiuwei = remCarry(prevDojo.carryXiuwei, rates.xiuwei, view.pendingYield.xiuwei);
  const nextCarryGold = remCarry(prevDojo.carryGold, rates.gold, view.pendingYield.gold);
  const nextCarryStones = remCarry(prevDojo.carryStones, rates.enhanceStones, view.pendingYield.enhanceStones);
  const nextCarryFragments = allowCollectFrags ? remCarry(prevDojo.carryFragments, rates.fragments, view.pendingYield.fragments) : (prevDojo.carryFragments ?? 0);
  const nextCarryHerbs = remCarry(prevDojo.carryHerbs, rates.herbs, view.pendingYield.herbs);
  const nextPillHoursTotal = (prevDojo.carryPillHours ?? 0) + settledHours;
  const nextCarryPillHours = Number(Math.max(0, nextPillHoursTotal - view.pendingYield.expPills * DOJO_PILL_PERIOD_HOURS).toFixed(8));
  const nextSealTotal = (prevDojo.carrySealUnits ?? 0) + settledHours * sealRatePerHour(view.effectiveMultiplier, causalPrimary);
  const nextCarrySealUnits = allowCollectSeals ? Number(Math.max(0, nextSealTotal - view.pendingYield.daoSeals).toFixed(8)) : (prevDojo.carrySealUnits ?? 0);
  const totalGatherMinutes = (prevDojo.carryGatherMinutes ?? 0) + view.readyMinutes;
  const wholeHoursGained = Math.floor(totalGatherMinutes / 60);
  const nextCarryGatherMinutes = totalGatherMinutes % 60;
  const nextGathering = {
    ...job,
    since: view.readyMinutes >= capHours * 60 ? now : job.since + view.readyMinutes * GATHER_MINUTE,
    hours: job.hours + wholeHoursGained,
  };
  const res = applyDojoPayout(
    player,
    view.pendingYield,
    player.seed + job.hours + view.readyMinutes,
    {
      carryXiuwei: nextCarryXiuwei,
      carryGold: nextCarryGold,
      carryStones: nextCarryStones,
      carryFragments: nextCarryFragments,
      carryHerbs: nextCarryHerbs,
      carryPillHours: nextCarryPillHours,
      carrySealUnits: nextCarrySealUnits,
      carryGatherMinutes: nextCarryGatherMinutes,
    },
    nextGathering,
    undefined,
    settledHours,
  );
  const nudged = res.ok ? nudgeParallelAxes(res.state, { grit: 5, officeGrind: -3 }) : res.state;
  return { ok: res.ok, state: nudged, message: res.message };
}

/** 0 体力「带薪小憩」（每日 3 次，立刻按当前工位道场倍率结算 2 小时收益 + 摸鱼奇闻） */
export function quickIdleDojo(
  player: PlayerState,
  now = Date.now(),
): { ok: boolean; state: PlayerState; message: string } {
  if (player.battleSession) {
    return { ok: false, state: player, message: '战斗中无法小憩。' };
  }
  const day = todayKey(now);
  const dojo = normalizeIdleDojo(player.idleDojo);
  const quickLimit = effectiveQuickLimit(player);
  const used = dojo.quickDay === day ? (dojo.quickCount ?? 0) : 0;
  if (used >= quickLimit) {
    return { ok: false, state: player, message: `今日 ${quickLimit} 次「带薪摸鱼」已用完，明日零点刷新。` };
  }
  const ensured = player.gathering ? player : startIdleDojo(player, now);
  const view = getIdleDojoView(ensured, now);
  const res = applyDojoPayout(
    ensured,
    view.quickYield,
    ensured.seed + used * 17 + Math.floor(now / 60000),
    { quickDay: day, quickCount: used + 1 },
    undefined,
    undefined,
    0,
    4,
  );
  const nudged = res.ok ? nudgeParallelAxes(res.state, { grit: 5, officeGrind: -3 }) : res.state;
  return { ok: res.ok, state: nudged, message: res.message };
}

function scaleDojoYield(base: IdleDojoYield, factor: number): IdleDojoYield {
  return {
    xiuwei: Math.max(1, Math.round(base.xiuwei * factor)),
    gold: Math.max(1, Math.round(base.gold * factor)),
    enhanceStones: Math.round(base.enhanceStones * factor),
    fragments: Math.round(base.fragments * factor),
    herbs: 0,
    daoSeals: Math.max(0, Math.round(base.daoSeals * factor)),
    expPills: Math.min(3, Math.max(1, Math.round(Math.max(1, base.expPills) * factor))),
  };
}

/**
 * 带薪摸鱼赌局（Push-Your-Luck）：
 * - 0 → 1 轮：消耗 1 次今日带薪小憩，稳锁 ×1.0 收益（可立刻见好就收，也可继续加码！）
 * - 1 → 2 轮（开会神游）：收益跃升至 ×1.8 + 额外悟道印，但天机劫气 +20
 * - 2 → 3 轮（带薪渡劫·极危）：直接结算！65% 大胜收 ×3.0 + 随机天材地宝；35% 触发「突发需求评审会」（保底拿 ×1.0 + 劫气 +30！）
 */
function nudgeParallelAxes(
  player: PlayerState,
  delta: { grit?: number; officeGrind?: number },
): PlayerState {
  const prevNar = player.narrative ?? { phase: 'mainline' as const };
  const prevAxes = prevNar.parallelWorldAxes ?? { grit: 28, officeGrind: 52, backup: 20, resonance: 20 };
  const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  return {
    ...player,
    narrative: {
      ...prevNar,
      parallelWorldAxes: {
        ...prevAxes,
        grit: clamp(prevAxes.grit + (delta.grit ?? 0)),
        officeGrind: clamp(prevAxes.officeGrind + (delta.officeGrind ?? 0)),
      },
    },
  };
}

export function pushMoyuGamble(
  player: PlayerState,
  now = Date.now(),
): { ok: boolean; state: PlayerState; message: string; bust?: boolean; climax?: boolean; streakAfter?: number } {
  if (player.battleSession) return { ok: false, state: player, message: '战斗中无法摸鱼。' };
  // 筑基境 / 破劫一重前（且未择魔修道），不走加劫赌局，稳妥执行一次安全带薪摸鱼
  if (!canUseMoyuGamble(player)) {
    return quickIdleDojo(player, now);
  }
  const day = todayKey(now);
  const dojo = normalizeIdleDojo(player.idleDojo);
  const streak = dojo.gambleStreak ?? 0;

  const upgraded = hasUpgradedMoyuGamble(player);
  const r2Mult = upgraded ? 2.0 : 1.8;
  const r3Mult = upgraded ? 3.5 : 3.0;
  const quickLimit = effectiveQuickLimit(player);

  if (streak === 0) {
    const used = dojo.quickDay === day ? (dojo.quickCount ?? 0) : 0;
    if (used >= quickLimit) {
      return { ok: false, state: player, message: `今日 ${quickLimit} 次「带薪摸鱼」已用完，明日零点刷新。` };
    }
    const ensured = player.gathering ? player : startIdleDojo(player, now);
    const nextDojo: IdleDojoState = { ...dojo, quickDay: day, quickCount: used + 1, gambleStreak: 1 };
    return {
      ok: true,
      streakAfter: 1,
      state: { ...ensured, idleDojo: nextDojo },
      message: `✦ 第 1 轮【稳健摸鱼】已蓄势（×1.0）！可直接收手降压，或加码「再摸一轮」搏 ×${r2Mult.toFixed(1)}（15% 临时加会风险）！`,
    };
  }

  const gambleProg = getGameProgression(player);
  const karmaOpen = gambleProg.features.karmaTribulation;
  const sealsOpen = gambleProg.features.expeditionTalents;

  if (streak === 1) {
    const rng2 = createRng((player.seed * 6131 + Math.floor(now / 1000) + 17) >>> 0);
    const minorAmbush = rng2.next() < 0.15;
    if (minorAmbush) {
      const view = getIdleDojoView(player, now);
      const prevK = normalizeKarmaState(player.karma);
      const minorYield = scaleDojoYield(view.quickYield, 0.85);
      const baseMinor = karmaOpen
        ? { ...player, karma: { ...prevK, heat: Math.min(100, prevK.heat + 15) } }
        : player;
      const res = applyDojoPayout(
        nudgeParallelAxes(baseMinor, { officeGrind: 10 }),
        minorYield,
        player.seed + 53,
        { gambleStreak: 0 },
        undefined,
        '临时被拉进 15 分钟快对群，匆忙收起心神保住大部分摸鱼灵气。',
        0,
        4,
      );
      return {
        ok: true,
        bust: true,
        streakAfter: 0,
        state: res.state,
        message: `⚡ 【临时对齐快会】打断神游！${karmaOpen ? '劫气 +15，' : ''}仓促收下 ×0.85 收益（${res.message}）`,
      };
    }
    const prevK = normalizeKarmaState(player.karma);
    const nextDojo: IdleDojoState = { ...dojo, gambleStreak: 2 };
    const nextBase = karmaOpen
      ? { ...player, karma: { ...prevK, heat: Math.min(100, prevK.heat + 20) }, idleDojo: nextDojo }
      : { ...player, idleDojo: nextDojo };
    const nudged = nudgeParallelAxes(nextBase, { officeGrind: 8 });
    return {
      ok: true,
      streakAfter: 2,
      state: nudged,
      message: `✦ 第 2 轮【开会神游】加码成功（×${r2Mult.toFixed(1)}${karmaOpen ? ' · 劫气 +20' : ''}）！可立刻见好就收，或孤注一掷搏 ×${r3Mult.toFixed(1)} 终局大奖 + 额外暴击私房赏！`,
    };
  }

  // streak === 2 → 第 3 轮极限收口（不再承诺奇珍，改为额外灵石 + 淬灵石暴击赏；筑基后附赠悟道印）
  const view = getIdleDojoView(player, now);
  const rng = createRng((player.seed * 7919 + Math.floor(now / 1000)) >>> 0);
  const ambushed = rng.next() < 0.35;
  if (ambushed) {
    const prevK = normalizeKarmaState(player.karma);
    const bustYield = scaleDojoYield(view.quickYield, 0.45);
    const baseBust = karmaOpen
      ? { ...player, karma: { ...prevK, heat: Math.min(100, prevK.heat + 30) } }
      : player;
    const res = applyDojoPayout(
      nudgeParallelAxes(baseBust, { officeGrind: 14 }),
      bustYield,
      player.seed + 91,
      { gambleStreak: 0 },
      undefined,
      '会议室门猛然推开，老板点名同步排期——仓皇收功，班味瞬间飙升。',
      0,
      4,
    );
    return {
      ok: true,
      bust: true,
      streakAfter: 0,
      state: res.state,
      message: `⚡ 【突发需求评审会】惊动会议心魔！${karmaOpen ? '劫气 +30、' : ''}班味飙升，狼狈跌回 ×0.45 残存收益（${res.message}）`,
    };
  }

  const grandYield = scaleDojoYield(view.quickYield, r3Mult);
  // V26 A2：带薪摸鱼三连大成不再抢占高难天材地宝，改为额外灵石 + 淬灵石暴击赏（筑基起附加悟道印）
  const firstGrandToday = dojo.gambleTreasureDay !== day;
  const bonusGold = firstGrandToday ? 140 : 80;
  const bonusStones = firstGrandToday ? 3 : 2;
  const bonusSeals = sealsOpen ? (firstGrandToday ? 8 : 4) : 0;
  grandYield.gold += bonusGold;
  grandYield.enhanceStones += bonusStones;
  if (sealsOpen) grandYield.daoSeals += bonusSeals;
  const res = applyDojoPayout(
    nudgeParallelAxes(player, { grit: 10 }),
    grandYield,
    player.seed + 777,
    { gambleStreak: 0, ...(firstGrandToday ? { gambleTreasureDay: day } : {}) },
    undefined,
    '在连轴会议间隙神游太虚三周天，竟无人察觉，反手攒下一笔双界暴击私房！',
    0,
    4,
  );
  const sealBonusStr = bonusSeals > 0 ? ` · 悟道印+${bonusSeals}` : '';
  return {
    ok: true,
    climax: true,
    streakAfter: 0,
    state: res.state,
    message: firstGrandToday
      ? `✦ 【带薪渡劫大成 ×${r3Mult.toFixed(1)}！】神游三周天额外斩获 灵石+${bonusGold} · 淬灵石+${bonusStones}${sealBonusStr}！${res.message}`
      : `✦ 【带薪渡劫大成 ×${r3Mult.toFixed(1)}！】稳拿额外 灵石+${bonusGold} · 淬灵石+${bonusStones}${sealBonusStr}！${res.message}`,
  };
}

export function cashOutMoyuGamble(
  player: PlayerState,
  now = Date.now(),
): { ok: boolean; state: PlayerState; message: string } {
  if (player.battleSession?.phase === 'running') {
    return { ok: false, state: player, message: '战斗中无法结算摸鱼收益。' };
  }
  const dojo = normalizeIdleDojo(player.idleDojo);
  const streak = dojo.gambleStreak ?? 0;
  if (streak === 0) return { ok: false, state: player, message: '当前未在摸鱼连押中。' };
  const prog = getGameProgression(player);
  const karmaOpen = prog.features.karmaTribulation;
  const sealsOpen = prog.features.expeditionTalents;
  const view = getIdleDojoView(player, now);
  const mult = streak === 2 ? (hasUpgradedMoyuGamble(player) ? 2.0 : 1.8) : 1.0;
  let basePlayer = nudgeParallelAxes(player, { grit: streak === 1 ? 6 : 4, officeGrind: streak === 1 ? -6 : 0 });
  if (streak === 1 && karmaOpen) {
    const prevK = normalizeKarmaState(basePlayer.karma);
    basePlayer = { ...basePlayer, karma: { ...prevK, heat: Math.max(0, prevK.heat - 10) } };
  }
  const scaled = scaleDojoYield(view.quickYield, mult);
  if (streak === 2 && sealsOpen) scaled.daoSeals += 2;
  const res = applyDojoPayout(basePlayer, scaled, player.seed + streak * 31, { gambleStreak: 0 }, undefined, undefined, 0, 4);
  const demonPrimary = isPrimaryDaoBranch(player, 'demon');
  const tailNote =
    streak === 1
      ? karmaOpen
        ? demonPrimary
          ? ' · 净劫气 -2（魔修聚劫）'
          : ' · 劫气 -10'
        : ''
      : sealsOpen
        ? ' · 额外悟道印 +2'
        : '';
  return {
    ok: res.ok,
    state: res.state,
    message: `✦ 见好就收（×${mult.toFixed(1)}）！${res.message}${tailNote}`,
  };
}

/** 隐秘①：老板键伪装 RFC 文档停留 ≥20 秒切回，蓄出【暗度陈仓】隐匿增幅 */
export function recordBossKeyStealth(
  player: PlayerState,
  elapsedSec: number,
): { state: PlayerState; triggered: boolean; message?: string } {
  const sec = Math.max(0, Math.floor(elapsedSec));
  if (sec < 20) return { state: player, triggered: false };
  const open = preserveLegacyDaoOpen(player);
  let next: PlayerState = {
    ...player,
    daoOpen: {
      ...open,
      bossKeyStealthSec: (open.bossKeyStealthSec ?? 0) + sec,
      bossKeyBuffReady: true,
    },
  };
  const disc = grantSecretDiscovery(next, 'secret_boss_key_stealth');
  next = nudgeParallelAxes(disc.state, { grit: 6, officeGrind: -4 });
  return {
    state: next,
    triggered: true,
    message: `✦ 【暗度陈仓 ${sec} 秒】下场首战全队获 16% 隐匿护盾与 +12 灵气！`,
  };
}

/** 隐秘①：老板键假文档 API 表格里的隐蔽静默热区（每日上限 3 次，零无限刷漏洞！） */
export function performBossKeySilentAction(
  player: PlayerState,
  action: 'cultivate' | 'pacify' | 'seal',
  now = Date.now(),
): { ok: boolean; state: PlayerState; statusText: string } {
  const day = todayKey(now);
  const dojo = normalizeIdleDojo(player.idleDojo);
  const used = dojo.stealthDay === day ? (dojo.stealthTapsToday ?? 0) : 0;
  if (used >= 3) {
    return { ok: false, state: player, statusText: '200 OK (rate-limited · 3/3 cached)' };
  }
  let next: PlayerState = {
    ...player,
    idleDojo: { ...dojo, stealthDay: day, stealthTapsToday: used + 1 },
  };
  let tag = '';
  if (action === 'cultivate') {
    const tx = transactItems(next, { gain: [{ itemId: 'xiuwei', count: 14 }] });
    if (tx.ok) next = tx.state;
    tag = '200 OK · synced +14 xw';
  } else if (action === 'pacify') {
    const prevK = normalizeKarmaState(next.karma);
    next = { ...next, karma: { ...prevK, heat: Math.max(0, prevK.heat - 15) } };
    tag = '200 OK · checkpoint synced';
  } else {
    const meta = normalizeExpeditionMeta(next.expeditionMeta);
    next = { ...next, expeditionMeta: { ...meta, seals: meta.seals + 2 } };
    tag = '200 OK · bus +2 seals';
  }
  const open = preserveLegacyDaoOpen(next);
  const totalTaps = (open.bossKeySilentTaps ?? 0) + 1;
  next = { ...next, daoOpen: { ...open, bossKeySilentTaps: totalTaps } };
  if (totalTaps >= 3) {
    next = grantSecretDiscovery(next, 'secret_boss_key_stealth', { bonusSeals: 8 }).state;
  }
  return { ok: true, state: next, statusText: `${tag} (${used + 1}/3)` };
}
