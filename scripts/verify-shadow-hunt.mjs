import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import * as g from '../packages/game-core/dist/index.js';
const require=createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const {chromium}=require('playwright');
const out=resolve('docs/verification/2026-12-18-shadow');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const key='moyu-xiuxian-save-v4';
try {
  for(const width of [320,375]) {
    const page=await browser.newPage({viewport:{width,height:720}});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https:\/\/fonts\./,route=>route.abort());
    const start=g.skipPrologueToMainline(g.createInitialPlayer(2001));
    const p=g.setArt({...start,twin:{learned:['regen']}},'hero','borrow');
    await page.addInitScript(({key,p})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(p));},{key,p});
    const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
    const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const shot=async name=>{
      await page.screenshot({path:resolve(out,`${name}-${width}.png`),animations:'disabled'});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    };
    const visit=async()=>{
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      await click('历练');await click('副本');
      await page.locator('.master-scroll>summary').click();
    };
    try {
      await visit();await click(/教还阳/);
      await shot('teach');
      await click(/^连刷 5 场/);await click(/跳过整批/);
      await page.getByText(/双招已成/).first().waitFor();
      const saved=await read();
      assert.deepEqual(saved.twin.disciple.skills,['raise','borrow']);
      assert.equal(saved.stamina,50);
      await page.reload({waitUntil:'domcontentloaded'});
      await page.getByText(/双招已成/).first().waitFor();
      const back=page.getByRole('button',{name:/返回副本|返回历练|回到副本|返回猎装|回副本|返回$/}).filter({visible:true});
      if(await back.count()) await back.first().click();
      else await click('历练');
      await page.locator('.master-scroll>summary').click();
      await shot('boss');
      await click(/挑战首领/);
      await page.getByText(/不死千面侯/).filter({visible:true}).first().waitFor();
      await shot('battle');
      await click(/跳过/);
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).battleSession?.phase==='settled',key);
      const result=await read();
      assert.equal(result.stamina,40);assert.equal(result.twin.disciple,undefined);
      assert.equal(result.battleSession.battle.status,'won');
      await shot('result');
      assert.deepEqual(errors,[]);
      console.log(width,'通过',result.battleSession.settlement.equipment.inheritance??'未出传承');
    } catch(e) {console.error(errors,(await page.locator('body').innerText()).slice(-1200));throw e;}
    finally {await page.close();}
  }
  // 用固定种子验证传承展示与装备入袋，不改变游戏概率。
  const page=await browser.newPage({viewport:{width:320,height:720}});
  try {
    const disciple={skills:['raise','borrow'],wins:0};
    const seed=Array.from({length:500},(_,i)=>i+1).find(n=>g.rollLegacy(disciple,n,0)==='soul');
    assert.ok(seed,'未找到借尸还魂种子');
    const p=g.setArt({...g.skipPrologueToMainline(g.createInitialPlayer(seed)),seed,wins:0,twin:{learned:['regen'],disciple}},'hero','borrow');
    const battle=g.createBattle(g.buildPlayerParty(p),seed,g.pickEncounterIndex(g.TWIN.source,p.encounterIndex),{pressure:g.gearDungeonBattlePressure(g.TWIN.source)});
    const started=g.startBattleSession(p,battle,{id:'master',source:'dungeon',dungeonId:g.TWIN.source,returnTo:'trials',challenge:true,mirror:true});
    assert.ok(started.ok,started.message);
    const settled=g.settleBattleSession(started.state,g.runAutoBattle(started.state.battleSession.battle,seed),'master').state;
    const loot=settled.battleSession.settlement.equipment;
    assert.equal(loot?.inheritance,'soul');
    assert.equal(settled.battleSession.mirrorOffers[0].alternative.inheritance,'soul');
    assert.equal(settled.inventory.find(i=>i.id===loot.id)?.inheritance,'soul');
    await page.route(/^https:\/\/fonts\./,route=>route.abort());
    await page.addInitScript(({key,p})=>{localStorage.setItem(key,JSON.stringify(p));},{key,p:settled});
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
    await page.getByText(/传承 · 借尸还魂/).filter({visible:true}).first().waitFor({timeout:5000});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:resolve(out,'inheritance-320.png'),animations:'disabled'});
    console.log('传承展示通过',seed,loot.inheritance,loot.name);
  } finally {await page.close();}
} finally {await browser.close();}
