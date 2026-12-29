import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { skillAction } from '../packages/game-core/dist/combat/skillAction.js';
import { checkParty, roleFormation } from './lib/five-party.mjs';

const dungeon = g.TWIN.source;
const cost = g.staminaCostForDungeon(dungeon);

// 只使用真实领悟。两个人物分别带借影/殉影，确保还阳使用的是已穿戴武器。
function prepareLessons(p, desired) {
  if (!p.twin?.disciple) {
    const first = ['borrow','raise','lastShot'].find(key=>g.knowsArt(p,key));
    if (!first) return p;
    p = g.teach(p,first);
  }
  if (desired<3 || p.twin.disciple.skills.length===3) return p;
  const party = g.buildPlayerParty(p).filter(u=>skillAction(u.skill)==='hit')
    .sort((a,b)=>b.atk-a.atk || a.slot-b.slot);
  const needs = p.twin.disciple.skills;
  if (party[0] && g.knowsArt(p,'borrow')) p = g.setArt(p,party[0].templateId,'borrow');
  if (party[1] && !needs.includes('lastShot') && g.knowsArt(p,'lastShot')) p = g.setArt(p,party[1].templateId,'lastShot');
  if (!needs.includes('raise') && g.knowsArt(p,'raise')) {
    const carrier = party.find(u=>p.characterEquip?.[u.templateId]?.weapon);
    if (carrier) p = g.setArt(p,p.characterEquip[carrier.templateId].weapon,'raise');
  }
  return p;
}

export function discipleNaturalRoute(initial, desired, budget, onFight, witnessOnly = false) {
  let p = initial, turnToPrep = false;
  const fights = [];
  for (let i=0; i<budget/cost; i++) {
    const waited = g.getStaminaView(p).current < cost;
    if (waited) p = {...g.syncStamina(p,p.staminaUpdatedAt+8*3600000),staminaUpdatedAt:Date.now()};
    if (turnToPrep) p = {...p,formation:roleFormation(p)};
    if (desired) p = prepareLessons(p,desired);
    const index = g.pickUnlockedEncounterIndex(p,dungeon,p.encounterIndex);
    const challenge = !!desired && p.twin?.disciple?.skills.length===desired;
    // 养首领和普通猎装分别走正式入口：挑战不使用玩家此前冻结的混编敌阵。
    const opening = challenge ? g.createBattle(g.buildPlayerParty(p),p.seed+p.wins,index,{
      ...g.gearSquadOptions(dungeon),pressure:g.gearDungeonBattlePressure(dungeon),rollEncounterModifiers:true,
    }) : g.buildBagTrialOpening(p,dungeon,index);
    checkParty(p,dungeon);
    const started = g.startBattleSession(p,opening,{id:`disciple-natural-${p.seed}-${desired}-${i}`,source:'dungeon',
      dungeonId:dungeon,returnTo:'trials',challenge:challenge||undefined});
    assert.ok(started.ok,started.message);
    const session = started.state.battleSession;
    assert.equal(session.staminaSpent,cost);
    const end = g.runAutoBattle(session.battle,session.seed);
    const settled = g.settleBattleSession(started.state,end,session.id);
    assert.ok(settled.applied);
    assert.equal(g.settleBattleSession(settled.state,end,session.id).applied,false);
    onFight?.({ player:p, session, end, settled:settled.state, spent:(i+1)*cost });
    const chest = settled.state.battleSession.settlement.equipment?.inheritance;
    let post = settled.state;
    // 仅供原型报告：成功演示的胜局立刻教会。仍由正式 observe 校验已学招式和实际事件。
    // 只替换训练进度，不动正式结算出的资源、战果或掉落。
    const disciple = p.twin?.disciple;
    if (witnessOnly && !challenge && end.status==='won' && disciple && disciple.skills.length<g.MAX_LESSONS) {
      const sample = g.observe({...post,twin:{...post.twin,disciple:{...disciple,wins:5}}},end);
      if (sample.twin.disciple.skills.length>disciple.skills.length) post = sample;
    }
    const result = g.equipHuntBatch(post);
    const receipt = settled.state.battleSession.settlement;
    const keep = [receipt.equipment,...receipt.bonusEquipment].filter(item=>item &&
      Object.values(result.state.characterEquip).some(gear=>Object.values(gear).includes(item.id))).length;
    const next = g.clearBattleSession(result.state);
    const won = end.status==='won';
    if (challenge) assert.equal(!!next.twin.disciple,!won);
    if (challenge && !won) assert.deepEqual(next.twin.disciple,session.master);
    fights.push({cost,waited,won,turns:end.turn,challenge,chosenGear:keep,chest,
      knows:g.lessons.filter(key=>g.knowsArt(next,key)),lessons:next.twin?.disciple?.skills,
      presented:next.twin?.disciple?.observed,timeout:g.readBagTrialBattle(end).timeout});
    turnToPrep = !won;
    p = next;
  }
  assert.equal(fights.reduce((s,f)=>s+f.cost,0),budget);
  return fights;
}

function main() {
  const [countArg, budgetArg] = process.argv.slice(2).filter(x=>!x.startsWith('--'));
  const count = Number(countArg ?? 120), budget = Number(budgetArg ?? 200);
  const offset = Number(process.argv.find(x=>x.startsWith('--offset='))?.slice(9) ?? 0);
  const dest = process.argv.find(x=>x.startsWith('--output='))?.slice(9);
  assert.ok(Number.isSafeInteger(count) && count>0 && Number.isSafeInteger(offset) && offset>=0 &&
    Number.isSafeInteger(budget) && budget>=cost && budget%cost===0);
  const rows = [];
  for (let i=offset; i<offset+count; i++) {
    const seed = 7+997*i;
    const {fullPartyEntries} = regionalGrowthJourney(seed);
    const p = fullPartyEntries[3];
    if (!p) continue;
    rows.push({seed,initialKnowledge:g.lessons.filter(key=>g.knowsArt(p,key)),
      routes:[0,1,3].map(desired=>({desired,fights:discipleNaturalRoute(p,desired,budget)}))});
  }

  const summary = [0,1,3].map(target=>{
    const routes = rows.map(r=>r.routes.find(x=>x.desired===target).fights);
    const fights = routes.flat();
    const reached = routes.map(r=>r.findIndex(f=>f.challenge)).filter(i=>i>=0).map(i=>(i+1)*cost);
    const chosen = fights.reduce((s,f)=>s+f.chosenGear,0);
    return {路线:target,队数:rows.length,体力:rows.length*budget,胜:fights.filter(f=>f.won).length,
      超时:fights.filter(f=>f.timeout).length,回体等待:fights.filter(f=>f.waited).length,
      打到首领的队:reached.length,首次挑战体力范围:reached.length ? [Math.min(...reached),Math.max(...reached)] : [],
      首领战:fights.filter(f=>f.challenge).length,首领胜:fights.filter(f=>f.challenge&&f.won).length,
      传承件:fights.filter(f=>f.chest).length,配装选中件:chosen,每百体力入选:+(100*chosen/(rows.length*budget)).toFixed(2)};
  });
  console.log(JSON.stringify({count,offset,budget,teams:rows.length,summary},null,2));
  if (dest) writeFileSync(dest,JSON.stringify({count,offset,budget,summary,rows},null,2)+'\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
