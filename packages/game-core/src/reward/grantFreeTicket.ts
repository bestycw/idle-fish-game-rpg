import { grantCurrency } from '../character/growth.js';
import type { PlayerState } from '../shared/types.js';

export type FreeTicketGrantSource = 'teach_ch1_elite' | 'first_clear_chapter' | 'daily_moyu' | 'tower_milestone';

export function grantFreeTicket(state: PlayerState, amount: number, _source?: FreeTicketGrantSource): PlayerState {
  return amount > 0 ? grantCurrency(state, 'ticket', amount) : state;
}
