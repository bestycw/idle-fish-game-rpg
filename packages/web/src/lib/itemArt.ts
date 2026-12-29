import { EXP_PILL_IDS, HARD_EXCLUSIVE_GEAR, type EquipSlot, type WorldPreset } from '@moyu/game-core';

const equipmentIcons = {
  weapon: 'weapon-sword', offhand: 'offhand-shield', chest: 'chest-armor', head: 'head-crown',
  hands: 'hands-bracers', legs: 'legs-greaves', feet: 'feet-boot', neck: 'neck-pendant',
  ring1: 'ring-jade', ring2: 'ring-jade', trinket1: 'trinket-jade', trinket2: 'trinket-jade',
} as const satisfies Record<EquipSlot, string>;

const hammerIds = new Set(['hard_wall_slow', 'hard_furnace_mark']);
const hammerNames = new Set(HARD_EXCLUSIVE_GEAR.filter(gear => hammerIds.has(gear.id)).map(gear => gear.name));
const resourceIcons = new Map<string, string>([
  ['gold', 'resource-spirit-stone'],
  ['ticket', 'resource-invitation'],
  ['enhance_stone', 'resource-refining-stone'],
  ['equipment_fragments', 'resource-equipment-scraps'],
  ...EXP_PILL_IDS.map((id): [string, string] => [id, 'resource-exp-pills']),
]);

export function equipmentIcon(slot: EquipSlot, preset?: WorldPreset, itemName?: string, size: 'compact' | 'detail' = 'compact') {
  if (preset !== 'xianxia' || (slot === 'neck' && size === 'compact')) return undefined;
  if (slot === 'weapon' && itemName && hammerNames.has(itemName)) return 'weapon-hammer';
  return equipmentIcons[slot];
}

export function resourceIcon(itemId: string, preset: WorldPreset) {
  return preset === 'xianxia' ? resourceIcons.get(itemId) : undefined;
}
