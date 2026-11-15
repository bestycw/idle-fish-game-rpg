import { buildPlayerParty } from '../formation/formation.js';
import { ratingToPct } from '../combat/ratings.js';
import type { PlayerState, Rarity } from '../shared/types.js';

/** 上阵队伍平均气运（装备已叠在 UnitRuntime 上） */
export function partyFortuneRating(state: PlayerState): number {
  const party = buildPlayerParty(state);
  if (party.length === 0) return 0;
  const sum = party.reduce((s, u) => s + (u.fortuneRating ?? 0), 0);
  return Math.round(sum / party.length);
}

export function fortuneProcPct(fortuneRating: number): number {
  return ratingToPct(fortuneRating, 'fortuneRating');
}

/** 珍/绝权重随气运抬高（刷宝向） */
export function applyFortuneToRarityWeights(
  weights: Partial<Record<Rarity, number>>,
  fortuneRating: number,
): Partial<Record<Rarity, number>> {
  const pct = fortuneProcPct(fortuneRating);
  if (pct <= 0) return weights;
  const boost = 1 + pct * 0.55;
  const out = { ...weights };
  for (const r of ['epic', 'legendary'] as Rarity[]) {
    if (out[r] != null && out[r]! > 0) out[r] = Math.round(out[r]! * boost);
  }
  return out;
}

/** 第 2 件起猎装额外判定概率抬高 */
export function applyFortuneToEquipRollChances(
  chances: number[],
  fortuneRating: number,
): number[] {
  const pct = fortuneProcPct(fortuneRating);
  if (pct <= 0 || chances.length === 0) return chances;
  const mult = 1 + pct * 0.75;
  return chances.map((p, i) => (i === 0 ? p : Math.min(0.95, p * mult)));
}

/** 词缀 roll 双取高（见属性设计 §2.3） */
export function fortuneAffixDoubleRollChance(fortuneRating: number): number {
  return fortuneProcPct(fortuneRating) * 0.6;
}

export function formatFortuneLootHint(fortuneRating: number): string {
  const pct = Math.round(fortuneProcPct(fortuneRating) * 100);
  if (pct <= 0) return '';
  return `气运 ${pct}% · 掉宝与词缀受加成`;
}
