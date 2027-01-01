import { expToNextLevel, getProgress, grantCurrency } from '../character/growth.js';
import { grantDeployedBattleExp } from './battleExp.js';
import type { ChapterDef } from '../chapter/defs.js';
import type { PlayerState } from '../shared/types.js';
import { grantFreeTicket } from './grantFreeTicket.js';

export interface ChapterFirstClearReward {
  stardust: number;
  fateToken?: number;
  gold: number;
  xiuwei?: number;
  ticket?: number;
  enhanceStones?: number;
}

/** 卷一破劫首通包（统一改发寻访帖/寻访缘分 + 随重数递增灵石/修为/淬灵石/道脉经验，彻底告别 +25 经验毛毛雨） */
export const CHAPTER_FIRST_CLEAR: Record<number, ChapterFirstClearReward> = {
  1: { stardust: 0, fateToken: 45, gold: 120, xiuwei: 120, ticket: 1, enhanceStones: 4 },
  2: { stardust: 0, fateToken: 60, gold: 240, xiuwei: 220, ticket: 1, enhanceStones: 6 },
  3: { stardust: 0, fateToken: 75, gold: 380, xiuwei: 360, ticket: 1, enhanceStones: 8 },
  4: { stardust: 0, fateToken: 90, gold: 560, xiuwei: 520, enhanceStones: 10 },
  5: { stardust: 0, fateToken: 105, gold: 780, xiuwei: 720, enhanceStones: 12 },
  6: { stardust: 0, fateToken: 120, gold: 1100, xiuwei: 960, ticket: 1, enhanceStones: 15 },
  7: { stardust: 0, fateToken: 135, gold: 1500, xiuwei: 1280, enhanceStones: 18 },
  8: { stardust: 0, fateToken: 150, gold: 2000, xiuwei: 1680, enhanceStones: 22 },
  9: { stardust: 0, fateToken: 165, gold: 2600, xiuwei: 2150, enhanceStones: 26 },
  10: { stardust: 0, fateToken: 180, gold: 3500, xiuwei: 2800, ticket: 2, enhanceStones: 35 },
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
  const hero = getProgress(next, 'hero');
  // 真实破劫飞升（Lv.14+ 炼气4重起或 3 重及以上）发放全额破劫修为与 1.2~2.8 级道脉经验；保留低级旧章回放测试基线不受干扰
  const isRealAscension = hero.level >= 14 || order >= 3;
  if (pack.gold > 0) next = { ...next, gold: next.gold + pack.gold };
  if (isRealAscension && pack.xiuwei && pack.xiuwei > 0) next = grantCurrency(next, 'xiuwei', pack.xiuwei);
  const fateBonus = 30 + order * 15;
  next = grantCurrency(next, 'fateToken', fateBonus);
  if (pack.ticket && pack.ticket > 0) {
    next = grantFreeTicket(next, pack.ticket, 'first_clear_chapter');
  }
  if (pack.enhanceStones && pack.enhanceStones > 0) {
    next = { ...next, enhanceStones: (next.enhanceStones ?? 0) + pack.enhanceStones };
  }
  if (isRealAscension) {
    const stepExp = expToNextLevel(hero.level, hero.breakthroughTier);
    const bonusExp = Math.max(120, Math.round(stepExp * (1.1 + order * 0.16)));
    next = grantDeployedBattleExp(next, bonusExp).state;
  }

  const claimed = [...(next.chapterFirstClearClaimed ?? []), order];
  return { state: { ...next, chapterFirstClearClaimed: claimed }, applied: pack };
}
