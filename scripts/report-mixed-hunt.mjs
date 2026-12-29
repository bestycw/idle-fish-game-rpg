import assert from 'node:assert/strict';
import * as g from '../packages/game-core/dist/index.js';

const wall = 'gear_break_wall';
const lane = 'gear_arrow_lane';
const fresh = seed => g.skipPrologueToMainline(g.createInitialPlayer(seed));
function fixture(seed, id) {
  if (id === wall) return fresh(seed);
  const p = fresh(2001);
  p.seed = seed;
  p.huntSeeds = g.huntSeeds(seed);
  p.twin = { learned:['regen'] };
  p.formation = {hero:2,huangzhong:8};
  for (const key of Object.keys(p.formation)) p.roster[key].level = 5;
  return g.setArt(g.setArt(g.setArt(p,'hero','borrow'),'kit_hero_chest','guard'),'kit_hero_weapon','raise');
}
function fight(p,id,enabled,remaining) {
  const b = g.createBattle(g.buildPlayerParty(p),p.seed+p.wins,g.pickEncounterIndex(id,p.encounterIndex),{
    mixed:g.mixedHunt(p,id,enabled),pressure:g.gearDungeonBattlePressure(id),rollEncounterModifiers:true,
  });
  const start = g.startBattleSession(p,b,{source:'dungeon',dungeonId:id,id:`hunt-${p.wins}`,returnTo:'trials',repeatRemaining:remaining});
  assert.ok(start.ok,start.message);
  const session = start.state.battleSession;
  const end = g.runAutoBattle(session.battle,session.seed);
  return g.settleBattleSession(start.state,end,session.id).state;
}
for (const id of [wall,lane]) {
  const shapes = new Set(), sizes = {};
  let linked = 0;
  for (let i=0;i<1000;i++) {
    const m = g.mixedHunt({seed:7+i*997},id);
    assert.equal(new Set(m.enemies.map(u=>u.slot)).size,m.enemies.length);
    const key = mirror => m.enemies.map(u=>{
      const slot = mirror ? u.slot+2-2*((u.slot-1)%3) : u.slot;
      return [slot,u.job,u.skillId,!!u.startShield,u.slot===m.archer].join(':');
    }).sort().join(',');
    shapes.add([key(true),key(false)].sort()[0]);
    sizes[m.enemies.length] = (sizes[m.enemies.length]??0)+1;
    linked += Number(!!m.archer);
  }
  console.log(id,{去镜像阵型:shapes.size,人数:sizes,应弦阵:linked});
  for (const enabled of [false,true]) {
    let wins=0, runs=0, complete=0, turns=0, timeouts=0, drops=0, rules=0, casts=0;
    const interruptions=[0,0,0,0,0];
    let recoverable=0, middle=0, winningSlots=0, directed=0, directedWins=0;
    for (let i=0;i<100;i++) {
      let p = fixture(7+i*997,id);
      for (let j=0;j<5;j++) {
        const old = p.inventory.length;
        p = fight(p,id,enabled,4-j);
        const b = p.battleSession.battle;
        runs++; turns+=b.turn;
        casts+=Number(b.events.some(e=>e.payload.source==='return_arrow'));
        if (b.status !== 'won') {
          interruptions[j]++;
          timeouts+=Number(b.events.some(e=>e.payload.reason==='timeout'));
          if (enabled && id===lane) {
            // 每次都从失败档重新试，主角不动，不靠累计奖励或重新抽敌阵。
            const winsAt=g.ALL_SLOTS.filter(slot=>slot!==2 && slot!==8).filter(slot=>{
              const replay=fight(g.placeUnit(p,'huangzhong',slot),id,true,0).battleSession.battle;
              assert.deepEqual(replay.mixed,b.mixed);
              return replay.status==='won';
            });
            recoverable+=Number(winsAt.length>0);
            middle+=Number(winsAt.some(slot=>slot>=4 && slot<=6));
            winningSlots+=winsAt.length;
            const hint=g.battleRecovery(p,b).actions.find(a=>a.kind==='formation')?.detail ?? '';
            const target=hint.match(/移到(\d)号/);
            if (target) {
              directed++;
              directedWins+=Number(winsAt.includes(Number(target[1])));
            }
            if (!winsAt.length) {
              const heroWins=g.ALL_SLOTS.filter(slot=>slot!==2 && slot!==8).flatMap(slot=>{
                const replay=fight(g.placeUnit(p,'hero',slot),id,true,0).battleSession.battle;
                assert.deepEqual(replay.mixed,b.mixed);
                return replay.status==='won' ? [[slot,replay.turn]] : [];
              });
              console.log('黄忠单人换位未解',7+i*997,j+1,'改移主角（格号、回合）',heroWins);
            }
          }
          break;
        }
        drops+=p.inventory.length-old;
        rules+=p.inventory.slice(old).filter(u=>u.ruleId).length;
        wins++; if(j===4) complete++;
      }
    }
    console.log(enabled?'混编':'固定',{五连完走:complete,中断场次:interruptions,胜场:wins,总场:runs,超时:timeouts,
      平均回合:+(turns/runs).toFixed(2),每百体装备:+(drops*10/runs).toFixed(2),回射场次:casts,应弦武器:rules});
    if (enabled && id===lane) console.log('落鸦首败，仅移动黄忠',{首败:100-complete,可翻盘:recoverable,中排可翻盘:middle,胜利站位数:winningSlots,明确格号:directed,按格获胜:directedWins});
  }
  let p=fixture(54,id);
  if (id===lane) {
    for (const slot of [8,7,9,3]) {
      const b=fight(g.placeUnit(p,'huangzhong',slot),id,true,0).battleSession.battle;
      console.log('种子54 黄忠',slot,b.status,b.turn);
    }
  }
  let seen=0,got=0;
  let adjusted=false;
  for(let i=1;i<=100;i++) {
    p=fight({...p,stamina:100},id,true,0);
    const s=p.battleSession;
    if(id===lane && !adjusted && s.battle.status==='lost') {
      adjusted=true;
      p=g.placeUnit(p,'huangzhong',7);
      console.log('首次失败后移到7号',i);
    }
    if (s.battle.mixed.archer && !seen) seen=i;
    if (s.ruleTrials?.length && !got) got=i;
    if ([10,30,100].includes(i)) console.log(id,i,{胜:p.wins,首遇:seen,首获:got,应弦武器:p.inventory.filter(u=>u.ruleId).length});
  }
}

// 隔离变量：同一把武器，只减少一点攻击并加应弦；另跑同属性无应弦作为负对照。
const test = fixture(7,lane);
test.twin=undefined;
test.inventory.find(i=>i.id==='kit_hero_chest').effectAffixId='fx_start_shield';
const worn=test.inventory.find(i=>i.id==='kit_huangzhong_weapon');
const rule={...worn,id:'test_arrow',baseStats:{...worn.baseStats,atk:worn.baseStats.atk-1},ruleId:'return_arrow'};
test.inventory.push(rule);
console.log('对照武器参考分差',g.equipmentFitPreview(test,'huangzhong',rule.id).powerDelta);
let runs=[];
for(let i=0;i<100;i++) {
  const seed=7+i*997;
  const old={...test,seed,huntSeeds:g.huntSeeds(seed)};
  const next=g.equipItem(old,rule.id,'huangzhong');
  const inert={...next,inventory:next.inventory.map(u=>u===rule?{...rule,ruleId:undefined}:u)};
  const moved=g.placeUnit(next,'huangzhong',7);
  const outcomes=[old,next,inert,moved].map(p=>fight(p,lane,true,0).battleSession.battle);
  runs.push({seed,win:outcomes.map(b=>Number(b.status==='won')),turns:outcomes.map(b=>b.turn),
    shots:outcomes[1].events.filter(e=>e.payload.source==='return_arrow'&&e.payload.actor==='黄忠').length});
}
console.log('原装/应弦/去应弦/应弦换位', [0,1,2,3].map(j=>runs.reduce((n,r)=>n+r.win[j],0)),
  '翻盘',runs.find(r=>!r.win[0]&&r.win[1]&&!r.win[2]&&r.shots),'反例',runs.find(r=>r.win[0]&&!r.win[1]));
