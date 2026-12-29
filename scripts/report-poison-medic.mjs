import assert from 'node:assert/strict';
import * as game from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

// 隔离对照，只补齐再生知识和一件固定的净疗饰品，不结算或写存档。
function setup(seed, id) {
  const base = regionalGrowthJourney(seed).entries[3];
  const charm = game.generateSignature(game.createRng(8), 'cleanse_charm', { itemLevel: 1 });
  const player = game.equipItem({ ...base, inventory: [...base.inventory, charm], twin: { learned: ['regen'] } }, charm.id, id);
  const regen = game.bindTwin(player, { kind: 'person', trait: 'regen', id });
  const medic = game.setArt(regen,id,'poison');
  assert.equal(game.artOn(medic,id),'poison');
  return [regen, medic];
}

function fight(team, dungeonId, index) {
  const seed = 7 + 997 * index;
  const p = { ...team, seed };
  const encounter = game.pickUnlockedEncounterIndex(p, dungeonId, index);
  const initial = game.createBattle(game.buildPlayerParty(p), seed + p.wins, encounter,
    { pressure: game.gearDungeonBattlePressure(dungeonId), rollEncounterModifiers: true });
  const opened = game.startBattleSession(p, initial, {
    id: `medic-${index}`, source: 'dungeon', dungeonId, returnTo: 'trials',
  });
  assert.ok(opened.ok, opened.message);
  const { battle } = opened.state.battleSession;
  const [binding] = game.classicBindings(p);
  assert.equal(battle.twin.poisonMedic, binding.poisonMedic);
  const result = game.runAutoBattle(battle, seed);
  const healer = result.player.units.find(u => u.templateId === binding.id);
  const ticks = result.events.filter(e => e.payload.source === 'medic_poison');
  assert.ok(ticks.length <= game.POISON_MEDIC.duration);
  const poison = ticks.reduce((sum, e) => sum + e.payload.amount, 0);
  const heal = result.twin.amount ?? 0;
  return { win: +(result.status === 'won'), turns: result.turn, survived: +game.isLiving(healer),
    casts: healer.skillCastCount, used: +(heal > 0 || !!result.twin.targetUid), heal, poison, damaged: +(poison > 0) };
}
for (const [seed, healer] of [[1004, 'zhinu'], [9977, 'tieguaili'], [25929, 'sanshengmu']]) {
  const teams = setup(seed, healer);
  for (const id of ['gear_break_wall', 'gear_arrow_lane', 'gear_shield_vault', 'arrow_slot8']) {
    const moved = id === 'arrow_slot8';
    const lineup = moved ? teams.map(team => game.placeUnit(team, healer, 8)) : teams;
    if (moved) assert.ok(lineup.every(team => team.formation[healer] === 8));
    const pairs = Array.from({ length: 100 }, (_, i) => lineup.map(team => fight(team, moved ? 'gear_arrow_lane' : id, i)));
    const sum = side => Object.fromEntries(Object.keys(pairs[0][side]).map(key => [key, pairs.reduce((n, pair) => n + pair[side][key], 0)]));
    console.log(healer, id, JSON.stringify({ regen: sum(0), medic: sum(1), gained: pairs.filter(([a,b]) => b.win > a.win).length,
      lost: pairs.filter(([a,b]) => b.win < a.win).length, fasterWins: pairs.filter(([a,b]) => a.win && b.win && b.turns < a.turns).length }));
  }
}
