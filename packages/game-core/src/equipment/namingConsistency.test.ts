import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRng } from '../shared/rng.js';
import { generateEquipment } from './generate.js';
import { equipmentDisplayName } from './displayName.js';
import { tRarityEquip, tSetName } from './equipLocale.js';
import { composeEquipmentName } from './composeName.js';
import { gearLootRarityMix } from '../dungeon/gearRarityByTier.js';
import { GEAR_DUNGEON_DEFS } from '../dungeon/gearDungeons.js';

test('装备品级名只有一套通用五档，不随世界皮变化', () => {
  const expected = { common: '普通', uncommon: '精良', rare: '稀有', epic: '史诗', legendary: '传说' } as const;
  for (const preset of ['xianxia', 'wuxia', 'cyberpunk'] as const) {
    for (const [rarity, label] of Object.entries(expected)) assert.equal(tRarityEquip(rarity as keyof typeof expected, preset), label);
  }
});

test('掉落品级占比的标签与界面品级名一致', () => {
  for (const def of GEAR_DUNGEON_DEFS) {
    for (const entry of gearLootRarityMix(def, 'cyberpunk')) assert.equal(entry.label, tRarityEquip(entry.rarity));
  }
});

test('显示名把存档里的世界皮品级前缀统一为国风修仙器名或通用五档，不改特色件与入门装', () => {
  const item = generateEquipment(createRng(5), 'weapon', { rarity: 'rare', itemLevel: 19, setIdChance: 0 });
  assert.equal(item.name, composeEquipmentName(item, 'xianxia'));
  assert.equal(equipmentDisplayName(item), '寒星玄刃');
  const cyber = { ...item, name: composeEquipmentName(item, 'cyberpunk') };
  assert.equal(equipmentDisplayName(cyber), '稀有主模块');
  const setItem = { ...item, setId: 'set_tiebi', name: composeEquipmentName({ ...item, setId: 'set_tiebi' }, 'xianxia') };
  assert.equal(equipmentDisplayName(setItem), `${tSetName('set_tiebi')}·寒星玄刃`);
  for (const name of ['盾鸣·破盾息', '入门武器', '重关·凝滞锤']) assert.equal(equipmentDisplayName({ ...item, name }), name);
});
