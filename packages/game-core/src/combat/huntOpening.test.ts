import assert from 'node:assert/strict';
import { it } from 'node:test';
import {
  buildPlayerParty, chooseOpeningTechnique, createBattle, createInitialPlayer, gearDungeonBattlePressure,
  huntBattleReadout, isContentUnlocked, loadOrCreatePlayer, pickUnlockedEncounterIndex,
  placeUnit, runAutoBattle, skipPrologueToMainline, unequipSlot, type PlayerState,
} from '../index.js';

const fresh = (seed: number) => skipPrologueToMainline(createInitialPlayer(seed));
const run = (player: PlayerState, dungeonId: string) => runAutoBattle(createBattle(
  buildPlayerParty(player), player.seed + player.wins, pickUnlockedEncounterIndex(player, dungeonId, player.encounterIndex),
  { pressure: gearDungeonBattlePressure(dungeonId), rollEncounterModifiers: true },
), player.seed);

it('开局可选择两本，试炼剑等底子、不消费、保留旧武器且跨读档只能领一次', () => {
  const player = fresh(7);
  assert.ok(isContentUnlocked(player, 'dungeon', 'gear_break_wall'));
  assert.ok(isContentUnlocked(player, 'dungeon', 'gear_oil_well'));
  assert.ok(!isContentUnlocked(player, 'dungeon', 'gear_oil_furnace'));
  const purge = chooseOpeningTechnique(player, 'purge')!;
  const antiheal = chooseOpeningTechnique(player, 'antiheal')!;
  for (const state of [purge, antiheal]) {
    assert.equal(state.inventory.length, player.inventory.length + 1);
    assert.deepEqual(state.inventory.slice(0, -1), player.inventory);
    assert.equal(state.characterEquip!.hero!.weapon, state.inventory.at(-1)!.id);
    assert.equal(state.stamina, player.stamina);
    assert.equal(state.seed, player.seed);
    assert.equal(state.gold, player.gold);
  }
  assert.deepEqual(purge.inventory.at(-1)!.baseStats, antiheal.inventory.at(-1)!.baseStats);
  const removed = unequipSlot(purge, 'weapon', 'hero');
  const save = { ...removed, inventory: removed.inventory.slice(0, -1) };
  const restored = loadOrCreatePlayer({ load: () => JSON.parse(JSON.stringify(save)), save: () => {}, clear: () => {} });
  assert.equal(restored.openingTechnique, 'purge');
  assert.equal(chooseOpeningTechnique(restored, 'antiheal'), null);
  assert.equal(chooseOpeningTechnique({ ...player, chapterCleared: 2 }, 'purge'), null);
});

it('相同新档和底子，驱散缩短盾墙战，禁疗增加双医胜场；无器纹仍可点杀', () => {
  const shield = 'gear_break_wall', medics = 'gear_oil_well';
  let wallTurnsWithPurge = 0, wallTurnsWithAnti = 0, shieldProcs = 0;
  let oilWinsWithPurge = 0, oilWinsWithAnti = 0, oilWinsWithMove = 0, healDenied = 0;
  for (let i = 0; i < 36; i++) {
    const player = fresh(7 + 997 * i);
    const purge = chooseOpeningTechnique(player, 'purge')!, anti = chooseOpeningTechnique(player, 'antiheal')!;
    const wallPurge = run(purge, shield), wallAnti = run(anti, shield);
    assert.equal(wallAnti.status, 'won');
    wallTurnsWithPurge += wallPurge.turn;
    wallTurnsWithAnti += wallAnti.turn;
    const details = huntBattleReadout(wallPurge, shield)!;
    if (details.notices.some(line => line.includes('驱散护盾'))) shieldProcs++;
    const oilPurge = run(purge, medics), oilAnti = run(anti, medics);
    oilWinsWithPurge += Number(oilPurge.status === 'won');
    oilWinsWithAnti += Number(oilAnti.status === 'won');
    if (huntBattleReadout(oilAnti, medics)?.notices.some(line => line.includes('治疗被拦下。') && !line.startsWith('没有'))) healDenied++;
    const slot = Object.values(player.formation).includes(8) ? 9 : 8;
    oilWinsWithMove += Number(run(placeUnit(player, 'hero', slot), medics).status === 'won');
  }
  assert.ok(wallTurnsWithAnti - wallTurnsWithPurge >= 22, `${wallTurnsWithAnti} vs ${wallTurnsWithPurge}`);
  assert.ok(shieldProcs >= 30);
  assert.ok(oilWinsWithAnti > oilWinsWithPurge + 5, `${oilWinsWithAnti} vs ${oilWinsWithPurge}`);
  assert.ok(oilWinsWithMove >= 30);
  assert.ok(healDenied >= 8, `heal denied in ${healDenied} samples`);
});
