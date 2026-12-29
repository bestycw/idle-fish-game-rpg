import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as g from '../packages/game-core/dist/index.js';
import { skillAction } from '../packages/game-core/dist/combat/skillAction.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkBattle, checkParty, checkSameEncounter } from './lib/five-party.mjs';

const hard = ['gear_wall_hard', 'gear_arrow_hard', 'gear_raider_hard'];
const count = Number(process.argv[2] ?? 120);
const offset = Number(process.argv.find(arg => arg.startsWith('--offset='))?.slice(9) ?? 0);
const output = process.argv.find(arg => arg.startsWith('--output='))?.slice(9);
assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(offset) && offset >= 0);

function carry(p, members) {
  for (const id of members) p = g.setArt(g.setArt(p, id, 'chain'), p.characterEquip[id].chest, 'relay');
  assert.equal(g.assignedArts(p).length, members.length * 2);
  return p;
}

function topUp(p, cost) {
  return p.stamina >= cost ? p : {
    ...g.syncStamina(p, p.staminaUpdatedAt + 8 * 3600000), staminaUpdatedAt: Date.now(),
  };
}

function fight(p, id, key) {
  const index = g.pickUnlockedEncounterIndex(p,id,p.encounterIndex);
  const ready = topUp(p, g.getGearDungeon(id).staminaCost);
  const opened = g.startBattleSession(ready, g.buildBagTrialOpening(ready,id,index),
    { id:key, source:'dungeon', dungeonId:id, returnTo:'trials' });
  assert.ok(opened.ok, opened.message);
  const session = opened.state.battleSession;
  const end = g.runAutoBattle(session.battle,session.seed);
  const settled = g.settleBattleSession(opened.state,end,key);
  assert.ok(settled.applied);
  return settled.state;
}

function replay(p, id, index, opening, target, item) {
  const b = g.buildHuntReplay(p,id,index);
  checkBattle(p,id,b);
  checkSameEncounter(opening,b);
  const end = g.runAutoBattle(b,p.seed);
  const uid = end.player.units.find(u => u.templateId === target && !u.shadeOf).uid;
  const tag = end.events.filter(({payload:e})=>e.actorUid === uid && Number(e.amount) > 0);
  const first = g.summarizeBattle(end).firstDown;
  return { ...g.readBagTrialBattle(end), firstDown: first && { name: first.name, turn: first.turn },
    pair: tag.filter(({payload:e})=>e.source === 'twinBolt').length,
    armor: item.effectAffixId ? tag.filter(({payload:e})=>e.source === item.effectAffixId).length : 0 };
}

function verdict(a,b) {
  if (a.won !== b.won) return b.won ? 'flip' : 'reverse';
  if (!a.won || a.turns === b.turns) return 'same';
  return b.turns < a.turns ? 'faster' : 'slower';
}

const rows = [], skips = {}, fresh = [], pairs = [];
const skip = key => skips[key] = (skips[key] ?? 0) + 1;
for (let i = offset; i < offset + count; i++) {
  const seed = 7 + 997 * i;
  let p = regionalGrowthJourney(seed).fullPartyEntries[3];
  if (!p) { skip('未到困难五人'); continue; }
  assert.equal(g.assignedArts(p).length,0);
  // 只走常规结算，不定向索取胸甲。入场已有的 eq_ 来自同一条自然成长路径。
  const provenance = new Map(p.inventory.filter(item=>item.id.startsWith('eq_')).map(item=>[item.id,'成长持有']));
  for (const [step,id] of ['gear_break_wall','gear_arrow_lane','gear_break_wall'].entries()) {
    p = fight(g.clearBattleSession(p),id,`chest-source-${seed}-${step}`);
    const r = p.battleSession.settlement;
    for (const item of [r.equipment,...r.bonusEquipment].filter(Boolean)) {
      provenance.set(item.id,id);
      if (item.slot === 'chest') fresh.push({ seed, source:id, id:item.id });
    }
  }
  p = g.clearBattleSession(p);
  if (!g.knowsArt(p,'chain') || !g.knowsArt(p,'relay') || !g.knowsArt(p,'flow')) { skip('未领悟连锁'); continue; }
  const carriers = g.buildPlayerParty(p).filter(u => p.characterEquip?.[u.templateId]?.chest && skillAction(u.skill) === 'hit')
    .sort((a,b)=>b.atk-a.atk || a.slot-b.slot).map(u=>u.templateId);
  if (carriers.length < 4) { skip('合雷合法载体不到四人'); continue; }
  const base = carry(p,carriers);
  let hasCandidate = false;
  for (const target of carriers.slice(3)) {
    const old = base.inventory.find(x=>x.id === base.characterEquip[target].chest);
    const fit = g.createEquipmentFitReader(base,target);
    const taken = g.unavailableEquipment(base,[target]);
    const candidates = base.inventory.filter(item => item.slot === 'chest' && item.id !== old.id &&
      provenance.has(item.id) && !taken.has(item.id) && g.canWearEquipment(item,base.roster[target].breakthroughTier));
    for (const item of candidates) {
      hasCandidate = true;
      const delta = fit(item.id).powerDelta;
      const worn = g.equipItem(g.setArt(base,old.id),item.id,target);
      const same = g.setArt(worn,item.id,'relay'), changed = g.setArt(worn,item.id,'flow');
      assert.equal(same.characterEquip[target].chest,item.id);
      assert.deepEqual(same.characterEquip,changed.characterEquip);
      assert.deepEqual(same.formation,base.formation);
      assert.deepEqual(same.inventory,base.inventory);
      assert.deepEqual(g.assignedArts(same).filter(a=>a.id!==item.id),g.assignedArts(changed).filter(a=>a.id!==item.id));
      assert.ok(g.assignedArts(changed).some(a=>a.id===item.id && a.key==='flow'));
      const study = { seed,target, position:base.formation[target], carriers:carriers.length, old:old.id, item:item.id,
        name:item.name, power:delta, effect:item.effectAffixId, source:provenance.get(item.id), battles:[] };
      for (const id of hard) {
        checkParty(base,id);
        const pool = g.filterEncounterPool(base,g.getGearDungeon(id).encounterPool);
        const indices = g.ENCOUNTERS.flatMap((e,j)=>pool.includes(e.formationOf ?? e.id) ? [j] : []);
        for (const index of indices) {
          const opening = g.buildHuntReplay(base,id,index);
          const before = replay(base,id,index,opening,target,old);
          const kept = replay(same,id,index,opening,target,item);
          const switched = replay(changed,id,index,opening,target,item);
          assert.equal(switched.pair,0);
          study.battles.push({ id, encounter:opening.encounterId, before, kept, switched });
        }
      }
      pairs.push(study);
    }
  }
  if (!hasCandidate) skip('无合法备用掉落胸甲');
}

for (const id of hard) {
  const fights = pairs.flatMap(row => row.battles.filter(b=>b.id===id).map(b=>({ ...b, lower:row.power<0 })));
  for (const [label,a,b] of [['仅换胸甲','before','kept'],['同甲改赋予','kept','switched'],['换甲并改赋予','before','switched']]) {
    const bucket = { 副本:id, 对照:label, 样本:fights.length, 翻盘:0, 反败:0, 更快:0, 更慢:0, 低面板翻盘:0 };
    for (const row of fights) {
      const outcome = verdict(row[a],row[b]);
      if (outcome === 'flip') { bucket.翻盘++; if (row.lower) bucket.低面板翻盘++; }
      if (outcome === 'reverse') bucket.反败++;
      if (outcome === 'faster') bucket.更快++;
      if (outcome === 'slower') bucket.更慢++;
    }
    rows.push(bucket);
  }
}
const tradeoffs = pairs.filter(p=>p.power<0 && p.battles.some(b=>b.id===hard[0] && verdict(b.before,b.switched)==='flip') &&
  p.battles.some(b=>b.id!==hard[0] && verdict(b.before,b.switched)==='reverse'));
const summary = {count,offset,skips,teams:new Set(pairs.map(p=>p.seed)).size, pairs:pairs.length, freshDrops:fresh.length,
  lower:pairs.filter(p=>p.power<0).length,
  tradeoffs:tradeoffs.map(({seed,target,item,source,battles})=>({seed,target,item,source,
    wall:battles.find(b=>b.id===hard[0] && verdict(b.before,b.switched)==='flip')?.encounter,
    reverse:battles.find(b=>b.id!==hard[0] && verdict(b.before,b.switched)==='reverse')?.encounter})),rows };
console.table(rows);
console.log(JSON.stringify({...summary,rows:undefined}));
if (output) writeFileSync(output,JSON.stringify({summary,fresh,pairs},null,2)+'\n');
