import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, 'docs/verification/2026-12-06-source-synergy');
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
const report = { 日期: '2026-12-06', 说明: '进阶UI夹具覆盖新来源/角色/装备，不证明自然开荒、资源获取或玩家胜率；战斗仍走实际引擎与唯一结算。',
  检查: [], 页面错误: [], 战斗: [] };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;

function advancedFixture() {
  let state = core.skipPrologueToMainline(core.createInitialPlayer(2001));
  const ids = ['hero', 'huangzhong', 'huatuo', 'xuchu'];
  state = { ...state, chapterCleared: 4, encounterIndex: 0,
    roster: { ...state.roster }, formation: { hero: 5, huangzhong: 8, huatuo: 7, xuchu: 2 } };
  for (const id of ids) state.roster[id] = { ...state.roster[id], owned: true, level: 15, breakthroughTier: 2, cultivationNodes: 4 };
  for (const [id, member] of [
    ['cinder_lock', 'hero'], ['cinder_soul', 'huangzhong'], ['first_barrier', 'hero'],
    ['cleanse_charm', 'huatuo'], ['shield_rebound', 'xuchu'],
  ]) {
    const def = core.SIGNATURE_GEAR.find(def => def.id === id);
    const crafted = core.forgeSourceEquipment({ ...state, equipmentFragments: 16 }, def.dungeonId, def.slot, { signatureId: id });
    assert.ok(crafted.ok);
    state = core.equipItem(crafted.state, crafted.item.id, member);
  }
  return state;
}
async function open(state, viewport) {
  let save;
  core.persistPlayer({ load: () => null, save: value => { save = JSON.parse(JSON.stringify(value)); }, clear: () => {} }, state);
  const context = await browser.newContext({ viewport });
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  const page = await context.newPage();
  active = page;
  page.on('pageerror', e => report.页面错误.push(e.message));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  return { context, page };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到按钮：${name}`);
}
async function selectSource(page, label) {
  await page.getByRole('searchbox', { name: '搜索副本' }).fill(label);
  await page.locator('.stage-dungeon-row').filter({ hasText: label }).click();
}
async function picture(page, name) {
  await page.waitForFunction(() => !document.querySelector('.game-obtain-float-line'));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
async function bounds(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const b = await locator.boundingBox(), v = page.viewportSize();
  assert.ok(b && b.x >= -1 && b.y >= -1 && b.x + b.width <= v.width + 1 && b.y + b.height <= v.height + 1);
}

try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }, { width: 375, height: 667 }]) {
    const { context, page } = await open(advancedFixture(), viewport);
    await click(page, '历练');
    await selectSource(page, '油火');
    assert.equal(await page.locator('.loot-preview-signatures button').count(), 2);
    assert.ok((await page.getByRole('region', { name: '副本应对' }).innerText()).includes('禁疗/沉默'));
    await click(page, '检视来源装备油火·封生刃');
    const dialog = page.getByRole('dialog', { name: '油火·封生刃' });
    const text = await dialog.innerText();
    assert.ok(text.includes('35%') && text.includes('禁疗2回合') && text.includes('8%'));
    await bounds(page, dialog.getByRole('button', { name: '关闭', exact: true }));
    await picture(page, `oil-inspect-${viewport.width}x${viewport.height}`);
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    await page.getByRole('tab', { name: '困难', exact: true }).click();
    assert.ok((await page.locator('.stage-enemy-preview').innerText()).includes('双医'));
    await click(page, '准备挑战 →');
    const tools = page.getByRole('region', { name: '当前队伍手段' });
    assert.ok((await tools.innerText()).includes('禁疗·装'));
    assert.ok((await tools.innerText()).includes('净化'));
    await bounds(page, page.getByRole('button', { name: /^开始战斗/ }));
    await picture(page, `oil-prep-${viewport.width}x${viewport.height}`);
    await click(page, /^开始战斗/);
    await click(page, '跳过');
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
    const result = await saved(page);
    assert.equal(result.battleSession.battle.encounterId, 'boss_oil_furnace');
    assert.deepEqual(result.battleSession.battle.enemy.units.filter(unit => unit.role === 'st_heal').map(unit => unit.slot).sort(), [5, 6]);
    if (result.battleSession.battle.status === 'won') await page.locator('.night-win button').click();
    await page.locator('.battle-summary-panel > summary').click();
    // 非地标div用其明确的aria标签定位。
    assert.ok(await page.locator('[aria-label="装备实际触发"]').isVisible());
    assert.ok((await page.locator('[aria-label="装备实际触发"]').innerText()).includes('先手结界'));
    await picture(page, `oil-result-${viewport.width}x${viewport.height}`);
    await page.reload();
    const restored = await saved(page);
    assert.equal(restored.gold, result.gold);
    assert.deepEqual(restored.inventory, result.inventory);
    assert.deepEqual(restored.battleSession.battle.events, result.battleSession.battle.events);
    assert.deepEqual(restored.currencies, result.currencies);
    assert.deepEqual(restored.materials ?? {}, result.materials ?? {});
    await click(page, '收下 · 返回副本');
    await selectSource(page, '叠盾');
    assert.equal(await page.locator('.loot-preview-signatures button').count(), 2);
    await click(page, '检视来源装备叠盾·蚀界');
    assert.ok((await page.getByRole('dialog', { name: '叠盾·蚀界' }).innerText()).includes('抗驱散'));
    await page.getByRole('dialog', { name: '叠盾·蚀界' }).getByRole('button', { name: '关闭', exact: true }).click();
    await picture(page, `shield-source-${viewport.width}x${viewport.height}`);
    report.检查.push(`${viewport.width}×${viewport.height}：两条来源招牌/概率/弹窗、困难双医、技能与装备标签、实际触发及刷新防重`);
    report.战斗.push({ 视口: viewport, 结果: result.battleSession.battle.status, 体力: result.stamina,
      敌方医士阵位: [5, 6], 特技: core.summarizeBattle(result.battleSession.battle).equipmentProcs });
    await context.close();
  }
  const base = core.skipPrologueToMainline(core.createInitialPlayer(2001));
  const { context, page } = await open(base, { width: 375, height: 667 });
  await click(page, '历练');
  await selectSource(page, '油火');
  assert.equal(await page.getByRole('button', { name: '尚未开放', exact: true }).isEnabled(), false);
  const before = await saved(page);
  await click(page, '检视来源装备油火·封生刃');
  await page.getByRole('dialog', { name: '油火·封生刃' }).getByRole('button', { name: '关闭', exact: true }).click();
  assert.deepEqual((await saved(page)).inventory, before.inventory);
  assert.equal((await saved(page)).stamina, before.stamina);
  report.检查.push('新档只可预览未来来源：锁定阻止开战，检视不发装备或消耗体力');
  await context.close();
  assert.equal(report.页面错误.length, 0);
  report.状态 = '通过';
} catch (e) {
  report.状态 = '失败'; report.错误 = e.stack;
  if (active && !active.isClosed()) await active.screenshot({ path: resolve(output, 'failed.png'), fullPage: true }).catch(() => {});
  throw e;
} finally {
  await writeFile(resolve(output, 'browser-report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
