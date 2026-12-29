import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as core from '../packages/game-core/dist/index.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const out = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-15-game-ui/formal');
await mkdir(out, { recursive: true });
const key = 'moyu-xiuxian-save-v4';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  for (const [width, height] of [[375, 667], [1280, 800]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    if (process.env.VERIFY_OFFLINE_FONTS === '1') {
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
    }
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ key, save }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, { key, save: core.createInitialPlayer(2001) });
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const btn = name => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first();
    const click = name => btn(name).click();
    const shot = async name => {
      await page.screenshot({path: resolve(out, `${name}-${width}x${height}.png`), animations: 'disabled'});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    };
    const inView = async name => {
      const button = btn(name);
      await button.waitFor();
      const y = await button.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)) ? rect.y : -1;
      });
      console.log(width, name, Math.round(y));
      assert.ok(y >= 0, `${name} 不在首屏可点范围`);
    };
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await inView(/^开打 · .*盾鸣廊/);
    await click(/^开打 · .*盾鸣廊/);
    await click('3×');
    await click('跳过');
    await btn('再刷一把').waitFor();
    await shot('first');
    assert.equal(await page.locator('.stage-loot-compare').count(), 0);
    await inView('再刷一把');
    await page.locator('.pass-loot-grid button').first().click();
    await inView('装备给主角');
    await click('装备给主角');
    await click(/返回收获/);
    const first = await saved();
    assert.equal(first.stamina, 90);
    const item = first.battleSession.settlement.equipment;
    assert.equal(first.characterEquip.hero[item.slot], item.id);
    await click('连刷 5 场');
    await btn('跳过').waitFor();
    assert.match(await btn('3×').getAttribute('class'), /bg-primary/);
    if (width === 375) {
      // 不点跳过、不点继续，让五场真实自动战斗自行跑完。
      await btn('再刷一把').waitFor({ timeout: 55000 });
    } else {
      await click('跳过');
      await page.locator('.hunt-intermission').waitFor();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await btn('继续连刷').waitFor();
      assert.equal((await saved()).stamina, 80);
      await click('继续连刷');
      for (let i = 0; i < 4; i++) await click('跳过');
      await btn('再刷一把').waitFor();
    }
    const done = await saved();
    const batch = done.battleSession.huntBatch;
    assert.equal(done.stamina, 40);
    assert.equal(done.wins, 6);
    assert.equal(batch.wins, 5);
    assert.equal(batch.gold, done.gold - first.gold);
    assert.equal(batch.ticket, 1);
    assert.deepEqual(batch.itemIds, done.inventory.slice(first.inventory.length).map(x => x.id));
    await shot('batch');
    await inView('再刷一把');
    await page.locator('.pass-loot-grid button').first().click();
    await inView('装备给主角');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.stage-loot-select > button').count(), batch.itemIds.length);
    await page.locator('.pass-loot-grid button').last().click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await btn('再刷一把').waitFor();
    const reloaded = await saved();
    assert.deepEqual(reloaded.inventory, done.inventory);
    assert.deepEqual(reloaded.battleSession.huntBatch, batch);
    assert.equal(reloaded.stamina, 40);
    await inView(/^本批配装/);
    const label = await btn(/^本批配装/).innerText();
    await click(/^本批配装/);
    const equipped = await saved();
    const gain = core.deployedPartyPower(equipped) - core.deployedPartyPower(reloaded);
    assert.ok(gain > 0 && label.includes(`+${gain}`));
    assert.deepEqual(equipped.inventory, reloaded.inventory);
    assert.equal(equipped.stamina, reloaded.stamina);
    assert.equal(equipped.gold, reloaded.gold);
    await click(/寻访帖.*去寻访/);
    await click(/^寻访 ×1/);
    await click('收下');
    await btn(/^上阵 ·/).waitFor();
    await shot('recruit');
    await inView(/^上阵 ·/);
    await click(/^上阵 ·/);
    const party = await saved();
    assert.deepEqual(party.characterEquip, equipped.characterEquip);
    assert.equal(Object.keys(party.formation).length, 3);
    assert.equal(party.currencies.ticket, 0);
    assert.equal(party.stamina, 40);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await inView(/^开打 · 10体力/);
    await shot('home');
    await click(/^首领备战/);
    await btn(/^开始战斗/).waitFor();
    assert.deepEqual((await saved()).formation, party.formation);
    assert.equal((await saved()).stamina, 40);
    await click(/^开始战斗/);
    await click('跳过');
    await page.locator('.result-stage').waitFor();
    const boss = await saved();
    assert.equal(boss.battleSession.regionChallenge.finale, true);
    assert.equal(boss.battleSession.huntBatch, undefined);
    console.log(`${width}：五场 ${batch.itemIds.length} 件 / ${batch.gold} 灵石，${label}，寻访上阵，首领 ${boss.battleSession.battle.status}`);
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
