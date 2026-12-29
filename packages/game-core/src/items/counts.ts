import type { PlayerState } from '../shared/types.js';
import { listItemDefs, type ItemDef } from './registry.js';

export type OwnedStackableItem = Pick<ItemDef, 'id' | 'kind' | 'categories' | 'flow'> & {
  count: number;
};

/**
 * Read stackable inventory through the item registry, even while legacy saves
 * still store different resources in separate PlayerState fields.
 */
export function itemCount(state: PlayerState, itemId: string): number {
  const def = listItemDefs().find((item) => item.id === itemId);
  if (!def) return 0;

  switch (def.storage.type) {
    case 'gold':
      return state.gold;
    case 'currency':
      return state.currencies?.[def.storage.key] ?? 0;
    case 'equipment_fragments':
      return state.equipmentFragments ?? 0;
    case 'enhance_stones':
      return state.enhanceStones ?? 0;
    case 'reroll_dust':
      return state.rerollDust ?? 0;
    case 'gem': {
      const gemId = def.storage.gemId;
      return state.gems?.find((gem) => gem.gemId === gemId)?.count ?? 0;
    }
    case 'morph_stone':
      return state.morphStones?.filter((id) => id === itemId).length ?? 0;
    case 'materials':
      return state.materials?.[itemId] ?? 0;
    case 'character_exp':
      return 0;
  }
}

/** Owned stackables for the inventory ledger; wallet currencies stay in the HUD. */
export function listOwnedStackables(state: PlayerState): OwnedStackableItem[] {
  return listItemDefs({ enabledOnly: true })
    .filter((def) => def.kind !== 'currency' && def.kind !== 'ticket')
    .map((def) => ({
      id: def.id,
      kind: def.kind,
      categories: def.categories,
      flow: def.flow,
      count: itemCount(state, def.id),
    }))
    .filter((item) => item.count > 0);
}
