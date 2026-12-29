import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';
import { hardEntryJourney } from '../packages/game-core/dist/tools/hardEntryJourney.js';
import { loadBaselinePlayers } from './lib/load-baseline-players.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, 'docs/verification/2026-12-07-hard-entry');
const { records, regenerated } = await loadBaselinePlayers();
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const report = { 日期: '2026-12-07',
  基线来源: regenerated ? '冻结基线文件缺失，按当前规则重建的存档；不是改动前基线' : '冻结基线',
  说明: '独立浏览器档。源档来自改动前真实规则轨迹；旧装等/后期境界边界档单独模拟，仅验UI。实际困难/第四首领重播真实资源准备的胜利前状态，不强制胜利。时间窗口为显式模拟；截图系统字体回退。',
  检查: [], 页面错误: [] };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;
function fixture() {
  const source = structuredClone(records[0].player);
  const state = core.selectWorldRegion(source, 4);
  assert.ok(state);
  state.inventory.push({ id: 'legacy47', name: '旧档困难刃', slot: 'weapon', rarity: 'rare', itemLevel: 47,
    baseStats: { atk: 9 }, affixes: [], enhanceLevel: 0, socketCount: 0 });
  return state;
}
async function open(state, viewport = { width: 375, height: 667 }) {
  let save;
  core.persistPlayer({ load: () => null, save: value => { save = value; }, clear: () => {} },
    { ...state, staminaUpdatedAt: Date.now() });
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  const page = await context.newPage(); active = page;
  page.on('pageerror', error => report.页面错误.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  return { context, page };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const assets = state => ({ gold: state.gold, seed: state.seed, currencies: state.currencies, materials: state.materials,
  inventory: state.inventory, characterEquip: state.characterEquip, roster: state.roster, formation: state.formation,
  stamina: state.stamina, wins: state.wins, equipmentFragments: state.equipmentFragments, enhanceStones: state.enhanceStones,
  worldProgress: state.worldProgress });
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到按钮：${name}`);
}
async function bounds(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox(), v = page.viewportSize();
  assert.ok(box && box.width >= 44 && box.height >= 44 && box.x >= -1 && box.y >= -1
    && box.x + box.width <= v.width + 1 && box.y + box.height <= v.height + 1, JSON.stringify({ box, v }));
}
async function picture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
async function selectSource(page, id) {
  const player = await saved(page), catalog = core.buildGearLineCatalog(player, core.resolveWorldPreset(player));
  const line = catalog.find(line => line.tiers.some(tier => tier.dungeonId === id));
  await page.getByRole('searchbox', { name: '搜索副本' }).fill(line.lineName);
  await page.locator('.stage-dungeon-row').filter({ hasText: line.lineName }).click();
  const tier = line.tiers.find(tier => tier.dungeonId === id).tier;
  await page.getByRole('tab', { name: new RegExp(`^${core.GEAR_TIER_LABELS[tier]}`) }).click();
}
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 },
    { width: 375, height: 667 }, { width: 812, height: 375 }]) {
    const { context, page } = await open(fixture(), viewport), tag = `${viewport.width}x${viewport.height}`;
    const initial = await saved(page), panel = page.locator('.region-growth-panel');
    await panel.waitFor();
    assert.equal(await panel.locator('[data-kind="gear-hard"] button').count(), 1);
    await bounds(page, panel.locator('[data-kind="gear-hard"] button'));
    await picture(page, `fourth-routes-${tag}`);
    await panel.locator('[data-kind="gear-hard"] button').click();
    const growth = page.getByRole('region', { name: '副本成长收益' }); await growth.waitFor();
    const text = await growth.innerText();
    assert.ok(text.includes('装等 19') && text.includes('需炼气') && text.includes('5/5'));
    assert.deepEqual(assets(await saved(page)), assets(initial), '查看困难只导航，不消费或重掷旧装');
    assert.ok((await growth.locator('summary').innerText()).includes('展开'));
    await bounds(page, growth.locator('summary')); await growth.locator('summary').click();
    assert.ok((await growth.locator('summary').innerText()).includes('收起'));
    const selected = growth.locator('article[data-selected="true"]');
    const selectedText = await selected.innerText();
    assert.ok(selectedText.includes('34') && selectedText.includes('19') && selectedText.includes('1.53'));
    // 困难专属占用10%装备位且固定稀有，整体占比由42/58变为38/62。
    assert.match(selectedText, /稀有\s*62%/);
    if (viewport.width === 375) {
      const ordinaryBox = await growth.locator('article').nth(0).boundingBox();
      const hardBox = await growth.locator('article').nth(1).boundingBox();
      assert.ok(ordinaryBox && hardBox && Math.abs(ordinaryBox.y - hardBox.y) <= 1,
        '375px小屏普通与困难应并排对照');
    }
    await picture(page, `hard-comparison-${tag}`);
    await growth.locator('.gear-growth-note').scrollIntoViewIfNeeded();
    assert.ok(await growth.locator('.gear-growth-note').isVisible());
    await picture(page, `hard-comparison-note-${tag}`);
    await page.getByRole('tab', { name: /^地狱/ }).click();
    assert.ok((await growth.innerText()).includes('需筑基'));
    assert.ok(await page.locator('.gear-wear-warning').isVisible());
    assert.ok(await page.getByRole('button', { name: '尚未开放', exact: true }).isDisabled());
    await page.getByRole('tab', { name: '困难', exact: true }).click();
    await click(page, '检视来源装备盾鸣·破盾息');
    const dialog = page.getByRole('dialog', { name: '盾鸣·破盾息', exact: true });
    assert.ok((await dialog.innerText()).includes('装等 19') && (await dialog.innerText()).includes('需炼气'));
    await bounds(page, dialog.getByRole('button', { name: '关闭', exact: true }));
    await picture(page, `hard-inspect-${tag}`);
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    await click(page, '行囊'); await click(page, /旧档困难刃/);
    const wear = page.getByRole('button', { name: '装备给主角', exact: true });
    assert.ok(await wear.isDisabled());
    assert.ok((await page.locator('.equip-tooltip-body').innerText()).includes('47'));
    assert.ok((await page.locator('.inventory-item-actions').innerText()).includes('金丹'));
    assert.deepEqual(assets(await saved(page)), assets(initial));
    report.检查.push(`${tag}：第四区困难入口、装等19/炼气门槛、基础经验/件数/品级对照、说明可滚动、锁定高档、来源检视、旧47装等不改且仍受原门槛`);
    await context.close();
  }
  const later = fixture(); later.chapterCleared = 7; later.worldProgress = core.normalizeWorldProgress(undefined, later);
  later.roster.hero = { ...later.roster.hero, breakthroughTier: 3 };
  const gated = await open(later), gatedBefore = await saved(gated.page);
  await click(gated.page, '历练'); await selectSource(gated.page, 'gear_warden_rift');
  assert.ok((await gated.page.locator('.gear-wear-facts').innerText()).includes('需金丹'));
  assert.ok((await gated.page.locator('.gear-wear-facts').innerText()).includes('0/5'));
  assert.deepEqual(assets(await saved(gated.page)), assets(gatedBefore));
  report.检查.push('后期模拟境界边界：融合tier3不能误算为金丹可穿，预览不消费或改旧装');
  await gated.context.close();

  const denied = await open(fixture()), deniedBefore = await saved(denied.page);
  await denied.page.evaluate(() => {
    window.hardEntryOriginalSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function () { throw new DOMException('模拟保存失败', 'QuotaExceededError'); };
  });
  await denied.page.locator('[data-kind="gear-hard"] button').click();
  assert.ok(await denied.page.locator('.region-growth-panel').isVisible());
  assert.deepEqual(assets(await saved(denied.page)), assets(deniedBefore));
  await denied.page.evaluate(() => { Storage.prototype.setItem = window.hardEntryOriginalSet; });
  await click(denied.page, '重试保存并恢复');
  await denied.page.locator('.region-growth-panel').waitFor();
  assert.deepEqual(assets(await saved(denied.page)), assets(deniedBefore));
  report.检查.push('困难入口保存失败留页、恢复后资产与旧装备完整保留');
  await denied.context.close();

  const played = records.map(record => ({ seed: record.seed, journey: hardEntryJourney(record.player) }));
  for (const source of ['gear_wall_hard', 'region4']) {
    const winner = played.find(row => row.journey.victoryEntries[source]); assert.ok(winner, source);
    const state = winner.journey.victoryEntries[source], { page, context } = await open(state);
    if (source === 'region4') {
      const boss = core.listRegionChallenges(state, 4).find(row => row.finale);
      await page.getByRole('button', { name: `选择遭遇${boss.title}`, exact: true }).click();
    } else { await click(page, '历练'); await selectSource(page, source); }
    const before = await saved(page);
    await click(page, '准备挑战 →'); await click(page, /^开始战斗/); await click(page, '跳过');
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
    const won = await saved(page); assert.equal(won.battleSession.battle.status, 'won');
    if (source === 'gear_wall_hard') {
      assert.equal(won.battleSession.staminaSpent, 11);
      assert.equal(won.stamina, before.stamina - 11);
      assert.equal(won.battleSession.settlement.equipment.itemLevel, 19);
      assert.ok(core.canWearEquipment(won.battleSession.settlement.equipment, 0));
    } else assert.ok(won.worldProgress.clearedRegions.includes(4));
    await picture(page, `actual-${source}-375x667`);
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.locator('.result-stage').waitFor();
    assert.deepEqual(assets(await saved(page)), assets(won));
    assert.deepEqual((await saved(page)).battleSession.battle.events, won.battleSession.battle.events);
    report.检查.push(`真实规则资源档seed=${winner.seed}：浏览器实际${source === 'region4' ? '击败第四首领并开放新地区' : '困难胜利扣11体力、生成炼气可穿的新装备'}，刷新奖励防重`);
    await context.close();
  }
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
