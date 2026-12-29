import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer, loadOrCreatePlayer } from '../save/player.js';
import { createRng } from '../shared/rng.js';
import { SIGNATURE_GEAR, forgeSourceEquipment, generateSourceDrop, getSourceDropProfile, signatureGearForDungeon, naturalSignatureChance } from './sourceLoot.js';
import { GEAR_DUNGEON_DEFS } from '../dungeon/gearDungeons.js';
import { maxRarityForGearTier } from '../dungeon/gearRarityByTier.js';
import { getT3Def, listT3ForSlot } from './catalog/t3.js';
import { tryDisassemble } from './disassemble.js';
import { generateEquipment } from './generate.js';
import { grantDeployedBattleExp } from '../reward/battleExp.js';
import { realityView, syncRealityMilestones } from '../reality/growth.js';
import { grantDungeonReward } from '../dungeon/lootTables.js';
import { equipItem } from './equipment.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle } from '../combat/combat.js';
import { reforgeT3 } from './reforge.js';

it('legacy pursuit settings must not change a dungeon reward', () => {
  const base = createInitialPlayer(7);
  const settings = [
    { dungeonId: 'gear_break_wall', signatureId: 'shield_breath', slot: 'weapon' as const },
    { dungeonId: 'gear_break_wall', setId: 'set_tiebi', slot: 'feet' as const },
    { dungeonId: 'gear_break_wall', slot: 'chest' as const },
  ];
  const withoutId = (item: NonNullable<ReturnType<typeof grantDungeonReward>['loot']>) => {
    const { id: _id, ...properties } = item;
    return properties;
  };
  for (const lootPursuit of settings) {
    for (let i = 0; i < 12; i++) {
      const plain = grantDungeonReward({ ...base, seed: 733 + i }, 'gear_break_wall');
      const legacy = grantDungeonReward({ ...base, seed: 733 + i, lootPursuit }, 'gear_break_wall');
      assert.deepEqual([legacy.loot!, ...legacy.bonusLoot].map(withoutId), [plain.loot!, ...plain.bonusLoot].map(withoutId));
      assert.equal(legacy.state.gold, plain.state.gold);
    }
  }
});

it('natural source signatures are not diluted by random equipment slots', () => {
  const rng = createRng(713);
  let count = 0;
  const names = SIGNATURE_GEAR.filter(def => def.dungeonId === 'gear_break_wall').map(def => def.name);
  for (let i = 0; i < 6000; i++) {
    const item = generateSourceDrop('gear_break_wall', rng, {
      itemLevel: 1, rarityWeights: { common: 62, uncommon: 38 }, setIdChance: 0,
    });
    if (names.includes(item.name as typeof names[number])) count++;
  }
  assert.ok(count > 820 && count < 1100, `natural pool ${count}/6000`);
});

it('the wall source naturally favors its equipment slots while retaining all slots', () => {
  const rng = createRng(941);
  const preferred = new Set(['weapon', 'offhand', 'head', 'chest']);
  const slots = new Set<string>();
  let count = 0;
  for (let i = 0; i < 6000; i++) {
    const item = generateSourceDrop('gear_break_wall', rng, {
      itemLevel: 1, rarityWeights: { common: 62, uncommon: 38 }, setIdChance: 0,
    });
    slots.add(item.slot);
    if (preferred.has(item.slot)) count++;
  }
  assert.equal(slots.size, 12);
  assert.ok(count > 3700 && count < 4250, `wall slots ${count}/6000`);
});

it('loading an old pursuit discards only the target and keeps earned equipment and funds', () => {
  // 先得到当前版本的存档，避免把此测试误当成 v11→v13 的历史装备迁移。
  const base = loadOrCreatePlayer({ load: () => createInitialPlayer(7), save: () => {}, clear: () => {} });
  const item = generateEquipment(createRng(197), 'weapon', { rarity: 'uncommon', itemLevel: 1 });
  const old = { ...base, gold: 333, equipmentFragments: 9, inventory: [...base.inventory, item],
    lootPursuit: { dungeonId: 'gear_break_wall', signatureId: 'shield_breath', slot: 'weapon' as const } };
  const loaded = loadOrCreatePlayer({ load: () => old, save: () => {}, clear: () => {} });
  assert.equal(loaded.lootPursuit, undefined);
  assert.deepEqual(loaded.inventory.find(entry => entry.id === item.id), item);
  assert.equal(loaded.gold, 333);
  assert.equal(loaded.equipmentFragments, 9);
  assert.deepEqual(loaded.characterEquip, base.characterEquip);
});

it('signature catalog effects are implemented and legal for slot', () => {
  for (const def of SIGNATURE_GEAR) {
    assert.ok(getT3Def(def.effectId));
    assert.ok(listT3ForSlot(def.slot).some(effect => effect.id === def.effectId));
  }
});
it('natural pool members remain random and their slot and rarity boundaries are valid', () => {
  const rng = createRng(713), counts = { weapon: 0, chest: 0 };
  for (let i = 0; i < 2000; i++) {
    const item = generateSourceDrop('gear_break_wall', rng, {
      itemLevel: 1, rarityWeights: { common: 62, uncommon: 38 }, setIdChance: 0,
    });
    assert.ok(['common', 'uncommon'].includes(item.rarity));
    if (item.name === '盾鸣·破盾息') {
      counts.weapon++;
      assert.equal(item.slot, 'weapon');
      assert.equal(item.effectAffixId, 'fx_shield_qi');
    } else if (item.name === '盾鸣·先手结界') {
      counts.chest++;
      assert.equal(item.slot, 'chest');
      assert.equal(item.effectAffixId, 'fx_start_shield');
    }
  }
  assert.ok(counts.weapon > 100 && counts.weapon < 235, String(counts.weapon));
  assert.ok(counts.chest > 100 && counts.chest < 235, String(counts.chest));
});
it('forging consumes exactly fragments, rejects locked sources and insufficient funds', () => {
  const base = createInitialPlayer(7);
  const state = { ...base, equipmentFragments: 16 };
  const result = forgeSourceEquipment(state, 'gear_break_wall', 'weapon', { signatureId: 'shield_breath' });
  assert.ok(result.ok);
  assert.equal(result.state.equipmentFragments, 0);
  assert.equal(result.state.gold, state.gold);
  assert.equal(result.state.lootPursuit, undefined);
  assert.equal(result.item?.rarity, 'uncommon');
  assert.equal(forgeSourceEquipment(base, 'gear_break_wall', 'weapon', { signatureId: 'shield_breath' }).ok, false);
  assert.equal(forgeSourceEquipment(state, 'gear_arrow_lane', 'weapon', { signatureId: 'bleeding_edge' }).ok, false);
  assert.equal(forgeSourceEquipment(state, 'gear_break_wall', 'chest', { signatureId: 'shield_breath' }).ok, false);
  const set = forgeSourceEquipment(state, 'gear_break_wall', 'chest', { setId: 'set_tiebi' });
  assert.ok(set.ok);
  if (set.ok) assert.equal(set.item?.setId, 'set_tiebi');
});
it('starter equipment cannot supply fragments, earned equipment can', () => {
  const base = createInitialPlayer(7);
  const item = generateEquipment(createRng(7), 'weapon', { rarity: 'uncommon' });
  const starter = { ...item, id: 'kit_test' };
  assert.equal(tryDisassemble({ ...base, inventory: [starter] }, starter.id).state.equipmentFragments, 0);
  assert.equal(tryDisassemble({ ...base, inventory: [item] }, item.id).state.equipmentFragments, 2);
});
it('legacy reality preparation no longer alters experience and is refunded once', () => {
  const base = createInitialPlayer(7);
  const old = { ...base, realityGrowth: {
    milestones: [], progress: 0, facilities: ['desk' as const], timeChances: 0,
    victoryRemainder: 0, victoryCount: 0, recentLinks: [],
    preparation: { kind: 'study' as const, targetId: 'hero' },
  } };
  assert.deepEqual(grantDeployedBattleExp(old, 20).partyRows, grantDeployedBattleExp(base, 20).partyRows);
  const migrated = syncRealityMilestones(old);
  assert.equal(realityView(migrated).timeChances, 1);
  assert.equal(realityView(syncRealityMilestones(migrated)).timeChances, 1);
  assert.equal(migrated.realityGrowth?.preparation, undefined);
});

it('source set preference preserves the generic set chance and other sets', () => {
  const rng = createRng(9183);
  const sets = new Map<string, number>();
  let generic = 0, totalSets = 0;
  for (let i = 0; i < 10000; i++) {
    const item = generateSourceDrop('gear_break_wall', rng, {
      itemLevel: 1, rarityWeights: { common: 62, uncommon: 38 },
      setIdChance: .08, setIdWeights: [
        { id: 'set_tiebi', weight: 2 }, { id: 'set_pojun', weight: 2 }, { id: 'set_jishi', weight: 1 },
      ],
    });
    if (SIGNATURE_GEAR.some(def => def.name === item.name)) continue;
    generic++;
    if (item.setId) {
      totalSets++;
      sets.set(item.setId, (sets.get(item.setId) ?? 0) + 1);
    }
  }
  assert.ok(totalSets / generic > .065 && totalSets / generic < .095, `sets ${totalSets}/${generic}`);
  assert.ok((sets.get('set_tiebi') ?? 0) / totalSets > .6);
  assert.ok((sets.get('set_tiebi') ?? 0) / totalSets < .8, `本线套装占比 ${(sets.get('set_tiebi') ?? 0) / totalSets}`);
  assert.equal(sets.size, 3);
});

it('source directions differ and are inherited by higher difficulty', () => {
  assert.notDeepEqual(getSourceDropProfile('gear_break_wall')?.preferredSlots, getSourceDropProfile('gear_arrow_lane')?.preferredSlots);
  assert.deepEqual(getSourceDropProfile('gear_wall_hard'), getSourceDropProfile('gear_break_wall'));
  assert.equal(getSourceDropProfile('not_a_gear_dungeon'), undefined);
});

it('higher difficulty keeps the source signatures, adds one hard exclusive and uses higher-tier random rarity', () => {
  assert.deepEqual(signatureGearForDungeon('gear_wall_hard').filter(def => !def.hardExclusive), signatureGearForDungeon('gear_break_wall'));
  assert.equal(naturalSignatureChance('gear_wall_hard'), .26);
  const rng = createRng(932);
  let signatures = 0;
  let rareSignatures = 0;
  for (let i = 0; i < 1800; i++) {
    const item = generateSourceDrop('gear_wall_hard', rng, { itemLevel: 22, rarityWeights: { uncommon: 42, rare: 58 } });
    if (!SIGNATURE_GEAR.some(def => def.name === item.name)) continue;
    signatures++;
    assert.ok(['uncommon', 'rare'].includes(item.rarity));
    if (item.rarity === 'rare') rareSignatures++;
    assert.equal(item.setId, undefined);
    assert.ok(item.effectAffixId);
  }
  assert.ok(signatures > 200);
  assert.ok(rareSignatures > 80);
  const exclusive = signatureGearForDungeon('gear_wall_hard').find(def => def.hardExclusive)!;
  let exclusiveDrops = 0;
  for (let i = 0; i < 6000; i++) {
    const item = generateSourceDrop('gear_wall_hard', createRng(500000 + i), { itemLevel: 22, rarityWeights: { uncommon: 42, rare: 58 } });
    if (item.name !== exclusive.name) continue;
    exclusiveDrops++;
    assert.equal(item.rarity, 'rare');
    assert.equal(item.effectAffixId, exclusive.effectId);
  }
  assert.ok(exclusiveDrops / 6000 > .07 && exclusiveDrops / 6000 < .13, `困难专属掉率 ${exclusiveDrops / 6000}`);
});

it('all gear difficulty rarity caps and guaranteed equipment are retained', () => {
  const order = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const base = createInitialPlayer(7);
  for (const dungeon of GEAR_DUNGEON_DEFS) {
    const max = order.indexOf(maxRarityForGearTier(dungeon.tier));
    for (let i = 0; i < 40; i++) {
      const result = grantDungeonReward({ ...base, chapterCleared: 8, seed: 1933 + i }, dungeon.id);
      assert.ok(result.loot);
      for (const item of [result.loot!, ...result.bonusLoot]) {
        assert.ok(order.indexOf(item.rarity) <= max, `${dungeon.id}/${item.rarity}`);
      }
    }
  }
});

it('earned scraps forge a signature whose actual combat hook works', () => {
  let state = createInitialPlayer(7);
  for (let i = 0; i < 24 && (state.equipmentFragments ?? 0) < 16; i++) {
    const reward = grantDungeonReward(state, 'gear_break_wall');
    state = reward.state;
    for (const item of [reward.loot, ...reward.bonusLoot]) {
      if (!item) continue;
      const dismantled = tryDisassemble(state, item.id);
      assert.ok(dismantled.ok);
      state = dismantled.state;
    }
  }
  assert.ok((state.equipmentFragments ?? 0) >= 16);
  const crafted = forgeSourceEquipment(state, 'gear_break_wall', 'chest', {
    signatureId: 'first_barrier',
  });
  assert.ok(crafted.ok && crafted.item);
  if (!crafted.item) return;
  const worn = equipItem(crafted.state, crafted.item.id, 'hero');
  const hero = buildPlayerParty(worn).find(unit => unit.templateId === 'hero')!;
  assert.ok(hero.effectAffixIds?.includes('fx_start_shield'));
  const battle = createBattle(buildPlayerParty(worn), 31, 0);
  assert.ok(battle.player.units.find(unit => unit.templateId === 'hero')!.shield > 0);
  assert.equal(reforgeT3({ ...worn, gold: 9999, enhanceStones: 99 }, crafted.item.id).ok, false);
});
