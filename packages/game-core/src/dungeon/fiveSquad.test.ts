import assert from 'node:assert/strict';
import test from 'node:test';
import { ENCOUNTERS } from './encounters.js';
import { expandEncounterToFive, FIVE_SQUAD_BUDGET } from './fiveSquad.js';

test('困难档敌阵预算按真实五人成长快照压到目标区间', () => {
  assert.equal(FIVE_SQUAD_BUDGET.hard, .85);
  assert.equal(FIVE_SQUAD_BUDGET.normal, 1.32);
  assert.equal(FIVE_SQUAD_BUDGET.hell, .9);
  assert.equal(FIVE_SQUAD_BUDGET.rift, .86);
});

test('正式猎装补满 5 名敌人，保留原成员并不重复占格', () => {
  for (const id of ['hunt_wall_patrol', 'boss_shield_stack', 'boss_warden', 'boss_oil']) {
    const encounter = ENCOUNTERS.find(row => row.id === id)!;
    const squad = expandEncounterToFive(encounter, encounter.enemies, ENCOUNTERS, 'normal');
    assert.equal(squad.length, 5, id);
    assert.equal(new Set(squad.map(unit => unit.slot)).size, 5, id);
    for (const original of encounter.enemies) {
      assert.ok(squad.some(unit => unit.name === original.name && unit.slot === original.slot), `${id}:${original.name}`);
    }
  }
});

test('补位后按预算分配攻血，避免把敌方总量直接翻倍', () => {
  const encounter = ENCOUNTERS.find(row => row.id === 'boss_shield_stack')!;
  const before = encounter.enemies.reduce((sum, unit) => sum + unit.maxHp + (unit.startShield ?? 0), 0);
  const squad = expandEncounterToFive(encounter, encounter.enemies, ENCOUNTERS, 'hard', 1);
  const after = squad.reduce((sum, unit) => sum + unit.maxHp + (unit.startShield ?? 0), 0);
  assert.ok(Math.abs(after - before) <= squad.length, `${before} -> ${after}`);
});
