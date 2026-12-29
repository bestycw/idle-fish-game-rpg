import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const { chromium } = require('playwright');
const key = 'moyu-xiuxian-save-v4';
const dungeon = 'gear_oil_well', mutation = 'oil_spring';
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const entry = seed => Object.values(regionalGrowthJourney(seed).fullPartyEntries)
  .find(p => g.isContentUnlocked(p,'dungeon',dungeon));
const index = p => g.pickUnlockedEncounterIndex(p,dungeon,p.encounterIndex);
const war = (p,id,huntMutation,repeatRemaining) => {
  const start = g.startBattleSession(p,g.buildBagTrialOpening(p,dungeon,index(p),huntMutation),{
    id,source:'dungeon',dungeonId:dungeon,returnTo:'trials',huntMutation,repeatRemaining,
  });
  assert.ok(start.ok,start.message);
  const session = start.state.battleSession;
  const end = g.runAutoBattle(session.battle,session.seed);
  return g.settleBattleSession(start.state,end,id).state;
};
const origin = entry(1004);
const defeat = war(origin,'mutation-ui-loss',mutation,4);
assert.equal(defeat.battleSession.battle.status,'lost');
const lead = g.mutationTarget(defeat.battleSession.battle,mutation);
const ready = g.clearBattleSession(defeat);
const moved = g.placeUnit(ready,'hero',lead.slot);
const expected = g.runAutoBattle(g.buildHuntReplay(moved,dungeon,index(moved),mutation),moved.seed);
assert.equal(expected.status,'won');
const cost = g.staminaCostForDungeon(dungeon);

async function setup(browser,width,save) {
  const page = await browser.newPage({viewport:{width,height:720},reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.route(/^https:\/\/fonts\./,route=>route.abort());
  await page.addInitScript(({key,save})=>{
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(save));
  },{key,save});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  const read = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const click = name => page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
  const noOverflow = () => page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
    [...document.querySelectorAll('.night-scroll,.night-pressure,.mirror-switch,.night-bag-trial')]
      .every(el=>el.scrollWidth<=el.clientWidth+1));
  return {page,read,click,errors,noOverflow};
}

const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  for (const width of [320,375]) {
    const {page,read,click,errors,noOverflow} = await setup(browser,width,defeat);
    try {
      assert.match(await page.locator('.night-setback').innerText(),/回春异变/);
      await page.reload();
      assert.match(await page.locator('.night-setback').innerText(),/敌阵已保留/);
      await click('布阵试一试');
      const hint = page.getByLabel('异变敌情');
      assert.match(await hint.innerText(),new RegExp(`${lead.slot}号主医.*回春异变`));
      assert.ok(await noOverflow(),'备战不得横向溢出');
      const before = await read();
      await click('免费试阵');
      assert.match(await page.locator('.night-rehearse').innerText(),/试阵败/);
      assert.deepEqual(await read(),before);
      await click(`${origin.formation.hero}号位 主角`);
      await page.locator(`[data-formation-slot="${lead.slot}"]`).click();
      await click('免费试阵');
      assert.match(await page.locator('.night-rehearse').innerText(),new RegExp(`试阵胜 · ${expected.turn} 回合`));
      const changed = await read();
      assert.equal(changed.stamina,before.stamina);
      assert.equal(changed.formation.hero,lead.slot);
      await click(/^开始战斗/);
      await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).battleSession?.phase==='running',key);
      const started = await read();
      assert.equal(started.battleSession.huntMutation,mutation);
      assert.equal(started.battleSession.battle.encounterId,defeat.battleSession.battle.encounterId);
      assert.deepEqual(started.battleSession.battle.encounterModifierIds,defeat.battleSession.battle.encounterModifierIds);
      assert.equal(g.mutationTarget(started.battleSession.battle,mutation).uid,lead.uid);
      await click('跳过');
      await page.locator('.night-win').waitFor();
      assert.match(await page.getByLabel('回春异变战果').innerText(),new RegExp(`${lead.slot}号主医`));
      const done = await read();
      assert.equal(done.stamina,before.stamina-cost);
      assert.deepEqual(g.readBagTrialBattle(done.battleSession.battle),g.readBagTrialBattle(expected));
      assert.equal(g.readHuntRetry(done,dungeon,mutation),undefined);
      await page.reload();
      await page.locator('.night-win').waitFor();
      const restored = await read();
      for (const field of ['stamina','inventory','wins','huntRetries']) assert.deepEqual(restored[field],done[field]);
      await click('收下 · 返回副本');
      const pane = page.getByLabel('猎装秘境',{exact:true});
      const toggle = pane.getByRole('button',{name:'回春异变',exact:true});
      const affordable = Math.min(5,Math.floor(restored.stamina/cost));
      assert.equal(await toggle.getAttribute('aria-pressed'),'false');
      assert.match(await pane.locator('.night-actions').innerText(),new RegExp(`连刷 ${affordable} 场`));
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-pressed'),'true');
      assert.match(await pane.locator('.night-actions').innerText(),new RegExp(`回春异变连刷 ${affordable} 场`));
      assert.ok(await noOverflow(),'副本页不得横向溢出');
      await toggle.click();
      assert.doesNotMatch(await pane.locator('.night-actions').innerText(),/回春异变/);
      assert.deepEqual(errors,[]);
      console.log(`${width} 像素：默认关闭 → 异变败局读档 → 原阵试败 → 换位免费试胜 → 正式第 ${expected.turn} 回合胜 → 刷新不重复发奖`);
    } finally {
      await page.close();
    }
  }

  // 先败后打两次普通本真实出装，再返回保留的异变阵，不注入装备。
  const weaponSeed = entry(10974);
  let weaponSave = war(weaponSeed,'weapon-loss',mutation);
  assert.equal(weaponSave.battleSession.battle.status,'lost');
  for (let i=0;i<2;i++) {
    weaponSave = g.clearBattleSession(weaponSave);
    const lead = g.mutationTarget(g.buildHuntReplay(weaponSave,dungeon,index(weaponSave)),mutation);
    weaponSave = war(g.placeUnit(weaponSave,'hero',lead.slot),`weapon-farm-${i}`);
    assert.equal(weaponSave.battleSession.battle.status,'won');
  }
  const item = weaponSave.inventory.find(i=>g.namedGearFor(i)?.id==='cinder_lock');
  assert.ok(item);
  weaponSave = {...g.clearBattleSession(weaponSave),formation:weaponSeed.formation};
  const fitting = g.trialBagEquipment(weaponSave,dungeon,index(weaponSave),mutation);
  const best = fitting.rows.find(row=>row.verdict.favorable);
  assert.ok(!fitting.before.won && best?.after.won && best.itemId===item.id);
  const weaponUi = await setup(browser,375,weaponSave);
  try {
    const {page,read,click,errors} = weaponUi;
    await click('历练');
    await click('油火井');
    await click('回春异变');
    await click(/^布阵/);
    await page.getByLabel('异变敌情').waitFor();
    const before = await read();
    await click('试配行囊');
    const panel = page.getByRole('region',{name:'行囊试配'});
    assert.match(await panel.getByRole('status').innerText(),/本场可翻盘/);
    assert.deepEqual(await read(),before);
    await click(`确认穿戴给${g.getTemplate(best.target).name}`);
    const worn = await read();
    assert.deepEqual(worn.formation,before.formation);
    assert.equal(worn.characterEquip[best.target].weapon,item.id);
    await click(/^开始战斗/);
    await click('跳过');
    await page.locator('.night-win').waitFor();
    const done = await read();
    assert.deepEqual(g.readBagTrialBattle(done.battleSession.battle),best.after);
    assert.equal(done.stamina,before.stamina-cost);
    assert.deepEqual(errors,[]);
    console.log(`375 像素：普通本实掉封生刃，试配不改存档，确认穿戴不换位，正式第 ${best.after.turns} 回合胜`);
  } finally {
    await weaponUi.page.close();
  }

  // 批次通过正式页面发起，不借用合成结算或修改战斗数据。
  for (const mode of [undefined,mutation]) {
    const {page,read,click,errors} = await setup(browser,375,entry(7));
    try {
      await click('历练');
      await click('油火井');
      const pane = page.getByLabel('猎装秘境',{exact:true});
      if (mode) await pane.getByRole('button',{name:'回春异变',exact:true}).click();
      await click(mode ? /^回春异变连刷 5 场/ : /^连刷 5 场/);
      for (let i=0;i<5;i++) {
        await page.waitForFunction(({key,i})=>{
          const s=JSON.parse(localStorage.getItem(key)).battleSession;
          return s?.phase==='running' && s.huntBatch?.wins===i;
        },{key,i});
        const live = (await read()).battleSession;
        assert.equal(live.huntMutation,mode);
        await click('跳过');
      }
      await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).battleSession?.huntBatch?.wins===5,key);
      const batch = await read();
      assert.equal(batch.battleSession.repeatRemaining,0);
      assert.equal(batch.stamina,60-cost*5);
      assert.ok(batch.battleSession.huntBatch.itemIds.every(id=>batch.inventory.some(item=>item.id===id)));
      assert.deepEqual(errors,[]);
      console.log(`${mode ? '回春异变' : '普通猎装'}：页面发起五连，五场五胜，扣 ${cost*5} 体力，批次掉落均已入袋`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
