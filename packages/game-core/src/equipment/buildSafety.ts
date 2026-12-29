import { equippedItems } from './bonuses.js';
import { equipmentSignatureRoll } from './signatureRoll.js';
import { loadoutT3Ids } from './loadout.js';
import { SET_DEFS, countEquippedSets } from './sets.js';
import type { PlayerState } from '../shared/types.js';

/** 只读个体计算上下文，避免每次候选比较反复扫描整个行囊。 */
export function equipmentContextState(state: PlayerState, templateId: string): PlayerState {
  const ids = new Set(Object.values(state.characterEquip?.[templateId] ?? {}));
  return { ...state, inventory: state.inventory.filter(item => ids.has(item.id)) };
}

/** 当前已生效手段；不是“需要某个指定流派”的硬要求。 */
export function activeEquipmentBuildKeys(state: PlayerState, templateId: string): Set<string> {
  const keys = new Set(loadoutT3Ids(state, templateId).map(id => `effect:${id}`));
  const worn = equippedItems(state, templateId);
  for (const item of worn) {
    const roll = equipmentSignatureRoll(item);
    if (!roll) continue;
    for (let level = roll.min + 1; level <= roll.value; level++) keys.add('roll:' + item.effectAffixId + ':' + level);
  }
  const sets = countEquippedSets(worn.map(item => item.setId));
  for (const set of SET_DEFS) for (const bonus of set.bonuses) {
    if ((sets.get(set.id) ?? 0) >= bonus.pieces) keys.add(`set:${set.id}:${bonus.pieces}`);
  }
  return keys;
}
