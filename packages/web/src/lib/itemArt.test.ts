import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { EQUIP_SLOTS, EXP_PILL_IDS, HARD_EXCLUSIVE_GEAR } from '@moyu/game-core';
import { equipmentIcon, resourceIcon } from './itemArt';

test('仙侠装备槽都能找到实际图档，细项坠只在检视使用', () => {
  for (const slot of EQUIP_SLOTS) {
    const icon = equipmentIcon(slot, 'xianxia', undefined, 'detail');
    assert.ok(icon);
    assert.ok(existsSync(new URL(`../../public/art/items/${icon}.webp`, import.meta.url)));
  }
  assert.equal(equipmentIcon('neck', 'xianxia'), undefined);
  assert.equal(equipmentIcon('ring1', 'xianxia'), equipmentIcon('ring2', 'xianxia'));
  assert.equal(equipmentIcon('trinket1', 'xianxia'), equipmentIcon('trinket2', 'xianxia'));
});

test('两件真实专属锤才使用锤图，其他武器使用通用图', () => {
  for (const gear of HARD_EXCLUSIVE_GEAR.filter(gear => gear.slot === 'weapon')) {
    assert.equal(equipmentIcon(gear.slot, 'xianxia', gear.name),
      ['hard_wall_slow', 'hard_furnace_mark'].includes(gear.id) ? 'weapon-hammer' : 'weapon-sword');
  }
  assert.equal(equipmentIcon('weapon', 'xianxia'), 'weapon-sword');
  assert.equal(equipmentIcon('weapon', 'xianxia', '随机武器'), 'weapon-sword');
});

test('未接入的题材以及未配图资源不会错用仙侠图', () => {
  for (const preset of ['cyberpunk', 'wuxia', undefined] as const) {
    assert.equal(equipmentIcon('weapon', preset, '重关·凝滞锤'), undefined);
  }
  assert.equal(resourceIcon('gold', 'xianxia'), 'resource-spirit-stone');
  assert.equal(resourceIcon('gold', 'cyberpunk'), undefined);
  assert.equal(resourceIcon('stardust', 'xianxia'), undefined);
});

test('材料图与真实物资匹配，淬灵石不复用灵石，四档经验丹共享图形', () => {
  const mapped = {
    gold: 'resource-spirit-stone', ticket: 'resource-invitation',
    enhance_stone: 'resource-refining-stone', equipment_fragments: 'resource-equipment-scraps',
  };
  assert.equal(new Set(Object.values(mapped)).size, 4);
  for (const [id, icon] of Object.entries(mapped)) {
    assert.equal(resourceIcon(id, 'xianxia'), icon);
    assert.equal(resourceIcon(id, 'wuxia'), undefined);
    assert.equal(resourceIcon(id, 'cyberpunk'), undefined);
    assert.ok(existsSync(new URL(`../../public/art/items/${icon}.webp`, import.meta.url)));
  }
  for (const id of EXP_PILL_IDS) assert.equal(resourceIcon(id, 'xianxia'), 'resource-exp-pills');
  assert.ok(existsSync(new URL('../../public/art/items/resource-exp-pills.webp', import.meta.url)));
  assert.equal(resourceIcon('character_exp', 'xianxia'), undefined);
});
