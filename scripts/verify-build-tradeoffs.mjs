import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { makePlayer, withArrow } from './report-m2-integration.mjs';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve('docs/verification/build-tradeoffs');
await mkdir(out, { recursive: true });
const key = 'moyu-xiuxian-save-v4', errors = [], checks = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  let fixture = withArrow(makePlayer(17000, { hero: 2, tieguaili: 5, huangzhong: 8 }), 'huangzhong', 'mender');
  let save;
  g.persistPlayer({ load: () => null, save: p => { save = p; }, clear: () => {} }, fixture);
  for (const width of [320, 375, 1280]) {
    const height = width === 375 ? 667 : 800;
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await context.route(/^https:\/\/fonts\./, route => route.abort());
    await context.addInitScript(({ key, save }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, { key, save });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const facts = p => ({ currencies: p.currencies, inventory: p.inventory, formation: p.formation,
      equipment: p.characterEquip, wins: p.wins, gold: p.gold, stamina: p.stamina, huntSeeds: p.huntSeeds });
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: '历练', exact: true }).click();
    const browserPanel = page.getByLabel('猎装秘境', { exact: true });
    await browserPanel.waitFor();
    const before = await read();
    const choice = page.getByLabel('刷本取舍', { exact: true });
    await choice.waitFor();
    const expected = g.gearDungeonChoiceBrief(before, 'gear_break_wall');
    assert.ok((await choice.innerText()).includes(expected.reward));
    assert.ok((await choice.innerText()).includes(expected.advice));
    assert.equal(await page.getByLabel('构筑目标', { exact: true }).count(), 0);
    const drops = browserPanel.locator('.night-drops');
    assert.equal(await drops.getAttribute('open'), null, '掉落概率和长规则默认折叠');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const actionBox = await browserPanel.locator('.night-actions').boundingBox();
    assert.ok(actionBox && actionBox.y >= 0 && actionBox.y + actionBox.height <= height,
      '主要开战操作须保持在可见视口内');
    await page.screenshot({ path: resolve(out, `dungeon-${width}.png`), animations: 'disabled' });
    await browserPanel.getByRole('tab', { name: '困难', exact: true }).click();
    const hardReward = g.gearDungeonChoiceBrief(before, 'gear_wall_hard').reward;
    assert.ok((await choice.innerText()).includes(hardReward));
    await browserPanel.getByRole('tab', { name: '普通', exact: true }).click();
    const route = browserPanel.getByRole('navigation', { name: '秘境路线' });
    await route.getByRole('button', { name: '油火井', exact: true }).click();
    assert.match(await choice.innerText(), /铁拐李.*可转溢疗/);
    await browserPanel.getByRole('button', { name: /^布阵/ }).click();
    const prep = page.locator('.night-prep');
    await prep.waitFor();
    assert.match(await prep.locator('.night-party-advice').innerText(), /铁拐李.*可转溢疗/);
    assert.equal(await prep.locator('.night-party-advice').count(), 1);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(out, `prep-${width}.png`), animations: 'disabled' });
    assert.deepEqual(facts(await read()), facts(before), '浏览副本与布阵不扣费、不领奖、不换装');
    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.deepEqual(facts(await read()), facts(before), '刷新保留资源与配装');
    checks.push({ 宽度: width, 状态: '通过',
      内容: '真实来源池、难度切换、默认折叠、渡生同列、战前复用、无横向溢出、只读与刷新' });
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await writeFile(resolve(out, 'browser-report.json'), JSON.stringify({
    状态: checks.length === 3 && !errors.length ? '通过' : '未通过',
    检查: checks, 页面错误: errors,
  }, null, 2) + '\n');
  await browser.close();
}
console.log(JSON.stringify({ 检查: checks, 页面错误: errors }, null, 2));
