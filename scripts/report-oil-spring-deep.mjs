import assert from 'node:assert/strict';
import { mock } from 'node:test';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkBattle, checkSameEncounter } from './lib/five-party.mjs';

const deep='gear_oil_furnace', mutation='oil_spring_deep', vault='gear_shield_vault', wall='gear_wall_hard';
const epoch=Date.UTC(2026,10,1,12);
const count=Number(process.argv[2] ?? 16);
assert.ok(Number.isSafeInteger(count) && count>0);
const open=(p,d,m)=>g.buildBagTrialOpening(p,d,g.pickUnlockedEncounterIndex(p,d,p.encounterIndex),m);
const name=i=>g.namedGearFor(i)?.id;
const wins=(a,b)=>b.status==='won' && (a.status!=='won' || a.turn-b.turn>=2);
function replay(p,d,m) {
  const battle=open(p,d,m);
  checkBattle(p,d,battle);
  g.prepareHuntTraits(p,battle,d,false,undefined,false,m);
  return {battle,end:g.runAutoBattle(battle,p.seed)};
}
function play(p,d,battle,m,expected,source='dungeon') {
  const id=`deep-audit-${p.wins}-${d}`;
  const s=g.startBattleSession(p,battle,{id,source,dungeonId:d,returnTo:'trials',huntMutation:m});
  assert.ok(s.ok,s.message);
  const session=s.state.battleSession, end=g.runAutoBattle(session.battle,session.seed);
  if (expected) assert.deepEqual(g.readBagTrialBattle(end),g.readBagTrialBattle(expected));
  const r=g.settleBattleSession(s.state,end,id);
  assert.ok(r.applied);
  const {equipment,bonusEquipment}=r.state.battleSession.settlement;
  return {p:g.clearBattleSession(r.state),end,drops:[equipment,...bonusEquipment].filter(Boolean),cost:session.staminaSpent};
}
function equip(p,drops) {
  const ids=new Set(drops.map(i=>i.id));
  for(const id of Object.keys(p.formation)) p=g.autoEquipBest(p,id,ids).state;
  return p;
}
function grow(p) {
  for(const id of Object.keys(p.formation)) {
    const r=p.roster[id].cultivationNodes>=g.CULTIVATION_NODES_PER_TIER ? g.tryBreakthrough(p,id) : g.tryCultivateNode(p,id);
    if(r.ok) p=r.state;
  }
  return p;
}
function clock(p,day) {
  mock.timers.setTime(epoch+day*86_400_000);
  return g.syncStamina(p,Date.now());
}
const reload=p=>g.loadOrCreatePlayer({load:()=>JSON.parse(JSON.stringify(p)),save:()=>{},clear:()=>{}});
function pickGear(p,d,m,base,earned) {
  const lead=m && g.mutationTarget(base.battle,m);
  const paths=d===deep ? ['shield_erode','cinder_lock'] : ['shield_intercept','spring_relay'];
  let best;
  for(const key of paths) {
    const item=p.inventory.findLast(i=>name(i)===key && earned.has(i.id) && earned.get(i.id)!==d);
    if(!item) continue;
    for(const target of Object.keys(p.formation)) {
      const prev=p.characterEquip[target]?.[item.slot];
      if(!prev || prev===item.id || g.unavailableEquipment(p,[target]).has(item.id)) continue;
      const state=g.equipItem(p,item.id,target);
      if(state===p || state.characterEquip[target]?.[item.slot]!==item.id) continue;
      const {battle,end}=replay(state,d,m);
      checkSameEncounter(base.battle,battle);
      if(!wins(base.end,end) || best && end.turn>=best.end.turn) continue;
      const actor=end.player.units.find(u=>u.templateId===target && !u.shadeOf);
      const procs=end.events.filter(e=>e.code==='equipment_proc' && e.payload.actorUid===actor?.uid &&
        e.payload.effectId===item.effectAffixId);
      if(!procs.length) continue;
      if (lead && key==='shield_erode' && !procs.some(e=>e.payload.targetUid===lead.uid &&
          end.events.some(s=>s.code==='shield_gain' && s.payload.source==='spring' && s.payload.actorUid===lead.uid && s.turn<=e.turn))) continue;
      if (key==='cinder_lock' && !end.events.some(e=>e.code==='heal_denied' && end.enemy.units.some(u=>u.uid===e.payload.actorUid))) continue;
      const off=replay({...state,inventory:state.inventory.map(i=>i.id===item.id?{...i,effectAffixId:undefined}:i)},d,m).end;
      if(wins(off,end)) best={state,end,prev,target,key,off};
    }
  }
  return best;
}
function late(anchor,marks,mode,totals,seed) {
  let p=anchor, earned=new Map(marks);
  const maps=new Set();
  for(let day=24;day<=30;day++) {
    p=clock(p,day);
    for(const d of [deep,wall,vault]) {
      const m=d===deep?mode:undefined;
      const base=replay(p,d,m);
      const gear=d!==vault && pickGear(p,d,m,base,earned);
      const lead=m && g.mutationTarget(base.battle,m);
      let move;
      if(lead) for(const u of base.battle.player.units) {
        if(u.shadeOf || u.weaponSpiritOf || u.slot===lead.slot || !u.isHero && !u.skill.tags.includes('damage')) continue;
        const state=g.placeUnit(p,u.templateId,lead.slot);
        if(state===p) continue;
        const test=replay(state,d,m);
        checkSameEncounter(base.battle,test.battle);
        if(wins(base.end,test.end) && (!move || test.end.turn<move.end.turn)) move={state,end:test.end};
      }
      const choice=gear || (base.end.status!=='won' ? move : undefined);
      const form=p.formation;
      const chosen=choice?.state ?? p;
      const real=play(chosen,d,open(chosen,d,m),m,choice?.end ?? base.end);
      p=real.p;
      totals.stamina+=real.cost;
      if(d===deep) {
        totals.visits++; totals.raw+=Number(base.end.status==='won'); totals.wins+=Number(real.end.status==='won');
        totals.shields+=Number(!!(m && g.huntMutationReadout(base.end,m)?.shields)); totals.moves+=Number(!!move);
        totals.turns+=real.end.turn;
      }
      if(gear) {
        maps.add(d);
        totals.gains[gear.key]=(totals.gains[gear.key]??0)+1;
        if(!totals.examples[gear.key]) totals.examples[gear.key]={seed,day,d,base:[base.end.status,base.end.turn],
          off:[gear.off.status,gear.off.turn],on:gear.end.turn,move:move?.end.turn};
        p=g.equipItem(p,gear.prev,gear.target);
      } else if(choice) p={...p,formation:form};
      for(const i of real.drops) if(name(i)) earned.set(i.id,d);
      totals.drops+=real.drops.filter(i=>name(i)==='spring_relay').length;
      p=equip(p,real.drops);
    }
    p=grow(p);
  }
  totals.twoMaps+=Number(maps.size>=2);
  return reload(p);
}
const stats=()=>({visits:0,raw:0,wins:0,shields:0,moves:0,turns:0,stamina:0,drops:0,twoMaps:0,gains:{},examples:{}});
const old=stats(), next=stats();
let entered=0,unlocked=0;
mock.timers.enable({apis:['Date'],now:epoch});
try {
  for(let n=0;n<count;n++) {
    mock.timers.setTime(epoch);
    const seed=7+n*997, initial=regionalGrowthJourney(seed).fullPartyEntries[3];
    if(!initial) continue;
    let p=initial;
    const earned=new Map();
    entered++;
    for(let day=1;day<=23;day++) {
      p=clock(p,day);
      if([8,12,16,21].includes(day) && !g.isContentUnlocked(p,'dungeon',deep)) {
        const boss=g.listRegionChallenges(p,4).find(r=>r.finale);
        const selected=boss && g.selectRegionChallenge(p,boss.id);
        if(selected) p=play(selected,wall,g.buildRegionBattle(selected),undefined,undefined,'chapter').p;
      }
      for(const d of [wall,'gear_arrow_lane','gear_oil_well',vault]) {
        const real=play(p,d,open(p,d));
        for(const i of real.drops) if(name(i)) earned.set(i.id,d);
        p=equip(real.p,real.drops);
      }
      p=grow(p);
      if(day===7 || day===23) p=reload(p);
    }
    if(!g.isContentUnlocked(p,'dungeon',deep)) continue;
    unlocked++;
    late(p,earned,undefined,old,seed);
    late(p,earned,mutation,next,seed);
  }
} finally {mock.timers.reset();}
assert.equal(old.stamina,next.stamina);
console.log(JSON.stringify({count,entered,unlocked,old,next},null,2));
