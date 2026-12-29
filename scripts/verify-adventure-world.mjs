import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import * as core from '../packages/game-core/dist/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-07-adventure-world');
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
const report = { 日期: '2026-12-15', 说明: 'UI夹具验证地区地图、资产与战斗路径，不证明自然开荒或长期平衡；正式战斗使用真实引擎。开发工具检查单独标明模拟，不算通关证据。',
  字体模式: process.env.VERIFY_FONT_MODE === 'system' ? '系统字体回退模拟' : '正常外链字体', 检查: [], 页面错误: [], 战斗: [] };
const journey = JSON.parse(execFileSync(process.execPath, [resolve(root, 'packages/game-core/dist/tools/worldJourney.js')], { encoding: 'utf8' }));
await writeFile(resolve(output, 'journey-report.json'), JSON.stringify(journey, null, 2));
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;

const initial = () => core.skipPrologueToMainline(core.createInitialPlayer(2001));
function prepared(cleared = 0) {
  const state = initial();
  state.chapterCleared = cleared;
  state.formation = { hero: 2, huangzhong: 8, huatuo: 7, xuchu: 1 };
  for (const id of Object.keys(state.formation)) state.roster[id] = { ...core.getProgress(state, id), owned: true, level: 30, breakthroughTier: 3, cultivationNodes: 4 };
  return state;
}
async function open(state, viewport) {
  let save;
  core.persistPlayer({ load: () => null, save: value => { save = value; }, clear: () => {} }, state);
  const context = await browser.newContext({ viewport });
  if (process.env.VERIFY_FONT_MODE === 'system') await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  const page = await context.newPage();
  active = page;
  page.on('pageerror', error => report.页面错误.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  return { context, page };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到按钮：${name}`);
}
async function selectRegion(page, name) {
  const toggle = page.locator('.world-directory-toggle');
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await click(page, `查看地区${name}`);
}
async function picture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
async function bounds(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox(), v = page.viewportSize();
  assert.ok(b && b.height >= 44 && b.width >= 44 && b.x >= -1 && b.y >= -1 && b.x + b.width <= v.width + 1 && b.y + b.height <= v.height + 1, JSON.stringify({ bounds: b, viewport: v }));
}
async function fight(page) {
  await click(page, '准备挑战 →');
  await bounds(page, page.getByRole('button', { name: /^开始战斗/ }));
  await click(page, /^开始战斗/);
  await click(page, '跳过');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  return saved(page);
}
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }, { width: 375, height: 667 }, { width: 812, height: 375 }]) {
    const { context, page } = await open(initial(), viewport);
    await page.getByRole('button', { name: /地区地图/ }).click();
    assert.ok(await page.getByRole('region', { name: '当前地区挑战' }).isVisible());
    assert.ok((await page.locator('.world-region-heading').innerText()).includes('界域关隘'));
    assert.equal(await page.locator('.stage-region-terrain').count(), 0);
    await bounds(page, page.getByRole('button', { name: '准备挑战 →', exact: true }));
    await picture(page, `initial-${viewport.width}x${viewport.height}`);
    const before = await saved(page);
    await page.locator('.world-optional-records > summary').click();
    await page.locator('.world-optional-records > summary').click();
    assert.deepEqual(await saved(page), before);
    await selectRegion(page, '劫域门');
    assert.ok(await page.getByText('尚未开放', { exact: true }).isVisible());
    assert.deepEqual(await saved(page), before);
    await click(page, '查看前置地区 →');
    assert.ok((await page.locator('.world-region-heading').innerText()).includes('传功殿'));
    assert.deepEqual(await saved(page), before);
    await selectRegion(page, '界域关隘');
    assert.ok(await page.getByRole('button', { name: '险境1', exact: true }).isDisabled());
    const firstChoice = core.listRegionChallenges(await saved(page), 1).find(choice => !choice.finale);
    await click(page, `选择遭遇${firstChoice.title}`);
    assert.ok((await page.getByRole('region', { name: '选中遭遇' }).innerText()).includes(firstChoice.title));
    await click(page, '准备挑战 →');
    assert.ok((await page.locator('.battle-prep-screen').innerText()).includes('地区挑战'));
    await click(page, '← 返回');
    assert.ok(await page.getByRole('region', { name: '当前地区挑战' }).isVisible());
    report.检查.push(`${viewport.width}×${viewport.height}：游戏首屏、地区地图、首领/收益、见闻只读、锁定地区预览、遭遇选择与战前返回`);
    await context.close();
  }
  const { context, page } = await open(prepared(), { width: 375, height: 667 });
  await page.getByRole('button', { name: /地区地图/ }).click();
  await page.locator('.world-encounter-row').first().click();
  const initialSave = await saved(page);
  const first = await fight(page);
  assert.equal(first.battleSession.battle.status, 'won');
  assert.equal(first.chapterCleared, 1);
  assert.deepEqual(first.worldProgress.clearedRegions, [1]);
  assert.equal(first.worldProgress.selectedRegion, 1);
  assert.equal(first.stamina, initialSave.stamina);
  assert.ok(first.chapterFirstClearClaimed.includes(1));
  assert.deepEqual(first.narrative, initialSave.narrative);
  const assetSnapshot = { inventory: first.inventory, currencies: first.currencies, materials: first.materials, gold: first.gold };
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  const restored = await saved(page);
  assert.deepEqual({ inventory: restored.inventory, currencies: restored.currencies, materials: restored.materials, gold: restored.gold }, assetSnapshot);
  await click(page, '返回冒险');
  if (await page.getByRole('button', { name: /地区地图/ }).count()) {
    await page.getByRole('button', { name: /地区地图/ }).click();
  }
    if (await page.getByRole('button', { name: /地区地图/ }).count()) {
      await page.getByRole('button', { name: /地区地图/ }).click();
    }
  assert.ok(await page.getByRole('button', { name: '险境1', exact: true }).isEnabled());
  await picture(page, 'first-clear-world');
  await selectRegion(page, '迷瘴林');
  assert.ok((await page.locator('.world-region-heading').innerText()).includes('迷瘴林'));
  await selectRegion(page, '界域关隘');
  const beforeRevisit = await saved(page);
  const revisit = await fight(page);
  assert.equal(revisit.battleSession.battle.status, 'won');
  assert.equal(revisit.currencies.ticket, beforeRevisit.currencies.ticket);
  assert.equal(revisit.currencies.stardust, beforeRevisit.currencies.stardust);
  assert.deepEqual(revisit.worldProgress.clearedRegions, [1]);
  await click(page, '返回冒险');
  if (await page.getByRole('button', { name: /地区地图/ }).count()) {
    await page.getByRole('button', { name: /地区地图/ }).click();
  }
  await click(page, '险境1');
  const beforeDanger = await saved(page);
  await click(page, '准备挑战 →');
  assert.ok((await page.locator('.battle-prep-screen').innerText()).includes('体力 8'));
  await click(page, /^开始战斗/);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  const running = await saved(page);
  assert.equal(running.stamina, beforeDanger.stamina - 8);
  assert.equal(running.battleSession.staminaSpent, 8);
  assert.equal(running.battleSession.regionChallenge.dangerLevel, 1);
  await click(page, '跳过');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const danger = await saved(page);
  assert.equal(danger.battleSession.battle.status, 'won');
  assert.equal(danger.worldProgress.dangerClears[1], 1);
  assert.equal(danger.currencies.stardust, beforeDanger.currencies.stardust + 6);
  assert.equal(danger.recruitChallengeProgress, 8);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '再战此遭遇', exact: true }).waitFor();
  assert.deepEqual((await saved(page)).currencies, danger.currencies);
  await click(page, '再战此遭遇');
  assert.ok((await page.locator('.battle-prep-screen').innerText()).includes('体力 8'));
  await click(page, /^开始战斗/);
  await click(page, '跳过');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const dangerReplay = await saved(page);
  assert.equal(dangerReplay.battleSession.battle.status, 'won');
  assert.equal(dangerReplay.battleSession.regionChallenge.dangerLevel, 1);
  assert.equal(dangerReplay.stamina, danger.stamina - 8);
  assert.equal(dangerReplay.currencies.stardust, danger.currencies.stardust);
  assert.equal(dangerReplay.recruitChallengeProgress, 16);
  await click(page, '返回冒险');
  if (await page.getByRole('button', { name: /地区地图/ }).count()) {
    await page.getByRole('button', { name: /地区地图/ }).click();
  }
  assert.ok(await page.getByRole('button', { name: '险境2', exact: true }).isEnabled());
  await click(page, '险境2');
  const tierTwoRules = await page.getByRole('list', { name: '险境规则与应对' }).innerText();
  assert.match(tierTwoRules, /中排承压[\s\S]*敌阵催气/);
  await picture(page, 'danger-two-preview');
  report.检查.push('真实引擎UI夹具：正常首通、新地区与回访、首次奖励防重、险境8体力及刷新恢复、首次星尘/招募进度与下一档开放');
  report.战斗.push({ 正常: first.battleSession.battle.status, 回访: revisit.battleSession.battle.status,
    险境: danger.battleSession.battle.status, 险境重战: dangerReplay.battleSession.battle.status, 险境体力: danger.battleSession.staminaSpent });
  await context.close();

  for (const cleared of [4, 10]) {
    const { context: lateContext, page: latePage } = await open({ ...initial(), chapterCleared: cleared }, { width: 375, height: 667 });
    await latePage.getByRole('button', { name: /地区地图/ }).click();
    assert.ok(await latePage.getByRole('button', { name: '准备挑战 →', exact: true }).isEnabled());
    assert.ok((await latePage.locator('.world-encounter-row').count()) > 0);
    assert.ok(!(await latePage.locator('.adventure-world-screen').innerText()).includes('当前路线已完成'));
    await picture(latePage, `legacy-${cleared}`);
    await selectRegion(latePage, '界域关隘');
    assert.ok(await latePage.getByRole('button', { name: '险境1', exact: true }).isEnabled());
    report.检查.push(`旧档已通${cleared}地区：可回访和选险境，原内容尽头不再为空页面`);
    await lateContext.close();
  }
  const poor = { ...prepared(10), stamina: 0, staminaUpdatedAt: Date.now() };
  const { context: poorContext, page: poorPage } = await open(poor, { width: 375, height: 667 });
  assert.ok(await poorPage.locator('.pass-hunt').getByRole('button', { name: '拾遗 · 0体力' }).isEnabled());
  await poorPage.getByRole('button', { name: /地区地图/ }).click();
  await selectRegion(poorPage, '界域关隘');
  await click(poorPage, '险境1');
  const poorBefore = await saved(poorPage);
  assert.ok(await poorPage.getByRole('region', { name: '选中遭遇' }).getByRole('button', { name: /^体力不足/ }).isDisabled());
  assert.deepEqual(await saved(poorPage), poorBefore);
  report.检查.push('险境体力不足禁用，不扣资源；常规地区仍可选择');
  await poorContext.close();
  const devState = { ...initial(), chapterCleared: 1 };
  devState.worldProgress = { ...core.worldView(devState), dangerClears: { 1: 3 } };
  const { context: devContext, page: devPage } = await open(devState, { width: 375, height: 667 });
  const debug = devPage.locator('.console-debug');
  if (await debug.count()) {
    await debug.locator('summary').click();
    await click(devPage, '测试：过首领');
    await devPage.waitForFunction(key => JSON.parse(localStorage.getItem(key)).worldProgress.clearedRegions.length === 2, key);
    await click(devPage, '测试：开全图');
    await devPage.waitForFunction(key => JSON.parse(localStorage.getItem(key)).worldProgress.clearedRegions.length === 10, key);
    assert.equal((await saved(devPage)).worldProgress.dangerClears[1], 3);
    report.检查.push('DEV模拟工具：按世界权限开图，原险境纪录保留；不作为自然战斗通过证据');
  }
  await devContext.close();
  assert.equal(report.页面错误.length, 0);
  report.状态 = '通过';
} catch (error) {
  report.状态 = '失败'; report.错误 = error.stack;
  if (active && !active.isClosed()) await active.screenshot({ path: resolve(output, 'failed.png'), fullPage: true }).catch(() => {});
  throw error;
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
