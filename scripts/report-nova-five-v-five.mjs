import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import * as g from '../packages/game-core/dist/index.js';
import { skillAction } from '../packages/game-core/dist/combat/skillAction.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';
import { checkBattle, checkSameEncounter } from './lib/five-party.mjs';
import { journey } from './report-m2-journey.mjs';

const args = process.argv.slice(2);
const count = Number(args.find(x=>!x.startsWith('--')) ?? 60);
const offset = Number(args.find(x=>x.startsWith('--offset='))?.slice(9) ?? 0);
const output = args.find(x=>x.startsWith('--output='))?.slice(9);
assert.ok(Number.isSafeInteger(count) && count>0 && Number.isSafeInteger(offset) && offset>=0);
const hard = args.includes('--hard');
const dungeon = hard ? 'gear_spirit_array' : 'gear_spirit_gate';
const id = 'boss_spirit_wall_nova';
const index = g.encounterIndexFromId(id);
assert.equal(g.ENCOUNTERS[index].id,id);
const baseBody = u=>!u.shadeOf && !u.weaponSpiritOf;
const sum = (rows,f)=>rows.reduce((n,row)=>n+Number(f(row)),0);

function result(battle, seed) {
  const end = g.runAutoBattle(battle,seed);
  const own = new Set(end.player.units.filter(baseBody).map(u=>u.uid));
  const foes = new Set(end.enemy.units.filter(baseBody).map(u=>u.uid));
  const down = end.events.filter(e=>e.code==='unit_down' && own.has(e.payload.targetUid));
  const hits = end.events.filter(e=>['hit','crit','block'].includes(e.code) &&
    own.has(e.payload.actorUid) && foes.has(e.payload.targetUid));
  return {...g.readBagTrialBattle(end), down:down.length, hits:hits.length,
    floor:hits.filter(e=>e.payload.amount===1).length,
    remaining:end.enemy.units.filter(u=>baseBody(u) && !u.dead && u.hp>0).map(u=>({slot:u.slot,
      hp:u.hp, shield:u.shield, skill:u.skill.id, def:u.def, res:u.res}))};
}

const rows = [];
for (let i=offset; i<offset+count; i++) {
  const seed = 7+i*997;
  let p;
  if (hard) journey(seed,100,undefined,(snapshot,checkpoint)=>{
    if (!p && checkpoint>=30 && Object.keys(g.normalizeFormation(snapshot.formation)).length===g.MAX_PARTY_SIZE &&
      g.isContentUnlocked(snapshot,'dungeon',dungeon)) p=snapshot;
  });
  else p = Object.values(regionalGrowthJourney(seed).fullPartyEntries).find(p=>g.isContentUnlocked(p,'dungeon',dungeon));
  if (!p) continue;
  // 碎星阵是固定探针，不把自然档原来挂起的另一支敌阵当成本次场景。
  const player = {...p,huntRetries:{...p.huntRetries}};
  delete player.huntRetries[dungeon];
  function open(state) {
    const b = g.buildHuntReplay(state,dungeon,index);
    checkBattle(state,dungeon,b);
    assert.equal(b.encounterId,id);
    return b;
  }
  const b = open(player);
  const live = result(b,seed);
  const former = structuredClone(b);
  const guardAtThree = trial=>trial.enemy.units.find(u=>baseBody(u) && u.slot===3 && u.skill.id==='mob_guard');
  const originalGuard = guardAtThree(former);
  assert.ok(originalGuard);
  const scaledDef = base=>Math.max(1,Math.round(base*g.gearDungeonBattlePressure(dungeon)));
  assert.equal(guardAtThree(b).def,scaledDef(44));
  originalGuard.def = scaledDef(64);
  const front = structuredClone(b);
  for (const u of front.enemy.units) if (baseBody(u) && u.slot<4 && u.def>u.res) u.def=u.res;
  const softens = {};
  for (const cap of [56,52]) {
    const trial = structuredClone(former);
    guardAtThree(trial).def = scaledDef(cap);
    softens[`guard${cap}`] = result(trial,seed);
  }
  const spell = structuredClone(b);
  const striker = spell.player.units.filter(u=>baseBody(u) && skillAction(u.skill)==='hit' &&
    (u.skill.damageSchool ?? 'phys')==='phys').sort((a,b)=>b.atk*b.skill.multiplier-a.atk*a.skill.multiplier || a.slot-b.slot)[0];
  if (striker) striker.skill = {...striker.skill,damageSchool:'spirit'};
  const caster = b.enemy.units.find(u=>baseBody(u) && u.skill.id==='mob_star');
  assert.ok(caster);
  const hitter = b.player.units.filter(u=>baseBody(u) && (u.skill.focusPolicy ?? u.focusPolicy ?? 'lane')==='lane' &&
    skillAction(u.skill)==='hit' && u.skill.targetPattern==='single')
    .sort((a,b)=>b.atk*b.skill.multiplier-a.atk*a.skill.multiplier || a.slot-b.slot)[0];
  const placed = hitter && hitter.slot!==caster.slot ? g.placeUnit(player,hitter.templateId,caster.slot) : null;
  const moved = placed && placed.formation[hitter.templateId]===caster.slot ? open(placed) : null;
  if (moved) checkSameEncounter(b,moved);
  rows.push({seed,chapter:p.chapterCleared,live,former:result(former,seed),armor:result(front,seed),...softens,
    spell:striker && result(spell,seed),spellId:striker?.templateId,
    move:moved && result(moved,seed),hitter:hitter?.templateId,movedTo:caster.slot});
}
const choices = ['live','former','armor','guard56','guard52','spell','move'].map(key=>{
  const filtered = rows.filter(r=>r[key]);
  const reference = key==='spell' || key==='move' ? 'live' : 'former';
  return {对照:key,场次:filtered.length,原胜:sum(filtered,r=>r[reference].won),胜场:sum(filtered,r=>r[key].won),
    超时:sum(filtered,r=>r[key].timeout),败且非超时:sum(filtered,r=>!r[key].won&&!r[key].timeout),
    翻盘:sum(filtered,r=>!r[reference].won&&r[key].won),反败:sum(filtered,r=>r[reference].won&&!r[key].won),
    一点:sum(filtered,r=>r[key].floor),命中:sum(filtered,r=>r[key].hits),
    超时阵亡人数:sum(filtered,r=>r[key].timeout ? r[key].down : 0)};
});
const timeout = rows.filter(r=>r.live.timeout);
const survivors = {};
for (const {live} of timeout) for (const u of live.remaining) {
  const row = survivors[u.slot] ??= {位置:u.slot,场次:0,残血:0,余盾:0};
  row.场次++; row.残血+=u.hp; row.余盾+=u.shield;
}
console.log({dungeon,count,offset,eligible:rows.length});
console.table(choices);
console.table(Object.values(survivors));
if (args.includes('--check-coverage')) {
  assert.ok(!hard,'普通寻宝回归门槛不套在困难阵上');
  assert.ok(rows.length>=count/2, '自然满编样本覆盖不足');
  const baseline = choices[0];
  assert.ok(baseline.胜场>=baseline.场次*.75, '自然五人队至少四分之三通过碎星阵');
  assert.ok(baseline.一点<baseline.命中*.05, '五人直击一点的比例应低于5%');
}
if (output) writeFileSync(output,JSON.stringify({dungeon,count,offset,choices,survivors,rows},null,2)+'\n');
