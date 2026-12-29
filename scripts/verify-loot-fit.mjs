import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';
import { firstBossCalibrationReport } from '../packages/game-core/dist/tools/firstBossJourney.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-07-loot-fit');
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'new-save-report.json'), JSON.stringify(firstBossCalibrationReport(), null, 2));
const report = { 日期: '2026-12-07', 说明: '装备/评级边界夹具用于UI与状态验证，不是自然掉落或成长证据。实际刷装使用真实引擎、不强制胜利；自然资源规则报告另存。截图为系统字体回退模式。', 检查: [], 页面错误: [] };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;
const item = (id, slot, patch = {}) => ({ id, slot, name: id, rarity: 'epic', itemLevel: 1, baseStats: {}, affixes: [], enhanceLevel: 0, socketCount: 0, ...patch });
function fixture() {
  const state = core.skipPrologueToMainline(core.createInitialPlayer(7));
  state.roster.hero = { ...state.roster.hero, level: 20, breakthroughTier: 3 };
  state.roster.huatuo = { ...core.getProgress(state, 'huatuo'), owned: true };
  state.inventory.push(
    item('fit_old', 'weapon', { name: '诊断·破盾短剑', effectAffixId: 'fx_shield_qi', baseStats: { atk: 5 } }),
    item('fit_head', 'head', { name: '诊断·铁壁头', setId: 'set_tiebi', effectAffixId: 'fx_start_shield' }),
    item('fit_body', 'chest', { name: '诊断·精通甲', setId: 'set_tiebi', affixes: [{ defId: 'masteryRating', name: '精通', stat: 'masteryRating', value: 100, min: 1, max: 100 }] }),
    item('fit_mastery', 'weapon', { name: '诊断·精通刃', affixes: [{ defId: 'masteryRating', name: '精通', stat: 'masteryRating', value: 20, min: 1, max: 20 }] }),
    item('fit_chest', 'chest', { name: '诊断·结界甲', effectAffixId: 'fx_start_shield' }),
    item('fit_attack', 'weapon', { name: '诊断·攻击刃', baseStats: { atk: 100 } }),
  );
  state.characterEquip.hero = { ...state.characterEquip.hero, weapon: 'fit_old', head: 'fit_head', chest: 'fit_body' };
  return state;
}
async function open(state, viewport = { width: 375, height: 667 }) {
  let save;
  core.persistPlayer({ load: () => null, save: value => { save = value; }, clear: () => {} }, state);
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await context.addInitScript(({ key, save }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save)); }, { key, save });
  const page = await context.newPage();
  active = page;
  page.on('pageerror', error => report.页面错误.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  return { context, page };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const resources = state => ({ gold: state.gold, currencies: state.currencies, materials: state.materials, inventoryCount: state.inventory.length,
  stamina: state.stamina, equipmentFragments: state.equipmentFragments, formation: state.formation, wins: state.wins });
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到按钮：${name}`);
}
async function dismiss(page) {
  const notice = page.getByRole('button', { name: '关闭提示', exact: true });
  if (await notice.isVisible()) await notice.click();
}
async function inspectBag(page, name) {
  await click(page, '行囊');
  await click(page, new RegExp(name));
  await page.getByRole('combobox', { name: '装备比较角色' }).waitFor();
}
async function bounds(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox(), v = page.viewportSize();
  const popup = await locator.evaluate(element => {
    const surface = element.closest('.equip-popover-surface');
    if (!surface) return null;
    const style = getComputedStyle(surface);
    const rectangle = surface.getBoundingClientRect();
    return { left: rectangle.left, right: rectangle.right, top: rectangle.top, bottom: rectangle.bottom, height: rectangle.height,
      availableHeight: style.getPropertyValue('--radix-popover-content-available-height'),
      availableWidth: style.getPropertyValue('--radix-popover-content-available-width'),
      scrollHeight: surface.firstElementChild?.scrollHeight, clientHeight: surface.firstElementChild?.clientHeight };
  });
  assert.ok(!popup || popup.left >= -1 && popup.right <= v.width + 1 && popup.top >= -1 && popup.bottom <= v.height + 1, JSON.stringify({ v, popup }));
  assert.ok(box && box.height >= 44 && box.width >= 44 && box.x >= -1 && box.x + box.width <= v.width + 1 && box.y >= -1 && box.y + box.height <= v.height + 1, JSON.stringify({ box, v, popup }));
}
async function picture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
  const details = page.locator('.equipment-fit-panel details');
  if (await details.getAttribute('open') !== null) await details.locator('summary').click();
  await page.locator('.equipment-fit-panel').screenshot({ path: resolve(output, `${name}.png`) });
}
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 }, { width: 375, height: 667 }, { width: 812, height: 375 }]
    .filter(viewport => !process.env.VERIFY_ONLY_VIEWPORT || `${viewport.width}x${viewport.height}` === process.env.VERIFY_ONLY_VIEWPORT)) {
    const { context, page } = await open(fixture(), viewport);
    const initial = await saved(page);
    await inspectBag(page, '诊断·精通刃');
    assert.ok((await page.locator('.equipment-fit-panel').innerText()).includes('增量已溢出'));
    const details = page.locator('.equipment-fit-panel summary');
    await bounds(page, details);
    await details.click();
    assert.ok(await details.evaluate(element => element.parentElement.hasAttribute('open')));
    await bounds(page, details);
    const finalNote = page.locator('.equipment-fit-panel details > p').last();
    await finalNote.scrollIntoViewIfNeeded();
    const noteBox = await finalNote.boundingBox();
    assert.ok(noteBox && noteBox.y >= -1 && noteBox.y + noteBox.height <= viewport.height + 1, '展开后的末段说明必须可以滚动到屏内');
    assert.ok((await page.locator('.equipment-fit-panel').innerText()).includes('精通'));
    await picture(page, `overflow-${viewport.width}x${viewport.height}`);
    await page.getByRole('combobox', { name: '装备比较角色' }).selectOption('huatuo');
    assert.ok((await page.locator('.equipment-fit-panel').innerText()).includes('华佗'));
    assert.ok((await page.locator('.equipment-fit-panel').innerText()).includes('治疗'));
    assert.deepEqual(resources(await saved(page)), resources(initial));
    await page.keyboard.press('Escape');
    await inspectBag(page, '诊断·结界甲');
    assert.ok((await page.locator('.equipment-fit-panel').innerText()).includes('失去 铁壁'));
    await page.locator('.equipment-fit-panel summary').click();
    assert.ok((await page.locator('.equipment-fit-panel').innerText()).includes('不会按件数重复触发'));
    await picture(page, `set-choice-${viewport.width}x${viewport.height}`);
    await page.keyboard.press('Escape');
    await click(page, '伙伴');
    await click(page, '查看主角详情');
    const beforeAuto = await saved(page);
    await click(page, '一键装备');
    await dismiss(page);
    assert.equal((await saved(page)).characterEquip.hero.weapon, beforeAuto.characterEquip.hero.weapon);
    assert.equal((await saved(page)).characterEquip.hero.head, beforeAuto.characterEquip.hero.head);
    assert.equal((await saved(page)).characterEquip.hero.chest, beforeAuto.characterEquip.hero.chest);
    await page.getByRole('button', { name: /^武器 ·/ }).click();
    await page.keyboard.press('Escape');
    await click(page, /诊断·攻击刃/);
    assert.ok((await page.locator('.equipment-fit-panel').innerText()).includes('失去器纹'));
    await bounds(page, page.getByRole('button', { name: '穿上', exact: true }));
    await click(page, '穿上');
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).characterEquip.hero.weapon === 'fit_attack', key);
    assert.deepEqual(resources(await saved(page)), resources(beforeAuto), '穿戴不消耗资源');
    await dismiss(page);
    await click(page, '返回');
    report.检查.push(`${viewport.width}×${viewport.height}：封顶溢出、切换治疗角色、套装/器纹变化、44×44说明与穿戴、安全整理保留打法、手动换装不消费、返回`);
    await context.close();
  }
  const { context, page } = await open(fixture());
  await inspectBag(page, '诊断·精通刃');
  await click(page, '☆ 收藏保护');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).inventory.find(item => item.id === 'fit_mastery').favorite === true, key);
  assert.ok(await page.getByRole('button', { name: '已收藏，不能分解', exact: true }).isDisabled());
  report.检查.push('收藏保护：新比较层不影响收藏和禁止分解');
  await page.keyboard.press('Escape');
  await click(page, '历练');
  await click(page, /^单刷 ·/);
  // 普通猎装的单刷入口直接开战，沿用当前快捷刷流程。
  await page.getByRole('button', { name: '跳过', exact: true }).waitFor();
  await click(page, '跳过');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  assert.equal((await saved(page)).battleSession.battle.status, 'won');
  const lootBefore = await saved(page);
  await page.locator('.pass-loot-grid button').first().click();
  await page.getByRole('combobox', { name: '掉落比较角色' }).selectOption('huatuo');
  await page.locator('.loot-inspection > summary').click();
  assert.ok((await page.locator('.equipment-fit-panel').innerText()).includes('华佗'));
  await picture(page, 'actual-loot-comparison');
  assert.deepEqual(resources(await saved(page)), resources(lootBefore));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: '再刷一把', exact: true }).waitFor();
  assert.deepEqual(resources(await saved(page)), resources(lootBefore));
  report.检查.push('强成长UI夹具真实刷装：掉落比较使用相同角色全身摘要，奖励不重复发放；非自然开荒证据');
  await context.close();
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
