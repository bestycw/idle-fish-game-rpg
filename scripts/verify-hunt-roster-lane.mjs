import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const key = 'moyu-xiuxian-save-v4';
const dungeon = process.argv[2] ?? 'gear_arrow_lane';
const routes = {
  gear_arrow_lane: {seed:74782,label:/落鸦矢道/},
  gear_oil_well: {seed:7,label:/油火井/},
  gear_wall_hard: {seed:7,label:/盾鸣廊/,tier:'困难'},
};
const route = routes[dungeon];
assert.ok(route);
const cost = g.staminaCostForDungeon(dungeon);
const origin = Object.values(regionalGrowthJourney(route.seed).fullPartyEntries).find(p => g.isContentUnlocked(p,'dungeon',dungeon));
assert.ok(origin);
const save = g.clearBattleSession(g.syncStamina(origin, origin.staminaUpdatedAt + 24 * 3600000));
save.staminaUpdatedAt = Date.now();
const expected = g.huntOpening(save,dungeon,{scavenge:false}).mixed;
assert.equal(expected.version,2);

const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  for (const width of [320,375]) {
    const page = await browser.newPage({viewport:{width,height:720},reducedMotion:'reduce'});
    try {
      const errors = [];
      const running = () => page.waitForFunction(k => JSON.parse(localStorage.getItem(k)).battleSession?.phase === 'running', key);
      const read = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
      const click = name => page.getByRole('button',{name,exact:typeof name === 'string'}).filter({visible:true}).first().click();
      const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
      page.on('pageerror', e => errors.push(e.message));
      await page.route(/^https:\/\/fonts\./,route => route.abort());
      await page.addInitScript(({key,save}) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(save));
      },{key,save});
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      await click('历练');
      await click(route.label);
      if (route.tier) await page.getByRole('tab',{name:route.tier,exact:true}).click();
      assert.match(await page.locator('.night-next-rank').innerText(),new RegExp(`${expected.formationName}\\s*${expected.enemies.length}人`));
      assert.ok(await noOverflow());
      await click(/^布阵/);
      const soldiers = page.getByLabel('敌情预览').locator('.night-foe').filter({hasNotText:'影卫'});
      assert.deepEqual((await soldiers.evaluateAll(nodes => nodes.map(node => Number(node.dataset.slot)))).sort(),
        expected.enemies.map(unit => unit.slot));
      assert.ok(await noOverflow());
      await click(/^开始战斗/);
      await running();
      const first = (await read()).battleSession;
      assert.deepEqual(first.battle.mixed,expected);
      assert.equal(first.battle.enemy.units.filter(unit => !unit.shadeOf && !unit.weaponSpiritOf).length,expected.enemies.length);
      await page.getByText(expected.formationName,{exact:true}).first().waitFor();
      await click('跳过');
      await page.locator('.night-win').waitFor();
      const finished = await read();
      const trial = finished.battleSession.ruleTrials?.[0];
      if (dungeon === 'gear_arrow_lane') assert.equal(trial.mixed.version,2);
      await page.reload();
      await page.locator('.night-win').waitFor();
      const restored = await read();
      assert.deepEqual(restored.inventory,finished.inventory);
      assert.deepEqual(restored.battleSession.ruleTrials,finished.battleSession.ruleTrials);
      if (trial) {
        const beforeTrial = g.loadOrCreatePlayer({load:()=>restored,save:()=>{},clear:()=>{}});
        assert.equal(g.tryRuleItem(beforeTrial,trial.itemId,'hero').before.turns,finished.battleSession.battle.turn);
      }
      await click(/^连刷 5 场/);
      const sizes = new Set();
      for (let i = 0; i < 5; i++) {
        await page.waitForFunction(({key,i}) => {
          const s = JSON.parse(localStorage.getItem(key)).battleSession;
          return s?.phase === 'running' && s.huntBatch?.wins === i;
        },{key,i});
        const battle = (await read()).battleSession.battle;
        assert.equal(battle.mixed.version,2);
        assert.equal(battle.enemy.units.filter(u => !u.shadeOf && !u.weaponSpiritOf).length,battle.mixed.enemies.length);
        sizes.add(battle.mixed.enemies.length);
        await click('跳过');
      }
      await page.waitForFunction(k => JSON.parse(localStorage.getItem(k)).battleSession?.huntBatch?.wins === 5,key);
      const batch = await read();
      assert.equal(batch.stamina,save.stamina - 6*cost);
      assert.equal(batch.wins,save.wins + 6);
      assert.ok(sizes.size > 1);
      assert.deepEqual(errors,[]);
      console.log(`${width} 像素：${expected.formationName} ${expected.enemies.length} 人预览、开战和标题一致；刷新无重复发奖；五连遇到 ${[...sizes].sort().join('／')} 人阵`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
