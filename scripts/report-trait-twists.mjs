import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

// 隔离特性收集节奏：固定高等级队伍、补体力，不主动赋予、改图、换装。
const id = g.TWIN.source;
const records = [];
for (let i=0;i<100;i++) {
  let p = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p.seed = 7+i*997;
  p.formation = {hero:2,huangzhong:7,tieguaili:8};
  for (const member in p.formation) p.roster[member] = {...g.defaultProgress(member),owned:true,level:30};
  const row = {first:null,all:null,wins:0};
  for (let n=1;n<=100;n++) {
    p.stamina=100;
    const battle=g.createBattle(g.buildPlayerParty(p),p.seed+p.wins,g.pickUnlockedEncounterIndex(p,id,p.encounterIndex),{
      mixed:g.mixedHunt(p,id),pressure:g.gearDungeonBattlePressure(id),rollEncounterModifiers:true});
    const start=g.startBattleSession(p,battle,{id:`run-${i}-${n}`,source:'dungeon',returnTo:'trials',dungeonId:id});
    assert.ok(start.ok,start.message);
    const session=start.state.battleSession;
    const end=g.runAutoBattle(session.battle,session.seed);
    const result=g.settleBattleSession(start.state,end,session.id);
    assert.ok(result.applied);
    p=result.state;
    if (end.status==='won') row.wins++;
    if (p.twin?.twists?.length) row.first??=n;
    if (p.twin?.twists?.length===g.twists.length) row.all??=n;
  }
  records.push(row);
}
console.log('胜场',records.reduce((n,row)=>n+row.wins,0));
for(const n of [10,30,50,100]) {
  const count=key=>records.filter(row=>row[key]!=null && row[key]<=n).length;
  console.log(n,'场，至少一招',count('first'),'三招集齐',count('all'));
}
console.log('第50个档出现首招的场次',records.map(r=>r.first??Infinity).sort((a,b)=>a-b)[49]);
