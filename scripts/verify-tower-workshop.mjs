import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES
  ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, 'docs/verification/2026-12-06-playable-tower-workshop');
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const report = { 日期: '2026-12-06', 检查: [], 页面错误: [], 成长准备: {}, 试玩: [] };
let active;
const initial = () => core.skipPrologueToMainline(core.createInitialPlayer(2001));
async function open(state, viewport) {
  let save;
  core.persistPlayer({ load: () => null, save: value => { save = JSON.parse(JSON.stringify(value)); }, clear: () => {} }, state);
  const context = await browser.newContext({ viewport });
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  const page = await context.newPage();
  active = page;
  page.on('pageerror', error => report.页面错误.push(error.message));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  return { page, context };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`未找到可见按钮：${name}`);
}
async function bounds(page, button) {
  await button.scrollIntoViewIfNeeded();
  const b = await button.boundingBox(), v = page.viewportSize();
  assert.ok(b && b.x >= -1 && b.y >= -1 && b.x + b.width <= v.width + 1 && b.y + b.height <= v.height + 1, '操作按钮完整可达');
}
async function screenshot(page, name) {
  await page.waitForFunction(() => !document.querySelector('.game-obtain-float-line'));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '不能横向溢出');
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
async function finish(page) {
  await click(page, '跳过');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  return saved(page);
}
function preparedWorkshop() {
  let state = initial();
  for (let i = 0; i < 5; i++) {
    const battle = core.createBattle(core.buildPlayerParty(state), state.seed + state.wins,
      core.pickUnlockedEncounterIndex(state, 'gear_break_wall', state.encounterIndex),
      { pressure: core.gearDungeonBattlePressure('gear_break_wall'), rollEncounterModifiers: true });
    const opened = core.startBattleSession(state, battle, { id: `forge-hunt-${i}`, source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' });
    assert.ok(opened.ok);
    const final = core.runAutoBattle(battle, state.seed);
    assert.equal(final.status, 'won');
    state = core.clearBattleSession(core.settleBattleSession(opened.state, final, opened.state.battleSession.id).state);
    for (const id of Object.keys(state.formation)) state = core.autoEquipBest(state, id).state;
  }
  let guards = 0;
  while (state.gold < 65 && guards < 20) {
    const choice = core.listRegionChallenges(state).find(row => !row.finale && row.waveIndex === 0);
    const selected = core.selectRegionChallenge(state, choice.id);
    const battle = core.createBattle(core.buildPlayerParty(selected), selected.seed + selected.wins + 1000,
      core.currentChapterEncounterIndex(selected), { pressure: core.chapterBattlePressure(selected), rollEncounterModifiers: true });
    const opened = core.startBattleSession(selected, battle, { id: `forge-guard-${guards}`, source: 'chapter', dungeonId: 'gear_break_wall', returnTo: 'hub' });
    const final = core.runAutoBattle(battle, selected.seed);
    assert.equal(final.status, 'won');
    state = core.clearBattleSession(core.settleBattleSession(opened.state, final, opened.state.battleSession.id).state);
    guards++;
  }
  let mines = 0;
  while ((state.enhanceStones ?? 0) < 5 && core.canMine(state)) {
    const result = core.doMine(state, 'mine_iron');
    assert.ok(result.ok);
    state = result.state; mines++;
  }
  assert.ok(state.gold >= 60 && state.enhanceStones >= 5, '使用真实收入，不补满资源');
  report.成长准备 = { 方法: '5场实际刷装、免费守卫与现有铁矿采集；不额外发材料或金币',
    刷装: 5, 守卫: guards, 采集: mines, 灵石: state.gold, 强化石: state.enhanceStones, 体力: state.stamina };
  return state;
}

try {
  const workshopSave = preparedWorkshop();
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }, { width: 375, height: 667 }]) {
    const { page, context } = await open(initial(), viewport);
    await click(page, '历练');
    await click(page, '修炼塔');
    await bounds(page, page.getByRole('button', { name: '挑战第1层 →' }));
    assert.equal(await page.getByRole('button', { name: '复修补给' }).isEnabled(), false);
    await screenshot(page, `tower-${viewport.width}x${viewport.height}`);
    await click(page, '挑战第1层 →');
    assert.ok((await page.locator('.battle-prep-screen').innerText()).includes('第1层'));
    await click(page, /^开始战斗/);
    await click(page, '暂停');
    const paused = await saved(page);
    assert.equal(paused.battleSession.towerFloor, 1);
    assert.equal(paused.stamina, 95);
    await page.reload();
    await page.getByRole('button', { name: '继续战斗', exact: true }).waitFor();
    assert.equal((await saved(page)).battleSession.id, paused.battleSession.id);
    const won = await finish(page);
    assert.equal(won.battleSession.battle.status, 'won');
    assert.equal(won.towerFloor, 2);
    assert.equal(won.currencies.xiuwei, 49);
    assert.deepEqual(won.inventory, paused.inventory);
    await bounds(page, page.getByRole('button', { name: '返回修炼塔' }));
    await screenshot(page, `tower-result-${viewport.width}x${viewport.height}`);
    await page.reload();
    const restored = await saved(page);
    assert.deepEqual(restored.currencies, won.currencies);
    assert.equal(restored.towerFloor, 2);
    await click(page, '返回修炼塔');
    assert.equal(await page.getByRole('button', { name: '修炼塔', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.ok(await page.getByRole('button', { name: '挑战第2层 →' }).isVisible());
    await click(page, '复修补给');
    const revisit = await saved(page);
    assert.equal(revisit.towerFloor, 2);
    assert.equal(revisit.currencies.xiuwei, 57);
    assert.equal(revisit.currencies.stardust, won.currencies.stardust);
    assert.equal(revisit.stamina, 90);
    await click(page, '工坊');
    assert.equal(await page.getByRole('button', { name: /^强化一次/ }).isEnabled(), false);
    assert.equal(await page.getByRole('button', { name: /^强化至 \+5/ }).isEnabled(), false);
    report.检查.push(`${viewport.width}×${viewport.height}：塔真实首层、暂停刷新、奖励防重、返回塔分类、复修及无材料禁用`);
    await context.close();

    const work = await open(workshopSave, viewport);
    await click(work.page, '工坊');
    const sourceId = workshopSave.characterEquip.hero.weapon;
    await work.page.locator(`.enhance-directory [data-equip-id="${sourceId}"]`).click();
    const original = workshopSave.inventory.find(item => item.id === sourceId);
    const upgradedBonus = core.itemBonuses({ ...original, enhanceLevel: 5 });
    const beforeBonus = core.itemBonuses(original);
    for (const field of ['atk', 'def', 'res', 'maxHp', 'spd']) {
      if (!beforeBonus[field] && !upgradedBonus[field]) continue;
      const row = work.page.locator(`[data-upgrade-stat="${field}"]`);
      const amounts = await row.locator('b').allTextContents();
      assert.deepEqual(amounts, [String(beforeBonus[field]), String(upgradedBonus[field])]);
    }
    await bounds(work.page, work.page.getByRole('button', { name: /^强化至 \+5/ }));
    await screenshot(work.page, `workbench-${viewport.width}x${viewport.height}`);
    await click(work.page, /^强化至 \+5/);
    const enhanced = await saved(work.page);
    assert.equal(enhanced.inventory.find(item => item.id === sourceId).enhanceLevel, 5);
    assert.equal(enhanced.gold, workshopSave.gold - 50);
    assert.equal(enhanced.enhanceStones, workshopSave.enhanceStones - 5);
    await click(work.page, '继承');
    const targetId = enhanced.inventory.find(item => item.id !== sourceId && item.slot === original.slot && item.enhanceLevel < 5).id;
    await work.page.locator(`.enhance-targets [data-equip-id="${targetId}"]`).click();
    await bounds(work.page, work.page.getByRole('button', { name: /^继承强化/ }));
    await screenshot(work.page, `inherit-${viewport.width}x${viewport.height}`);
    await click(work.page, /^继承强化/);
    const inherited = await saved(work.page);
    assert.equal(inherited.gold, enhanced.gold - 10);
    assert.equal(inherited.inventory.find(item => item.id === sourceId).enhanceLevel, 0);
    assert.equal(inherited.inventory.find(item => item.id === targetId).enhanceLevel, 5);
    assert.equal(inherited.inventory.length, enhanced.inventory.length);
    await work.page.reload();
    const restoredWork = await saved(work.page);
    assert.deepEqual(restoredWork.inventory, inherited.inventory);
    assert.equal(restoredWork.gold, inherited.gold);
    await click(work.page, '工坊');
    await click(work.page, '定向锻造');
    assert.ok(await work.page.locator('.forge-recipe-grid').isVisible());
    assert.equal(await work.page.locator('.stage-workshop select').count(), 0, '配方使用游戏式选择，不依赖表单下拉框');
    const beforeRecipeChoice = await saved(work.page);
    await work.page.locator('.forge-recipe-grid button').filter({ hasText: `${core.SET_DEFS[0].name}套装` }).click();
    const headChoice = work.page.locator('.forge-slot-grid').getByRole('button', { name: core.SLOT_NAMES.head, exact: true });
    await headChoice.click();
    assert.equal(await headChoice.getAttribute('aria-pressed'), 'true');
    assert.equal(await work.page.getByRole('button', { name: `锻造 · ${core.SET_FORGE_COST}碎片`, exact: true }).isEnabled(), false);
    assert.deepEqual((await saved(work.page)).inventory, beforeRecipeChoice.inventory);
    assert.equal((await saved(work.page)).gold, beforeRecipeChoice.gold);
    await screenshot(work.page, `recipes-${viewport.width}x${viewport.height}`);
    await click(work.page, '洗练与封存');
    await screenshot(work.page, `wash-${viewport.width}x${viewport.height}`);
    report.检查.push(`${viewport.width}×${viewport.height}：真实材料准备档，强化+5与属性预览、继承资产、刷新保留、配方和洗练页面`);
    report.试玩.push({ 视口: viewport, 强化装备: original.name, 消耗: '50灵石5强化石', 继承费用: 10,
      总装备数: inherited.inventory.length, 剩余灵石: inherited.gold });
    await work.context.close();
  }
  assert.equal(report.页面错误.length, 0);
  report.状态 = '通过';
} catch (error) {
  report.状态 = '失败'; report.错误 = error.stack;
  if (active && !active.isClosed()) await active.screenshot({ path: resolve(output, 'failed.png'), fullPage: true }).catch(() => {});
  throw error;
} finally {
  await writeFile(resolve(output, 'browser-report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
