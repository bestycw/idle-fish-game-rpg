import type { BattleSession, BattleState, PlayerState } from '../shared/types.js';
import { generatedHunt, mixedHunt, sameMixedHunt } from '../dungeon/mixedHunt.js';
import { huntRetryIndex, readHuntRetry } from '../dungeon/huntRetry.js';
import { getGearDungeon, supportsHuntTraits } from '../dungeon/gearDungeons.js';
import { activeField, prepareField } from '../traits/fields.js';
import { prepareWild } from '../traits/discovery.js';
import { prepareShadows, prepareLesson } from '../traits/shadows.js';
import { prepareTwin, TWIN } from '../traits/twin.js';
import { canScavenge } from './scavenge.js';
import { huntMutation, mutationTarget, prepareHuntMutation, type HuntMutationId } from '../dungeon/huntMutation.js';

type HuntMode = { mirror?: boolean; challenge?: boolean; scavenge?: boolean; mirrorBait?: boolean; huntMutation?: HuntMutationId };

export function isStandardHunt(player: PlayerState, id: string, mode: HuntMode) {
  return !mode.huntMutation && !mode.scavenge && !mode.challenge && !mode.mirror && !mode.mirrorBait && !activeField(player, id);
}

export function allowsHuntMutation(player: PlayerState, id: string, mode: HuntMode) {
  return !!mode.huntMutation && huntMutation(mode.huntMutation)?.dungeonId === id &&
    !mode.scavenge && !mode.challenge && !mode.mirror && !mode.mirrorBait && !activeField(player, id);
}

/** 手动备战按体力提示拾遗，已选批次按原模式续刷。首领不能降级为拾遗。 */
export function huntOpening(player: PlayerState, id: string, mode: HuntMode) {
  const scavenge = !mode.challenge && !mode.huntMutation && (mode.scavenge ?? canScavenge(player,id));
  const huntMode = {...mode,scavenge};
  const standard = isStandardHunt(player,id,huntMode);
  const legacy = mixedHunt(player,id,!mode.mirror && !mode.challenge && !mode.huntMutation && !scavenge);
  const mutation = allowsHuntMutation(player,id,huntMode) ? mode.huntMutation : undefined;
  const retry = standard || mutation ? readHuntRetry(player,id,mode.huntMutation) : undefined;
  const hasOldRetry = standard && player.huntRetries?.[id] !== undefined;
  const mixed = retry?.generated ?? (hasOldRetry
    ? (!retry || legacy?.id === retry.encounterId ? legacy : undefined)
    : (standard || mutation && !retry ? generatedHunt(player,id,mutation) : undefined) ?? legacy);
  const index = retry ? huntRetryIndex(id, retry.encounterId) : -1;
  return { scavenge, mixed, retryIndex: index >= 0 ? index : undefined, retryModifiers: retry?.modifiers };
}

export function canRehearseHunt(player: PlayerState, battle: BattleState, id = battle.mixed?.dungeonId, mode: HuntMode = {}) {
  if (!id || battle.field || !(isStandardHunt(player,id,mode) || allowsHuntMutation(player,id,mode))) return false;
  if (mode.huntMutation) {
    const def = huntMutation(mode.huntMutation);
    if (!def || !mutationTarget(battle, mode.huntMutation)?.traitArts?.includes(def.art)) return false;
  }
  const {mixed} = battle;
  const retry = readHuntRetry(player,id,mode.huntMutation);
  if (retry && (battle.encounterId !== retry.encounterId ||
    (battle.encounterModifierIds ?? []).length !== retry.modifiers.length ||
    retry.modifiers.some((modifier,i) => battle.encounterModifierIds?.[i] !== modifier))) return false;
  const expected = huntOpening(player,id,{...mode,scavenge:false}).mixed;
  if (!mixed) return !!retry && !expected;
  return (mode.huntMutation ? !!retry : player.huntRetries?.[id] !== undefined) && sameMixedHunt(mixed,expected);
}

/** 预览、试穿与正式开战共享布阵顺序，不推进发现计数或掉落。 */
export function prepareHuntTraits(player: PlayerState, battle: BattleState, dungeonId: string,
  mirror = false, master?: BattleSession['master'], mirrorBait = false, mutation?: HuntMutationId) {
  if (mutation) prepareHuntMutation(battle, mutation);
  if (!supportsHuntTraits(dungeonId)) return;
  prepareTwin(player, battle);
  if (getGearDungeon(dungeonId)?.tier !== 'normal') {
    prepareShadows(player, battle);
    return;
  }
  if (!mirror && !master && !mutation) {
    const field = activeField(player, dungeonId);
    if (field) prepareField(battle, field);
    else prepareWild(player,battle,dungeonId,!mirrorBait);
  }
  prepareShadows(player, battle, mirror, master);
  const d=player.twin?.disciple;
  if (!master && dungeonId===TWIN.source && d) prepareLesson(battle,d);
}
