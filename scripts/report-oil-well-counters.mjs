import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { skillAction } from '../packages/game-core/dist/combat/skillAction.js';
import { checkBattle, checkSameEncounter } from './lib/five-party.mjs';
import { substituteOwned } from './report-partner-substitutes.mjs';
import { journey } from './report-m2-journey.mjs';

const dungeon = 'gear_oil_well';
const args = process.argv.slice(2);
const n = Number(args.find(x=>!x.startsWith('--')) ?? 120);
const offset = Number(args.find(x=>x.startsWith('--offset='))?.slice(9) ?? 0);
const output = args.find(x=>x.startsWith('--output='))?.slice(9);
const leadOnly = args.includes('--lead-only');
const includeReserves = args.includes('--reserves');
assert.ok(Number.isSafeInteger(n) && n > 0 && Number.isSafeInteger(offset) && offset >= 0);
const indices = g.ENCOUNTERS.flatMap((e,i)=>(e.formationOf ?? e.id)==='boss_oil' ? [i] : []);
const blocking = 'fx_skill_heal_block', shieldQi = 'fx_shield_qi';
const attacker = unit => skillAction(unit.skill)==='hit' && !unit.shadeOf && !unit.weaponSpiritOf;
const intrinsicBlock = unit => attacker(unit) && unit.skill.applyStatus.some(s=>s.statusId==='heal_block');
const wear = (p, member, item) => p.characterEquip?.[member]?.weapon===item.id ? p : g.equipItem(p,item.id,member);

function tool(p, party, effect, slot, natural, exactItem) {
  // 同格、同列、其他列；同优先级取攻击高者。只用开战前能看到的信息，不挑模拟结果。
  const users = party.filter(attacker).sort((a,b)=>Number(b.slot===slot)-Number(a.slot===slot) ||
    Number(g.colOf(b.slot)===g.colOf(slot))-Number(g.colOf(a.slot)===g.colOf(slot)) || b.atk-a.atk || a.slot-b.slot);
  for (const unit of users) {
    if (natural && (unit.effectAffixIds?.includes(effect) || intrinsicBlock(unit))) {
      return { state:p, id:unit.templateId };
    }
    const taken = g.unavailableEquipment(p,[unit.templateId]);
    const item = p.inventory.find(i=>i.slot==='weapon' && i.effectAffixId===effect && !taken.has(i.id) &&
      (!exactItem || i.id===exactItem) && p.characterEquip?.[unit.templateId]?.weapon!==i.id &&
      g.canWearEquipment(i,g.getProgress(p,unit.templateId).breakthroughTier));
    if (item) {
      const state = wear(p,unit.templateId,item);
      assert.equal(state.characterEquip[unit.templateId].weapon,item.id);
      return {state,id:unit.templateId};
    }
  }
}

function simulate(battle, seed) {
  const end = g.runAutoBattle(battle,seed);
  const self = new Set(end.player.units.map(u=>u.uid));
  const medics = end.enemy.units.filter(u=>skillAction(u.skill)==='heal' && !u.shadeOf && !u.weaponSpiritOf);
  const ids = new Set(medics.map(u=>u.uid));
  const events = end.events;
  const converted = events.filter(e=>e.code==='shield_gain' && ids.has(e.payload.actorUid) && e.payload.source==='spring');
  const qi = events.filter(e=>e.code==='equipment_proc' && e.payload.effectId===shieldQi && self.has(e.payload.actorUid));
  const kills = events.filter(e=>e.code==='unit_down' && ids.has(e.payload.targetUid));
  const enemy = new Set(end.enemy.units.map(u=>u.uid));
  const denied = events.filter(e=>e.code==='heal_denied' && ids.has(e.payload.actorUid) && enemy.has(e.payload.targetUid));
  const enemyBlocked = events.filter(e=>e.code==='status_apply' && e.payload.status==='禁疗' &&
    self.has(e.payload.actorUid) && enemy.has(e.payload.targetUid));
  const heals = events.filter(e=>e.code==='heal' && ids.has(e.payload.actorUid));
  return {...g.readBagTrialBattle(end), medicsDown:kills.length, firstMedicDown:kills[0]?.turn ?? null,
    medicCasts:medics.reduce((sum,u)=>sum+u.skillCastCount,0), healing:heals.reduce((s,e)=>s+e.payload.amount,0),
    denied:denied.length, enemyBlocked:enemyBlocked.length, shieldCount:converted.length, shield:converted.reduce((s,e)=>s+e.payload.amount,0),
    breakQi:qi.reduce((s,e)=>s+e.payload.amount,0)};
}

function medics(battle) {
  return battle.enemy.units.filter(u=>skillAction(u.skill)==='heal' && !u.shadeOf && !u.weaponSpiritOf)
    .sort((a,b)=>Number(b.rank==='boss')-Number(a.rank==='boss') || b.atk-a.atk || a.slot-b.slot);
}

function spring(battle) {
  for (const unit of medics(battle).slice(0,leadOnly ? 1 : undefined)) {
    unit.traitArts = [...(unit.traitArts ?? []),'spring'];
  }
  return battle;
}

function withoutTool(battle, id, effect, kind = 'both') {
  const unit = battle.player.units.find(u=>u.templateId===id && !u.shadeOf);
  if (kind!=='skill') unit.effectAffixIds = unit.effectAffixIds?.filter(key=>key!==effect);
  if (effect===blocking && kind!=='gear') {
    unit.skill = {...unit.skill,applyStatus:unit.skill.applyStatus.filter(s=>s.statusId!=='heal_block')};
  }
  return battle;
}

function scenario(p, index, realDrop) {
  const open = state => {
    const b = g.buildHuntReplay(state,dungeon,index);
    checkBattle(state,dungeon,b);
    assert.equal(b.encounterId,g.ENCOUNTERS[index].id);
    return b;
  };
  const b = open(p);
  const run = b => simulate(b,p.seed);
  const [medic] = medics(b);
  assert.ok(medic);
  const party = g.buildPlayerParty(p);
  const first = party.filter(u=>attacker(u) && (u.skill.focusPolicy ?? u.focusPolicy ?? 'lane')==='lane' &&
    u.skill.targetPattern==='single')
    .sort((a,b)=>b.atk*b.skill.multiplier-a.atk*a.skill.multiplier || a.slot-b.slot)[0];
  const moved = first ? g.placeUnit(p,first.templateId,medic.slot) : p;
  const match = state => {
    const y = open(state);
    checkSameEncounter(b,y);
    return y;
  };
  const outputs = { live:run(b), prototype:run(spring(match(p))) };
  if (first && moved.formation[first.templateId]===medic.slot && moved.formation[first.templateId]!==first.slot) {
    outputs.cut = { id:first.templateId, from:first.slot, to:medic.slot,
      live:run(match(moved)), prototype:run(spring(match(moved))) };
  }
  for (const [label,effect,slot] of [['block',blocking,b.enemy.units.find(u=>u.role==='tank')?.slot ?? medic.slot],
    ['borrow',shieldQi,medic.slot]]) {
    const fitting = tool(p,party,effect,slot,label==='block');
    if (!fitting) continue;
    const state = label==='borrow' ? g.placeUnit(fitting.state,fitting.id,slot) : fitting.state;
    if (label==='borrow' && state.formation[fitting.id]!==slot) continue;
    outputs[label] = { id:fitting.id, live:run(match(state)), disabled:run(withoutTool(spring(match(state)),fitting.id,effect)),
      prototype:run(spring(match(state))) };
  }
  const ward = b.enemy.units.find(u=>u.role==='tank')?.slot ?? medic.slot;
  if (realDrop) {
    const fitting = tool(p,party,blocking,ward,false,realDrop);
    if (fitting) {
      assert.deepEqual(fitting.state.formation,p.formation);
      outputs.weapon = {id:fitting.id,equipment:realDrop,
        disabled:run(withoutTool(spring(match(fitting.state)),fitting.id,blocking,'gear')),
        result:run(spring(match(fitting.state)))};
    }
  }
  const reserve = Object.values(p.roster).filter(progress=>progress.owned && p.formation[progress.templateId]==null)
    .map(progress=>progress.templateId).sort((a,b)=>Number(b==='weizheng')-Number(a==='weizheng') ||
      g.getProgress(p,b).level-g.getProgress(p,a).level || a.localeCompare(b));
  for (const incoming of reserve) {
    const slotValues = party.filter(unit=>attacker(unit) && unit.templateId!=='hero' && !intrinsicBlock(unit))
      .sort((a,b)=>Number(b.slot===ward)-Number(a.slot===ward) || a.atk-b.atk || a.slot-b.slot);
    for (const unit of slotValues) {
      const swap = substituteOwned(p,unit.templateId,incoming,{train:false});
      if (!swap || !g.buildPlayerParty(swap.player).some(u=>u.templateId===incoming && intrinsicBlock(u))) continue;
      assert.equal(swap.cost,0);
      assert.equal(swap.player.formation[incoming],unit.slot);
      assert.deepEqual(g.EQUIP_SLOTS.map(slot=>swap.player.characterEquip?.[incoming]?.[slot]),
        g.EQUIP_SLOTS.map(slot=>p.characterEquip?.[unit.templateId]?.[slot]));
      outputs.partner = {id:incoming,outgoing:unit.templateId,
        disabled:run(withoutTool(spring(match(swap.player)),incoming,blocking,'skill')),
        result:run(spring(match(swap.player)))};
      break;
    }
    if (outputs.partner) break;
  }
  return { encounter:b.encounterId, medicSlot:medic.slot, ...outputs };
}

function huntForBlock(initial, seed) {
  let p = initial;
  const history = [];
  for (let i=0; i<5; i++) {
    const cost = g.staminaCostForDungeon(dungeon);
    const waited = g.getStaminaView(p).current < cost;
    if (waited) p = {...g.syncStamina(p,p.staminaUpdatedAt+8*3600000),staminaUpdatedAt:Date.now()};
    const index = g.pickUnlockedEncounterIndex(p,dungeon,p.encounterIndex);
    const battle = g.buildBagTrialOpening(p,dungeon,index);
    const [medic] = medics(battle);
    const hitter = g.buildPlayerParty(p).filter(u=>attacker(u) && (u.skill.focusPolicy ?? u.focusPolicy ?? 'lane')==='lane' &&
      u.skill.targetPattern==='single').sort((a,b)=>b.atk*b.skill.multiplier-a.atk*a.skill.multiplier || a.slot-b.slot)[0];
    if (hitter && medic) p = g.placeUnit(p,hitter.templateId,medic.slot);
    const start = g.startBattleSession(p,g.buildBagTrialOpening(p,dungeon,index),
      {id:`oil-verify-${seed}-${i}`,source:'dungeon',dungeonId:dungeon,returnTo:'trials'});
    assert.ok(start.ok,start.message);
    const session = start.state.battleSession;
    checkBattle(p,dungeon,session.battle);
    const end = g.runAutoBattle(session.battle,session.seed);
    const done = g.settleBattleSession(start.state,end,session.id);
    assert.ok(done.applied);
    assert.equal(g.settleBattleSession(done.state,end,session.id).applied,false);
    const loot = [done.state.battleSession.settlement.equipment,...done.state.battleSession.settlement.bonusEquipment].filter(Boolean);
    const found = loot.find(i=>i.effectAffixId===blocking && g.namedGearFor(i)?.id==='cinder_lock');
    history.push({encounter:end.encounterId,won:end.status==='won',waited,found:found?.id,spent:session.staminaSpent});
    p = g.clearBattleSession(done.state);
    if (found) return {p,history,found:found.id};
    if (end.status!=='won') break;
  }
  return {p,history};
}

const paths = [];
const reserveRows = [];
for (let i=offset; i<offset+n; i++) {
  const seed = 7+i*997;
  if (includeReserves) journey(seed,100,undefined,(p,checkpoint)=>{
    if (checkpoint!==100 || Object.keys(g.normalizeFormation(p.formation)).length!==g.MAX_PARTY_SIZE ||
      !g.isContentUnlocked(p,'dungeon',dungeon)) return;
    const clean = {...p,huntRetries:{...p.huntRetries}};
    delete clean.huntRetries[dungeon];
    reserveRows.push(...indices.map(index=>({seed,...scenario(clean,index)})));
  });
  const {fullPartyEntries} = regionalGrowthJourney(seed);
  const p = Object.values(fullPartyEntries).find(p=>g.isContentUnlocked(p,'dungeon',dungeon));
  if (!p) continue;
  const clean = {...p,huntRetries:{...p.huntRetries}};
  delete clean.huntRetries[dungeon]; // 枚举同档敌阵，不当成正式续战或额外掉落。
  const battles = indices.map(i=>scenario(clean,i));
  const {p:farmed,found,history} = huntForBlock(clean,seed);
  // 取掉落后恢复原站位，避免把取装时的切医站位也算作换武器收益。
  let originalFormation = farmed;
  for (const [id, slot] of Object.entries(clean.formation)) {
    if (originalFormation.formation[id]!==slot) originalFormation = g.placeUnit(originalFormation,id,slot);
  }
  assert.deepEqual(originalFormation.formation,clean.formation);
  const afterHunt = found ? indices.map(i=>scenario(originalFormation,i,found)) : [];
  paths.push({seed,chapter:p.chapterCleared,battles,hunt:{history,found,battles:afterHunt}});
}
const rows = paths.flatMap(p=>p.battles.map(b=>({seed:p.seed,...b})));
const hunted = paths.flatMap(p=>p.hunt.battles.map(b=>({seed:p.seed,...b})));
const sum = (rows,f)=>rows.reduce((a,v)=>a+Number(f(v)),0);
const summary = ['prototype','cut','block','borrow','block-after-hunt'].flatMap(label=> indices.map(i=>{
  const encounter = g.ENCOUNTERS[i].id;
  const key = label==='block-after-hunt' ? 'block' : label;
  const cases = (key!==label ? hunted : rows).filter(r=>r.encounter===encounter && r[key]);
  const pairs = cases.map(r=>key==='prototype' ? [r.live,r.prototype] : [
    key==='cut' ? r.prototype : r[key].disabled, r[key].prototype,
  ]);
  return {组别:label,敌阵:encounter,场次:pairs.length,原胜:sum(pairs,([a])=>a.won),新胜:sum(pairs,([,b])=>b.won),
    翻盘:sum(pairs,([a,b])=>!a.won&&b.won),反败:sum(pairs,([a,b])=>a.won&&!b.won),
    治疗差:sum(pairs,([a,b])=>b.healing-a.healing),医士施法差:sum(pairs,([a,b])=>b.medicCasts-a.medicCasts),
    溢疗盾实发差:sum(pairs,([a,b])=>b.shield-a.shield),禁疗拒绝差:sum(pairs,([a,b])=>b.denied-a.denied),
    拆盾回气差:sum(pairs,([a,b])=>b.breakQi-a.breakQi)};
}));
console.table(summary);
const choices = ['cut','partner','weapon','weapon-rule','partner-rule','reserve-partner','reserve-partner-rule'].flatMap(label=>indices.map(i=>{
  const encounter = g.ENCOUNTERS[i].id;
  const [key, rule] = label.replace(/^reserve-/,'').split('-');
  const cases = (key==='weapon' ? hunted : label.startsWith('reserve-') ? reserveRows : rows)
    .filter(r=>r.encounter===encounter && r[key]);
  const pairs = cases.map(r=>[rule ? r[key].disabled : r.prototype,r[key].result ?? r[key].prototype]);
  return {组别:label,敌阵:encounter,场次:pairs.length,原胜:sum(pairs,([a])=>a.won),新胜:sum(pairs,([,b])=>b.won),
    翻盘:sum(pairs,([a,b])=>!a.won && b.won),反败:sum(pairs,([a,b])=>a.won && !b.won),
    同胜更快:sum(pairs,([a,b])=>a.won && b.won && b.turns<a.turns),
    同胜更慢:sum(pairs,([a,b])=>a.won && b.won && b.turns>a.turns),
    真挡治疗差:sum(pairs,([a,b])=>b.denied-a.denied)};
}));
console.table(choices);
console.log(JSON.stringify({n,offset,leadOnly,teams:paths.length,
  anyShield:rows.filter(r=>r.prototype.shieldCount>0).length,
  earnedBlock:paths.filter(p=>p.hunt.found).length,huntFights:sum(paths,p=>p.hunt.history.length),
  huntLosses:sum(paths,p=>p.hunt.history.filter(e=>!e.won).length),
  huntWaits:sum(paths,p=>p.hunt.history.filter(e=>e.waited).length),
  borrowNewQi:rows.filter(r=>r.borrow?.prototype.breakQi>r.borrow?.live.breakQi).length}));
if (output) writeFileSync(output,JSON.stringify({n,offset,leadOnly,summary,choices,paths,reserveRows},null,2)+'\n');
