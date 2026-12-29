import assert from 'node:assert/strict';
import test from 'node:test';
import * as g from '../index.js';
import { regionalGrowthJourney } from '../tools/regionalGrowthJourney.js';
import type { BattleSession, PlayerState } from '../shared/types.js';

const dungeon = 'gear_oil_well';
const mutation = 'oil_spring' as const;
const variant = { huntMutation: mutation };
const index = (p: PlayerState, id = dungeon) => g.pickUnlockedEncounterIndex(p, id, p.encounterIndex);

function entry(seed: number) {
  const {fullPartyEntries} = regionalGrowthJourney(seed);
  const p = Object.values(fullPartyEntries).find(p => p && g.isContentUnlocked(p, 'dungeon', dungeon));
  assert.ok(p);
  assert.equal(Object.keys(p.formation).length, 5);
  return p;
}

function start(p: PlayerState, id: string, opts: Partial<BattleSession> = {}) {
  const opening = g.buildBagTrialOpening(g.clearBattleSession(p), dungeon, index(p), opts.huntMutation);
  assert.ok(opening);
  return g.startBattleSession(p, opening, {id, source:'dungeon', dungeonId:dungeon, returnTo:'trials', ...opts});
}

function play(p: PlayerState, id: string, opts: Partial<BattleSession> = {}) {
  const started = start(p, id, opts);
  assert.ok(started.ok, started.message);
  assert.equal(started.state.stamina, g.getStaminaView(p).current - g.staminaCostForDungeon(dungeon));
  const session = started.state.battleSession!;
  const end = g.runAutoBattle(session.battle, session.seed);
  const done = g.settleBattleSession(started.state, end, id);
  assert.ok(done.applied);
  assert.equal(g.settleBattleSession(done.state, end, id).applied, false);
  return { session, end, state: done.state };
}

function reload(p: PlayerState) {
  return g.loadOrCreatePlayer({load:() => JSON.parse(JSON.stringify(p)), save:() => {}, clear:() => {}});
}

test('油火井只在开启回春异变时给主医转盾，不推进自然异种发现', () => {
  const p = entry(1004);
  const ordinary = play(p, 'oil-normal');
  const special = play(p, 'oil-special', variant);
  assert.ok(!ordinary.session.battle.enemy.units.some(u => u.traitArts?.includes('spring')));
  assert.equal(g.huntMutationReadout(ordinary.end, mutation)?.shields, 0);
  const lead = g.mutationTarget(special.session.battle, mutation);
  assert.equal(lead?.slot, 8);
  assert.deepEqual(special.session.battle.enemy.units.filter(u => u.traitArts?.includes('spring')), [lead]);
  assert.ok(g.huntMutationReadout(special.end, mutation)!.shields > 0);
  assert.ok(special.end.events.filter(e => e.code === 'shield_gain' && e.payload.source === 'spring').every(e =>
    e.payload.actorUid === lead?.uid && e.payload.targetUid === lead.uid &&
    e.payload.amount === Math.min(lead.atk, Math.floor(Number(e.payload.overflow) * .6))));
  assert.equal(special.session.battle.wild, undefined);
  assert.deepEqual(special.state.discovery, p.discovery);
  for (const id of ['boss_oil_ember', 'boss_oil_smoke']) {
    const i = g.ENCOUNTERS.findIndex(e => e.id === id);
    const replay = g.buildHuntReplay(p, dungeon, i, mutation)!;
    const caster = g.mutationTarget(replay, mutation);
    assert.ok(caster);
    assert.deepEqual(replay.enemy.units.filter(u => u.traitArts?.includes('spring')), [caster]);
  }
});

test('异变败局独立存档，换位试打与正式重战同结果；普通败局不被覆盖', () => {
  const p = entry(1004);
  const ordinary = {encounterId:'boss_oil_ember', modifiers:['qi_overflow'], wild:null};
  p.huntRetries = {...p.huntRetries,[dungeon]:ordinary};
  const first = play(p, 'first', {...variant,repeatRemaining:4});
  assert.equal(first.end.status, 'lost');
  assert.equal(first.state.battleSession?.repeatRemaining, 0);
  const restored = reload(first.state);
  assert.equal(restored.battleSession?.huntMutation, mutation);
  assert.deepEqual(g.readHuntRetry(restored,dungeon), ordinary);
  assert.equal(g.readHuntRetry(restored,dungeon,mutation)?.encounterId, first.end.encounterId);
  assert.deepEqual(g.readHuntRetry(restored,dungeon,mutation)?.modifiers, first.end.encounterModifierIds);
  assert.equal(g.huntOpening(restored,dungeon,{}).retryIndex,g.ENCOUNTERS.findIndex(e => e.id === ordinary.encounterId));
  // 模拟其他副本推进游标，异变仍取锁定的阵容和词缀。
  const moved = g.placeUnit({...g.clearBattleSession(restored),encounterIndex:p.encounterIndex+1}, 'hero',
    g.mutationTarget(first.session.battle, mutation)!.slot);
  const before = JSON.stringify(moved);
  const preview = g.buildHuntReplay(moved,dungeon,index(moved),mutation)!;
  assert.ok(g.canRehearseHunt(moved,preview,dungeon,variant));
  assert.deepEqual(preview.enemy.units, first.session.battle.enemy.units);
  const trial = g.runAutoBattle(preview,moved.seed);
  assert.equal(trial.status,'won');
  assert.equal(JSON.stringify(moved),before);
  const retry = play(moved,'rematch',variant);
  assert.deepEqual(g.readBagTrialBattle(retry.end),g.readBagTrialBattle(trial));
  assert.deepEqual(retry.end.log,trial.log);
  assert.deepEqual(g.readHuntRetry(reload(retry.state),dungeon),ordinary);
  assert.equal(g.readHuntRetry(retry.state,dungeon,mutation),undefined);
});

test('普通和异变各完成五连，读档后不变模式、不降级拾遗、不重发奖励', () => {
  for (const mode of [undefined,mutation]) {
    let p = entry(7);
    for (let i=0;i<5;i++) {
      if (i > 0) assert.equal(start(p,`changed-${i}`,{repeatRemaining:4-i,
        huntMutation:mode ? undefined : mutation}).ok,false);
      const fight = play(p,`batch-${i}`,{repeatRemaining:4-i,huntMutation:mode});
      assert.equal(fight.end.status,'won');
      p = reload(fight.state);
      assert.equal(p.battleSession?.huntMutation,mode);
      assert.equal(p.battleSession?.huntBatch?.wins,i+1);
      assert.equal(p.battleSession?.repeatRemaining,4-i);
      assert.equal(p.battleSession?.battle.enemy.units.filter(u=>u.traitArts?.includes('spring')).length, mode ? 1 : 0);
    }
    assert.equal(p.stamina,10);
  }
  const empty = {...entry(7),stamina:0,staminaUpdatedAt:Date.now()};
  assert.equal(g.huntOpening(empty,dungeon,variant).scavenge,false);
  assert.equal(start(empty,'tired',variant).ok,false);
  assert.equal(start(empty,'free',{...variant,scavenge:true}).ok,false);
  assert.equal(start(entry(7),'other',{...variant,dungeonId:'gear_break_wall'}).ok,false);
});

test('真掉落封生刃不换站位即可翻盘，仅关闭禁疗又败', () => {
  let p = entry(10974);
  const {formation} = p;
  const loss = play(p,'weapon-first',variant);
  assert.equal(loss.end.status,'lost');
  p = g.clearBattleSession(loss.state);
  for (let i=0;i<2;i++) {
    const replay = g.buildHuntReplay(p,dungeon,index(p))!;
    const cut = g.placeUnit(p,'hero',g.mutationTarget(replay,mutation)!.slot);
    const farm = play(cut,`weapon-farm-${i}`);
    assert.equal(farm.end.status,'won');
    p = g.clearBattleSession(farm.state);
  }
  const item = p.inventory.find(i=>g.namedGearFor(i)?.id==='cinder_lock');
  assert.ok(item);
  p = {...p,formation};
  const trial = g.trialBagEquipment(p,dungeon,index(p),mutation);
  assert.equal(trial?.before.won,false);
  const candidate = trial?.rows.find(row=>row.itemId===item.id && row.target==='libai');
  assert.ok(candidate?.after.won && candidate.triggers > 0);
  const fitted = g.equipItem(p,item.id,candidate.target);
  assert.deepEqual(fitted.formation,formation);
  const live = play(fitted,'weapon-rematch',variant);
  assert.deepEqual(g.readBagTrialBattle(live.end),candidate.after);
  assert.ok(g.huntMutationReadout(live.end,mutation)!.denied > 0);
  const off = {...fitted,inventory:fitted.inventory.map(i=>i.id===item.id ? {...i,effectAffixId:undefined} : i)};
  assert.equal(g.runAutoBattle(g.buildHuntReplay(off,dungeon,index(off),mutation)!, off.seed).status,'lost');
});

test('困难油火炉的回春深井使用独立编队、快照与轮换种子', () => {
  const source = entry(7);
  const p = { ...source, chapterCleared: 4, worldProgress: undefined, huntSeeds: {} };
  const id = 'deep-spring';
  const opening = g.buildBagTrialOpening(p, 'gear_oil_furnace',
    g.pickUnlockedEncounterIndex(p, 'gear_oil_furnace', p.encounterIndex), 'oil_spring_deep');
  assert.ok(opening);
  assert.ok(opening.mixed?.version === 2);
  assert.ok(opening.enemy.units.length >= 2 && opening.enemy.units.length <= 5);
  const started = g.startBattleSession(p, opening, {
    id, source: 'dungeon', dungeonId: 'gear_oil_furnace', returnTo: 'trials', huntMutation: 'oil_spring_deep',
  });
  assert.ok(started.ok, started.message);
  const battle = started.state.battleSession!.battle;
  const medic = g.mutationTarget(battle, 'oil_spring_deep');
  assert.ok(medic);
  assert.ok(medic.traitArts?.includes('spring'));
  const restored = reload(started.state);
  assert.deepEqual(restored.battleSession?.battle.mixed, opening.mixed);
  const loss = g.settleBattleSession(restored, {...battle, status:'lost'}, id);
  assert.ok(loss.applied);
  const retry = g.clearBattleSession(reload(loss.state));
  assert.equal(g.readHuntRetry(retry,'gear_oil_furnace'),undefined);
  assert.deepEqual(g.readHuntRetry(retry,'gear_oil_furnace','oil_spring_deep')?.generated,opening.mixed);
  const index = g.pickUnlockedEncounterIndex(retry,'gear_oil_furnace',retry.encounterIndex);
  const replay = g.buildHuntReplay(retry,'gear_oil_furnace',index,'oil_spring_deep');
  assert.deepEqual(replay?.enemy, battle.enemy);
  assert.ok(g.canRehearseHunt(retry,replay!,'gear_oil_furnace',{huntMutation:'oil_spring_deep'}));
  // 此处只验会话结算的数据边界，真实打赢的比例由连续档脚本统计。
  const settled = g.settleBattleSession(restored, {...battle,status:'won'}, id);
  assert.ok(settled.applied);
  assert.equal(g.settleBattleSession(settled.state,{...battle,status:'won'},id).applied,false);
  const next = g.buildBagTrialOpening(g.clearBattleSession(settled.state), 'gear_oil_furnace',
    g.pickUnlockedEncounterIndex(settled.state, 'gear_oil_furnace', settled.state.encounterIndex), 'oil_spring_deep');
  assert.ok(next?.mixed?.version === 2);
  assert.notEqual(next?.mixed?.seed, opening.mixed?.seed);
  assert.equal(g.huntOpening(g.clearBattleSession(settled.state),'gear_oil_furnace',{}).mixed, undefined);
});

test('深井编队千种快照只有一名医士，可用人数与战术确实变化', () => {
  const sizes = new Set<number>(), tactics = new Set<string>();
  for (let seed=0; seed<1000; seed++) {
    const mixed = g.generatedHunt({seed},'gear_oil_furnace','oil_spring_deep')!;
    assert.ok(g.validGeneratedHunt(mixed,'gear_oil_furnace'));
    sizes.add(mixed.enemies.length);
    tactics.add(mixed.tactic);
    assert.deepEqual(mixed.enemies.filter(u=>u.skillId==='mob_mend').map(u=>u.slot),[mixed.leader]);
    const partner = mixed.enemies.find(u=>u.slot===mixed.partner)!;
    if (mixed.tactic==='deep_guard') assert.equal(g.colOf(partner.slot),g.colOf(mixed.leader));
    else assert.equal(partner.skillId,'mob_reap');
  }
  assert.deepEqual([...sizes].sort(),[3,4,5]);
  assert.equal(tactics.size,2);
});

test('引泉甲首件随机替换，不增件数、其他奖励或普通来源概率', () => {
  const p = entry(7);
  const id = 'gear_oil_furnace';
  let hit = 0, miss = 0;
  const stable = (item: g.Equipment | null | undefined) => item && ({
    ...item, id: undefined, firstNamedDrop: undefined,
    // 旧装备生成会用全局装备序号播种首条节奏词缀；独立结算调用不比较这一行。
    conditions: (item.slot === 'weapon' || item.slot === 'feet') ? item.conditions?.slice(1) : item.conditions,
  });
  for (let seed=0; seed<256; seed++) {
    const base=g.grantDungeonReward(p,id,false,false,undefined,undefined,undefined,false,seed);
    const special=g.grantDungeonReward(p,id,false,false,undefined,undefined,undefined,false,seed,'oil_spring_deep');
    assert.ok(base.loot && special.loot);
    assert.notEqual(g.namedGearFor(base.loot)?.id,'spring_relay');
    assert.deepEqual(base.bonusLoot.map(stable),special.bonusLoot.map(stable));
    assert.equal(base.state.inventory.length,special.state.inventory.length);
    assert.equal(base.state.gold,special.state.gold);
    assert.equal(base.characterExpPerMember,special.characterExpPerMember);
    assert.deepEqual(base.state.currencies,special.state.currencies);
    if (g.namedGearFor(special.loot)?.id==='spring_relay') {
      hit++;
      assert.equal(special.loot.slot,'chest');
      assert.equal(special.loot.effectAffixId,'fx_break_relay');
      assert.equal(special.loot.itemLevel,base.loot.itemLevel);
    } else {
      miss++;
      assert.deepEqual(stable(base.loot),stable(special.loot));
    }
  }
  assert.ok(hit>0 && miss>0);
});
