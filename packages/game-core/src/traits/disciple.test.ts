import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';
import type { AbilityHooks } from './abilityHooks.js';

function fixture() {
  const p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p.seed=8;
  p.twin={learned:['regen'],twists:['lastShot']};
  return p;
}
const reload=(p:g.PlayerState)=>g.loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(p)),save(){},clear(){}});
function start(p:g.PlayerState, challenge=false) {
  const dungeonId=g.TWIN.source;
  const b=g.createBattle(g.buildPlayerParty(p),p.seed,g.pickEncounterIndex(dungeonId,0),{pressure:g.gearDungeonBattlePressure(dungeonId)});
  const opened=g.startBattleSession(p,b,{id:'teach',source:'dungeon',returnTo:'trials',dungeonId,
    ...(challenge && {challenge:true,mirror:true})});
  assert.ok(opened.ok,opened.message);
  return opened.state;
}

test('七种教招组合按需求筛选传承，顺序不改变种子，三招六件等权',()=>{
  for(const [skills,pool,chance] of [
    [['borrow'],['box'],.05], [['raise'],['bone'],.05], [['lastShot'],['arrow'],.05],
    [['borrow','raise'],['box','bone','soul'],.35], [['borrow','lastShot'],['box','arrow','burial'],.35],
    [['lastShot','raise'],['bone','arrow'],.35], [['borrow','raise','lastShot'],['box','bone','soul','arrow','burial','volley'],.6],
  ] as const) {
    const d={skills:[...skills],wins:0};
    assert.equal(g.legacyChance(d),chance);
    assert.deepEqual(g.legacyPool(d),pool);
    assert.deepEqual(g.legacyPool({...d,skills:[...skills].reverse()}),pool);
    const counts=new Map<string,number>();
    for(let i=0;i<10000;i++){
      const key=g.rollLegacy(d,i,0) ?? 'miss';
      counts.set(key,(counts.get(key)??0)+1);
    }
    assert.equal(counts.size,pool.length+1);
    for(const key of pool) assert.ok(Math.abs(counts.get(key)!/10000-chance/pool.length)<.015);
  }
});

test('真实遗箭才教殉影：两招旧档满五胜停留，实战触发后可读档挑战',()=>{
  const p=fixture();
  p.twin!.disciple={skills:['raise','borrow'],wins:5};
  const ready=g.setArt(reload(p),'hero','lastShot');
  const running=start(ready);
  const b=running.battleSession!.battle;
  assert.deepEqual(g.observe(ready,b).twin?.disciple,p.twin!.disciple);
  const end=g.runAutoBattle(b,p.seed);
  assert.equal(end.status,'won');
  assert.ok(end.events.some(e=>e.payload.lesson==='lastShot'));
  const learned=reload(g.settleBattleSession(running,end,'teach').state);
  assert.deepEqual(learned.twin?.disciple,{skills:['raise','borrow','lastShot'],wins:0});
  assert.equal(g.observe(learned,end),learned);
  assert.equal(g.teach(learned).twin?.disciple,undefined);
});

test('三招首领镜界不重复造影，敌方遗箭不可教招，失败保留、胜利入袋且不重发',()=>{
  const p=fixture();
  p.twin!.disciple={skills:[...g.lessons],wins:0};
  const running=reload(start(p,true));
  const b=running.battleSession!.battle;
  assert.equal(new Set(b.enemy.units.map(u=>u.slot)).size,9);
  const failed=reload(g.settleBattleSession(running,{...b,status:'lost'},'teach').state);
  assert.deepEqual(failed.twin?.disciple,p.twin!.disciple);
  const end=g.runAutoBattle(b,p.seed);
  assert.equal(end.status,'won');
  const shots=end.events.filter(e=>e.payload.source==='lastShot');
  assert.ok(shots.length && shots.every(e=>e.payload.actor==='万魂侯' && !e.payload.lesson));
  const result=reload(g.settleBattleSession(running,end,'teach').state);
  assert.equal(result.twin?.disciple,undefined);
  const loot=result.battleSession!.settlement!.equipment!;
  assert.equal(loot.inheritance,'volley');
  assert.equal(loot.slot,'chest');
  assert.equal(result.battleSession!.mirrorOffers![0]!.alternative.inheritance,'volley');
  assert.equal(result.inventory.filter(i=>i.id===loot.id && i.inheritance==='volley').length,1);
  assert.equal(g.settleBattleSession(result,end,'teach').applied,false);
});

test('未领悟不可教殉影，失效观察不抹掉旧进度，重复招式不能入档',()=>{
  const p=fixture();
  assert.deepEqual(g.teach(p,'lastShot').twin?.disciple?.skills,['lastShot']);
  delete p.twin!.twists;
  assert.equal(g.teach(p,'lastShot'),p);
  p.twin!.disciple={skills:['borrow','raise'],wins:3,observed:'lastShot'};
  assert.deepEqual(reload(p).twin?.disciple,{skills:['borrow','raise'],wins:3});
  assert.equal(g.validDisciple({skills:['raise','raise','borrow'],wins:0}),false);
});

function equipped(key:g.Legacy) {
  const p=fixture();
  p.twin!.disciple={skills:['borrow','raise'],wins:0};
  p.inventory.find(i=>i.id==='kit_hero_chest')!.inheritance=key;
  return start(g.setArt(p,'hero','lastShot'));
}

test('仅注册传承定义即可进入掉落池、存入快照并按回合结算',t=>{
  const hooks:AbilityHooks={
    onRoundEnd:({owner,foes})=>{
      const target=foes.find(u=>!u.dead && !u.shadeOf);
      if (target) return {target,source:'testEcho',percent:50,report:`${owner.name}【余震】`};
    },
  };
  const key='testEcho' as g.Legacy;
  Object.defineProperty(g.LEGACIES,key,{configurable:true,enumerable:true,
    value:{name:'余震',hint:'回合末出手',needs:['raise'],hooks}});
  t.after(()=>{Reflect.deleteProperty(g.LEGACIES,key);});
  assert.ok(g.legacyPool({skills:['raise'],wins:0}).includes(key));
  assert.ok(!g.legacyPool({skills:['borrow'],wins:0}).includes(key));
  const p=reload(equipped(key));
  const b=p.battleSession!.battle;
  b.actedUids=[...b.player.units,...b.enemy.units].map(u=>u.uid);
  const next=g.stepAuto(b,p.seed);
  const events=next.events.filter(e=>e.payload.source===key);
  assert.equal(events.length,1);
  assert.equal(events[0]!.payload.actorUid,b.player.units.find(u=>u.isHero)!.uid);
  assert.equal(g.summarizeBattle(next).totalDamage,events[0]!.payload.amount);
  assert.ok(Number(events[0]!.payload.amount)>0);
});

test('群攻首段被遗箭反杀后停止，替身救回可以继续',()=>{
  for (const guard of [false,true]) {
    const p=fixture();
    p.twin!.disciple={skills:[...g.lessons],wins:0};
    const b=start(guard?g.setArt(g.setArt(p,'hero','borrow'),'kit_hero_chest','guard'):p,true).battleSession!.battle;
    const hero=b.player.units.find(u=>u.isHero)!;
    Object.assign(hero,{hp:1,atk:10000,spd:999,qi:100,echo:1});
    hero.skill={...hero.skill,aiWeight:1,tags:['damage','aoe'],targetPattern:'all'};
    b.enemy.units.sort((a,b)=>Number(!!b.shadeOf)-Number(!!a.shadeOf));
    const events=g.stepAuto(b,p.seed).events;
    const stop=events.findIndex(e=>guard?e.payload.art==='guard':e.code==='unit_down' && e.payload.targetUid===hero.uid);
    assert.ok(stop>=0,JSON.stringify(events.map(e=>e.payload.source ?? e.code)));
    assert.equal(events.slice(stop+1).some(e=>e.payload.actorUid===hero.uid && ['hit','crit'].includes(e.code)),guard);
  }
});

test('三招连破只针对同人同轮，读档保留，换人或换轮重置，普通殉影不加压',()=>{
  const p=fixture();
  p.twin!.disciple={skills:['borrow','raise','lastShot'],wins:0};
  const s=start(p,true);
  const hit=(b:g.BattleState,index:number)=>{
    const u=b.player.units[index]!;
    const shade=b.enemy.units.find(x=>x.shadeOf && !x.dead)!;
    g.vanish(b,b.enemy.units,shade);
    return g.onShadowDefeat(b,shade,u)!.minimum;
  };
  const b=s.battleSession!.battle;
  const [a,c]=b.player.units as [g.UnitRuntime,g.UnitRuntime];
  assert.equal(hit(b,0),Math.floor(a.maxHp*.22));
  const loaded=reload(s).battleSession!.battle;
  assert.equal(hit(loaded,0),Math.floor(a.maxHp*.42));
  assert.equal(hit(loaded,1),Math.floor(c.maxHp*.22));
  loaded.turn++;
  assert.equal(hit(loaded,0),Math.floor(a.maxHp*.22));
  p.twin!.disciple={skills:['borrow','lastShot'],wins:0};
  assert.equal(hit(start(p,true).battleSession!.battle,0),0);
});

test('噬影：同列六影、分列三影，按轮末存活阵位重算，护盾先抵',()=>{
  const p=fixture();
  p.twin!.disciple={skills:[...g.lessons],wins:0};
  const ready=g.setArt(p,'hero','borrow');
  assert.deepEqual(g.discipleExposure(ready),{name:'主角',count:6,percent:18});
  const spread={...ready,formation:{hero:2,huangzhong:7} as const};
  assert.equal(g.discipleExposure(spread)?.percent,9);
  const b=reload(start(spread,true)).battleSession!.battle;
  const hero=b.player.units.find(u=>u.isHero)!;
  hero.shield=5;
  b.actedUids=[...b.player.units,...b.enemy.units].map(u=>u.uid);
  const next=g.stepAuto(b,p.seed);
  const hits=next.events.filter(e=>e.payload.source==='shadowBacklash');
  assert.equal(hits.length,1);
  assert.equal(hits[0]!.payload.count,3);
  assert.equal(hits[0]!.payload.absorbed,5);
  assert.equal(hits[0]!.payload.amount,Math.floor(hero.maxHp*.09));
  assert.match(g.buildDefeatHint(next),/分守/);
  const mate=b.player.units.find(u=>u.templateId==='huangzhong')!;
  mate.hp=0;
  mate.dead=true;
  assert.equal(g.stepAuto(b,p.seed).events.find(e=>e.payload.source==='shadowBacklash')?.payload.count,5);
  delete b.enemy.units.find(u=>u.t3State?.disciple)!.t3State!.shadowBacklash;
  assert.ok(!g.stepAuto(b,p.seed).events.some(e=>e.payload.source==='shadowBacklash'));
});

test('噬影只取一名主人，分守三列或没有分身时安全，双招不触发',()=>{
  const p=fixture();
  p.twin!.disciple={skills:[...g.lessons],wins:0};
  const ready=g.setArt(g.setArt(p,'hero','borrow'),'huangzhong','borrow');
  const b=start(ready,true).battleSession!.battle;
  const hits:g.UnitRuntime[]=[];
  g.runRoundEnd(b,(_,hit)=>hits.push(hit.target));
  assert.equal(hits.length,1);
  assert.equal(hits[0]!.name,g.discipleExposure(ready)?.name);
  assert.equal(g.discipleExposure(p),undefined);
  ready.roster.huatuo={...g.defaultProgress('huatuo'),owned:true};
  ready.formation={hero:2,huangzhong:7,huatuo:6};
  assert.equal(g.discipleExposure(ready)?.count,0);
  ready.twin!.disciple={skills:['borrow','lastShot'],wins:0};
  assert.equal(g.discipleExposure(ready),undefined);
  assert.equal(g.runRoundEnd(start(ready,true).battleSession!.battle,()=>assert.fail()),false);
});

test('旧版殉影战斗可续打，未知或重复规则拒绝恢复，分身不继承规则',()=>{
  const p=equipped('arrow');
  const b=p.battleSession!.battle;
  assert.ok(b.player.units.filter(u=>u.shadeOf).every(u=>!u.traitArts));
  const hero=b.player.units.find(u=>u.isHero)!;
  hero.traitArts=['lastShot','lastShot'];
  assert.equal(g.normalizeBattleSession(p.battleSession),undefined);
  hero.traitArts=['unknown' as g.Art['key']];
  assert.equal(g.normalizeBattleSession(p.battleSession),undefined);
  delete hero.traitArts;
  hero.t3State={lastShot:true};
  const next=g.stepAuto(reload(p).battleSession!.battle,p.seed);
  assert.equal(next.events.filter(e=>e.payload.lesson==='lastShot').length,1);
});

test('送葬箭与殉影合为一箭，观察后不再试招，换下殉影不冒充亮招',()=>{
  const p=equipped('arrow');
  const first=g.stepAuto(p.battleSession!.battle,p.seed);
  const arrows=first.events.filter(e=>e.payload.source==='lastShot');
  assert.equal(arrows.length,1);
  assert.match(String(arrows[0]!.payload.artReport),/殉影·送葬箭/);
  assert.deepEqual(arrows[0]!.payload.sources,['lastShot','arrow']);
  const observed=g.observe(p,first).twin!.disciple!;
  assert.equal(observed.observed,'lastShot');
  const again=start({...p,battleSession:undefined,twin:{...p.twin,disciple:observed}});
  assert.ok(!again.battleSession!.battle.player.units.some(u=>u.t3State?.trainingTarget));
  const basic=g.setArt({...p,battleSession:undefined},'hero','borrow');
  basic.twin!.disciple={skills:['borrow'],wins:0};
  const b=start(g.setArt(basic,'kit_hero_weapon','raise')).battleSession!.battle;
  const shot=g.stepAuto(b,p.seed);
  assert.equal(shot.events.filter(e=>e.payload.source==='arrow').length,1);
  assert.ok(!shot.events.some(e=>e.payload.lesson==='lastShot'));
  assert.ok(!g.runAutoBattle(shot,p.seed).events.some(e=>e.payload.lesson==='raise'));
  const marksman=start(g.setArt(basic,'kit_huangzhong_weapon','raise')).battleSession!.battle;
  assert.ok(g.runAutoBattle(marksman,p.seed).events.some(e=>e.payload.lesson==='raise'));
});

test('影葬替死给获救者留盾，不算击杀或殉影',()=>{
  const b=equipped('burial').battleSession!.battle;
  const hero=b.player.units.find(u=>u.isHero)!;
  const shade=b.player.units.find(u=>u.shadeOf)!;
  const before=hero.shield;
  hero.shadowGuard=true;
  assert.ok(g.saveByShadow(b,hero));
  assert.equal(hero.shield-before,Math.floor(shade.maxHp*.5));
  assert.ok(!b.events.some(e=>e.payload.lesson==='lastShot'));
  assert.ok(!shade.t3State?.fallenTurn);
});

test('影葬被击杀只给本体护盾，每轮一次，读档不重置，不阻断殉影',()=>{
  const p=equipped('burial');
  const b=p.battleSession!.battle;
  function kill(b:g.BattleState) {
    const shade=b.player.units.find(u=>u.shadeOf && g.isLiving(u))!;
    g.vanish(b,b.player.units,shade);
    assert.equal(g.onShadowDefeat(b,shade,b.enemy.units[0]!)?.source,'lastShot');
    return Math.max(1,Math.floor(shade.maxHp*.5));
  }
  const owner=(b:g.BattleState)=>b.player.units.find(u=>u.isHero)!;
  const initial=owner(b).shield;
  const amount=kill(b);
  assert.equal(owner(b).shield,initial+amount);
  const next=reload(p).battleSession!.battle;
  kill(next);
  assert.equal(owner(next).shield,initial+amount);
  next.turn++;
  kill(next);
  assert.equal(owner(next).shield,initial+2*amount);
  assert.equal(next.events.filter(e=>e.payload.source==='burial').length,2);
  next.turn++;
  owner(next).dead=true;
  owner(next).hp=0;
  kill(next);
  assert.equal(owner(next).shield,initial+2*amount);
});

test('借尸还魂只保相邻本体，保留部分生命，不充当治疗，不能与自身替身叠加',()=>{
  const b=equipped('soul').battleSession!.battle;
  const hero=b.player.units.find(u=>u.isHero)!;
  const ally=b.player.units.find(u=>!u.isHero && !u.shadeOf)!;
  hero.slot=2;
  ally.slot=8;
  ally.hp=0;
  assert.equal(g.saveByShadow(b,ally),false);
  ally.slot=5;
  ally.shadowGuard=true;
  assert.ok(g.saveByShadow(b,ally));
  assert.equal(ally.hp,1);
  ally.shadowGuard=false;
  ally.hp=0;
  assert.ok(g.saveByShadow(b,ally));
  assert.equal(ally.hp,Math.floor(ally.maxHp*.3));
  assert.equal(b.events.filter(e=>e.payload.art==='soul').length,1);
  assert.equal(b.events.filter(e=>e.code==='heal').length,0);
  assert.equal(b.player.units.filter(u=>u.shadeOf && u.dead).length,2);
  for(const u of b.player.units.filter(u=>u.shadeOf && !u.dead)) g.vanish(b,b.player.units,u);
  ally.hp=0;
  assert.equal(g.saveByShadow(b,ally),false);
});

test('归阵：试招后读档只射一次，多件不叠加，已召回或替死不齐射',()=>{
  const p=equipped('volley');
  const first=g.stepAuto(p.battleSession!.battle,p.seed);
  const resumed=reload(g.checkpointBattleSession(p,first,'teach')).battleSession!.battle;
  const hero=resumed.player.units.find(u=>u.isHero)!;
  resumed.player.units.find(u=>!u.isHero && !u.shadeOf)!.inheritance='volley';
  hero.shadowGuard=true;
  g.saveByShadow(resumed,hero);
  resumed.actedUids=[...resumed.player.units,...resumed.enemy.units].map(u=>u.uid);
  const end=g.stepAuto(resumed,p.seed);
  const shots=(b:g.BattleState)=>b.events.filter(e=>e.payload.source==='volley');
  assert.equal(shots(end).length,1);
  assert.equal(shots(end)[0]!.payload.count,1);
  assert.equal(end.events.filter(e=>e.payload.source==='training').length,1);
  assert.equal(shots(g.stepAuto({...end,actedUids:resumed.actedUids},p.seed)).length,1);
  const back=structuredClone(first);
  const owner=back.player.units.find(u=>u.isHero)!;
  owner.shadowRaise=true;
  g.raiseShadow(back,owner);
  back.actedUids=resumed.actedUids;
  assert.equal(shots(g.stepAuto(back,p.seed)).length,0);
});
