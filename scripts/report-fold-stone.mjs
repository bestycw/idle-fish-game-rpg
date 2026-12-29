/** 固定同队、同遭遇、同种子只切换奇物状态；不发奖励、不搜索阵容。 */
import assert from 'node:assert/strict';
import * as c from '../packages/game-core/dist/index.js';

const seed=2001;
let player={...c.createInitialPlayer(seed),twin:{foldStone:'stored'}};
if (!player.roster.huangzhong?.owned) throw new Error('对照档需要黄忠');
player=c.placeUnit(player,'hero',2);
player=c.placeUnit(player,'huangzhong',8);
player=c.bindTwin(player,{kind:'person',id:'hero'});
const labels=['普通相邻','折阵同列'];
const stats=Object.fromEntries(labels.map(label=>[label,{wins:0,turns:0,assists:0,assistDamage:0,heroPursuit:0}]));
for(let i=0;i<100;i++){
  const battleSeed=7+i*997;
  for(const [j,stone] of ['stored','active'].entries()){
    const trial={...player,seed:battleSeed,wins:0,twin:{...player.twin,foldStone:stone}};
    const battle=c.createBattle(c.buildPlayerParty(trial),battleSeed,c.pickEncounterIndex(c.TWIN.source,0),
      {pressure:.48,rollEncounterModifiers:true});
    const opened=c.startBattleSession(trial,battle,{id:`fold-${battleSeed}-${j}`,source:'dungeon',dungeonId:c.TWIN.source,returnTo:'hub'});
    assert.ok(opened.ok,opened.message);
    const final=c.runAutoBattle(opened.state.battleSession.battle,battleSeed);
    const row=stats[labels[j]];
    row.wins+=Number(final.status==='won');row.turns+=final.turn;
    row.assists+=final.events.filter(e=>e.payload.source==='twin_assist').length;
    row.assistDamage+=final.events.filter(e=>e.payload.source==='twin_assist').reduce((s,e)=>s+Number(e.payload.amount??0),0);
    row.heroPursuit+=final.events.filter(e=>e.payload.source==='twin').reduce((s,e)=>s+Number(e.payload.amount??0),0);
  }
}
for(const row of Object.values(stats))row.averageTurns=Number((row.turns/100).toFixed(2));
console.log(JSON.stringify({说明:'同队、同普通盾鸣廊遭遇种子成对模拟；非真人留存测试',样本数:100,阵容:player.formation, stats},null,2));
