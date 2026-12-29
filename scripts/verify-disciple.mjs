import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
import * as g from '../packages/game-core/dist/index.js';

const require=createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const {chromium}=require('playwright');
const out=resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-21-disciple');
await mkdir(out,{recursive:true});
const key='moyu-xiuxian-save-v4';
function failedChallenge() {
  const player=g.skipPrologueToMainline(g.createInitialPlayer(2001));
  player.formation={hero:2};
  player.twin={learned:['regen'],twists:['lastShot'],disciple:{skills:[...g.lessons],wins:0}};
  const ready=g.setArt(player,'hero','borrow');
  const id=g.TWIN.source;
  for(let seed=1;seed<=100;seed++){
    const battle=g.createBattle(g.buildPlayerParty(ready),seed,g.pickUnlockedEncounterIndex(ready,id,0),{
      pressure:g.gearDungeonBattlePressure(id),rollEncounterModifiers:true,
    });
    const open=g.startBattleSession({...ready,seed},battle,{id:'lost',source:'dungeon',returnTo:'trials',dungeonId:id,challenge:true});
    assert.ok(open.ok,open.message);
    const end=g.runAutoBattle(open.state.battleSession.battle,seed);
    if(end.status==='lost' && g.discipleDefeatHint(end)) return g.settleBattleSession(open.state,end,'lost').state;
  }
  throw Error('未找到噬影败局');
}
const defeat=failedChallenge();
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  for(const [width,height] of [[320,640],[375,667],[812,375],[1280,800]]) {
    const page=await browser.newPage({viewport:{width,height}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    await page.route(/^https:\/\/fonts\./,r=>r.abort());
    const p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
    p.seed=33;
    p.twin={learned:['regen'],twists:['lastShot'],disciple:{skills:['raise','borrow'],wins:4}};
    const initial=g.setArt(p,'hero','lastShot');
    await page.addInitScript(({key,initial})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(initial));},{key,initial});
    const button=name=>page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first();
    const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const snap=async name=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
        [...document.querySelectorAll('.master-scroll,.master-scroll summary,.master-scroll button,.night-reveal')].every(el=>el.scrollWidth<=el.clientWidth+1)));
      await page.screenshot({path:resolve(out,`${name}-${width}.png`),animations:'disabled'});
    };
    try {
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      await button(/^开打 · 10体力/).click();
      await button('跳过').click();
      await page.getByText(/三招已成/).filter({visible:true}).first().waitFor();
      const saved=await read();
      assert.deepEqual(saved.twin.disciple.skills,['raise','borrow','lastShot']);
      assert.equal(saved.battleSession.battle.events.filter(e=>e.payload.source==='training').length,1);
      await page.reload({waitUntil:'domcontentloaded'});
      await page.getByText(/三招已成/).filter({visible:true}).first().waitFor();
      await button('返回冒险').click();
      await button('历练').click();
      await button('副本').click();
      await page.locator('.master-scroll>summary:visible').click();
      assert.match(await page.locator('.master-exposure:visible').innerText(),/主角 6 影暴露，预计反噬 18%/);
      const loot=page.locator('.master-loot>summary:visible');
      assert.match(await loot.innerText(),/60%.*6.*10%/);
      await loot.click();
      await page.getByText('万魂归阵',{exact:true}).filter({visible:true}).first().waitFor();
      await loot.click();
      await button(/挑战首领/).scrollIntoViewIfNeeded();
      assert.equal(await button(/挑战首领/).evaluate(el=>getComputedStyle(el).color),'rgb(25, 35, 36)');
      await snap('boss');
      await button(/挑战首领/).click();
      await button('跳过').click();
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).battleSession?.phase==='settled',key);
      const result=await read();
      assert.equal(result.stamina,80);
      assert.equal(result.twin.disciple,undefined);
      assert.equal(result.battleSession.battle.status,'won');
      const item=result.battleSession.settlement.equipment;
      assert.equal(item.inheritance,'volley');
      await page.reload({waitUntil:'domcontentloaded'});
      await page.getByText(/传承 · 万魂归阵/).filter({visible:true}).first().waitFor();
      assert.ok((await page.locator('.night-reveal:visible').allTextContents()).some(t=>t.includes(item.name)));
      assert.equal((await read()).inventory.filter(i=>i.id===item.id && i.inheritance==='volley').length,1);
      await snap('loot');
      for(const stamina of [0,20]) {
        await page.evaluate(({key,save})=>localStorage.setItem(key,JSON.stringify(save)),{key,save:{...defeat,stamina,staminaUpdatedAt:Date.now()}});
        await page.reload({waitUntil:'domcontentloaded'});
        await page.getByText(/让伙伴分守不同纵列/).first().waitFor();
        await button('重整再战').click();
        await page.getByRole('heading',{name:'万魂侯',exact:true}).first().waitFor();
        if (!stamina) {
          assert.ok(await button(/体力不足/).isDisabled());
          assert.equal(await button(/开始拾遗/).count(),0);
          continue;
        }
        await snap('retry');
        await button(/挑战首领 · 体力/).click();
        await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).battleSession?.challenge===true,key);
        const retried=await read();
        assert.equal(retried.stamina,10);
        assert.deepEqual(retried.battleSession.master,defeat.battleSession.master);
        assert.notEqual(retried.battleSession.id,'lost');
        assert.ok(retried.battleSession.battle.enemy.units.some(u=>u.name==='万魂侯'));
      }
      assert.deepEqual(errors,[]);
      console.log(width,'通过',item.inheritance);
    } catch(e) {console.error(errors,(await page.locator('body').innerText()).slice(-800));throw e;}
    finally {await page.close();}
  }
} finally {await browser.close();}
