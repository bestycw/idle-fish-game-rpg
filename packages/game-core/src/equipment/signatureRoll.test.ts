import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createRng } from '../shared/rng.js';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { autoEquipBest } from './equipment.js';
import { equipmentFitPreview } from './fitPreview.js';
import { grantDungeonReward } from '../dungeon/lootTables.js';
import { buildPlayerParty } from '../formation/formation.js';
import { createBattle } from '../combat/combat.js';
import { equipmentSignatureRoll, signatureEffectDescription } from './signatureRoll.js';
import { generateSignature, generateSourceDrop, recordNamedLoot, SIGNATURE_GEAR } from './sourceLoot.js';

it('signature effect rolls stay in bounds and expose near-perfect quality', () => {
  const weapon = SIGNATURE_GEAR.find(row => row.id === 'shield_breath')!;
  const armor = SIGNATURE_GEAR.find(row => row.id === 'first_barrier')!;
  const rolls = Array.from({ length: 500 }, (_, seed) => generateSignature(createRng(seed + 100),
    weapon.id, { itemLevel: 10 }, false, undefined, true));
  const values = rolls.map(item => equipmentSignatureRoll(item)!.value);
  assert.ok(values.every(value => value >= 4 && value <= 8));
  assert.deepEqual(new Set(values), new Set([4, 5, 6, 7, 8]));
  assert.match(signatureEffectDescription('fx_shield_qi', 8)!, /回 8 气/);
  assert.equal(equipmentSignatureRoll(rolls.find(item => item.effectRoll === 8)!)!.quality, '满值');
  assert.equal(equipmentSignatureRoll(rolls.find(item => item.effectRoll === 7)!)!.quality, '近满');

  const shield = generateSignature(createRng(91), armor.id, { itemLevel: 10 }, false, undefined, true);
  const shieldRoll = equipmentSignatureRoll(shield)!;
  assert.ok(shieldRoll.value >= 8 && shieldRoll.value <= 14);
  assert.match(signatureEffectDescription('fx_start_shield', shieldRoll.value)!, /护盾/);
});

it('legacy and non-source generated signature equipment keeps the old base effect', () => {
  const row = SIGNATURE_GEAR.find(entry => entry.id === 'shield_breath')!;
  const old = generateSignature(createRng(91), row.id, { itemLevel: 10 });
  assert.equal(old.effectRoll, undefined);
  assert.equal(equipmentSignatureRoll(old)!.value, 4);

  const dropped = generateSourceDrop('gear_break_wall', createRng(812), {
    itemLevel: 10, rarityWeights: { common: 62, uncommon: 38 }, setIdChance: 0,
  });
  if (dropped.effectAffixId === 'fx_shield_qi' || dropped.effectAffixId === 'fx_start_shield') {
    assert.ok(dropped.effectRoll != null);
  }
});

it('equipped rolled values reach the actual combat runtime', () => {
  const state = createInitialPlayer(2001);
  const def = SIGNATURE_GEAR.find(row => row.id === 'first_barrier')!;
  const item = generateSignature(createRng(27), def.id, { itemLevel: 8 }, false, undefined, true);
  item.effectRoll = 14;
  const equipped = {
    ...state,
    inventory: [...state.inventory, item],
    characterEquip: { ...state.characterEquip, hero: { ...state.characterEquip?.hero, chest: item.id } },
  };
  const hero = buildPlayerParty(equipped).find(unit => unit.templateId === 'hero')!;
  assert.equal(hero.effectRolls?.fx_start_shield, 14);
  const battle = createBattle(buildPlayerParty(equipped), 211, 0);
  const proc = battle.events.find(event => event.code === 'equipment_proc' && event.payload.effectId === 'fx_start_shield');
  assert.equal(proc?.payload.amount, Math.floor(hero.maxHp * .14));
});

it('first named drop is marked once and its discovery survives save migration', () => {
  const state = createInitialPlayer(7);
  const row = SIGNATURE_GEAR.find(entry => entry.id === 'shield_breath')!;
  const first = generateSignature(createRng(91), row.id, { itemLevel: 10 });
  const known = recordNamedLoot(state, [first]);
  assert.equal(first.firstNamedDrop, true);
  const second = generateSignature(createRng(92), row.id, { itemLevel: 10 });
  assert.equal(recordNamedLoot({ ...state, discoveredNamedGearIds: known, inventory: [first] }, [second])?.includes(row.id), true);
  assert.equal(second.firstNamedDrop, undefined);

  const restored = loadOrCreatePlayer({ load: () => ({ ...state, discoveredNamedGearIds: known }), save() {}, clear() {} });
  assert.deepEqual(restored.discoveredNamedGearIds, known);
});


it('高分同槽装备不能静默降档；手动试穿仍可比较', () => {
  const p = createInitialPlayer(2001);
  const item = generateSignature(createRng(53), 'shield_breath', { itemLevel: 1 });
  const worn = { ...item, effectRoll: 8 };
  const other = { ...item, id: 'higher-score', effectRoll: 5, baseStats: { atk: 85 } };
  const state = { ...p, inventory: [worn, other], characterEquip: { hero: { weapon: worn.id } } };
  const fit = equipmentFitPreview(state, 'hero', other.id)!;
  assert.ok(fit.powerDelta > 0);
  assert.equal(fit.safeReferenceUpgrade, false);
  assert.equal(autoEquipBest(state, 'hero', new Set([other.id])).changed, 0);
});

it('常规实掷可读档，拾遗只保留基准；同批首获只记一件', () => {
  const p = createInitialPlayer(2001);
  const findDrop = (free: boolean) => {
    for (let seed = 1; seed < 300; seed++) {
      const r = grantDungeonReward({ ...p, seed, scavengeMisses: 3 }, 'gear_break_wall', free);
      if (r.loot && equipmentSignatureRoll(r.loot)) return r;
    }
    throw Error('未掉落盾鸣装备');
  };
  const paid = findDrop(false);
  assert.ok(paid.loot!.effectRoll);
  let raw = '';
  const adapter = { load: () => JSON.parse(raw), save(data: unknown) { raw = JSON.stringify(data); }, clear() {} };
  persistPlayer(adapter, paid.state);
  const restored = loadOrCreatePlayer(adapter);
  assert.deepEqual(restored.discoveredNamedGearIds, paid.state.discoveredNamedGearIds);
  assert.equal(restored.inventory.find(x => x.id === paid.loot!.id)?.effectRoll, paid.loot!.effectRoll);
  assert.equal(findDrop(true).loot!.effectRoll, undefined);
  const a = generateSignature(createRng(32), 'shield_breath', {});
  const b = generateSignature(createRng(33), 'shield_breath', {});
  recordNamedLoot(p, [a,b]);
  assert.ok(a.firstNamedDrop && !b.firstNamedDrop);
});
