import assert from 'node:assert/strict';
import { it } from 'node:test';
import { createInitialPlayer, persistPlayer, loadOrCreatePlayer } from '../save/player.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { startBattleSession, settleBattleSession, normalizeBattleSession, clearBattleSession } from '../session/battleSession.js';
import { getDungeon } from './defs.js';
import { ENCOUNTERS } from './encounters.js';
import { buildTowerBattle, revisitTower, towerStage, towerRevisitReward } from './towerBattle.js';
import { getTowerFloor } from './tower.js';

it('tower is a real battle dungeon, not a resource button', () => {
  assert.equal(getDungeon('tower').runMode, 'battle');
});

it('tower real win restores from disk and settles one floor and reward exactly once', () => {
  const initial = skipPrologueToMainline(createInitialPlayer(2001));
  const battle = buildTowerBattle(initial);
  const opened = startBattleSession(initial, battle, { id: 'tower-roundtrip', source: 'dungeon', dungeonId: 'tower', returnTo: 'trials' });
  assert.ok(opened.ok);
  let stored = opened.state;
  const adapter = { load: () => stored, save: (s: typeof initial) => { stored = structuredClone(s); }, clear: () => {} };
  persistPlayer(adapter, opened.state);
  const restored = loadOrCreatePlayer(adapter);
  assert.equal(restored.battleSession?.towerFloor, 1);
  const final = runAutoBattle(restored.battleSession!.battle, restored.battleSession!.seed);
  assert.equal(final.status, 'won');
  const result = settleBattleSession(restored, final, 'tower-roundtrip');
  assert.equal(result.state.towerFloor, 2);
  assert.equal(result.state.currencies.xiuwei, initial.currencies.xiuwei + 13);
  assert.deepEqual(result.state.inventory, restored.inventory);
  assert.equal(settleBattleSession(result.state, final, 'tower-roundtrip').state, result.state);
  assert.equal(result.state.battleSession?.settlement?.equipment, null);
  assert.equal(result.state.stamina, initial.stamina - 5);
});

it('tower lost battle cannot advance or pay rewards and invalid snapshots are rejected', () => {
  const initial = skipPrologueToMainline(createInitialPlayer(2001));
  const battle = buildTowerBattle(initial);
  const opened = startBattleSession(initial, battle, { id: 'tower-loss', source: 'dungeon', dungeonId: 'tower', returnTo: 'trials' });
  const final = { ...battle, status: 'lost' as const };
  const result = settleBattleSession(opened.state, final, 'tower-loss');
  assert.equal(result.state.towerFloor, 1);
  assert.equal(result.state.currencies.xiuwei, initial.currencies.xiuwei);
  assert.equal(result.state.stamina, initial.stamina - 5);
  assert.equal(normalizeBattleSession({ ...opened.state.battleSession, towerFloor: 2 }), undefined);
  assert.equal(startBattleSession(initial, { ...battle, towerFloor: 2 },
    { id: 'tower-future', source: 'dungeon', dungeonId: 'tower', returnTo: 'trials' }).ok, false);
  assert.equal(getTowerFloor({ ...initial, towerFloor: Infinity }), 1);
  assert.throws(() => towerStage(-1));
});

it('milestone reward is first-clear only, revisit preserves floor and cannot farm fate tokens', () => {
  const initial = { ...skipPrologueToMainline(createInitialPlayer(2001)), towerFloor: 5 };
  const battle = buildTowerBattle(initial);
  const opened = startBattleSession(initial, battle, { id: 'tower-milestone', source: 'dungeon', dungeonId: 'tower', returnTo: 'trials' });
  // 边界夹具仅验证奖励事务；真实守关胜率另做规则模拟和浏览器实战。
  const result = settleBattleSession(opened.state, { ...battle, status: 'won' }, 'tower-milestone');
  assert.equal(result.state.towerFloor, 6);
  assert.equal(result.state.currencies.fateToken ?? 0, (initial.currencies.fateToken ?? 0) + 25);
  assert.equal(result.state.currencies.stardust ?? 0, initial.currencies.stardust ?? 0);
  assert.equal(settleBattleSession(result.state, { ...battle, status: 'won' }, 'tower-milestone').applied, false);
  const revisit = revisitTower(clearBattleSession(result.state));
  assert.ok(revisit.ok);
  assert.equal(revisit.state.towerFloor, 6);
  assert.equal(revisit.state.currencies.fateToken ?? 0, result.state.currencies.fateToken ?? 0);
  assert.equal(revisit.gainedXiuwei, towerRevisitReward(result.state));
  assert.equal(revisit.state.stamina, result.state.stamina - 5);
  // 日限 3 次复修：第 2、3 次成功，第 4 次拦截
  const revisit2 = revisitTower(revisit.state);
  assert.equal(revisit2.ok, true);
  const revisit3 = revisitTower(revisit2.state);
  assert.equal(revisit3.ok, true);
  const revisit4 = revisitTower(revisit3.state);
  assert.equal(revisit4.ok, false);
  assert.equal(revisitTower(opened.state).ok, false);
  assert.equal(revisitTower({ ...initial, towerFloor: 1 }).ok, false);
});

it('tower enemy strength and environment are fixed by floor, not unrelated seeds or regions', () => {
  const initial = { ...skipPrologueToMainline(createInitialPlayer(2001)), towerFloor: 9 };
  const before = buildTowerBattle(initial);
  const after = buildTowerBattle({ ...initial, seed: 73531, wins: 99, chapterCleared: 8 });
  assert.deepEqual(before.encounterModifierIds, after.encounterModifierIds);
  assert.deepEqual(before.enemy.units.map(u => [u.atk, u.def, u.maxHp]), after.enemy.units.map(u => [u.atk, u.def, u.maxHp]));
});

it('tower current floor can start a persisted battle and pays stamina only once', () => {
  const state = skipPrologueToMainline(createInitialPlayer(7));
  const battle = { ...createBattle(buildPlayerParty(state), state.seed + 71,
    ENCOUNTERS.findIndex(e => e.id === 'gate_skirmish'), { pressure: .418 }), towerFloor: 1 };
  const opened = startBattleSession(state, battle, { id: 'tower-first', source: 'dungeon', dungeonId: 'tower', returnTo: 'trials' });
  assert.equal(opened.ok, true);
  assert.equal(opened.state.stamina, state.stamina - 5);
  assert.equal(startBattleSession(opened.state, battle, { id: 'tower-second', source: 'dungeon', dungeonId: 'tower', returnTo: 'trials' }).ok, false);
});
