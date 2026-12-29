import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';
import { generateHuntRoster } from './huntRoster.js';
import { HUNT_ROSTERS } from './huntRosterCatalog.js';
import { generatedHunt } from './mixedHunt.js';

const lane = 'gear_arrow_lane';
const fresh = (seed: number) => g.skipPrologueToMainline(g.createInitialPlayer(seed));
const reload = (p: g.PlayerState) =>
  g.loadOrCreatePlayer({load: () => JSON.parse(JSON.stringify(p)), save: () => {}, clear: () => {}});

function open(p: g.PlayerState, id = lane, mode: Parameters<typeof g.huntOpening>[2] = {}) {
  const {mixed, retryIndex, retryModifiers} = g.huntOpening(p,id,{scavenge:false,...mode});
  return g.createBattle(g.buildPlayerParty(p), p.seed+p.wins,
    retryIndex ?? g.pickUnlockedEncounterIndex(p,id,p.encounterIndex), {
      ...g.gearSquadOptions(id), pressure:g.gearDungeonBattlePressure(id),
      mixed, encounterModifierIds:retryModifiers,rollEncounterModifiers:true,
    });
}
function start(p: g.PlayerState, battle: g.BattleState, id = lane, remaining = 0) {
  return g.startBattleSession(p,battle,{id:`${id}-${p.wins}`,source:'dungeon',dungeonId:id,returnTo:'trials',repeatRemaining:remaining});
}

test('落鸦：千种新阵验证真实人数、唯一格、主攻方式与同列应弦', () => {
  const sourceCount = g.ENCOUNTERS.length;
  const sizes = new Set(), tactics = new Set();
  let fallbacks = 0;
  for (let seed = 0; seed < 1000; seed++) {
    const mixed = generatedHunt({seed},lane);
    if (!mixed) { fallbacks++; continue; }
    sizes.add(mixed.enemies.length);
    tactics.add(mixed.tactic);
    assert.ok(mixed.enemies.length >= 2 && mixed.enemies.length <= 5);
    assert.equal(new Set(mixed.enemies.map(u=>u.slot)).size, mixed.enemies.length);
    const lead = mixed.enemies.find(unit => unit.slot === mixed.leader)!;
    const partner = mixed.enemies.find(unit => unit.slot === mixed.partner)!;
    assert.equal(lead.job,'ranger');
    assert.equal(mixed.enemies.filter(unit=>unit.name === lead.name).length,1);
    assert.ok(partner && lead !== partner);
    if (mixed.archer) {
      assert.equal(mixed.archer,mixed.leader);
      assert.equal(g.colOf(lead.slot),g.colOf(partner.slot));
      assert.ok(partner.startShield);
    } else assert.ok(['mob_lance','mob_volley'].includes(lead.skillId));
    const battle = g.createBattle([],seed,0,{mixed, ...g.gearSquadOptions(lane)});
    assert.equal(battle.enemy.units.length,mixed.enemies.length);
    assert.deepEqual(battle.enemy.units.map(u=>u.slot),mixed.enemies.map(u=>u.slot));
  }
  assert.deepEqual([...sizes].sort(),[2,3,4,5]);
  assert.equal(tactics.size,3);
  assert.ok(fallbacks <= 50);
  assert.equal(g.ENCOUNTERS.length,sourceCount);
});

test('编队器可登记新地图及兵种，不依赖落鸦 ID；不可满足的约束有限返回', () => {
  const config = HUNT_ROSTERS[0]!;
  const copy = {...config,dungeonId:'test_new_map',members:config.members.map(member => ({...member,name:`新图${member.name}`}))};
  const roster = generateHuntRoster(copy,71,g.ENCOUNTERS);
  assert.equal(roster?.dungeonId,'test_new_map');
  assert.ok(roster.enemies.every(unit=>unit.name.startsWith('新图')));
  assert.equal(generateHuntRoster({...copy,members:[]},71,g.ENCOUNTERS),undefined);
});

for (const id of ['gear_oil_well', 'gear_wall_hard']) {
  test(`${id}：千种合法编成，保留主场解法和行动预算`, () => {
    const sizes = new Set<number>(), tactics = new Set<string>();
    let fallback = 0, mixedMedics = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const mixed = generatedHunt({seed}, id);
      if (!mixed) { fallback++; continue; }
      sizes.add(mixed.enemies.length);
      tactics.add(mixed.tactic);
      assert.equal(new Set(mixed.enemies.map(unit => unit.slot)).size, mixed.enemies.length);
      const battle = g.createBattle([], seed, 0, {mixed, ...g.gearSquadOptions(id)});
      assert.deepEqual(battle.enemy.units.map(unit => unit.slot), mixed.enemies.map(unit => unit.slot));
      const lead = battle.enemy.units.find(unit => unit.slot === mixed.leader)!;
      const partner = battle.enemy.units.find(unit => unit.slot === mixed.partner)!;
      const heals = battle.enemy.units.filter(unit => unit.skill.id === 'mob_mend');
      assert.ok(heals.length <= 1);
      if (id === 'gear_oil_well') {
        assert.deepEqual(heals, [lead]);
        assert.equal(partner.skill.id, mixed.tactic === 'mend_cutter' ? 'mob_reap' : 'mob_smash');
        assert.ok(!battle.enemy.units.some(unit => unit.traitArts?.includes('spring')));
      } else {
        assert.equal(g.colOf(lead.slot), g.colOf(partner.slot));
        assert.ok(partner.slot < lead.slot && partner.shield > 0);
        assert.equal(lead.skill.id, mixed.tactic === 'renewing_core' ? 'mob_stack_shield' : 'mob_lance');
        if (lead.skill.id === 'mob_stack_shield') assert.equal(lead.skill.qiCost, 75);
        if (heals.length) mixedMedics++;
      }
    }
    assert.deepEqual([...sizes].sort(), [2,3,4,5]);
    assert.equal(tactics.size, 2);
    assert.ok(fallback <= 50);
    if (id === 'gear_wall_hard') assert.ok(mixedMedics > 0 && mixedMedics < 1000);
  });
}

test('困难盾墙保留上线前的固定败局，胜后接回新编队；拾遗不掷新阵', () => {
  const id = 'gear_wall_hard';
  const p = {...fresh(37), chapterCleared: 10, huntRetries: {
    [id]: { encounterId: 'boss_shield_stack', modifiers: [], wild: null },
  }};
  const restored = reload(p);
  const before = open(restored,id);
  assert.equal(before.encounterId,'boss_shield_stack');
  assert.equal(before.mixed,undefined);
  assert.equal(before.enemy.units.length,5);
  const begun = start(restored,before,id);
  assert.ok(begun.ok,begun.message);
  const s = begun.state.battleSession!;
  const done = g.settleBattleSession(begun.state,{...s.battle,status:'won'},s.id);
  assert.ok(done.applied);
  assert.equal(open(reload(done.state),id).mixed?.version,2);
  assert.equal(g.huntOpening(done.state,'gear_oil_well',{scavenge:true}).mixed,undefined);
  assert.equal(g.huntOpening(done.state,'gear_oil_well',{huntMutation:'oil_spring'}).mixed,undefined);
});

test('v2 败局保存具体编队；换位、别图胜利、读档或改变生成游标后按原阵重打', () => {
  const p = fresh(54);
  p.discovery = {attempts:4,wins:4};
  const battle = open(p);
  const a = start(p,battle,lane,4);
  assert.ok(a.ok,a.message);
  const running = reload(a.state).battleSession!;
  assert.equal(running.battle.mixed?.version,2);
  const lost = g.settleBattleSession(a.state,{...running.battle,status:'lost'},running.id);
  assert.ok(lost.applied);
  let state = reload(lost.state);
  assert.equal(state.battleSession?.repeatRemaining,0);
  const otherId = 'gear_break_wall';
  const other = start(state,open(state,otherId),otherId);
  assert.ok(other.ok,other.message);
  const otherSession = other.state.battleSession!;
  const result = g.runAutoBattle(otherSession.battle,otherSession.seed);
  assert.equal(result.status,'won');
  state = g.settleBattleSession(other.state,result,otherSession.id).state;
  state = reload(g.placeUnit({...state,huntSeeds:{...state.huntSeeds,[lane]:17}},'hero',1));
  const retry = open(state);
  assert.deepEqual(retry.mixed,running.battle.mixed);
  assert.deepEqual(retry.encounterModifierIds,running.battle.encounterModifierIds);
  assert.ok(g.canRehearseHunt(state,retry,lane));
  const fake = structuredClone(retry);
  fake.mixed!.enemies[0]!.maxHp++;
  assert.ok(!start(state,fake).ok);
  assert.equal(g.huntOpening(state,lane,{scavenge:true}).mixed,undefined);
  const replay = start(state,retry);
  assert.ok(replay.ok,replay.message);
  assert.deepEqual(JSON.parse(JSON.stringify(replay.state.battleSession!.battle.enemy)),running.battle.enemy);
  const s = replay.state.battleSession!;
  const settled = g.settleBattleSession(replay.state,{...s.battle,status:'won'},s.id);
  assert.ok(settled.applied);
  assert.equal(settled.state.huntRetries?.[lane],undefined);
  assert.notEqual(open(settled.state).mixed?.seed,s.battle.mixed?.seed);
  assert.equal(g.settleBattleSession(settled.state,{...s.battle,status:'won'},s.id).applied,false);
});

test('旧版待重试仍使用原混编和补五；结束后常规开场切新版', () => {
  const p = fresh(54);
  const mixed = g.mixedHunt(p,lane)!;
  const old = g.createBattle(g.buildPlayerParty(p),p.seed,0,{mixed,...g.gearSquadOptions(lane)});
  const a = start(p,old);
  assert.ok(a.ok,a.message);
  const s = a.state.battleSession!;
  const lost = reload(g.settleBattleSession(a.state,{...s.battle,status:'lost'},s.id).state);
  const retry = open(lost);
  assert.deepEqual(retry.mixed,mixed);
  assert.equal(retry.enemy.units.length,5);
  const b = start(lost,retry);
  assert.ok(b.ok,b.message);
  const renewed = b.state.battleSession!;
  const won = g.settleBattleSession(b.state,{...renewed.battle,status:'won'},renewed.id).state;
  assert.equal(open(won).mixed?.version,2);
});
