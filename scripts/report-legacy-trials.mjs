import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

// 同一场只改胸甲传承，保留底材、原有赋予、敌阵和随机数。
const dungeons = g.GEAR_DUNGEON_DEFS.filter(d=>d.tier==='normal');
const teams = [
  ['双人同列',{hero:2,huangzhong:8}],
  ['双人同排',{hero:2,huangzhong:3}],
  ['治疗分列',{hero:2,zhinu:5,huangzhong:7}],
];
const trials = Number(process.argv[2] ?? 20);
const focus = process.argv.includes('--guards');
// 只在本次报告进程内还原旧参数，不修改正式战斗和存档。
if (process.argv.includes('--original')) {
  const {guard}=g.LEGACIES.soul.hooks;
  g.LEGACIES.soul.hooks.guard=(owner,target)=>{
    const result=guard(owner,target);
    return result && {...result,hp:1};
  };
  delete g.LEGACIES.burial.hooks.onShadowKill;
}
const pressure = process.argv.includes('--row') ? 'row_front' : process.argv.includes('--single') ? 'single' : undefined;
if (pressure) console.log('仅模拟：敌方伤害技能目标改为',pressure);
if (focus) teams.push(['双人前后相邻',{hero:2,huangzhong:5}]);
const keys = focus ? ['burial','soul'] : Object.keys(g.LEGACIES);
const rows = [];
let fights = 0;
for (const [name,formation] of teams) {
  const p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p.chapterCleared=10;
  p.formation=formation;
  for (const id in formation) p.roster[id]={...g.defaultProgress(id),owned:true,level:5};
  p.twin={learned:['regen']};
  const ready=g.setArt(g.setArt(p,'hero','borrow'),'kit_hero_chest','guard');
  if (formation.zhinu) {
    const chest=structuredClone(ready.inventory.find(i=>i.id==='kit_hero_chest'));
    chest.id='control_chest';
    ready.inventory.push(chest);
    ready.characterEquip.zhinu={chest:chest.id};
  }
  for (const dungeon of dungeons) {
    const group = keys.map(key=>({name,id:dungeon.id,key,flip:0,loss:0,faster:0,slower:0,saved:0,
      active:0,procs:0,rescued:0,shields:0,remaining:0,intercepts:0}));
    for(let i=0;i<trials;i++) {
      const seed=7+i*997;
      const state={...ready,seed,huntSeeds:g.huntSeeds(seed)};
      const index=g.pickUnlockedEncounterIndex(state,dungeon.id,i);
      function run(legacy) {
        const holder=legacy==='bone' && formation.zhinu ? 'zhinu':'hero';
        const itemId=state.characterEquip[holder].chest;
        const player={...state,inventory:state.inventory.map(item=>item.id===itemId ? {...item,inheritance:legacy}:item)};
        const battle=g.buildBagTrialOpening(player,dungeon.id,index);
        assert.ok(battle,dungeon.id);
        const opened=g.startBattleSession(player,battle,{id:'control',source:'dungeon',returnTo:'trials',dungeonId:dungeon.id});
        assert.ok(opened.ok,opened.message);
        const start=opened.state.battleSession.battle;
        if (pressure) for (const enemy of start.enemy.units) {
          if (enemy.skill.tags.includes('damage')) enemy.skill={...enemy.skill,targetPattern:pressure};
        }
        const end=g.runAutoBattle(start,seed);
        fights++;
        const bodies=end.player.units.filter(u=>!u.shadeOf && g.isLiving(u));
        return {won:end.status==='won',turns:end.turn,alive:bodies.length,bodies,end};
      }
      const before=run();
      for(const row of group) {
        const after=run(row.key);
        if (focus) {
          const hero=after.end.player.units.find(u=>u.isHero);
          const events=after.end.events.filter(e=>e.payload.actorUid===hero.uid);
          const triggers=events.filter(e=>e.payload.art===row.key || e.payload.source===row.key);
          const targets=new Set(triggers.map(e=>e.payload.targetUid));
          row.active+=Number(!!triggers.length);
          row.procs+=triggers.length;
          row.intercepts+=events.filter(e=>['guard','soul'].includes(e.payload.art)).length;
          // UID 只在一场内有效。跨场用唯一上阵的角色模板比较。
          row.rescued+=after.bodies.filter(u=>targets.has(u.uid) && !before.bodies.some(b=>b.templateId===u.templateId)).length;
          row.shields+=triggers.filter(e=>e.code==='shield_gain').reduce((n,e)=>n+e.payload.amount,0);
          row.remaining+=after.end.player.units.filter(u=>targets.has(u.uid)).reduce((n,u)=>n+u.shield,0);
        }
        if (before.won!==after.won) row[after.won?'flip':'loss']++;
        else if(before.won) {
          if(after.turns!==before.turns) row[after.turns<before.turns?'faster':'slower']++;
          else if(after.alive>before.alive) row.saved++;
        }
      }
    }
    rows.push(...group);
  }
}
console.log('总场次',fights,'每件对照',trials*dungeons.length*teams.length);
for (const key of keys) {
  const definition=g.LEGACIES[key];
  const matches=rows.filter(row=>row.key===key);
  const sum=k=>matches.reduce((n,r)=>n+r[k],0);
  const score=r=>r.flip+r.faster+r.saved;
  const best=matches.sort((a,b)=>score(b)-score(a))[0];
  console.log(definition.name,...['flip','loss','faster','slower','saved'].map(k=>`${k}:${sum(k)}`),
    score(best)?`${best.id} ${best.name} ${score(best)}/${trials}`:'未见收益');
  if (focus) for (const [name] of teams) {
    const subset=matches.filter(row=>row.name===name);
    const fields=['active','procs','intercepts','rescued','flip','loss','saved',...(key==='burial'?['shields','remaining']:[])];
    console.log(name,...fields.map(k=>`${k}:${subset.reduce((n,r)=>n+r[k],0)}`));
  }
}
