import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';
import { firstBossCalibrationReport, prepareFirstBoss } from '../packages/game-core/dist/tools/firstBossJourney.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, 'docs/verification/2026-12-07-first-boss-recovery');
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'calibration-report.json'), JSON.stringify(firstBossCalibrationReport(), null, 2));
const report = { 日期: '2026-12-07', 说明: '独立测试档，真实引擎战败/结算。截图默认使用系统字体回退以隔离外链网络噪声，另独立模拟字体请求挂起。资源边界档不代表自然成长或玩家留存。', 检查: [], 页面错误: [], 网络失败: [] };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;

function lostFixture() {
  const initial = core.skipPrologueToMainline(core.createInitialPlayer(7));
  const boss = core.listRegionChallenges(initial).find(row => row.finale);
  const selected = core.selectRegionChallenge(initial, boss.id);
  const battle = core.buildRegionBattle(selected);
  const opened = core.startBattleSession(selected, battle, { id: 'real-first-boss-loss', source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(opened.ok);
  const final = core.runAutoBattle(battle, selected.seed);
  assert.equal(final.status, 'lost');
  return core.settleBattleSession(opened.state, final, opened.state.battleSession.id).state;
}
async function open(player, viewport = { width: 375, height: 667 }, expectRecovery = true, stallFonts = false) {
  let saved;
  core.persistPlayer({ load: () => null, save: value => { saved = value; }, clear: () => {} }, player);
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  if (stallFonts) await context.route('https://fonts.googleapis.com/**', () => {});
  else if (process.env.VERIFY_FONT_MODE !== 'remote') await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await context.addInitScript(({ key, saved }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(saved));
  }, { key, saved });
  const page = await context.newPage();
  active = page;
  page.on('pageerror', error => report.页面错误.push(error.message));
  page.on('requestfailed', request => report.网络失败.push({ 地址: request.url(), 原因: request.failure()?.errorText,
    字体降级模拟: request.url().startsWith('https://fonts.googleapis.com/') }));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  // 保留既有一次性教学，按真实“稍后再说”操作关闭，不伪造已读状态。
  const teaching = page.getByRole('dialog', { name: '精锐把门' });
  if (await teaching.isVisible()) await teaching.getByRole('button', { name: '稍后再说', exact: true }).click();
  if (expectRecovery) await page.getByRole('region', { name: '战败后的成长选择' }).waitFor();
  else await page.getByRole('region', { name: '当前地区挑战' }).waitFor();
  return { page, context };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const assets = state => ({ gold: state.gold, currencies: state.currencies, materials: state.materials,
  stamina: state.stamina, inventory: state.inventory, roster: state.roster, formation: state.formation, worldProgress: state.worldProgress });
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到按钮：${name}`);
}
async function bounds(page, button) {
  await button.scrollIntoViewIfNeeded();
  const b = await button.boundingBox(), v = page.viewportSize();
  assert.ok(b && b.height >= 44 && b.width >= 44 && b.x >= -1 && b.y >= -1 && b.x + b.width <= v.width + 1 && b.y + b.height <= v.height + 1, JSON.stringify({ b, v }));
}
async function picture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
  await page.locator('.stage-result-scroll').evaluate(node => { node.scrollTop = 0; });
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }, { width: 375, height: 667 }, { width: 812, height: 375 }]) {
    const initial = lostFixture();
    const { page, context } = await open(initial, viewport);
    const before = await saved(page), summary = core.battleRecovery(before, before.battleSession.battle);
    assert.equal(await page.locator('.battle-recovery-fact').innerText(), summary.fact);
    assert.equal(await page.locator('.battle-recovery-actions article').count(), summary.actions.length);
    for (const button of await page.locator('.battle-recovery-panel button').all()) await bounds(page, button);
    await picture(page, `defeat-${viewport.width}x${viewport.height}`);
    const training = summary.actions.find(action => action.kind === 'character');
    await click(page, '查看培养 →');
    await page.locator('.stage-character-sheet').waitFor();
    const after = await saved(page);
    assert.deepEqual(assets(after), assets(before), '培养入口不消耗资源');
    assert.equal(after.battleSession, undefined);
    assert.ok((await page.locator('.stage-character-sheet').innerText()).includes(core.getTemplate(training.targetId).name));
    await click(page, '境界');
    const expected = core.previewCultivationStep(after, training.targetId);
    await click(page, /^修炼 ·/);
    await page.waitForFunction(({ key, id, nodes }) => JSON.parse(localStorage.getItem(key)).roster[id].cultivationNodes === nodes + 1,
      { key, id: training.targetId, nodes: core.getProgress(after, training.targetId).cultivationNodes ?? 0 });
    const trained = await saved(page);
    assert.equal(trained.currencies.xiuwei, after.currencies.xiuwei - expected.cost);
    await click(page, '返回');
    await page.getByRole('region', { name: '当前地区挑战' }).waitFor();
    assert.equal((await saved(page)).worldProgress.selectedRegion, before.worldProgress.selectedRegion);
    report.检查.push(`${viewport.width}×${viewport.height}：真实战败事实、紧凑面板、44×44目标、培养入口不扣费、确认修炼真实扣费、返回原地区`);
    await context.close();
  }
  for (const kind of ['formation', 'tower', 'gacha', 'gear']) {
    const fixture = lostFixture();
    if (kind === 'tower') { fixture.currencies.xiuwei = 0; fixture.currencies.ticket = 0; fixture.materials = {}; }
    if (kind === 'gacha') fixture.currencies.ticket = 2;
    const { page, context } = await open(fixture);
    const before = await saved(page);
    const recovery = core.battleRecovery(before, before.battleSession.battle);
    const action = kind === 'gear' ? recovery.gearRoute : recovery.actions.find(action => action.kind === kind);
    assert.ok(action);
    if (kind === 'gear') await click(page, '查看刷装副本 →');
    else await page.locator(`.battle-recovery-actions article[data-kind="${kind}"] button`).click();
    if (kind === 'formation') await page.getByRole('heading', { name: '布阵', exact: true }).waitFor();
    if (kind === 'tower') assert.ok(await page.getByRole('button', { name: '修炼塔', exact: true }).getAttribute('aria-pressed') === 'true');
    if (kind === 'gacha') await page.locator('.partner-recruit-screen').waitFor();
    if (kind === 'gear') assert.equal(await page.getByRole('button', { name: '副本', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(assets(await saved(page)), assets(before), `${kind}跳转不改变资产`);
    assert.equal((await saved(page)).battleSession, undefined);
    const label = { formation: '布阵', tower: '修炼塔', gacha: '寻访', gear: '刷装' }[kind];
    report.检查.push(`${label}资源边界档：导航到正确页面，入口不消费或发奖，会话清理且资产保留`);
    await context.close();
  }
  const poor = lostFixture();
  poor.currencies.xiuwei = 0; poor.currencies.ticket = 0; poor.materials = {}; poor.stamina = 0; poor.staminaUpdatedAt = Date.now();
  const { page: poorPage, context: poorContext } = await open(poor);
  assert.ok((await poorPage.locator('.battle-recovery-actions').innerText()).includes('体力不足（0/5）'));
  assert.equal(await poorPage.locator('[data-kind="character"], [data-kind="gacha"]').count(), 0);
  report.检查.push('资源不足：无虚假可培养或空抽入口，塔体力缺口明确显示');
  await poorContext.close();

  const { page, context } = await open(lostFixture());
  const before = await saved(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    window.restoreRecoveryStorage = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = () => { throw new DOMException('测试禁止保存', 'QuotaExceededError'); };
  });
  await click(page, '查看培养 →');
  await page.getByRole('button', { name: '重试保存并恢复', exact: true }).waitFor();
  assert.ok(await page.getByRole('region', { name: '战败后的成长选择' }).isVisible());
  assert.deepEqual(await saved(page), before);
  await page.evaluate(() => window.restoreRecoveryStorage());
  await click(page, '重试保存并恢复');
  await page.getByRole('region', { name: '当前地区挑战' }).waitFor();
  assert.deepEqual(assets(await saved(page)), assets(before));
  report.检查.push('保存失败：留在战败页不导航或消费；恢复存储重试后资产不变');
  await context.close();

  // 准备状态来自实际战斗与扣费，不是高等级/补资源夹具。
  const journey = prepareFirstBoss(7);
  const { page: grownPage, context: grownContext } = await open(journey.grown, { width: 375, height: 667 }, false);
  const beforeBoss = await saved(grownPage);
  const boss = core.listRegionChallenges(beforeBoss, 1).find(row => row.finale);
  await click(grownPage, `选择遭遇${boss.title}`);
  await click(grownPage, '准备挑战 →');
  await click(grownPage, /^开始战斗/);
  await click(grownPage, '跳过');
  await grownPage.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const cleared = await saved(grownPage);
  assert.equal(cleared.battleSession.battle.status, 'won');
  assert.ok(cleared.worldProgress.clearedRegions.includes(1));
  assert.equal(cleared.stamina, beforeBoss.stamina, '常规首领不扣体力');
  assert.ok(cleared.chapterFirstClearClaimed.includes(1));
  await click(grownPage, '返回冒险');
  assert.ok(await grownPage.getByRole('button', { name: /探索迷瘴林/ }).isVisible());
  report.检查.push('自然资源准备档：六场真实刷装与已有培养后，在浏览器实际击败首领、发一次首通包并出现新地区入口；未补资源或强制胜利');
  await grownContext.close();
  const { page: offlinePage, context: offlineContext } = await open(lostFixture(), { width: 375, height: 667 }, true, true);
  assert.equal(await offlinePage.locator('link[href*="fonts.googleapis.com/css2"]').getAttribute('media'), 'print');
  assert.ok((await offlinePage.locator('.battle-recovery-fact').innerText()).includes('首先退场'));
  await bounds(offlinePage, offlinePage.getByRole('button', { name: '查看培养 →', exact: true }));
  // 刻意保持字体请求未完成；截图工具会等待fonts.ready，故这里验证实际控件及导航。
  const offlineBefore = await saved(offlinePage);
  await click(offlinePage, '查看培养 →');
  await offlinePage.locator('.stage-character-sheet').waitFor();
  assert.deepEqual(assets(await saved(offlinePage)), assets(offlineBefore));
  report.检查.push('字体服务无响应模拟：外链保持未完成，系统字体下游戏仍初始化、战败事实可读、培养入口可点击');
  await offlineContext.close();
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
