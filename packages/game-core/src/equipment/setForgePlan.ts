import { EQUIP_SLOTS, type EquipSlot, type PlayerState } from '../shared/types.js';
import { getProgress, isOwned } from '../character/growth.js';
import { characterLoadout, wornItemIds } from './loadout.js';
import { canWearEquipment } from './wear.js';
import { getSetDef, resolveSetId } from './sets.js';

/** 补缺只看本人穿戴和未穿戴行囊。队友装备不作为可用库存，不自动换装。 */
export function setForgePlan(state: PlayerState, templateId: string, setId: string) {
  const set = getSetDef(setId);
  if (!set || !isOwned(state, templateId)) return;
  const loadout = characterLoadout(state, templateId);
  const worn = wornItemIds(state);
  const tier = getProgress(state, templateId).breakthroughTier;
  const count = loadout.filter(item => resolveSetId(item.setId) === set.id).length;
  const slots = EQUIP_SLOTS.map(slot => {
    const current = loadout.find(item => item.slot === slot);
    const equipped = resolveSetId(current?.setId) === set.id;
    const available = state.inventory.find(item => item.slot === slot && resolveSetId(item.setId) === set.id &&
      !worn.has(item.id) && canWearEquipment(item, tier));
    const previousSet = current?.setId && getSetDef(current.setId);
    const previousCount = previousSet ? loadout.filter(item => resolveSetId(item.setId) === previousSet.id).length : 0;
    const lostBonuses = !equipped && previousSet ? previousSet.bonuses
      .filter(bonus => previousCount >= bonus.pieces && previousCount - 1 < bonus.pieces).map(bonus => bonus.label) : [];
    return { slot, equipped, availableId: available?.id, countAfter: count + Number(!equipped), lostBonuses,
      gainedBonuses: equipped ? [] : set.bonuses.filter(bonus => count < bonus.pieces && count + 1 >= bonus.pieces).map(bonus => bonus.label) };
  });
  const suggestedSlot: EquipSlot | undefined = slots.find(row => !row.equipped && !row.availableId)?.slot;
  return { setId: set.id, count, slots, suggestedSlot };
}
