import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';

test('规则试穿先判断胜负，早死和只触发不能冒充收益', () => {
  const win = { won: true, turns: 9 };
  assert.equal(g.compareRuleTrial(win, { won: false, turns: 2 }).kind, 'loss');
  assert.equal(g.compareRuleTrial({ won: false, turns: 2 }, win).kind, 'flip');
  assert.equal(g.compareRuleTrial(win, { won: true, turns: 8 }).kind, 'faster');
  assert.equal(g.compareRuleTrial(win, { won: true, turns: 10 }).kind, 'slower');
  assert.equal(g.compareRuleTrial(win, win).favorable, false);
  assert.equal(g.compareRuleTrial({ won: false, turns: 9 }, { won: false, turns: 12 }).favorable, false);
});

function drop(seed: number, spirit = false) {
  const p = g.skipPrologueToMainline(g.createInitialPlayer(seed));
  if (spirit) {
    const weapon = g.generateEquipment(g.createRng(42),'weapon',{rarity:'common'});
    weapon.baseStats.atk=45;
    p.inventory.push(weapon);
    p.weaponSpirit={itemId:weapon.id,ownerId:'hero'};
  }
  const id = 'gear_break_wall';
  const battle = g.createBattle(g.buildPlayerParty(p), p.seed + p.wins, 0, {
    pressure: g.gearDungeonBattlePressure(id), mixed: g.mixedHunt(p, id), rollEncounterModifiers: true,
  });
  const start = g.startBattleSession(p, battle, { id: `trial-${seed}`, source: 'dungeon', dungeonId: id, returnTo: 'trials' });
  assert.ok(start.ok);
  const session = start.state.battleSession!;
  const end = g.runAutoBattle(session.battle, session.seed);
  return g.settleBattleSession(start.state, end, session.id).state;
}

test('原阵冻结剑灵源武器，撤销影铸并读档仍能重现正式战回合数',()=>{
  const p=drop(1327,true);
  const id=p.battleSession!.ruleTrials![0]!.itemId;
  delete p.weaponSpirit;
  const saved=g.loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(p)),save(){},clear(){}});
  const trial=g.tryRuleItem(saved,id,'hero')!;
  assert.equal(trial.before.turns,p.battleSession!.battle.turn);
  assert.ok(saved.battleSession!.ruleTrials![0]!.weaponSpirit);
});

test('一次试穿伙伴只使用掉落当场快照，结果可复现，资源与装备不变', () => {
  const p = drop(73);
  const shot = p.battleSession!.ruleTrials![0]!;
  const saved = structuredClone(p);
  const rows = g.listRuleItemTrials(p, shot.itemId);
  assert.equal(rows.length, Object.keys(shot.formation).length);
  assert.ok(rows.some(row => row.trial.after.shots > 0));
  for (const row of rows) {
    assert.deepEqual(row.trial, g.tryRuleItem(p, shot.itemId, row.target));
    assert.deepEqual(row.verdict, g.compareRuleTrial(row.trial.before, row.trial.after));
    assert.ok(Number.isFinite(row.trial.powerDelta));
    if (row.trial.move) assert.deepEqual(row.moveVerdict, g.compareRuleTrial(row.trial.move.control, row.trial.move));
  }
  assert.deepEqual(p, saved);
  assert.deepEqual(g.listRuleItemTrials(p, 'missing'), []);
  assert.deepEqual(g.listRuleItemTrials(g.clearBattleSession(p), shot.itemId), []);
});

test('换位试穿含同一格的原装对照，不能将换位收益归给装备', () => {
  const p = drop(73);
  const shot = p.battleSession!.ruleTrials![0]!;
  shot.formation = { hero: 1, huangzhong: 8 };
  const saved = structuredClone(p);
  const result = g.tryRuleItem(p, shot.itemId, 'hero')!;
  assert.ok(result.move, '孤列试穿应找到同列空格');
  const moved = result.move;
  const controlPlayer = structuredClone(p);
  controlPlayer.battleSession!.ruleTrials![0]!.formation.hero = moved.slot;
  const sameSlot = g.tryRuleItem(controlPlayer, shot.itemId, 'hero')!;
  assert.deepEqual(moved.control, sameSlot.before);
  const { from: _from, slot: _slot, control: _control, ...outcome } = moved;
  assert.deepEqual(outcome, sameSlot.after);
  assert.deepEqual(p, saved);
});

