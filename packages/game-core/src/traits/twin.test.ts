import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PlayerState } from '../shared/types.js';
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { buildPlayerParty, placeUnit, previewPartyForTraits } from '../formation/formation.js';
import { createBattle, runAutoBattle, stepAuto } from '../combat/combat.js';
import { pickEncounterIndex } from '../dungeon/defs.js';
import { checkpointBattleSession, startBattleSession, settleBattleSession } from '../session/battleSession.js';
import { huntReceipt } from '../session/huntReceipt.js';
import { battleLinks, bindTwin, twinNeighbor, twinReport, twinShield, TWIN, medicDiscovery, keepCurrentTrait, foldChange, toggleFoldStone, knowsTwin, hasTrait } from './twin.js';
import { wildAffix, wildRewards, imprint, wildEncounter, wildIds, WILD } from './discovery.js';
import { itemBonuses } from '../equipment/bonuses.js';
import { rerollEquipmentLine } from '../equipment/reroll.js';
import { medicWearerHint } from '../formation/gearLinks.js';
import { rememberMirror } from './mirror.js';
import { autoEquipBest, equipItem, unequipSlot } from '../equipment/equipment.js';
import { tryDisassemble } from '../equipment/disassemble.js';
import { cleanupCandidates } from '../equipment/bagCleanup.js';
import { sealCondition } from '../equipment/seal.js';
import { huntClue, huntEcho } from '../dungeon/huntStory.js';
import { GEAR_DUNGEON_LINES } from '../dungeon/gearDungeonLines.js';
import { defaultProgress } from '../character/growth.js';
import { generateSignature } from '../equipment/sourceLoot.js';
import { createRng } from '../shared/rng.js';
import { artOn, setArt } from './shadows.js';
import { grantStarterEquipmentKit } from '../equipment/starterKit.js';

function reload(player: PlayerState) {
  let data = '';
  const adapter = { load: () => JSON.parse(data), save: (state: PlayerState) => { data = JSON.stringify(state); }, clear() {} };
  persistPlayer(adapter, player);
  return loadOrCreatePlayer(adapter);
}
const fresh = () => reload(grantStarterEquipmentKit(createInitialPlayer(2001)));
const known = () => ({ ...fresh(), twin: {} });
const person = { kind: 'person', id: 'huangzhong' } as const;
const chest = { kind: 'chest', id: 'kit_huangzhong_chest' } as const;

function start(player: PlayerState, repeatRemaining = 0, dungeonId: string = TWIN.source, free = false) {
  const battle = createBattle(buildPlayerParty(player), player.seed, pickEncounterIndex(dungeonId, 0), { pressure: .48 });
  const result = startBattleSession(player, battle, { source: 'dungeon', returnTo: 'hub', dungeonId,
    repeatRemaining, id: `twin-${player.seed}`, scavenge: free ? true : undefined });
  assert.ok(result.ok, result.message);
  return result.state;
}
function finish(player: PlayerState, lost = false) {
  const { battle, seed, id } = player.battleSession!;
  const final = lost ? { ...battle, status: 'lost' as const } : runAutoBattle(battle, seed);
  const result = settleBattleSession(player, final, id);
  assert.ok(result.applied);
  return result.state;
}

function medicTeam(id: string) {
  const player: PlayerState = { ...createInitialPlayer(2001), twin: { learned: ['regen'] }, formation: { hero: 2, [id]: 8 } };
  player.roster[id] = { ...defaultProgress(id), owned: true };
  const charm = generateSignature(createRng(8), 'cleanse_charm', { itemLevel: 1 });
  player.inventory.push(charm);
  const equipped = equipItem(player, charm.id, id);
  const binding = { kind: 'person', id, trait: 'regen', poisonMedic: true } as const;
  return { player, equipped, binding, charm };
}

test('多人追击各自触发一次，战中存取不重放，行动不能改写先前快照', () => {
  const p = start(bindTwin(bindTwin(known(), person), { kind: 'person', id: 'hero' }));
  const { battle, seed, id } = p.battleSession!;
  for (const unit of battle.enemy.units) {
    unit.hp = unit.maxHp = 5000;
    unit.def = unit.shield = unit.dodge = 0;
    unit.atk = 1;
  }
  const before = structuredClone(battle);
  let step = battle;
  const hits = (b: typeof battle) => b.events.filter(e => e.code === 'follow_up' && e.payload.source === 'twin');
  while (step.status === 'ongoing' && !hits(step).length) step = stepAuto(step, seed);
  assert.deepEqual(battle, before);
  assert.equal(hits(step).length, 1);
  const resumed = reload(checkpointBattleSession(p, step, id)).battleSession!.battle;
  const done = runAutoBattle(resumed, seed);
  assert.equal(hits(done).length, 2);
  assert.equal(new Set(hits(done).map(e => e.payload.actorUid)).size, 2);
  assert.match(twinReport(done)!, /黄忠追击/);
  assert.match(twinReport(done)!, /主角追击/);
  assert.deepEqual(hits(done), hits(runAutoBattle(battle, seed)));
});

test('旧档护邻和借影并存，切换人物与胸甲互不影响，可逐件撤回', () => {
  const old = reload({ ...known(), twin: { binding: chest, arts: [{ key: 'borrow', id: 'hero' }] } });
  const both = reload(bindTwin(placeUnit(old,'huangzhong',5), person));
  const battle = start(both).battleSession!.battle;
  assert.ok(battle.player.units.some(u => u.shadeOf));
  assert.ok(battle.events.some(e => e.code === 'shield_gain' && e.payload.source === 'twin'));
  const switched = reload(setArt(both, person.id, 'borrow'));
  assert.ok(start(switched).battleSession!.battle.events.some(e => e.payload.source === 'twin'));
  const off = setArt(switched, chest.id);
  assert.equal(start(off).battleSession!.battle.events.some(e => e.payload.source === 'twin'), false);
  assert.equal(off.twin?.arts?.length, 2);
});

test('旧档冲突仅保留有效项，不允许错槽、未学、战中或连刷中改招', () => {
  const p = reload({...known(),twin:{binding:person,arts:[
    {id:person.id,key:'borrow'}, {id:chest.id,key:'guard'}, {id:chest.id,key:'protect'},
    {id:'unknown',key:'reflect'}, {id:'hero',key:'regen'},
  ]}});
  assert.equal(p.twin?.binding,undefined);
  assert.deepEqual(p.twin?.arts,[{id:person.id,key:'pursuit'},{id:chest.id,key:'guard'}]);
  const invalid = reload({...p,twin:{...p.twin,binding:{...person,trait:'regen'}}});
  assert.deepEqual(invalid.twin,p.twin);
  assert.equal(setArt(p,person.id,'guard'),p);
  assert.equal(setArt(p,person.id,'regen'),p);
  const running = start(p,4);
  assert.equal(setArt(running,person.id),running);
  const between = finish(running);
  assert.equal(setArt(between,person.id,'borrow'),between);
});

test('同人再生与胸甲再生独立，双槽快照不能重复同一触发位', () => {
  const base:PlayerState = {...known(),twin:{learned:['regen']}};
  const p = start(setArt(setArt(base,'hero','regen'),base.characterEquip!.hero!.chest!,'mend'));
  const { battle,seed,id } = p.battleSession!;
  const hero = battle.player.units.find(u=>u.isHero)!;
  hero.hp = 400;
  hero.maxHp = 1000;
  hero.shield = hero.dodge = 0;
  const foe = battle.enemy.units[0]!;
  foe.spd = 999;
  foe.atk = 50;
  foe.skill = {...foe.skill,qiCost:foe.maxQi+1};
  const next = stepAuto(battle,seed);
  assert.deepEqual(battleLinks(next).map(t=>t.amount),[180,100]);
  const resumed = reload(checkpointBattleSession(p,next,id)).battleSession!.battle;
  assert.equal(runAutoBattle(resumed,seed).events.filter(e=>e.payload.source==='regen').length,2);
  const link = next.twins![0]!;
  assert.equal(reload(checkpointBattleSession(p,{...next,twins:[link,link]},id)).battleSession,undefined);
});

test('两件护邻保护同一伙伴时按阵位接力，一次致命伤只消耗一件', () => {
  const p = known();
  p.roster.zhinu = {...defaultProgress('zhinu'),owned:true};
  p.formation = {hero:1,huangzhong:3,zhinu:2};
  const prepared = setArt(setArt(p,chest.id,'protect'),p.characterEquip!.hero!.chest!,'protect');
  const {battle,seed} = start(prepared).battleSession!;
  const target = battle.player.units.find(u=>u.templateId==='zhinu')!;
  assert.ok(battle.twins?.length===2 && battle.twins.every(t=>t.targetUid===target.uid));
  target.hp = 1;
  target.shield = target.dodge = 0;
  const foe = battle.enemy.units[0]!;
  foe.spd = 999;
  foe.slot = 2;
  foe.atk = 10000;
  foe.skill = {...foe.skill,qiCost:foe.maxQi+1};
  for (const u of battle.player.units) if (u!==target) u.hp = u.maxHp = 50000;
  const guarded = stepAuto(battle,seed);
  assert.deepEqual(battleLinks(guarded).map(t=>t.kind==='chest' && !!t.guardUsed),[true,false]);
  assert.equal(guarded.events.find(e=>e.payload.source==='twin_guard')?.payload.actorUid,
    battle.player.units.find(u=>u.slot===1)!.uid);
});

test('换装后发现毒医，保留原特性后不再提示，仍可手动切换', () => {
  const { player, equipped, binding, charm } = medicTeam('zhinu');
  assert.equal(medicWearerHint(player, charm), 'zhinu');
  assert.equal(medicWearerHint(equipped, charm), undefined);
  assert.deepEqual(medicDiscovery(player), []);
  const chosen = bindTwin(equipped, { kind: 'person', id: 'hero' });
  assert.deepEqual(medicDiscovery(chosen).map(u => u.templateId), ['zhinu']);
  assert.deepEqual(medicDiscovery(start(chosen)), []);
  const kept = reload(keepCurrentTrait(chosen));
  assert.equal(artOn(kept,'hero'),'pursuit');
  assert.deepEqual(medicDiscovery(kept), []);
  assert.equal(artOn(bindTwin(kept,binding),binding.id),'poison');
  assert.equal(artOn(bindTwin(kept,binding),'hero'),'pursuit');
  assert.equal(bindTwin(chosen, binding).twin?.medicSeen, true);
});

test('折阵提示对应真实配对，异变偏好跨换绑与读档保留，普通开战不受影响', () => {
  const p = rememberMirror({ ...fresh(), twin: { foldStone: 'stored' } }, true);
  const chosen = reload(bindTwin(p, { kind: 'person', id: 'hero' }));
  assert.equal(chosen.twin?.mirrorPreferred, true);
  assert.match(foldChange(chosen)!.text, /无 → 黄忠/);
  const active = toggleFoldStone(chosen);
  const battle = start(active).battleSession!.battle;
  assert.equal(battle.mirrorUid, undefined);
  assert.ok(battle.twin?.kind === 'person' && battle.twin.assistUid === battle.player.units.find(u => u.templateId === 'huangzhong')?.uid);
  assert.equal(foldChange(active), undefined);
  assert.equal(reload(rememberMirror(active, false)).twin?.mirrorPreferred, undefined);
});

test('导入当前内存快照时名册不能降级存档版本并清空净疗装备', () => {
  const { equipped, binding, charm } = medicTeam('zhinu');
  const active = bindTwin(equipped, binding);
  const restored = loadOrCreatePlayer({ load: () => structuredClone(active), save() {}, clear() {} });
  assert.equal(restored.characterEquip?.zhinu?.trinket1, charm.id);
  assert.equal(artOn(restored,binding.id),'poison');
  assert.equal(restored.version, active.version);
});

test('毒医：普通治疗伙伴可用，换掉净疗回退，读档重装恢复，禁用场景不触发', () => {
  for (const id of ['tieguaili', 'sanshengmu']) {
    const { player, equipped, binding, charm } = medicTeam(id);
    assert.equal(bindTwin(player, binding), player);
    assert.equal(artOn(bindTwin({ ...equipped, twin: {} }, binding),id), undefined);
    assert.equal(bindTwin(equipped, { ...binding, trait: undefined }), equipped);
    const active = reload(bindTwin(equipped, binding));
    assert.equal(artOn(active,id),'poison');
    const removed = reload(unequipSlot(active, 'trinket1', id));
    const fallback = start(removed).battleSession!.battle.twin;
    assert.ok(fallback?.kind === 'person' && fallback.trait === 'regen' && !fallback.poisonMedic);
    const restored = start(equipItem(removed, charm.id, id));
    const current = restored.battleSession!.battle.twin;
    assert.ok(current?.kind === 'person' && current.poisonMedic);
    assert.equal(bindTwin(restored), restored);
    const hard = reload(start({ ...active, chapterCleared: 3 }, 0, 'gear_wall_hard')).battleSession!.battle.twin;
    assert.ok(hard?.kind === 'person' && hard.poisonMedic);
    const hell = reload(start({ ...active, chapterCleared: 10 }, 0, 'gear_wall_hell')).battleSession!.battle.twin;
    assert.ok(hell?.kind === 'person' && hell.poisonMedic);
    assert.equal(start({ ...active, stamina: 0 }, 0, TWIN.source, true).battleSession!.battle.twin, undefined);
    assert.equal(artOn(bindTwin(active, { ...binding, poisonMedic: undefined }),id),'regen');
  }
  const { equipped, binding } = medicTeam('huangzhong');
  assert.equal(bindTwin(equipped, binding), equipped);
});

test('毒医：空疗不触发，群疗只施毒一次，按当前血量选敌，战中重载不重复', () => {
  const { equipped, binding } = medicTeam('sanshengmu');
  const p = start(bindTwin(equipped, binding));
  const { battle, seed, id } = p.battleSession!;
  const caster = battle.player.units.find(u => u.templateId === binding.id)!;
  caster.qi = caster.maxQi;
  caster.spd = 999;
  caster.skill = { ...caster.skill, aiWeight: 1 };
  const empty = stepAuto(battle, seed);
  assert.equal(empty.player.units.find(u => u.uid === caster.uid)?.skillCastCount, 1);
  assert.match(twinReport(empty)!, /未施毒/);
  for (const unit of battle.player.units) unit.hp -= 30;
  const target = battle.enemy.units.at(-1)!;
  target.hp = target.maxHp = 1000;
  const next = stepAuto(battle, seed);
  assert.ok(next.twin?.kind === 'person' && next.twin.targetUid === target.uid);
  const resumed = reload(checkpointBattleSession(p, next, id)).battleSession!;
  assert.deepEqual(resumed.battle.twin, next.twin);
  const final = runAutoBattle(resumed.battle, seed);
  const hits = final.events.filter(e => e.payload.source === 'medic_poison');
  assert.deepEqual(hits.map(e => e.payload.amount), [25, 25]);
  assert.equal(final.events.filter(e => e.code === 'status_apply' && e.payload.status === '毒雾').length, 1);
  assert.equal(final.events.some(e => e.payload.source === 'regen'), false);
  assert.match(twinReport(final)!, /实际扣血 50/);
  assert.equal(twinReport(runAutoBattle(next, seed)), twinReport(final));
});

test('夜行图：八条线只在最低档给线索，不串题材，旧档与双生记录兼容', () => {
  const player = fresh();
  for (const line of GEAR_DUNGEON_LINES) {
    const [first, ...others] = Object.values(line.tiers);
    assert.ok(huntClue(player, first));
    assert.ok(huntEcho(player, first));
    for (const other of others) assert.equal(huntClue(player, other), undefined);
    for (const worldPreset of ['wuxia', 'cyberpunk'] as const) {
      const state = { ...player, narrative: { ...player.narrative!, worldPreset } };
      assert.equal(huntClue(state, first), undefined);
      assert.equal(huntEcho(state, first), undefined);
    }
  }
  assert.equal(huntClue(known(), TWIN.source), undefined);
  const saved = reload({ ...player, seenHuntStories: [TWIN.source, 'gear_arrow_lane', 'gear_arrow_lane', 'bad'] });
  assert.deepEqual(saved.seenHuntStories, ['gear_arrow_lane']);
});

test('夜行图：失败不消耗，连刷后续失败保留首胜回响，刷新和换本不重发', () => {
  const id = 'gear_arrow_lane';
  const running = start(fresh(), 4, id);
  assert.ok(huntClue(finish(running, true), id));
  const first = reload(finish(running));
  assert.equal(first.battleSession?.settlement?.huntStoryId, id);
  const stopped = reload(finish(start(first, 3, id), true));
  assert.equal(huntReceipt(stopped)?.huntStoryId, id);
  const back = finish(start(finish(start(stopped)), 4, id));
  assert.equal(huntClue(back, id), undefined);
  assert.equal(huntReceipt(back)?.huntStoryId, undefined);
});

test('双生：非固定首胜奖励，命中入账一次，批次刷新、后续失败保留收据，新批清空', () => {
  assert.equal(finish(start(fresh())).twin, undefined);
  const running = reload(start(reload(grantStarterEquipmentKit(createInitialPlayer(153))), 4));
  assert.equal(running.battleSession!.battle.wild?.id, 'twin');
  assert.equal(finish(running, true).twin, undefined);
  const first = reload(finish(running));
  assert.deepEqual(first.twin, { hasTwin: true });
  assert.ok(first.battleSession!.settlement!.learnedTwin);
  assert.equal(settleBattleSession(first, first.battleSession!.battle, first.battleSession!.id).applied, false);
  assert.equal(bindTwin(first, person), first);
  const second = finish(start(first, 3));
  assert.equal(second.battleSession!.settlement!.learnedTwin, undefined);
  const stopped = reload(finish(start(second, 2), true));
  assert.ok(huntReceipt(stopped)?.learnedTwin);
  assert.equal(stopped.stamina, 70);
  assert.equal(huntReceipt(finish(start(stopped, 4)))?.learnedTwin, undefined);
});

test('双生：不改变原有掉落，拾遗禁用，首批困难本可使用但不能领悟', () => {
  const a = finish(start(fresh())), b = finish(start(known()));
  const stats = (state: PlayerState) => state.inventory.map(({id: _id, ...item}) => item);
  assert.deepEqual(stats(a), stats(b));
  assert.equal(a.gold, b.gold);
  assert.equal(a.seed, b.seed);
  const free = finish(start({ ...fresh(), stamina: 0 }, 0, TWIN.source, true));
  assert.equal(free.twin, undefined);
  assert.equal(free.discovery, undefined);
  const active = bindTwin(known(), person);
  assert.equal(start({ ...active, stamina: 0 }, 0, TWIN.source, true).battleSession!.battle.twin, undefined);
  for (const id of ['gear_wall_hard', 'gear_arrow_hard', 'gear_raider_hard']) {
    const opened = reload(start({ ...active, chapterCleared: 3 }, 0, id));
    const battle = opened.battleSession!.battle;
    assert.equal(battleLinks(battle)[0]?.artKey, 'pursuit');
    assert.equal(battle.wild, undefined);
    assert.equal(battle.field, undefined);
    assert.equal(finish(opened, true).discovery, undefined);
  }
  for (const id of ['gear_shield_bastion', 'gear_wall_hell', 'gear_warden_rift']) {
    const high = reload(start({ ...active, chapterCleared: 10 }, 0, id));
    assert.equal(battleLinks(high.battleSession!.battle)[0]?.artKey, 'pursuit');
    assert.equal(high.battleSession!.battle.wild, undefined);
    assert.equal(high.battleSession!.battle.field, undefined);
  }
});

test('首遇按挑战计，首悟按胜场计；失败保留第十胜保护，重载不重抽，重复结算无效', () => {
  const first = start({...fresh(), discovery:{attempts:4,wins:4}});
  assert.ok(first.battleSession?.battle.wild);
  const lost = reload(finish(first,true));
  assert.deepEqual(lost.discovery,{attempts:5,wins:4,met:true});
  assert.equal(lost.twin,undefined);
  const ninth = {...lost,seed:2004,discovery:{attempts:10,wins:9,met:true as const}};
  const retry = reload(finish(start(ninth),true));
  assert.deepEqual(retry.discovery,{attempts:11,wins:9,met:true});
  const running = start(retry);
  const wild = running.battleSession!.battle.wild!;
  assert.equal(wildRewards(wild.seed).learn,false);
  assert.deepEqual(reload(running).battleSession!.battle.wild,wild);
  const done = reload(finish(running));
  assert.ok(hasTrait(done));
  assert.equal(done.discovery?.wins,10);
  assert.equal(done.battleSession?.settlement?.wildId,wild.id);
  assert.equal(settleBattleSession(done,done.battleSession!.battle,done.battleSession!.id).state,done);
});

test('同一盾鸣廊可先学再生或连锁；异纹与领悟分开，之后获得双生不覆盖绑定', () => {
  const regen = reload(finish(start({...fresh(),seed:281},4)));
  assert.deepEqual(regen.twin,{hasTwin:false,learned:['regen']});
  const item = huntReceipt(regen)!.equipment!;
  assert.equal(wildAffix(item)?.defId,'wild_regen');
  assert.equal(itemBonuses(item).lifesteal,.03);
  assert.equal(rerollEquipmentLine({...regen,enhanceStones:1},item.id,'rare',0).ok,false);
  const chain = reload(finish(start({...fresh(),seed:33})));
  assert.equal(knowsTwin(chain),false);
  assert.equal(bindTwin(chain,person),chain);
  assert.equal(rememberMirror(chain,true),chain);
  const bound = bindTwin(chain,{...person,trait:'chain'});
  assert.equal(artOn(bound,person.id),'chain');
  const next = reload(finish(start({...bound,seed:153,wins:0,discovery:undefined})));
  assert.ok(knowsTwin(next));
  assert.deepEqual(next.twin?.learned,['chain']);
  assert.equal(artOn(next,person.id),'chain');
  assert.equal(knowsTwin(reload(known())),true);
});

test('新档首悟可直接赋给人物，并冻结进下一场战斗快照', () => {
  // 覆盖三种首悟：第五次遭遇保护 + 第十胜首悟保护，再走正式赋予和实战触发。
  for (const wildId of wildIds) {
    const seed = Array.from({length: 5000},(_,i)=>i+1).find(value => wildEncounter({
      ...fresh(), seed:value, discovery:{attempts:4,wins:9,met:true},
    },TWIN.source)?.id === wildId);
    assert.ok(seed,`应能为${wildId}找到确定性种子`);
    const opened = start({...fresh(),seed,discovery:{attempts:4,wins:9,met:true}});
    assert.equal(opened.battleSession!.battle.wild?.id,wildId);
    const learned = reload(finish(opened));
    if (wildId === 'twin') assert.equal(learned.battleSession?.settlement?.learnedTwin,true);
    else assert.equal(learned.battleSession?.settlement?.learnedVariant,wildId);
    assert.equal(hasTrait(learned),true);

    const art = wildId === 'twin' ? 'pursuit' : wildId === 'regen' ? 'regen' : 'chain';
    const assigned = reload(setArt({...learned,formation:{hero:2}},'hero',art));
    assert.equal(artOn(assigned,'hero'),art);
    const next = start(assigned);
    const battle = next.battleSession!.battle;
    const hero = battle.player.units.find(unit=>unit.templateId==='hero')!;
    const active = battleLinks(battle);
    assert.ok(active.some(link=>link.actorUid===hero.uid && link.artKey===art));
    hero.hp = art === 'regen' ? Math.floor(hero.maxHp*.49) : hero.hp;
    hero.spd = art === 'regen' ? 1 : 9999;
    for (const enemy of battle.enemy.units) {
      enemy.hp = enemy.maxHp = 50000;
      enemy.def = enemy.res = 0;
      enemy.atk = 20;
      enemy.spd = art === 'regen' ? 9999 : 1;
    }
    let step = battle;
    const expectedSource = art === 'regen' ? 'regen' : art === 'chain' ? 'chain' : 'twin';
    for (let i=0;i<40 && !step.events.some(event=>event.payload.source===expectedSource);i++) {
      step = stepAuto(step,next.battleSession!.seed);
    }
    assert.ok(step.events.some(event=>event.payload.source===expectedSource),`${wildId}首悟没有在实战中触发`);
    const resumed = reload(checkpointBattleSession(next,step,next.battleSession!.id));
    assert.ok(battleLinks(resumed.battleSession!.battle).some(link=>link.artKey===art));
  }
});

test('异种胜利可空手而归或只获奇物，不能越过双生开启折阵；旧版在途首战正常领悟', () => {
  const none = finish(start({...fresh(),seed:105}));
  assert.equal(none.battleSession?.settlement?.wildId,'regen');
  assert.equal(none.twin,undefined);
  assert.ok(none.battleSession?.settlement?.equipment);
  const relic = reload(finish(start({...fresh(),seed:234})));
  assert.equal(relic.twin?.foldStone,'stored');
  assert.equal(hasTrait(relic),false);
  assert.equal(toggleFoldStone(relic),relic);
  const old = start(fresh());
  const b = old.battleSession!.battle;
  b.twin = {kind:'discover',enemyUid:b.enemy.units[0]!.uid};
  assert.ok(knowsTwin(finish(reload(old))));
});

test('异纹保留原稀有词，三个属性按实际战斗面板单位计入', () => {
  const gear = fresh().inventory[0]!;
  const old = {defId:'dodge',stat:'dodge' as const,name:'闪避',value:.03};
  for (const id of wildIds) {
    const marked = imprint({...gear,rareAffixes:[old]},id,.99999);
    assert.equal(itemBonuses(marked).dodge,.03);
    assert.equal(itemBonuses(marked)[WILD[id].stat],id==='chain' ? 2 : .05);
  }
});

test('五连同时保留多项首悟和异纹，读档可切换，奖励不重发', () => {
  let p = reload(grantStarterEquipmentKit(createInitialPlayer(44)));
  for (let n=4;n>=0;n--) p = reload(finish(start(p,n)));
  const receipt = huntReceipt(p)!;
  assert.deepEqual(receipt.learnedTraits,['regen','twin']);
  assert.equal([receipt.equipment!,...receipt.bonusEquipment].filter(wildAffix).length,1);
  assert.equal(p.stamina,50);
  assert.equal(p.discovery?.attempts,5);
  assert.ok(knowsTwin(p));
  assert.equal(artOn(bindTwin(p,{kind:'person',id:'hero',trait:'regen'}),'hero'),'regen');
});

test('双生：战中冻结，纯打盾不消耗，真实扣血限一次且读档不重放', () => {
  const player = start(bindTwin(known(), person));
  assert.equal(bindTwin(player, chest), player);
  const session = player.battleSession!;
  let battle = stepAuto(session.battle, session.seed);
  assert.equal(battle.events.some(e => e.payload.source === 'twin'), false);
  while (battle.status === 'ongoing' && !battle.events.some(e => e.payload.source === 'twin')) {
    battle = stepAuto(battle, session.seed);
  }
  assert.equal(battle.status, 'ongoing');
  assert.match(twinReport(battle)!, /黄忠追击/);
  const resumed = reload(checkpointBattleSession(player, battle, session.id));
  const final = finish(resumed).battleSession!.battle;
  assert.equal(final.events.filter(e => e.payload.source === 'twin').length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(final)), JSON.parse(JSON.stringify(finish(player).battleSession!.battle)));
});

test('双生：护盾只给正交邻友，按生命上限、格号择一。换下暂停，换人穿跟随胸甲', () => {
  const player = bindTwin(known(), chest);
  assert.match(twinReport(start(player).battleSession!.battle)!, /没有队友/);
  const near = placeUnit(player, 'huangzhong', 5);
  const preview = previewPartyForTraits(near);
  const hero = preview.find(u => u.isHero)!;
  const owner = preview.find(u => !u.isHero)!;
  const lower = { ...hero, slot: 4 as const, maxHp: hero.maxHp - 1 };
  assert.equal(twinNeighbor([hero, lower], owner), lower);
  assert.equal(twinNeighbor([lower, { ...hero, maxHp: lower.maxHp }], owner)?.slot, 2);
  assert.equal(twinNeighbor([{...hero, slot: 1}], owner), undefined);
  const battle = start(near).battleSession!.battle;
  assert.equal(battle.events.find(e => e.payload.source === 'twin')?.payload.amount, twinShield(hero));
  const removed = unequipSlot(near, 'chest', 'huangzhong');
  assert.equal(start(removed).battleSession!.battle.twin, undefined);
  const moved = equipItem(removed, chest.id, 'hero');
  assert.match(twinReport(start(moved).battleSession!.battle)!, /主角为黄忠/);
});

test('双生：保护绑定装备，坏引用解除不丢知识，手动解绑后可拆', () => {
  const p = known();
  const armor = { ...p.inventory.find(e => e.id === chest.id)!, id: 'spare', enhanceLevel: 0 };
  const equipped = equipItem({ ...p, inventory: [...p.inventory, armor] }, armor.id, 'huangzhong');
  const bound = bindTwin(equipped, {kind: 'chest', id: armor.id});
  assert.equal(autoEquipBest(bound, 'huangzhong').state.characterEquip!.huangzhong!.chest, armor.id);
  const off = unequipSlot(bound, 'chest', 'huangzhong');
  assert.ok(!cleanupCandidates(off).some(row => row.item.id === armor.id));
  assert.equal(tryDisassemble(off, armor.id).ok, false);
  assert.match(sealCondition(off, armor.id, 0).message, /双生/);
  const cleared = tryDisassemble(bindTwin(off), armor.id);
  assert.ok(cleared.ok);
  assert.deepEqual(reload({ ...cleared.state, twin: bound.twin }).twin, {});
});
