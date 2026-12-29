import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, 'docs/verification/2026-12-07-partner-ui');
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
const report = { 日期: '2026-12-07', 说明: '使用明确的UI夹具覆盖伙伴/十连/训练，不证明自然开荒、经济或留存。抽取、训练与保存均走实际规则。',
  检查: [], 页面错误: [] };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;

function fixture() {
  let state = core.skipPrologueToMainline(core.createInitialPlayer(2001));
  state = { ...state, currencies: { ...state.currencies, ticket: 20, xiuwei: 2000 },
    recruitChallengeProgress: 35, formation: { hero: 2, huatuo: 7, huangzhong: 8 }, roster: { ...state.roster } };
  for (const id of ['zhangfei', 'xuchu', 'huatuo', 'huangzhong']) state.roster[id] = { ...core.getProgress(state, id), owned: true, cardShards: id === 'zhangfei' ? 1 : 0 };
  state.roster.hero = { ...state.roster.hero, level: 9, cultivationNodes: 8 };
  return state;
}
async function open(viewport, reducedMotion = 'no-preference', state = fixture()) {
  let save;
  core.persistPlayer({ load: () => null, save: value => { save = value; }, clear: () => {} }, state);
  const context = await browser.newContext({ viewport, reducedMotion });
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
  throw new Error(`找不到按钮：${name}`);
}
async function picture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
async function within(page, locator, minHeight = 0) {
  await locator.scrollIntoViewIfNeeded();
  const bounds = await locator.boundingBox(), viewport = page.viewportSize();
  assert.ok(bounds && bounds.x >= -1 && bounds.y >= -1 && bounds.x + bounds.width <= viewport.width + 1 && bounds.y + bounds.height <= viewport.height + 1);
  assert.ok(bounds.height >= minHeight, `目标高度 ${bounds.height} < ${minHeight}`);
}
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }, { width: 375, height: 667 }, { width: 812, height: 375 }]) {
    const { page, context } = await open(viewport);
    await click(page, '伙伴');
    assert.ok(await page.getByRole('region', { name: '当前队伍手段' }).isVisible());
    assert.ok(await page.getByText(/可升星/).first().isVisible());
    await picture(page, `roster-all-${viewport.width}x${viewport.height}`);
    const search = page.getByRole('searchbox', { name: '搜索伙伴或手段' });
    await within(page, search, 44);
    await within(page, page.getByRole('combobox', { name: '筛选伙伴职能' }), 44);
    await search.fill('华佗');
    assert.equal(await page.locator('.partner-roster-card').count(), 1);
    await page.getByRole('combobox', { name: '筛选伙伴职能' }).selectOption(core.getTemplate('huatuo').role);
    await page.locator('.partner-rarity-filters').getByRole('button', { name: core.RARITY_LABELS[core.getTemplate('huatuo').rarity], exact: true }).click();
    await within(page, page.getByRole('button', { name: '查看华佗详情', exact: true }), 44);
    await picture(page, `roster-${viewport.width}x${viewport.height}`);
    await click(page, '查看华佗详情');
    assert.ok(await page.getByRole('region', { name: '伙伴成长衔接' }).isVisible());
    await click(page, '返回');
    assert.equal(await search.inputValue(), '华佗');
    assert.equal(await page.getByRole('combobox', { name: '筛选伙伴职能' }).inputValue(), core.getTemplate('huatuo').role);
    assert.equal(await page.locator('.partner-roster-card').count(), 1);
    await page.locator('.partner-roster-columns').getByRole('button', { name: '重置筛选', exact: true }).click();
    await search.fill('净化');
    assert.ok((await page.locator('.partner-roster-card').allTextContents()).some(text => text.includes('华佗')));
    await search.fill('护盾');
    assert.ok((await page.locator('.partner-roster-card').filter({ hasText: '张飞' }).innerText()).includes('护盾·条件'));
    await search.fill('没有这位伙伴000');
    assert.ok(await page.getByText('没有符合筛选的伙伴', { exact: true }).isVisible());
    await page.locator('.partner-roster-empty').getByRole('button', { name: '重置筛选', exact: true }).click();
    await page.locator('.partner-filter-tabs').getByRole('button', { name: '休整', exact: true }).click();
    const bench = await page.locator('.partner-roster-card').allTextContents();
    assert.ok(bench.length > 0 && !bench.some(text => text.includes('出战')));
    await page.locator('.partner-filter-tabs').getByRole('button', { name: '未获', exact: true }).click();
    const beforePreview = await saved(page);
    await page.locator('.partner-roster-card').first().click();
    assert.equal(await page.getByRole('region', { name: '伙伴成长衔接' }).count(), 0);
    assert.deepEqual((await saved(page)).currencies, beforePreview.currencies);
    await click(page, '返回');
    assert.equal(await page.locator('.partner-filter-tabs').getByRole('button', { name: '未获', exact: true }).getAttribute('aria-pressed'), 'true');

    await click(page, '寻访');
    await picture(page, `recruit-ready-${viewport.width}x${viewport.height}`);
    const beforePull = await saved(page);
    const expected = core.pullGacha(beforePull, 10);
    assert.ok(expected.ok);
    await within(page, page.getByRole('button', { name: /^十连/ }), 44);
    await click(page, /^十连/);
    await page.getByRole('dialog', { name: '寻访结果' }).getByRole('button', { name: '收下', exact: true }).click();
    const actual = await saved(page);
    assert.equal(actual.currencies.ticket, beforePull.currencies.ticket - 10);
    assert.deepEqual(actual.roster, expected.state.roster);
    const receipts = core.summarizeGachaReceipts(expected.items);
    assert.equal(await page.locator('.partner-receipt').count(), receipts.length);
    for (let i = 0; i < receipts.length; i++) {
      const text = await page.locator('.partner-receipt').nth(i).innerText();
      assert.ok(text.includes(receipts[i].name));
      if (receipts[i].shards) assert.ok(text.includes(`碎片 +${receipts[i].shards}`));
      if (receipts[i].stardust) assert.ok(text.includes(`星尘 +${receipts[i].stardust}`));
    }
    await picture(page, `ten-receipts-${viewport.width}x${viewport.height}`);
    await within(page, page.locator('.partner-receipt').last().getByRole('button', { name: '培养配装 →', exact: true }), 44);
    const readyIndex = receipts.findIndex(receipt => core.partnerOverview(actual, receipt.templateId).training.ready);
    assert.ok(readyIndex >= 0);
    await page.locator('.partner-receipt').nth(readyIndex).getByRole('button', { name: '培养配装 →', exact: true }).click();
    const panel = page.getByRole('region', { name: '伙伴成长衔接' });
    const beforeTrain = await saved(page), id = receipts[readyIndex].templateId;
    const overview = core.partnerOverview(beforeTrain, id);
    const stats = page.locator('[aria-label="训练属性预览"]');
    const text = await stats.innerText();
    for (const row of overview.statRows) assert.ok(text.includes(String(row.before)) && text.includes(String(row.after)));
    await within(page, panel.getByRole('button', { name: /^训练 ·/ }), 44);
    await panel.getByRole('button', { name: '训练说明', exact: true }).click();
    assert.ok((await panel.locator('.partner-training-rules').innerText()).includes('15%'));
    assert.ok((await panel.locator('.partner-training-rules').innerText()).includes('35%'));
    await panel.getByRole('button', { name: '训练说明', exact: true }).click();
    await panel.getByRole('button', { name: /^训练 ·/ }).click();
    await page.waitForFunction(({ key, balance }) => JSON.parse(localStorage.getItem(key)).currencies.xiuwei < balance, { key, balance: beforeTrain.currencies.xiuwei });
    assert.equal((await saved(page)).currencies.xiuwei, beforeTrain.currencies.xiuwei - overview.training.cost);
    assert.ok((await panel.getByRole('status').innerText()).includes('训练完成'));
    await picture(page, `training-feedback-${viewport.width}x${viewport.height}`);
    await click(page, '返回');
    assert.ok(await page.getByText('上次收获', { exact: true }).isVisible());
    report.检查.push(`${viewport.width}×${viewport.height}：搜索姓名/手段、职能品级筛选与返回保留、休整/未获保护、真实十连与合并收益、末项可操作、属性预览与实际训练反馈`);
    await context.close();
  }
  const { page, context } = await open({ width: 375, height: 667 }, 'reduce');
  await click(page, '伙伴');
  await page.getByRole('searchbox', { name: '搜索伙伴或手段' }).fill('张飞');
  await click(page, '查看张飞详情');
  await page.getByRole('region', { name: '伙伴成长衔接' }).getByRole('button', { name: /^训练 ·/ }).click();
  assert.equal(await page.getByRole('region', { name: '伙伴成长衔接' }).getByRole('status').evaluate(element => getComputedStyle(element).animationName), 'none');
  await picture(page, 'training-reduced-motion');
  report.检查.push('375×667减少动态效果：训练反馈仍可见，无入场动画');
  await context.close();
  // 成熟帐号UI夹具：实际十连产生重复，覆盖列表合并与满星转尘。
  for (const maxStar of [false, true]) {
    let state = fixture();
    for (const id of core.gachaPoolIds(state)) state.roster[id] = { ...core.getProgress(state, id), owned: true,
      star: maxStar ? core.maxStarForTemplate(id) : 0, cardShards: 0 };
    let picked = null;
    for (let seed = 1; seed <= 100; seed++) {
      const candidate = { ...state, seed };
      const pull = core.pullGacha(candidate, 10);
      assert.ok(pull.ok);
      if (core.summarizeGachaReceipts(pull.items).length < 10) { picked = candidate; break; }
    }
    assert.ok(picked, '需要一次实际包含同名重复的十连');
    const { page: dupePage, context: dupeContext } = await open({ width: 375, height: 667 }, 'no-preference', picked);
    await click(dupePage, '寻访');
    const before = await saved(dupePage), expected = core.pullGacha(before, 10);
    assert.ok(expected.ok);
    await click(dupePage, /^十连/);
    await dupePage.getByRole('dialog', { name: '寻访结果' }).getByRole('button', { name: '收下', exact: true }).click();
    const receipts = core.summarizeGachaReceipts(expected.items);
    assert.ok(receipts.length < 10);
    assert.equal(await dupePage.locator('.partner-receipt').count(), receipts.length);
    const actual = await saved(dupePage);
    assert.deepEqual(actual.roster, expected.state.roster);
    assert.deepEqual(actual.currencies, expected.state.currencies);
    for (let index = 0; index < receipts.length; index++) {
      const receipt = receipts[index], text = await dupePage.locator('.partner-receipt').nth(index).innerText();
      if (receipt.copies > 1) assert.ok(text.includes(`×${receipt.copies}`));
      assert.ok(text.includes(maxStar ? `星尘 +${receipt.stardust}` : `碎片 +${receipt.shards}`));
    }
    await picture(dupePage, maxStar ? 'max-star-dust-receipts' : 'duplicate-shard-receipts');
    report.检查.push(maxStar ? '满星帐号真实十连：同名合并、星尘收益与实际货币一致' : '已有帐号真实十连：同名重复合并保留全部碎片和次数');
    await dupeContext.close();
  }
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
