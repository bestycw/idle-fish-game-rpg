import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const { chromium } = require('playwright');
const key = 'moyu-xiuxian-save-v4';
const trail = 'gear_raider_trail';
const out = process.env.VERIFY_OUTPUT_DIR && resolve(process.env.VERIFY_OUTPUT_DIR);
if (out) await mkdir(out,{recursive:true});
const player = regionalGrowthJourney(16956).fullPartyEntries[1];
const index = g.pickUnlockedEncounterIndex(player,trail,player.encounterIndex);
const opened = g.startBattleSession(player,g.buildBagTrialOpening(player,trail,index),
  {source:'dungeon',dungeonId:trail,returnTo:'trials',id:'rematch-screen'});
assert.ok(opened.ok,opened.message);
const session = opened.state.battleSession;
assert.equal(session.battle.wild.id,'twin');
const lost = g.runAutoBattle(session.battle,session.seed);
assert.equal(lost.status,'lost');
const seed = g.settleBattleSession(opened.state,lost,session.id).state;
const browser = await chromium.launch({ channel:'chrome', headless:true });
try {
  for (const width of [320,375]) {
    const page = await browser.newPage({ viewport:{width,height:720} });
    try {
      page.setDefaultTimeout(8000);
      const errors = [];
      page.on('pageerror',e=>errors.push(e.message));
      await page.route(/^https:\/\/fonts\./,route=>route.abort());
      await page.addInitScript(({key,seed})=>{
        if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(seed));
      },{key,seed});
      const read = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      const click = name => page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      const defeat = page.locator('.night-setback');
      assert.match(await defeat.innerText(),/敌阵已保留/);
      await click('布阵试一试');
      const prep = page.locator('.night-prep');
      assert.match(await prep.locator('.night-clue').first().innerText(),/双生守卫/);
      const trial = page.locator('.night-rehearse');
      const original = await read();
      await click('免费试阵');
      assert.match(await trial.innerText(),/试阵败/);
      assert.deepEqual(await read(),original);
      for (const slot of [1,5,8,1]) await page.locator(`[data-formation-slot="${slot}"]`).click();
      const moved = await read();
      assert.equal(moved.formation.xushu,5);
      assert.equal(moved.formation.bajie,1);
      await click('免费试阵');
      assert.match(await trial.innerText(),/试阵胜 · 9 回合/);
      assert.deepEqual(await read(),moved);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
        [...document.querySelectorAll('.night-scroll,.night-rehearse')].every(el=>el.scrollWidth<=el.clientWidth+1)));
      if (out) await page.screenshot({path:resolve(out,`regular-rematch-${width}.png`),animations:'disabled'});
      await click(/^开始战斗/);
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).battleSession?.phase === 'running',key);
      const running = await read();
      const shape = b => b.enemy.units.map(u=>[u.uid,u.slot,u.skill.id,u.maxHp]);
      for (const k of ['encounterId','wild','encounterModifierIds']) {
        assert.deepEqual(running.battleSession.battle[k],session.battle[k]);
      }
      assert.deepEqual(shape(running.battleSession.battle),shape(session.battle));
      await click('跳过');
      await page.locator('.night-win').waitFor();
      const done = await read();
      assert.equal(done.battleSession.battle.turn,9);
      assert.equal(done.stamina,original.stamina-g.getGearDungeon(trail).staminaCost);
      assert.equal(done.huntRetries[trail],undefined);
      await page.reload();
      await page.locator('.night-win').waitFor();
      const refreshed = await read();
      assert.equal(refreshed.battleSession.id,done.battleSession.id);
      assert.deepEqual(refreshed.battleSession.settlement,done.battleSession.settlement);
      assert.deepEqual(refreshed.inventory,done.inventory);
      assert.deepEqual(errors,[]);
      console.log(`${width} 像素：原阵试败，换位第 9 回合试胜，正式战扣费一次，刷新不重发`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
