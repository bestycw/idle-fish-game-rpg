import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';
import { loadBaselinePlayers } from './lib/load-baseline-players.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES
  ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-07-chase-loot');
const { records, regenerated } = await loadBaselinePlayers();
const verifyRules = process.env.VERIFY_DANGER_RULES === '1';
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
const report = { 日期: verifyRules ? '2026-12-12' : '2026-12-07',
  基线来源: regenerated ? '冻结基线文件缺失，按当前规则重建的存档；不是改动前基线' : '冻结基线',
  说明: '独立浏览器档，不触碰用户存档。险境专属界面用规则构造的首通展示档；实战使用真实规则资源轨迹存档挑战第一地区险境1，真实引擎结算，用“跳过”快进播放，不强制胜利。不是玩家胜率或留存证据。',
  检查: [], 页面错误: [] };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;

function firstRegionCleared() {
  let state = core.skipPrologueToMainline(core.createInitialPlayer(7));
  const boss = core.listRegionChallenges(state).find(choice => choice.finale);
  state = core.resolveRegionChallengeWin(core.selectRegionChallenge(state, boss.id)).state;
  assert.ok(state.worldProgress.clearedRegions.includes(1));
  return state;
}
async function open(state, viewport = { width: 375, height: 667 }) {
  let save;
  core.persistPlayer({ load: () => null, save: value => { save = value; }, clear: () => {} },
    { ...state, staminaUpdatedAt: state.staminaUpdatedAt ?? Date.now() });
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
  worldProgress: state.worldProgress && { ...state.worldProgress, selectedDanger: 0, selectedRegion: 0 } });
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到按钮：${name}`);
}
async function inside(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox(), v = page.viewportSize();
  assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= v.width + 1 && box.y + box.height <= v.height + 1,
    JSON.stringify({ box, v }));
}
async function picture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
async function selectRegion(page, name) {
  const toggle = page.locator('.world-directory-toggle');
  if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await click(page, `查看地区${name}`);
}
async function selectSource(page, id) {
  const player = await saved(page), catalog = core.buildGearLineCatalog(player, core.resolveWorldPreset(player));
  const line = catalog.find(line => line.tiers.some(tier => tier.dungeonId === id));
  await page.getByRole('searchbox', { name: '搜索副本' }).fill(line.lineName);
  await page.locator('.stage-dungeon-row').filter({ hasText: line.lineName }).click();
  const tier = line.tiers.find(tier => tier.dungeonId === id).tier;
  await page.getByRole('tab', { name: new RegExp(`^${core.GEAR_TIER_LABELS[tier]}`) }).click();
}
const count = (state, name) => state.inventory.filter(item => item.name === name).length;

try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 },
    { width: 375, height: 667 }, { width: 812, height: 375 }]) {
    const { context, page } = await open(firstRegionCleared(), viewport), tag = `${viewport.width}x${viewport.height}`;
    const initial = await saved(page);
    assert.equal(await page.locator('.world-danger-exclusive').count(), 0, '常规模式不显示险境专属');
    await click(page, '险境1');
    const line = page.locator('.world-danger-exclusive'); await line.waitFor();
    const text = await line.innerText();
    assert.ok(text.includes('关隘·护阵甲') && text.includes('装等7') && text.includes('本档首次必得'), text);
    assert.ok(text.includes('稀有'), `品级下限 ${text}`);
    if (verifyRules) {
      const rules = page.getByRole('list', { name: '险境规则与应对' });
      const breakdown = await rules.innerText();
      assert.equal(await rules.getByRole('listitem').count(), 2);
      assert.match(breakdown, /前排承压[\s\S]*伤害 \+8%[\s\S]*锋刃共振[\s\S]*\+10%/);
      await inside(page, rules);
      await picture(page, `danger-rules-adventure-${tag}`);
      await click(page, '准备挑战 →');
      const toggle = page.getByRole('button', { name: '险境规则', exact: true });
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
      await toggle.click();
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
      assert.equal(await rules.innerText(), breakdown, '冒险与备战文案相同');
      await inside(page, rules);
      await picture(page, `danger-rules-prep-${tag}`);
      await click(page, '← 返回');
      assert.equal(await rules.innerText(), breakdown);
    }
    await inside(page, line);
    await picture(page, `danger-exclusive-${tag}`);
    await click(page, '历练'); await selectSource(page, 'gear_wall_hard');
    const tile = page.getByRole('button', { name: '检视来源装备重关·凝滞锤', exact: true });
    await tile.waitFor();
    assert.equal(await tile.locator('.equipment-advanced-tag').innerText(), '困难');
    assert.ok((await page.locator('.stage-dungeon-detail').innerText()).includes('含困难专属'));
    await inside(page, tile);
    await tile.click();
    const dialog = page.getByRole('dialog', { name: '重关·凝滞锤', exact: true });
    const dialogText = await dialog.innerText();
    assert.ok(dialogText.includes('困难专属') && dialogText.includes('固定稀有') && dialogText.includes('10%'), dialogText);
    await inside(page, dialog);
    await picture(page, `hard-exclusive-inspect-${tag}`);
    await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    await click(page, '冒险');
    assert.deepEqual(assets(await saved(page)), assets(initial), '查看专属不消费、不改存档');
    report.检查.push(`${tag}：险境卡显示专属名称/装等/品级下限/首次必得；困难档预览带困难标记，检视说明来源与固定稀有；查看不消费`);
    await context.close();
  }

  const state = structuredClone(records[0].player);
  assert.equal(state.worldProgress.dangerClears?.[1] ?? 0, 0, '实战档应未通过第一地区险境');
  // 源档体力为0：按游戏规则模拟十小时后的自然恢复，不直接改数值。
  const restored = core.syncStamina(state, Date.now() + 10 * 60 * 60 * 1000);
  assert.ok(restored.stamina >= 8 && restored.stamina <= core.STAMINA_MAX);
  const { context, page } = await open(restored);
  await selectRegion(page, '界域关隘'); await click(page, '险境1');
  assert.ok((await page.locator('.world-danger-exclusive').innerText()).includes('本档首次必得'));
  const before = await saved(page), had = count(before, '关隘·护阵甲');
  await click(page, '准备挑战 →');
  assert.ok((await page.locator('.battle-prep-screen').innerText()).includes('体力 8'));
  await click(page, /^开始战斗/);
  if (verifyRules) {
    const running = await saved(page);
    assert.equal(running.battleSession.phase, 'running');
    const ruleIds = running.battleSession.battle.encounterModifierIds;
    assert.deepEqual(ruleIds, ['danger_row_front_1', 'danger_phys_1']);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '跳过', exact: true }).waitFor();
    const resumed = await saved(page);
    assert.equal(resumed.battleSession.id, running.battleSession.id);
    assert.deepEqual(resumed.battleSession.battle.encounterModifierIds, ruleIds);
    assert.equal(resumed.stamina, running.stamina, '刷新不重复扣体力');
    report.检查.push('四个视口的冒险与备战规则同源；运行中刷新保留双方规则快照和体力。');
  }
  await click(page, '跳过');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const won = await saved(page);
  assert.equal(won.battleSession.battle.status, 'won');
  assert.equal(won.stamina, before.stamina - 8);
  const item = won.battleSession.settlement.equipment;
  assert.equal(item?.name, '关隘·护阵甲');
  assert.equal(item.effectAffixId, 'fx_front_guard');
  assert.equal(item.rarity, 'rare');
  assert.equal(item.itemLevel, 7);
  assert.equal(count(won, '关隘·护阵甲'), had + 1);
  assert.equal(won.currencies.stardust, before.currencies.stardust + 6);
  assert.ok(won.battleSession.settlement.lines.some(line => line.includes('险境专属：关隘·护阵甲')));
  await picture(page, 'actual-danger-exclusive-result-375x667');
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.locator('.result-stage').waitFor();
  assert.deepEqual(assets(await saved(page)), assets(won), '刷新后奖励与资产不重复');
  assert.equal(count(await saved(page), '关隘·护阵甲'), had + 1);
  await click(page, '返回冒险');
  const after = page.locator('.world-danger-exclusive');
  assert.ok((await after.innerText()).includes('每次首领胜利 25%'), '首通后改为概率说明');
  assert.ok((await after.innerText()).includes('稀有'));
  await picture(page, 'actual-danger-exclusive-replay-375x667');
  report.检查.push(`真实规则资源档seed=${records[0].seed}：浏览器实际击败第一地区险境1首领，扣8体力，获得关隘·护阵甲（稀有、装等7），星尘+6；刷新奖励防重；首通后界面改为25%说明`);
  await context.close();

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
