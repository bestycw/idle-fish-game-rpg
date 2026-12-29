import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {mkdir} from 'node:fs/promises';
import * as g from '../packages/game-core/dist/index.js';

const require=createRequire(process.env.VERIFY_NODE_MODULES?resolve(process.env.VERIFY_NODE_MODULES,'package.json'):import.meta.url);
const {chromium}=require('playwright');
const out=resolve('docs/verification/2026-12-21-hunt-pressure');
await mkdir(out,{recursive:true});
const p=g.skipPrologueToMainline(g.createInitialPlayer(2001));
Object.assign(p,{chapterCleared:10,seed:2998,huntSeeds:g.huntSeeds(2998),formation:{hero:2,huangzhong:8},twin:{learned:['regen']}});
for (const id in p.formation) p.roster[id].level=5;
const player=g.setArt(g.setArt(p,'hero','borrow'),'kit_hero_chest','guard');
const key='moyu-xiuxian-save-v4';
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  for(const [width,height,move] of [[375,667,false],[320,640,true],[375,667,true],[812,375,true],[1280,800,true]]) {
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route(/^https:\/\/fonts\./,r=>r.abort());
    await page.addInitScript(({player,key})=>localStorage.setItem(key,JSON.stringify(player)),{player,key});
    await page.goto(process.env.VERIFY_GAME_URL??'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
    const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
    const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    await click('历练');
    await click(/落鸦/);
    await click(/^布阵/);
    const line=page.locator('.night-pressure');
    assert.match(await line.innerText(),/追命.*2 人落单/s);
    assert.equal(await page.locator('.night-foe[data-pressure]').count(),2);
    assert.equal(await page.locator('[data-formation-slot][data-pressure]').count(),2);
    const before=await read();
    if(move) {
      await page.locator('[data-formation-slot="8"]').click();
      await page.locator('[data-formation-slot="3"]').click();
      assert.match(await line.innerText(),/相邻掩护/);
      assert.equal(await page.locator('[data-formation-slot][data-pressure]').count(),0);
    }
    assert.equal((await read()).stamina,before.stamina);
    assert.ok(await line.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+1));
    await line.evaluate(el=>el.scrollIntoView({block:'center'}));
    await page.screenshot({path:resolve(out,`${width}-${move?'paired':'apart'}.png`),animations:'disabled'});
    await click(/^开始战斗/);
    await click('跳过');
    await page.locator('.night-result').waitFor();
    const final=await read();
    const b=final.battleSession.battle;
    assert.equal(b.status,move?'won':'lost');
    assert.equal(b.turn,move?8:9);
    assert.equal(b.events.filter(e=>e.payload.source==='enemy_mode').length,move?0:7);
    assert.equal(final.stamina,before.stamina-10);
    assert.deepEqual(errors,[]);
    console.log(width,move?'相邻':'分散',b.status,b.turn);
    await page.close();
  }
} finally {await browser.close();}
