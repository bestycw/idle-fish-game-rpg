import assert from 'node:assert/strict';
import { mock } from 'node:test';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkBattle, checkSameEncounter } from './lib/five-party.mjs';

const dungeons = ['gear_wall_hard', 'gear_arrow_lane', 'gear_oil_well', 'gear_shield_vault'];
const effects = {
  fx_shield_intercept: 'mob_stack_shield',
  fx_skill_heal_block: 'mob_mend',
};
const start = Date.UTC(2026,10,1,12);
const count = Number(process.argv[2] ?? 24);
const offset = Number(process.argv.find(v=>v.startsWith('--offset='))?.slice(9) ?? 0);
assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(offset) && offset >= 0);
const newWindow = () => ({ stamina:0, wins:0, losses:0, drops:0, equipped:new Set(), effective:0, reuses:0, maps:new Set() });
const worn = p => new Set(Object.keys(p.formation).flatMap(id=>Object.values(p.characterEquip?.[id] ?? {}).filter(Boolean)));
const benefit = (a,b) => b.status==='won' && (a.status!=='won' || b.turn<a.turn);

function opening(p, id, legacy, frozen) {
  const next = g.huntOpening(p,id,{scavenge:false});
  const mixed = frozen ? frozen.mixed : legacy && next.mixed?.version === 2 ? g.mixedHunt(p,id) : next.mixed;
  return g.createBattle(g.buildPlayerParty(p),p.seed+p.wins,
    next.retryIndex ?? g.pickUnlockedEncounterIndex(p,id,p.encounterIndex),{
      ...g.gearSquadOptions(id), pressure:g.gearDungeonBattlePressure(id), mixed,
      encounterModifierIds:frozen?.encounterModifierIds ?? next.retryModifiers,rollEncounterModifiers:true,
    });
}

function trial(p, id, legacy, original, unmodified, acquired) {
  const current = worn(p);
  const viable = p.inventory.filter(i => !current.has(i.id) && acquired.has(i.id) && g.namedGearFor(i) &&
    g.namedGearFor(i).dungeonId !== id && original.enemy.units.some(u=>u.skill.id === effects[i.effectAffixId]));
  if (!viable.length) return;
  const slots = g.buildPlayerParty(p);
  const test = state => {
    const replay = opening(state,id,legacy,original);
    checkSameEncounter(original,replay);
    g.prepareHuntTraits(state,replay,id);
    return g.runAutoBattle(replay,p.seed);
  };
  for (const effect of Object.keys(effects)) {
    // 每次至多两件：同类只看最新的招牌，优先相应列或高攻击的技能输出。
    const item = viable.findLast(i=>i.effectAffixId===effect);
    if (!item) continue;
    const users = slots.filter(u=>g.canWearEquipment(item,g.getProgress(p,u.templateId).breakthroughTier) &&
      p.characterEquip[u.templateId]?.[item.slot]);
    const target = (effect === 'fx_shield_intercept'
      ? users.filter(u=>original.enemy.units.some(v=>v.skill.id===effects[effect] && g.colOf(u.slot)===g.colOf(v.slot)))
      : users.filter(u=>u.skill.tags.includes('damage')))
      .sort((a,b)=>b.atk-a.atk || a.slot-b.slot)[0]?.templateId;
    if (!target || g.unavailableEquipment(p,[target]).has(item.id)) continue;
    const state = g.equipItem(p,item.id,target);
    if (state === p) continue;
    const end = test(state);
    if (!benefit(unmodified,end)) continue;
    const enemies = new Set(end.enemy.units.map(u=>u.uid));
    const proc = effect === 'fx_shield_intercept'
      ? end.events.some(e=>e.code==='shield_gain' && e.payload.source===effect)
      : end.events.some(e=>e.code==='heal_denied' && enemies.has(e.payload.actorUid));
    if (!proc) continue;
    const off = {...state,inventory:state.inventory.map(i=>i.id===item.id ? {...i,effectAffixId:undefined} : i)};
    if (benefit(test(off),end)) return {state,item,target,end,previous:p.characterEquip[target][item.slot]};
  }
}

function simulate(entry, legacy) {
  let p = g.clearBattleSession(structuredClone(entry));
  const periods = [newWindow(),newWindow(),newWindow()];
  const acquired = new Map(), kept = new Set();
  for (let day=1; day<=30; day++) {
    const now = start+day*86_400_000;
    mock.timers.setTime(now);
    p=g.syncStamina(p,now);
    const window = periods[day<=7 ? 0 : day>=24 ? 2 : 1];
    for (const d of dungeons) {
      const cost=g.staminaCostForDungeon(d);
      assert.ok(p.stamina >= cost);
      const original = opening(p,d,legacy);
      checkBattle(p,d,original);
      const prepared = structuredClone(original);
      g.prepareHuntTraits(p,prepared,d);
      const before = g.runAutoBattle(prepared,p.seed);
      const choice = trial(p,d,legacy,original,before,acquired);
      const state=choice?.state ?? p;
      const key=`continuity-${day}-${d}`;
      const begun=g.startBattleSession(state,choice ? opening(state,d,legacy,original) : original,{
        id:key,source:'dungeon',dungeonId:d,returnTo:'trials',
      });
      assert.ok(begun.ok,begun.message);
      const session=begun.state.battleSession;
      assert.equal(p.stamina-begun.state.stamina,cost);
      const end=g.runAutoBattle(session.battle,session.seed);
      assert.deepEqual(g.readBagTrialBattle(end),g.readBagTrialBattle(choice?.end ?? before));
      const done=g.settleBattleSession(begun.state,end,key);
      assert.ok(done.applied);
      window.stamina+=cost;
      window.wins+=Number(end.status==='won');
      window.losses+=Number(end.status==='lost');
      p=g.clearBattleSession(done.state);
      if (choice) {
        window.effective++;
        window.maps.add(d);
        if (day > acquired.get(choice.item.id)) window.reuses++;
        kept.add(choice.item.id);
        window.equipped.add(choice.item.id);
        p=g.equipItem(p,choice.previous,choice.target);
        assert.equal(p.characterEquip[choice.target][choice.item.slot],choice.previous);
      }
      const {equipment,bonusEquipment}=done.state.battleSession.settlement;
      const dropIds=new Set([equipment,...bonusEquipment].filter(Boolean).map(i=>i.id));
      for (const id of dropIds) acquired.set(id,day);
      window.drops+=dropIds.size;
      if (dropIds.size) {
        for (const id of Object.keys(p.formation)) p=g.autoEquipBest(p,id,dropIds).state;
        for (const id of worn(p)) if (dropIds.has(id)) window.equipped.add(id);
      }
    }
    for (const id of Object.keys(p.formation)) {
      const res=p.roster[id].cultivationNodes >= g.CULTIVATION_NODES_PER_TIER ? g.tryBreakthrough(p,id) : g.tryCultivateNode(p,id);
      if (res.ok) p=res.state;
    }
    if ([7,23,30].includes(day)) p=g.loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(p)),save:()=>{},clear:()=>{}});
  }
  return {periods,kept:kept.size,bag:p.inventory.length};
}

mock.timers.enable({apis:['Date'],now:start});
const rows=[];
try {
  for (let i=offset; i<offset+count; i++) {
    mock.timers.setTime(start);
    const entry=regionalGrowthJourney(7+997*i).fullPartyEntries[3];
    if (!entry) continue;
    const old=simulate(entry,true), next=simulate(entry,false);
    for (let k=0;k<3;k++) assert.equal(old.periods[k].stamina,next.periods[k].stamina);
    rows.push({old,next});
  }
} finally { mock.timers.reset(); }
assert.ok(rows.length);
const add = (values, fn) => values.reduce((n,v)=>n+fn(v),0);
function summarize(key) {
  const runs=rows.map(r=>r[key]);
  const windows=[0,2].map(i=>{
    const group=runs.map(r=>r.periods[i]);
    const stamina=add(group,r=>r.stamina);
    const maps=[...new Set(group.flatMap(r=>[...r.maps]))];
    return {stamina,wins:add(group,r=>r.wins),losses:add(group,r=>r.losses),drops:add(group,r=>r.drops),
      equippedPer100:+(100*add(group,r=>r.equipped.size)/stamina).toFixed(2),
      effective:add(group,r=>r.effective),reuses:add(group,r=>r.reuses),maps,
      teamsWithSecondMap:group.filter(r=>r.maps.size>=2).length};
  });
  return {week1:windows[0],week4:windows[1],reusedBagPieces:add(runs,r=>r.kept),meanBag:+(add(runs,r=>r.bag)/runs.length).toFixed(1)};
}
console.log(JSON.stringify({count,offset,teams:rows.length,old:summarize('old'),next:summarize('next')},null,2));
