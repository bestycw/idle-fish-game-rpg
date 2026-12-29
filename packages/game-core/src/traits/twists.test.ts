import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';

function fixture(seed = 7) {
  const p = g.createInitialPlayer(2001);
  p.seed = seed;
  p.twin = { hasTwin: true, learned: ['regen', 'chain'], twists: ['torrent', 'circuit'] };
  p.formation = { hero: 2, tieguaili: 8 };
  p.roster.tieguaili = { ...g.defaultProgress('tieguaili'), owned: true, level: 20 };
  p.roster.hero = { ...p.roster.hero!, owned: true, level: 20 };
  return p;
}

function scene(p: g.PlayerState) {
  const battle = g.createBattle(g.buildPlayerParty(p), p.seed, g.pickEncounterIndex('gear_break_wall', 0));
  g.prepareHuntTraits(p, battle, 'gear_break_wall');
  for (const unit of [...battle.player.units, ...battle.enemy.units]) {
    Object.assign(unit, {
      hp: 1000, maxHp: 1000, shield: 0, atk: 100, def: 0, res: 0,
      spd: 1, qi: 0, maxQi: 100, statuses: [], effectAffixIds: [],
      conditionAffixes: [], dodge: 0, block: 0, masteryRating: 0, critRating: 0, counter: 0,
    });
  }
  const hero = battle.player.units.find(u => u.isHero)!;
  const healer = battle.player.units.find(u => u.templateId === 'tieguaili')!;
  healer.skill = { ...healer.skill, tags: ['heal'], targetPattern: 'all', multiplier: 1,
    softModes: undefined, applyStatus: [], effects: [], qiCost: 20, aiWeight: 1 };
  healer.qi = 100;
  healer.spd = 999;
  battle.enemy.units = [battle.enemy.units[0]!];
  battle.enemy.units[0]!.slot = 2;
  return { battle, hero, healer, foe: battle.enemy.units[0]! };
}

test('已学异种重复胜利优先解锁同系永久变招，变招不重复发放', () => {
  const p = fixture();
  p.twin = { hasTwin: true, learned: ['regen', 'chain'] };
  const battle = g.createBattle(g.buildPlayerParty(p), p.seed, g.pickEncounterIndex('gear_raider_trail', 0));
  battle.wild = { id: 'regen', seed: 45, enemyUid: battle.enemy.units[0]!.uid };
  const settlement: g.BattleSettlement = { ...g.EMPTY_SETTLEMENT, source: 'dungeon' };
  assert.equal(g.settleWild(p,battle,false,settlement).state.twin?.twists,undefined);
  assert.equal(g.settleWild(p,battle,true,settlement,g.wildRewards(45)).state.twin?.twists,undefined);
  const initial = g.settleWild({...p,twin:undefined},battle,true,settlement);
  assert.equal(initial.receipt.learnedVariant,'regen');
  assert.equal(initial.state.twin?.twists,undefined);
  const first = g.settleWild(p, battle, true, settlement);
  assert.deepEqual(first.receipt.learnedTwists, ['torrent']);
  assert.deepEqual(first.state.twin?.twists, ['torrent']);
  const secondBattle = structuredClone(battle);
  secondBattle.wild = { ...battle.wild, seed: 46 };
  const second = g.settleWild(first.state, secondBattle, true, settlement);
  assert.equal(second.receipt.learnedTwists?.length, 1);
  assert.equal(new Set(second.state.twin?.twists).size, 2);
});

test('逆流替换再生后，主动溢疗转为更高灵伤且不需要渡生', () => {
  const p = g.setArt(fixture(), 'tieguaili', 'torrent');
  const { battle, healer, foe } = scene(p);
  foe.res = 0;
  const end = g.stepAuto(battle, p.seed);
  const flow = end.events.find(e => e.payload.source === 'overheal_flow');
  assert.equal(flow?.payload.overflow, 200);
  assert.equal(flow?.payload.amount, 150);
  assert.match(String(flow?.payload.artReport), /逆流/);
  assert.ok(healer.t3State?.torrent);
});

test('回路替换连锁后，跳伤降低但按成功跳数回气一次', () => {
  const p = g.setArt(fixture(), 'hero', 'circuit');
  const { battle, hero, foe } = scene(p);
  hero.spd = 1200;
  hero.skill = { ...hero.skill, qiCost: hero.maxQi + 1, tags: ['damage'] };
  foe.slot = 2;
  assert.match(g.twinReport(g.stepAuto(battle,p.seed))!,/回路.*断链/);
  battle.enemy.units.push({ ...structuredClone(foe), uid: 'foe-5', slot: 5, shield: 0 });
  battle.enemy.units.push({ ...structuredClone(foe), uid: 'foe-8', slot: 8, shield: 0 });
  const end = g.stepAuto(battle, p.seed);
  assert.equal(end.events.filter(e => e.payload.source === 'spark').length, 2);
  assert.equal(end.events.filter(e => e.payload.source === 'circuit').length, 1);
  assert.equal(end.events.find(e => e.payload.source === 'circuit')?.payload.qiGain, 20);
  hero.qi=100;
  assert.equal(g.stepAuto(battle,p.seed).events.find(e=>e.payload.source==='circuit')?.payload.qiGain,0);
  assert.equal(g.runAutoBattle(JSON.parse(JSON.stringify(end)),p.seed).events.filter(e=>e.payload.source==='circuit').length,1);
});

test('殉影随阵位造影，敌方击散才反击，剑灵和替死不射箭',()=>{
  const p=fixture();
  p.twin!.twists=['lastShot'];
  p.formation={hero:8,tieguaili:9};
  const {battle,foe,hero}=scene(g.setArt(p,'hero','lastShot'));
  const shades=battle.player.units.filter(u=>u.shadeOf);
  assert.equal(shades.length,7);
  for(const u of shades) u.hp=1;
  foe.spd=1200;
  foe.skill={...foe.skill,qiCost:101,tags:['damage']};
  const shots=(b:g.BattleState)=>b.events.filter(e=>e.payload.source==='lastShot');
  const end=g.stepAuto(battle,p.seed);
  assert.equal(shots(end).length,1);
  assert.equal(shots(end)[0]?.payload.amount,60);
  assert.equal(shots(end)[0]?.payload.targetUid,foe.uid);
  assert.equal(g.summarizeBattle(end).totalDamage,60);
  const spirit=structuredClone(battle);
  for (const u of spirit.player.units) if (u.shadeOf) u.weaponSpiritOf=hero.uid;
  assert.equal(shots(g.stepAuto(spirit,p.seed)).length,0);
  hero.shadowGuard=true;
  assert.ok(g.saveByShadow(battle,hero));
  assert.equal(shots(battle).length,0);
});

test('旧档不得提前赋予变招，非法、重复和缺少本体的记录被清除',()=>{
  const p=fixture();
  assert.equal(g.setArt(p,'hero','lastShot'),p);
  assert.equal(g.setArt(p,'hero','torrent'),p);
  const old=g.normalizeTwin(p,{hasTwin:false,learned:['chain'],
    twists:['circuit','circuit','lastShot','torrent'],arts:[{id:'hero',key:'lastShot'},{id:'hero',key:'circuit'}]});
  assert.deepEqual(old?.twists,['circuit']);
  assert.deepEqual(old?.arts,[{id:'hero',key:'circuit'}]);
  assert.equal(g.normalizeTwin(p,{arts:[{id:'hero',key:'lastShot'}]})?.arts,undefined);
});

test('五连中断保留新变招和原配置，重载不重发，换招不丢收录',()=>{
  const p=g.setArt({...fixture(33),twin:{hasTwin:false,learned:['chain']}},'hero','spark');
  const reload=(s:g.PlayerState)=>g.loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(s)),save(){},clear(){}});
  const open=(s:g.PlayerState,n:number)=>{
    const b=g.createBattle(g.buildPlayerParty(s),s.seed,g.pickEncounterIndex(g.TWIN.source,0),{pressure:.45});
    const start=g.startBattleSession(s,b,{id:`twist-${n}`,source:'dungeon',returnTo:'trials',
      dungeonId:g.TWIN.source,repeatRemaining:n});
    assert.ok(start.ok,start.message);
    return start.state;
  };
  const running=reload(open(p,4));
  const session=running.battleSession!;
  const end=g.runAutoBattle(session.battle,session.seed);
  assert.equal(end.status,'won');
  const earned=reload(g.settleBattleSession(running,end,session.id).state);
  assert.equal(g.settleBattleSession(earned,end,session.id).applied,false);
  assert.deepEqual(earned.twin?.twists,['circuit']);
  assert.equal(g.artOn(earned,'hero'),'spark');
  assert.equal(g.setArt(earned,'hero','circuit'),earned);
  const again=open(earned,3);
  const lost=reload(g.settleBattleSession(again,{...again.battleSession!.battle,status:'lost'},'twist-3').state);
  assert.deepEqual(g.huntReceipt(lost)?.learnedTwists,['circuit']);
  const changed=reload(g.setArt(lost,'hero','circuit'));
  assert.equal(g.artOn(changed,'hero'),'circuit');
  assert.deepEqual(g.setArt(changed,'hero','spark').twin?.twists,['circuit']);
});

test('已学系收齐后加掷异纹：保留原判定、同种择高、不多发装备',()=>{
  const p=fixture();
  p.twin!.twists=[...g.twists];
  const item=g.generateEquipment(g.createRng(5),'weapon',{rarity:'rare'});
  p.inventory.push(item);
  const battle=g.createBattle(g.buildPlayerParty(p),7,0);
  let added=0,improved=0;
  for(let seed=1;seed<=1000;seed++){
    battle.wild={id:'twin',seed,enemyUid:battle.enemy.units[0]!.uid};
    const {state,receipt}=g.settleWild(p,battle,true,{...g.EMPTY_SETTLEMENT,equipment:item});
    const old=g.wildRewards(seed);
    const result=receipt.equipment!;
    assert.equal(receipt.learnedTwists,undefined);
    assert.equal(state.inventory.length,p.inventory.length);
    assert.equal(state.inventory.at(-1),result);
    assert.ok((result.rareAffixes?.filter(a=>a.defId?.startsWith('wild_')).length ?? 0)<=1);
    const value=g.wildAffix(result)?.value ?? 0;
    const previous=old.gear ? g.wildAffix(g.imprint(item,'twin',old.roll))!.value : 0;
    assert.ok(value>=previous);
    if(!old.learn) assert.equal(value,previous);
    if(value>previous) previous ? improved++ : added++;
  }
  assert.ok(added>0 && improved>0);
});
