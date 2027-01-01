import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPlayer, type Equipment } from '@moyu/game-core';
import { equipmentDeltaRows, equipmentWearReason } from './equipmentComparison.ts';

function equipment(): Equipment {
  return {
    id: 'test-drop', name: '测试装备', slot: 'weapon', rarity: 'uncommon',
    itemLevel: 1, enhanceLevel: 0, baseStats: { atk: 7, maxHp: 15 },
    affixes: [{ defId: 'test-crit-dmg', name: '暴伤', stat: 'critDmgRating', value: 3 }],
    rareAffixes: [{ defId: 'test-lifesteal', name: '吸血', stat: 'lifesteal', value: .03 }],
    socketCount: 0,
  };
}

test('比较包含暴伤和小数百分比，不漏掉构筑属性', () => {
  const rows = equipmentDeltaRows(equipment());
  assert.equal(rows.find(row => row.key === 'critDmgRating')?.text, '+3');
  assert.equal(rows.find(row => row.key === 'lifesteal')?.text, '+3%');
  assert.equal(rows.some(row => row.key === 'dodge'), false);
});

test('同槽相减，显示负值且相同属性不重复显示', () => {
  const item = equipment();
  const current = { ...item, baseStats: { atk: 8, maxHp: 15 } };
  assert.deepEqual(equipmentDeltaRows(item, current).map(row => [row.key, row.text]), [['atk', '-10']]);
});

test('已被其他角色穿戴的掉落不能显示成可穿戴', () => {
  const player = createInitialPlayer(101);
  const item = equipment();
  player.inventory = [...player.inventory, item];
  player.characterEquip = { ...player.characterEquip, holder: { weapon: item.id } };
  assert.match(equipmentWearReason(player, item, 'hero'), /已穿戴此件/);
});

test('自己已穿戴不产生他人占用提示，失去物品后阻止继续穿戴', () => {
  const player = createInitialPlayer(101);
  const item = equipment();
  player.inventory = [...player.inventory, item];
  player.characterEquip = { ...player.characterEquip, hero: { weapon: item.id } };
  assert.equal(equipmentWearReason(player, item, 'hero'), '');
  player.inventory = player.inventory.filter(entry => entry.id !== item.id);
  assert.match(equipmentWearReason(player, item, 'hero'), /已不在行囊/);
});
