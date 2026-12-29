import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES
  ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(project, 'docs/verification/2026-12-06-cultivation-feedback');
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const key = 'moyu-xiuxian-save-v4';
const report = { 日期: '2026-12-06', 检查: [], 页面错误: [], 首通试玩: null };
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;

function savedInitial() {
  let save;
  core.persistPlayer({ load: () => null, save: state => { save = JSON.parse(JSON.stringify(state)); }, clear: () => {} },
    core.skipPrologueToMainline(core.createInitialPlayer(2001)));
  return save;
}
async function open(save, viewport) {
  // 规则事务可能携带内部旧version；必须走正式保存入口，不把内存对象冒充当前存档。
  core.persistPlayer({ load: () => null, save: state => { save = JSON.parse(JSON.stringify(state)); }, clear: () => {} }, save);
  const context = await browser.newContext({ viewport });
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  const page = await context.newPage();
  active = page;
  page.on('pageerror', error => report.页面错误.push(error.message));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  return { context, page };
}
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`未找到可见按钮：${name}`);
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
async function realm(page) {
  await click(page, '伙伴');
  await page.locator('.console-roster-row').filter({ hasText: '主角' }).click();
  await click(page, /^境界/);
}
async function visibleBounds(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  const viewport = page.viewportSize();
  assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= viewport.width + 1 &&
    box.y + box.height <= viewport.height + 1, '关键操作完整位于视口内');
}
function legalBossSave() {
  let state = savedInitial();
  // 准备使用真实战斗/扣费/奖励的5次刷装，不注入材料或等级。
  for (let run = 0; run < 5; run++) {
    const battle = core.createBattle(core.buildPlayerParty(state), state.seed + state.wins,
      core.pickUnlockedEncounterIndex(state, 'gear_break_wall', state.encounterIndex),
      { pressure: core.gearDungeonBattlePressure('gear_break_wall'), rollEncounterModifiers: true });
    const opened = core.startBattleSession(state, battle, {
      id: `ui-unlock-${run}`, source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials',
    });
    assert.ok(opened.ok);
    state = core.clearBattleSession(core.settleBattleSession(opened.state,
      core.runAutoBattle(battle, state.seed), opened.state.battleSession.id).state);
    for (const id of Object.keys(state.formation)) state = core.autoEquipBest(state, id).state;
  }
  for (let node = 0; node < 2; node++) {
    const result = core.tryCultivateNode(state, 'hero');
    assert.ok(result.ok);
    state = result.state;
  }
  const ids = Object.keys(state.formation);
  assert.equal(ids.length, 2);
  // 固定规则辅助选位，并非普通玩家自然找到方案的证据。
  for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) {
    if (a === b) continue;
    const candidate = { ...state, formation: { [ids[0]]: a, [ids[1]]: b } };
    const selected = core.selectRegionChallenge(candidate, core.listRegionChallenges(candidate).find(row => row.finale).id);
    const battle = core.createBattle(core.buildPlayerParty(selected), selected.seed + selected.wins + 1000,
      core.currentChapterEncounterIndex(selected), { pressure: core.chapterBattlePressure(selected), rollEncounterModifiers: true });
    if (core.runAutoBattle(battle, selected.seed).status === 'won') return candidate;
  }
  throw new Error('真实准备状态未找到可行首领方案，保留失败，不伪造胜利。');
}
function sourceFormation(state) {
  const ids = Object.keys(state.formation);
  for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) {
    if (a === b) continue;
    const candidate = { ...state, formation: { [ids[0]]: a, [ids[1]]: b } };
    const seed = state.seed + state.wins;
    const index = core.pickUnlockedEncounterIndex(state, 'gear_raider_trail', state.encounterIndex);
    const battle = core.createBattle(core.buildPlayerParty(candidate), seed, index,
      { pressure: core.gearDungeonBattlePressure('gear_raider_trail'), rollEncounterModifiers: true });
    if (core.runAutoBattle(battle, state.seed).status === 'won') return candidate.formation;
  }
  return null;
}
async function applyFormation(page, desired) {
  for (const [id, slot] of Object.entries(desired)) {
    const state = await saved(page);
    if (state.formation[id] !== slot) {
      await page.locator(`[data-formation-slot="${state.formation[id]}"]`).click();
      await page.locator(`[data-formation-slot="${slot}"]`).click();
    }
  }
  assert.deepEqual((await saved(page)).formation, desired);
}

try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }, { width: 375, height: 667 }]) {
    const { context, page } = await open(savedInitial(), viewport);
    await realm(page);
    const panel = page.getByRole('region', { name: '修炼属性预览' });
    assert.equal(await panel.locator('[data-cultivation-stat]').count(), 4);
    assert.ok((await panel.innerText()).includes('不含强化连锁'));
    const initial = await saved(page);
    const preview = core.previewCultivationStep(initial, 'hero');
    for (const row of preview.stats) {
      const displayed = panel.locator(`[data-cultivation-stat="${row.key}"] p`);
      assert.equal((await displayed.innerText()).replace(/\s/g, ''), `${row.before}→${row.after}`);
    }
    const primary = page.getByRole('button', { name: /^修炼 · / });
    await visibleBounds(page, primary);
    await click(page, /^修炼 · /);
    await click(page, /^修炼 · /);
    const trained = await saved(page);
    assert.equal(trained.roster.hero.cultivationNodes, 2);
    assert.equal(trained.currencies.xiuwei, 7);
    assert.ok((await panel.innerText()).includes('缺 15'));
    assert.equal(await primary.isEnabled(), false);
    await visibleBounds(page, primary);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await page.screenshot({ path: resolve(output, `cultivation-${viewport.width}x${viewport.height}.png`), fullPage: true });
    await page.reload();
    await realm(page);
    const restored = await saved(page);
    assert.equal(restored.currencies.xiuwei, 7);
    assert.equal(restored.roster.hero.cultivationNodes, 2);
    assert.deepEqual(restored.inventory, trained.inventory);
    report.检查.push(`${viewport.width}×${viewport.height}：面板前后值、合法两层培养、余额、不足禁用、按钮可达及刷新保留`);
    await context.close();
  }
  // 明确为UI边界夹具，不计入合法成长试玩。
  const boundary = savedInitial();
  boundary.roster.hero.cultivationNodes = 10;
  boundary.currencies.xiuwei = 1000;
  const { context: btContext, page: btPage } = await open(boundary, { width: 375, height: 667 });
  await realm(btPage);
  await visibleBounds(btPage, btPage.getByRole('button', { name: /^破境 · / }));
  await click(btPage, /^破境 · /);
  const bt = await saved(btPage);
  assert.equal(bt.roster.hero.breakthroughTier, 1);
  assert.equal(bt.roster.hero.cultivationNodes, 0);
  assert.equal(bt.currencies.xiuwei, 551);
  assert.ok((await btPage.locator('.realm-panel').innerText()).includes('1.2%'));
  report.检查.push('UI边界夹具：满层破境实际消耗与归零，后续每层1.2%');
  await btContext.close();

  const bossSave = legalBossSave();
  const { context, page } = await open(bossSave, { width: 375, height: 667 });
  await page.locator('.region-challenge-row').filter({ hasText: '区域首领' }).getByRole('button').click();
  await click(page, /^开始战斗/);
  await click(page, '跳过');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const won = await saved(page);
  assert.equal(won.battleSession.battle.status, 'won');
  assert.equal(won.chapterCleared, 1);
  const panel = page.getByRole('region', { name: '首通新开放' });
  assert.ok((await panel.innerText()).includes('乱阵林蹊'));
  assert.equal(await panel.locator('article').count(), 1);
  assert.ok((await panel.innerText()).includes('不是必掉'));
  await visibleBounds(page, panel.getByRole('button', { name: '查看副本 ›' }));
  await page.waitForFunction(() => !document.querySelector('.game-obtain-float-line'));
  await page.screenshot({ path: resolve(output, 'first-clear-mobile.png'), fullPage: true });
  await page.reload();
  const restoredWin = await saved(page);
  assert.equal(restoredWin.gold, won.gold);
  assert.deepEqual(restoredWin.inventory, won.inventory);
  assert.deepEqual(restoredWin.currencies, won.currencies);
  assert.deepEqual(restoredWin.materials, won.materials);
  assert.deepEqual(restoredWin.chapterFirstClearClaimed, won.chapterFirstClearClaimed);
  assert.equal(await page.getByRole('region', { name: '首通新开放' }).locator('article').count(), 1);
  await click(page, '查看副本 ›');
  await page.locator('.stage-dungeon-row').filter({ hasText: '乱阵林蹊' }).click();
  assert.equal(await page.getByRole('button', { name: '准备挑战 →' }).isEnabled(), true);
  await page.screenshot({ path: resolve(output, 'new-source-mobile.png'), fullPage: true });
  await click(page, '准备挑战 →');
  await click(page, /^开始战斗/);
  await click(page, '跳过');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const newHunt = await saved(page);
  assert.equal(newHunt.battleSession.dungeonId, 'gear_raider_trail');
  assert.notEqual(newHunt.battleSession.id, won.battleSession.id);
  assert.equal(newHunt.stamina, won.stamina - core.staminaCostForDungeon('gear_raider_trail'));
  await page.screenshot({ path: resolve(output, 'new-source-result-mobile.png'), fullPage: true });
  let adjustedHunt = null;
  if (newHunt.battleSession.battle.status === 'lost') {
    const desired = sourceFormation(newHunt);
    if (desired) {
      await click(page, '重整再战');
      await applyFormation(page, desired);
      await click(page, /^开始战斗/);
      await click(page, '跳过');
      await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
      adjustedHunt = await saved(page);
      assert.equal(adjustedHunt.battleSession.battle.status, 'won');
      assert.equal(adjustedHunt.stamina, newHunt.stamina - core.staminaCostForDungeon('gear_raider_trail'));
      await page.waitForFunction(() => !document.querySelector('.game-obtain-float-line'));
      await page.screenshot({ path: resolve(output, 'new-source-adjusted-result-mobile.png'), fullPage: true });
    }
  }
  report.检查.push('合法规则生成准备档：真实UI首领胜利、新来源、刷新资产防重、跳转与一次真实新来源战斗');
  report.首通试玩 = { 方法: '5次真实刷装与29修为培养生成准备档，固定规则辅助选位，再经UI实际战斗；未补资源、未秒杀',
    阵位: bossSave.formation, 结果: 'won', 剩余体力: won.stamina, 修为: won.currencies.xiuwei,
    新来源: core.gearUnlocksForRegionClear(won, 1, core.resolveWorldPreset(won)).map(row => row.dungeonId),
    新来源挑战: { 结果: newHunt.battleSession.battle.status, 剩余体力: newHunt.stamina,
      掉落: [newHunt.battleSession.settlement.equipment, ...newHunt.battleSession.settlement.bonusEquipment]
        .filter(Boolean).map(item => ({ 名称: item.name, 品级: item.rarity, 槽位: item.slot })) },
    新来源调整后: adjustedHunt ? { 结果: adjustedHunt.battleSession.battle.status, 阵位: adjustedHunt.formation,
      剩余体力: adjustedHunt.stamina, 掉落: [adjustedHunt.battleSession.settlement.equipment,
        ...adjustedHunt.battleSession.settlement.bonusEquipment].filter(Boolean)
        .map(item => ({ 名称: item.name, 品级: item.rarity, 槽位: item.slot })) } : null };
  await context.close();
  assert.equal(report.页面错误.length, 0);
  report.状态 = '通过';
} catch (error) {
  report.状态 = '失败';
  report.错误 = error.stack;
  if (active && !active.isClosed()) await active.screenshot({ path: resolve(output, 'failed.png'), fullPage: true }).catch(() => {});
  throw error;
} finally {
  await writeFile(resolve(output, 'browser-report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
