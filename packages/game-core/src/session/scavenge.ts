import type { PlayerState } from '../shared/types.js';
import { getGearDungeon } from '../dungeon/gearDungeons.js';
import { isContentUnlocked } from '../chapter/progress.js';
import { getStaminaView } from '../stamina/stamina.js';

export const SCAVENGE_CHANCE = .2;
export const SCAVENGE_GUARANTEE = 4;

export function scavengeMisses(state: Pick<PlayerState, 'scavengeMisses'>) {
  const count = state.scavengeMisses ?? 0;
  return Number.isInteger(count) && count >= 0 && count < SCAVENGE_GUARANTEE ? count : 0;
}

export function canScavenge(state: PlayerState, dungeonId: string) {
  const gear = getGearDungeon(dungeonId);
  return gear?.tier === 'normal' && getStaminaView(state).current < gear.staminaCost
    && isContentUnlocked(state, 'dungeon', dungeonId);
}

export function scavengeChance(state: PlayerState) {
  return scavengeMisses(state) + 1 >= SCAVENGE_GUARANTEE ? 1 : SCAVENGE_CHANCE;
}
