import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';
import { ENCOUNTERS } from './encounters.js';

test('碎星阵仅调整3号铁壁的物防，保留原首领、灵防与叠盾技能', () => {
  const origin = ENCOUNTERS.find(e=>e.id==='boss_spirit_wall')!;
  const nova = ENCOUNTERS.find(e=>e.id==='boss_spirit_wall_nova')!;
  const leader = origin.enemies.find(u=>u.slot===5)!;
  const guard = nova.enemies.find(u=>u.slot===3)!;
  assert.equal(leader.def,64);
  assert.equal(guard.def,44);
  assert.equal(guard.skillId,'mob_guard');
  assert.equal(guard.res,leader.res);
  assert.equal(nova.enemies.find(u=>u.slot===1)!.def,origin.enemies.find(u=>u.slot===1)!.def);
  assert.equal(nova.enemies.find(u=>u.slot===5)!.skillId,'mob_star');
});

test('每种猎装遭遇都有三套可实战的敌阵，人数、站位、技能组合均变化', () => {
  for (const dungeon of g.GEAR_DUNGEON_DEFS) {
    const pool = dungeon.encounterPool;
    for (const [i, id] of pool.entries()) {
      const forms = [0, 1, 2].map(round => g.pickEncounter(dungeon.id, round * pool.length + i));
      assert.equal(forms[0]!.id, id);
      assert.equal(new Set(forms.map(e => e.id)).size, 3, id);
      assert.equal(new Set(forms.map(e => e.enemies.length)).size, 3, id);
      assert.equal(new Set(forms.map(e => e.enemies.map(u => u.slot).sort().join())).size, 3);
      assert.equal(new Set(forms.map(e => [...new Set(e.enemies.map(u => u.skillId))].sort().join())).size, 3, id);
      for (const e of forms) {
        assert.equal(new Set(e.enemies.map(u => u.slot)).size, e.enemies.length);
        assert.equal(e.enemies.filter(u => u.rank === 'boss').length, Number(id.startsWith('boss_')));
        for (const u of e.enemies) {
          assert.ok(u.slot >= 1 && u.slot <= 9 && u.maxHp > 0);
          assert.equal(g.getSkill(u.skillId).id, u.skillId);
        }
      }
    }
  }
});

test('敌阵随游标轮换、失败保持，镜界与战中读档识别实际阵型', () => {
  assert.ok(g.pickEncounterIndex('gear_break_wall',1) > g.pickEncounterIndex('gear_break_wall',0));
  assert.equal(g.pickEncounterIndex('gear_break_wall',0), g.pickEncounterIndex('gear_break_wall',3));
  assert.equal(g.pickEncounterIndex('gear_break_wall',2), g.pickEncounterIndex('gear_break_wall',5));
  const player = g.skipPrologueToMainline(g.createInitialPlayer(7));
  player.twin = { learned:['regen'] };
  player.encounterIndex = 2;
  const index = g.pickUnlockedEncounterIndex(player,'gear_break_wall',player.encounterIndex);
  const rank = ENCOUNTERS[index]!;
  assert.equal(rank.formationOf,'hunt_wall_patrol');
  const names = g.createBattleDisplayOpts(player,index,{dungeonId:'gear_break_wall',battleSeed:9});
  assert.match(names.encounterDisplayName!,/冲车阵/);
  assert.equal(names.enemyDisplayNames!.length,rank.enemies.length);
  assert.equal(names.enemyDisplayNames![0],'巡廊盾长');
  assert.ok(g.createBattle(g.buildPlayerParty(player),1,index).encounterId.endsWith('_spear'));

  const withArts = g.setArt(player,'hero','borrow');
  const opts = {pressure:g.gearDungeonBattlePressure('gear_break_wall'),rollEncounterModifiers:true};
  const prepared = g.createBattle(g.buildPlayerParty(withArts),7,index,opts);
  const before = structuredClone(prepared);
  g.prepareHuntTraits(withArts,prepared,'gear_break_wall');
  assert.ok(prepared.player.units.some(u=>u.shadeOf));
  assert.equal(before.player.units.length,2);
  const start = g.startBattleSession(withArts,before,{source:'dungeon',id:'rank',dungeonId:'gear_break_wall',returnTo:'trials'});
  assert.ok(start.ok,start.message);
  assert.ok(start.state.battleSession!.battle.player.units.some(u=>u.shadeOf));
  assert.deepEqual(start.state.battleSession!.battle,prepared);
  const loaded = g.loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(start.state)),save:()=>{},clear:()=>{}});
  assert.deepEqual(loaded.battleSession?.battle.enemy,JSON.parse(JSON.stringify(prepared.enemy)));
  const loss = g.settleBattleSession(loaded,{...prepared,status:'lost'},'rank');
  assert.equal(loss.applied,true);
  assert.equal(g.pickUnlockedEncounterIndex(loss.state,'gear_break_wall',loss.state.encounterIndex),index);
  const mirror = g.startBattleSession(withArts,before,{source:'dungeon',id:'mirror',mirror:true,dungeonId:'gear_break_wall',returnTo:'trials'});
  assert.ok(mirror.ok,mirror.message);
  const mirrored = mirror.state.battleSession!.battle;
  assert.ok(mirrored.enemy.units.some(u=>u.shadeOf));
  assert.equal(mirrored.enemy.units.length,9);
  const projected = g.createBattle(g.buildPlayerParty(withArts),7,index,opts);
  g.prepareHuntTraits(withArts,projected,'gear_break_wall',true);
  assert.deepEqual(projected.enemy.units.map(u=>[u.name,u.slot,u.shadeOf]),mirrored.enemy.units.map(u=>[u.name,u.slot,u.shadeOf]));
});

test('油火井的不同敌阵确实施放技能，按实际医士对位可以翻盘', () => {
  for (const [cursor, movedSlot, skill] of [[0,9,'mob_mend'],[1,7,'mob_sweep'],[2,4,'mob_heal_block']] as const) {
    let base = 0, moved = 0, casts = 0;
    for (let i=0;i<20;i++) {
      const seed=7+i*997;
      const p=g.skipPrologueToMainline(g.createInitialPlayer(seed));
      p.encounterIndex=cursor;
      for (const slot of [null, movedSlot]) {
        const q=slot===null?p:g.placeUnit(p,'hero',slot);
        const index=g.pickUnlockedEncounterIndex(q,'gear_oil_well',cursor);
        const b=g.createBattle(g.buildPlayerParty(q),seed,index,{pressure:g.gearDungeonBattlePressure('gear_oil_well'),rollEncounterModifiers:true});
        const opened=g.startBattleSession(q,b,{source:'dungeon',id:`rank-${i}`,dungeonId:'gear_oil_well',returnTo:'trials'});
        assert.ok(opened.ok,opened.message);
        const end=g.runAutoBattle(opened.state.battleSession!.battle,seed);
        if (slot===null) base+=Number(end.status==='won'); else moved+=Number(end.status==='won');
        if (slot===null) casts+=end.enemy.units.filter(u=>u.skill.id===skill && u.skillCastCount).length;
      }
    }
    assert.ok(casts>0,skill);
    if (cursor!==1) assert.ok(moved>base+5,`${cursor}: ${base} → ${moved}`);
  }
});

test('锁灵阵：同两人分守7、9号击破双翼；五连每一场使用胜后游标，断线沿用快照', () => {
  const fresh = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  fresh.twin = {learned:['regen']};
  for (const id of ['hero','huangzhong']) fresh.roster[id]!.level = 5;
  const p = g.setArt(g.setArt(g.setArt(fresh,'hero','borrow'),'kit_hero_chest','guard'),'kit_hero_weapon','raise');
  function launch(player: g.PlayerState, dungeonId: string, repeatRemaining = 0) {
    const index = g.pickUnlockedEncounterIndex(player,dungeonId,player.encounterIndex);
    const battle = g.createBattle(g.buildPlayerParty(player),player.seed+player.wins,index,
      {pressure:g.gearDungeonBattlePressure(dungeonId),rollEncounterModifiers:true});
    const start = g.startBattleSession(player,battle,{id:`run-${repeatRemaining}`,source:'dungeon',dungeonId,repeatRemaining,returnTo:'trials'});
    assert.ok(start.ok,start.message);
    return start.state;
  }
  const wins = (formation:g.PlayerState['formation']) => Array.from({length:20},(_,i)=>{
    const state=launch({...p,formation,seed:7+i*997,encounterIndex:2},'gear_spirit_gate');
    assert.equal(state.battleSession!.battle.encounterId,'boss_spirit_wall_pin');
    return g.runAutoBattle(state.battleSession!.battle,state.seed).status;
  }).filter(s=>s==='won').length;
  assert.ok(wins({hero:7,huangzhong:9}) > wins({hero:2,huangzhong:8})+10);

  let player = p;
  const ranks = [];
  for (let remaining=4;remaining>=0;remaining--) {
    const started=launch(player,'gear_break_wall',remaining);
    const saved=g.loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(started)),save:()=>{},clear:()=>{}});
    const session=saved.battleSession!;
    ranks.push(session.battle.encounterId);
    const final=g.runAutoBattle(session.battle,session.seed);
    assert.equal(final.status,'won');
    player=g.settleBattleSession(saved,final,session.id).state;
    assert.equal(g.settleBattleSession(player,final,session.id).applied,false);
  }
  assert.deepEqual(ranks,['hunt_wall_patrol','hunt_wall_patrol_wings','hunt_wall_patrol_spear','hunt_wall_patrol','hunt_wall_patrol_wings']);
  assert.equal(player.stamina,50);
  assert.equal(player.wins,p.wins+5);
});
