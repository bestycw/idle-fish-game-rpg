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
const key = 'moyu-xiuxian-save-v4';
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const output = resolve(project, 'docs/verification/2026-12-06-loot-growth');
await mkdir(output, { recursive: true });
const report = { 日期: '2026-12-06', 检查: [], 页面错误: [], 试玩: {} };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });

function initial(seed) {
  let saved;
  core.persistPlayer({ load: () => null, save: value => { saved = JSON.parse(JSON.stringify(value)); }, clear: () => {} },
    core.skipPrologueToMainline(core.createInitialPlayer(seed)));
  return saved;
}
async function open(seed, viewport) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save: initial(seed) });
  const page = await context.newPage();
  page.on('pageerror', error => report.页面错误.push(error.message));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  return { context, page };
}
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到可见按钮：${name}`);
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
async function result(page) {
  await click(page, /^开始战斗/);
  await click(page, '跳过'); // 真实 runAutoBattle，不使用开发秒杀。
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  return saved(page);
}
async function enterHunt(page) {
  await click(page, '历练');
  await click(page, '准备挑战 →');
}
async function regional(page, index) {
  await page.locator('.region-challenge-row').nth(index).getByRole('button').click();
  return result(page);
}
async function conservativeEquip(page) {
  let count = 0;
  const state = await saved(page);
  const items = [state.battleSession.settlement.equipment, ...state.battleSession.settlement.bonusEquipment].filter(Boolean);
  for (let i = 0; i < items.length; i++) {
    await page.locator('.stage-loot-select > button').nth(i).click();
    for (const target of Object.keys(state.formation)) {
      await page.getByRole('combobox', { name: '掉落比较角色' }).selectOption(target);
      const compare = page.locator('.stage-loot-compare');
      const equip = compare.locator('button.stage-primary');
      if (await compare.locator('.stage-positive').count() > 0 &&
        await compare.locator('.stage-negative').count() === 0 && await equip.isEnabled()) {
        await equip.click(); count++; break;
      }
    }
    await page.keyboard.press('Escape');
  }
  return count;
}
function chooseFormation(state) {
  let best = state.formation;
  let bestScore = -Infinity;
  const bases = [state];
  if (Object.keys(state.formation).length === 3) {
    for (const id of Object.keys(state.formation)) if (id !== 'hero') bases.push(core.benchUnit(state, id));
  }
  const consider = candidate => {
    const battle = core.runAutoBattle(core.createBattle(core.buildPlayerParty(candidate), 110029,
      core.currentChapterEncounterIndex(candidate), { pressure: core.chapterBattlePressure(candidate), rollEncounterModifiers: true }), 110029);
    const score = (battle.status === 'won' ? 1000 : 0) - battle.turn +
      battle.player.units.reduce((sum, unit) => sum + Math.max(0, unit.hp) / unit.maxHp * 4, 0) -
      battle.enemy.units.reduce((sum, unit) => sum + Math.max(0, unit.hp) / unit.maxHp * 10, 0);
    if (score > bestScore) { bestScore = score; best = candidate.formation; }
  };
  for (const base of bases) {
    const ids = Object.keys(base.formation);
    const visit = (formation, used, index) => {
      if (index === ids.length) { consider({ ...base, formation }); return; }
      for (let slot = 1; slot <= 9; slot++) {
        if (!used.includes(slot)) visit({ ...formation, [ids[index]]: slot }, [...used, slot], index + 1);
      }
    };
    visit({}, [], 0);
  }
  return best;
}
async function applyFormation(page, desired) {
  let state = await saved(page);
  for (const id of Object.keys(state.formation)) {
    if (!(id in desired)) {
      await page.locator(`[data-formation-slot="${state.formation[id]}"]`).click();
      await click(page, '下阵');
      state = await saved(page);
    }
  }
  for (const [id, slot] of Object.entries(desired)) {
    state = await saved(page);
    if (state.formation[id] !== slot) {
      await page.locator(`[data-formation-slot="${state.formation[id]}"]`).click();
      await page.locator(`[data-formation-slot="${slot}"]`).click();
    }
  }
  assert.deepEqual((await saved(page)).formation, desired);
}

let active;
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }, { width: 375, height: 667 }]) {
    const { context, page } = await open(7, viewport);
    active = page;
    assert.ok((await page.locator('.region-growth-cue').innerText()).includes('修为 36'));
    await click(page, '历练');
    assert.equal(await page.locator('.loot-preview-quantity button').count(), 3);
    assert.equal(await page.locator('.loot-preview-signatures button').count(), 2);
    assert.equal(await page.locator('.loot-preview-quantity .stage-signature-tile').count(), 0);
    assert.ok((await page.locator('.loot-preview-signatures').innerText()).includes('不是额外奖励'));
    assert.ok((await page.locator('.loot-preview-signatures').innerText()).includes('8%'));
    const resourceSizes = await page.locator('.loot-preview-resources .loot-preview-cells > div > span:last-child')
      .evaluateAll(elements => elements.map(element => parseFloat(getComputedStyle(element).fontSize)));
    assert.ok(resourceSizes.every(size => size >= 10), '资源标签至少10px');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await page.locator('.loot-preview-groups').scrollIntoViewIfNeeded();
    await page.locator('.loot-preview-groups').screenshot({ path: resolve(output, `drop-groups-detail-${viewport.width}x${viewport.height}.png`) });
    await page.screenshot({ path: resolve(output, `loot-groups-${viewport.width}x${viewport.height}.png`), fullPage: true });
    await click(page, /^基础独立追加判定22%/);
    const quantity = page.getByRole('dialog', { name: '随机装备掉落说明' });
    assert.ok((await quantity.innerText()).includes('前一次失败不阻止后一次'));
    await quantity.getByRole('button', { name: '关闭' }).click();
    await click(page, '检视来源装备盾鸣·破盾息');
    const signature = page.getByRole('dialog', { name: '盾鸣·破盾息' });
    assert.ok((await signature.innerText()).includes('16%'));
    assert.ok((await signature.innerText()).includes('8%'));
    await signature.getByRole('button', { name: '关闭' }).click();
    await click(page, '准备挑战 →');
    assert.ok((await page.locator('.battle-formation-hints').innerText()).includes('前排'));
    const button = await page.getByRole('button', { name: /^开始战斗/ }).boundingBox();
    assert.ok(button && button.y + button.height <= viewport.height + 1);
    await page.screenshot({ path: resolve(output, `tactical-prep-${viewport.width}x${viewport.height}.png`), fullPage: true });
    await click(page, /^开始战斗/);
    await click(page, '暂停');
    const before = await saved(page);
    for (let i = 0; i < 2; i++) {
      await page.reload();
      await page.getByRole('button', { name: '继续战斗', exact: true }).waitFor();
    }
    const after = await saved(page);
    assert.deepEqual(after.inventory.filter(item => item.id.startsWith('kit_')), before.inventory.filter(item => item.id.startsWith('kit_')));
    assert.equal(after.starterCompanionId, before.starterCompanionId);
    await context.close();
    report.检查.push(`${viewport.width}×${viewport.height}：掉落三组明确、概率检视正确、开战按钮可见、两次刷新不削弱装备`);
  }

  const { context, page } = await open(2001, { width: 1280, height: 800 });
  active = page;
  for (const index of [0, 1]) {
    const state = await regional(page, index);
    assert.equal(state.battleSession.battle.status, 'won');
    assert.equal(state.stamina, 100);
    await click(page, '返回冒险');
  }
  const first = await regional(page, 2);
  assert.equal(first.battleSession.battle.status, 'won');
  assert.equal(first.battleSession.settlement.ticket, 1);
  assert.equal(first.tutorialFlags.ch1EliteTicketGranted, true);
  await page.screenshot({ path: resolve(output, 'elite-victory-support.png'), fullPage: true });
  await page.reload();
  await page.getByRole('button', { name: '返回冒险', exact: true }).waitFor();
  assert.equal((await saved(page)).currencies.ticket, 1);
  await click(page, '返回冒险');
  const repeat = await regional(page, 2);
  assert.equal(repeat.battleSession.settlement.ticket, 0);
  assert.equal(repeat.currencies.ticket, 1);
  await click(page, '返回冒险');
  await click(page, '寻访');
  await click(page, /^教学寻访|^寻访 ×1/);
  await page.getByRole('dialog', { name: '寻访结果' }).getByRole('button', { name: '收下', exact: true }).click();
  const recruited = await saved(page);
  assert.equal(Object.keys(recruited.formation).length, 3);
  assert.equal(recruited.currencies.ticket, 0);
  let swaps = 0;
  for (let i = 0; i < 5; i++) {
    await enterHunt(page);
    const state = await result(page);
    assert.equal(state.battleSession.battle.status, 'won');
    swaps += await conservativeEquip(page);
    await click(page, '收下 · 返回副本');
  }
  await click(page, '冒险');
  await click(page, '培养伙伴 ›');
  await page.locator('.console-roster-row').filter({ hasText: '主角' }).click();
  await click(page, '境界');
  const cultivationBefore = (await saved(page)).currencies.xiuwei;
  await click(page, /^修炼 · /);
  await click(page, /^修炼 · /);
  const trained = await saved(page);
  assert.equal(trained.roster.hero.cultivationNodes, 2);
  assert.ok(trained.currencies.xiuwei < cultivationBefore);
  await click(page, '冒险');
  await page.locator('.region-challenge-row').filter({ hasText: '区域首领' }).getByRole('button').click();
  const beforePosition = await saved(page);
  await applyFormation(page, chooseFormation(beforePosition));
  const repositioned = await saved(page);
  assert.equal(repositioned.gold, beforePosition.gold);
  let final = await result(page);
  const attempts = [{ 次数: 1, 结果: final.battleSession.battle.status, 阵容: final.formation, 体力: final.stamina }];
  await writeFile(resolve(output, 'browser-first-boss-attempt.json'), JSON.stringify({
    说明: '保留首次首领结果，不以后续成功覆盖失败记录。', 尝试: attempts[0],
  }, null, 2));
  let extraHunts = 0;
  for (let attempt = 2; attempt <= 3 && final.battleSession.battle.status !== 'won'; attempt++) {
    await click(page, '返回冒险');
    for (let i = 0; i < 2; i++) {
      await regional(page, 0);
      await click(page, '返回冒险');
    }
    if ((await saved(page)).stamina >= core.staminaCostForDungeon('gear_break_wall')) {
      await enterHunt(page);
      await result(page);
      swaps += await conservativeEquip(page);
      extraHunts++;
      await click(page, '收下 · 返回副本');
      await click(page, '冒险');
    }
    await page.locator('.region-challenge-row').filter({ hasText: '区域首领' }).getByRole('button').click();
    await applyFormation(page, chooseFormation(await saved(page)));
    final = await result(page);
    attempts.push({ 次数: attempt, 结果: final.battleSession.battle.status, 阵容: final.formation, 体力: final.stamina });
  }
  report.试玩 = {
    种子: 2001, 方法: '实际点击守卫/精锐/招募/刷装/培养；保守比较换装，固定独立种子试战选择已拥有成员与站位；未补资源或使用秒杀',
    首次精锐结果: first.battleSession.battle.status, 支援只领一次: true,
    上阵人数: Object.keys(final.formation).length, 换装次数: swaps,
    站位调整: { 之前: beforePosition.formation, 首轮方案: repositioned.formation, 最终: final.formation },
    首领结果: final.battleSession.battle.status, 已通区域: final.chapterCleared,
    剩余体力: final.stamina, 经验丹材料: final.materials ?? {},
    修为培养: { 使用前: cultivationBefore, 使用后: trained.currencies.xiuwei, 主角节点: 2 },
    首领尝试: attempts, 额外刷装场次: extraHunts,
  };
  await page.screenshot({ path: resolve(output, 'growth-boss-result.png'), fullPage: true });
  await page.reload();
  await page.getByRole('button', { name: '返回冒险', exact: true }).waitFor();
  const restored = await saved(page);
  assert.deepEqual(restored.materials, final.materials);
  assert.deepEqual(restored.chapterFirstClearClaimed, final.chapterFirstClearClaimed);
  assert.equal(restored.starterCompanionId, final.starterCompanionId);
  await context.close();
  report.检查.push('真实前期流程：守卫免费、精锐胜利给支援且刷新后不重复、合法招募、刷装与换位可用、成长资源保留');
  assert.deepEqual(report.页面错误, []);
  report.状态 = '通过';
} catch (error) {
  report.状态 = '失败';
  report.失败 = error.stack;
  if (active && !active.isClosed()) {
    await active.screenshot({ path: resolve(output, 'failure.png'), fullPage: true }).catch(() => {});
    report.当前页面 = await active.locator('body').innerText().catch(() => '');
  }
  process.exitCode = 1;
} finally {
  await writeFile(resolve(output, 'browser-report.json'), JSON.stringify(report, null, 2));
  await browser.close();
  console.log(JSON.stringify(report, null, 2));
}
