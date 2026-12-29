import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

const samples = Number(process.argv[2] ?? 100);
const rows = [];
for (const id of ['gear_break_wall','gear_oil_well','gear_arrow_lane','gear_raider_trail','gear_shield_vault','gear_spirit_gate']) {
  const starter = ['gear_break_wall','gear_oil_well'].includes(id);
  for (let cursor = 0; cursor < 3*g.getGearDungeon(id).encounterPool.length; cursor++) {
    const rank = g.pickEncounter(id,cursor);
    const results = [];
    const casts = new Set();
    for (let i = 0; i < samples; i++) {
      const seed = 7 + 997*i;
      let p = g.skipPrologueToMainline(g.createInitialPlayer(starter ? seed : 2001));
      p.seed = seed;
      p.encounterIndex = cursor;
      if (!starter) {
        p.twin = {learned:['regen']};
        p.formation = {hero:2,huangzhong:8};
        for (const key of Object.keys(p.formation)) p.roster[key].level = 5;
        p = g.setArt(g.setArt(g.setArt(p,'hero','borrow'),'kit_hero_chest','guard'),'kit_hero_weapon','raise');
      }
      const target = rank.enemies.find(u=>u.skillId==='mob_mend'&&!Object.values(p.formation).includes(u.slot));
      const swap = starter ? g.placeUnit(p,'hero',target?.slot ?? 1) :
        id==='gear_spirit_gate' ? {...p,formation:{hero:7,huangzhong:9}} : g.placeUnit(p,'huangzhong',3);
      const test = q => {
        const b=g.createBattle(g.buildPlayerParty(q),seed,g.pickEncounterIndex(id,cursor),
          {pressure:g.gearDungeonBattlePressure(id),rollEncounterModifiers:true});
        const opened=g.startBattleSession(q,b,{source:'dungeon',id:'test',dungeonId:id,returnTo:'trials'});
        assert.ok(opened.ok,opened.message);
        const end=g.runAutoBattle(opened.state.battleSession.battle,seed);
        for (const u of end.enemy.units) if (u.skillCastCount && !u.shadeOf) casts.add(u.skill.name);
        return end;
      };
      const a=test(p), b=test(swap);
      results.push({win:a.status==='won',turn:a.turn,swap:b.status==='won',seed});
    }
    rows.push({副本:id,敌阵:rank.formationName,人数:rank.enemies.length,
      原阵:results.filter(r=>r.win).length,换位:results.filter(r=>r.swap).length,
      原阵平均回合:(results.reduce((s,r)=>s+r.turn,0)/samples).toFixed(1),
      换位翻盘:results.find(r=>!r.win&&r.swap)?.seed,敌方实际施放:[...casts].join('/')});
  }
}
console.table(rows);
