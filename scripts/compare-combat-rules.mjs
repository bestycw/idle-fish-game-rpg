import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as current from '../packages/game-core/dist/index.js';

assert.ok(process.argv[2], '请提供重构前编译产物 dist/index.js 的路径');
const baseline = await import(pathToFileURL(resolve(process.argv[2])).href);
assert.notEqual(baseline, current, '不能与当前模块自身比较');

function fight(g, plan, seed) {
  let p = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p.formation = { hero: 2, huangzhong: 7, tieguaili: 8 };
  p.twin = { learned: ['regen','chain'], twists: ['lastShot','torrent','circuit'] };
  for (const id in p.formation) p.roster[id] = {...g.defaultProgress(id),owned:true,level:5};
  for (const [id,key] of Object.entries(plan)) {
    p = g.setArt(p,p.characterEquip.hero[id] ?? id,key);
    assert.ok(p.twin.arts.some(a=>a.key===key),key);
  }
  const id = g.TWIN.source;
  const b = g.createBattle(g.buildPlayerParty(p),seed,g.pickUnlockedEncounterIndex(p,id,seed % 10),
    {pressure:g.gearDungeonBattlePressure(id),rollEncounterModifiers:true});
  g.prepareHuntTraits(p,b,id);
  const end = g.runAutoBattle(b,seed);
  return JSON.parse(JSON.stringify(end));
}

const plans = [
  {hero:'spark',weapon:'conduct',chest:'flow',tieguaili:'spring'},
  {hero:'circuit',weapon:'conduct',chest:'relay',tieguaili:'torrent'},
  {hero:'regen',chest:'mend',tieguaili:'regen',huangzhong:'chain'},
  {hero:'pursuit',chest:'protect',tieguaili:'spring',huangzhong:'borrow'},
  {hero:'lastShot',weapon:'raise',chest:'guard',tieguaili:'torrent'},
];
for (const plan of plans) {
  const counts = new Map();
  for (let n=0;n<100;n++) {
    const seed = 7+n*997;
    const before = fight(baseline,plan,seed);
    const after = fight(current,plan,seed);
    assert.deepEqual(after,before,`战斗快照不同：${JSON.stringify(plan)} seed=${seed}`);
    for (const {payload:{source}} of after.events) {
      if (source) counts.set(source,(counts.get(source) ?? 0)+1);
    }
  }
  console.log(Object.values(plan).join(' + '),'100 场一致',Object.fromEntries(counts));
}
