import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itemLevelForGearTier } from './gearDungeons.js';
import { grantDungeonReward } from './lootTables.js';
import { createInitialPlayer } from '../save/player.js';
import { canWearEquipment } from '../equipment/wear.js';
import { itemLevelBandForChapter } from '../equipment/catalog/rarity.js';
import { forgeSourceEquipment, SIGNATURE_GEAR } from '../equipment/sourceLoot.js';
import type { Equipment } from '../shared/types.js';
import { gearDungeonGrowthReadout, expectedEquipmentCount } from './gearGrowth.js';
import { createUnitFromTemplate } from '../character/factory.js';
import { getTemplate } from '../character/templates.js';

const itemAt = (itemLevel: number): Equipment => ({ id: 'wear-test', name: '门槛测试', slot: 'weapon',
  rarity: 'rare', itemLevel, baseStats: {}, affixes: [], enhanceLevel: 0, socketCount: 0 });

test('early source progression stays wearable in the first realm, without changing old generic bands', () => {
  assert.equal(itemLevelForGearTier(0, 0, 'normal'), 1);
  assert.equal(itemLevelForGearTier(1, 0, 'normal'), 7);
  assert.equal(itemLevelForGearTier(2, 0, 'hard'), 19);
  assert.deepEqual(itemLevelBandForChapter(2), { min: 41, max: 60 });
  assert.equal(canWearEquipment(itemAt(47), 0), false);
  assert.equal(canWearEquipment(itemAt(47), 3), false);
  assert.equal(canWearEquipment(itemAt(47), 4), true);
});

test('new isolated hard rewards use the fixed source level and preserve existing equipment and input state', () => {
  const player = createInitialPlayer(7);
  player.chapterCleared = 3;
  const old: Equipment = { ...itemAt(47), id: 'old47', name: '旧金丹装备', baseStats: { atk: 9 } };
  player.inventory = [...player.inventory, old];
  const before = structuredClone(player);
  const reward = grantDungeonReward(player, 'gear_wall_hard'); // 隔离生成检查，不代表实际通关。
  assert.equal(reward.loot!.itemLevel, 19);
  assert.ok(canWearEquipment(reward.loot!, 0));
  assert.deepEqual(reward.state.inventory.find(item => item.id === old.id), old);
  assert.deepEqual(player, before);
});

test('source loot level does not follow current farthest region, node or hero realm', () => {
  const initial = { ...createInitialPlayer(7), chapterCleared: 3, chapterNodeIndex: 0 };
  const advanced = { ...initial, chapterCleared: 10, chapterNodeIndex: 999, roster: {
    ...initial.roster, hero: { ...initial.roster.hero!, level: 90, breakthroughTier: 6 },
  } };
  const a = grantDungeonReward(initial, 'gear_wall_hard'), b = grantDungeonReward(advanced, 'gear_wall_hard');
  assert.equal(a.loot!.itemLevel, 19);
  assert.equal(a.loot!.itemLevel, b.loot!.itemLevel);
  assert.deepEqual(a.loot!.baseStats, b.loot!.baseStats);
  assert.deepEqual(a.loot!.affixes, b.loot!.affixes);
});

test('same-source normal forge uses the same progression anchor as new drops', () => {
  const player = { ...createInitialPlayer(7), chapterCleared: 3, equipmentFragments: 100 };
  const def = SIGNATURE_GEAR.find(entry => entry.dungeonId === 'gear_shield_vault')!;
  const forged = forgeSourceEquipment(player, def.dungeonId, def.slot, { signatureId: def.id });
  assert.ok(forged.ok && forged.item);
  assert.equal(forged.item.itemLevel, 7);
  assert.ok(canWearEquipment(forged.item, 0));
});

test('later source bands remain fixed, ordered and capped rather than adapting to players', () => {
  for (let scale = 0; scale <= 20; scale++) {
    const band = Math.min(4, Math.floor(scale / 3));
    for (const tier of ['normal', 'hard', 'hell', 'rift'] as const) {
      const level = itemLevelForGearTier(scale, 0, tier);
      assert.ok(level >= band * 20 + 1 && level <= Math.min(100, band * 20 + 20), `${scale}/${tier}/${level}`);
    }
    assert.ok(itemLevelForGearTier(scale, 0, 'hard') >= itemLevelForGearTier(scale, 0, 'normal'));
  }
});

test('legacy node parameter cannot move a fixed source anchor', () => {
  for (const node of [0, 1, 9, 999, NaN]) {
    assert.equal(itemLevelForGearTier(1, node, 'normal'), 7);
    assert.equal(itemLevelForGearTier(2, node, 'hard'), 19);
  }
});

test('base expected equipment count matches independent additions gated only by the first success', () => {
  assert.equal(expectedEquipmentCount([1, .22, .06]), 1.28);
  assert.equal(expectedEquipmentCount([1, .38, .12, .03]), 1.53);
  assert.equal(expectedEquipmentCount([.5, .5, .1]), .8);
  assert.equal(expectedEquipmentCount([1, .22, 0, .9]), 1.22);
  assert.equal(expectedEquipmentCount([]), 0);
});

test('source readout uses actual wear-band eligibility and remains readonly without runtime uids', () => {
  const player = createInitialPlayer(7);
  player.roster.hero = { ...player.roster.hero!, breakthroughTier: 3 };
  const before = structuredClone(player), uid = createUnitFromTemplate(getTemplate('hero')!, 2);
  const hard = gearDungeonGrowthReadout(player, 'gear_wall_hard')!;
  assert.equal(hard.itemLevel, 19);
  assert.equal(hard.expectedEquipment, 1.53);
  assert.deepEqual(hard.experience, [34, 34]);
  assert.equal(hard.eligibleCount, hard.partyCount);
  const rift = gearDungeonGrowthReadout(player, 'gear_warden_rift')!;
  assert.equal(rift.wearLabel, '金丹');
  assert.ok(!rift.eligibleIds.includes('hero'), '融合tier3还不能穿金丹档装备');
  assert.equal(gearDungeonGrowthReadout(player, 'missing'), null);
  assert.deepEqual(player, before);
  const next = createUnitFromTemplate(getTemplate('hero')!, 2);
  assert.equal(Number(next.uid.split('_').at(-1)), Number(uid.uid.split('_').at(-1)) + 1);
  player.roster.hero.breakthroughTier = 4;
  assert.ok(gearDungeonGrowthReadout(player, 'gear_warden_rift')!.eligibleIds.includes('hero'));
});
