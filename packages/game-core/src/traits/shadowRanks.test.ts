import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';

function setup(seed: number, formation: g.PlayerState['formation'], bone?: boolean) {
  const p = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p.seed = seed;
  p.twin = { learned:['regen'] };
  p.formation = formation;
  for (const id of Object.keys(formation)) {
    p.roster[id] = { ...p.roster[id]!, owned:true, level:5 };
  }
  if (bone !== undefined) {
    const chest = g.generateEquipment(g.createRng(72),'chest',{rarity:'common'});
    if (bone) chest.inheritance = 'bone';
    p.inventory.push(chest);
    p.characterEquip!.zhinu = {chest:chest.id};
  }
  return g.setArt(g.setArt(g.setArt(p,'hero','borrow'),'kit_hero_chest','guard'),'kit_hero_weapon','raise');
}

function open(p:g.PlayerState, dungeonId:string) {
  const battle = g.createBattle(g.buildPlayerParty(p),p.seed,g.pickEncounterIndex(dungeonId,0),{
    pressure:g.gearDungeonBattlePressure(dungeonId),rollEncounterModifiers:true,
  });
  const start = g.startBattleSession(p,battle,{id:'ranks',source:'dungeon',dungeonId,returnTo:'trials'});
  assert.ok(start.ok);
  return start.state.battleSession!.battle;
}

test('五人满编可留一整排同源影夺盾，移走一影破阵，旧快照仍需两排',()=>{
  const p=setup(4992,{hero:2,machao:1,xushu:7,libai:8,huarong:9});
  p.chapterCleared=3;
  const id='gear_wall_hard';
  const preview=g.shadowFormation(p,g.previewPartyForTraits(p));
  assert.equal(preview.ranked?.templateId,'hero');
  assert.deepEqual(preview.rankedRows.map(r=>r.slots),[[4,5,6]]);
  const moved=g.placeUnit(p,'xushu',4);
  assert.equal(g.shadowFormation(moved,g.previewPartyForTraits(moved)).ranked,undefined);
  const shared=g.setArt(p,'machao','borrow');
  assert.equal(g.shadowFormation(shared,g.previewPartyForTraits(shared)).ranked,undefined);
  const index=g.pickUnlockedEncounterIndex(p,id,p.encounterIndex);
  const started=g.startBattleSession(p,g.buildBagTrialOpening(p,id,index)!,{
    id:'five-ranks',source:'dungeon',dungeonId:id,returnTo:'trials',
  });
  assert.ok(started.ok);
  const b=g.normalizeBattleSession(JSON.parse(JSON.stringify(started.state.battleSession)))!.battle;
  assert.equal(b.player.units.filter(u=>!u.shadeOf && !u.weaponSpiritOf).length,5);
  assert.equal(b.mixed?.version,2);
  assert.equal(b.enemy.units.length,b.mixed.enemies.length);
  assert.deepEqual(b.player.units.filter(u=>u.shadeOf).map(u=>u.slot),preview.cells.map(c=>c.slot));
  const hero=b.player.units.find(u=>u.isHero)!;
  hero.spd=1000;
  b.enemy.units[0]!.shield=5000;
  const amount=(battle:g.BattleState)=>g.summarizeBattle(g.stepAuto(battle,p.seed)).shadow.shattered;
  assert.equal(amount({...b,shadowRules:2}),0);
  assert.equal(amount(b),hero.atk);
  g.vanish(b,b.player.units,b.player.units.find(u=>u.slot===5)!);
  assert.equal(amount(b),0);
  g.raiseShadow(b,hero);
  assert.equal(amount(b),hero.atk);
});

test('五人剑灵先占位：占中排破阵，改占侧翼则保阵，预览与实战一致',()=>{
  const p=setup(4992,{hero:2,machao:1,xushu:7,libai:8,huarong:9});
  p.chapterCleared=3;
  const weapon=g.generateEquipment(g.createRng(43),'weapon',{rarity:'rare',itemLevel:8});
  p.inventory.push(weapon);
  p.materials={mat_ore_spirit:1};
  const forged=g.forgeWeaponSpirit(p,weapon.id,'hero');
  assert.ok(forged.ok);
  for (const [slot,spiritSlot] of [[2,3],[1,4]] as const) {
    const state=g.placeUnit(forged.state,'hero',slot);
    const party=g.previewPartyForTraits(state);
    const preview=g.shadowFormation(state,party);
    assert.equal(party.length,5);
    assert.equal(preview.spirit?.slot,spiritSlot);
    assert.equal(!!preview.ranked,spiritSlot===3);
    const b=open(state,'gear_wall_hard');
    assert.equal(b.player.units.find(u=>u.weaponSpiritOf)?.slot,spiritSlot);
    assert.deepEqual(b.player.units.filter(u=>u.shadeOf&&!u.weaponSpiritOf).map(u=>u.slot),
      preview.cells.map(c=>c.slot));
    assert.equal(b.log.some(line=>line.includes('夺盾阵成')),!!preview.ranked);
  }
});

test('同档换位：叠盾同排胜、灵阵分排胜，开局预览与实际格子一致',()=>{
  for (const [id,seed,sameRowWins] of [['gear_shield_vault',7,true],['gear_spirit_gate',10974,false]] as const) {
    for (const slot of [3,8] as const) {
      const p=setup(seed,{hero:2,huangzhong:slot});
      const preview=g.shadowFormation(p,g.previewPartyForTraits(p));
      const b=open(p,id);
      assert.equal(!!preview.ranked,slot===3);
      assert.deepEqual(preview.cells.map(c=>c.slot), b.player.units.filter(u=>u.shadeOf).map(u=>u.slot));
      const end=g.runAutoBattle(b,seed);
      assert.equal(end.status==='won',(slot===3)===sameRowWins);
      assert.equal(g.summarizeBattle(end).shadow.shattered>0,slot===3 && sameRowWins);
    }
  }
});

test('两排须属同一本体；阵破失效，召回恢复；碎盾按上限扣除，不重复记伤',()=>{
  const p=setup(7,{hero:2,huangzhong:3});
  const b=open(p,'gear_shield_vault');
  const hero=b.player.units.find(u=>u.isHero)!;
  hero.spd=1000;
  const shade=b.player.units.find(u=>u.slot===8)!;
  const victim=b.enemy.units.find(u=>u.slot===1)!;
  victim.shield=5000;
  const strike=()=>g.stepAuto(b,p.seed);
  assert.equal(g.summarizeBattle(g.stepAuto({...b,shadowRules:1},p.seed)).shadow.shattered,0);
  const broken=structuredClone(b);
  broken.player.units.find(u=>u.slot===8)!.shadeOf=broken.player.units.find(u=>u.slot===3)!.uid;
  assert.equal(g.summarizeBattle(g.stepAuto(broken,p.seed)).shadow.shattered,0);
  g.vanish(b,b.player.units,shade);
  assert.equal(g.summarizeBattle(strike()).shadow.shattered,0);
  assert.equal(g.summarizeBattle(b).firstDown,null);
  g.raiseShadow(b,hero);
  const next=strike();
  const summary=g.summarizeBattle(next);
  assert.equal(summary.shadow.shattered, Math.round(hero.atk * 7 * 10) / 10);
  assert.equal(summary.shadow.raised,1);
  assert.equal(next.events.filter(e=>e.payload.art==='shatter').length,1);
  const shatter=next.events.find(e=>e.payload.art==='shatter')!;
  assert.equal(shatter.payload.targetUid,victim.uid);
  const expectedTaken = Math.round(hero.atk * 7 * 10) / 10;
  const expectedLoss = Math.round(Math.min(victim.hp, expectedTaken) * 10) / 10;
  assert.equal(shatter.payload.amount, Math.round((expectedTaken + expectedLoss) * 10) / 10);
  assert.equal(victim.shield,5000);
  assert.equal(g.summarizeBattle(JSON.parse(JSON.stringify(next))).shadow.shattered,summary.shadow.shattered);
});

test('同一件胸甲只改回魂骨：织女在落鸦召影一次翻盘',()=>{
  const outcomes=[false,true].map(bone=>{
    const p=setup(7983,{hero:2,huangzhong:8,zhinu:5},bone);
    const end=g.runAutoBattle(open(p,'gear_arrow_lane'),p.seed);
    assert.equal(end.events.filter(e=>e.payload.art==='bone').length,Number(bone));
    return end.status;
  });
  assert.deepEqual(outcomes,['lost','won']);
});

test('单体治疗优先负伤真人，影子的复刻也不抢救治名额',()=>{
  const p=setup(7,{hero:2,huatuo:8});
  const b=open(g.setArt(p,'huatuo','borrow'),'gear_arrow_lane');
  const healer=b.player.units.find(u=>u.templateId==='huatuo')!;
  healer.spd=999;
  healer.qi=100;
  healer.skill.aiWeight=1;
  const hero=b.player.units.find(u=>u.isHero)!;
  hero.hp=35;
  for (const shade of b.player.units.filter(u=>u.shadeOf)) shade.hp=1;
  const next=g.stepAuto(b,p.seed);
  const heals=next.events.filter(e=>e.code==='heal');
  assert.ok(heals.length>1);
  assert.ok(heals.every(e=>e.payload.targetUid===hero.uid));
  assert.ok(g.summarizeBattle(next).shadow.healing>0);
});

test('流血和毒致死逐次消耗替身，无影才倒下',()=>{
  for (const statusId of ['bleed','poison','corruption','stagger','']) {
    const b=open(setup(812,{hero:2}),'gear_break_wall');
    const hero=b.player.units.find(u=>u.isHero)!;
    hero.hp=1; hero.spd=999;
    if (statusId) {
      b.encounterModifierIds=[];
      hero.statuses=[{statusId,remaining:2,value:2}];
    }
    const next=g.stepAuto(b,812);
    assert.ok(next.events.some(e=>e.payload.art==='guard'),statusId);
    assert.ok(!next.player.units.find(u=>u.isHero)!.dead);
    b.player.units=[hero];
    assert.equal(g.stepAuto(b,812).status,'lost',statusId);
  }
});

test('影铸武器占据阵位但不行动，仅伤害技能触发补攻且只计一次',()=>{
  const p=setup(812,{hero:2});
  const weapon=g.generateEquipment(g.createRng(43),'weapon',{rarity:'rare',itemLevel:8});
  p.inventory.push(weapon);
  p.materials={mat_ore_spirit:1};
  const forged=g.forgeWeaponSpirit(p,weapon.id,'hero');
  assert.equal(forged.ok,true);
  const b=open(forged.state,'gear_break_wall');
  const spirit=b.player.units.find(u=>u.weaponSpiritOf);
  const hero=b.player.units.find(u=>u.templateId==='hero')!;
  assert.ok(spirit);
  assert.notEqual(spirit!.slot,hero.slot);
  assert.equal(new Set(b.player.units.map(u=>u.slot)).size,b.player.units.length);
  hero.qi=100; hero.spd=999; hero.skill.aiWeight=1;
  for(const enemy of b.enemy.units) enemy.hp=enemy.maxHp=5000;
  const after=g.stepAuto(b,p.seed);
  assert.ok(after.events.some(e=>e.payload.source==='weapon_spirit' && e.payload.ownerUid===hero.uid));
  assert.ok(!after.events.some(e=>e.payload.source==='weapon_spirit' && e.payload.standaloneDamage));
  assert.ok(!after.events.some(e=>e.code==='action' && e.payload.actor===spirit!.name));
  for (const tag of ['heal','shield']) {
    hero.hp=10; b.encounterModifierIds=[];
    hero.skill={...hero.skill,tags:[tag==='heal'?'heal':'guard'],targetPattern:'all',
      applyStatus:tag==='heal'?[]:[{statusId:'shield'}]};
    const support=g.stepAuto(b,p.seed);
    assert.ok(support.events.some(e=>e.code===(tag==='heal'?'heal':'shield_gain')),tag);
    assert.ok(!support.events.some(e=>e.payload.source==='weapon_spirit' && e.payload.ownerUid),tag);
  }
});

test('镜饵将同一闲置武器规则放入敌阵，不占已有人阵位', () => {
  const p = setup(813,{hero:2});
  const weapon=g.generateEquipment(g.createRng(44),'weapon',{rarity:'rare',itemLevel:8});
  p.inventory.push(weapon);
  p.mirrorBait={itemId:weapon.id};
  const battle=g.createBattle(g.buildPlayerParty(p),p.seed,g.pickEncounterIndex('gear_break_wall',0),{
    pressure:g.gearDungeonBattlePressure('gear_break_wall'),
  });
  g.prepareEnemyWeaponSpirit(p,battle);
  const spirit=battle.enemy.units.find(u=>u.weaponSpiritOf);
  assert.ok(spirit);
  assert.equal(spirit!.name,`镜铸·${weapon.name}`);
  assert.equal(new Set(battle.enemy.units.map(u=>u.slot)).size,battle.enemy.units.length);
  assert.equal(battle.player.units.some(u=>u.weaponSpiritOf),false);
  const owner=battle.enemy.units.find(u=>u.uid===spirit!.weaponSpiritOf)!;
  owner.qi=100; owner.spd=999; owner.skill.aiWeight=1;
  for(const ally of battle.player.units) ally.hp=ally.maxHp=5000;
  assert.ok(g.stepAuto(battle,p.seed).events.some(e=>e.code==='shield_gain'));
  assert.ok(!g.stepAuto(battle,p.seed).events.some(e=>e.payload.source==='weapon_spirit' && e.payload.ownerUid));
  owner.skill={...owner.skill,tags:['damage'],applyStatus:[],targetPattern:'single'};
  const after=g.stepAuto(battle,p.seed);
  assert.ok(after.events.some(e=>e.payload.source==='weapon_spirit' && e.payload.ownerUid===owner.uid));
});

test('正式开战一次性消耗镜饵，并把敌方剑灵写进可恢复的战斗快照', () => {
  const p = setup(814,{hero:2});
  const weapon=g.generateEquipment(g.createRng(45),'weapon',{rarity:'rare',itemLevel:8});
  p.inventory.push(weapon);
  p.mirrorBait={itemId:weapon.id};
  p.materials={mat_ore_spirit:0,mat_herb_mist:0};
  const index=g.pickEncounterIndex('gear_break_wall',0);
  const battle=g.createBattle(g.buildPlayerParty(p),p.seed,index,{
    pressure:g.gearDungeonBattlePressure('gear_break_wall'),
  });
  const started=g.startBattleSession(p,battle,{
    id:'mirror-bait-once',source:'dungeon',dungeonId:'gear_break_wall',
    returnTo:'trials',mirrorBait:true,
  });
  assert.equal(started.ok,true);
  assert.equal(started.state.mirrorBait,undefined);
  assert.equal(started.state.battleSession?.mirrorBait,true);
  assert.ok(started.state.battleSession?.battle.enemy.units.some(unit=>unit.weaponSpiritOf));
  assert.ok(g.normalizeBattleSession(JSON.parse(JSON.stringify(started.state.battleSession))));
  const final=g.runAutoBattle(started.state.battleSession!.battle,started.state.battleSession!.seed);
  const settled=g.settleBattleSession(started.state,final,'mirror-bait-once');
  assert.equal(settled.applied,true);
  assert.ok(settled.state.battleSession?.settlement?.lines.some(line=>line.includes('镜饵')));
});
