import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import * as game from '../packages/game-core/dist/index.js';
import {regionalGrowthJourney} from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const require=createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const {chromium}=require('playwright');
const out=resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/shadow-ranks');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',headless:true});
const key='moyu-xiuxian-save-v4';
try {
  const entry=regionalGrowthJourney(29917).fullPartyEntries[3];
  assert.ok(entry && game.knowsArt(entry,'borrow'));
  for (const full of [true,false]) for (const width of [320,375]) {
    const page=await browser.newPage({viewport:{width,height:720}});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https:\/\/fonts\./,route=>route.abort());
    const p=full ? game.setArt(entry,'hero','borrow') : game.skipPrologueToMainline(game.createInitialPlayer(2001));
    if (!full) p.twin={learned:['regen']};
    p.staminaUpdatedAt=Date.now();
    await page.addInitScript(({key,p})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(p));},{key,p});
    const click=name=>page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
    const shot=async label=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
        [...document.querySelectorAll('.shade-strip,.formation-board,.art-grid')].every(e=>e.scrollWidth<=e.clientWidth+1)));
      await page.screenshot({path:resolve(out,`${full?'five-':''}${label}-${width}.png`),animations:'disabled'});
    };
    try {
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      await click('历练');
      await click('副本');
      if (full) await page.getByRole('tab',{name:'困难',exact:true}).click();
      await click(/^布阵/);
      const prep=page.locator('.night-prep');
      if (full) {
        await prep.locator('[data-shade=active]').first().waitFor();
        assert.equal(await prep.locator('[data-shade=active]').count(),4);
        await click(/5号位 红孩儿/);
        await click(/7号位 主角的影/);
        assert.match(await prep.locator('.shade-strip').innerText(),/中排成阵/);
        assert.deepEqual(await prep.locator('[data-shade=ranked]').evaluateAll(
          nodes=>nodes.map(n=>n.dataset.formationSlot)),['4','5','6']);
        assert.equal(await prep.locator('[data-shade=active]').count(),1);
      } else {
      await prep.locator('.twin-head').click();
      await click('主角人物 · ＋');
      await click('主角人物赋予借影');
      await prep.locator('.twin-head').click();
      assert.equal(await prep.locator('[data-shade=active]').count(),7);
      await click(/8号位 黄忠/);
      await click(/3号位 主角的影/);
      assert.equal(await prep.locator('[data-shade=ranked]').count(),6);
      }
      await prep.locator('.night-scroll').evaluate(e=>e.scrollTop=0);
      await shot('formation');
      if (!full) {
        await prep.locator('.mirror-switch').click();
        assert.equal(await prep.locator('.night-foe').count(),9);
        await prep.locator('.mirror-switch').click();
      }
      await click(/^开始战斗/);
      await click(/^跳过$/);
      const receipt=page.locator('[aria-label="影阵战果"]');
      await receipt.waitFor();
      const text=await receipt.innerText();
      const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      const saved=await read();
      const summary=game.summarizeBattle(saved.battleSession.battle);
      if (full) {
        const id='gear_wall_hard';
        const moved=game.placeUnit(p,'honghaier',7);
        const index=game.pickUnlockedEncounterIndex(moved,id,moved.encounterIndex);
        const expected=game.runAutoBattle(game.buildHuntReplay(moved,id,index),moved.seed);
        assert.deepEqual(saved.formation,moved.formation);
        assert.equal(saved.battleSession.battle.encounterId,expected.encounterId);
        assert.deepEqual(summary.shadow,game.summarizeBattle(expected).shadow);
        assert.equal(saved.stamina,p.stamina-game.GEAR_DUNGEON_DEFS.find(d=>d.id===id).staminaCost);
      } else {
        assert.equal(saved.stamina,90);
        assert.equal(saved.formation.huangzhong,3);
      }
      assert.ok(summary.shadow.shattered>0 && text.includes(`夺盾 ${summary.shadow.shattered}`));
      await shot('receipt');
      await page.reload({waitUntil:'domcontentloaded'});
      assert.equal(await receipt.innerText(),text);
      assert.equal((await read()).stamina,saved.stamina);
      assert.deepEqual(errors,[]);
      console.log(width,text);
    } catch (e) {
      console.error(errors,(await page.locator('body').innerText()).slice(-900));
      throw e;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
