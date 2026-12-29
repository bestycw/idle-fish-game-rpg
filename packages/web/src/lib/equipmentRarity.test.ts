import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equipmentDisplayName, equipmentRarity, equipmentRarityLabel, equipmentRarityStyle, EQUIPMENT_RARITIES, EQUIPMENT_RARITY_PALETTE } from './equipmentRarity.ts';
import type { Equipment } from '@moyu/game-core';

function luminance(hex: string) {
  const values = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
}

function contrast(a: string, b: string) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}

test('装备使用独立五档名称，不混用伙伴名称', () => {
  assert.deepEqual(EQUIPMENT_RARITIES.map(equipmentRarityLabel), ['普通', '精良', '稀有', '史诗', '传说']);
});

test('未知品级安全降级为普通', () => {
  assert.equal(equipmentRarity('missing'), 'common');
  assert.equal(equipmentRarityLabel(undefined), '普通');
  assert.deepEqual(equipmentRarityStyle('missing'), equipmentRarityStyle('common'));
});

test('五档各有不同的颜色和文字标记，状态不混入品级样式', () => {
  const palettes = EQUIPMENT_RARITIES.map(id => EQUIPMENT_RARITY_PALETTE[id]);
  assert.equal(new Set(palettes.map(p => p.ink)).size, 5);
  assert.equal(new Set(palettes.map(p => p.edge)).size, 5);
  assert.equal(new Set(palettes.map(p => p.short)).size, 5);
  assert.deepEqual(Object.keys(equipmentRarityStyle('epic')).sort(), ['--equip-edge', '--equip-ink', '--equip-tint']);
});

test('旧通用装备名只在展示时统一前缀，不改源装备', () => {
  const item: Equipment = { id: 'old', name: '良品法器', slot: 'weapon', rarity: 'rare',
    enhanceLevel: 0, itemLevel: 1, baseStats: { atk: 7 }, affixes: [], socketCount: 0 };
  Object.freeze(item);
  assert.equal(equipmentDisplayName(item), '稀有法器');
  assert.equal(item.name, '良品法器');
  assert.equal(equipmentDisplayName({ ...item, name: '铁壁·传说袍', rarity: 'legendary', slot: 'chest', setId: 'set_tiebi' }), '铁壁·传说袍');
});

test('特色、入门和自定义名字不会被误改', () => {
  const item: Equipment = { id: 'custom', name: '盾鸣·破盾息', slot: 'weapon', rarity: 'uncommon',
    enhanceLevel: 0, itemLevel: 1, baseStats: { atk: 7 }, affixes: [], socketCount: 0 };
  for (const name of ['盾鸣·破盾息', '入门武器', '良品·逐日刀', '普通人的刀', '史诗之剑']) {
    assert.equal(equipmentDisplayName({ ...item, name }), name);
  }
});

for (const id of EQUIPMENT_RARITIES) {
  test(`${equipmentRarityLabel(id)}：玄墨底文字对比与品级边框均清晰`, () => {
    const palette = EQUIPMENT_RARITY_PALETTE[id];
    for (const surface of [palette.tint, '#13252a', '#0d1c20']) {
      assert.ok(contrast(palette.ink, surface) >= 4.5, `${id} 文字对比 ${contrast(palette.ink, surface).toFixed(2)}`);
    }
    assert.ok(contrast(palette.edge, palette.tint) >= 3, `${id} 边框对比 ${contrast(palette.edge, palette.tint).toFixed(2)}`);
  });
}
