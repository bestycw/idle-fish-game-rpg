import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import * as game from '../packages/game-core/dist/index.js';
import {regionalGrowthJourney} from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/art-slots');
await mkdir(out,{recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true});
const key = 'moyu-xiuxian-save-v4';
try {
  for (const [seed,width,art,name] of [[30914,320,'再生','同根'],[63815,375,'连锁','合雷']]) {
    const p=regionalGrowthJourney(seed).fullPartyEntries[3];
    assert.equal(Object.keys(p.formation).length,5);
    p.staminaUpdatedAt=Date.now();
    const page=await browser.newPage({viewport:{width,height:720}});
    page.setDefaultTimeout(6500);
    await page.route(/^https:\/\/fonts\./,route=>route.abort());
    await page.addInitScript(({key,p})=>{if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(p));},{key,p});
    const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
    await click('历练');
    await page.getByRole('tab',{name:'困难',exact:true}).click();
    await click(/^布阵/);
    const panel=page.locator('.night-prep .twin-panel');
    await panel.locator('.twin-head').click();
    for (const slot of ['人物','胸甲']) {
      await click(`主角${slot} · ＋`);
      if (slot==='胸甲') assert.ok((await panel.locator('.art-picker').innerText()).includes(name));
      await click(`主角${slot}赋予${art}`);
    }
    assert.equal(await panel.locator('.art-grid .art-pair').innerText(),name);
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await panel.screenshot({path:resolve(out,`pair-${width}.png`),animations:'disabled'});
    await panel.locator('.twin-head').click();
    await click(/^开始战斗/);
    await click(/^跳过$/);
    const report=page.locator('.twin-report summary');
    const text=await report.innerText();
    assert.ok(text.includes(`【${name}】`),text);
    await page.reload({waitUntil:'domcontentloaded'});
    assert.equal(await report.innerText(),text);
    console.log(width,seed,text);
    await page.close();
  }
  for (const [width,height] of [[320,640],[375,812],[812,375],[1280,800]]) {
    const page = await browser.newPage({viewport:{width,height}});
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https:\/\/fonts\./,route=>route.abort());
    const p = game.skipPrologueToMainline(game.createInitialPlayer(2001));
    p.twin = { learned:['regen','chain'], binding:{kind:'person',id:'hero',trait:'regen'},
      arts:[{key:'reflect',id:p.characterEquip.hero.weapon}], foldStone:'stored' };
    await page.addInitScript(({key,p})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(p));},{key,p});
    const click = name=>page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
    const read = ()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const panel = page.locator('.twin-panel');
    const prep = async ()=>{
      await click('历练');
      await click('副本');
      await click(/^布阵/);
      await panel.locator('.twin-head').click();
    };
    const fits = async ()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
      [...document.querySelectorAll('.twin-panel,.art-grid,.art-picker,.twin-report')].every(e=>e.scrollWidth<=e.clientWidth+1)));
    try {
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      await prep();
      await click('黄忠人物 · ＋');
      await click('黄忠人物赋予连锁');
      await click('主角胸甲 · ＋');
      assert.match(await panel.locator('.art-picker').innerText(),/同根 · 需同排队友/);
      await click('主角胸甲赋予再生');
      assert.equal(await panel.locator('.art-grid .art-pair').innerText(),'需同排队友');
      await click('主角人物 · 再生');
      await fits();
      if (width<=375) await panel.screenshot({path:resolve(out,`slots-${width}.png`),animations:'disabled'});
      await click('主角人物赋予借影');
      assert.equal(await panel.locator('.art-grid .art-pair').count(),0);
      const saved = await read();
      assert.equal(saved.twin.binding,undefined);
      assert.equal(saved.twin.arts.length,4);
      assert.equal(game.artOn(saved,'hero'),'borrow');
      assert.equal(game.artOn(saved,'huangzhong'),'chain');
      assert.equal(game.artOn(saved,p.characterEquip.hero.weapon),'reflect');
      assert.equal(game.artOn(saved,p.characterEquip.hero.chest),'mend');
      await click('主角人物 · 借影');
      await click('主角人物解除借影');
      assert.equal((await read()).twin.arts.length,3);
      await click('主角人物 · ＋');
      await click('主角人物赋予再生');
      await click(/^开始战斗/);
      await click(/^跳过$/);
      await panel.locator('.twin-report').waitFor();
      await fits();
      await page.reload({waitUntil:'domcontentloaded'});
      await panel.locator('.twin-report summary').click();
      assert.match(await panel.locator('.twin-report summary').innerText(),/黄忠连锁/);
      const text = await panel.locator('.twin-report').innerText();
      assert.match(text,/黄忠.*连锁/);
      assert.match(text,/主角胸甲.*再生/);
      const end = await read();
      assert.equal(end.twin.arts.length,4);
      assert.equal(end.stamina,90);
      assert.equal(end.battleSession.battle.twins.length,3);
      await fits();
      assert.deepEqual(errors,[]);
      console.log(width,height,text);
    } catch(e) {
      console.error(errors,(await page.locator('body').innerText()).slice(-1000));
      throw e;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
