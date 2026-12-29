import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

const id=g.TWIN.source;
for(const target of [0,1,2,3]) {
  let runs=0,wins=0,challenges=0,kills=0,legacy=0,volley=0,shots=0;
  for(let i=0;i<100;i++) {
    let p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
    p.seed=7+i*997;
    p.twin={learned:['regen'],twists:['lastShot']};
    if (target) p=g.teach(p,'raise');
    for(let n=0;n<11;n++) {
      const learned=p.twin.disciple?.skills.length ?? 0;
      const challenge=target>0 && learned===target;
      if (challenge) challenges++;
      p=g.setArt(p,'hero',!challenge && learned===2?'lastShot':'borrow');
      p.stamina=100;
      const b=g.createBattle(g.buildPlayerParty(p),p.seed+p.wins,g.pickUnlockedEncounterIndex(p,id,p.encounterIndex),{
        mixed:challenge?undefined:g.mixedHunt(p,id),pressure:g.gearDungeonBattlePressure(id),rollEncounterModifiers:true});
      const start=g.startBattleSession(p,b,{id:`run-${i}-${n}`,source:'dungeon',returnTo:'trials',dungeonId:id,
        challenge:challenge||undefined});
      assert.ok(start.ok,start.message);
      const session=start.state.battleSession;
      const end=g.runAutoBattle(session.battle,session.seed);
      const result=g.settleBattleSession(start.state,end,session.id);
      assert.ok(result.applied);
      p=result.state;
      runs++;
      if (end.status==='won') wins++;
      if (challenge) {
        if (end.status==='won') kills++;
        if (end.events.some(e=>e.payload.source==='lastShot')) shots++;
        const key=p.battleSession.settlement.equipment?.inheritance;
        if (key) legacy++;
        if (key==='volley') volley++;
        break;
      }
    }
  }
  console.log({target,runs,wins,challenges,kills,shots,legacy,volley,per100:(legacy*10/runs).toFixed(3)});
}
