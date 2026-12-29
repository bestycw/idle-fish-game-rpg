import type { Equipment, WorldPreset } from '../shared/types.js';
import { tEquipSlot, tSetName } from './equipLocale.js';

export type ComposeEquipmentNameInput = Pick<
  Equipment,
  'rarity' | 'slot' | 'setId' | 'effectAffixId' | 'enhanceLevel'
>;

/** 历史世界皮用过的品级词；仅用于生成存档里的装备名，不再用于界面显示。 */
const LEGACY_SKIN_RARITY: Record<WorldPreset, Record<Equipment['rarity'], string>> = {
  xianxia: { common: '凡品', uncommon: '精良', rare: '良品', epic: '珍品', legendary: '绝品' },
  wuxia: { common: '凡品', uncommon: '精良', rare: '良品', epic: '珍品', legendary: '绝品' },
  cyberpunk: { common: '民用', uncommon: '改装', rare: '军用', epic: '精英', legendary: '原型' },
};

/** 生成装备时写入存档的名字用世界皮品级词；界面一律通过 equipmentDisplayName 转成通用五档。 */
export function skinRarityEquip(rarity: Equipment['rarity'], preset: WorldPreset = 'xianxia'): string {
  return LEGACY_SKIN_RARITY[preset][rarity];
}

/**
 * 装备显示名（Spine 组合 · Skin 表翻译）。
 * 装等/战力不进名；强化用 UI「+N」展示。
 */
export function composeEquipmentName(
  eq: ComposeEquipmentNameInput,
  preset: WorldPreset = 'xianxia',
): string {
  const setPrefix = eq.setId ? `${tSetName(eq.setId, preset)}·` : '';
  const core = `${skinRarityEquip(eq.rarity, preset)}${tEquipSlot(eq.slot, preset)}`;
  return `${setPrefix}${core}`;
}
