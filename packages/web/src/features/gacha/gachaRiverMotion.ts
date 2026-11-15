import type { GachaPullItem } from '@moyu/game-core';
import { peakRarity, revealTone, type RevealTone } from './gachaRevealTheme';

export type RiverCastBeat = 0 | 1 | 2 | 3;

const CAST_MS: Record<RevealTone, number> = {
  common: 1800,
  rare: 1950,
  epic: 2150,
  legendary: 2600,
};

const BEAT_AT: Record<RevealTone, [number, number, number]> = {
  common: [0, 380, 900],
  rare: [0, 400, 950],
  epic: [0, 420, 1000],
  legendary: [0, 450, 1100],
};

export const CAST_LINES = [
  '投帖入河，浪起千层……',
  '逆流溯源，千载卷宗浮沉……',
  '沙尽金现，名将破水而出！',
] as const;

export function riverCastPlan(items: GachaPullItem[]) {
  const tone = revealTone(peakRarity(items));
  const totalMs = CAST_MS[tone];
  const [b1, b2, b3] = BEAT_AT[tone];
  return { tone, totalMs, beats: [0, b1, b2, b3] as const };
}
