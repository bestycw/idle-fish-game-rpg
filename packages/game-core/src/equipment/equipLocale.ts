import type { EquipSlot, Rarity, WorldPreset } from '../shared/types.js';
import { RARITY_LABELS_EQUIP } from './catalog/rarity.js';
import { SLOT_NAMES } from './catalog/slots.js';
import { getSetDef } from './sets.js';

type SlotTable = Record<EquipSlot, string>;

const SLOT_NEUTRAL = SLOT_NAMES;

const SLOT_XIANXIA: SlotTable = {
  weapon: '法器',
  offhand: '灵盾',
  head: '冠',
  chest: '袍',
  hands: '护腕',
  feet: '履',
  legs: '裙',
  neck: '璎珞',
  ring1: '灵戒',
  ring2: '灵戒',
  trinket1: '佩',
  trinket2: '佩',
};

const SLOT_WUXIA: SlotTable = {
  weapon: '兵刃',
  offhand: '护符',
  head: '冠',
  chest: '衣',
  hands: '护腕',
  feet: '靴',
  legs: '裤',
  neck: '坠',
  ring1: '指环',
  ring2: '指环',
  trinket1: '饰物',
  trinket2: '饰物',
};

const SLOT_CYBER: SlotTable = {
  weapon: '主模块',
  offhand: '副模块',
  head: '神经罩',
  chest: '装甲',
  hands: '手套',
  feet: '推进',
  legs: '腿甲',
  neck: '接口',
  ring1: '芯片',
  ring2: '芯片',
  trinket1: '插件',
  trinket2: '插件',
};

const SET_SKIN: Record<WorldPreset, Record<string, string>> = {
  xianxia: {
    set_pojun: '破军',
    set_tiebi: '铁壁',
    set_jishi: '济世',
    set_suoxin: '锁心',
  },
  wuxia: {
    set_pojun: '破军',
    set_tiebi: '铁壁',
    set_jishi: '济世',
    set_suoxin: '锁心',
  },
  cyberpunk: {
    set_pojun: '突击协议',
    set_tiebi: '堡垒协议',
    set_jishi: '续行协议',
    set_suoxin: '静默协议',
  },
};

const SLOT_BY_PRESET: Record<WorldPreset, SlotTable> = {
  xianxia: SLOT_XIANXIA,
  wuxia: SLOT_WUXIA,
  cyberpunk: SLOT_CYBER,
};

export function tEquipSlot(slot: EquipSlot, preset: WorldPreset = 'xianxia'): string {
  const table = SLOT_BY_PRESET[preset] ?? SLOT_XIANXIA;
  return table[slot] ?? SLOT_NEUTRAL[slot] ?? slot;
}

/** 装备品级名：只有一套通用五档，不随世界皮变化，避免同一件装备在不同页面叫法不同。 */
export function tRarityEquip(rarity: Rarity, _preset: WorldPreset = 'xianxia'): string {
  return RARITY_LABELS_EQUIP[rarity] ?? rarity;
}

export function tSetName(setId: string, preset: WorldPreset = 'xianxia'): string {
  const skin = SET_SKIN[preset]?.[setId];
  if (skin) return skin;
  return getSetDef(setId)?.name ?? setId;
}
