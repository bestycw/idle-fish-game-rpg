import type { HuntRetry, PlayerState } from '../shared/types.js';
import { wildIds } from '../traits/discovery.js';
import { ENCOUNTERS, gearHasEncounter } from './encounters.js';
import { getEncounterModifier } from './encounterModifiers.js';
import { getGearDungeon } from './gearDungeons.js';
import { huntMutation, type HuntMutationId } from './huntMutation.js';
import { huntRosterKey, validGeneratedHunt } from './mixedHunt.js';

export function huntRetryIndex(id: string, encounterId: string) {
  const gear = getGearDungeon(id);
  return gear && gearHasEncounter(gear.encounterPool, encounterId)
    ? ENCOUNTERS.findIndex(e => e.id === encounterId) : -1;
}

export function readHuntRetry(player: PlayerState, id: string, mutation?: HuntMutationId): HuntRetry | undefined {
  const retry = player.huntRetries?.[huntRosterKey(id, mutation)];
  return retry && 'encounterId' in retry ? retry : undefined;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function validWild(value: unknown): value is HuntRetry['wild'] {
  return value === null || record(value) && wildIds.some(id => id === value.id) &&
    typeof value.seed === 'number' && Number.isSafeInteger(value.seed) && value.seed >= 0 && value.seed <= 0xffffffff;
}

export function normalizeHuntRetries(value: unknown, oldMixedIds: Record<string, number>): NonNullable<PlayerState['huntRetries']> {
  const result: NonNullable<PlayerState['huntRetries']> = {};
  if (!record(value)) return result;
  for (const [key, retry] of Object.entries(value)) {
    const [id, mutation] = key.split(':');
    if (!id || (mutation !== undefined && (huntMutation(mutation)?.dungeonId !== id ||
      key !== `${id}:${mutation}`))) continue;
    const oldUid = record(retry) && typeof retry.enemyUid === 'string' ? retry.enemyUid : '';
    if (record(retry) && typeof retry.encounterId === 'string' && huntRetryIndex(id, retry.encounterId) >= 0 &&
        Array.isArray(retry.modifiers) && retry.modifiers.every(m => typeof m === 'string' && getEncounterModifier(m)) &&
        validWild(retry.wild) && (!mutation || retry.wild === null)) {
      const generated = validGeneratedHunt(retry.generated,id) && retry.generated.id === retry.encounterId
        ? retry.generated : undefined;
      result[key] = { encounterId: retry.encounterId, modifiers: retry.modifiers, wild: retry.wild, ...(generated && { generated }) };
    } else if (!mutation && Object.hasOwn(oldMixedIds, id) && validWild(retry)) {
      result[id] = retry && { ...retry, enemyUid: oldUid };
    }
  }
  return result;
}
