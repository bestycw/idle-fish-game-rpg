import type { PlayerState } from '../shared/types.js';

export const RECRUIT_PROGRESS_PER_TICKET = 60;

export function recruitProgress(state: PlayerState): number {
  return Number.isSafeInteger(state.recruitChallengeProgress) && (state.recruitChallengeProgress ?? 0) >= 0
    ? state.recruitChallengeProgress! % RECRUIT_PROGRESS_PER_TICKET : 0;
}

/** 仅由已扣体力且获胜的战斗会话调用；调用方承担一次性结算保护。 */
export function grantRecruitChallengeProgress(state: PlayerState, spentStamina: number) {
  if (!Number.isSafeInteger(spentStamina) || spentStamina <= 0) return { state, tickets: 0 };
  const total = recruitProgress(state) + spentStamina;
  const tickets = Math.floor(total / RECRUIT_PROGRESS_PER_TICKET);
  return {
    state: { ...state, recruitChallengeProgress: total % RECRUIT_PROGRESS_PER_TICKET,
      currencies: { ...state.currencies, ticket: (state.currencies.ticket ?? 0) + tickets } },
    tickets,
  };
}
