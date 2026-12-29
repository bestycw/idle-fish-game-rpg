import assert from 'node:assert/strict';
import test from 'node:test';
import * as g from '../../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkBattle, checkParty, checkSameEncounter, checkScenarioCoverage, roleFormation } from './five-party.mjs';

const trail = 'gear_raider_trail';
const journey = regionalGrowthJourney(7);
const entry = journey.fullPartyEntries[1];

test('固定回归不能漏掉未入场路径、即刷、换位、恢复或拾遗', () => {
  const row = { target: 'gear_shield_vault', paths: 5, entered: 3, locked: 1, shortTeam: 1,
    directBatches: 1, movedRetries: 1, immediateCapacity: [0, 1, 1, 0, 0, 1],
    immediateExtraFights: 3, waitedAtEntry: 1, sameVisitRetries: 1, waitedForBatch: 2,
    scavenge: { fights: 1, equipped: 1, revisit: { pairs: 1 } } };
  checkScenarioCoverage([row]);
  assert.throws(() => checkScenarioCoverage([]), /没有配置/);
  assert.throws(() => checkScenarioCoverage([{ ...row, locked: 0 }]), /路径漏记/);
  for (const key of ['movedRetries', 'immediateExtraFights', 'waitedAtEntry', 'sameVisitRetries']) {
    assert.throws(() => checkScenarioCoverage([{ ...row, [key]: 0 }]), new RegExp(key));
  }
  const empty = { fights: 0, equipped: 0, revisit: { pairs: 0 } };
  assert.throws(() => checkScenarioCoverage([{ ...row, scavenge: empty }]), /未实际进行拾遗/);
  assert.throws(() => checkScenarioCoverage([{ ...row, scavenge: { ...empty, fights: 1 } }]), /拾遗换装对照/);
  assert.throws(() => checkScenarioCoverage([{ ...row, scavenge: { ...row.scavenge, revisit: { pairs: 0 } } }]), /漏测回访/);
});

test('正式五人场景拒绝越级、缺员、未解锁和装备重复占用', () => {
  checkParty(entry, trail);
  assert.throws(() => checkParty(entry, 'gear_wall_hard'), /未解锁/);
  for (const [change, reason] of [
    [p => delete p.formation.huangzhong, /五人满编/],
    [p => p.formation.hero = 10, /阵位非法/],
    [p => p.roster.hero.level = 30, /等级越界/],
    [p => p.roster.hero.owned = false, /未拥有/],
    [p => p.characterEquip.hero.weapon = 'missing', /穿戴非法/],
    [p => p.characterEquip.zhangfei = { weapon: p.characterEquip.hero.weapon }, /重复占用/],
    [p => p.weaponSpirit = { itemId: p.characterEquip.hero.weapon }, /重复占用/],
  ]) {
    const copy = structuredClone(entry);
    change(copy);
    assert.throws(() => checkParty(copy, trail), reason);
  }
});

test('换阵沿用原班人马，拒绝错本和拿召唤物补足五人', () => {
  const arranged = { ...entry, formation: roleFormation(entry) };
  assert.deepEqual(Object.keys(arranged.formation).sort(), Object.keys(entry.formation).sort());
  const battle = g.buildHuntReplay(arranged, trail, g.pickUnlockedEncounterIndex(arranged, trail, entry.encounterIndex));
  checkBattle(arranged, trail, battle);
  assert.throws(() => checkBattle(arranged, 'gear_break_wall', battle), /开放池/);
  battle.enemy.units[0].shadeOf = 'test';
  assert.throws(() => checkBattle(arranged, trail, battle), /五名本体/);
});

test('乱阵双生战败后，刷新、跨图推进游标和换位仍重试同一异种与敌阵', () => {
  const player = regionalGrowthJourney(16956).fullPartyEntries[1];
  const index = g.pickUnlockedEncounterIndex(player, trail, player.encounterIndex);
  const start = g.startBattleSession(player, g.buildBagTrialOpening(player, trail, index),
    { id: 'wild-retry', source: 'dungeon', dungeonId: trail, returnTo: 'trials' });
  assert.ok(start.ok, start.message);
  const session = start.state.battleSession;
  const result = g.runAutoBattle(session.battle, session.seed);
  assert.equal(result.status, 'lost');
  const settled = g.settleBattleSession(start.state, result, session.id);
  assert.ok(settled.applied);
  const retry = g.clearBattleSession(settled.state);
  assert.equal(retry.encounterIndex, player.encounterIndex);
  const other = 'gear_break_wall';
  const otherIndex = g.pickUnlockedEncounterIndex(retry, other, retry.encounterIndex);
  const crossing = g.startBattleSession(retry, g.buildBagTrialOpening(retry, other, otherIndex),
    { id: 'other-map', source: 'dungeon', dungeonId: other, returnTo: 'trials' });
  assert.ok(crossing.ok, crossing.message);
  const next = crossing.state.battleSession;
  const nextResult = g.runAutoBattle(next.battle, next.seed);
  assert.equal(nextResult.status, 'won');
  const crossed = g.clearBattleSession(g.settleBattleSession(crossing.state, nextResult, next.id).state);
  assert.deepEqual(crossed.huntRetries[trail],retry.huntRetries[trail]);
  const json = JSON.stringify(crossed);
  const adapter = { load: () => JSON.parse(json), save: () => {}, clear: () => {} };
  const reloaded = g.loadOrCreatePlayer(adapter);
  const nextIndex = g.pickUnlockedEncounterIndex(reloaded, trail, reloaded.encounterIndex);
  assert.notEqual(nextIndex, index);
  const original = g.buildHuntReplay(reloaded, trail, nextIndex);
  const arranged = g.buildHuntReplay({ ...reloaded, formation: roleFormation(reloaded) }, trail, nextIndex);
  assert.equal(session.battle.wild?.id, 'twin');
  assert.deepEqual(original.wild, session.battle.wild);
  checkSameEncounter(session.battle, arranged);
  checkSameEncounter(original, arranged);
  assert.throws(() => checkSameEncounter(original, { ...arranged, wild: undefined }), /不一致：wild/);
  const moved = { ...reloaded, formation: roleFormation(reloaded) };
  const ctx = { id: 'wild-retry-win', source: 'dungeon', dungeonId: trail, returnTo: 'trials' };
  assert.equal(g.startBattleSession(moved, g.buildBagTrialOpening({...moved,huntRetries:{}},trail,nextIndex),ctx).ok,false);
  assert.equal(g.canRehearseHunt(moved,arranged,trail),true);
  assert.equal(g.canRehearseHunt(moved,arranged,trail,{scavenge:true}),false);
  const replay = g.startBattleSession(moved,g.buildBagTrialOpening(moved,trail,nextIndex),ctx);
  assert.ok(replay.ok,replay.message);
  assert.equal(replay.state.stamina,moved.stamina-g.getGearDungeon(trail).staminaCost);
  const rematch = replay.state.battleSession;
  const won = g.runAutoBattle(rematch.battle,rematch.seed);
  assert.equal(won.status,'won');
  assert.equal(won.turn,9);
  const done = g.settleBattleSession(replay.state,won,rematch.id);
  assert.ok(done.applied);
  assert.equal(done.state.huntRetries[trail],undefined);
  assert.equal(g.settleBattleSession(done.state,won,rematch.id).applied,false);
});

test('普通乱阵和叠盾各阵控制整队攻击与续航，其他来源的同名技能不变', () => {
  for (const [id, gate, attack, skill, cost, size] of [
    [trail, 1, 150, 'mob_mend', 95, 6],
    ['gear_shield_vault', 2, 135, 'mob_stack_shield', 70, 3],
  ]) {
    const player = journey.fullPartyEntries[gate];
    const seen = new Set();
    let casters = 0;
    for (let cursor = 0; cursor < size; cursor++) {
      const battle = g.buildHuntReplay(player, id, g.pickUnlockedEncounterIndex(player, id, cursor));
      checkBattle(player, id, battle);
      seen.add(battle.encounterId);
      const total = battle.enemy.units.reduce((n, u) => n + u.atk, 0);
      assert.ok(Math.abs(total - attack * g.gearDungeonBattlePressure(id)) < 4, `${battle.encounterId} 总攻 ${total}`);
      for (const unit of battle.enemy.units.filter(u => u.skill.id === skill)) {
        assert.equal(unit.skill.qiCost, cost);
        assert.ok(unit.maxQi >= cost);
        casters++;
      }
    }
    assert.equal(seen.size, size);
    assert.ok(casters > 0);
  }
  const oil = g.buildHuntReplay(journey.fullPartyEntries[2], 'gear_oil_well', g.pickEncounterIndex('gear_oil_well', 0));
  assert.equal(oil.enemy.units.find(u => u.skill.id === 'mob_mend').skill.qiCost, 22);
});
