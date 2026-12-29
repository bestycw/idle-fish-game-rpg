import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney, regionalGrowthJourneyReport } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-07-regional-growth');
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'before-journey.json'), JSON.stringify(regionalGrowthJourneyReport(24, true), null, 2));
const journeys = regionalGrowthJourneyReport();
await writeFile(resolve(output, 'after-journey.json'), JSON.stringify(journeys, null, 2));
const report = { 日期: '2026-12-07',
  说明: '四屏资源边界档模拟等级/地区/材料，仅验UI；连续规则档通过真实资源与引擎准备，返回时间明确模拟。均为独立浏览器上下文，字体回退，不触碰用户存档或强制胜利。',
  检查: [], 页面错误: [] };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;
function fixture() {
  const state = core.skipPrologueToMainline(core.createInitialPlayer(7));
  state.chapterCleared = 2; state.worldProgress = core.normalizeWorldProgress(undefined, state);
  state.roster.hero = { ...state.roster.hero, level: 8, cultivationNodes: 5 };
  state.roster.huatuo = { ...core.getProgress(state, 'huatuo'), owned: true, level: 1 };
  state.formation = { hero: 2, huatuo: 8 };
  state.currencies.xiuwei = 100; state.currencies.ticket = 2;
  return state;
}
function battleFixture(settled = true) {
  const state = fixture();
  state.roster.hero = { ...state.roster.hero, level: 3, cultivationNodes: 1 };
  const boss = core.listRegionChallenges(state, 3).find(choice => choice.finale);
  const selected = core.selectRegionChallenge(state, boss.id);
  const battle = core.buildRegionBattle(selected);
  const opened = core.startBattleSession(selected, battle, { id: 'growth-recovery', source: 'chapter',
    dungeonId: 'gear_break_wall', returnTo: 'hub' });
  assert.ok(opened.ok);
  if (!settled) return opened.state;
  const final = core.runAutoBattle(battle, selected.seed); assert.equal(final.status, 'lost');
  return core.settleBattleSession(opened.state, final, 'growth-recovery').state;
}
async function open(state, viewport = { width: 375, height: 667 }) {
  let save;
  core.persistPlayer({ load: () => null, save: value => { save = value; }, clear: () => {} }, state);
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  const page = await context.newPage(); active = page;
  page.on('pageerror', error => report.页面错误.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  return { page, context };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const assets = state => ({ gold: state.gold, seed: state.seed, currencies: state.currencies, roster: state.roster,
  inventory: state.inventory, characterEquip: state.characterEquip, formation: state.formation, materials: state.materials,
  stamina: state.stamina, equipmentFragments: state.equipmentFragments, enhanceStones: state.enhanceStones,
  wins: state.wins, worldProgress: state.worldProgress });
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到按钮：${name}`);
}
async function bounds(page, button) {
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox(), view = page.viewportSize();
  assert.ok(box && box.height >= 44 && box.width >= 44 && box.x >= -1 && box.y >= -1
    && box.x + box.width <= view.width + 1 && box.y + box.height <= view.height + 1, JSON.stringify({ box, view }));
}
async function picture(page, name, panel) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
  await (panel ?? page).screenshot({ path: resolve(output, `${name}.png`), ...(!panel ? { fullPage: true } : {}) });
}
async function region(page, order) {
  const button = page.getByRole('button', { name: `查看地区${core.WORLD_REGIONS[order - 1].name}`, exact: true });
  if (!await button.isVisible()) await click(page, /地区目录/);
  await button.click();
}
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 },
    { width: 375, height: 667 }, { width: 812, height: 375 }]) {
    const { page, context } = await open(fixture(), viewport), tag = `${viewport.width}x${viewport.height}`;
    const before = await saved(page), panel = page.getByRole('region', { name: '地区备战与成长' });
    await panel.waitFor();
    assert.ok((await panel.innerText()).includes('华佗 · 可追赶训练'));
    for (const button of await panel.getByRole('button').all()) await bounds(page, button);
    await picture(page, `growth-${tag}`, panel);
    await panel.locator('[data-kind="character"] button').click();
    await page.locator('.stage-character-sheet').waitFor();
    assert.deepEqual(assets(await saved(page)), assets(before), '查看培养不消费');
    const expected = core.trainRecruit(before, 'huatuo'); assert.ok(expected.ok);
    await click(page, /^训练 ·/);
    await page.waitForFunction(({ key, level }) => JSON.parse(localStorage.getItem(key)).roster.huatuo.level === level,
      { key, level: expected.state.roster.huatuo.level });
    assert.deepEqual(assets(await saved(page)), assets(expected.state));
    const notice = page.getByRole('button', { name: '关闭提示', exact: true });
    if (await notice.isVisible()) await notice.click();
    await click(page, '返回'); await panel.waitFor();
    const trained = await saved(page);
    await panel.locator('[data-kind="tower"] button').click();
    await page.getByRole('region', { name: '修炼塔挑战' }).waitFor();
    assert.equal(await page.getByRole('button', { name: '修炼塔', exact: true }).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(assets(await saved(page)), assets(trained));
    await click(page, '冒险'); await panel.waitFor();
    await region(page, 2);
    const regionState = await saved(page);
    await panel.locator('[data-kind="gear"] button').click();
    assert.ok((await page.getByRole('region', { name: '副本详情' }).innerText()).includes(core.tGearDungeonName('gear_raider_trail', core.resolveWorldPreset(regionState))));
    assert.equal(await page.getByRole('tab', { name: '普通', exact: true }).getAttribute('aria-selected'), 'true');
    assert.deepEqual(assets(await saved(page)), assets(regionState), '指定副本仅导航');
    await page.getByRole('searchbox', { name: '搜索副本' }).fill('油火');
    await page.getByRole('tab', { name: /^困难/ }).click();
    await click(page, '冒险');
    await click(page, '历练');
    assert.equal(await page.getByRole('searchbox', { name: '搜索副本' }).inputValue(), '油火', '普通Tab切换保留搜索');
    assert.equal(await page.getByRole('tab', { name: /^困难/ }).getAttribute('aria-selected'), 'true', '普通Tab切换保留难度');
    await click(page, '冒险'); await region(page, 3);
    await panel.locator('[data-kind="gear"] button').click();
    assert.equal(await page.getByRole('searchbox', { name: '搜索副本' }).inputValue(), '', '明确请求重置旧搜索');
    assert.equal(await page.getByRole('tab', { name: '普通', exact: true }).getAttribute('aria-selected'), 'true', '明确请求采用对应来源难度');
    assert.ok((await page.getByRole('region', { name: '副本详情' }).innerText()).includes(core.tGearDungeonName('gear_arrow_lane', core.resolveWorldPreset(regionState))));
    await picture(page, `arrow-route-${tag}`);
    report.检查.push(`${tag}：紧凑备战、44×44操作、查看不消费、真实确认训练、塔分类、指定乱阵/箭道来源、Tab保留与明确请求重置`);
    await context.close();
  }
  const poor = fixture(); poor.currencies.xiuwei = 0; poor.currencies.ticket = 0;
  poor.stamina = 0; poor.staminaUpdatedAt = Date.now();
  const limited = await open(poor);
  const panel = limited.page.getByRole('region', { name: '地区备战与成长' }); await panel.waitFor();
  assert.ok((await panel.innerText()).includes('体力不足（0/5）') && (await panel.innerText()).includes('体力不足（0/10）'));
  assert.equal(await panel.getByRole('button', { name: /寻访/ }).count(), 0);
  await region(limited.page, 4);
  assert.equal(await limited.page.locator('.region-growth-panel').count(), 0, '锁区不提供虚假行动');
  report.检查.push('资源不足与锁区：真实体力缺口、无空寻访或虚假可培养、锁区无备战行动');
  await limited.context.close();

  const blocked = await open(fixture()), beforeBlocked = await saved(blocked.page);
  await blocked.page.evaluate(() => {
    window.growthOriginalSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException('模拟禁止保存', 'QuotaExceededError'); };
  });
  await blocked.page.locator('.region-growth-row[data-kind="gear"] button').click();
  assert.ok(await blocked.page.locator('.region-growth-panel').isVisible(), '保存失败必须留在原页');
  assert.deepEqual(assets(await saved(blocked.page)), assets(beforeBlocked));
  await blocked.page.evaluate(() => { Storage.prototype.setItem = window.growthOriginalSet; });
  await click(blocked.page, '重试保存并恢复');
  await blocked.page.locator('.region-growth-panel').waitFor();
  assert.deepEqual(assets(await saved(blocked.page)), assets(beforeBlocked));
  report.检查.push('保存失败留在原页；恢复保存后资产、世界与训练进度不变');
  await blocked.context.close();

  const recovery = await open(battleFixture());
  await recovery.page.locator('.battle-recovery-panel').waitFor();
  const recoveryBefore = await saved(recovery.page);
  assert.ok((await recovery.page.locator('.battle-recovery-actions').innerText()).includes('追赶训练'));
  await recovery.page.locator('.battle-recovery-gear button').click();
  await recovery.page.getByRole('region', { name: '副本详情' }).waitFor();
  assert.ok((await recovery.page.getByRole('region', { name: '副本详情' }).innerText()).includes(
    core.tGearDungeonName('gear_arrow_lane', core.resolveWorldPreset(recoveryBefore))));
  assert.equal((await saved(recovery.page)).battleSession, undefined);
  assert.deepEqual(assets(await saved(recovery.page)), assets(recoveryBefore));
  report.检查.push('真实战败结算：可追赶建议、指定箭道副本、保存成功后清会话，不消费其他资产');
  await recovery.context.close();

  const denied = await open(battleFixture());
  await denied.page.locator('.battle-recovery-panel').waitFor();
  const deniedBefore = await saved(denied.page);
  await denied.page.evaluate(() => {
    window.growthOriginalSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException('模拟结算保存失败', 'QuotaExceededError'); };
  });
  await denied.page.locator('.battle-recovery-gear button').click();
  assert.ok(await denied.page.locator('.battle-recovery-panel').isVisible());
  assert.deepEqual((await saved(denied.page)).battleSession, deniedBefore.battleSession);
  assert.deepEqual(assets(await saved(denied.page)), assets(deniedBefore));
  await denied.page.evaluate(() => { Storage.prototype.setItem = window.growthOriginalSet; });
  await click(denied.page, '重试保存并恢复');
  await denied.page.locator('.region-growth-panel').waitFor();
  assert.equal((await saved(denied.page)).battleSession, undefined);
  assert.deepEqual(assets(await saved(denied.page)), assets(deniedBefore));
  report.检查.push('结算导航保存失败：留在原页且旧会话保留；重试后按待写状态清理，会计资产不变');
  await denied.context.close();

  const runningState = battleFixture(false), running = await open(runningState);
  await running.page.getByRole('button', { name: '继续战斗', exact: true }).waitFor();
  assert.equal(await running.page.locator('.region-growth-panel').count(), 0);
  const runningBefore = await saved(running.page);
  assert.deepEqual(runningBefore.battleSession.battle, JSON.parse(JSON.stringify(runningState.battleSession.battle)),
    '恢复同一场战斗的完整存档快照；JSON本身不保存undefined字段');
  report.检查.push('运行态恢复：成长入口不显示，战斗保持暂停；运行态拒绝分支另作静态复核');
  await running.context.close();

  const winner = journeys.样本.find(sample => sample.cleared.includes(3)); assert.ok(winner);
  const real = regionalGrowthJourney(winner.seed).victoryEntries[3]; assert.ok(real);
  const grown = await open(real), boss = core.listRegionChallenges(real, 3).find(choice => choice.finale);
  await grown.page.getByRole('button', { name: `选择遭遇${boss.title}`, exact: true }).click();
  await click(grown.page, '准备挑战 →');
  await click(grown.page, /^开始战斗/); await click(grown.page, '跳过');
  await grown.page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const won = await saved(grown.page); assert.equal(won.battleSession.battle.status, 'won');
  assert.ok(won.worldProgress.clearedRegions.includes(3));
  await picture(grown.page, 'actual-third-victory-375x667');
  await grown.page.reload({ waitUntil: 'domcontentloaded' }); await grown.page.locator('.result-stage').waitFor();
  assert.deepEqual(assets(await saved(grown.page)), assets(won));
  report.检查.push(`连续真实资源档seed=${winner.seed}：浏览器实际击败第三区首领、开放下一地区、刷新奖励不重复；不是整体玩家胜率`);
  await grown.context.close();
  assert.equal(report.页面错误.length, 0); report.状态 = '通过';
} catch (error) {
  report.状态 = '失败'; report.错误 = error.stack;
  if (active && !active.isClosed()) await active.screenshot({ path: resolve(output, 'failed.png'), fullPage: true }).catch(() => {});
  throw error;
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
