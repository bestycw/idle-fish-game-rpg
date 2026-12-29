import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../index.js';
import type { PlayerState } from '../shared/types.js';
import { regionalGrowthJourney } from '../tools/regionalGrowthJourney.js';
import { grantStarterEquipmentKit } from '../equipment/starterKit.js';

function reload(state: PlayerState) {
  let raw = '';
  const adapter = { load: () => JSON.parse(raw), save: (p: PlayerState) => { raw = JSON.stringify(p); }, clear() {} };
  game.persistPlayer(adapter, state);
  return game.loadOrCreatePlayer(adapter);
}
const fresh = (): PlayerState => ({ ...reload(grantStarterEquipmentKit(game.createInitialPlayer(2001))), twin: {} });
test('传承胸甲与武器独立赋予，替死耗影、影匣收盾、还阳限一次，换装暂停',()=>{
  const start=fresh();
  const rng=game.createRng(728);
  const chest={...game.generateEquipment(rng,'chest',{rarity:'common'}),inheritance:'box' as const};
  const weapon=game.generateEquipment(rng,'weapon',{rarity:'common'});
  let p:PlayerState={...start,twin:{learned:['regen']},inventory:[...start.inventory,chest,weapon],
    characterEquip:{hero:{chest:chest.id,weapon:weapon.id}}};
  p=game.setArt(game.setArt(game.setArt(p,'hero','borrow'),chest.id,'guard'),weapon.id,'raise');
  const s=reload(open(p,false).state).battleSession!;
  const b=s.battle, hero=b.player.units.find(u=>u.templateId==='hero')!;
  assert.equal(hero.shadowGuard,true);
  assert.equal(hero.shadowRaise,true);
  hero.hp=0;hero.shield=0;
  assert.ok(game.saveByShadow(b,hero));
  assert.ok(hero.shield>0);
  assert.equal(b.player.units.filter(u=>u.dead).length,1);
  game.raiseShadow(b,hero);
  assert.equal(b.player.units.filter(u=>u.dead).length,0);
  assert.equal(hero.shadowRaise,false);
  const off=open({...p,characterEquip:{}},false).state.battleSession!.battle.player.units.find(u=>u.templateId==='hero')!;
  assert.ok(!off.shadowRaise && !off.shadowGuard && !off.inheritance);
});

test('无有效亮招时停在五胜，传承保护邻友和治疗召影均按实际位置生效',()=>{
  let p=game.teach({...fresh(),twin:{learned:['regen']}},'raise');
  const b=open(p,false).state.battleSession!.battle;
  for(let i=0;i<7;i++) p=game.observe(p,b);
  assert.deepEqual(p.twin?.disciple?.skills,['raise']);
  assert.equal(p.twin?.disciple?.wins,5);
  const active=open(game.setArt(p,'hero','borrow'),false).state.battleSession!.battle;
  assert.deepEqual(game.observe(p,active).twin?.disciple?.skills,['raise','borrow']);
  const [hero,ally]=active.player.units as [game.UnitRuntime,game.UnitRuntime];
  hero.inheritance='soul';
  hero.slot=2;ally.slot=8;ally.hp=0;
  assert.equal(game.saveByShadow(active,ally),false);
  ally.slot=5;
  assert.ok(game.saveByShadow(active,ally));
  ally.inheritance='bone';game.raiseShadow(active,ally,true);
  assert.equal(active.player.units.filter(u=>u.dead).length,0);
  assert.ok(game.saveByShadow(active,ally));
  game.raiseShadow(active,ally,true);
  assert.equal(active.player.units.filter(u=>u.dead).length,1);
});
test('借影独占八格，多人平分空位，分身无独立行动，本体阵亡即败',()=>{
  const p=game.setArt(fresh(),'hero','borrow');
  const solo=reload(open({...p,formation:{hero:5}},false).state);
  const b=solo.battleSession!.battle;
  assert.equal(b.player.units.filter(u=>u.shadeOf).length,8);
  assert.equal(b.player.units.find(u=>u.templateId==='hero')!.slot,5);
  assert.deepEqual(b.player.units.filter(u=>u.shadeOf).map(u=>u.slot),[2,4,6,8,1,3,7,9]);
  assert.equal(game.initiativeOrder(b.player.units).length,1);
  const end=game.runAutoBattle(b,solo.seed);
  assert.ok(end.events.some(e=>e.payload.source==='shadow' && e.payload.standaloneDamage));
  assert.ok(!end.events.some(e=>e.code==='action' && String(e.payload.actorUid).startsWith('shade:')));
  b.player.units[0]!.hp=0;b.player.units[0]!.dead=true;
  assert.equal(game.stepAuto(b,solo.seed).status,'lost');
  const other=Object.keys(p.formation).find(x=>x!=='hero')!;
  const both=reload(open(game.setArt(p,other,'borrow'),true).state).battleSession!.battle;
  assert.equal(both.player.units.length,9);
  assert.deepEqual(both.player.units.filter(u=>!u.shadeOf).map(u=>both.player.units.filter(s=>s.shadeOf===u.uid).length).sort(),[3,4]);
});

test('放养五胜实际观察借影，战败保留，胜利清除且传承与镜界共用一次判定',()=>{
  let p=game.teach(game.setArt({...fresh(),twin:{learned:['regen']}},'hero','borrow'),'raise');
  for(let i=4;i>=0;i--) {
    p=reload(finish(reload(open(p,false,i).state)));
    assert.equal(p.battleSession?.battle.status,'won');
  }
  assert.equal(p.stamina,50);
  assert.deepEqual(p.twin?.disciple?.skills,['raise','borrow']);
  const challenge=(state:PlayerState,repeatRemaining=0)=>{
    const battle=game.createBattle(game.buildPlayerParty(state),state.seed,game.pickEncounterIndex(game.TWIN.source,state.encounterIndex),
      {pressure:game.gearDungeonBattlePressure(game.TWIN.source)});
    return game.startBattleSession(state,battle,{id:'master',dungeonId:game.TWIN.source,returnTo:'trials',source:'dungeon',challenge:true,mirror:true,repeatRemaining});
  };
  assert.equal(challenge(p,4).state,p);
  const failed=reload(finish(challenge(p).state,true));
  assert.deepEqual(failed.twin?.disciple,p.twin?.disciple);
  const outcomes=new Set<string>();
  for(let seed=1;seed<=200 && outcomes.size<4;seed++) {
    const started=reload(challenge({...failed,seed}).state);
    const result=reload(finish(started));
    const s=result.battleSession!;
    assert.equal(s.battle.status,'won');
    assert.equal(result.twin?.disciple,undefined);
    assert.equal(result.stamina,30);
    assert.equal(game.settleBattleSession(result,s.battle,s.id).applied,false);
    const loot=s.settlement!.equipment!;
    outcomes.add(loot.inheritance ?? 'miss');
    if(loot.inheritance) {
      assert.equal(loot.slot,'chest');
      assert.equal(s.mirrorOffers![0]!.alternative.inheritance,loot.inheritance);
      assert.equal(result.inventory.find(x=>x.id===loot.id)?.inheritance,loot.inheritance);
    }
  }
  assert.equal(outcomes.size,4);
});
function open(p: PlayerState, mirror = true, repeatRemaining = 0, dungeonId: string = game.TWIN.source, scavenge = false) {
  const battle = game.createBattle(game.buildPlayerParty(p), p.seed + p.wins, game.pickEncounterIndex(dungeonId, p.encounterIndex),
    { pressure: game.gearDungeonBattlePressure(dungeonId), rollEncounterModifiers: true });
  return game.startBattleSession(p, battle, { source: 'dungeon', dungeonId, id: `trial-${p.seed}`, returnTo: 'trials',
    mirror: mirror || undefined, scavenge: scavenge || undefined, repeatRemaining });
}
function finish(p: PlayerState, loss = false) {
  const session = p.battleSession!;
  const b = loss ? { ...session.battle, status: 'lost' as const } : game.runAutoBattle(session.battle, session.seed);
  const result = game.settleBattleSession(p, b, session.id);
  assert.ok(result.applied);
  return result.state;
}

test('镜界仅限学会双生的普通盾鸣廊，保留人物特性并且敌方满格', () => {
  const p = game.bindTwin(fresh(), {kind:'person', id:'hero'});
  for (const res of [open({...p, twin:undefined}), open({...p,twin:{hasTwin:false,learned:['regen']}}),
    open(p,true,0,'gear_wall_hard'), open(p,true,0,game.TWIN.source,true)]) {
    assert.ok(!res.ok);
    assert.equal(res.state.stamina, p.stamina);
  }
  const entered = reload(open(p).state);
  const battle = entered.battleSession!.battle;
  assert.ok(battle.mirrorUid);
  assert.equal(battle.twin?.kind,'person');
  assert.equal(battle.enemy.units.length,9);
  assert.equal(new Set(battle.enemy.units.map(u => u.slot)).size, battle.enemy.units.length);
  assert.deepEqual(entered.twin, p.twin);
  assert.equal(finish(entered,true).battleSession!.mirrorOffers, undefined);
  assert.equal(finish(entered,true).twin?.foldStone, undefined);
  assert.equal(open(p,false).state.battleSession!.battle.twin?.kind, 'person');
});

test('镜界战败后重新挑战仍有镜像，战中刷新不重抽，不推进装备种子', () => {
  const p = { ...reload(grantStarterEquipmentKit(game.createInitialPlayer(8980))), twin: {} };
  const first = reload(open(p).state);
  assert.ok(first.battleSession?.battle.mirrorUid);
  const lost = reload(finish(first,true));
  assert.equal(lost.battleSession?.battle.status, 'lost');
  assert.equal(lost.seed, p.seed);
  assert.equal(lost.wins, p.wins);
  assert.equal(lost.stamina, p.stamina! - 10);
  assert.deepEqual(lost.inventory, first.inventory);
  const next = reload(open(game.clearBattleSession(lost)).state);
  assert.ok(next.battleSession?.battle.mirrorUid);
  assert.equal(finish(next).battleSession?.battle.status, 'won');
});

test('镜像胜利不增发、不扰动原掉落；一次替换同步背包、单场和存档，锁定后无法替换', () => {
  const p = fresh();
  const a = finish(open(p,false).state);
  const b = reload(finish(open(p).state));
  const stable = (state: PlayerState) => JSON.stringify(state.inventory.map(({id: _id,rareAffixes,...e}) =>
    ({...e,rareAffixes:rareAffixes?.filter(a=>!a.defId.startsWith('wild_')) ?? []})));
  assert.equal(stable(a), stable(b));
  assert.deepEqual([a.stamina,a.gold,a.seed,a.currencies], [b.stamina,b.gold,b.seed,b.currencies]);
  const session = b.battleSession!;
  assert.equal(b.twin?.foldStone, undefined);
  assert.equal(session.settlement?.foundFoldStone, undefined);
  assert.equal(b.discovery, undefined);
  const { originalId, alternative } = session.mirrorOffers![0]!;
  assert.equal(game.wildAffix(alternative)?.defId, 'wild_twin');
  assert.deepEqual(game.wildAffix(session.settlement!.equipment!),game.wildAffix(alternative));
  assert.ok(!game.settleBattleSession(b, session.battle, session.id).applied);
  const locked = game.toggleEquipmentFavorite(b, originalId);
  assert.equal(game.swapMirror(locked, originalId), locked);
  const swapped = reload(game.swapMirror(b, originalId));
  assert.equal(swapped.inventory.length,b.inventory.length);
  assert.equal(swapped.battleSession!.settlement!.equipment!.id, alternative.id);
  assert.ok(swapped.inventory.some(e => e.id === alternative.id));
  assert.ok(!swapped.inventory.some(e => e.id === originalId));
  assert.equal(game.swapMirror(swapped, originalId), swapped);
});

test('异变连刷不允许切模式，失败保留此前候选，换取同步批次，跨批不继承', () => {
  const first = reload(finish(open({...fresh(), seed:105},true,4).state));
  const {originalId, alternative} = first.battleSession!.mirrorOffers![0]!;
  assert.equal(game.swapMirror(first,originalId),first);
  assert.ok(!open(first,false,3).ok);
  const stopped = reload(finish(reload(open(first,true,3).state),true));
  assert.equal(game.huntReceipt(stopped)?.foundFoldStone,true);
  assert.equal(stopped.twin?.foldStone,'stored');
  assert.equal(stopped.battleSession!.repeatRemaining,0);
  const result = game.swapMirror(stopped,originalId);
  assert.equal(game.huntReceipt(result)?.equipment?.id,alternative.id);
  assert.equal(open(stopped,true,4).state.battleSession?.mirrorOffers,undefined);
});

test('折叠空间石：镜像胜利随机获得，开启后跨排接应，重载与再次异变不重发、不重置', () => {
  const p = {...fresh(),seed:105};
  assert.equal(game.toggleFoldStone(p),p);
  const empty = finish(open({...p,seed:3}).state);
  assert.ok(empty.battleSession?.battle.mirrorUid);
  assert.equal(empty.twin?.foldStone,undefined);
  const first = reload(finish(open(p).state));
  const active = reload(game.toggleFoldStone(first));
  const again = finish(open({...active,seed:p.seed,wins:p.wins}).state);
  assert.ok(again.battleSession?.battle.mirrorUid);
  assert.equal(again.battleSession?.settlement?.foundFoldStone,undefined);
  assert.equal(again.twin?.foldStone,'active');
  const holder = game.bindTwin(active,{kind:'person',id:'hero'});
  const normal = open(game.toggleFoldStone(holder),false).state;
  assert.ok(!finish(normal).battleSession?.battle.events.some(e=>e.payload.source==='twin_assist'));
  const running = reload(open(holder,false).state);
  assert.equal(game.toggleFoldStone(running),running);
  const s = running.battleSession!;
  const next = game.stepAuto(s.battle,s.seed);
  const resumed = reload(game.checkpointBattleSession(running,next,s.id));
  const b = finish(resumed).battleSession!.battle;
  assert.equal(b.events.filter(e=>e.payload.source==='twin_assist').length,1);
  assert.match(game.twinReport(b)!,/黄忠合击/);
  assert.deepEqual(b.player.units.map(u=>u.slot),[2,8]);
});

test('双生挡伤后只压住下一动的流血，读档保留保护，流血会继续生效', () => {
  const placed = game.placeUnit(fresh(), 'hero', 1);
  const guardId = placed.starterCompanionId!;
  const party = game.placeUnit(placed, guardId, 2);
  const bound = game.bindTwin(party, { kind: 'chest', id: party.characterEquip![guardId]!.chest! });
  const opened = open(bound, false).state;
  const session = opened.battleSession!;
  const b = session.battle;
  const hero = b.player.units.find(unit => unit.isHero)!;
  hero.hp = 1;
  hero.shield = 0;
  hero.spd = 998;
  hero.statuses = [{ statusId: 'bleed', remaining: 3 }];
  const [attacker, ...others] = b.enemy.units;
  for (const enemy of others) { enemy.hp = 0; enemy.dead = true; }
  attacker!.slot = 1;
  attacker!.spd = 999;
  attacker!.atk = 10_000;
  attacker!.skill = { ...attacker!.skill, qiCost: attacker!.maxQi + 1, tags: ['damage'] };
  const guarded = game.stepAuto(b, session.seed);
  const resumed = reload(game.checkpointBattleSession(opened, guarded, session.id)).battleSession!.battle;
  assert.equal(resumed.twin?.kind === 'chest' ? resumed.twin.guardBleed : undefined, 'pending');
  const action = game.stepAuto(resumed, session.seed);
  assert.ok(action.events.some(event => event.code === 'action' && event.payload.actorUid === hero.uid));
  assert.ok(action.events.some(event => event.payload.source === 'twin_stop_bleed' && event.payload.actorUid === hero.uid));
  const after = action.player.units.find(unit => unit.uid === hero.uid)!;
  assert.equal(after.statuses.find(status => status.statusId === 'bleed')?.remaining, 2);
  const later = game.stepAuto({ ...action, turn: 2, actedUids: [attacker!.uid] }, session.seed);
  assert.equal(later.player.units.find(unit => unit.uid === hero.uid)!.dead, true);
  assert.equal(later.events.filter(event => event.payload.source === 'twin_stop_bleed').length, 1);

  assert.equal(resumed.twin?.kind, 'chest');
  const legacy = { ...resumed, twin: { ...resumed.twin!, guardBleed: undefined } };
  const oldBattle = reload(game.checkpointBattleSession(opened, legacy, session.id)).battleSession!.battle;
  assert.ok(oldBattle.twin);
  assert.equal(game.stepAuto(oldBattle, session.seed).player.units.find(unit => unit.uid === hero.uid)!.dead, true);
});

test('折阵与普通相邻互斥；守护技能强化护邻，退场的穿透伙伴不能接应', () => {
  const p = fresh();
  const armor = game.bindTwin({...p,twin:{foldStone:'active'}},{kind:'chest',id:p.characterEquip!.hero!.chest!});
  const b = open(armor,false).state.battleSession!.battle;
  const ally = b.player.units.find(u=>!u.isHero)!;
  assert.equal(b.events.find(e=>e.payload.source==='twin')?.payload.targetUid,ally.uid);
  const moved = game.placeUnit(armor,'huangzhong',5);
  assert.match(game.twinReport(open(moved,false).state.battleSession!.battle)!,/未配对/);
  const guardian = reload({...grantStarterEquipmentKit(game.createInitialPlayer(7)),twin:{}});
  const bound = game.bindTwin(guardian,{kind:'chest',id:guardian.characterEquip!.xuchu!.chest!});
  const guarded = open(bound,false).state.battleSession!.battle;
  const hero = guarded.player.units.find(u=>u.isHero)!;
  assert.equal(guarded.events.find(e=>e.payload.source==='twin')?.payload.amount,Math.floor(hero.maxHp*.16));
  const solo = open(game.bindTwin(armor,{kind:'person',id:'hero'}),false).state;
  const helper = solo.battleSession!.battle.player.units.find(u=>!u.isHero)!;
  helper.dead = true;
  helper.hp = 0;
  assert.ok(!finish(solo).battleSession?.battle.events.some(e=>e.payload.source==='twin_assist'));
});

test('胸甲双生每场一次替相邻队友挡致命伤，先消耗队友盾、伤害由守护者承受', () => {
  const p = fresh();
  const guardianId = p.starterCompanionId!;
  let placed = game.placeUnit(p, 'hero', 1);
  placed = game.placeUnit(placed, guardianId, 2);
  const chestId = placed.characterEquip![guardianId]!.chest!;
  const bound = game.bindTwin(placed, { kind: 'chest', id: chestId });
  const opened = open(bound, false);
  const session = opened.state.battleSession!;
  const battle = session.battle;
  const hero = battle.player.units.find(u => u.isHero)!;
  const guardian = battle.player.units.find(u => u.templateId === guardianId)!;
  assert.equal(battle.twin?.kind === 'chest' ? battle.twin.targetUid : undefined, hero.uid);
  hero.hp = 1;
  hero.shield = 0;
  guardian.hp = guardian.maxHp;
  guardian.shield = 0;
  const attacker = battle.enemy.units[0]!;
  for (const enemy of battle.enemy.units.slice(1)) { enemy.hp = 0; enemy.dead = true; }
  attacker.slot = 1;
  attacker.spd = 999;
  attacker.atk = 10_000;
  attacker.skill = { ...attacker.skill, qiCost: attacker.maxQi + 1, tags: ['damage'] };
  const next = game.stepAuto(battle, session.seed);
  assert.ok(next.events.some(e => e.code === 'action' && e.payload.actorUid === attacker.uid));
  assert.equal(next.events.filter(e => e.payload.source === 'twin_guard').length, 1);
  assert.equal(next.player.units.find(u => u.isHero)!.hp, 1);
  assert.ok(next.player.units.find(u => u.templateId === guardianId)!.hp < guardian.maxHp);
  const summary = game.summarizeBattle(next);
  assert.equal(summary.rows.find(row => row.uid === guardian.uid)?.taken, guardian.hp - next.player.units.find(u => u.uid === guardian.uid)!.hp);
  assert.equal(summary.totalDamage, 0);
  assert.equal(next.twin?.kind === 'chest' ? next.twin.guardUsed : undefined, true);
  assert.match(game.twinReport(next)!, /挡下致命一击/);
  const checkpoint = game.checkpointBattleSession(opened.state, next, session.id);
  const resumed = reload(checkpoint).battleSession!.battle;
  assert.equal(resumed.twin?.kind === 'chest' ? resumed.twin.guardUsed : undefined, true);

  // 同一战斗后续致命伤不再被截断。
  const repeat = structuredClone(resumed);
  const repeatHero = repeat.player.units.find(u => u.isHero)!;
  const repeatGuardian = repeat.player.units.find(u => u.templateId === guardianId)!;
  repeatHero.hp = 1;
  repeatHero.shield = 0;
  repeatGuardian.hp = repeatGuardian.maxHp;
  const again = game.stepAuto({ ...repeat, actedUids: [] }, session.seed + 1);
  assert.equal(again.events.filter(e => e.payload.source === 'twin_guard').length, 1);
  assert.ok(again.player.units.find(u => u.isHero)!.hp <= 0);
});

for (const trait of game.variantIds) {
  test(`${trait}：异种冻结、失败不发、胜利去重、不会覆盖已选特性，人物与胸甲一次触发`, () => {
    const p = regionalGrowthJourney(trait === 'regen' ? 2001 : 7).entries[3]!;
    const id = game.VARIANTS[trait].source;
    // 成长路径只提供队伍和资源；固定遭遇随机输入，不依赖路径途中恰好打赢了几场。
    const seed = trait === 'regen' ? 2023 : 28;
    const attempts = trait === 'regen' ? 11 : 27;
    const base = game.bindTwin({...p,seed,wins:11,twin:{},discovery:{attempts,wins:5,met:true}}, {kind:'person',id:'hero'});
    assert.equal(game.bindTwin(base, {kind:'person',id:'hero',trait}),base);
    const running = reload(open(base,false,0,id).state);
    assert.equal(running.battleSession!.battle.wild?.id,trait);
    assert.equal(finish(running,true).twin?.learned,undefined);
    const after = reload(finish(running));
    assert.equal(after.battleSession?.settlement?.learnedVariant,trait);
    assert.deepEqual(after.twin?.learned,[trait]);
    assert.equal(game.artOn(after,'hero'),'pursuit');
    const learned = {...base,twin:after.twin};
    const repeat = finish(open(learned,false,0,id).state);
    assert.equal(repeat.battleSession?.battle.wild?.id,trait);
    assert.equal(repeat.battleSession?.settlement?.learnedVariant,undefined);
    assert.deepEqual(repeat.twin?.learned,[trait]);
    for (const kind of ['person','chest'] as const) {
      const user = fresh();
      const bound = reload(game.bindTwin({...user,twin:after.twin}, {kind, trait, id:kind === 'person' ? 'hero' : user.characterEquip!.hero!.chest!}));
      const b = finish(open(bound,false,0,'gear_arrow_lane').state).battleSession!.battle;
      assert.equal(b.events.filter(e => e.payload.source === trait).length,1);
      assert.equal(b.events.filter(e => e.payload.source === 'twin').length,kind==='chest'?1:0,
        '换胸甲招式保留人物追击，换人物招式才替换追击');
      assert.match(game.twinReport(b)!,new RegExp(game.VARIANTS[trait].name));
      assert.deepEqual(game.bindTwin(bound).twin?.learned,[trait]);
    }
  });
}
