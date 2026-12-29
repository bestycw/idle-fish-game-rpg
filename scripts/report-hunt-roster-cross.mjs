import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkBattle, checkSameEncounter } from './lib/five-party.mjs';

const routes = [
  {source:'gear_shield_vault', effect:'fx_shield_intercept', target:'gear_wall_hard', alternative:'gear_oil_well'},
  {source:'gear_oil_well', effect:'fx_skill_heal_block', target:'gear_wall_hard', alternative:'gear_arrow_lane'},
];
const count = Number(process.argv[2] ?? 120);
const offset = Number(process.argv.find(arg => arg.startsWith('--offset='))?.slice(9) ?? 0);
assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(offset) && offset >= 0);
const serial = (id, seq) => `roster-cross-${id}-${seq}`;
const index = (p, id) => g.pickUnlockedEncounterIndex(p, id, p.encounterIndex);

function play(player, id, seq) {
  let p = g.clearBattleSession(player);
  if (p.stamina < g.staminaCostForDungeon(id)) {
    p = {...g.syncStamina(p, p.staminaUpdatedAt + 8 * 3600000), staminaUpdatedAt:Date.now()};
  }
  const idOfRun = serial(id, seq);
  const opening = g.buildBagTrialOpening(p, id, index(p,id));
  assert.ok(opening);
  const begin = g.startBattleSession(p, opening, {id:idOfRun,source:'dungeon',dungeonId:id,returnTo:'trials'});
  assert.ok(begin.ok, begin.message);
  const session = begin.state.battleSession;
  assert.equal(session.staminaSpent, g.staminaCostForDungeon(id));
  checkBattle(p, id, session.battle);
  const end = g.runAutoBattle(session.battle, session.seed);
  const settled = g.settleBattleSession(begin.state, end, idOfRun);
  assert.ok(settled.applied);
  return {end, p:settled.state, loot:settled.state.inventory.slice(p.inventory.length)};
}

const benefit = (a,b) => b.won && (!a.won || b.turns < a.turns);
const evaluate = g.readBagTrialBattle;
function compare(p, id, item, target, base) {
  const fitted = g.equipItem(p,item.id,target);
  assert.equal(fitted.characterEquip[target][item.slot],item.id);
  assert.deepEqual(fitted.formation,p.formation);
  const inert = {...fitted,inventory:fitted.inventory.map(i => i.id===item.id ? {...i,effectAffixId:undefined} : i)};
  const build = state => g.buildHuntReplay(state,id,index(p,id));
  const inertOpening = build(inert), fitOpening = build(fitted);
  checkSameEncounter(base,inertOpening);
  checkSameEncounter(base,fitOpening);
  const off = evaluate(g.runAutoBattle(inertOpening,p.seed));
  const end = g.runAutoBattle(fitOpening,p.seed);
  const on = evaluate(end);
  const procs = g.summarizeBattle(end).equipmentProcs.filter(proc => proc.effectId === item.effectAffixId).length;
  const enemy = new Set(end.enemy.units.map(u => u.uid));
  const denied = end.events.filter(e => e.code === 'heal_denied' && enemy.has(e.payload.actorUid)).length;
  return {on,off,procs,denied};
}

function doRoute(entry, route, stats, seed) {
  let p = entry;
  stats.entered++;
  let item;
  // 只认本次正常战斗实掉的招牌，不用挖过的存档库存冒充新出货。
  for (let i = 0; i < 5 && !item; i++) {
    const fight = play(p,route.source,i);
    stats.sourceFights++;
    p = g.clearBattleSession(fight.p);
    item = fight.loot.find(i => i.effectAffixId === route.effect && g.namedGearFor(i));
    if (fight.end.status !== 'won') break;
  }
  if (!item) return;
  stats.found++;
  const owners = g.buildPlayerParty(p).filter(unit => g.canWearEquipment(item,g.getProgress(p,unit.templateId).breakthroughTier));
  if (!owners.length) return;
  stats.wearable++;
  let anyGain = false;
  for (let visit = 0; visit < 5; visit++) {
    const dungeon = route.target;
    const base = g.buildHuntReplay(p,dungeon,index(p,dungeon));
    assert.ok(base);
    checkBattle(p,dungeon,base);
    const before = evaluate(g.runAutoBattle(base,p.seed));
    stats.targetFights++;
    const relevant = base.enemy.units.filter(u => u.skill.id === (route.effect === 'fx_shield_intercept' ? 'mob_stack_shield' : 'mob_mend'));
    if (relevant.length) {
      stats.relevant++;
      for (const {templateId:target} of owners) {
        const {on,off,procs,denied} = compare(p,dungeon,item,target,base);
        stats.comparisons++;
        stats.triggered += Number(procs > 0);
        if (!procs || route.effect === 'fx_skill_heal_block' && !denied ||
            !benefit(before,on) || !benefit(off,on)) continue;
        stats.positive++;
        anyGain = true;
        const negative = g.buildHuntReplay(p,route.alternative,index(p,route.alternative));
        assert.ok(negative);
        const negativeBase = evaluate(g.runAutoBattle(negative,p.seed));
        const other = compare(p,route.alternative,item,target,negative);
        if (benefit(negativeBase,other.on) || benefit(other.off,other.on)) continue;
        stats.tradeoffs++;
        if (stats.examples.length >= 4 && stats.examples.some(example => example.reposition)) continue;
        const focus = relevant[0].slot;
        const movers = g.buildPlayerParty(p).filter(u => !u.shadeOf && u.slot !== focus);
        const reposition = movers.find(u => {
          const shifted = g.placeUnit(p,u.templateId,focus);
          const test = g.buildHuntReplay(shifted,dungeon,index(p,dungeon));
          checkSameEncounter(base,test);
          return benefit(before,evaluate(g.runAutoBattle(test,p.seed)));
        });
        const example = {seed, visit, battleSeed:p.seed, tactic:base.mixed?.tactic, target, item:item.id, before, off, on, procs, denied,
          alternative:{before:negativeBase,after:other.on}, reposition:reposition?.templateId, focus};
        if (stats.examples.length < 4) stats.examples.push(example);
        else if (reposition) stats.examples[3] = example;
      }
    }
    if (visit === 4) break;
    // 后续编队只能在实战胜利结算后推进，战败不能跳过。
    const fight = play(p,dungeon,visit);
    assert.deepEqual(evaluate(fight.end),before);
    if (!before.won) break;
    p = g.clearBattleSession(fight.p);
  }
  stats.gainTeams += Number(anyGain);
}

const stats = routes.map(route => ({...route, entered:0, sourceFights:0, found:0, wearable:0, targetFights:0,
  relevant:0, comparisons:0, triggered:0, positive:0, gainTeams:0, tradeoffs:0, examples:[]}));
for (let ordinal = offset; ordinal < count + offset; ordinal++) {
  const seed = 7+997*ordinal;
  const p = regionalGrowthJourney(seed).fullPartyEntries[3];
  if (!p) continue;
  routes.forEach((route,i) => doRoute(p,route,stats[i],seed));
}
console.log(JSON.stringify({count,offset,routes:stats},null,2));
if (process.argv.includes('--check')) {
  for (const row of stats) assert.ok(row.examples.some(example => example.reposition), `未找到跨图取舍与换位证据：${row.effect}`);
}
