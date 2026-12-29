import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as core from '../packages/game-core/dist/index.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const output = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-13-hunt-opening');
await mkdir(output, { recursive: true });
const key = 'moyu-xiuxian-save-v4';
const errors = [];

async function open(seed, viewport) {
  const player = core.skipPrologueToMainline(core.createInitialPlayer(seed));
  let save;
  core.persistPlayer({ save: value => { save = JSON.parse(JSON.stringify(value)); } }, player);
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '历练' }).click();
  return { page, context };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const press = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first().click();
async function fight(page) {
  await press(page, /^开始战斗/);
  await press(page, '跳过');
  await page.locator('.result-stage').waitFor();
  return saved(page);
}

try {
  for (const [choice, viewport] of [['purge', { width: 375, height: 667 }], ['antiheal', { width: 1280, height: 800 }]]) {
    const target = core.OPENING_TECHNIQUES[choice].target;
    const { page, context } = await open(7, viewport);
    const start = await saved(page);
    const opener = page.getByRole('region', { name: '选择开荒器纹' });
    assert.equal(await opener.isVisible(), false);
    await page.locator('.hunt-opening summary').click();
    await opener.waitFor();
    assert.equal(await opener.getByRole('button').count(), 2);
    assert.equal(await page.locator('.stage-dungeon-row:not(.locked)').count(), 2);
    await page.screenshot({ path: resolve(output, `choice-${choice}.png`) });
    await opener.getByRole('button', { name: new RegExp(`取剑 · ${core.OPENING_TECHNIQUES[choice].label}`) }).click();
    await opener.waitFor({ state: 'hidden' });
    const chosen = await saved(page);
    assert.equal(chosen.openingTechnique, choice);
    assert.equal(chosen.stamina, start.stamina);
    assert.equal(chosen.inventory.length, start.inventory.length + 1);
    assert.match(await page.getByRole('region', { name: '副本详情' }).innerText(), new RegExp(core.tGearDungeonName(target)));
    await press(page, '准备挑战 →');
    if (choice === 'antiheal') {
      await press(page, /主角移到 [89] 号试对位/);
      assert.ok([8, 9].includes((await saved(page)).formation.hero));
    }
    const result = await fight(page);
    assert.equal(result.battleSession.dungeonId, target);
    assert.equal(result.battleSession.battle.status, 'won');
    assert.equal(result.stamina, start.stamina - 10);
    const readout = page.getByRole('region', { name: '本场打法反馈' });
    await page.locator('.night-win button').click();
    await readout.waitFor();
    assert.match(await readout.innerText(), choice === 'purge' ? /驱散护盾 \d+ 点/ : /封生/);
    await page.screenshot({ path: resolve(output, `result-${choice}.png`) });
    await page.reload({ waitUntil: 'commit' });
    await page.locator('.night-win button').click();
    await readout.waitFor();
    await page.keyboard.press('Escape');
    const reloaded = await saved(page);
    assert.deepEqual(reloaded.inventory, result.inventory);
    assert.equal(reloaded.stamina, result.stamina);
    await press(page, '收下 · 返回副本');
    assert.ok(!await opener.isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await context.close();
    console.log(`${choice}：选剑、无消耗跳转、真实通关、结果与刷新通过`);
  }
  const { page, context } = await open(7, { width: 375, height: 667 });
  await page.locator('.stage-dungeon-row').filter({ hasText: '油火井' }).click();
  await press(page, '准备挑战 →');
  const result = await fight(page);
  assert.equal(result.battleSession.battle.status, 'lost');
  await press(page, '回备战调整对位 ›');
  await press(page, /主角移到 [89] 号试对位/);
  assert.equal((await saved(page)).stamina, result.stamina);
  const reattempt = await fight(page);
  assert.equal(reattempt.battleSession.battle.status, 'won');
  assert.equal(reattempt.openingTechnique, undefined);
  await context.close();
  const lootRun = await open(31, { width: 375, height: 667 });
  await press(lootRun.page, '准备挑战 →');
  const lootResult = await fight(lootRun.page);
  assert.equal(lootResult.battleSession.settlement.equipment.effectAffixId, 'fx_purge_hit');
  await lootRun.page.locator('.pass-loot-grid button').first().click();
  const practice = lootRun.page.getByRole('complementary', { name: '器纹试招' });
  await practice.getByRole('button', { name: '查看试招副本 ›' }).click();
  await lootRun.page.getByRole('region', { name: '副本详情' }).waitFor();
  const viewed = await saved(lootRun.page);
  assert.equal(viewed.stamina, lootResult.stamina);
  assert.deepEqual(viewed.characterEquip, lootResult.characterEquip);
  assert.deepEqual(viewed.inventory, lootResult.inventory);
  await lootRun.context.close();
  assert.deepEqual(errors, []);
  console.log('不开试炼剑：双医失败后换位通关；自然掉落可查试招本、不消费不换装；页面错误为 0');
} finally {
  await browser.close();
}
