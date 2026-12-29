import * as game from '../packages/game-core/dist/index.js';
import assert from 'node:assert/strict';

// 同档换阵，固定角色与底材，独立改变战斗种子；模拟不触发结算。
const teams = {
  八影: { hero: 2 },
  双人: { hero: 2, huangzhong: 8 },
  同排: { hero: 2, huangzhong: 3 },
  五人: { hero: 2, huangzhong: 8, zhangfei: 1, zhaoyun: 9, xushu: 5 },
  回魂: { hero: 2, huangzhong: 8, zhinu: 5 },
  无传承: { hero: 2, huangzhong: 8, zhinu: 5 },
};
const runs = Number(process.argv[2] ?? 100);
const level = Number(process.argv[3] ?? 5);
const fresh = game.skipPrologueToMainline(game.createInitialPlayer(2001));
const roster = { ...fresh.roster };
for (const id of new Set(Object.values(teams).flatMap(Object.keys))) {
  roster[id] = { ...roster[id], templateId: id, level, owned: true };
}
const bone = { ...game.generateEquipment(game.createRng(72), 'chest', { rarity:'common' }), inheritance:'bone' };
const base = {
  ...fresh, roster, twin: { learned:['regen'] },
  inventory:[...fresh.inventory, bone],
  characterEquip:{ ...fresh.characterEquip, zhinu:{chest:bone.id} },
};
const builds = Object.entries(teams).map(([label,formation]) => {
  let p = { ...base, formation, inventory:label==='无传承' ? [...fresh.inventory,{...bone,inheritance:undefined}] : base.inventory };
  for (const [id, key] of [['hero','borrow'],['kit_hero_chest','guard'],['kit_hero_weapon','raise']]) {
    p = game.setArt(p,id,key);
  }
  assert.equal(p.twin.arts.length,3);
  return { label, p };
});

for (const id of ['gear_break_wall','gear_arrow_lane','gear_raider_trail','gear_oil_well','gear_shield_vault','gear_spirit_gate']) {
  const rows = builds.map(({label,p}) => {
    const wins = new Set();
    let turns = 0, saves = 0, raised = 0, healed = 0, shattered = 0;
    for (let n = 0; n < runs; n++) {
      const seed = 7 + n * 997;
      const player = { ...p, seed };
      const initial = game.createBattle(game.buildPlayerParty(player), seed, game.pickEncounterIndex(id,n),
        {pressure:game.gearDungeonBattlePressure(id),rollEncounterModifiers:true});
      const opened = game.startBattleSession(player,initial,{source:'dungeon',id:`build-${n}`,dungeonId:id,returnTo:'trials'});
      assert.ok(opened.ok,opened.message);
      const end = game.runAutoBattle(opened.state.battleSession.battle,seed);
      if (end.status==='won') { wins.add(seed); turns+=end.turn; }
      const friendly = new Set(end.player.units.map(u=>u.uid));
      const events = end.events.filter(e=>friendly.has(e.payload.actorUid));
      const summary=game.summarizeBattle(end);
      saves+=summary.shadow.saves;
      raised+=events.filter(e=>e.payload.art==='bone').length;
      healed+=summary.totalHealing;
      shattered+=Number(summary.shadow.shattered>0);
    }
    return { label,wins,turns,saves,raised,healed,shattered };
  });
  console.log(id,`Lv${level}，每队 ${runs} 战`);
  console.table(rows.map(({label,wins,turns,saves,raised,healed,shattered})=>({
    阵容:label,胜:wins.size,胜局回合:wins.size?(turns/wins.size).toFixed(2):'—',
    夺盾场次:shattered,替死:saves,回魂骨:raised,场均治疗:(healed/runs).toFixed(1),
    独胜种子:[...wins].find(s=>!rows.some(r=>r.label!==label && r.wins.has(s)))??'—',
  })));
  for(const [a,b] of [['同排','双人'],['回魂','无传承']]) {
    const wins=label=>rows.find(r=>r.label===label).wins;
    const unique=(x,y)=>[...wins(x)].filter(s=>!wins(y).has(s));
    const left=unique(a,b), right=unique(b,a);
    console.log(`${a}独胜 ${left.length} 场（例：${left[0]??'无'}），${b}独胜 ${right.length} 场（例：${right[0]??'无'}）`);
  }
}
