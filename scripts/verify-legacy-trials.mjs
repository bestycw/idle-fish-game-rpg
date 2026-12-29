import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import * as g from '../packages/game-core/dist/index.js';

const require=createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const {chromium}=require('playwright');
const guards=process.argv.includes('--guards');
const out=resolve(guards?'docs/verification/2026-12-21-damage-curve':'docs/verification/2026-12-21-legacy-trials');
await mkdir(out,{recursive:true});
const key='moyu-xiuxian-save-v4';
function soulTrial() {
  const p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p.seed=16956;
  p.huntSeeds=g.huntSeeds(p.seed);
  p.encounterIndex=13;
  p.chapterCleared=10;
  p.formation={hero:2,huangzhong:3};
  for (const id in p.formation) p.roster[id]={...g.defaultProgress(id),owned:true,level:5};
  p.twin={learned:['regen']};
  const item={...structuredClone(p.inventory.find(i=>i.id==='kit_hero_chest')),id:'trial-soul',inheritance:'soul'};
  p.inventory.push(item);
  const ready=g.setArt(g.setArt(p,'hero','borrow'),'kit_hero_chest','guard');
  const assigned=g.setArt(g.equipItem(ready,item.id,'hero'),item.id,'guard');
  return {item,save:g.equipItem(assigned,'kit_hero_chest','hero'),triggers:1};
}
function volleyTrial() {
  const player=g.skipPrologueToMainline(g.createInitialPlayer(2001));
  player.seed=23;
  player.chapterCleared=10;
  player.twin={learned:['regen'],twists:['lastShot'],disciple:{skills:[...g.lessons],wins:0}};
  const hero=g.setArt(player,'hero','borrow');
  const id=g.TWIN.source;
  const b=g.createBattle(g.buildPlayerParty(hero),hero.seed,g.pickUnlockedEncounterIndex(hero,id,0),{
    pressure:g.gearDungeonBattlePressure(id),rollEncounterModifiers:true,
  });
  const start=g.startBattleSession(hero,b,{id:'boss',source:'dungeon',returnTo:'trials',dungeonId:id,challenge:true});
  assert.ok(start.ok);
  const end=g.runAutoBattle(start.state.battleSession.battle,hero.seed);
  const reward=g.settleBattleSession(start.state,end,'boss').state;
  const item=reward.battleSession.settlement.equipment;
  assert.equal(item.inheritance,'volley');
  return {item,save:g.clearBattleSession(reward),triggers:3};
}
const {item,save,triggers}=guards?soulTrial():volleyTrial();
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  for (const [width,height] of [[320,640],[375,667],[812,375],[1280,800]]) {
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https:\/\/fonts\./,r=>r.abort());
    page.setDefaultTimeout(5000);
    const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const enter=async()=>{
      await page.getByRole('button',{name:'历练',exact:true}).click();
      const dungeon=page.getByLabel('猎装秘境',{exact:true});
      await dungeon.locator('.stage-dungeon-row').nth(3).click();
      await dungeon.getByRole('button',{name:/^布阵/}).click();
      await page.locator('.night-prep').waitFor();
    };
    try {
      await page.addInitScript(({key,save})=>{
        if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(save));
      },{key,save});
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      await enter();
      const panel=page.locator('.night-bag-trial');
      const before=await read();
      await panel.getByRole('button',{name:'试配行囊'}).click();
      const equip=panel.getByRole('button',{name:'确认穿戴给主角'});
      await equip.waitFor();
      assert.match(await panel.innerText(),/本场可翻盘/);
      assert.ok((await panel.innerText()).includes(`${g.LEGACIES[item.inheritance].name}触发 ${triggers} 次`));
      if (guards) assert.match(await panel.innerText(),/参考分 0/);
      assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+1));
      const preview=await read();
      for(const field of ['stamina','inventory','characterEquip','formation','wins','seed']) assert.deepEqual(preview[field],before[field]);
      await panel.evaluate(el=>el.scrollIntoView({block:'center'}));
      await page.screenshot({path:resolve(out,`trial-${width}.png`),animations:'disabled'});
      await equip.click();
      await page.waitForFunction(({key,id})=>JSON.parse(localStorage.getItem(key)).characterEquip.hero.chest===id,{key,id:item.id});
      await page.reload({waitUntil:'domcontentloaded'});
      await enter();
      assert.equal((await read()).characterEquip.hero.chest,item.id);
      await page.locator('.night-actions').getByRole('button',{name:/^开始战斗/}).click();
      await page.getByRole('button',{name:'跳过',exact:true}).click();
      await page.locator('.night-result').waitFor();
      const final=await read();
      assert.equal(final.battleSession.dungeonId,'gear_spirit_gate');
      assert.equal(final.battleSession.battle.status,'won');
      assert.equal(final.battleSession.battle.turn,25);
      const battle=final.battleSession.battle;
      const hero=battle.player.units.find(u=>u.isHero);
      const effects=battle.events.filter(({payload:p})=>p.actorUid===hero.uid &&
        (guards?p.art==='soul':p.source==='volley'));
      assert.equal(effects.length,triggers);
      if (guards) {
        const ally=battle.player.units.find(u=>u.templateId==='huangzhong');
        const guard=effects[0];
        assert.equal(guard.payload.targetUid,ally.uid);
        assert.equal(guard.payload.retainedHp,Math.floor(ally.maxHp*.3));
        assert.ok(g.isLiving(ally));
      }
      assert.equal(final.stamina,before.stamina-g.staminaCostForDungeon('gear_spirit_gate'));
      assert.deepEqual(errors,[]);
      console.log(width,'试配、穿戴、刷新、正式翻盘通过');
    } catch(error) {
      console.error(errors,(await page.locator('body').innerText()).slice(-600));
      throw error;
    } finally {await page.close();}
  }
} finally {await browser.close();}
