import { createRng } from '../shared/rng.js';

export const RATING_PARAMS = {
  critRating: { k: 80, cap: 0.6 },
  critDmgRating: { k: 100, cap: 0.8 },
  penRating: { k: 85, cap: 0.45 },
  masteryRating: { k: 90, cap: 0.35 },
  tenacityRating: { k: 90, cap: 0.4 },
  fortuneRating: { k: 100, cap: 0.35 },
} as const;

export type RatingStat = keyof typeof RATING_PARAMS;

export function ratingToPct(rating: number, stat: RatingStat): number {
  const { k, cap } = RATING_PARAMS[stat];
  if (rating <= 0) return 0;
  return Math.min(cap, rating / (rating + k));
}

export function receivedHealingBonus(rating: number): number {
  return ratingToPct(rating, 'tenacityRating') * 0.5;
}

export function tenacityNote(rating: number): string {
  const pct = (n: number) => `${Number((100 * n).toFixed(1))}%`;
  if (rating <= 0) return '尚无坚韧加成';
  return `主动受疗 +${pct(receivedHealingBonus(rating))} · 两动硬控缩至一动的概率 ${pct(2 * ratingToPct(rating, 'tenacityRating'))}`;
}

/** 短控不免疫；独立采样避免改变同一行动之后的暴击或状态判定。 */
export function tenaciousDuration(duration: number, rating: number, seed: number, eventIndex: number): number {
  if (duration <= 1 || rating <= 0) return duration;
  const reduced = duration * (1 - ratingToPct(rating, 'tenacityRating'));
  const roll = createRng(seed ^ Math.imul(eventIndex + 1, 0x9e3779b1)).next();
  return Math.max(1, Math.floor(reduced + roll));
}
