import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';
for (const key of ['regen','chain']) {
  const id=g.VARIANTS[key].source;
  for(const level of [5,20]) {
    const rows=[];
    for(let i=0;i<100;i++) {
      const p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
      Object.assign(p,{chapterCleared:10,seed:7+i*997,twin:{hasTwin:false,learned:['regen','chain']},
        formation:{hero:2,huangzhong:7,tieguaili:8}});
      for(const unit in p.formation) p.roster[unit]={...g.defaultProgress(unit),owned:true,level};
      const b=g.createBattle(g.buildPlayerParty(p),p.seed,g.pickUnlockedEncounterIndex(p,id,0),{
        pressure:g.gearDungeonBattlePressure(id),mixed:g.mixedHunt(p,id),rollEncounterModifiers:true});
      const pair=[p,g.toggleField(p,id)].map(player=>{
        const start=g.startBattleSession(player,b,{id:'sample',source:'dungeon',returnTo:'trials',dungeonId:id});
        assert.ok(start.ok,start.message);
        const end=g.runAutoBattle(start.state.battleSession.battle,p.seed);
        const after=g.settleBattleSession(start.state,end,'sample').state;
        const loot=after.battleSession.settlement;
        assert.equal(after.stamina,90);
        return {won:end.status==='won',turns:end.turn,upgrade:loot.fieldUpgrades??0,
          count:loot.bonusEquipment.length+Number(!!loot.equipment),set:Number(!!loot.equipment?.setId)};
      });
      if(pair.every(x=>x.won)) assert.equal(pair[0].count,pair[1].count);
      rows.push(pair);
    }
    console.log(g.FIELDS[key].name,level,[0,1].map(j=>{
      const wins=rows.map(pair=>pair[j]).filter(r=>r.won);
      const sum=k=>wins.reduce((s,row)=>s+row[k],0);
      return {胜场:wins.length,胜局回合总数:sum('turns'),环境改善:sum('upgrade'),首件套装:sum('set')};
    }));
  }
}
