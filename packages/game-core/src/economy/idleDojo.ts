import { transactItems } from '../items/ledger.js';
import { expToNextLevel, getProgress, grantCharacterExpAndLevel, syncRosterResonance } from '../character/growth.js';
import { grantCrossedMilestones } from '../character/milestones.js';
import { realmExpPillFor } from '../reward/expPills.js';
import { GATHER_CAP, GATHER_HOUR, HERB_ID, normalizeGathering } from '../reward/gathering.js';
import { ascensionTierCount, normalizeExpeditionMeta } from '../expedition/realms.js';
import { daoHeartDojoMultiplier, normalizeKarmaState } from '../expedition/karmaTribulation.js';
import { checkOverLevelSecrets, grantSecretDiscovery, hasDaoBranch, isPrimaryDaoBranch, normalizeDaoOpen } from '../chapter/daoOpen.js';
import { getCultivationMetrics } from '../chapter/progressiveDisclosure.js';
import { grantHeavenlyTreasure, rollHeavenlyTreasure } from '../equipment/natalArtifact.js';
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
}

export interface DojoRealmTier {
  order: number;
  title: string;
  workstation: string;
  multiplier: number;
}

export const DOJO_REALM_TIERS: readonly DojoRealmTier[] = [
  { order: 0, title: '格子间 · 凡躯', workstation: '工位微末初觉灵气', multiplier: 1.0 },
  { order: 1, title: '工位 · 炼气道场', workstation: '准点合盖，吐纳初成', multiplier: 1.15 },
  { order: 2, title: '茶水间 · 筑基道场', workstation: '一盏清茶，看破杂务', multiplier: 1.32 },
  { order: 3, title: '会议室 · 结丹道场', workstation: '神游会海，暗结金丹', multiplier: 1.52 },
  { order: 4, title: '摸鱼 · 金丹道场', workstation: '键盘声起，灵石自来', multiplier: 1.75 },
  { order: 5, title: '带薪 · 元婴道场', workstation: '身在工位，婴游山海', multiplier: 2.0 },
  { order: 6, title: '神游 · 化神道场', workstation: '一目十行，神念御剑', multiplier: 2.3 },
  { order: 7, title: '踏罡 · 炼虚道场', workstation: '日程如棋，进退自如', multiplier: 2.65 },
  { order: 8, title: '归元 · 合体道场', workstation: '尘世修行，身心归一', multiplier: 3.05 },
  { order: 9, title: '问道 · 大乘道场', workstation: '喧嚣城中，独辟洞天', multiplier: 3.5 },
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
      ? Math.min(IDLE_DOJO_QUICK_LIMIT, raw.quickCount)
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
  return {
    quickDay,
    quickCount,
    recentAnecdotes,
    ...(gambleStreak ? { gambleStreak } : {}),
    ...(gambleTreasureDay ? { gambleTreasureDay } : {}),
    ...(stealthDay ? { stealthDay, stealthTapsToday } : {}),
  };
}

/** 辟谷境（tier >= 3）、压境 Lv.320 或破劫三重起，摸鱼道场离线蓄满上限由 12h 跃升至 24h */
export function effectiveDojoCapHours(player: PlayerState): number {
  const cult = getCultivationMetrics(player);
  return cult.maxTier >= 3 || cult.maxLevel >= 320 || ascensionTierCount(player) >= 3 ? 24 : GATHER_CAP;
}

/** 筑基境（tier >= 1）、压境 Lv.100、破劫一重或已择魔修道后，解锁带薪摸鱼连押加码赌局 */
export function canUseMoyuGamble(player: PlayerState): boolean {
  const cult = getCultivationMetrics(player);
  return cult.maxTier >= 1 || cult.maxLevel >= 100 || ascensionTierCount(player) >= 1 || hasDaoBranch(player, 'demon');
}

/** V22.1 G4：摸鱼台倍率与大境界/压境等级双轨取高，避免纯修/压境玩家产率卡死 ×1.0 */
export function realmDojoOrder(player: PlayerState): number {
  const cult = getCultivationMetrics(player);
  const t = cult.maxTier;
  const lv = cult.maxLevel;
  if (t >= 10 || lv >= 2140) return 10;
  if (t >= 9 || lv >= 1760) return 9;
  if (t >= 8 || lv >= 1420) return 8;
  if (t >= 7 || lv >= 1120) return 7;
  if (t >= 6 || lv >= 860) return 6;
  if (t >= 5 || lv >= 640) return 5;
  if (t >= 4 || lv >= 460) return 4;
  if (t >= 3 || lv >= 320) return 3;
  if (t >= 2 || lv >= 200) return 2;
  if (t >= 1 || lv >= 100) return 1;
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

export function computeIdleDojoYield(hours: number, multiplier: number): IdleDojoYield {
  const h = Math.max(0, Math.floor(hours));
  if (h <= 0) {
    return { xiuwei: 0, gold: 0, enhanceStones: 0, fragments: 0, herbs: 0, daoSeals: 0, expPills: 0 };
  }
  return {
    xiuwei: Math.max(1, Math.round(h * 18 * multiplier)),
    gold: Math.max(1, Math.round(h * 26 * multiplier)),
    enhanceStones: Math.max(0, Math.round(h * 0.85 * multiplier)),
    fragments: Math.max(0, Math.round(h * 0.65 * multiplier)),
    herbs: Math.max(0, Math.round(h * 1.1)),
    daoSeals: Math.floor(h / 2) + (multiplier >= 2 ? Math.floor(h / 4) : 0),
    expPills: Math.max(1, Math.min(5, Math.round(h * 0.15 * Math.min(1.5, multiplier)))),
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
  capHours: number;
  nextMs: number;
  hourlyYield: IdleDojoYield;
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
  const effectiveMultiplier = Number((tier.multiplier * daoHeartMultiplier).toFixed(2));
  const capHours = effectiveDojoCapHours(player);
  const job = normalizeGathering(player.gathering);
  const elapsed = job && now >= job.since ? now - job.since : 0;
  const readyHours = job ? Math.min(capHours, Math.floor(elapsed / GATHER_HOUR)) : 0;
  const nextMs = !job || readyHours >= capHours ? 0 : GATHER_HOUR - (elapsed % GATHER_HOUR);

  const dojo = normalizeIdleDojo(player.idleDojo);
  const day = todayKey(now);
  const usedToday = dojo.quickDay === day ? (dojo.quickCount ?? 0) : 0;

  return {
    tier,
    nextTier,
    demonClears,
    daoHeartMultiplier,
    effectiveMultiplier,
    active: Boolean(job),
    readyHours,
    capHours,
    nextMs,
    hourlyYield: computeIdleDojoYield(1, effectiveMultiplier),
    pendingYield: computeIdleDojoYield(readyHours, effectiveMultiplier),
    quickLeft: Math.max(0, IDLE_DOJO_QUICK_LIMIT - usedToday),
    quickLimit: IDLE_DOJO_QUICK_LIMIT,
    quickYield: computeIdleDojoYield(IDLE_DOJO_QUICK_HOURS, effectiveMultiplier),
    recentAnecdotes: dojo.recentAnecdotes ?? [],
  };
}

function applyDojoPayout(
  player: PlayerState,
  payout: IdleDojoYield,
  anecdoteSeed: number,
  extraMeta?: Partial<IdleDojoState>,
  nextGathering?: PlayerState['gathering'],
): { ok: boolean; state: PlayerState; message: string; anecdote: string } {
  const cult = getCultivationMetrics(player);
  const pillRank = Math.max(cult.maxTier, ascensionTierCount(player));
  const pill = realmExpPillFor(pillRank, cult.maxLevel);
  const pillItemId = pill.id;
  const pillLabel = pill.label;
  const gains = [
    ...(payout.xiuwei > 0 ? [{ itemId: 'xiuwei', count: payout.xiuwei }] : []),
    ...(payout.gold > 0 ? [{ itemId: 'gold', count: payout.gold }] : []),
    ...(payout.enhanceStones > 0 ? [{ itemId: 'enhance_stone', count: payout.enhanceStones }] : []),
    ...(payout.fragments > 0 ? [{ itemId: 'equipment_fragments', count: payout.fragments }] : []),
    ...(payout.herbs > 0 ? [{ itemId: HERB_ID, count: payout.herbs }] : []),
    ...(payout.expPills > 0 ? [{ itemId: pillItemId, count: payout.expPills }] : []),
  ];
  const tx = transactItems(player, { gain: gains });
  if (!tx.ok) return { ok: false, state: player, message: tx.message, anecdote: '' };

  let next = tx.state;
  // 摸鱼道场温和反哺主角道脉经验（不与培元丹重复倍增：24时辰离线连丹合共 ~12~18 级，彻底杜绝日涨300级）
  const heroNow = getProgress(next, 'hero');
  const directDojoExp = payout.expPills > 0
    ? Math.max(30, Math.round(expToNextLevel(heroNow.level, heroNow.breakthroughTier) * Math.min(2, payout.expPills * 0.3)))
    : 0;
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
  const extraCausalSeal = isPrimaryDaoBranch(player, 'causal') ? 1 : 0;
  const totalSeals = payout.daoSeals + extraCausalSeal;
  if (totalSeals > 0) {
    const meta = normalizeExpeditionMeta(next.expeditionMeta);
    next = { ...next, expeditionMeta: { ...meta, seals: meta.seals + totalSeals } };
  }
  // 主修劫海魔修道：每次收菜暗聚 +8 天机劫气（上班摸鱼攒劫，下班直接斩心魔！）
  if (isPrimaryDaoBranch(player, 'demon')) {
    const prevK = normalizeKarmaState(next.karma);
    next = { ...next, karma: { ...prevK, heat: Math.min(100, prevK.heat + 8) } };
  }

  const isQiMonster = (player.roster?.hero?.breakthroughTier ?? 0) === 0 && (player.roster?.hero?.level ?? 1) >= 200;
  const anecdoteBase =
    isQiMonster && Math.abs(anecdoteSeed) % 3 === 0
      ? '巡山金丹老祖路过茶水间，神念一扫竟没看透你这炼气老怪深浅，拱手称前辈。'
      : MOYU_ANECDOTES[Math.abs(anecdoteSeed) % MOYU_ANECDOTES.length]!;
  const parts = [
    `修为 +${payout.xiuwei}`,
    `灵石 +${payout.gold}`,
    ...(dojoLevelsGained > 0 ? [`道脉连升 +${dojoLevelsGained} 级`] : directDojoExp > 0 ? [`道脉经验 +${directDojoExp}`] : []),
    ...(payout.expPills > 0 ? [`${pillLabel} ×${payout.expPills}`] : []),
    ...(payout.enhanceStones > 0 ? [`淬灵石 +${payout.enhanceStones}`] : []),
    ...(payout.fragments > 0 ? [`碎片 +${payout.fragments}`] : []),
    ...(totalSeals > 0 ? [`悟道印 +${totalSeals}`] : []),
  ];
  const anecdote = `${anecdoteBase}（${parts.join(' · ')}）`;

  const prevDojo = normalizeIdleDojo(next.idleDojo);
  const nextDojo: IdleDojoState = {
    ...prevDojo,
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

/** 开启双界摸鱼台自动吐纳（若尚未开启） */
export function startIdleDojo(player: PlayerState, now = Date.now()): PlayerState {
  if (player.gathering) return player;
  return { ...player, gathering: { since: now, hours: 0 } };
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
    return { ok: true, state: started, message: '✦ 工位道场已开启自动吐纳，每满 1 小时可随时来收！' };
  }
  const view = getIdleDojoView(player, now);
  if (view.readyHours <= 0) {
    return { ok: false, state: player, message: '灵气尚在聚敛中，可点「带薪小憩」立即结算 2 小时收益。' };
  }
  const capHours = effectiveDojoCapHours(player);
  const nextGathering = {
    ...job,
    since: view.readyHours >= capHours ? now : job.since + view.readyHours * GATHER_HOUR,
    hours: job.hours + view.readyHours,
  };
  const res = applyDojoPayout(player, view.pendingYield, player.seed + job.hours + view.readyHours, undefined, nextGathering);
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
  const used = dojo.quickDay === day ? (dojo.quickCount ?? 0) : 0;
  if (used >= IDLE_DOJO_QUICK_LIMIT) {
    return { ok: false, state: player, message: '今日 3 次「带薪小憩」已用完，明日零点刷新。' };
  }
  const ensured = player.gathering ? player : startIdleDojo(player, now);
  const view = getIdleDojoView(ensured, now);
  const res = applyDojoPayout(
    ensured,
    view.quickYield,
    ensured.seed + used * 17 + Math.floor(now / 60000),
    { quickDay: day, quickCount: used + 1 },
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
    herbs: Math.round(base.herbs * factor),
    daoSeals: Math.max(0, Math.round(base.daoSeals * factor)),
    expPills: Math.max(1, Math.round(base.expPills * factor)),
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
): { ok: boolean; state: PlayerState; message: string; bust?: boolean } {
  if (player.battleSession) return { ok: false, state: player, message: '战斗中无法摸鱼。' };
  // 筑基境 / 破劫一重前（且未择魔修道），不走加劫赌局，稳妥执行一次安全带薪小憩（无+20劫术语泄露与零风险白嫖漏洞）
  if (!canUseMoyuGamble(player)) {
    return quickIdleDojo(player, now);
  }
  const day = todayKey(now);
  const dojo = normalizeIdleDojo(player.idleDojo);
  const streak = dojo.gambleStreak ?? 0;

  if (streak === 0) {
    const used = dojo.quickDay === day ? (dojo.quickCount ?? 0) : 0;
    if (used >= IDLE_DOJO_QUICK_LIMIT) {
      return { ok: false, state: player, message: '今日 3 次「带薪小憩」已用完，明日零点刷新。' };
    }
    const ensured = player.gathering ? player : startIdleDojo(player, now);
    const nextDojo: IdleDojoState = { ...dojo, quickDay: day, quickCount: used + 1, gambleStreak: 1 };
    return {
      ok: true,
      state: { ...ensured, idleDojo: nextDojo },
      message: '✦ 第 1 轮【稳健摸鱼】已蓄势（×1.0）！可直接收手降压，或加码「再摸一轮」搏 ×1.8！',
    };
  }

  if (streak === 1) {
    const prevK = normalizeKarmaState(player.karma);
    const nextK = { ...prevK, heat: Math.min(100, prevK.heat + 20) };
    const nextDojo: IdleDojoState = { ...dojo, gambleStreak: 2 };
    const nudged = nudgeParallelAxes({ ...player, karma: nextK, idleDojo: nextDojo }, { officeGrind: 8 });
    return {
      ok: true,
      state: nudged,
      message: '✦ 第 2 轮【开会神游】加码成功（×1.8 · 劫气 +20）！可立刻见好就收，或孤注一掷搏 ×3.0 + 奇珍！',
    };
  }

  // streak === 2 → 第 3 轮极限收口（奇珍每日限 1 次，超限改赠额外悟道印 +4）
  const view = getIdleDojoView(player, now);
  const rng = createRng((player.seed * 7919 + Math.floor(now / 1000)) >>> 0);
  const ambushed = rng.next() < 0.35;
  if (ambushed) {
    const prevK = normalizeKarmaState(player.karma);
    const bustYield = scaleDojoYield(view.quickYield, 0.45);
    const res = applyDojoPayout(
      nudgeParallelAxes(
        { ...player, karma: { ...prevK, heat: Math.min(100, prevK.heat + 30) } },
        { officeGrind: 14 },
      ),
      bustYield,
      player.seed + 91,
      { gambleStreak: 0 },
    );
    return {
      ok: true,
      bust: true,
      state: res.state,
      message: `⚡ 【突发需求评审会】惊动会议心魔！劫气 +30、班味飙升，狼狈跌回 ×0.45 残存收益（${res.message}）`,
    };
  }

  const grandYield = scaleDojoYield(view.quickYield, 3);
  const canWinTreasureToday = dojo.gambleTreasureDay !== day;
  if (!canWinTreasureToday) {
    grandYield.daoSeals += 4;
  }
  const res = applyDojoPayout(
    nudgeParallelAxes(player, { grit: 10 }),
    grandYield,
    player.seed + 777,
    { gambleStreak: 0, ...(canWinTreasureToday ? { gambleTreasureDay: day } : {}) },
  );
  if (canWinTreasureToday) {
    const treasure = rollHeavenlyTreasure(rng, (player.chapterCleared ?? 0) >= 2);
    const withTreasure = grantHeavenlyTreasure(res.state, treasure.id, 1);
    return {
      ok: true,
      state: withTreasure,
      message: `✦ 【带薪渡劫大成 ×3.0！】神游天外顺手牵回天材地宝【${treasure.name}】！${res.message}`,
    };
  }
  return {
    ok: true,
    state: res.state,
    message: `✦ 【带薪渡劫大成 ×3.0！】今日奇珍已入匣，转赠额外悟道印 +4！${res.message}`,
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
  const view = getIdleDojoView(player, now);
  const mult = streak === 2 ? 1.8 : 1.0;
  let basePlayer = nudgeParallelAxes(player, { grit: streak === 1 ? 6 : 4, officeGrind: streak === 1 ? -6 : 0 });
  if (streak === 1) {
    const prevK = normalizeKarmaState(basePlayer.karma);
    basePlayer = { ...basePlayer, karma: { ...prevK, heat: Math.max(0, prevK.heat - 10) } };
  }
  const scaled = scaleDojoYield(view.quickYield, mult);
  if (streak === 2) scaled.daoSeals += 2;
  const res = applyDojoPayout(basePlayer, scaled, player.seed + streak * 31, { gambleStreak: 0 });
  const demonPrimary = isPrimaryDaoBranch(player, 'demon');
  return {
    ok: res.ok,
    state: res.state,
    message: `✦ 见好就收（×${mult.toFixed(1)}）！${res.message}${streak === 1 ? (demonPrimary ? ' · 净劫气 -2（魔修聚劫）' : ' · 劫气 -10') : ' · 额外悟道印 +2'}`,
  };
}

/** 隐秘①：老板键伪装 RFC 文档停留 ≥20 秒切回，蓄出【暗度陈仓】隐匿增幅 */
export function recordBossKeyStealth(
  player: PlayerState,
  elapsedSec: number,
): { state: PlayerState; triggered: boolean; message?: string } {
  const sec = Math.max(0, Math.floor(elapsedSec));
  if (sec < 20) return { state: player, triggered: false };
  const open = normalizeDaoOpen(player.daoOpen);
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
    tag = '200 OK · checkpoint -15 heat';
  } else {
    const meta = normalizeExpeditionMeta(next.expeditionMeta);
    next = { ...next, expeditionMeta: { ...meta, seals: meta.seals + 2 } };
    tag = '200 OK · bus +2 seals';
  }
  const open = normalizeDaoOpen(next.daoOpen);
  const totalTaps = (open.bossKeySilentTaps ?? 0) + 1;
  next = { ...next, daoOpen: { ...open, bossKeySilentTaps: totalTaps } };
  if (totalTaps >= 3) {
    next = grantSecretDiscovery(next, 'secret_boss_key_stealth', { bonusSeals: 8 }).state;
  }
  return { ok: true, state: next, statusText: `${tag} (${used + 1}/3)` };
}
