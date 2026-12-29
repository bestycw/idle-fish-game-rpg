import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const g = await import(process.argv[2] ? pathToFileURL(resolve(process.argv[2])).href : '../packages/game-core/dist/index.js');

const id = g.TWIN.source;
const formations = {
  独行: { hero: 2 },
  双人: { hero: 2, huangzhong: 8 },
  分列: { hero: 2, huangzhong: 7 },
  同排: { hero: 2, huangzhong: 3 },
  群攻: { hero: 2, zhouyu: 8 },
  群攻分列: { hero: 2, zhouyu: 7 },
  治疗: { hero: 2, huangzhong: 8, huatuo: 5 },
  治疗分列: { hero: 2, huangzhong: 7, huatuo: 6 },
  满队: { hero: 2, zhouyu: 8, huangzhong: 7, huatuo: 9, zhangfei: 1 },
};
function sample(art, name, chest) {
  const formation=formations[name];
  const p = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p.formation = formation;
  for (const member in formation) p.roster[member] = { ...g.defaultProgress(member), owned:true, level:3 };
  p.twin = { learned:['regen'], twists:['lastShot'], disciple:{ skills:['raise','borrow','lastShot'], wins:0 } };
  let ready = g.setArt(p,'hero',art);
  if (chest) ready=g.setArt(ready,p.characterEquip.hero.chest,chest);
  assert.ok(ready.twin.arts.some(a=>a.key===art));
  if (chest) assert.ok(ready.twin.arts.some(a=>a.key===chest));
  let won=0, shots=0, damage=0, deaths=0, rounds=0, exposed=0, heroDown=0;
  for (let n=0;n<100;n++) {
    const seed=7+n*997;
    const battle=g.createBattle(g.buildPlayerParty(ready),seed,g.pickUnlockedEncounterIndex(ready,id,n),{
      pressure:g.gearDungeonBattlePressure(id), rollEncounterModifiers:true,
    });
    const start=g.startBattleSession({...ready,seed},battle,{id:'challenge',source:'dungeon',returnTo:'trials',dungeonId:id,challenge:true});
    assert.ok(start.ok,start.message);
    const end=g.runAutoBattle(start.state.battleSession.battle,seed);
    if (end.status==='won') won++;
    rounds+=end.turn;
    deaths+=end.player.units.filter(u=>!u.shadeOf && u.dead).length;
    if (end.player.units.some(u=>u.isHero && u.dead)) heroDown++;
    if (end.events.some(e=>e.payload.source==='shadowBacklash')) exposed++;
    for(const {payload} of end.events) if(payload.source==='lastShot') {
      shots++;
      damage+=payload.amount;
    }
  }
  console.log(`${g.ARTS[art].name} ${name}${chest?' + '+g.ARTS[chest].name:''} 胜 ${won}/100，退场 ${deaths}，主角倒下 ${heroDown}，噬影 ${exposed} 场，均回合 ${rounds/100}，每场遗箭 ${shots/100}，均伤 ${damage/100}`);
}
for (const art of ['borrow','pursuit']) for (const name of Object.keys(formations)) sample(art,name);
for (const chest of ['guard','mend','protect']) sample('borrow','群攻',chest);
