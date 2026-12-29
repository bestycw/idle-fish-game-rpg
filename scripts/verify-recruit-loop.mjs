import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-07-recruit-loop');
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const key = 'moyu-xiuxian-save-v4';
await mkdir(output, { recursive: true });
const report = { 日期: '2026-12-07', 说明: '新档规则旅程不补资源、不强制胜利；UI使用另一个明确的培养/满星测试夹具，不代表自然开荒。',
  检查: [], 页面错误: [], 新档规则旅程: [] };

for (const seed of [7, 1004, 2001, 2998, 3995, 4992, 5989, 6986]) {
  let state = core.skipPrologueToMainline(core.createInitialPlayer(seed));
  const steps = [];
  for (let i = 0; i < 10; i += 1) {
    const battle = core.createBattle(core.buildPlayerParty(state), state.seed + state.wins,
      core.pickUnlockedEncounterIndex(state, 'gear_break_wall', state.encounterIndex),
      { pressure: core.gearDungeonBattlePressure('gear_break_wall'), rollEncounterModifiers: true });
    const opened = core.startBattleSession(state, battle, { id: `recruit-journey-${seed}-${i}`,
      source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' });
    if (!opened.ok) break;
    const final = core.runAutoBattle(battle, state.seed);
    state = core.settleBattleSession(opened.state, final, opened.state.battleSession.id).state;
    steps.push({ 场次: i + 1, 结果: final.status, 帖: state.currencies.ticket, 进度: core.recruitProgress(state) });
    for (const member of Object.keys(state.formation)) state = core.autoEquipBest(state, member).state;
    state = core.clearBattleSession(state);
  }
  const won = steps.filter(step => step.结果 === 'won').length;
  assert.equal(state.currencies.ticket, Math.floor(won * core.staminaCostForDungeon('gear_break_wall') / 60));
  const beforePull = state.currencies.ticket;
  let acquired = null, trained = null, nextFight = null;
  if (beforePull > 0) {
    const pulled = core.pullGacha(state, 1);
    assert.ok(pulled.ok);
    state = pulled.state;
    acquired = pulled.items[0];
    const preview = core.previewRecruitTraining(state, acquired.templateId);
    const training = core.trainRecruit(state, acquired.templateId);
    trained = { 可用: training.ok, 成本: preview.cost, 修为余额: state.currencies.xiuwei,
      前等级: core.getProgress(state, acquired.templateId).level, 后等级: preview.level,
      原因: training.ok ? null : training.message };
    if (training.ok) {
      const before = state.currencies.xiuwei;
      state = training.state;
      assert.equal(state.currencies.xiuwei, before - preview.cost);
    }
    const slot = [1, 2, 3, 4, 5, 6, 7, 8, 9].find(slot => !Object.values(state.formation).includes(slot));
    state = core.placeUnit(state, acquired.templateId, slot);
    assert.ok(state.formation[acquired.templateId]);
    state = core.autoEquipBest(state, acquired.templateId).state;
    const challenge = core.listRegionChallenges(state).find(row => !row.finale);
    state = core.selectRegionChallenge(state, challenge.id);
    const battle = core.createBattle(core.buildPlayerParty(state), state.seed + state.wins,
      core.currentChapterEncounterIndex(state), { pressure: core.chapterBattlePressure(state), rollEncounterModifiers: true });
    const opened = core.startBattleSession(state, battle, { id: `recruit-next-${seed}`, source: 'chapter',
      dungeonId: 'gear_break_wall', returnTo: 'hub' });
    assert.ok(opened.ok);
    const final = core.runAutoBattle(battle, state.seed);
    const beforeProgress = core.recruitProgress(state);
    state = core.clearBattleSession(core.settleBattleSession(opened.state, final, opened.state.battleSession.id).state);
    assert.equal(core.recruitProgress(state), beforeProgress);
    nextFight = { 内容: challenge.title, 类型: '体力耗尽后使用免费区域战斗，不产生挑战招募进度', 结果: final.status,
      伙伴表现: core.summarizeBattle(final).rows.find(row => row.name === acquired.name) };
    assert.ok(nextFight.伙伴表现);
  }
  report.新档规则旅程.push({ 种子: seed, 胜场: won, 战斗所得帖: beforePull, 获得: acquired, 训练: trained,
    入队再战: nextFight, 剩余体力: state.stamina, 步骤: steps });
}

function uiFixture() {
  const state = core.skipPrologueToMainline(core.createInitialPlayer(2001));
  return { ...state, recruitChallengeProgress: 50, currencies: { ...state.currencies, ticket: 2, xiuwei: 200 },
    roster: { ...state.roster, hero: { ...state.roster.hero, level: 9, cultivationNodes: 8 },
      zhangfei: { ...core.getProgress(state, 'zhangfei'), owned: true, star: core.maxStarForTemplate('zhangfei'), cardShards: 2 } } };
}
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到按钮：${name}`);
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
async function picture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }, { width: 375, height: 667 }]) {
    let save;
    core.persistPlayer({ load: () => null, save: value => { save = value; }, clear: () => {} }, uiFixture());
    const context = await browser.newContext({ viewport });
    await context.addInitScript(({ key, save }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, { key, save });
    const page = await context.newPage();
    active = page;
    page.on('pageerror', error => report.页面错误.push(error.message));
    await page.goto(url);
    await page.waitForLoadState('networkidle');
    await click(page, '寻访');
    assert.equal(await page.getByRole('progressbar', { name: '挑战招募进度' }).getAttribute('aria-valuenow'), '50');
    await picture(page, `recruit-${viewport.width}x${viewport.height}`);
    await click(page, '去历练 →');
    assert.ok(await page.getByRole('searchbox', { name: '搜索副本' }).isVisible());
    await click(page, '寻访');
    await click(page, /^寻访 ×1/);
    await page.getByRole('dialog', { name: '寻访结果' }).getByRole('button', { name: '收下', exact: true }).click();
    const pulled = await saved(page);
    assert.equal(pulled.currencies.ticket, 1);
    await click(page, '培养配装 →');
    const panel = page.getByRole('region', { name: '伙伴成长衔接' });
    assert.ok(await panel.isVisible());
    const before = await saved(page);
    const train = panel.getByRole('button', { name: /^训练 ·/ });
    assert.ok(await train.isEnabled());
    await train.click();
    await page.waitForFunction(({ key, before }) => JSON.parse(localStorage.getItem(key)).currencies.xiuwei < before, { key, before: before.currencies.xiuwei });
    const trained = await saved(page);
    const changed = Object.keys(trained.roster).find(id => trained.roster[id].level > before.roster[id].level);
    assert.ok(changed);
    const preview = core.previewRecruitTraining(before, changed);
    assert.equal(trained.currencies.xiuwei, before.currencies.xiuwei - preview.cost);
    await picture(page, `training-${viewport.width}x${viewport.height}`);
    await click(page, '一键装备');
    await click(page, '调整阵容 →');
    assert.ok(await page.getByRole('button', { name: '完成', exact: true }).isVisible());
    await click(page, /^\d号位 主角$/);
    await click(page, '详情');
    await click(page, '返回');
    assert.ok(await page.getByRole('button', { name: '完成', exact: true }).isVisible());
    await click(page, /^\d号位 主角$/);
    await click(page, '详情');
    await click(page, '调整阵容 →');
    await click(page, '完成');
    assert.ok(await page.getByRole('region', { name: '伙伴成长衔接' }).isVisible());
    const selected = page.locator('.stage-character-roster button[aria-pressed="true"]');
    assert.ok((await selected.innerText()).includes(core.getTemplate(changed).name));
    await click(page, '返回');
    assert.ok(await page.getByText('上次收获', { exact: true }).isVisible());
    await click(page, '培养配装 →');
    await page.locator('.stage-character-roster button').filter({ hasText: '张飞' }).click();
    const beforeConvert = await saved(page);
    await click(page, '转换碎片');
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).roster.zhangfei.cardShards === 0, key);
    const converted = await saved(page);
    assert.equal(converted.currencies.stardust, beforeConvert.currencies.stardust + core.previewMaxStarConversion(beforeConvert, 'zhangfei').amount);
    assert.equal(await page.getByRole('button', { name: '转换碎片', exact: true }).count(), 0);
    await page.reload();
    await page.waitForLoadState('networkidle');
    const restored = await saved(page);
    assert.deepEqual(restored.roster, converted.roster);
    assert.deepEqual(restored.currencies, converted.currencies);
    assert.equal(restored.recruitChallengeProgress, 50);
    report.检查.push(`${viewport.width}×${viewport.height}：招募进度、历练跳转、抽取及培养入口、实际扣费、阵容往返、满星转换及刷新保留`);
    await context.close();
  }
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
