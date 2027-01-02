import { canClaimDaily } from '../dungeon/dailyClaim.js';
import { recruitProgress, RECRUIT_PROGRESS_PER_TICKET } from './recruitProgress.js';
import type { FreeTicketGrantSource } from './grantFreeTicket.js';
export { grantFreeTicket, type FreeTicketGrantSource } from './grantFreeTicket.js';
import type { PlayerState } from '../shared/types.js';
import {
  chapterFirstClearReward,
  hasClaimedChapterFirstClear,
} from './chapterFirstClear.js';

export const FREE_TICKET_GRANT_LABELS: Record<FreeTicketGrantSource, string> = {
  teach_ch1_elite: '首次精锐试炼',
  first_clear_chapter: '破劫首通封赏',
  daily_moyu: '摸鱼补给',
  tower_milestone: '修炼塔五层守关',
};

/** 破劫飞升首通包内寻访帖（与 `CHAPTER_FIRST_CLEAR` 同步维护） */
export const CHAPTER_FIRST_CLEAR_TICKETS: Record<number, number> = {
  1: 1,
  2: 1,
  3: 1,
  4: 1,
  5: 1,
  6: 1,
  7: 2,
  8: 2,
  9: 2,
  10: 3,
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

/** 免费寻访帖来源清单（UI 宫格用，严格对齐当前秘境行与破劫飞升真实入口） */
export function freeTicketSourceRows(
  state: PlayerState,
  ticketItemName: string,
  now = Date.now(),
): FreeTicketSourceRow[] {
  const rows: FreeTicketSourceRow[] = [];
  const cleared = state.chapterCleared ?? 0;

  const corridorCleared = state.expeditionMeta?.highestClearedTierByRealm?.realm_shield_corridor != null;
  rows.push({
    key: 'shield_corridor_first',
    label: '首通盾鸣古廊',
    rewardLabel: ticketRewardLabel(ticketItemName, 1),
    status: corridorCleared ? 'done' : 'progress',
    where: '秘境 · 首次通关盾鸣古廊自动获赠',
  });

  const teachDone = Boolean(state.tutorialFlags?.ch1EliteTicketGranted);
  if (cleared === 0 || teachDone) rows.push({
    key: 'teach_ch1_elite',
    label: FREE_TICKET_GRANT_LABELS.teach_ch1_elite,
    rewardLabel: ticketRewardLabel(ticketItemName, 1),
    status: teachDone ? 'done' : 'progress',
    where: '破劫 · 首次精锐挑战，胜败均可领一次',
  });

  const dailyReady = canClaimDaily(state, now);
  rows.push({
    key: 'daily_moyu',
    label: FREE_TICKET_GRANT_LABELS.daily_moyu,
    rewardLabel: ticketRewardLabel(ticketItemName, 1),
    status: dailyReady ? 'ready' : 'done',
    where: dailyReady ? '洞府 · 今日摸鱼补给可领' : '洞府 · 摸鱼补给（明日刷新）',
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
      label: `破劫第 ${order} 重`,
      rewardLabel: ticketRewardLabel(ticketItemName, tickets),
      status,
      where: '秘境 · 破劫飞升首通自动发放',
    });
  }
  rows.push({
    key: 'challenge_recruit',
    label: '历练赠帖',
    rewardLabel: ticketRewardLabel(ticketItemName, 1),
    status: 'progress',
    where: `秘境行 · 满额探索积累 ${recruitProgress(state)}/${RECRUIT_PROGRESS_PER_TICKET}，可重复获得`,
  });

  return rows;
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
      ? '首次精锐试炼'
      : pick.key === 'daily_moyu'
        ? '摸鱼补给'
        : pick.label;
  return {
    headline,
    detail: pick.where.replace(/^(秘境|破劫|洞府|冒险) · /, ''),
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
      return `破劫第${order}重${FREE_TICKET_GRANT_LABELS.first_clear_chapter}：${ticketRewardLabel(ticketItemName, tickets)}`;
    }
  }

  return `历练赠帖 ${recruitProgress(state)}/${RECRUIT_PROGRESS_PER_TICKET}：秘境探索继续积累${ticketItemName}`;
}
