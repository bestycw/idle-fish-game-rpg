/** 新档首十胜：先隔离奖励概率，再用真实战斗检查首个体力条。 */
import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

const dungeonId = g.TWIN.source;
const samples = 10000;
const met = Array(5).fill(0), learned = Array(10).fill(0);
const first = {twin:0,regen:0,chain:0};
const base = g.createInitialPlayer(1);
let marked = 0, stone = 0, forced = 0;
const natural = {rolls:0,encounters:0,local:0,learn:0,gear:0,relic:0};
for (let seed=1;seed<=samples;seed++) {
  let p = {...base,seed};
  for (let n=0;n<10;n++) {
    const wild = g.wildEncounter(p,dungeonId);
    if (wild && !p.discovery?.met) met[n]++;
    const known = g.hasTrait(p);
    if (known) {
      natural.rolls++;
      if (wild) {
        natural.encounters++;
        if (wild.id==='twin') natural.local++;
        const r = g.wildRewards(wild.seed);
        for (const key of ['learn','gear','relic']) natural[key]+=Number(r[key]);
      }
    }
    if (wild && g.wildRewards(wild.seed).gear) marked++;
    const result = g.settleWild({...p,seed:p.seed+1,wins:p.wins+1},{wild},true,g.EMPTY_SETTLEMENT);
    p = result.state;
    if (!known && g.hasTrait(p)) {
      learned[n]++;
      first[wild.id]++;
      if (!g.wildRewards(wild.seed).learn) forced++;
    }
    if (result.receipt.foundFoldStone) stone++;
    if (n===4) assert.ok(p.discovery.met);
  }
  assert.ok(g.hasTrait(p));
}
console.log('盾鸣廊假设十连胜', {samples,met,learned,first,forced,marked,stone,natural});

const actual = {attempts:0,wins:0,met:0,learned:0,marked:0,stones:0};
for (let i=0;i<100;i++) {
  let p = g.loadOrCreatePlayer({load:()=>g.createInitialPlayer(7+i*997),save(){},clear(){}});
  for (let n=0;n<10;n++) {
    const battle = g.createBattle(g.buildPlayerParty(p),p.seed+p.wins,
      g.pickUnlockedEncounterIndex(p,dungeonId,p.encounterIndex),
      {pressure:g.gearDungeonBattlePressure(dungeonId),rollEncounterModifiers:true});
    const start = g.startBattleSession(p,battle,{id:`test-${i}-${n}`,dungeonId,source:'dungeon',returnTo:'hub'});
    assert.ok(start.ok,start.message);
    const s = start.state.battleSession;
    const end = g.runAutoBattle(s.battle,s.seed);
    const done = g.settleBattleSession(start.state,end,s.id);
    assert.ok(done.applied);
    actual.attempts++;
    if (end.status==='won') {
      actual.wins++;
      const gear = done.state.battleSession.settlement.equipment;
      assert.ok(gear);
      if (g.wildAffix(gear)) actual.marked++;
      p = g.equipHuntBatch(done.state).state;
    } else p = done.state;
    p = g.clearBattleSession(p);
  }
  actual.met+=Number(!!p.discovery?.met);
  actual.learned+=Number(g.hasTrait(p));
  actual.stones+=Number(!!p.twin?.foldStone);
}
console.log('100 个新档各打十次，每胜自动配装', actual);
