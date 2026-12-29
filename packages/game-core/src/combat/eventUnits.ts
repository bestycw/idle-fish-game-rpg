import type { UnitRuntime } from '../shared/types.js';

/** 名字只用于展示，敌我同名、同类怪物和分身都按本场编号归因。 */
export function eventUnits(actor: UnitRuntime, target = actor) {
  return { actor: actor.name, actorUid: actor.uid, target: target.name, targetUid: target.uid };
}
