import { canClaimDaily } from '../dungeon/dailyClaim.js';
import { grantCurrency } from '../character/growth.js';
import type { PlayerState } from '../shared/types.js';
import {
  chapterFirstClearReward,
  hasClaimedChapterFirstClear,
} from './chapterFirstClear.js';

/** 免费寻访帖来源（付费/活动后置，勿在此表扩） */
export type FreeTicketGrantSource =
  | 'teach_ch1_elite'
  | 'first_clear_chapter'
  | 'daily_moyu';

export const FREE_TICKET_GRANT_LABELS: Record<FreeTicketGrantSource, string> = {
  teach_ch1_elite: '第一章精锐首次战败',
  first_clear_chapter: '章节首通封赏',
  daily_moyu: '摸鱼补给',
};

/** 卷一章节首通包内寻访帖（与 `CHAPTER_FIRST_CLEAR` 同步维护） */
export const CHAPTER_FIRST_CLEAR_TICKETS: Record<number, number> = {
  1: 1,
  2: 1,
  3: 1,
  6: 1,
  10: 1,
};

export type FreeTicketSourceStatus = 'ready' | 'progress' | 'done';

export interface FreeTicketSourceRow {
  key: string;
  label: string;
  /** 如「寻访帖 ×1」 */
  rewardLabel: string;
  status: FreeTicketSourceStatus;
  /** 玩家去哪操作 */
  where: string;
}

export function ticketRewardLabel(ticketItemName: string, amount: number): string {
  return `${ticketItemName} ×${amount}`;
}

/** 卷一全部免费寻访帖来源（UI 清单用） */
export function freeTicketSourceRows(
  state: PlayerState,
  ticketItemName: string,
  now = Date.now(),
): FreeTicketSourceRow[] {
  const rows: FreeTicketSourceRow[] = [];
  const cleared = state.chapterCleared ?? 0;

  const teachDone = Boolean(state.tutorialFlags?.ch1EliteTicketGranted);
  rows.push({
    key: 'teach_ch1_elite',
    label: FREE_TICKET_GRANT_LABELS.teach_ch1_elite,
    rewardLabel: ticketRewardLabel(ticketItemName, 1),
    status: teachDone ? 'done' : 'progress',
    where: '冒险 · 主线开战，第一章精锐节点战败',
  });

  const dailyReady = canClaimDaily(state, now);
  rows.push({
    key: 'daily_moyu',
    label: FREE_TICKET_GRANT_LABELS.daily_moyu,
    rewardLabel: ticketRewardLabel(ticketItemName, 1),
    status: dailyReady ? 'ready' : 'done',
    where: dailyReady ? '冒险 · 今日 · 摸鱼补给' : '冒险 · 摸鱼补给（明日刷新）',
  });

  for (const order of [1, 2, 3, 6, 10] as const) {
    const tickets =
      CHAPTER_FIRST_CLEAR_TICKETS[order] ?? chapterFirstClearReward(order)?.ticket ?? 0;
    if (tickets <= 0) continue;
    const claimed = hasClaimedChapterFirstClear(state, order);
    let status: FreeTicketSourceStatus = 'progress';
    if (claimed) status = 'done';
    else if (cleared >= order) status = 'ready';

    rows.push({
      key: `first_clear_${order}`,
      label: `通关第 ${order} 章`,
      rewardLabel: ticketRewardLabel(ticketItemName, tickets),
      status,
      where: '主线章节首通自动发放',
    });
  }

  return rows;
}

export function grantFreeTicket(
  state: PlayerState,
  amount: number,
  _source?: FreeTicketGrantSource,
): PlayerState {
  if (amount <= 0) return state;
  return grantCurrency(state, 'ticket', amount);
}

/**
 * 召唤页 / Hub：下一张免费券从哪来（按优先级取一条可执行提示）。
 */
/** 当前最该做的一步（召唤舞台单行提示） */
export function primaryFreeTicketFocus(
  state: PlayerState,
  ticketItemName: string,
  now = Date.now(),
): { headline: string; detail: string; status: FreeTicketSourceStatus } | null {
  const rows = freeTicketSourceRows(state, ticketItemName, now);
  const pick =
    rows.find((r) => r.status === 'ready') ?? rows.find((r) => r.status === 'progress');
  if (!pick) return null;
  const headline =
    pick.key === 'teach_ch1_elite'
      ? '主线精锐节点战败'
      : pick.key === 'daily_moyu'
        ? '摸鱼补给'
        : pick.label.replace(/^通关\s*/, '通');
  return {
    headline,
    detail: pick.where.replace(/^冒险 · /, ''),
    status: pick.status,
  };
}

export function nextFreeTicketHint(
  state: PlayerState,
  ticketItemName = '寻访帖',
  now = Date.now(),
): string | null {
  const cleared = state.chapterCleared ?? 0;

  if (!state.tutorialFlags?.ch1EliteTicketGranted && cleared === 0) {
    return `${FREE_TICKET_GRANT_LABELS.teach_ch1_elite}：${ticketRewardLabel(ticketItemName, 1)}`;
  }

  if (canClaimDaily(state, now)) {
    return `今日${FREE_TICKET_GRANT_LABELS.daily_moyu}可领${ticketRewardLabel(ticketItemName, 1)}`;
  }

  for (let order = 1; order <= 10; order += 1) {
    const pack = chapterFirstClearReward(order);
    const tickets = pack?.ticket ?? 0;
    if (tickets <= 0) continue;
    if (hasClaimedChapterFirstClear(state, order)) continue;
    if (cleared < order) {
      return `通关第${order}章${FREE_TICKET_GRANT_LABELS.first_clear_chapter}：${ticketRewardLabel(ticketItemName, tickets)}`;
    }
  }

  return null;
}
