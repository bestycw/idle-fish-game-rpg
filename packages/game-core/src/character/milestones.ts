import { transactItems, type ItemStack } from '../items/ledger.js';
import { grantDaoSeals } from '../economy/resourceSpine.js';
import { breakthroughLabel, maxRealmTier } from './realmLadder.js';
import type { PlayerState } from '../shared/types.js';

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * V22.1 G5：百级里程碑 & 首次破境天道礼赏（严格遵守横向资源控通胀纪律）
 * - 首次破入筑基~大罗各境（tier 1..16）：赠 命缘币(80~150) + 悟道印(15~30) + 对应品阶培元丹 ×3
 * - 每跨 1 个整百级（Lv.100 / 200 / 300 …）：赠 命缘币 +50 + 悟道印 +10 + 灵石 +200 + 淬灵石 +4
 * - 严守一次性防重领，老档可通过主页一键补领历史未领礼赏。
 * ═══════════════════════════════════════════════════════════════════════════
 */

export interface RealmMilestoneSpec {
  tier: number;
  realmName: string;
  fateToken: number;
  daoSeals: number;
  pillId: string;
  pillLabel: string;
  pillCount: number;
}

export interface LevelMilestoneSpec {
  level: number;
  fateToken: number;
  daoSeals: number;
  gold: number;
  enhanceStones: number;
}

function pillForMilestoneTier(tier: number): { id: string; label: string } {
  if (tier >= 6) return { id: 'exp_pill_4', label: '特级培元丹' };
  if (tier >= 4) return { id: 'exp_pill_3', label: '大培元丹' };
  if (tier >= 2) return { id: 'exp_pill_2', label: '中培元丹' };
  return { id: 'exp_pill_1', label: '小培元丹' };
}

export function realmMilestoneReward(tier: number): RealmMilestoneSpec | null {
  const t = Math.floor(tier);
  if (t < 1 || t > maxRealmTier()) return null;
  const pill = pillForMilestoneTier(t);
  return {
    tier: t,
    realmName: breakthroughLabel(t),
    fateToken: Math.min(150, 80 + (t - 1) * 10),
    daoSeals: Math.min(30, 15 + (t - 1) * 2),
    pillId: pill.id,
    pillLabel: pill.label,
    pillCount: 3,
  };
}

export function levelMilestoneReward(milestoneLevel: number): LevelMilestoneSpec | null {
  const lv = Math.floor(milestoneLevel);
  if (lv < 100 || lv % 100 !== 0) return null;
  return {
    level: lv,
    fateToken: 50,
    daoSeals: 10,
    gold: 200,
    enhanceStones: 4,
  };
}

function teamMaxTierAndLevel(state: PlayerState): { maxTier: number; maxLevel: number } {
  let maxTier = 0;
  let maxLevel = 1;
  for (const r of Object.values(state.roster ?? {})) {
    if (!r || !r.owned) continue;
    if ((r.breakthroughTier ?? 0) > maxTier) maxTier = r.breakthroughTier ?? 0;
    if ((r.level ?? 1) > maxLevel) maxLevel = r.level ?? 1;
  }
  return { maxTier, maxLevel };
}

export interface ProgressionMilestoneView {
  pendingRealmTiers: number[];
  pendingLevels: number[];
  pendingCount: number;
  nextLevelMilestone: number;
  claimedCount: number;
}

export function getProgressionMilestoneView(state: PlayerState): ProgressionMilestoneView {
  const { maxTier, maxLevel } = teamMaxTierAndLevel(state);
  const claimedRealms = new Set(state.claimedRealmMilestones ?? []);
  const claimedLevels = new Set(state.claimedLevelMilestones ?? []);

  const pendingRealmTiers: number[] = [];
  for (let t = 1; t <= Math.min(maxTier, maxRealmTier()); t += 1) {
    if (!claimedRealms.has(t)) pendingRealmTiers.push(t);
  }
  const pendingLevels: number[] = [];
  const topHundred = Math.floor(maxLevel / 100) * 100;
  for (let lv = 100; lv <= topHundred; lv += 100) {
    if (!claimedLevels.has(lv)) pendingLevels.push(lv);
  }

  return {
    pendingRealmTiers,
    pendingLevels,
    pendingCount: pendingRealmTiers.length + pendingLevels.length,
    nextLevelMilestone: topHundred + 100,
    claimedCount: claimedRealms.size + claimedLevels.size,
  };
}

function applyMilestoneList(
  state: PlayerState,
  realmTiers: number[],
  levels: number[],
): { state: PlayerState; note: string; grantedCount: number } {
  if (realmTiers.length === 0 && levels.length === 0) {
    return { state, note: '', grantedCount: 0 };
  }
  const claimedRealms = new Set(state.claimedRealmMilestones ?? []);
  const claimedLevels = new Set(state.claimedLevelMilestones ?? []);
  const gains: ItemStack[] = [];
  let totalSeals = 0;
  let totalFate = 0;
  let totalGold = 0;
  let totalStones = 0;
  const labels: string[] = [];

  for (const t of realmTiers) {
    if (claimedRealms.has(t)) continue;
    const spec = realmMilestoneReward(t);
    if (!spec) continue;
    claimedRealms.add(t);
    totalFate += spec.fateToken;
    totalSeals += spec.daoSeals;
    gains.push({ itemId: 'fate_token', count: spec.fateToken });
    gains.push({ itemId: spec.pillId, count: spec.pillCount });
    labels.push(`首破${spec.realmName}`);
  }

  for (const lv of levels) {
    if (claimedLevels.has(lv)) continue;
    const spec = levelMilestoneReward(lv);
    if (!spec) continue;
    claimedLevels.add(lv);
    totalFate += spec.fateToken;
    totalSeals += spec.daoSeals;
    totalGold += spec.gold;
    totalStones += spec.enhanceStones;
    gains.push({ itemId: 'fate_token', count: spec.fateToken });
    gains.push({ itemId: 'gold', count: spec.gold });
    gains.push({ itemId: 'enhance_stone', count: spec.enhanceStones });
    labels.push(`Lv.${lv}`);
  }

  if (labels.length === 0) {
    return { state, note: '', grantedCount: 0 };
  }

  let next = state;
  if (gains.length > 0) {
    const tx = transactItems(next, { gain: gains });
    if (tx.ok) next = tx.state;
  }
  if (totalSeals > 0) {
    next = grantDaoSeals(next, totalSeals);
  }
  next = {
    ...next,
    claimedRealmMilestones: [...claimedRealms].sort((a, b) => a - b),
    claimedLevelMilestones: [...claimedLevels].sort((a, b) => a - b),
  };

  const wholeTickets = Math.floor(totalFate / 100);
  const remFate = totalFate % 100;
  const parts = [
    ...(wholeTickets > 0 ? [`寻访帖 +${wholeTickets}`] : []),
    ...(remFate > 0 ? [`寻访缘分 +${remFate}`] : []),
    ...(totalSeals > 0 ? [`悟道印 +${totalSeals}`] : []),
    ...(totalGold > 0 ? [`灵石 +${totalGold}`] : []),
    ...(totalStones > 0 ? [`淬灵石 +${totalStones}`] : []),
    ...(realmTiers.length > 0 ? [`培元丹 ×${realmTiers.length * 3}`] : []),
  ];
  const note = `✦ 天道里程碑【${labels.slice(0, 3).join(' · ')}${labels.length > 3 ? ` 等${labels.length}项` : ''}】：${parts.join(' · ')}`;
  return { state: next, note, grantedCount: labels.length };
}

/**
 * 实时行为（破境 / 吃丹 / 化气 / 秘境 / 摸鱼）中自动结算「本次新跨越」的百级与破境礼赏，
 * 不追溯发放历史老档里程碑（避免破坏老档迁移/单测预期）。
 */
export function grantCrossedMilestones(
  before: PlayerState,
  after: PlayerState,
): { state: PlayerState; note: string; grantedCount: number } {
  const prev = teamMaxTierAndLevel(before);
  const cur = teamMaxTierAndLevel(after);
  const claimedRealms = new Set(after.claimedRealmMilestones ?? []);
  const claimedLevels = new Set(after.claimedLevelMilestones ?? []);

  const newRealms: number[] = [];
  if (cur.maxTier > prev.maxTier) {
    for (let t = Math.max(1, prev.maxTier + 1); t <= Math.min(cur.maxTier, maxRealmTier()); t += 1) {
      if (!claimedRealms.has(t)) newRealms.push(t);
    }
  }
  const newLevels: number[] = [];
  const prevH = Math.floor(prev.maxLevel / 100);
  const curH = Math.floor(cur.maxLevel / 100);
  if (curH > prevH) {
    for (let h = prevH + 1; h <= curH; h += 1) {
      const lv = h * 100;
      if (!claimedLevels.has(lv)) newLevels.push(lv);
    }
  }

  return applyMilestoneList(after, newRealms, newLevels);
}

/** 一键领取所有已达成但尚未领取的破境与百级里程碑（供老档回流玩家在仙途主庭一键收取） */
export function claimProgressionMilestones(
  state: PlayerState,
): { ok: boolean; state: PlayerState; message: string; grantedCount: number } {
  const view = getProgressionMilestoneView(state);
  if (view.pendingCount <= 0) {
    return {
      ok: false,
      state,
      message: `暂无待领天道礼赏，下一百级里程碑：Lv.${view.nextLevelMilestone}。`,
      grantedCount: 0,
    };
  }
  const applied = applyMilestoneList(state, view.pendingRealmTiers, view.pendingLevels);
  return {
    ok: applied.grantedCount > 0,
    state: applied.state,
    message: applied.note || '暂无待领天道礼赏。',
    grantedCount: applied.grantedCount,
  };
}
