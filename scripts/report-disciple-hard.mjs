import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkParty, checkBattle } from './lib/five-party.mjs';
import { discipleNaturalRoute } from './report-disciple-natural.mjs';

const normal = g.TWIN.source;
const hard = 'gear_wall_hard';
const other = ['gear_arrow_hard','gear_raider_hard'];
const args = process.argv.slice(2);
const count = Number(args.find(arg=>!arg.startsWith('--')) ?? 120);
const offset = Number(args.find(arg=>arg.startsWith('--offset='))?.slice(9) ?? 0);
const budget = Number(args.find(arg=>arg.startsWith('--budget='))?.slice(9) ?? 200);
const dest = args.find(arg=>arg.startsWith('--output='))?.slice(9);
const witnessOnly = args.includes('--witness-only');
assert.ok(Number.isSafeInteger(count) && count>0 && Number.isSafeInteger(offset) && offset>=0 &&
  Number.isSafeInteger(budget) && budget>=200 && budget%g.staminaCostForDungeon(normal)===0);
assert.ok(other.every(id=>g.getGearDungeon(id)));
const cost = g.staminaCostForDungeon(hard);
const sum = (rows, metric) => rows.reduce((n,row)=>n+metric(row),0);
const record = battle => ({...g.readBagTrialBattle(battle),
  backlash:sum(battle.events.filter(e=>e.payload.source==='shadowBacklash'),e=>Number(e.payload.amount) || 0),
  revived:battle.events.filter(e=>e.payload.art==='raise' &&
    battle.enemy.units.some(u=>u.uid===e.payload.actorUid)).length,
  shots:battle.events.filter(e=>e.payload.source==='lastShot' &&
    battle.enemy.units.some(u=>u.uid===e.payload.actorUid)).length,
  firstDown:g.summarizeBattle(battle).firstDown?.name});

function opening(player,id,index,master) {
  const {encounterPool} = g.getGearDungeon(id);
  const battle = g.createBattle(g.buildPlayerParty(player),player.seed+player.wins,index,{
    ...g.gearSquadOptions(id),pressure:g.gearDungeonBattlePressure(id),rollEncounterModifiers:true,
  });
  assert.ok(g.gearHasEncounter(encounterPool,battle.encounterId));
  checkBattle(player,id,battle);
  g.prepareTwin(player,battle);
  g.prepareShadows(player,battle,false,master);
  return battle;
}

function compareEnemies(a,b) {
  const original = battle=>battle.enemy.units.filter(u=>!u.shadeOf).map(({slot,atk,maxHp,def,res,skill})=>
    ({slot,atk,maxHp,def,res,skill}));
  assert.deepEqual(original(a),original(b),'不同站位不可重新抽敌阵');
  assert.equal(a.encounterId,b.encounterId);
  assert.deepEqual(a.encounterModifierIds,b.encounterModifierIds);
}

// 空列才会噬影。优先挪没有带分身的后排/中排，当作压场，
// 保持主角和前排不动；只看预览，不拿模拟胜负挑阵位。
function spread(player) {
  if (!g.discipleExposure(player)?.count) return;
  const occupied = new Set(Object.values(player.formation));
  const used = new Set([...occupied].map(g.colOf));
  const candidates = Object.entries(player.formation)
    .filter(([id,slot])=>id!=='hero' && slot>3 && !['borrow','lastShot'].includes(g.artOn(player,id)))
    .sort(([,a],[,b])=>a-b);
  for (const [id,slot] of candidates) {
    if (Object.values(player.formation).filter(s=>g.colOf(s)===g.colOf(slot)).length < 2) continue;
    for (const target of [Math.floor((slot-1)/3)*3+1,Math.floor((slot-1)/3)*3+2,Math.floor((slot-1)/3)*3+3]) {
      if (used.has(g.colOf(target)) || occupied.has(target)) continue;
      const moved = g.placeUnit(player,id,target);
      if (g.discipleExposure(moved)?.count === 0) return {player:moved,id,from:slot,to:target};
    }
  }
}

function reward(player,id,end,master) {
  if (end.status!=='won') return;
  const legacy = master && g.rollLegacy(master,player.seed,player.wins);
  return g.grantDungeonReward(player,id,false,false,legacy,undefined,end);
}

function testLegacy(earned,id) {
  const item = earned?.loot;
  if (!item?.inheritance) return;
  const clean = g.clearBattleSession(earned.state);
  const tests = [];
  for (const target of [hard,...other]) {
    if (!g.isContentUnlocked(clean,'dungeon',target)) continue;
    const index = g.pickUnlockedEncounterIndex(clean,target,clean.encounterIndex);
    const original = g.buildHuntReplay(clean,target,index);
    const baseline = g.readBagTrialBattle(g.runAutoBattle(original,clean.seed));
    for (const member of Object.keys(clean.formation)) {
      const equipped = g.equipItem(clean,item.id,member);
      if (equipped.characterEquip?.[member]?.chest!==item.id) continue;
      const without = {...equipped,inventory:equipped.inventory.map(i=>i.id===item.id ? {...i,inheritance:undefined} : i)};
      assert.deepEqual(equipped.formation,clean.formation);
      const run = p=> {
        const b = g.buildHuntReplay(p,target,index);
        compareEnemies(original,b);
        return g.runAutoBattle(b,p.seed);
      };
      const on = run(equipped), off = run(without);
      const wear = on.player.units.find(u=>u.templateId===member && !u.shadeOf);
      const triggers = on.events.filter(e=>e.payload.actorUid===wear.uid &&
        (e.payload.source===item.inheritance || e.payload.art===item.inheritance ||
          Array.isArray(e.payload.sources) && e.payload.sources.includes(item.inheritance))).length;
      const withRule = g.readBagTrialBattle(on), bottom = g.readBagTrialBattle(off);
      tests.push({target,member,triggers,baseline,withRule,bottom,
        useful:triggers>0 && g.compareRuleTrial(bottom,withRule).favorable && g.compareRuleTrial(baseline,withRule).favorable});
    }
  }
  return {key:item.inheritance,id,tests};
}

function examine({player,session,end,spent,settled}) {
  const master = session.master;
  assert.equal(master.skills.length,3);
  checkParty(player,hard);
  const index = g.pickUnlockedEncounterIndex(player,hard,player.encounterIndex);
  const plain = opening(player,hard,index);
  const copied = opening(player,hard,index,master);
  compareEnemies(plain,copied);
  const run = (battle)=>g.runAutoBattle(battle,player.seed);
  const base = run(plain), original = run(copied);
  const spreadOut = spread(player);
  const alternate = spreadOut && run(opening(spreadOut.player,hard,index,master));
  const chosen = alternate ?? original;
  const hardReward = reward(spreadOut?.player ?? player,hard,chosen,master);
  const standardReward = reward(player,hard,base);
  const ordinaryLoot = settled.battleSession.settlement.equipment?.inheritance;
  const normalLegacy = testLegacy({state:settled,loot:settled.battleSession.settlement.equipment},normal);
  return {spentBefore:spent-session.staminaSpent,ordinary:record(end),ordinaryLoot,
    standard:record(base),standardItems:standardReward ? Number(!!standardReward.loot)+standardReward.bonusLoot.length : 0,
    hard:record(original),hardItems:hardReward ? Number(!!hardReward.loot)+hardReward.bonusLoot.length : 0,
    spread:spreadOut && {id:spreadOut.id,from:spreadOut.from,to:spreadOut.to,after:record(alternate)},
    normalLegacy,hardLegacy:testLegacy(hardReward,hard)};
}

const rows = [];
const preparation = {缺领悟:0,已懂三招但未养成:0,已成可开打:0};
let teams=0, trained=0;
// 预留困难开战比普通多的 1 体力：200 预算只能在消耗 180 或更少后打困难，
// 普通路线可在消耗 190 后再开一次；不把越预算的对照计入等资源结论。
for (let i=offset;i<offset+count;i++) {
  const seed = 7+997*i;
  const {fullPartyEntries} = regionalGrowthJourney(seed);
  const p=fullPartyEntries[3];
  if (!p || !g.isContentUnlocked(p,'dungeon',hard)) continue;
  teams++;
  let first = true;
  const route = discipleNaturalRoute(p,3,budget,fight=>{
    if (!first || fight.session.master?.skills.length!==3) return;
    first = false;
    trained++;
    const details = examine(fight);
    rows.push({seed,...details});
  }, witnessOnly);
  const trainingCost=g.staminaCostForDungeon(normal);
  const lastWindow=route[Math.floor((budget-cost)/trainingCost)-1];
  if (lastWindow?.knows.length !== 3) preparation.缺领悟++;
  else if (rows.at(-1)?.seed === seed && rows.at(-1).spentBefore+cost<=budget) preparation.已成可开打++;
  else preparation.已懂三招但未养成++;
}

function summarize(group) {
  const legacies = key => group.flatMap(row=>row[key] ?? []);
  const useful = entries=>entries.filter(entry=>entry.tests.some(test=>test.useful));
  return {
    样本:group.length,困难首战体力:group.length ? [Math.min(...group.map(r=>r.spentBefore+cost)),
      group.map(r=>r.spentBefore+cost).sort((a,b)=>a-b)[Math.floor(group.length/2)],Math.max(...group.map(r=>r.spentBefore+cost))] : [],
    普通首领胜:sum(group,r=>Number(r.ordinary.won)),困难原阵胜:sum(group,r=>Number(r.standard.won)),
    困难养敌胜:sum(group,r=>Number(r.hard.won)),其中超时:sum(group,r=>Number(r.hard.timeout)),
    原阵赢而养敌败:group.filter(r=>r.standard.won&&!r.hard.won).length,
    原站位噬影:group.filter(r=>r.hard.backlash>0).length,能仅换一人站位:group.filter(r=>r.spread).length,
    换位翻盘:group.filter(r=>!r.hard.won&&r.spread?.after.won).length,
    换位反败:group.filter(r=>r.hard.won&&r.spread&&!r.spread.after.won).length,
    换位减少噬影:group.filter(r=>r.spread&&r.spread.after.backlash<r.hard.backlash).length,
    普通传承:legacies('normalLegacy').length,困难传承:legacies('hardLegacy').length,
    普通三招独有:legacies('normalLegacy').filter(l=>l.key==='volley').length,
    困难三招独有:legacies('hardLegacy').filter(l=>l.key==='volley').length,
    普通可穿:legacies('normalLegacy').filter(l=>l.tests.length>0).length,
    困难可穿:legacies('hardLegacy').filter(l=>l.tests.length>0).length,
    普通规则有效:useful(legacies('normalLegacy')).length,困难规则有效:useful(legacies('hardLegacy')).length,
    三招独有规则有效:useful(legacies('hardLegacy').filter(l=>l.key==='volley')).length,
    同费困难原阵掉落:sum(group,r=>r.standardItems),同费困难养敌掉落:sum(group,r=>r.hardItems),
  };
}

const affordable = rows.filter(r=>r.spentBefore+cost<=budget);
assert.equal(preparation.已成可开打,affordable.length);
const result = {count,offset,budget,witnessOnly,teams,trained,preparation,summary:summarize(rows),
  withinBudget:summarize(affordable),rows};
console.log(JSON.stringify({...result,rows:undefined},null,2));
if (dest) writeFileSync(dest,JSON.stringify(result,null,2)+'\n');
