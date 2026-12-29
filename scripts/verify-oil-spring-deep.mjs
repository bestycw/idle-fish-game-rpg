import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const {chromium}=require('playwright');
const key='moyu-xiuxian-save-v4', d='gear_oil_furnace', mutation='oil_spring_deep';
// 页面入口夹具使用已解锁地区；不把该夹具计入自然成长平衡样本。
const origin=regionalGrowthJourney(7).fullPartyEntries[3];
const player={...origin,worldProgress:{...origin.worldProgress,clearedRegions:[1,2,3,4]}};
const next=g.huntOpening(player,d,{huntMutation:mutation}).mixed;
assert.ok(next);
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  for(const width of [320,375]) {
    const page=await browser.newPage({viewport:{width,height:720},reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const read=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
    const noOverflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
      [...document.querySelectorAll('.night-scroll,.night-pressure,.mirror-switch')].every(el=>el.scrollWidth<=el.clientWidth+1));
    try {
      await page.route(/^https:\/\/fonts\./,route=>route.abort());
      await page.addInitScript(({key,player})=>{
        if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(player));
      },{key,player});
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      await click('历练');
      await click('油火井');
      await page.getByRole('tab',{name:'困难',exact:true}).click();
      const toggle=page.getByRole('button',{name:'回春深井',exact:true});
      assert.equal(await toggle.getAttribute('aria-pressed'),'false');
      assert.match(await toggle.innerText(),/12%.*引泉甲/);
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-pressed'),'true');
      assert.match(await page.locator('.night-next-rank').innerText(),new RegExp(`${next.name} ${next.enemies.length}人`));
      await page.locator('.night-drops > summary').click();
      assert.match(await page.locator('.night-drops').innerText(),/油火·引泉甲.*不增加件数/);
      assert.ok(await noOverflow(),'副本页不得横向溢出');
      await click(/^布阵/);
      const hint=page.getByLabel('异变敌情');
      assert.match(await hint.innerText(),new RegExp(`${next.leader}号主医.*回春深井`));
      assert.ok(await noOverflow(),'布阵页不得横向溢出');
      const before=await read();
      await click(/^开始战斗/);
      await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).battleSession?.phase==='running',key);
      const active=await read();
      assert.equal(active.battleSession.huntMutation,mutation);
      assert.deepEqual(active.battleSession.battle.mixed,next);
      assert.equal(active.battleSession.battle.enemy.units.length,next.enemies.length);
      assert.equal(active.stamina,before.stamina-g.staminaCostForDungeon(d));
      await click('跳过');
      await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).battleSession?.phase==='settled',key);
      const done=await read();
      await page.reload();
      await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).battleSession?.phase==='settled',key);
      for(const field of ['inventory','wins','stamina','huntRetries']) assert.deepEqual((await read())[field],done[field]);
      assert.deepEqual(errors,[]);
      console.log(`${width} 像素：独立开关、掉落说明、预览、布阵与开战一致，刷新不重复结算。`);
    } finally {await page.close();}
  }
} finally {await browser.close();}
