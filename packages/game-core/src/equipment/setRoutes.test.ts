import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createInitialPlayer } from '../save/player.js';
import { createRng } from '../shared/rng.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { onBlock, onCritHit, onHealApplied } from '../combat/effectAffixRuntime.js';
import { loadoutT3Ids } from './loadout.js';
import { activeSetEffectIds } from './sets.js';
import { generateEquipment } from './generate.js';
import type { EquipSlot, PlayerState } from '../shared/types.js';

function setPlayer(setId: string): PlayerState {
  const player = createInitialPlayer(43);
  const slots: EquipSlot[] = ['weapon', 'chest', 'hands', 'feet'];
  const inventory = slots.map(slot => ({ ...generateEquipment(createRng(43 + slots.indexOf(slot)), slot, {
    rarity: 'uncommon', itemLevel: 1, setIdChance: 0,
  }), setId }));
  return { ...player, inventory, characterEquip: { hero: Object.fromEntries(inventory.map(item => [item.slot, item.id])) } };
}

test('two-piece stays stat-based; four-piece activates the intended existing hook', () => {
  assert.deepEqual(activeSetEffectIds(['set_pojun', 'set_pojun']), []);
  assert.deepEqual(activeSetEffectIds(Array(4).fill('set_pojun')), ['fx_crit_bleed']);
  assert.deepEqual(activeSetEffectIds(Array(4).fill('set_tiebi')), ['fx_block_qi']);
  assert.deepEqual(activeSetEffectIds(Array(4).fill('set_jishi')), ['fx_heal_cleanse']);
});

test('same equipment effect plus a set effect does not duplicate the set hook', () => {
  const player = setPlayer('set_pojun');
  player.inventory[0]!.effectAffixId = 'fx_crit_bleed';
  assert.equal(loadoutT3Ids(player, 'hero').filter(id => id === 'fx_crit_bleed').length, 1);
});

test('four-piece offensive and defensive hooks reach actual battle units', () => {
  const offense = setPlayer('set_pojun');
  const bleedBattle = createBattle(buildPlayerParty(offense), 43, 0);
  const attacker = bleedBattle.player.units.find(unit => unit.templateId === 'hero')!;
  onCritHit(bleedBattle, attacker, bleedBattle.enemy.units[0]!, createRng(43));
  assert.ok(bleedBattle.enemy.units[0]!.statuses.some(status => status.statusId === 'bleed'));

  const defense = setPlayer('set_tiebi');
  const blockBattle = createBattle(buildPlayerParty(defense), 43, 0);
  const tank = blockBattle.player.units.find(unit => unit.templateId === 'hero')!;
  const before = tank.qi;
  onBlock(blockBattle, tank, createRng(43));
  assert.equal(tank.qi, before + 5);
});

test('four-piece healing hook can cleanse real statuses and leaves the plain loadout unchanged', () => {
  const healing = setPlayer('set_jishi');
  const plain = { ...healing, inventory: healing.inventory.map(item => ({ ...item, setId: undefined })) };
  let cleansed = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const battle = createBattle(buildPlayerParty(healing), seed, 0);
    const healer = battle.player.units.find(unit => unit.templateId === 'hero')!;
    const target = battle.player.units.find(unit => unit.templateId !== 'hero')!;
    target.statuses.push({ statusId: 'bleed', remaining: 3, layers: 1 });
    onHealApplied(battle, healer, target, createRng(seed));
    if (!target.statuses.some(status => status.statusId === 'bleed')) cleansed++;
    const comparison = createBattle(buildPlayerParty(plain), seed, 0);
    const plainHealer = comparison.player.units.find(unit => unit.templateId === 'hero')!;
    const plainTarget = comparison.player.units.find(unit => unit.templateId !== 'hero')!;
    plainTarget.statuses.push({ statusId: 'bleed', remaining: 3, layers: 1 });
    onHealApplied(comparison, plainHealer, plainTarget, createRng(seed));
    assert.ok(plainTarget.statuses.some(status => status.statusId === 'bleed'));
  }
  assert.ok(cleansed > 0 && cleansed < 60, `净化 ${cleansed}/60，不是必出`);
});
