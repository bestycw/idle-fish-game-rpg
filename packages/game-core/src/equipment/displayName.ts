import type { Equipment, WorldPreset } from '../shared/types.js';
import { RARITY_LABELS_EQUIP } from './catalog/rarity.js';
import { skinRarityEquip } from './composeName.js';
import { tEquipSlot } from './equipLocale.js';

/**
 * 装备显示名：生成器写入存档的名字按世界皮命名，这里统一成通用五档品级词。
 * 只改显示，不改存档；特色件、入门装和自定义名字原样返回。
 */
export function equipmentDisplayName(
  item: Pick<Equipment, 'name' | 'rarity' | 'slot' | 'setId' | 'effectAffixId' | 'enhanceLevel'>,
): string {
  for (const preset of ['xianxia', 'wuxia', 'cyberpunk'] as WorldPreset[]) {
    const slot = tEquipSlot(item.slot, preset);
    const legacy = `${skinRarityEquip(item.rarity, preset)}${slot}`;
    if (!item.name.endsWith(legacy)) continue;
    return `${item.name.slice(0, -legacy.length)}${RARITY_LABELS_EQUIP[item.rarity]}${slot}`;
  }
  return item.name;
}
