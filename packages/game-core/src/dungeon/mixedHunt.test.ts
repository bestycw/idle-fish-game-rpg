import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';

const wall = 'gear_break_wall', lane = 'gear_arrow_lane';
const fresh = (seed:number) => g.skipPrologueToMainline(g.createInitialPlayer(seed));
function reload(p:g.PlayerState) {
  return g.loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(p)),save:()=>{},clear:()=>{}});
}
function launch(p:g.PlayerState, id:string, repeatRemaining=0, legacy=false) {
  const {mixed, retryIndex, retryModifiers} = g.huntOpening(p,id,{scavenge:false});
  const b = g.createBattle(g.buildPlayerParty(p),p.seed+p.wins,retryIndex ?? 0,{
    pressure:g.gearDungeonBattlePressure(id),mixed:legacy ? g.mixedHunt(p,id) : mixed,
    encounterModifierIds:retryModifiers,rollEncounterModifiers:true,
  });
  const started = g.startBattleSession(p,b,{id:`run-${p.wins}`,source:'dungeon',dungeonId:id,returnTo:'trials',repeatRemaining});
  assert.ok(started.ok,started.message);
  return started.state;
}

test('混编只在试验地图启用；不读我方阵容，不污染固定阵，主将与持有者按格定位',()=>{
  const count=g.ENCOUNTERS.length;
  assert.equal(g.mixedHunt(fresh(7),wall,false),undefined);
  assert.equal(g.mixedHunt(fresh(7),'gear_arrow_hard'),undefined);
  for (const id of [wall,lane]) {
    const p=fresh(7);
    const shapes=new Set();
    for(let seed=0;seed<1000;seed++) {
      const q={...p,huntSeeds:g.huntSeeds(seed)};
      const m=g.mixedHunt(q,id)!;
      assert.deepEqual(g.mixedHunt({...q,formation:{hero:1},seed:37},id),m);
      assert.ok(m.enemies.length>=2 && m.enemies.length<=5);
      assert.equal(new Set(m.enemies.map(u=>u.slot)).size,m.enemies.length);
      assert.equal(m.enemies.find(u=>u.slot===m.leader)?.job,id===wall?'vanguard':'ranger');
      if(m.archer) {
        assert.ok(m.enemies.find(u=>u.slot===m.archer!-6)?.startShield);
        assert.equal(m.enemies.find(u=>u.slot===m.archer)?.job,'ranger');
      }
      shapes.add(m.enemies.map(u=>[u.job,u.skillId,u.slot].join(':')).join());
    }
    assert.ok(shapes.size>100);
  }
  assert.equal(g.ENCOUNTERS.length,count);
});

test('战败保留异种和阵位，换图、读档不刷新；连刷按图推进且首场掉落仍可试穿',()=>{
  const p=fresh(54);
  p.discovery={attempts:4,wins:4};
  const active=launch(p,lane);
  const s=active.battleSession!;
  assert.equal(s.battle.wild?.enemyUid,s.battle.enemy.units.find(u=>u.slot===s.battle.mixed!.leader)?.uid);
  const lost=g.settleBattleSession(active,{...s.battle,status:'lost'},s.id).state;
  let q=reload(lost);
  for(let i=4;i>=0;i--) {
    const start=launch(q,wall,i);
    const session=start.battleSession!;
    const end=g.runAutoBattle(session.battle,session.seed);
    assert.equal(end.status,'won');
    q=reload(g.settleBattleSession(start,end,session.id).state);
    assert.equal(g.settleBattleSession(q,end,session.id).applied,false);
    assert.notEqual(g.mixedHunt(q,wall)?.seed,session.battle.mixed!.seed);
  }
  assert.equal(q.stamina,40);
  const trial=q.battleSession!.ruleTrials![0]!;
  assert.equal(trial.seed,54);
  assert.ok(g.tryRuleItem(q,trial.itemId,'hero')?.before.won);
  const retry=launch(q,lane).battleSession!.battle;
  assert.equal(g.canRehearseHunt(q,retry),true);
  assert.deepEqual(retry.mixed,s.battle.mixed);
  assert.deepEqual(retry.wild,s.battle.wild);
  assert.deepEqual(retry.encounterModifierIds,s.battle.encounterModifierIds);
});

test('蜂巢败局即使有历史普通试阵记录也不承诺免费重试',()=>{
  const p=fresh(54);
  p.chapterCleared=10;
  p.twin={learned:['chain'],fields:['chain']};
  const active=launch(p,lane);
  const s=active.battleSession!;
  assert.equal(s.battle.field?.key,'chain');
  const lost=reload(g.settleBattleSession(active,{...s.battle,status:'lost'},s.id).state);
  assert.equal(g.canRehearseHunt(lost,s.battle),false);
  assert.equal(g.canRehearseHunt({...lost,huntRetries:{[lane]:null}},s.battle),false);
});

test('旧版落鸦第2件武器继承应弦，结算前不可试，读档试穿使用旧阵和战前等级',()=>{
  const p=fresh(2001);
  p.seed=201; p.huntSeeds=g.huntSeeds(201); p.chapterCleared=4;
  for(const key of Object.keys(p.formation)) p.roster[key]!.level=5;
  p.inventory.find(i=>i.id==='kit_hero_chest')!.effectAffixId='fx_start_shield';
  const q=launch(p,lane,0,true);
  const s=q.battleSession!;
  assert.equal(g.tryRuleItem(q,'test','hero'),undefined);
  const step=g.stepAuto(s.battle,s.seed);
  const saved=reload(g.checkpointBattleSession(q,step,s.id));
  const end=g.runAutoBattle(saved.battleSession!.battle,s.seed);
  const done=reload(g.settleBattleSession(saved,end,s.id).state);
  const weapon=done.battleSession!.settlement!.bonusEquipment[0]!;
  assert.equal(weapon.ruleId,'return_arrow');
  assert.equal(weapon.ruleSource,lane);
  assert.ok(weapon.arrowVariant && g.ARROW_VARIANTS[weapon.arrowVariant]);
  assert.equal(done.inventory.find(i=>i.id===weapon.id)?.arrowVariant,weapon.arrowVariant);
  assert.equal(done.battleSession!.ruleTrials![0]!.inventory.find(i=>i.id===weapon.id)?.arrowVariant,weapon.arrowVariant);
  assert.equal(weapon.favorite,true);
  assert.equal(g.tryDisassemble(done,weapon.id).ok,false);
  const base=g.grantDungeonReward(p,lane);
  assert.equal(base.bonusLoot[0]?.name,weapon.name);
  assert.equal(base.bonusLoot[0]?.ruleId,undefined);
  done.roster.hero!.level=40;
  done.formation.hero=3;
  const snapshot=structuredClone(done);
  const trial=g.tryRuleItem(done,weapon.id,'huangzhong')!;
  assert.equal(trial.before.turns,end.turn);
  assert.equal(trial.after.shots,1);
  assert.equal(trial.after.damage,33);
  assert.deepEqual(done,snapshot);
  const wearing=g.equipItem(done,weapon.id,'huangzhong');
  assert.equal(g.buildPlayerParty(wearing).find(u=>u.templateId==='huangzhong')!.ruleId,'return_arrow');
});

test('变异只记弓手倒下前的战况，分身替死不算正式减员，已有款仍可再出',()=>{
  const b=launch(fresh(54),wall).battleSession!.battle;
  const archer=b.enemy.units.find(u=>u.ruleId)!;
  const actorUid=b.player.units[0]!.uid;
  const crit:g.BattleEvent={turn:1,code:'crit',payload:{actorUid,targetUid:archer.uid,amount:10}};
  const down:g.BattleEvent={turn:1,code:'unit_down',payload:{targetUid:archer.uid}};
  const shade={...b.player.units[0]!,uid:'shade:test',shadeOf:actorUid};
  b.player.units.push(shade);
  const vanished:g.BattleEvent={...down,payload:{targetUid:shade.uid}};
  function samples(events:g.BattleEvent[],inventory:g.Equipment[]=[]) {
    return Array.from({length:500},(_,i)=>g.rollArrowVariant(i,{...b,events},inventory));
  }
  const plain=samples([down]);
  assert.deepEqual(samples([vanished,down,crit]),plain);
  const swift=(rows:typeof plain)=>rows.filter(v=>v==='swift').length;
  const biased=samples([crit,down]);
  assert.ok(swift(biased)>swift(plain));
  const owned=samples([crit,down],[{...fresh(54).inventory[0]!,ruleId:'return_arrow',arrowVariant:'swift'}]);
  assert.ok(swift(owned)>0 && swift(owned)<swift(biased));
});

test('同列回射：分身跟射、渡生不溢出、殉爆跳过涅槃、旧武器只打基础伤害',()=>{
  function shot(variant?:g.ArrowVariant,lethal=false,save=false) {
    const b=launch(fresh(54),wall).battleSession!.battle;
    const hero=b.player.units[0]!, target=b.enemy.units.find(u=>u.shield>0)!;
    const bow=b.enemy.units.find(u=>u.ruleId)!;
    hero.slot=target.slot; hero.spd=500; hero.atk=60; hero.hp=hero.maxHp=999; hero.shield=0;
    bow.arrowVariant=variant; bow.atk=40; bow.hp=bow.maxHp-1;
    target.shield=lethal?0:1; target.hp=lethal?1:999; target.maxHp=999;
    if (save) target.nirvanaHpRatio=.5;
    if (variant==='shadow') b.enemy.units.push({...bow,slot:4,uid:'shade:1',shadeOf:bow.uid,ruleId:undefined,arrowVariant:undefined});
    const out=g.stepAuto(b,54);
    return out.events.filter(e=>e.payload.source==='return_arrow').map(e=>e.payload);
  }
  assert.equal(shot()[0]?.amount,40);
  assert.equal(shot('shadow')[0]?.amount,54);
  assert.equal(shot('mender')[0]?.healed,20);
  assert.equal(shot('requiem',true)[0]?.amount,60);
  assert.equal(shot('requiem',true,true).length,0);
});

test('应弦给同列最前队友补薄盾，不叠已有盾，不给自己或异列补盾',()=>{
  const p=fresh(2001);
  p.formation={hero:2,huangzhong:8};
  const make=(shield:boolean)=>{
    const [hero,bow]=g.buildPlayerParty(p);
    bow!.ruleId='return_arrow';
    if (shield) hero!.effectAffixIds=['fx_start_shield'];
    const middle={...hero!,uid:'middle',slot:5 as const,effectAffixIds:[]};
    const other={...middle,uid:'other',slot:1 as const};
    return g.createBattle([hero!,middle,bow!,other],7,0);
  };
  const b=make(false);
  assert.deepEqual(b.player.units.map(u=>u.shield),[Math.round(b.player.units[0]!.maxHp*.03),0,0,0]);
  const equipped=make(true);
  assert.ok(equipped.player.units[0]!.shield>0);
  assert.ok(!equipped.events.some(e=>e.payload.source==='arrow_guard'));
});

function arrowDuel(variant: g.ArrowVariant) {
  const b=launch(fresh(54),wall).battleSession!.battle;
  const [hero,bow]=b.player.units;
  const target=b.enemy.units.find(u=>u.shield>0)!;
  b.enemy.units=[target];
  b.player.units=[hero!,bow!];
  Object.assign(hero!,{slot:2,spd:500,atk:70,shield:0,hp:999,maxHp:999,qi:0,critRating:0});
  Object.assign(bow!,{slot:8,atk:40,ruleId:'return_arrow',arrowVariant:variant});
  Object.assign(target,{slot:2,hp:999,maxHp:999,shield:1,block:0,dodge:0});
  return {b,hero:hero!,bow:bow!,target};
}
const arrowReports=(b:g.BattleState)=>b.events.filter(e=>e.payload.source==='return_arrow').map(e=>e.payload);

test('结算、试穿、布阵使用当前同列队友；未领悟双生可借盾，分身位被占就不再预告葬影',()=>{
  const start=launch(fresh(73),wall);
  const s=start.battleSession!;
  const done=reload(g.settleBattleSession(start,g.runAutoBattle(s.battle,s.seed),s.id).state);
  const gear=done.inventory.find(i=>i.ruleId)!;
  assert.equal(gear.arrowVariant,'shadow');
  assert.ok(!done.twin?.arts);
  const saved=structuredClone(done);
  assert.match(g.gearLinkPreview(done,'hero',gear.id)!.text,/黄忠破敌盾，主角追射/);
  assert.match(g.tryRuleItem(done,gear.id,'hero')!.after.extra,/黄忠破盾 · 借盾追射/);
  assert.deepEqual(done,saved);
  const equipped=g.equipItem(done,gear.id,'hero');
  const moved=g.placeUnit(equipped,'huangzhong',7);
  assert.equal(g.formationGearLink(moved,'hero')?.ready,false);
  assert.deepEqual(g.formationGearLink(moved,'hero')?.slots,[5,8]);
  const shadows=g.setArt({...equipped,twin:{}},'hero','borrow');
  shadows.inventory.find(i=>i.id===gear.id)!.arrowVariant='requiem';
  assert.match(g.formationGearLink(shadows,'hero')!.text,/5号影被打散/);
  assert.equal(g.formationGearLink(shadows,'hero',false)?.title,'殉爆');
  const extra=Object.keys(shadows.roster).find(k=>!shadows.formation[k])!;
  shadows.roster[extra]!.owned=true;
  assert.equal(g.formationGearLink(g.placeUnit(shadows,extra,5),'hero')?.title,'殉爆');
});

test('借盾：同列正式队友打破或驱散敌盾，千影无分身也能追射；每人一次，不跨列、不补刀',()=>{
  const {b,hero,bow,target}=arrowDuel('shadow');
  const first=g.stepAuto(b,54);
  const [shot]=arrowReports(first);
  assert.equal(shot?.extra,'借盾');
  assert.equal(shot?.actorUid,bow.uid);
  assert.equal(shot?.targetUid,target.uid);
  assert.equal(shot?.amount,28);
  first.enemy.units[0]!.shield=1;
  first.actedUids=[];
  assert.equal(arrowReports(g.stepAuto(first,54)).length,1);
  bow.slot=7;
  assert.equal(arrowReports(g.stepAuto(b,54)).length,0);
  bow.slot=8;
  target.hp=1;
  assert.equal(arrowReports(g.stepAuto(b,54)).length,0);
  target.hp=999;
  target.shield=999;
  hero.effectAffixIds=['fx_purge_hit'];
  assert.equal(arrowReports(g.stepAuto(b,54))[0]?.extra,'借盾');
});

test('葬影：敌人击散同列分身才还击；替死不算，正式队友殉爆另计',()=>{
  const {b,hero,target}=arrowDuel('requiem');
  const shade={...hero,uid:'shade:hero:5',shadeOf:hero.uid,slot:5 as const,hp:1,maxHp:1};
  b.player.units.push(shade);
  Object.assign(target,{slot:5,spd:999,atk:100,qi:0,shield:0});
  b.shadowRules=2;
  const first=g.stepAuto(b,54);
  assert.equal(arrowReports(first)[0]?.extra,'葬影');
  assert.equal(arrowReports(first)[0]?.amount,30);
  first.player.units[0]!.hp=1;
  first.enemy.units[0]!.slot=2;
  first.actedUids=[];
  assert.deepEqual(arrowReports(g.stepAuto(first,54)).map(e=>e.extra),['葬影','殉爆']);
  target.slot=2;
  hero.hp=1;
  hero.shadowGuard=true;
  const saved=g.stepAuto(b,54);
  assert.ok(saved.player.units.find(u=>u.shadeOf)?.dead);
  assert.equal(arrowReports(saved).length,0);
});

test('应弦只认同列存活的队友，回射再破盾不会互射，补盾后不重复响应',()=>{
  const b=launch(fresh(54),wall).battleSession!.battle;
  const hero=b.player.units[0]!, ally=b.player.units[1]!;
  const target=b.enemy.units.find(u=>u.shield>0)!;
  const archer=b.enemy.units.find(u=>u.ruleId)!;
  hero.slot=target.slot;
  hero.spd=500; hero.shield=1; hero.atk=60;
  ally.slot=archer.slot; ally.ruleId='return_arrow';
  target.shield=1; target.hp=target.maxHp=999;
  const shots=(s:g.BattleState)=>s.events.filter(e=>e.payload.source==='return_arrow');
  const first=g.stepAuto(b,54);
  assert.equal(shots(first).length,1);
  assert.equal(shots(first)[0]!.payload.actorUid,archer.uid);
  assert.equal(shots(first)[0]!.payload.ownerUid,target.uid);
  assert.equal(first.player.units[0]!.shield,0);
  first.enemy.units.find(u=>u.uid===target.uid)!.shield=1;
  first.actedUids=[];
  assert.equal(shots(g.stepAuto(first,54)).length,1);
  archer.slot=7;
  assert.equal(shots(g.stepAuto(b,54)).length,0);
  archer.slot=9; archer.hp=0; archer.dead=true;
  assert.equal(shots(g.stepAuto(b,54)).length,0);
});

test('旧版落鸦固定复盘种子仍可复现：先拆同列，再避开落羽；战前试阵和实战一致', () => {
  let p = fresh(2001);
  p.seed = 54;
  p.huntSeeds = g.huntSeeds(54);
  p.twin = { learned: ['regen'] };
  p.formation = { hero: 2, huangzhong: 8 };
  for (const id of Object.keys(p.formation)) p.roster[id]!.level = 5;
  p = g.setArt(g.setArt(g.setArt(p,'hero','borrow'),'kit_hero_chest','guard'),'kit_hero_weapon','raise');
  function fight(player: g.PlayerState) {
    const started = launch(player, lane,0,true);
    const session = started.battleSession!;
    return g.settleBattleSession(started, g.runAutoBattle(session.battle, session.seed), session.id).state;
  }
  p = fight(p);
  const first = p.battleSession!.battle;
  assert.equal(first.status, 'lost');
  assert.match(g.formationTacticalHints(first)[1]!, /同列/);
  p = g.placeUnit(p, 'huangzhong', 7);
  for (let i = 0; i < 7; i++) p = fight(p);
  assert.equal(p.wins, 6);
  p = reload(p);
  const last = p.battleSession!.battle;
  assert.equal(last.status, 'lost');
  assert.ok(last.player.units.some(u => u.shadeOf));
  const action = g.battleRecovery(p, last)!.actions.find(a => a.kind === 'formation')!;
  assert.doesNotMatch(action.detail, /同列|分散到不同列/);
  assert.match(action.detail, /8号.*落羽.*黄忠.*中排/);
  for (const slot of [7, 4] as const) {
    const moved = g.placeUnit(p, 'huangzhong', slot);
    const before = structuredClone(moved);
    const preview = g.createBattle(g.buildPlayerParty(moved), moved.seed + moved.wins, 0, {
      pressure: g.gearDungeonBattlePressure(lane), mixed: g.mixedHunt(moved, lane), rollEncounterModifiers: true,
    });
    g.prepareHuntTraits(moved, preview, lane);
    const trial = g.runAutoBattle(preview, moved.seed);
    assert.deepEqual(moved, before);
    assert.equal(trial.status, slot === 7 ? 'lost' : 'won');
    const real = fight(moved).battleSession!.battle;
    assert.deepEqual([trial.status, trial.turn, trial.mixed], [real.status, real.turn, real.mixed]);
    assert.deepEqual(real.mixed!.enemies, last.mixed!.enemies);
  }
});
