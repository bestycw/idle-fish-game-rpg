import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { skillAction } from '../packages/game-core/dist/combat/skillAction.js';
import { checkBattle, checkParty, checkSameEncounter, roleFormation } from './lib/five-party.mjs';

const families = {
  root: ['regen', 'mend', 'sharedRoot'],
  bolt: ['chain', 'relay', 'twinBolt'],
};
const targets = ['gear_wall_hard', 'gear_arrow_hard', 'gear_raider_hard'].map(g.getGearDungeon);
const count = Number(process.argv[2] ?? 120);
const offset = Number(process.argv.find(a => a.startsWith('--offset='))?.slice(9) ?? 0);
const output = process.argv.find(a => a.startsWith('--output='))?.slice(9);
assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(offset) && offset >= 0);

function candidates(p) {
  const party = g.buildPlayerParty(p).sort((a, b) => a.slot - b.slot);
  const chest = u => p.characterEquip?.[u.templateId]?.chest;
  return Object.fromEntries(Object.entries(families).map(([family, [person, armor]]) => [
    family, !g.knowsArt(p, person) || !g.knowsArt(p, armor) ? [] :
      party.filter(u => chest(u) && (family === 'root'
        ? party.some(v => v !== u && g.rowOf(v.slot) === g.rowOf(u.slot))
        : skillAction(u.skill) === 'hit'))
        .sort((a, b) => family === 'bolt' ? b.atk - a.atk || a.slot - b.slot : a.slot - b.slot)
        .map(u => u.templateId),
  ]));
}

function plan(p, assignments) {
  let state = p;
  for (const [id, family] of assignments) {
    const [person, chest] = families[family];
    state = g.setArt(g.setArt(state, id, person), p.characterEquip[id].chest, chest);
  }
  assert.equal(g.assignedArts(state).length, assignments.length * 2);
  const {twin: _after, ...rest} = state;
  const {twin: _before, ...original} = p;
  assert.deepEqual(rest, original, '赋予对照不能改装备或队员');
  return { state, assignments };
}

function alternatives(p) {
  const {root, bolt} = candidates(p);
  const plans = { bare: plan(p, []) };
  for (const [family, members] of Object.entries({root, bolt})) {
    members.forEach((_, i) => { plans[`${family}${i + 1}`] = plan(p, members.slice(0, i + 1).map(id => [id, family])); });
  }
  // 同一批角色、同样多的槽位。按前排及输出分工，不按胜负回选。
  const common = root.filter(id => bolt.includes(id));
  if (common.length >= 2) {
    plans.equalRoot = plan(p, common.map(id => [id, 'root']));
    plans.equalBolt = plan(p, common.map(id => [id, 'bolt']));
    plans.mixed = plan(p, common.map((id, i) => [id, i < Math.floor(common.length / 2) ? 'root' : 'bolt']));
  }
  return {plans, common, capacity:{root:root.length, bolt:bolt.length}};
}

function read(end, assignments) {
  const uids = new Map(end.player.units.map(u => [u.uid, u.templateId]));
  const allowed = new Map(assignments.map(([id, family]) => [id, families[family][2]]));
  const procs = {};
  for (const {payload:e} of end.events) {
    if (!Object.values(families).some(f => f[2] === e.source)) continue;
    const id = uids.get(e.actorUid);
    assert.ok(allowed.has(id) && allowed.get(id) === e.source && !procs[id] && e.amount > 0,
      '联动必须归属正确，且每人至多一次正效果');
    procs[id] = e.amount;
  }
  const {firstDown} = g.summarizeBattle(end);
  return {...g.readBagTrialBattle(end), firstDown: firstDown && {id:uids.get(firstDown.uid), turn:firstDown.turn}, procs};
}

function checkOpening(plan, dungeon, battle) {
  checkBattle(plan.state, dungeon.id, battle);
  assert.ok(!battle.wild && !battle.mirrorUid && !battle.field && !battle.variant);
  const actual = battle.player.units.filter(u => u.t3State?.artPair).map(u => [u.templateId, u.t3State.artPair]);
  assert.deepEqual(new Map(actual), new Map(plan.assignments.map(([id, family]) => [id, families[family][2]])));
  assert.equal(g.battleLinks(battle).length, plan.assignments.length * 2);
}

function liveVerify(p, dungeon, index, expected, plan, id) {
  const entry = p.stamina >= dungeon.staminaCost ? p : {...g.syncStamina(p, p.staminaUpdatedAt + 8 * 3600000), staminaUpdatedAt:Date.now()};
  const opening = g.buildBagTrialOpening(entry, dungeon.id, index);
  const started = g.startBattleSession(entry, opening, {id, source:'dungeon', dungeonId:dungeon.id, returnTo:'trials'});
  assert.ok(started.ok, started.message);
  const snap = g.normalizeBattleSession(JSON.parse(JSON.stringify(started.state.battleSession)));
  assert.ok(snap, `无法读回 ${plan.assignments.length * 2} 槽在途配置`);
  assert.equal(started.state.stamina, entry.stamina - dungeon.staminaCost);
  checkOpening(plan, dungeon, snap.battle);
  const end = g.runAutoBattle(snap.battle, snap.seed);
  assert.deepEqual(read(end, plan.assignments), expected);
  const settled = g.settleBattleSession({...started.state,battleSession:snap}, end, id);
  assert.ok(settled.applied);
  assert.deepEqual(settled.state.twin,p.twin);
  assert.equal(settled.state.encounterIndex,p.encounterIndex + Number(end.status==='won'));
  assert.equal(g.settleBattleSession(settled.state,end,id).applied,false);
}

const teams = [], missed = [];
let liveChecks = 0;
for (let i = offset; i < offset + count; i++) {
  const seed = 7 + 997 * i;
  const journey = regionalGrowthJourney(seed);
  const p = journey.fullPartyEntries[3];
  if (!p) {
    missed.push({seed, reason:journey.player.chapterCleared < 3 ? '未解锁' : '未满编'});
    continue;
  }
  assert.equal(g.assignedArts(p).length,0);
  const {plans, common, capacity} = alternatives(p);
  const changed = {...p, formation:roleFormation(p)};
  const moved = Object.keys(p.formation).some(id => p.formation[id] !== changed.formation[id]);
  // 换位对照沿用同样的赋予对象，即使换位后该招难以触发。
  const best = Object.entries(capacity).filter(([,n])=>n>0).map(([k,n])=>`${k}${n}`);
  const shifts = moved ? Object.fromEntries(['bare', ...best, ...(plans.mixed ? ['mixed'] : [])]
    .map(k=>[`shift_${k}`,plan(changed, plans[k].assignments)])) : {};
  const all = {...plans,...shifts};
  const fights = [];
  for (const dungeon of targets) {
    checkParty(p, dungeon.id);
    if (Object.keys(plans).length === 1) continue;
    const pool = g.filterEncounterPool(p, dungeon.encounterPool);
    const expected = g.ENCOUNTERS.filter(e => pool.includes(e.formationOf ?? e.id)).map(e=>e.id);
    const first = g.pickUnlockedEncounterIndex(p,dungeon.id,p.encounterIndex);
    const observed = new Set();
    for (let cursor = 0; cursor < expected.length; cursor++) {
      const index = g.pickUnlockedEncounterIndex(p,dungeon.id,cursor);
      const ref = g.buildHuntReplay(p,dungeon.id,index);
      const results = {}, cached = new Map();
      assert.ok(!observed.has(ref.encounterId));
      observed.add(ref.encounterId);
      for (const [label, option] of Object.entries(all)) {
        const tag = JSON.stringify([option.state.formation,option.assignments]);
        if (!cached.has(tag)) {
          const battle = option.state === p ? ref : g.buildHuntReplay(option.state,dungeon.id,index);
          checkOpening(option,dungeon,battle);
          checkSameEncounter(ref,battle);
          cached.set(tag,read(g.runAutoBattle(battle,p.seed),option.assignments));
        }
        results[label] = cached.get(tag);
      }
      // 保留所有人物/胸甲基础效果，只关闭额外联动，勿把多用槽位算成联动收益。
      for (const label of best) {
        const option = all[label];
        const battle = g.buildHuntReplay(option.state,dungeon.id,index);
        checkOpening(option,dungeon,battle);
        checkSameEncounter(ref,battle);
        for (const u of battle.player.units) if (u.t3State) delete u.t3State.artPair;
        results[`off_${label}`] = read(g.runAutoBattle(battle,p.seed),[]);
      }
      if (index === first) for (const label of new Set(['bare',...best,...(plans.mixed?['mixed']:[])])) {
        liveVerify(plans[label].state,dungeon,index,results[label],plans[label],`${seed}-${dungeon.id}-${label}`);
        liveChecks++;
      }
      fights.push({dungeon:dungeon.id, enemy:ref.encounterId, first:index===first, results});
    }
    assert.deepEqual(observed,new Set(expected));
    assert.equal(observed.size,6);
  }
  teams.push({seed, battleSeed:p.seed, stamina:p.stamina, capacity, common:common.length, formation:p.formation,
    shifted:moved ? changed.formation : undefined, plans:Object.fromEntries(Object.entries(all).map(([key,v])=>[key,v.assignments])), fights});
}

function compare(teams, id, keys) {
  const eligible = teams.filter(t=>t.fights.length && keys(t).every(k=>Object.hasOwn(t.fights[0].results,k)));
  const pairs = eligible.flatMap(t=>t.fights.filter(f=>f.dungeon===id).map(f=>keys(t).map(k=>f.results[k])));
  const n = pairs.length;
  const sum = (i,f) => pairs.reduce((v,p)=>v+f(p[i]),0);
  const average = (i,f) => n ? +(sum(i,f)/n).toFixed(2) : null;
  return {teams:eligible.length, pairs:n, wins:[sum(0,p=>+p.won),sum(1,p=>+p.won)],
    flips:pairs.filter(([a,b])=>!a.won&&b.won).length, losses:pairs.filter(([a,b])=>a.won&&!b.won).length,
    timeout:[sum(0,p=>+p.timeout),sum(1,p=>+p.timeout)], turns:[average(0,p=>p.turns),average(1,p=>p.turns)],
    alive:[average(0,p=>p.alive),average(1,p=>p.alive)],
    noDown:[sum(0,p=>+!p.firstDown),sum(1,p=>+!p.firstDown)],
    firstDownTurn:[0,1].map(i=>{
      const values=pairs.map(p=>p[i].firstDown?.turn).filter(t=>t!==undefined);
      return values.length?+(values.reduce((s,t)=>s+t,0)/values.length).toFixed(2):null;
    }),
    procs:[average(0,p=>Object.keys(p.procs).length),average(1,p=>Object.keys(p.procs).length)]};
}

const capacity = Object.fromEntries(Object.keys(families).map(k=>[k,Array.from({length:6},(_,n)=>teams.filter(t=>t.capacity[k]===n).length)]));
const summary = targets.flatMap(({id}) => {
  const rows = [];
  const add = (test, set, keys) => rows.push({id,test,...compare(set,id,keys)});
  for (const k of Object.keys(families)) {
    const stack = teams.filter(t=>t.capacity[k]>=2);
    add(`${k}: 1→满`,stack,t=>[`${k}1`,`${k}${t.capacity[k]}`]);
    add(`${k}: 满队关→开额外联动`,stack,t=>[`off_${k}${t.capacity[k]}`,`${k}${t.capacity[k]}`]);
    for (let n=2;n<=5;n++) add(`${k}: ${n-1}→${n}`,stack,()=>[`${k}${n-1}`,`${k}${n}`]);
    add(`${k}: 满编换阵`,stack.filter(t=>t.shifted),t=>[`${k}${t.capacity[k]}`,`shift_${k}${t.capacity[k]}`]);
    add(`${k}: 无联动换阵`,stack.filter(t=>t.shifted),()=>['bare','shift_bare']);
  }
  add('同槽：同根→混搭',teams,()=>['equalRoot','mixed']);
  add('同槽：合雷→混搭',teams,()=>['equalBolt','mixed']);
  return rows;
});
assert.equal(teams.length + missed.length,count);
if (process.argv.includes('--check-coverage')) {
  assert.ok(liveChecks > 0);
  for (const d of targets) for (const test of ['root: 1→满','bolt: 1→满','同槽：同根→混搭','同槽：合雷→混搭']) {
    const row = summary.find(r=>r.id===d.id && r.test===test);
    assert.ok(row.teams >= 2,`样本不足：${d.id} ${test}`);
    assert.equal(row.pairs,row.teams*6);
  }
}
console.log({offset,count,entered:teams.length,liveChecks,capacity,mixedTeams:teams.filter(t=>t.common>=2).length});
console.table(summary.filter(r=>r.pairs).map(({id,test,teams,pairs,wins,flips,losses,timeout,turns})=>
  ({id,test,teams,pairs,wins:wins.join('→'),flips,losses,timeout:timeout.join('→'),turns:turns.join('→')})));
if (output) writeFileSync(output,JSON.stringify({offset,count,missed,liveChecks,capacity,summary,teams},null,2)+'\n');
