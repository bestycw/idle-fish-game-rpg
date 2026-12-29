import type { PlayerState } from '../shared/types.js';
import { createRng } from '../shared/rng.js';
import { generateEquipment } from './generate.js';
import { softenStarterItem } from './starterKit.js';
import { equipItem } from './equipment.js';

export const OPENING_TECHNIQUES = {
  purge: { name: '试炼剑·破灵', effectId: 'fx_purge_hit', label: '破盾', target: 'gear_break_wall',
    detail: '命中带盾的敌人时驱散护盾，每回合最多一次。' },
  antiheal: { name: '试炼剑·封生', effectId: 'fx_skill_heal_block', label: '禁疗', target: 'gear_oil_well',
    detail: '伤害技能命中时有 35% 概率禁疗 2 回合；医士改给其他人治疗不受影响。' },
} as const;

export function canChooseOpeningTechnique(player: PlayerState) {
  return player.chapterCleared < 2 && !player.openingTechnique && player.battleSession?.phase !== 'running'
    && player.roster.hero?.owned === true;
}

/** 两件底子完全一致；选择不占体力、不改随机池，也不会拿走旧武器。 */
export function chooseOpeningTechnique(player: PlayerState, key: keyof typeof OPENING_TECHNIQUES) {
  if (!canChooseOpeningTechnique(player) || (key !== 'purge' && key !== 'antiheal')) return null;
  const def = OPENING_TECHNIQUES[key];
  const item = { ...softenStarterItem(generateEquipment(createRng(1807), 'weapon', { itemLevel: 1, rarity: 'common' })),
    id: 'opening_technique_weapon', name: def.name, effectAffixId: def.effectId };
  if (player.inventory.some(row => row.id === item.id)) return null;
  const next = { ...player, openingTechnique: key, inventory: [...player.inventory, item] };
  return equipItem(next, item.id, 'hero');
}
