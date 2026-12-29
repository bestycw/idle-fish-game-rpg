import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
import * as g from '../packages/game-core/dist/index.js';

const require=createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const {chromium}=require('playwright');
const out=resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-21-trait-twists');
await mkdir(out,{recursive:true});
const key='moyu-xiuxian-save-v4';
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  for(const [width,height] of [[320,640],[375,667],[812,375],[1280,800]]) {
    for (const [seed,art,id,name] of [[33,'circuit','hero','主角'],[112,'lastShot','hero','主角'],[281,'torrent','tieguaili','铁拐李']]) {
      const p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
      p.seed=seed;
      p.twin={hasTwin:true,learned:['regen','chain']};
      p.formation={hero:2,huangzhong:7,tieguaili:8};
      for(const member in p.formation) p.roster[member]={...g.defaultProgress(member),owned:true,level:30};
      const page=await browser.newPage({viewport:{width,height}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(5000);
      await page.route(/^https:\/\/fonts\./,r=>r.abort());
      await page.addInitScript(({key,p})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(p));},{key,p});
      const button=label=>page.getByRole('button',{name:label,exact:typeof label==='string'}).filter({visible:true}).first();
      const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      const check=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
        [...document.querySelectorAll('.twin-head,.art-picker,.art-picker button,.twist-reveal,.twin-report')].every(el=>el.scrollWidth<=el.clientWidth+1)));
      try {
        await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
        await page.getByText(/盾鸣廊/).filter({visible:true}).first().waitFor();
        await button(/^开打 · 10体力/).click();
        await button('跳过').click();
        const title=new RegExp(`新变招.*${g.ARTS[art].name}`);
        await button(title).waitFor();
        assert.equal(g.artOn(await read(),id),undefined);
        await check();
        await page.reload({waitUntil:'domcontentloaded'});
        await button(title).click();
        await button(`${name}人物 · ＋`).click();
        await check();
        const pick=button(`${name}人物赋予${g.ARTS[art].name}`);
        await pick.scrollIntoViewIfNeeded();
        if(width===375 || width===1280) await page.screenshot({path:resolve(out,`${art}-${width}.png`),animations:'disabled'});
        await pick.click();
        await button(`${name}人物 · ${g.ARTS[art].name}`).waitFor();
        await button('再刷一把').click();
        await button('跳过').click();
        await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).battleSession?.phase==='settled',key);
        await page.reload({waitUntil:'domcontentloaded'});
        await page.locator('.result-stage').waitFor();
        const save=await read();
        assert.equal(g.artOn(save,id),art);
        assert.ok(save.battleSession.battle.player.units.find(u=>u.templateId===id).t3State[art]);
        assert.equal(save.stamina,80);
        assert.deepEqual(errors,[]);
        await check();
        console.log(width,art,save.battleSession.battle.status);
      } catch(e) {
        console.log(errors,(await page.locator('body').innerText()).slice(-800));
        throw e;
      } finally { await page.close(); }
    }
  }
} finally { await browser.close(); }
