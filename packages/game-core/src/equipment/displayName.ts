import type { Equipment, EquipSlot, WorldPreset } from '../shared/types.js';
import { RARITY_LABELS_EQUIP } from './catalog/rarity.js';
import { skinRarityEquip } from './composeName.js';
import { tEquipSlot } from './equipLocale.js';

const EPIC_NOUN_BY_SLOT: Record<EquipSlot, string> = {
  weapon: '玄霜法器',
  offhand: '镇岳灵盾',
  chest: '紫霄法袍',
  feet: '踏云云履',
  trinket1: '太虚玉佩',
  trinket2: '赤霄灵佩',
  head: '清微道冠',
  hands: '碎星护腕',
  legs: '御风法裳',
  neck: '明光璎珞',
  ring1: '青冥灵戒',
  ring2: '沧澜灵戒',
};

const LEGENDARY_NOUN_BY_SLOT: Record<EquipSlot, string> = {
  weapon: '太阿仙器',
  offhand: '玄黄宝盾',
  chest: '混元仙袍',
  feet: '缩地云履',
  trinket1: '鸿蒙仙佩',
  trinket2: '乾坤宝佩',
  head: '九霄仙冠',
  hands: '摘星仙腕',
  legs: '凌波仙裳',
  neck: '灵枢璎珞',
  ring1: '星辰仙戒',
  ring2: '无极宝戒',
};

/**
 * 装备显示名：生成器写入存档的名字按世界皮命名，这里统一成通用五档品级词。
 * 只改显示，不改存档；特色件、入门装和自定义名字原样返回；无套装的史诗/传说使用国风器名（避免与品阶角标重复）。
 */
export function equipmentDisplayName(
  item: Pick<Equipment, 'name' | 'rarity' | 'slot' | 'setId' | 'effectAffixId' | 'enhanceLevel'>,
): string {
  for (const preset of ['xianxia', 'wuxia', 'cyberpunk'] as WorldPreset[]) {
    const slot = tEquipSlot(item.slot, preset);
    const legacy = `${skinRarityEquip(item.rarity, preset)}${slot}`;
    if (!item.name.endsWith(legacy)) continue;
    const prefix = item.name.slice(0, -legacy.length);
    if (!prefix && !item.setId && preset === 'xianxia') {
      if (item.rarity === 'epic') {
        return EPIC_NOUN_BY_SLOT[item.slot];
      }
      if (item.rarity === 'legendary') {
        return LEGENDARY_NOUN_BY_SLOT[item.slot];
      }
    }
    return `${prefix}${RARITY_LABELS_EQUIP[item.rarity]}${slot}`;
  }
  return item.name;
}
