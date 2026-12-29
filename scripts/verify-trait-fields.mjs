import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import * as g from '../packages/game-core/dist/index.js';
const require=createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const {chromium}=require('playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
const out=resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-21-trait-fields');
await mkdir(out,{recursive:true});
const key='moyu-xiuxian-save-v4';
try {
  for(const [width,height] of [[320,640],[375,667],[812,375],[1280,800]]) {
    for(const [trait,route] of [['regen','乱阵'],['chain','落鸦']]) {
      const p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
      p.chapterCleared=10;
      p.twin={hasTwin:false,learned:['regen','chain']};
      p.formation={hero:2,huangzhong:7,tieguaili:8};
      for(const id in p.formation) p.roster[id]={...g.defaultProgress(id),owned:true,level:40};
      const page=await browser.newPage({viewport:{width,height}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(5000);
      await page.route(/^https:\/\/fonts\./,r=>r.abort());
      await page.addInitScript(({key,p})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(p));},{key,p});
      const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
      const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      const check=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
        [...document.querySelectorAll('.mirror-switch,.night-actions button,.art-picker,.twin-report')].every(el=>el.scrollWidth<=el.clientWidth+1)));
      try {
        await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
        await click('历练');
        await click('副本');
        await page.locator('.stage-dungeon-row').filter({hasText:route}).first().click();
        const field=page.locator('.mirror-switch:visible').filter({hasText:g.FIELDS[trait].name});
        await field.click();
        assert.equal(await field.getAttribute('aria-pressed'),'true');
        await check();
        if(width===375) await page.screenshot({path:resolve(out,`${trait}-375.png`),animations:'disabled'});
        await click(/^布阵/);
        assert.equal(await field.getAttribute('aria-pressed'),'true');
        await page.locator('.twin-head').click();
        for(const [cell,art] of [['主角人物','引雷'],['主角武器','引线'],['主角胸甲','返魂'],['铁拐李人物','回春'],['黄忠胸甲','导流']]) {
          await click(`${cell} · ＋`);
          await check();
          await click(`${cell}赋予${art}`);
        }
        await click(/^开始战斗/);
        await click('跳过');
        await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).battleSession?.phase==='settled',key);
        await page.reload({waitUntil:'domcontentloaded'});
        await page.locator('.result-stage').waitFor();
        const saved=await read();
        assert.equal(saved.twin.arts.length,5);
        assert.equal(saved.battleSession.battle.field.key,trait);
        assert.equal(saved.battleSession.battle.field.triggered,true);
        assert.equal(saved.stamina,90);
        assert.ok((await page.locator('body').innerText()).includes(g.FIELDS[trait].name));
        await check();
        assert.deepEqual(errors,[]);
        console.log(width,trait,saved.battleSession.battle.status);
      } catch(e) {
        console.log(errors,(await page.locator('body').innerText()).slice(-850));
        throw e;
      } finally {await page.close();}
    }
  }
} finally {await browser.close();}
