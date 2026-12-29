import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as g from '../../packages/game-core/dist/index.js';
import { makePlayer, opening, readBattle, scenarios, withArrow } from '../report-m2-integration.mjs';

test('三副本报告使用正式来源，油火井不可回落到默认遭遇', () => {
  for (const scenario of scenarios) {
    const started = opening(makePlayer(17000), scenario.id);
    assert.equal(started.state.battleSession.battle.encounterId, scenario.encounter);
  }
  const battle = opening(makePlayer(17000), 'gear_oil_well').state.battleSession.battle;
  const bodies = battle.enemy.units.filter(u => !u.shadeOf);
  assert.equal(battle.mixed.version, 2);
  assert.equal(bodies.length, battle.mixed.enemies.length);
  assert.deepEqual(bodies.filter(u => u.skill.tags.includes('heal')).map(u => u.slot), [battle.mixed.leader],
    '普通编队保留主医，不再补位成三医');
  for (const encounterIndex of [1, 2]) {
    const laterCursor = opening({ ...makePlayer(17000), encounterIndex }, 'gear_oil_well').state.battleSession.battle;
    assert.deepEqual(laterCursor.mixed, battle.mixed, '全局游标不能重抽本图编队');
  }
});

test('对照只改装备规则，不改开局生命、气、速度、等级和敌阵', () => {
  const p = makePlayer(17000, { hero: 2, tieguaili: 5, huangzhong: 8 });
  const before = structuredClone(p);
  const withRule = withArrow(p, 'tieguaili', 'mender');
  assert.deepEqual(p, before, '实验分支不能污染基础组');
  for (const scenario of scenarios) {
    const base = opening(p, scenario.id).state.battleSession.battle;
    const changed = opening(withRule, scenario.id).state.battleSession.battle;
    assert.deepEqual(base.enemy, changed.enemy);
    assert.deepEqual(base.encounterModifierIds, changed.encounterModifierIds);
    assert.deepEqual(base.mixed, changed.mixed);
    const stats = battle => battle.player.units.filter(u => !u.shadeOf).map(({ templateId, hp, maxHp, qi, maxQi, spd, atk, def, res, slot }) =>
      ({ templateId, hp, maxHp, qi, maxQi, spd, atk, def, res, slot }));
    assert.deepEqual(stats(base), stats(changed));
    assert.ok(base.player.units.every(u => u.hp === u.maxHp));
  }
});

test('敌方应弦不会冒充玩家构筑生效，场次和事件次数分别计数', () => {
  const battle = opening(makePlayer(17000), 'gear_break_wall').state.battleSession.battle;
  battle.events = [
    { code: 'follow_up', payload: { actorUid: battle.enemy.units[0].uid, source: 'return_arrow', amount: 9 } },
    { code: 'follow_up', payload: { actorUid: battle.player.units[0].uid, source: 'overheal_flow', amount: 3 } },
    { code: 'follow_up', payload: { actorUid: battle.player.units[0].uid, source: 'overheal_flow', amount: 4 } },
  ];
  const summary = readBattle(battle);
  assert.equal(summary.arrows, 0);
  assert.equal(summary.enemyArrows, 1);
  assert.equal(summary.reverse, 2);
  assert.equal(summary.reverseDamage, 7);
  const neutral = g.runAutoBattle(opening(makePlayer(17000), 'gear_break_wall').state.battleSession.battle, 17000);
  assert.equal(readBattle(neutral).arrows, 0);
});
