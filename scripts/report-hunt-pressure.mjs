import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

const count=Number(process.argv[2]??50);
const base=g.skipPrologueToMainline(g.createInitialPlayer(2001));
base.chapterCleared=10;
base.twin={learned:['regen']};
for (const id of ['hero','huangzhong']) base.roster[id].level=5;
const plain=process.argv.includes('--plain');
const ready=plain?base:g.setArt(g.setArt(base,'hero','borrow'),'kit_hero_chest','guard');
let fights=0;
for (const [label,id,cursor] of [
  ['猎残','gear_raider_trail',2],['碎星','gear_spirit_gate',1],['混编','gear_arrow_lane',0],
]) {
  for (const slot of [8,5,3]) for (const gear of plain?[undefined]:[undefined,'soul','burial']) {
    let old=0,wins=0,flip=0,loss=0,boost=0,casts=0,first;
    for (let i=0;i<count;i++) {
      const seed=7+i*997;
      const p={...ready,seed,huntSeeds:g.huntSeeds(seed),encounterIndex:cursor,formation:{hero:2,huangzhong:slot},
        inventory:ready.inventory.map(item=>item.id==='kit_hero_chest'?{...item,inheritance:gear}:item)};
      const b=g.buildBagTrialOpening(p,id,g.pickUnlockedEncounterIndex(p,id,cursor));
      const session=g.startBattleSession(p,b,{id:'compare',source:'dungeon',dungeonId:id,returnTo:'trials'});
      assert.ok(session.ok,session.message);
      const opening=session.state.battleSession.battle;
      if (!opening.mixed) assert.ok(g.ENCOUNTERS.find(e=>e.id===opening.encounterId).formationName.includes(label));
      const prior=structuredClone(opening);
      for (const u of prior.enemy.units) if (u.skill.id==='mob_reap') u.skill={...u.skill,focusPolicy:'lowest_hp',multiplier:1.35,softModes:undefined};
      const before=g.runAutoBattle(prior,seed);
      const after=g.runAutoBattle(opening,seed);
      fights+=2;
      const won=after.status==='won', wasWon=before.status==='won';
      old+=Number(wasWon);
      wins+=Number(won);
      flip+=Number(won&&!wasWon);
      loss+=Number(!won&&wasWon);
      casts+=after.enemy.units.filter(u=>u.skill.id==='mob_reap').reduce((n,u)=>n+(u.skillCastCount??0),0);
      boost+=after.events.filter(e=>e.payload.source==='enemy_mode' && e.payload.skillId==='mob_reap').length;
      if (won!==wasWon) first??=seed;
    }
    console.log(label,`2+${slot}`,gear??'原装',`${old}→${wins}/${count}`,`翻盘${flip} 失利${loss} 落单增伤${boost}/${casts}`,first??'');
  }
}
console.log('总场次',fights);
