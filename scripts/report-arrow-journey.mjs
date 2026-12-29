import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

// 普通盾鸣廊，沿用开局两人，每五场点一次本批配装。只模拟体力自然恢复，
// 试穿和同格去词条对照走独立分支，不把分支战果带回主档。
const id='gear_break_wall';
const samples=100;
const checkpoints=new Map([10,30,100].map(n=>[n,[]]));
function opening(p) {
  return g.createBattle(g.buildPlayerParty(p),p.seed+p.wins,0,{
    pressure:g.gearDungeonBattlePressure(id), mixed:g.mixedHunt(p,id), rollEncounterModifiers:true,
  });
}
function replay(p,target) {
  const b=opening(p);
  g.prepareHuntTraits(p,b,id);
  const uid=b.player.units.find(u=>u.templateId===target).uid;
  const end=g.runAutoBattle(b,p.seed);
  return {won:end.status==='won',turns:end.turn,shots:end.events.filter(e=>
    e.payload.actorUid===uid && e.payload.source==='return_arrow').length};
}
let example;
for (let i=0;i<samples;i++) {
  const seed=7+997*i;
  let p=g.skipPrologueToMainline(g.createInitialPlayer(seed));
  const variants=new Set();
  const count={met:0,items:0,wearable:0,original:0,moved:0,active:0,faster:0,slower:0,duplicate:0,different:0,triggered:0,variantFaster:0};
  for (let j=1;j<=100;j++) {
    if (p.stamina<10) p=g.syncStamina(p,p.staminaUpdatedAt+100*g.STAMINA_REGEN_MS);
    const b=opening(p);
    if (b.mixed.archer) count.met++;
    const started=g.startBattleSession(p,b,{id:'arrow-'+j,source:'dungeon',dungeonId:id,returnTo:'trials',repeatRemaining:(100-j)%5});
    assert.ok(started.ok,started.message);
    const session=started.state.battleSession;
    const end=g.runAutoBattle(session.battle,session.seed);
    assert.equal(end.status,'won');
    const done=g.settleBattleSession(started.state,end,session.id).state;
    const reward=done.battleSession.settlement;
    const item=[reward.equipment,...reward.bonusEquipment].find(u=>u?.ruleId==='return_arrow');
    if (item) {
      count.items++;
      assert.ok(g.ARROW_VARIANTS[item.arrowVariant]);
      variants.add(item.arrowVariant);
      count.different=Number(variants.size>1);
      count.duplicate=Number(count.items>1);
      const seen=new Set();
      for (const target of Object.keys(p.formation)) {
        const t=g.tryRuleItem(done,item.id,target);
        if (!t) continue;
        seen.add('wearable');
        assert.equal(t.before.turns,end.turn);
        if (t.after.shots) seen.add('original');
        if (!t.after.shots && !t.move) continue;
        if (t.move) seen.add('moved');
        const slot=t.move?.slot ?? p.formation[target];
        const withDrop={...p,inventory:[...p.inventory,item]};
        const dressed=g.placeUnit(g.equipItem(withDrop,item.id,target),target,slot);
        assert.equal(dressed.characterEquip[target].weapon,item.id);
        const real=replay(dressed,target);
        const inert=replay({...dressed,inventory:dressed.inventory.map(u=>u.id===item.id?{...u,ruleId:undefined}:u)},target);
        const trial=t.move ?? t.after;
        assert.deepEqual(real,{won:trial.won,turns:trial.turns,shots:trial.shots});
        assert.equal(inert.shots,0);
        if (!real.won) continue;
        seen.add('active');
        if (trial.extra) {
          seen.add('triggered');
          const base=replay({...dressed,inventory:dressed.inventory.map(u=>u.id===item.id?{...u,arrowVariant:undefined}:u)},target);
          if(!base.won || real.turns<base.turns) seen.add('variantFaster');
        }
        if (!inert.won || real.turns<inert.turns) seen.add('faster');
        if (inert.won && real.turns>inert.turns) seen.add('slower');
        if (t.move && (!example || j<example.j)) example={seed,j,target,move:t.move,inert};
      }
      for (const key of seen) count[key]++;
    }
    p=j%5===0 ? g.equipHuntBatch(done).state : done;
    checkpoints.get(j)?.push({...count});
  }
}
for (const [n,rows] of checkpoints) {
  console.log(n,'场，各项至少发生一次的档数',Object.fromEntries(Object.keys(rows[0]).map(k=>[k,rows.filter(row=>row[k]).length])),
    '总件数',rows.reduce((sum,row)=>sum+row.items,0));
}
console.log('早期换位样本',example);

// 高压对照：同级同装备同敌阵，黄忠的应弦只改变异。影阵沿用落鸦战败复盘样本。
for(const shadows of [false,true]) {
  const lane='gear_arrow_lane';
  let team=g.skipPrologueToMainline(g.createInitialPlayer(2001));
  team.formation={hero:2,huangzhong:8};
  for(const k of Object.keys(team.formation)) team.roster[k].level=5;
  team.inventory.find(i=>i.id==='kit_hero_chest').effectAffixId='fx_start_shield';
  if (shadows) {
    team.twin={learned:['regen']};
    team=g.setArt(g.setArt(g.setArt(team,'hero','borrow'),'kit_hero_chest','guard'),'kit_hero_weapon','raise');
  } else team.twin=undefined;
  const weapon=team.inventory.find(i=>i.id==='kit_huangzhong_weapon');
  weapon.ruleId='return_arrow';
  weapon.baseStats.atk--;
  const variants=[undefined,...Object.keys(g.ARROW_VARIANTS)];
  const rows=variants.map(()=>({wins:0,active:0,flips:0,reversed:0,borrow:0,burial:0}));
  const duels={};
  for (let i=0;i<100;i++) {
    const seed=7+i*997;
    const p={...team,seed,huntSeeds:g.huntSeeds(seed)};
    let baseline;
    const winners=new Set();
    for(const [index,variant] of variants.entries()) {
      weapon.arrowVariant=variant;
      const b=g.createBattle(g.buildPlayerParty(p),seed+p.wins,0,{mixed:g.mixedHunt(p,lane),pressure:g.gearDungeonBattlePressure(lane),rollEncounterModifiers:true});
      g.prepareHuntTraits(p,b,lane);
      const end=g.runAutoBattle(b,p.seed);
      const won=end.status==='won';
      if (won) winners.add(variant);
      if (!index) baseline=won;
      const row=rows[index];
      row.wins+=Number(won);
      const active=end.events.some(e=>e.payload.actor==='黄忠' && e.payload.source==='return_arrow' && e.payload.extra);
      const arrows=end.events.filter(e=>e.payload.actor==='黄忠' && e.payload.source==='return_arrow');
      row.borrow+=Number(arrows.some(e=>e.payload.cause==='borrow'));
      row.burial+=Number(arrows.some(e=>e.payload.cause==='shade'));
      row.active+=Number(active);
      row.flips+=Number(!baseline && won);
      row.reversed+=Number(baseline && !won);
      if (!active) assert.equal(won,baseline,`未触发也改变胜负：${seed} ${variant}`);
    }
    if (winners.has('shadow') && !winners.has('requiem')) duels.千影胜殉爆败 ??= seed;
    if (winners.has('requiem') && !winners.has('shadow')) duels.殉爆胜千影败 ??= seed;
  }
  console.log(shadows?'影阵':'普通阵',Object.fromEntries(variants.map((v,i)=>[g.arrowName(v),rows[i]])),duels);
}
