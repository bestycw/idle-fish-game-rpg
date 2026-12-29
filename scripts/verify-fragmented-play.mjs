import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES
  ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json'))
  : createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const output = resolve(project, process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-06-fragmented-play');
const key = 'moyu-xiuxian-save-v4';
await mkdir(output, { recursive: true });

let seedSave;
core.persistPlayer({
  load: () => null, save: state => { seedSave = JSON.parse(JSON.stringify(state)); }, clear: () => undefined,
}, core.skipPrologueToMainline(core.createInitialPlayer(7)));
const report = { date: '2026-12-06', url, seed: 7, fontMode: process.env.VERIFY_FONT_MODE === 'system' ? '系统字体回退模拟' : '正常外链字体', checks: [], errors: [] };
const browser = await chromium.launch({ headless: true, channel: process.env.VERIFY_BROWSER_CHANNEL ?? 'chrome' });

async function contextFor(save, viewport = { width: 1280, height: 800 }) {
  const context = await browser.newContext({ viewport });
  if (process.env.VERIFY_FONT_MODE === 'system') await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  return { context, page };
}

async function click(page, name) {
  const buttons = await page.getByRole('button', { name, exact: typeof name === 'string' }).all();
  for (const button of buttons) {
    if (await button.isVisible()) {
      await button.click();
      return;
    }
  }
  throw new Error(`未找到可见按钮：${name}`);
}

const saveOf = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
async function waitSession(page, phase) {
  await page.waitForFunction(({ key, phase }) => {
    const state = JSON.parse(localStorage.getItem(key) ?? 'null');
    return state?.battleSession?.phase === phase;
  }, { key, phase });
  return saveOf(page);
}
async function enterFirstDungeon(page) {
  await click(page, '历练');
  await page.getByRole('button', { name: '准备挑战 →', exact: true }).waitFor();
  await click(page, '准备挑战 →');
  await page.getByRole('button', { name: /^开始战斗/ }).waitFor();
}
async function finishActualBattle(page) {
  await click(page, '跳过'); // 使用真实 runAutoBattle，不使用开发秒杀。
  const saved = await waitSession(page, 'settled');
  return saved;
}

let activePage;
try {
  const { context, page } = await contextFor(seedSave);
  activePage = page;
  await enterFirstDungeon(page);
  await click(page, '保存');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).teamPresets?.length === 1, key);
  await click(page, /^开始战斗/);
  await waitSession(page, 'running');
  await click(page, '暂停');
  const paused = await saveOf(page);
  assert.equal(paused.stamina, seedSave.stamina - core.staminaCostForDungeon('gear_break_wall'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '继续战斗', exact: true }).waitFor();
  const restored = await saveOf(page);
  assert.equal(restored.battleSession.id, paused.battleSession.id);
  assert.deepEqual(restored.battleSession.battle, paused.battleSession.battle);
  assert.equal(restored.stamina, paused.stamina);
  await page.screenshot({ path: resolve(output, 'desktop-restored-battle.png'), fullPage: true });
  report.checks.push('开战只扣费一次；刷新恢复同一快照且保持暂停');

  const settled = await finishActualBattle(page);
  assert.equal(settled.battleSession.battle.status, 'won');
  await page.locator('.night-win button').click();
  await page.locator('.battle-summary-panel > summary').click();
  assert.equal(await page.locator('.battle-summary-panel tbody tr').count(), settled.battleSession.battle.player.units.length);
  await page.screenshot({ path: resolve(output, 'desktop-settlement-summary.png'), fullPage: true });
  await page.keyboard.press('Escape');
  await page.locator('.pass-loot-grid button').first().click();
  await click(page, '☆ 收藏保护');
  const favorited = await saveOf(page);
  const dropId = favorited.battleSession.settlement.equipment.id;
  assert.equal(favorited.inventory.find(item => item.id === dropId).favorite, true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '再刷一把', exact: true }).waitFor();
  const once = await saveOf(page);
  assert.equal(once.wins, settled.wins);
  assert.equal(once.gold, settled.gold);
  assert.equal(once.inventory.length, settled.inventory.length);
  assert.equal(once.inventory.find(item => item.id === dropId).favorite, true);
  report.checks.push('真实战斗胜利；复盘显示；结算刷新不重复奖励；收藏保留');

  await click(page, '再刷一把');
  await waitSession(page, 'running');
  await click(page, '暂停');
  const repeated = await saveOf(page);
  assert.notEqual(repeated.battleSession.id, once.battleSession.id);
  assert.equal(repeated.stamina, once.stamina - core.staminaCostForDungeon('gear_break_wall'));
  assert.equal(await page.getByRole('button', { name: /^开始战斗/ }).count(), 0);
  await finishActualBattle(page);
  await click(page, '调整队伍再战 ›');
  assert.equal((await saveOf(page)).battleSession, undefined);
  await click(page, '← 返回');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: '冒险', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: '再刷一把', exact: true }).count(), 0);
  report.checks.push('原阵直接再战；调整后返回清除旧结算会话');

  await enterFirstDungeon(page);
  await click(page, '方案 1');
  assert.deepEqual((await saveOf(page)).formation, seedSave.formation);
  await click(page, /^开始战斗/);
  await finishActualBattle(page);
  await click(page, '连刷 5 场');
  await waitSession(page, 'running');
  await click(page, '暂停');
  assert.equal((await saveOf(page)).battleSession.repeatRemaining, 4);
  await finishActualBattle(page);
  await waitSession(page, 'running');
  await click(page, '暂停');
  assert.equal((await saveOf(page)).battleSession.repeatRemaining, 3);
  await click(page, /停止连刷（余/);
  const stopped = await saveOf(page);
  assert.equal(stopped.battleSession.repeatRemaining, 0);
  assert.equal(stopped.battleSession.phase, 'running');
  await page.waitForTimeout(1900);
  assert.equal((await saveOf(page)).battleSession.id, stopped.battleSession.id);
  await finishActualBattle(page);
  report.checks.push('方案恢复；连刷4→3真实推进；停止不删除当前战斗或奖励');

  // 模拟浏览器禁止写入，验证付款未落盘时不启动；重试后恢复，而非重新扣款。
  const beforeFailure = await saveOf(page);
  await page.evaluate(() => {
    window.__verifyOriginalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException('验证存储失败', 'QuotaExceededError'); };
  });
  await click(page, '再刷一把');
  await page.getByRole('alertdialog', { name: '暂时无法保存' }).waitFor();
  assert.equal((await saveOf(page)).stamina, beforeFailure.stamina);
  await page.evaluate(() => { Storage.prototype.setItem = window.__verifyOriginalSetItem; });
  await click(page, '重试保存并恢复');
  await page.getByRole('button', { name: '继续战斗', exact: true }).waitFor();
  const afterRetry = await saveOf(page);
  assert.equal(afterRetry.stamina, beforeFailure.stamina - core.staminaCostForDungeon('gear_break_wall'));
  assert.equal(afterRetry.battleSession.phase, 'running');
  report.checks.push('存储失败暂停且不静默启动；重试恢复，同一场只扣费一次');
  await finishActualBattle(page);
  const finalSave = await saveOf(page);
  await click(page, '收下 · 返回副本');
  await click(page, '行囊');
  await click(page, '去刷装备 ›');
  const afterShortcut = await saveOf(page);
  assert.equal(afterShortcut.gold, finalSave.gold);
  assert.deepEqual(afterShortcut.inventory, finalSave.inventory);
  assert.deepEqual(afterShortcut.roster, finalSave.roster);
  report.checks.push('行囊刷装快捷入口只导航，不将点击事件当成玩家状态保存');

  const batchCheck = await contextFor(seedSave);
  activePage = batchCheck.page;
  await enterFirstDungeon(batchCheck.page);
  await click(batchCheck.page, /^开始战斗/);
  const batchBefore = await finishActualBattle(batchCheck.page);
  await click(batchCheck.page, '连刷 5 场');
  for (let index = 0; index < 5; index++) {
    const current = await finishActualBattle(batchCheck.page);
    assert.equal(current.battleSession.battle.status, 'won');
    assert.equal(current.battleSession.repeatRemaining, 4 - index);
    assert.equal(current.battleSession.huntBatch.wins, index + 1);
    if (index < 4) await waitSession(batchCheck.page, 'running');
  }
  await batchCheck.page.waitForTimeout(1900);
  const batchAfter = await saveOf(batchCheck.page);
  assert.equal(batchAfter.wins, batchBefore.wins + 5);
  assert.equal(batchAfter.stamina, batchBefore.stamina - 5 * core.staminaCostForDungeon('gear_break_wall'));
  assert.equal(batchAfter.battleSession.phase, 'settled');
  assert.equal(batchAfter.battleSession.repeatRemaining, 0);
  await batchCheck.context.close();
  report.checks.push('完整5场真实战斗结算：仅增加5次胜利、扣5场体力，没有第6场');

  for (const viewport of [{ width: 375, height: 812 }, { width: 375, height: 667 }, { width: 1280, height: 720 }]) {
    const mobile = await contextFor(finalSave, viewport);
    activePage = mobile.page;
    await mobile.page.getByRole('button', { name: '再刷一把', exact: true }).waitFor();
    await mobile.page.locator('.night-win button').click();
    await mobile.page.locator('.battle-summary-panel > summary').click();
    await mobile.page.keyboard.press('Escape');
    assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    const repeat = await mobile.page.getByRole('button', { name: '再刷一把', exact: true }).boundingBox();
    assert.ok(repeat && repeat.y >= 0 && repeat.y + repeat.height <= viewport.height + 1, '再战按钮应在视口内');
    await mobile.page.screenshot({ path: resolve(output, `summary-${viewport.width}x${viewport.height}.png`), fullPage: true });
    // 此前多次付费后余量不足时，另用一次真实首胜的存档验证战斗按钮。
    if (finalSave.stamina < 5 * core.staminaCostForDungeon('gear_break_wall')) {
      await mobile.page.evaluate(({ key, batchBefore }) => localStorage.setItem(key, JSON.stringify(batchBefore)), { key, batchBefore });
      await mobile.page.reload({ waitUntil: 'domcontentloaded' });
      await mobile.page.getByRole('button', { name: '连刷 5 场' }).waitFor();
    }
    await click(mobile.page, '连刷 5 场');
    await waitSession(mobile.page, 'running');
    await click(mobile.page, '暂停');
    assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, '战斗工具栏不能导致横向页面溢出');
    for (const name of ['继续战斗', '跳过', '完整战报', /停止连刷（余/]) {
      const box = await mobile.page.getByRole('button', { name, exact: typeof name === 'string' }).boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= viewport.width + 1 &&
        box.y >= 0 && box.y + box.height <= viewport.height + 1, `战斗按钮 ${name} 不能被裁切`);
    }
    await mobile.page.screenshot({ path: resolve(output, `battle-${viewport.width}x${viewport.height}.png`), fullPage: true });
    await click(mobile.page, /停止连刷（余/);
    await finishActualBattle(mobile.page);
    await click(mobile.page, '调整队伍再战 ›');
    const start = await mobile.page.getByRole('button', { name: /^开始战斗/ }).boundingBox();
    assert.ok(start && start.y >= 0 && start.y + start.height <= viewport.height + 1, '开战按钮应在视口内');
    await mobile.page.screenshot({ path: resolve(output, `prep-${viewport.width}x${viewport.height}.png`), fullPage: true });
    await mobile.context.close();
    report.checks.push(`${viewport.width}×${viewport.height}：战斗、结算、准备均无横向页面溢出，复盘可滚动，关键按钮可见`);
  }

  const corrupted = structuredClone(finalSave);
  corrupted.battleSession.battle.encounterModifierIds = {};
  const bad = await contextFor(corrupted);
  activePage = bad.page;
  assert.equal((await saveOf(bad.page)).gold, corrupted.gold);
  assert.equal((await saveOf(bad.page)).battleSession, undefined);
  await bad.context.close();
  report.checks.push('损坏会话被隔离，已有金币与装备不重置');

  const firstVisit = await browser.newContext();
  if (process.env.VERIFY_FONT_MODE === 'system') await firstVisit.route('https://fonts.googleapis.com/**', route => route.abort());
  await firstVisit.addInitScript(() => {
    if (sessionStorage.getItem('verify-storage-restored')) return;
    window.__verifyOriginalSetItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException('验证首次保存失败', 'QuotaExceededError'); };
  });
  const firstPage = await firstVisit.newPage();
  firstPage.on('pageerror', error => report.errors.push(error.message));
  activePage = firstPage;
  await firstPage.goto(url, { waitUntil: 'domcontentloaded' });
  await firstPage.getByRole('alertdialog', { name: '暂时无法保存' }).waitFor();
  assert.equal(await firstPage.evaluate(key => localStorage.getItem(key), key), null);
  await firstPage.evaluate(() => {
    Storage.prototype.setItem = window.__verifyOriginalSetItem;
    sessionStorage.setItem('verify-storage-restored', '1');
  });
  await click(firstPage, '重试保存并恢复');
  await firstPage.getByRole('button', { name: /^开打 · .*体力/ }).waitFor();
  assert.ok(await saveOf(firstPage));
  await firstVisit.close();
  report.checks.push('首次打开禁止存储不白屏，解释原因；恢复存储后可重试');

  const deniedRead = await browser.newContext();
  if (process.env.VERIFY_FONT_MODE === 'system') await deniedRead.route('https://fonts.googleapis.com/**', route => route.abort());
  const previousSave = { ...finalSave, gold: 731 };
  await deniedRead.addInitScript(({ key, save }) => {
    if (sessionStorage.getItem('verify-reading-restored')) return;
    localStorage.setItem(key, JSON.stringify(save));
    window.__verifyOriginalGetItem = Storage.prototype.getItem;
    window.__verifyOriginalSetItem = Storage.prototype.setItem;
    Storage.prototype.getItem = function () { throw new DOMException('验证读取权限错误', 'SecurityError'); };
    Storage.prototype.setItem = function () { throw new DOMException('验证写入权限错误', 'SecurityError'); };
  }, { key, save: previousSave });
  const deniedPage = await deniedRead.newPage();
  deniedPage.on('pageerror', error => report.errors.push(error.message));
  activePage = deniedPage;
  await deniedPage.goto(url, { waitUntil: 'domcontentloaded' });
  await deniedPage.getByRole('alertdialog', { name: '暂时无法保存' }).waitFor();
  const untouched = await deniedPage.evaluate(key => JSON.parse(window.__verifyOriginalGetItem.call(localStorage, key)), key);
  assert.equal(untouched.gold, 731);
  await deniedPage.evaluate(() => {
    Storage.prototype.getItem = window.__verifyOriginalGetItem;
    Storage.prototype.setItem = window.__verifyOriginalSetItem;
    sessionStorage.setItem('verify-reading-restored', '1');
  });
  await click(deniedPage, '重试保存并恢复');
  await deniedPage.getByRole('button', { name: '再刷一把', exact: true }).waitFor();
  const readRestored = await saveOf(deniedPage);
  assert.equal(readRestored.gold, 731);
  assert.deepEqual(readRestored.inventory, previousSave.inventory);
  await deniedRead.close();
  report.checks.push('已有存档读写暂时被禁止：恢复后优先读旧档，金币731及装备未被临时新档覆盖');

  assert.deepEqual(report.errors, []);
  report.status = '通过';
  await context.close();
} catch (error) {
  report.status = '失败';
  report.failure = error.stack;
  if (activePage && !activePage.isClosed()) {
    await activePage.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }).catch(() => undefined);
    report.visibleText = await activePage.locator('body').innerText().catch(() => '');
  }
  process.exitCode = 1;
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  console.log(JSON.stringify(report, null, 2));
}
