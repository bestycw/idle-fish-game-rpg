import type { GachaPullItem, Rarity } from '@moyu/game-core';

export type RevealTone = 'common' | 'rare' | 'epic' | 'legendary';

const RANK: Record<Rarity, number> = {
  common: 0,
  uncommon: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
};

export function peakRarity(items: GachaPullItem[]): Rarity {
  let best: Rarity = 'common';
  let score = -1;
  for (const it of items) {
    const s = RANK[it.rarity] ?? 0;
    if (s > score) {
      score = s;
      best = it.rarity;
    }
  }
  return best;
}

export function revealTone(peak: Rarity): RevealTone {
  if (peak === 'legendary') return 'legendary';
  if (peak === 'epic') return 'epic';
  if (peak === 'rare' || peak === 'uncommon') return 'rare';
  return 'common';
}

/** 绝品翻卷：蓄力金光抖动 + 慢速翻面（与 CSS transition 对齐） */
export const LEGENDARY_FLIP_MS = { charge: 680, flip: 1180 };

export function legendaryFlipTotalMs() {
  return LEGENDARY_FLIP_MS.charge + LEGENDARY_FLIP_MS.flip;
}

export function flipTiming(tone: RevealTone, _ten = false) {
  if (tone === 'legendary') {
    return { chargeMs: LEGENDARY_FLIP_MS.charge, flipMs: LEGENDARY_FLIP_MS.flip, spreadMs: 0 };
  }
  return { chargeMs: 0, flipMs: 520, spreadMs: 0 };
}

export function toneFromItemRarity(rarity: Rarity): RevealTone {
  if (rarity === 'legendary') return 'legendary';
  if (rarity === 'epic') return 'epic';
  if (rarity === 'rare' || rarity === 'uncommon') return 'rare';
  return 'common';
}

export function toneLabel(tone: RevealTone, ten: boolean): { title: string; hint: string } {
  if (ten) {
    return { title: '十连寻访', hint: '十张卡背已就位 · 开始逐个翻开' };
  }
  if (tone === 'legendary') {
    return { title: '绝品现世', hint: '金芒护卷 · 点击开卷' };
  }
  if (tone === 'epic') {
    return { title: '紫气东来', hint: '点击开卷识将' };
  }
  return { title: '卷宗出水', hint: '点击开卷识将' };
}
