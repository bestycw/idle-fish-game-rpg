import type { Equipment, EquipSlot, WorldPreset } from '../shared/types.js';
import { RARITY_LABELS_EQUIP } from './catalog/rarity.js';
import { skinRarityEquip } from './composeName.js';
import { tEquipSlot } from './equipLocale.js';

const COMMON_NOUN_BY_SLOT: Record<EquipSlot, string> = {
  weapon: '凡铁兵刃',
  offhand: '木心护盾',
  chest: '素布道衣',
  feet: '粗麻草履',
  trinket1: '素青玉佩',
  trinket2: '粗绳灵符',
  head: '布巾道冠',
  hands: '粗布护腕',
  legs: '素麻绑腿',
  neck: '青绳串珠',
  ring1: '凡铜指环',
  ring2: '素铁戒环',
};

const UNCOMMON_NOUN_BY_SLOT: Record<EquipSlot, string> = {
  weapon: '青锋灵刃',
  offhand: '青铜圆盾',
  chest: '青纹道袍',
  feet: '行云草履',
  trinket1: '碧灵玉佩',
  trinket2: '青木灵坠',
  head: '青莲道冠',
  hands: '灵丝护腕',
  legs: '轻风绑腿',
  neck: '碧玉璎珞',
  ring1: '灵纹青戒',
  ring2: '翠微灵戒',
};

const RARE_NOUN_BY_SLOT: Record<EquipSlot, string> = {
  weapon: '寒星玄刃',
  offhand: '玄铁重盾',
  chest: '玄纹法袍',
  feet: '凌波法履',
  trinket1: '玄光灵佩',
  trinket2: '星纹玉坠',
  head: '星冠法帽',
  hands: '玄金护腕',
  legs: '御灵法裳',
  neck: '星辉璎珞',
  ring1: '玄玉灵戒',
  ring2: '霜华灵戒',
};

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

const NOUN_BY_RARITY = {
  common: COMMON_NOUN_BY_SLOT,
  uncommon: UNCOMMON_NOUN_BY_SLOT,
  rare: RARE_NOUN_BY_SLOT,
  epic: EPIC_NOUN_BY_SLOT,
  legendary: LEGENDARY_NOUN_BY_SLOT,
} as const;

/**
 * 装备显示名：全五档品阶统一映射为国风修仙器名（含套装前缀如「铁壁·玄纹法袍」），
 * 彻底杜绝「精良袍」「铁壁·史诗佩」等系统标签裸奔。特色命名装与起步装原样保留。
 */
export function equipmentDisplayName(
  item: Pick<Equipment, 'name' | 'rarity' | 'slot' | 'setId' | 'effectAffixId' | 'enhanceLevel'>,
): string {
  for (const preset of ['xianxia', 'wuxia', 'cyberpunk'] as WorldPreset[]) {
    const slot = tEquipSlot(item.slot, preset);
    const legacy = `${skinRarityEquip(item.rarity, preset)}${slot}`;
    if (!item.name.endsWith(legacy)) continue;
    const prefix = item.name.slice(0, -legacy.length);
    if (preset === 'xianxia') {
      const noun = NOUN_BY_RARITY[item.rarity]?.[item.slot];
      if (noun) return `${prefix}${noun}`;
    }
    return `${prefix}${RARITY_LABELS_EQUIP[item.rarity]}${slot}`;
  }
  return item.name;
}
