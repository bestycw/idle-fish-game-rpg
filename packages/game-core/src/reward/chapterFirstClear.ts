import { grantCurrency } from '../character/growth.js';
import type { ChapterDef } from '../chapter/defs.js';
import type { PlayerState } from '../shared/types.js';
import { grantFreeTicket } from './grantFreeTicket.js';

export interface ChapterFirstClearReward {
  stardust: number;
  fateToken?: number;
  gold: number;
  ticket?: number;
  enhanceStones?: number;
}

/** 卷一破劫首通包（统一改发命缘币 + 随重数递增灵石/淬灵石，彻底告别废弃星尘） */
export const CHAPTER_FIRST_CLEAR: Record<number, ChapterFirstClearReward> = {
  1: { stardust: 0, fateToken: 45, gold: 120, ticket: 1, enhanceStones: 4 },
  2: { stardust: 0, fateToken: 60, gold: 200, ticket: 1, enhanceStones: 6 },
  3: { stardust: 0, fateToken: 75, gold: 320, ticket: 1, enhanceStones: 8 },
  4: { stardust: 0, fateToken: 90, gold: 480, enhanceStones: 10 },
  5: { stardust: 0, fateToken: 105, gold: 680, enhanceStones: 12 },
  6: { stardust: 0, fateToken: 120, gold: 960, ticket: 1, enhanceStones: 15 },
  7: { stardust: 0, fateToken: 135, gold: 1300, enhanceStones: 18 },
  8: { stardust: 0, fateToken: 150, gold: 1700, enhanceStones: 22 },
  9: { stardust: 0, fateToken: 165, gold: 2200, enhanceStones: 26 },
  10: { stardust: 0, fateToken: 180, gold: 3000, ticket: 2, enhanceStones: 35 },
};

export function chapterFirstClearReward(order: number): ChapterFirstClearReward | null {
  return CHAPTER_FIRST_CLEAR[order] ?? null;
}

export function hasClaimedChapterFirstClear(state: PlayerState, order: number): boolean {
  return (state.chapterFirstClearClaimed ?? []).includes(order);
}

/** 章通关时发放首通包（幂等；改发命缘币，永不产生废弃星尘） */
export function applyChapterFirstClear(
  state: PlayerState,
  chapter: ChapterDef,
): { state: PlayerState; applied: ChapterFirstClearReward | null } {
  const order = chapter.order;
  if (hasClaimedChapterFirstClear(state, order)) {
    return { state, applied: null };
  }
  const pack = chapterFirstClearReward(order);
  if (!pack) {
    return { state, applied: null };
  }

  let next = state;
  if (pack.gold > 0) next = { ...next, gold: next.gold + pack.gold };
  const fateBonus = 30 + order * 15;
  next = grantCurrency(next, 'fateToken', fateBonus);
  if (pack.ticket && pack.ticket > 0) {
    next = grantFreeTicket(next, pack.ticket, 'first_clear_chapter');
  }
  if (pack.enhanceStones && pack.enhanceStones > 0) {
    next = { ...next, enhanceStones: (next.enhanceStones ?? 0) + pack.enhanceStones };
  }

  const claimed = [...(next.chapterFirstClearClaimed ?? []), order];
  return { state: { ...next, chapterFirstClearClaimed: claimed }, applied: pack };
}
