import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { skillAction } from '../packages/game-core/dist/combat/skillAction.js';
import { checkBattle, checkSameEncounter } from './lib/five-party.mjs';

export const shieldEffect = 'fx_shield_intercept';
export const source = 'gear_shield_vault';
const hard = ['gear_wall_hard', 'gear_arrow_hard', 'gear_raider_hard'];

function fight(player, dungeon, id) {
  const cost = g.getGearDungeon(dungeon).staminaCost;
  const state = player.stamina >= cost ? player : {
    ...g.syncStamina(player, player.staminaUpdatedAt + 8 * 3600000), staminaUpdatedAt:Date.now(),
  };
  const index = g.pickUnlockedEncounterIndex(state,dungeon,state.encounterIndex);
  const opening = g.buildBagTrialOpening(state,dungeon,index);
  const started = g.startBattleSession(state,opening,{id,source:'dungeon',dungeonId:dungeon,returnTo:'trials'});
  assert.ok(started.ok,started.message);
  const session = started.state.battleSession;
  checkBattle(state,dungeon,session.battle);
  const end = g.runAutoBattle(session.battle,session.seed);
  const done = g.settleBattleSession(started.state,end,id);
  assert.ok(done.applied);
  assert.equal(g.settleBattleSession(done.state,end,id).applied,false);
  return {player:done.state, won:end.status==='won', waited: state !== player,
    spent:session.staminaSpent, loot:[done.state.battleSession.settlement.equipment,...done.state.battleSession.settlement.bonusEquipment].filter(Boolean)};
}

export function shieldInterceptEntry(seed) {
  const entry = regionalGrowthJourney(seed).fullPartyEntries[3];
  if (!entry) return;
  const existing = entry.inventory.find(i=>i.effectAffixId===shieldEffect);
  if (existing) return {player:entry,item:existing,history:[]};
  let p = entry;
  const history = [];
  for (let i=0; i<5; i++) {
    const round = fight(g.clearBattleSession(p),source,`intercept-source-${seed}-${i}`);
    p = g.clearBattleSession(round.player);
    history.push({won:round.won, waited:round.waited, spent:round.spent, drops:round.loot.length});
    const item = round.loot.find(i=>i.effectAffixId===shieldEffect);
    if (item) return {player:p,item,history};
    if (!round.won) break;
  }
  return {player:p,history};
}

function outcome(b, seed, target) {
  const end = g.runAutoBattle(b,seed);
  const owner = end.player.units.find(u=>u.templateId===target && !u.shadeOf);
  const procs = end.events.filter(e=>e.code==='shield_gain' && e.payload.source===shieldEffect);
  for (const {payload:e} of procs) {
    const caster = end.enemy.units.find(u=>u.uid===e.shieldCasterUid);
    assert.ok(caster && g.colOf(caster.slot)===g.colOf(owner.slot) && e.actorUid===owner.uid);
  }
  const procRows = g.summarizeBattle(end).equipmentProcs.filter(e=>e.effectId===shieldEffect);
  const amount = procs.reduce((s,e)=>s+e.payload.amount,0);
  assert.equal(procRows.reduce((s,e)=>s+e.amount,0),amount);
  assert.ok(procs.length<=2);
  return { ...g.readBagTrialBattle(end), procs:procs.length, amount };
}

function judge(a,b) {
  if (a.won !== b.won) return b.won ? 'flip' : 'reverse';
  if (!a.won || a.turns === b.turns) return 'same';
  return b.turns < a.turns ? 'faster' : 'slower';
}

function configuration(p,item,target,relay) {
  const put = g.equipItem(p,item.id,target);
  assert.equal(put.characterEquip[target].chest,item.id);
  return relay ? g.setArt(put,item.id,relay) : put;
}

function checkOne(entry, seed) {
  const {player:p,item} = entry;
  const free = [...g.buildPlayerParty(p)].filter(u=>p.characterEquip?.[u.templateId]?.chest &&
    !g.unavailableEquipment(p,[u.templateId]).has(item.id) &&
    p.characterEquip[u.templateId].chest!==item.id &&
    g.canWearEquipment(item,g.getProgress(p,u.templateId).breakthroughTier));
  return free.map(u=>{
    const target = u.templateId;
    let original = p;
    const old = p.characterEquip[target].chest;
    const eligible = g.buildPlayerParty(p).filter(member=>p.characterEquip?.[member.templateId]?.chest &&
      skillAction(member.skill)==='hit').sort((a,b)=>b.atk-a.atk || a.slot-b.slot);
    const stacking = eligible.length >= 4 && eligible.slice(3).some(v=>v.templateId===target) &&
      g.knowsArt(p,'chain') && g.knowsArt(p,'relay');
    if (stacking) {
      for (const member of eligible) {
        const id = member.templateId;
        original = g.setArt(g.setArt(original,id,'chain'),p.characterEquip[id].chest,'relay');
      }
      assert.equal(g.artOn(original,old),'relay');
    }
    const swap = configuration(original,item,target);
    const keep = stacking ? configuration(original,item,target,'relay') : swap;
    const disabled = {...swap,inventory:swap.inventory.map(i=>i.id===item.id ? {...i,effectAffixId:undefined} : i)};
    const power = g.equipmentFitPreview(original,target,item.id).powerDelta;
    const battles = [];
    for (const dungeon of hard) {
      // 枚举反事实阵时仅清本图重试锁；真实获取、实际战斗与 UI 仍走原锁。
      const huntRetries = {...p.huntRetries};
      delete huntRetries[dungeon];
      const cases = { original, disabled, swap, keep };
      const pool = g.filterEncounterPool(p,g.getGearDungeon(dungeon).encounterPool);
      const indices = g.ENCOUNTERS.flatMap((e,i)=>pool.includes(e.formationOf ?? e.id) ? [i] : []);
      const current = g.huntOpening(p,dungeon,{scavenge:false}).retryIndex ??
        g.pickUnlockedEncounterIndex(p,dungeon,p.encounterIndex);
      for (const index of indices) {
        const opening = g.buildHuntReplay({...original,huntRetries},dungeon,index);
        checkBattle(original,dungeon,opening);
        const ends = Object.fromEntries(Object.entries(cases).map(([name,state])=>{
          const b = state===original ? opening : g.buildHuntReplay({...state,huntRetries},dungeon,index);
          checkSameEncounter(opening,b);
          assert.deepEqual(state.formation,original.formation);
          return [name,outcome(b,p.seed,target)];
        }));
        assert.equal(ends.disabled.procs,0);
        if (!ends.swap.procs) assert.deepEqual(ends.swap,ends.disabled,'没有触发时必须与同底材分支一致');
        battles.push({dungeon,encounter:opening.encounterId,index,current:index===current,...ends});
      }
    }
    return {seed,target,slot:u.slot,item:item.id,power,stacking,battles};
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const count=Number(process.argv[2] ?? 120);
  const offset=Number(process.argv.find(arg=>arg.startsWith('--offset='))?.slice(9) ?? 0);
  const output=process.argv.find(arg=>arg.startsWith('--output='))?.slice(9);
  assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(offset) && offset >= 0);
  const rows=[], journeys=[];
  for (let i=offset;i<offset+count;i++) {
    const seed=7+997*i, entry=shieldInterceptEntry(seed);
    if (!entry) continue;
    journeys.push({seed,history:entry.history, found:!!entry.item, usable:entry.item ?
      g.buildPlayerParty(entry.player).some(u=>g.canWearEquipment(entry.item,g.getProgress(entry.player,u.templateId).breakthroughTier)) : false});
    if (entry.item) rows.push(...checkOne(entry,seed));
  }
  const table=hard.flatMap(dungeon=>{
    const cases=rows.flatMap(r=>r.battles.filter(e=>e.dungeon===dungeon).map(e=>({...e,power:r.power,stacking:r.stacking})));
    return [['仅截盾规则','disabled','swap'],['实际换装','original','swap'],['重赋合雷','original','keep']].map(([label,a,b])=>{
      const group=cases.filter(e=>b!=='keep' || e.stacking);
      return {副本:dungeon,对照:label,场次:group.length,
        触发:group.filter(e=>e[b].procs).length,截盾总量:group.reduce((s,e)=>s+e[b].amount,0),
        翻盘:group.filter(e=>judge(e[a],e[b])==='flip').length,低面板翻盘:group.filter(e=>e.power<0 && judge(e[a],e[b])==='flip').length,
        反败:group.filter(e=>judge(e[a],e[b])==='reverse').length,
        更快:group.filter(e=>judge(e[a],e[b])==='faster').length,更慢:group.filter(e=>judge(e[a],e[b])==='slower').length};
    });
  });
  const tradeoffs = rows.filter(r=>r.power<0 && r.battles.some(e=>e.dungeon===hard[0]&&e.swap.procs&&judge(e.original,e.swap)==='flip') &&
    r.battles.some(e=>e.dungeon!==hard[0]&&judge(e.original,e.swap)==='reverse'));
  const headline={count,offset,entered:journeys.length,found:journeys.filter(j=>j.found).length,usable:journeys.filter(j=>j.usable).length,
    fights:journeys.flatMap(j=>j.history).length, teams:new Set(rows.map(r=>r.seed)).size, candidates:rows.length,
    lower:rows.filter(r=>r.power<0).length, tradeoffs:tradeoffs.map(({seed,target,slot,power})=>({seed,target,slot,power})),
    uiCandidates:rows.flatMap(({seed,target,power,battles})=>battles.filter(e=>e.current&&e.swap.procs&&judge(e.original,e.swap)==='flip')
      .map(({dungeon,encounter,swap})=>({seed,target,power,dungeon,encounter,swap:swap.turns}))).slice(0,10)};
  console.table(table);
  console.log(JSON.stringify(headline));
  if (output) writeFileSync(output,JSON.stringify({headline,table,journeys,rows},null,2)+'\n');
}
