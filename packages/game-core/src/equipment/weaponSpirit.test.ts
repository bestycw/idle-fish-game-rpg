import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import {
  brewMirrorBait, clearMirrorBait, forgeWeaponSpirit, dismissWeaponSpirit, rebindWeaponSpirit, weaponSpiritCandidates,
  MIRROR_BAIT_HERB_ID, SPIRIT_ORE_ID,
} from './weaponSpirit.js';
import type { PlayerState } from '../shared/types.js';
import { equipItem } from './equipment.js';
import { grantDungeonReward } from '../dungeon/lootTables.js';
import { benchUnit, placeUnit } from '../formation/formation.js';
import { loadOrCreatePlayer } from '../save/player.js';

function weapon(id: string) {
  return { id, name: '旧法器', slot: 'weapon' as const, rarity: 'rare' as const, itemLevel: 4,
    baseStats: { atk: 10 }, affixes: [], enhanceLevel: 0, socketCount: 0 as const };
}

function playerWithHuangzhong(seed: number): PlayerState {
  const player = createInitialPlayer(seed);
  return { ...player, roster: {
    ...player.roster,
    huangzhong: { ...player.roster.huangzhong!, owned: true },
  } };
}

test('影铸消耗一块留影矿，保留旧武器，可绑定上阵者并免费收回', () => {
  const item = weapon('idle-weapon');
  const player: PlayerState = { ...createInitialPlayer(7), inventory: [item],
    formation: { hero: 2, huangzhong: 8 }, materials: { mat_ore_spirit: 1 } };
  const result = forgeWeaponSpirit(player, item.id, 'hero');
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.weaponSpirit, { itemId: item.id, ownerId: 'hero' });
  assert.equal(result.state.materials?.mat_ore_spirit, 0);
  assert.equal(result.state.inventory[0]?.id, item.id);
  assert.equal(equipItem(result.state,item.id,'hero'),result.state);
  assert.equal(dismissWeaponSpirit(result.state).weaponSpirit, undefined);
});

test('影铸拒绝穿戴或收藏武器、未上阵绑定者和战斗中加工', () => {
  const item = weapon('idle-weapon');
  const base: PlayerState = { ...createInitialPlayer(7), inventory: [item],
    formation: { hero: 2 }, materials: { mat_ore_spirit: 2 } };
  assert.equal(forgeWeaponSpirit({ ...base, characterEquip: { hero: { weapon: item.id } } }, item.id, 'hero').ok, false);
  assert.equal(forgeWeaponSpirit({ ...base, inventory: [{ ...item, favorite: true }] }, item.id, 'hero').ok, false);
  assert.equal(forgeWeaponSpirit(base, item.id, 'not-deployed').ok, false);
  assert.equal(forgeWeaponSpirit({ ...base, battleSession: {} as never }, item.id, 'hero').ok, false);
  assert.equal(weaponSpiritCandidates({ ...base, inventory: [{ ...item, favorite: true }] }).length, 0);
});

test('影铸武器可免费改绑其他上阵伙伴，收回不返还留影矿', () => {
  const item = weapon('idle-weapon');
  const player: PlayerState = { ...playerWithHuangzhong(7), inventory: [item],
    formation: { hero: 2, huangzhong: 8 }, materials: { [SPIRIT_ORE_ID]: 2 } };
  const forged = forgeWeaponSpirit(player, item.id, 'hero');
  assert.equal(forged.ok, true);
  assert.equal(forged.state.materials?.[SPIRIT_ORE_ID], 1);

  const rebound = rebindWeaponSpirit(forged.state, 'huangzhong');
  assert.equal(rebound.ok, true);
  assert.deepEqual(rebound.state.weaponSpirit, { itemId: item.id, ownerId: 'huangzhong' });
  assert.equal(rebound.state.materials?.[SPIRIT_ORE_ID], 1);
  assert.equal(rebindWeaponSpirit({...forged.state, battleSession: {} as never}, 'huangzhong').ok, false);
  assert.equal(dismissWeaponSpirit(rebound.state).weaponSpirit, undefined);
  assert.equal(dismissWeaponSpirit(rebound.state).materials?.[SPIRIT_ORE_ID], 1);
});

test('绑定伙伴下阵或换位后，影铸仍保留绑定并在重新上阵后生效', () => {
  const item = weapon('idle-weapon');
  const player: PlayerState = { ...playerWithHuangzhong(7), inventory: [item],
    formation: { hero: 2, huangzhong: 8 }, materials: { [SPIRIT_ORE_ID]: 1 } };
  const forged = forgeWeaponSpirit(player, item.id, 'huangzhong');
  assert.equal(forged.ok, true);
  const benched = benchUnit(forged.state, 'huangzhong');
  assert.equal(benched.formation.huangzhong, undefined);
  assert.deepEqual(benched.weaponSpirit, { itemId: item.id, ownerId: 'huangzhong' });
  const redeployed = placeUnit(benched, 'huangzhong', 7);
  assert.deepEqual(redeployed.weaponSpirit, { itemId: item.id, ownerId: 'huangzhong' });
});

test('读档时清除不存在的影铸引用，并保留有效绑定与镜饵', () => {
  const item = weapon('idle-weapon');
  const player: PlayerState = { ...playerWithHuangzhong(8), inventory: [item],
    formation: { hero: 2, huangzhong: 8 },
    weaponSpirit: { itemId: item.id, ownerId: 'huangzhong' },
    mirrorBait: { itemId: item.id } };
  const restored = loadOrCreatePlayer({ load: () => structuredClone(player), save() {}, clear() {} });
  assert.deepEqual(restored.weaponSpirit, player.weaponSpirit);
  assert.deepEqual(restored.mirrorBait, player.mirrorBait);

  const missingOwner = loadOrCreatePlayer({
    load: () => ({ ...structuredClone(player), weaponSpirit: { itemId: item.id, ownerId: 'not-deployed' } }),
    save() {}, clear() {},
  });
  assert.equal(missingOwner.weaponSpirit, undefined);
  assert.deepEqual(missingOwner.mirrorBait, player.mirrorBait);

  const missingItem = loadOrCreatePlayer({
    load: () => ({ ...structuredClone(player), inventory: [], weaponSpirit: { itemId: 'missing', ownerId: 'hero' },
      mirrorBait: { itemId: 'missing' } }),
    save() {}, clear() {},
  });
  assert.equal(missingItem.weaponSpirit, undefined);
  assert.equal(missingItem.mirrorBait, undefined);
});

test('镜饵复用已影铸武器，只消耗灵草制作单场准备，使用后清除', () => {
  const item = weapon('idle-weapon');
  const player: PlayerState = { ...createInitialPlayer(8), inventory: [item],
    weaponSpirit: { itemId: item.id, ownerId: 'hero' },
    materials: { [SPIRIT_ORE_ID]: 2, [MIRROR_BAIT_HERB_ID]: 4 } };
  const brewed = brewMirrorBait(player);
  assert.equal(brewed.ok, true);
  assert.deepEqual(brewed.state.mirrorBait, { itemId: item.id });
  assert.deepEqual(brewed.state.weaponSpirit, player.weaponSpirit);
  assert.equal(brewed.state.materials?.[SPIRIT_ORE_ID], 2);
  assert.equal(brewed.state.materials?.[MIRROR_BAIT_HERB_ID], 2);
  assert.equal(clearMirrorBait(brewed.state).mirrorBait, undefined);
});

test('镜饵不能重复制作、缺料制作或战斗中制作', () => {
  const item = weapon('idle-weapon');
  const player: PlayerState = { ...createInitialPlayer(8), inventory: [item],
    weaponSpirit: { itemId: item.id, ownerId: 'hero' },
    materials: { [SPIRIT_ORE_ID]: 1, [MIRROR_BAIT_HERB_ID]: 2 } };
  const brewed = brewMirrorBait(player);
  assert.equal(brewMirrorBait(brewed.state).ok, false);
  assert.equal(brewMirrorBait({ ...player, materials: { [SPIRIT_ORE_ID]: 1 } }).ok, false);
  assert.equal(brewMirrorBait({ ...player, battleSession: {} as never }).ok, false);
  assert.equal(brewMirrorBait({ ...player, materials: { [MIRROR_BAIT_HERB_ID]: 2 } }).ok, true,
    '已影铸后可以在没有额外留影矿时复用武器制作镜饵');
});

test('镜饵额外装备判定为独立22%机会，不扰动原有装备掉落', () => {
  const player = createInitialPlayer(1);
  let found = false;
  for (let seed = 1; seed <= 200; seed++) {
    const state = { ...player, seed, wins: seed % 5 };
    const ordinary = grantDungeonReward(state, 'gear_break_wall');
    const baited = grantDungeonReward(state, 'gear_break_wall', false, false, undefined, undefined, undefined, true);
    if (!baited.mirrorBaitDrop) continue;
    const ordinaryDrops = [ordinary.loot, ...ordinary.bonusLoot].filter((item): item is NonNullable<typeof item> => !!item);
    const baitedDrops = [baited.loot, ...baited.bonusLoot].filter(Boolean);
    assert.equal(baitedDrops.length, ordinaryDrops.length + 1);
    const signature = (item: NonNullable<typeof ordinary.loot>) =>
      [item.name, item.slot, item.rarity, item.baseStats, item.affixes, item.conditions, item.rareAffixes, item.setId, item.effectAffixId];
    assert.deepEqual(baitedDrops.slice(0, ordinaryDrops.length).map(item => signature(item!)),
      ordinaryDrops.map(signature));
    assert.equal(baitedDrops.at(-1)?.id.startsWith('bait_'), true);
    found = true;
    break;
  }
  assert.equal(found, true);
});
