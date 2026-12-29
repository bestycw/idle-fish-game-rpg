import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as core from '../packages/game-core/dist/index.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const output = resolve(process.env.VERIFY_ITEM_ART_OUTPUT ?? 'docs/verification/2026-12-13-item-art');
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const key = 'moyu-xiuxian-save-v4';
const errors = [];
await mkdir(output, { recursive: true });

async function open(preset, viewport, { blockedImage = false, materials = false } = {}) {
  const state = core.completeNarrativeOnboarding(core.createInitialPlayer(20261213), preset, {
    heroName: '主角', preferences: core.defaultNarrativePreferences(preset),
  });
  const hammer = core.generateSignature(core.createRng(9), 'hard_wall_slow', { itemLevel: 7 }, true, 'rare');
  const neck = core.generateEquipment(core.createRng(15), 'neck', { itemLevel: 4, rarity: 'uncommon' });
  state.inventory.push(hammer, neck);
  const assembled = core.createBattle(core.buildPlayerParty(state), state.seed, 0);
  const started = core.startBattleSession(state, assembled, { id: 'art-ui', source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' });
  assert.ok(started.ok);
  const final = core.runAutoBattle(assembled, state.seed);
  assert.equal(final.status, 'won');
  const settled = core.settleBattleSession(started.state, final, 'art-ui');
  assert.ok(settled.applied);
  const replay = settled.state;
  // 展示用双掉落夹具；真实引擎已经结算，界面测试不写入用户浏览器。
  replay.battleSession.settlement.equipment = hammer;
  replay.battleSession.settlement.bonusEquipment = [neck];
  if (materials) Object.assign(replay.battleSession.settlement, {
    gold: 5, ticket: 1, enhanceStones: 2, materialDrops: [{ itemId: 'exp_pill_2', amount: 3 }],
  });
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
  page.setDefaultTimeout(7000);
  if (blockedImage) await page.route('**/art/items/weapon-hammer.webp', route => route.fulfill({ status: 404 }));
  page.on('pageerror', error => errors.push(error.message));
  let save;
  core.persistPlayer({ save: state => { save = JSON.parse(JSON.stringify(state)); } }, replay);
  await page.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  await page.goto(url, { waitUntil: 'commit', timeout: 15000 });
  return { page, context };
}

const image = (locator, name) => locator.locator(`img[src$="/${name}.webp"]`);
async function loaded(locator) {
  await locator.first().waitFor();
  assert.ok(await locator.first().evaluate(async img => {
    try { await img.decode(); } catch { return false; }
    return img.naturalWidth === 128;
  }));
}

try {
  for (const viewport of [{ width: 375, height: 667 }, { width: 1280, height: 800 }]) {
    const tag = `${viewport.width}x${viewport.height}`;
    const { page, context } = await open('xianxia', viewport, { materials: true });
    const loot = page.getByRole('region', { name: '战斗收获' });
    try { await loaded(image(loot.locator('.pass-loot-grid'), 'weapon-hammer')); }
    catch (error) {
      console.error((await page.locator('body').innerText()).slice(0, 900), errors);
      throw error;
    }
    const earnings = loot.locator('.stage-loot-earnings');
    for (const [name, label] of [['resource-invitation', '寻访帖 +1'], ['resource-refining-stone', '淬灵石 +2'], ['resource-exp-pills', '历练丹 +3']]) {
      await loaded(image(earnings, name));
      const grant = earnings.locator('.resource-with-label').filter({has:image(page,name)});
      assert.equal((await grant.innerText()).replace(/\s*›$/, '').trim(),label);
      assert.ok(await grant.isVisible());
    }
    await loot.locator('.pass-loot-grid button').first().click();
    await loaded(image(loot.locator('.stage-loot-focus'), 'weapon-hammer'));
    await page.getByRole('button', { name: '下一件' }).click();
    await loaded(image(loot.locator('.stage-loot-focus'), 'neck-pendant'));
    assert.equal(await loot.locator('.stage-loot-select button').nth(1).locator('svg.equipment-art').count(), 1);
    await page.getByRole('button', { name: '上一件' }).click();
    await page.screenshot({ path: resolve(output, `loot-${tag}.png`), animations: 'disabled' });
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '收下 · 返回副本' }).click();
    await page.getByRole('button', { name: '行囊', exact: true }).click();
    const hammerCell = page.getByRole('button', { name: /重关·凝滞锤/ });
    await loaded(image(hammerCell, 'weapon-hammer'));
    const box = await hammerCell.boundingBox();
    assert.ok(box && box.width === 48 && box.height === 48, JSON.stringify(box));
    await hammerCell.click();
    assert.ok(await page.getByText('重关·凝滞锤', { exact: true }).last().isVisible());
    await page.keyboard.press('Escape');
    await page.screenshot({ path: resolve(output, `bag-${tag}.png`) });
    await page.getByRole('navigation', { name: '主导航' }).getByRole('button', { name: '工坊' }).click();
    await page.getByRole('button', { name: '加工重关·凝滞锤' }).click();
    await loaded(image(page.locator('.enhance-art'), 'weapon-hammer'));
    await loaded(image(page.locator('.stage-materials'), 'resource-spirit-stone'));
    await loaded(image(page.locator('.stage-materials'), 'resource-refining-stone'));
    await loaded(image(page.locator('.stage-materials'), 'resource-equipment-scraps'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(output, `workshop-${tag}.png`) });
    await page.getByRole('button', { name: '定向锻造' }).click();
    await loaded(image(page.locator('.forge-recipe-grid'), 'weapon-sword'));
    await loaded(image(page.locator('.equipment-forge-panel header'), 'resource-equipment-scraps'));
    const nav = page.getByRole('navigation', { name: '主导航' });
    await nav.getByRole('button', { name: '寻访' }).click();
    await loaded(image(page.locator('.partner-recruit-wallet'), 'resource-invitation'));
    await page.screenshot({ path: resolve(output, `recruit-${tag}.png`) });
    await nav.getByRole('button', { name: '历练' }).click();
    await page.getByRole('button', { name: '资源历练', exact: true }).click();
    await loaded(image(page.locator('.stage-resource-row').filter({ hasText: '摸鱼补给' }), 'resource-invitation'));
    await page.getByRole('button', { name: '副本', exact: true }).click();
    const hard = page.getByRole('tab', { name: /^困难/ });
    await hard.click();
    await page.locator('.night-drops > summary').click();
    const signature = page.getByRole('button', { name: '检视来源装备重关·凝滞锤' });
    await loaded(image(signature, 'weapon-hammer'));
    await signature.click();
    await loaded(image(page.getByRole('dialog', { name: '重关·凝滞锤' }), 'weapon-hammer'));
    await page.screenshot({ path: resolve(output, `inspect-${tag}.png`) });
    await context.close();
    console.log(`${tag}：材料结算、寻访、补给、工坊与装备图标回归通过`);
  }

  for (const preset of ['cyberpunk', 'wuxia']) {
    const { page, context } = await open(preset, { width: 375, height: 667 });
    await page.locator('.pass-loot-grid button').first().click();
    await page.locator('.stage-loot-focus svg.equipment-art').waitFor();
    assert.equal(await page.locator('img[src*="/art/items/"]').count(), 0);
    await context.close();
  }
  const fallback = await open('xianxia', { width: 375, height: 667 }, { blockedImage: true });
  await fallback.page.locator('.pass-loot-grid button').first().click();
  await fallback.page.locator('.stage-loot-focus svg.equipment-art').waitFor();
  assert.ok(await fallback.page.locator('.stage-loot-focus').getByRole('heading', { name: '重关·凝滞锤' }).isVisible());
  await fallback.context.close();
  assert.deepEqual(errors, []);
  console.log('赛博、武侠和图片 404 兜底通过；页面错误为 0');
} finally {
  await browser.close();
}
