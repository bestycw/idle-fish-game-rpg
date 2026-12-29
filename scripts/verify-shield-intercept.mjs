import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { checkSameEncounter } from './lib/five-party.mjs';
import { shieldEffect, shieldInterceptEntry } from './report-shield-intercept.mjs';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const { chromium } = require('playwright');
const key = 'moyu-xiuxian-save-v4';
const dungeon = 'gear_wall_hard';
const out = process.env.VERIFY_OUTPUT_DIR && resolve(process.env.VERIFY_OUTPUT_DIR);
if (out) await mkdir(out,{recursive:true});

const {player,item} = shieldInterceptEntry(23935);
assert.ok(item);
assert.equal(Object.keys(player.formation).length,5);
const index = g.pickUnlockedEncounterIndex(player,dungeon,player.encounterIndex);
const opening = g.buildBagTrialOpening(player,dungeon,index);
const started = g.startBattleSession(player,opening,{id:'shield-intercept-ui-first',source:'dungeon',dungeonId:dungeon,returnTo:'trials'});
assert.ok(started.ok,started.message);
const session = started.state.battleSession;
const end = g.runAutoBattle(session.battle,session.seed);
assert.equal(end.status,'lost');
const save = g.settleBattleSession(started.state,end,session.id).state;
const trial = g.trialBagEquipment(save,dungeon,index);
const best = trial.rows.find(row=>row.verdict.favorable);
assert.ok(best?.itemId===item.id && best.triggers===2 && best.after.won);
const equipped = g.equipItem(save,item.id,best.target);
const withoutRule = {...equipped,inventory:equipped.inventory.map(i=>i.id===item.id ? {...i,effectAffixId:undefined} : i)};
const control = g.runAutoBattle(g.buildHuntReplay(withoutRule,dungeon,index),session.seed);
assert.deepEqual(g.readBagTrialBattle(control),trial.before);
const expected = g.runAutoBattle(g.buildHuntReplay(equipped,dungeon,index),session.seed);
const proc = battle => g.summarizeBattle(battle).equipmentProcs.find(row=>row.effectId===shieldEffect);
const expectedProc = proc(expected);
assert.equal(expectedProc.count,best.triggers);

// Web 会套用世界称呼并序列化快照；只排除显示名和未持久化的 undefined。
function battleSnapshot(battle) {
  const snapshot = JSON.parse(JSON.stringify(battle));
  for (const unit of snapshot.enemy.units) delete unit.name;
  return snapshot;
}

const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  for (const width of [320,375]) {
    const page = await browser.newPage({viewport:{width,height:720},reducedMotion:'reduce'});
    try {
      const errors = [];
      page.on('pageerror',error=>errors.push(error.message));
      page.setDefaultTimeout(8000);
      await page.route(/^https:\/\/fonts\./,route=>route.abort());
      await page.addInitScript(({key,save})=>{
        if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(save));
      },{key,save});
      const read = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      const click = name => page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      assert.match(await page.locator('.night-setback').innerText(),/敌阵已保留/);
      await click('布阵试一试');
      const panel = page.getByRole('region',{name:'行囊试配'});
      await panel.waitFor();
      const baseline = await read();
      await click('试配行囊');
      const result = panel.getByRole('status');
      assert.match(await result.innerText(),/本场可翻盘/);
      assert.match(await result.innerText(),/截盾触发 2 次/);
      assert.match(await result.innerText(),new RegExp(`胜 · ${best.after.turns} 回合`));
      assert.deepEqual(await read(),baseline,'试配不得修改存档');
      const confirm = result.getByRole('button',{name:`确认穿戴给${g.getTemplate(best.target).name}`});
      const box = await confirm.boundingBox();
      assert.ok(box && box.height>=44);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
        [...document.querySelectorAll('.night-scroll,.night-bag-trial')].every(el=>el.scrollWidth<=el.clientWidth+1)));
      if (out) await panel.screenshot({path:resolve(out,`shield-intercept-trial-${width}.png`)});
      await confirm.click();
      const worn = await read();
      assert.equal(worn.characterEquip[best.target].chest,item.id);
      for (const field of ['stamina','formation','huntRetries','inventory']) assert.deepEqual(worn[field],baseline[field]);
      await click(/^开始战斗/);
      await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).battleSession?.phase==='running',key);
      checkSameEncounter(battleSnapshot(session.battle),battleSnapshot((await read()).battleSession.battle));
      await click('跳过');
      await page.locator('.night-win').waitFor();
      const line = page.getByLabel('实战联动');
      assert.match(await line.innerText(),new RegExp(`截下 2 次补盾 · 自身获盾 ${expectedProc.amount}`));
      const done = await read();
      assert.equal(done.stamina,baseline.stamina-g.staminaCostForDungeon(dungeon));
      assert.equal(done.huntRetries[dungeon],undefined);
      assert.deepEqual(g.readBagTrialBattle(done.battleSession.battle),best.after);
      const actualProc = proc(done.battleSession.battle);
      assert.equal(done.battleSession.battle.player.units.find(u=>u.uid===actualProc.actorUid)?.templateId,best.target);
      assert.deepEqual(actualProc,{...expectedProc,actorUid:actualProc.actorUid});
      if (out) await line.screenshot({path:resolve(out,`shield-intercept-receipt-${width}.png`)});
      await page.reload();
      await page.locator('.night-win').waitFor();
      const refreshed = await read();
      for (const field of ['stamina','wins','inventory','characterEquip']) assert.deepEqual(refreshed[field],done[field]);
      assert.deepEqual(refreshed.battleSession.settlement,done.battleSession.settlement);
      assert.deepEqual(proc(refreshed.battleSession.battle),actualProc);
      await click('收下 · 返回副本');
      const browserPanel = page.getByLabel('猎装秘境',{exact:true});
      await browserPanel.getByRole('button',{name:'叠盾秘库',exact:true}).click();
      await browserPanel.locator('.night-drops > summary').click();
      await click('检视来源装备叠盾·截盾甲');
      const detail = page.getByRole('dialog',{name:'叠盾·截盾甲'});
      assert.match(await detail.innerText(),/6%\/件/);
      assert.match(await detail.innerText(),/同列敌人给自己主动补盾/);
      assert.deepEqual(errors,[]);
      console.log(`${width} 像素：来源详情、原装第 ${end.turn} 回合败、${g.getTemplate(best.target).name}截盾 ${expectedProc.amount}、第 ${best.after.turns} 回合胜；只扣费、发奖一次`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
