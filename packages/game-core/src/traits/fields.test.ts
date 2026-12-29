import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';
import { qiPerJump, spreadDamage } from './combatRules.js';
import type { AbilityHooks } from './abilityHooks.js';

function fixture(seed=7) {
  const p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p.seed=seed;
  p.chapterCleared=10;
  p.twin={hasTwin:false,learned:['regen','chain']};
  p.formation={hero:2,tieguaili:8};
  p.roster.tieguaili={...g.defaultProgress('tieguaili'),owned:true,level:20};
  p.roster.hero!.level=20;
  return p;
}
function scene(arts:g.Art['key'][]=[],seed=7) {
  let p=fixture(seed);
  for (const key of arts) {
    const slot=g.ARTS[key].slot;
    p=g.setArt(p,slot==='person' ? (key==='spring'?'tieguaili':'hero') : p.characterEquip!.hero![slot]!,key);
  }
  const b=g.createBattle(g.buildPlayerParty(p),seed,g.pickEncounterIndex('gear_break_wall',0));
  g.prepareHuntTraits(p,b,'gear_break_wall');
  for (const u of [...b.player.units,...b.enemy.units]) {
    Object.assign(u,{hp:1000,maxHp:1000,shield:0,atk:100,def:0,res:0,qi:0,spd:1,dodge:0,critRating:0,
      masteryRating:0,counter:0,block:0,effectAffixIds:[],conditionAffixes:[],statuses:[],linkHeal:false});
  }
  const hero=b.player.units.find(u=>u.isHero)!;
  const healer=b.player.units.find(u=>!u.isHero)!;
  healer.skill={...healer.skill,tags:['heal'],targetPattern:'all',multiplier:1,softModes:undefined,
    applyStatus:[],effects:[],qiCost:20,aiWeight:1};
  healer.qi=100;
  healer.spd=500;
  const foe=b.enemy.units[0]!;
  foe.slot=2;
  b.enemy.units=[foe];
  return {b,hero,healer,foe};
}
const proc=(b:g.BattleState,id:string)=>b.events.filter(e=>e.payload.source===id);
const resume=(b:g.BattleState):g.BattleState=>JSON.parse(JSON.stringify(b));

test('同根只分享人物再生，按缺血截断；独排、禁疗和未启用联动的旧档不分享',()=>{
  const {b,hero,healer,foe}=scene(['regen','mend']);
  hero.hp=420;
  foe.spd=999;
  foe.skill={...foe.skill,qiCost:foe.maxQi+1};
  healer.hp=940;
  const keys=hero.traitArts!;
  assert.equal(g.previewArtPair(keys,hero,b.player.units)?.missing,'需同排队友');
  assert.equal(proc(g.stepAuto(b,7),'sharedRoot').length,0);
  healer.slot=3;
  const next=g.stepAuto(b,7);
  assert.deepEqual(proc(next,'sharedRoot').map(e=>e.payload.amount),[60]);
  assert.deepEqual(proc(next,'regen').map(e=>e.payload.amount),[180,100]);
  assert.equal(g.summarizeBattle(next).rows.find(u=>u.uid===hero.uid)?.healing,340);
  const old=resume(b);
  delete old.player.units.find(u=>u.isHero)!.t3State!.artPair;
  assert.equal(proc(g.stepAuto(old,7),'sharedRoot').length,0);
  healer.statuses=[{statusId:'heal_block',remaining:3}];
  assert.equal(proc(g.stepAuto(b,7),'sharedRoot').length,0);
});

test('合雷两槽顺序不限，中途读档后只追击一次，旧档保留两次原传导',()=>{
  for (const skillFirst of [false,true]) {
    const {b,hero,foe,healer}=scene(['chain','relay']);
    assert.equal(g.previewArtPair(hero.traitArts!,healer,b.player.units)?.missing,'需伤害技能');
    b.enemy.units.push({...structuredClone(foe),uid:'backup',slot:8,hp:500});
    hero.spd=999;
    hero.skill={...hero.skill,tags:['damage'],effects:[],applyStatus:[],targetPattern:'single',
      multiplier:1,aiWeight:1,qiCost:30,softModes:undefined};
    const attack=(battle:g.BattleState,skill:boolean)=>{
      battle.actedUids=[];
      battle.player.units.find(u=>u.isHero)!.qi=skill?100:0;
      return g.stepAuto(battle,7);
    };
    const first=attack(b,skillFirst);
    assert.equal(proc(first,'chain').length,1);
    assert.equal(proc(first,'twinBolt').length,0);
    const second=attack(resume(first),!skillFirst);
    assert.equal(proc(second,'chain').length,2);
    assert.deepEqual(proc(second,'twinBolt').map(e=>e.payload.targetUid),['backup']);
    assert.equal(proc(attack(resume(second),true),'twinBolt').length,1);
    delete first.player.units.find(u=>u.isHero)!.t3State!.artPair;
    const old=attack(first,!skillFirst);
    assert.equal(proc(old,'chain').length,2);
    assert.equal(proc(old,'twinBolt').length,0);
  }
});

test('回春与同排导流：只计实疗，先结算群疗；异排和禁疗不能接力',()=>{
  const {b,hero,healer}=scene(['spring','flow']);
  hero.hp=800;
  healer.slot=3;
  healer.hp=850;
  const next=g.stepAuto(b,7);
  assert.equal(proc(next,'flow')[0]?.payload.amount,35);
  assert.equal(proc(next,'spring').length,0);
  healer.slot=8;
  assert.equal(proc(g.stepAuto(b,7),'flow').length,0);
  healer.slot=3;
  healer.hp=1000;
  const shield=g.stepAuto(b,7);
  assert.equal(proc(shield,'spring')[0]?.payload.amount,81);
  assert.equal(proc(shield,'overheal_flow').length,0);
  healer.statuses=[{statusId:'heal_block',remaining:3}];
  assert.equal(proc(g.stepAuto(b,7),'flow').length,0);
  assert.equal(proc(g.stepAuto(b,7),'spring').length,0);
});

test('返魂：真倒下后等队友治疗，复起不重置次数，也不触发旧版再生',()=>{
  const {b,hero,foe}=scene(['returnSoul']);
  hero.hp=1;
  foe.spd=999;
  const down=g.stepAuto(b,7);
  assert.equal(down.player.units.find(u=>u.isHero)?.t3State?.returnSoul,'waiting');
  const first=g.stepAuto(resume(down),7);
  assert.equal(proc(first,'returnSoul')[0]?.payload.amount,350);
  assert.equal(proc(first,'regen').length,0);
  first.player.units.find(u=>u.isHero)!.hp=1;
  first.actedUids=[];
  const again=g.stepAuto(g.stepAuto(first,7),7);
  assert.equal(proc(again,'returnSoul').length,1);
  assert.ok(again.player.units.find(u=>u.isHero)!.dead);
});

test('敌方也可使用返魂，同一次治疗只复起格号最小的一人',()=>{
  const {b,hero,healer,foe}=scene();
  foe.skill=structuredClone(healer.skill);
  foe.qi=100;
  foe.spd=900;
  foe.hp=650;
  hero.spd=999;
  for (const slot of [8,5] as const) {
    b.enemy.units.push({...structuredClone(foe),uid:`fallen${slot}`,slot,hp:0,dead:true,
      traitArts:['returnSoul'],t3State:{returnSoul:true}});
  }
  const down=g.stepAuto(b,7);
  assert.equal(down.enemy.units.filter(u=>u.t3State?.returnSoul==='waiting').length,2);
  const after=g.stepAuto(resume(down),7);
  assert.deepEqual(proc(after,'returnSoul').map(e=>e.payload.targetUid),['fallen5']);
  assert.equal(after.enemy.units.find(u=>u.uid==='fallen8')?.t3State?.returnSoul,'waiting');
});

test('引雷不回跳，引线只按本击削盾量，不触发旧版连锁',()=>{
  const {b,hero,foe}=scene(['spark','conduct']);
  hero.spd=999;
  foe.shield=20;
  for (const slot of [5,8] as const) b.enemy.units.push({...structuredClone(foe),uid:`next${slot}`,slot,shield:0});
  const after=g.stepAuto(b,7);
  assert.deepEqual(proc(after,'spark').map(e=>e.payload.targetUid),['next5','next8']);
  assert.equal(proc(after,'conduct')[0]?.payload.amount,14);
  assert.equal(proc(after,'chain').length,0);
  assert.equal(proc(g.runAutoBattle(resume(after),7),'spark').length,2);
  assert.match(g.twinReport(after)!,/引线/);
  assert.equal(hero.t3State?.spark,true);
});

test('引雷击散影卫触发遗箭，施法者被反杀时中断下一跳',()=>{
  const {b,hero,foe}=scene(['spark']);
  hero.spd=999;
  hero.hp=1;
  foe.traitArts=['lastShot'];
  for (const slot of [5,8] as const) b.enemy.units.push({...structuredClone(foe),uid:`shade${slot}`,
    slot,shadeOf:foe.uid,hp:1,traitArts:[]});
  const after=g.stepAuto(b,7);
  assert.equal(proc(after,'lastShot').length,1);
  assert.equal(proc(after,'spark').length,1);
  assert.ok(after.player.units.find(u=>u.isHero)?.dead);
});

test('全盾伤不消耗引雷；旧快照无招式 ID 时能续打，已用次数不会重放',()=>{
  const {b,hero,foe}=scene(['spark']);
  hero.spd=999;
  foe.shield=900;
  delete hero.traitArts;
  b.enemy.units.push({...structuredClone(foe),uid:'next5',slot:5,shield:0});
  const blocked=g.stepAuto(resume(b),7);
  const owner=blocked.player.units.find(u=>u.isHero)!;
  assert.equal(proc(blocked,'spark').length,0);
  assert.equal(owner.t3State?.spark,true);
  blocked.enemy.units.find(u=>u.uid===foe.uid)!.shield=0;
  blocked.actedUids=[];
  const first=g.stepAuto(resume(blocked),7);
  assert.equal(proc(first,'spark').length,1);
  assert.equal(first.player.units.find(u=>u.isHero)?.t3State?.spark,false);
  first.actedUids=[];
  assert.equal(proc(g.stepAuto(resume(first),7),'spark').length,1);
});

test('只注册装备定义即可复用破盾、同列传伤和回气，敌我使用同一规则',t=>{
  const key='testShieldShock' as g.Legacy;
  const hooks: AbilityHooks = {
    onShieldBreak:spreadDamage({source:key,name:'震盾',base:c=>c.absorbed,range:'column',rates:[.5],
      after:qiPerJump(4,'testShieldQi','震盾')}),
  };
  Object.defineProperty(g.LEGACIES,key,{configurable:true,enumerable:true,value:{name:'震盾',needs:['raise'],hooks}});
  t.after(()=>Reflect.deleteProperty(g.LEGACIES,key));

  for (const side of ['player','enemy'] as const) {
    const {b,hero,foe,healer}=scene();
    const owner=side==='player'?hero:foe;
    const primary=side==='player'?foe:hero;
    const victim=side==='player'?{...structuredClone(foe),uid:'next5',slot:5 as const}:healer;
    if (side==='player') b.enemy.units.push(victim);
    owner.inheritance=key;
    owner.spd=999;
    primary.shield=20;
    victim.shield=1; // 派生伤害也破盾，但不会递归触发同一装备。
    const next=g.stepAuto(resume(b),7);
    assert.equal(proc(next,key).length,1);
    assert.equal(proc(next,key)[0]?.payload.actorUid,owner.uid);
    assert.equal(proc(next,key)[0]?.payload.targetUid,victim.uid);
    assert.equal(proc(next,key)[0]?.payload.amount,10);
    assert.equal(proc(next,key)[0]?.payload.absorbed,1);
    assert.equal(proc(next,'testShieldQi')[0]?.payload.qiGain,4);
  }
});

test('雷兽首击可由换列断链，古木半血延迟回 20%，可禁疗',()=>{
  const {b,foe,healer}=scene([],33);
  assert.equal(b.wild?.id,'chain');
  foe.spd=999;
  assert.equal(proc(g.stepAuto(b,33),'wildChain')[0]?.code,'follow_up');
  healer.slot=7;
  assert.equal(proc(g.stepAuto(b,33),'wildChain')[0]?.code,'effect_miss');
  const tree=scene([],281);
  assert.equal(tree.b.wild?.id,'regen');
  tree.hero.spd=1000;
  tree.foe.spd=999;
  tree.foe.hp=510;
  const rooted=g.stepAuto(tree.b,281);
  assert.equal(rooted.enemy.units[0]?.t3State?.wildArt,'rooted');
  assert.equal(proc(g.stepAuto(resume(rooted),281),'wildRoot')[0]?.payload.amount,200);
  tree.foe.statuses=[{statusId:'heal_block',remaining:3}];
  assert.equal(proc(g.stepAuto(tree.b,281),'wildRoot')[0]?.code,'effect_miss');
});

test('归墟双人队超时，扣一场体力、停止连刷，不发奖励或推进异种',()=>{
  const id=g.VARIANTS.regen.source;
  const p=g.toggleField(fixture(),id);
  const b=g.createBattle(g.buildPlayerParty(p),p.seed,g.pickEncounterIndex(id,0),{pressure:.45,mixed:g.mixedHunt(p,id)});
  const start=g.startBattleSession(p,b,{id:'timeout',dungeonId:id,source:'dungeon',returnTo:'trials',repeatRemaining:4});
  const end=g.runAutoBattle(start.state.battleSession!.battle,p.seed);
  assert.equal(end.status,'lost');
  assert.equal(proc(end,'field').length,1);
  const after=g.settleBattleSession(start.state,end,'timeout').state;
  assert.equal(after.stamina,90);
  assert.equal(after.battleSession?.repeatRemaining,0);
  assert.deepEqual(after.inventory,p.inventory);
  assert.equal(after.discovery,undefined);
});

for (const key of ['regen','chain'] as const) test(`${key} 环境：替代奇遇、阶段一次、连刷重载和奖励去重`,()=>{
  const id=g.VARIANTS[key].source;
  let p=g.toggleField(fixture(),id);
  p.formation.huangzhong=7;
  p.roster.huangzhong!.level=20;
  assert.equal(g.activeField(p,id),key);
  let upgrades=0;
  for (let i=0;i<5;i++) {
    const b=g.createBattle(g.buildPlayerParty(p),p.seed,g.pickEncounterIndex(id,0),{pressure:.45,mixed:g.mixedHunt(p,id)});
    const start=g.startBattleSession(p,b,{id:`run${i}`,dungeonId:id,source:'dungeon',returnTo:'trials',repeatRemaining:4-i});
    assert.ok(start.ok,start.message);
    const session=start.state.battleSession!;
    assert.equal(session.battle.wild,undefined);
    assert.equal(g.toggleField(start.state,id),start.state);
    if (i===0) {
      let current=session.battle;
      while(current.status==='ongoing' && !current.field?.triggered) current=g.stepAuto(current,p.seed);
      assert.equal(current.status,'ongoing');
      const saved=g.checkpointBattleSession(start.state,current,session.id);
      const loaded=g.loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(saved)),save(){},clear(){}});
      assert.equal(g.activeField(loaded,id),key);
      assert.equal(loaded.battleSession?.battle.field?.triggered,true);
      assert.equal(proc(g.runAutoBattle(loaded.battleSession!.battle,p.seed),'field').length,1);
    }
    const end=g.runAutoBattle(resume(session.battle),p.seed);
    assert.equal(end.status,'won');
    assert.equal(proc(end,'field').length,1);
    assert.equal(session.battle.field?.triggered,undefined);
    assert.equal(new Set(end.enemy.units.map(u=>u.slot)).size,end.enemy.units.length);
    const result=g.settleBattleSession(start.state,end,session.id);
    assert.ok(result.applied);
    p=result.state;
    assert.ok(g.normalizeBattleSession(structuredClone(p.battleSession)));
    assert.equal(g.settleBattleSession(p,end,session.id).applied,false);
    assert.equal(p.discovery,undefined);
    const receipt=p.battleSession!.settlement!;
    upgrades+=receipt.fieldUpgrades ?? 0;
    assert.deepEqual(p.inventory.find(e=>e.id===receipt.equipment?.id),receipt.equipment);
  }
  assert.equal(g.huntReceipt(p)?.fieldUpgrades ?? 0,upgrades);
  assert.equal(p.stamina,50);
  assert.equal(g.activeField(g.toggleField(p,id),id),undefined);
});

test('首件重掷保持原词，套装不覆盖，旧档未领悟不能改图',()=>{
  const p=fixture();
  assert.equal(g.activeField({...p,twin:{fields:['regen']}},'gear_raider_trail'),undefined);
  assert.equal(g.normalizeTwin(p,{hasTwin:false,fields:['chain','regen']})?.fields,undefined);
  assert.equal(g.setArt(p,'hero','spring'),p);
  let better=0,sets=0;
  for(let i=1;i<=100;i++) {
    const item=g.generateEquipment(g.createRng(i),'weapon',{rarity:'rare',setIdChance:0});
    const old=structuredClone(item);
    if (g.improveFieldDrop(item,'regen',i*997)) better++;
    assert.ok(item.affixes.every((a,n)=>a.defId===old.affixes[n]!.defId && a.value>=old.affixes[n]!.value));
    if (g.improveFieldDrop(item,'chain',i*997)) sets++;
    item.setId='set_jishi';
    assert.equal(g.improveFieldDrop(item,'chain',i),false);
    assert.equal(item.setId,'set_jishi');
  }
  assert.ok(better>0 && better<100 && sets>0 && sets<100);
});
