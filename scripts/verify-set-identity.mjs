import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';
import { setIdentityFeelReport } from '../packages/game-core/dist/tools/setIdentityFeel.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES
  ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-07-set-identity');
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'feel-report.json'), JSON.stringify(setIdentityFeelReport(), null, 2));
const report = { 日期: '2026-12-07',
  说明: '独立浏览器档，不触碰用户存档。展示夹具由真实生成规则产出四件铁壁与一件良品散件，只验证界面与状态，不是自然掉落证据。实战对照见 feel-report.json。截图为系统字体回退。',
  检查: [], 页面错误: [] };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;

function fixture() {
  const state = core.skipPrologueToMainline(core.createInitialPlayer(7));
  const slots = ['weapon', 'chest', 'hands', 'feet'];
  const pieces = slots.map(slot => ({ ...core.generateEquipment(core.createRng(700 + slots.indexOf(slot)), slot, {
    rarity: 'uncommon', itemLevel: 13, setIdChance: 0 }), setId: 'set_tiebi', id: `set-ui-${slot}` }));
  const loose = { ...core.generateEquipment(core.createRng(99), 'weapon', { rarity: 'rare', itemLevel: 13, setIdChance: 0 }), id: 'set-ui-loose', name: '对照·良品散件刃' };
  state.inventory.push(...pieces, loose);
  state.characterEquip.hero = { ...state.characterEquip.hero, ...Object.fromEntries(pieces.map(item => [item.slot, item.id])) };
  assert.deepEqual(core.activeSetEffectIds(pieces.map(item => item.setId)), ['fx_block_qi']);
  return state;
}
async function open(state, viewport) {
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
  return { context, page };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const assets = state => ({ gold: state.gold, seed: state.seed, currencies: state.currencies, inventory: state.inventory,
  characterEquip: state.characterEquip, roster: state.roster, stamina: state.stamina, equipmentFragments: state.equipmentFragments });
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
async function bounds(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox(), v = page.viewportSize();
  const popup = await locator.evaluate(element => {
    const surface = element.closest('.equip-popover-surface');
    if (!surface) return null;
    const rectangle = surface.getBoundingClientRect();
    return { left: rectangle.left, right: rectangle.right, top: rectangle.top, bottom: rectangle.bottom };
  });
  assert.ok(!popup || popup.left >= -1 && popup.right <= v.width + 1 && popup.top >= -1 && popup.bottom <= v.height + 1, JSON.stringify({ v, popup }));
  assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= v.width + 1 && box.y + box.height <= v.height + 1, JSON.stringify({ box, v, popup }));
}
async function picture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 },
    { width: 375, height: 667 }, { width: 812, height: 375 }]) {
    const { context, page } = await open(fixture(), viewport), tag = `${viewport.width}x${viewport.height}`;
    const initial = await saved(page);
    await click(page, '伙伴'); await click(page, '查看主角详情'); await dismiss(page);
    const sets = page.locator('.stage-character-effects').filter({ hasText: '套装组合' });
    const setText = await sets.innerText();
    assert.ok(setText.includes('铁壁 · 4 件') && setText.includes('4件·铁壁心') && setText.includes('已激活'), setText);
    await picture(page, `set-panel-${tag}`);
    await click(page, '返回'); await dismiss(page);
    await click(page, '行囊'); await click(page, /对照·良品散件刃/);
    const fit = page.locator('.equipment-fit-panel'); await fit.waitFor();
    assert.ok((await fit.innerText()).includes('失去'), (await fit.innerText()));
    assert.ok(await fit.locator('.equipment-fit-build .is-lost').first().isVisible(), '失去套装效果默认可见，不需展开');
    await bounds(page, fit.locator('.equipment-fit-build'));
    await picture(page, `set-choice-${tag}`);
    await fit.locator('summary').click();
    assert.ok((await fit.innerText()).includes('失去 铁壁'), await fit.innerText());
    const lastNote = fit.locator('details > p').last();
    await lastNote.scrollIntoViewIfNeeded();
    await bounds(page, lastNote);
    await picture(page, `set-choice-expanded-${tag}`);
    await page.keyboard.press('Escape');
    await click(page, '历练');
    const player = await saved(page), catalog = core.buildGearLineCatalog(player, core.resolveWorldPreset(player));
    const line = catalog.find(line => line.tiers.some(tier => tier.dungeonId === 'gear_break_wall'));
    await page.getByRole('searchbox', { name: '搜索副本' }).fill(line.lineName);
    await page.locator('.stage-dungeon-row').filter({ hasText: line.lineName }).click();
    assert.ok((await page.locator('.stage-dungeon-detail').innerText()).includes('铁壁倾向'));
    assert.deepEqual(assets(await saved(page)), assets(initial), '查看套装与比较不消费、不改装备');
    report.检查.push(`${tag}：角色页显示铁壁4件及已激活效果；比较良品散件时提示失去铁壁4件套；盾鸣线标明铁壁倾向；查看不消费`);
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
