import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { cases, makeFixture } from './report-partner-substitutes.mjs';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve('docs/verification/partner-substitutes');
await mkdir(out, { recursive: true });
const key = 'moyu-xiuxian-save-v4', checks = [], errors = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const report = { 日期: '2026-12-20', 口径: '独立浏览器上下文与实验夹具，不访问或覆盖用户浏览器存档。真实十连扣费与结果，提示只读。', 检查: checks, 页面错误: errors };
try {
  let fixture = makeFixture(17000, 'tieguaili', cases[0]);
  fixture.currencies.ticket = 20;
  // 选择一次实际含搭配线索的十连，测试用途，不代表概率或自然获取。
  for (let seed = 1; seed <= 100; seed++) {
    const p = { ...fixture, seed }, pulled = g.pullGacha(p, 10);
    if (pulled.ok && pulled.items.some(item => g.buildDirectionsForPartner(pulled.state, item.templateId).length)) {
      fixture = p; break;
    }
  }
  let save;
  g.persistPlayer({ load: () => null, save: value => { save = value; }, clear: () => {} }, fixture);
  for (const viewport of [{ width: 320, height: 667 }, { width: 375, height: 812 },
    { width: 1280, height: 800 }, { width: 812, height: 375 }]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    await context.route(/^https:\/\/fonts\./, route => route.abort());
    await context.addInitScript(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const stable = p => ({ roster: p.roster, formation: p.formation, equipment: p.characterEquip,
      inventory: p.inventory, currencies: p.currencies, gold: p.gold, wins: p.wins, seed: p.seed });
    const picture = async name => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '横向溢出');
      await page.screenshot({ path: resolve(out, `${name}-${viewport.width}x${viewport.height}.png`), animations: 'disabled' });
    };
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: '伙伴', exact: true }).click();
    const panel = page.getByRole('region', { name: '当前队伍手段' });
    const colors = await panel.evaluate(element => {
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, text: style.color };
    });
    assert.equal(colors.background, 'rgb(22, 45, 49)', '伙伴面板沿用深墨底');
    assert.notEqual(colors.text, colors.background);
    const hint = panel.locator('.partner-build-hint');
    assert.equal(await hint.count(), 1);
    assert.equal(await hint.getAttribute('open'), null);
    const summary = hint.locator('summary');
    assert.match(await summary.innerText(), /搭配线索.*逆流/s);
    const before = stable(await read());
    await summary.scrollIntoViewIfNeeded();
    assert.ok((await summary.boundingBox()).height >= 44, '触控区域至少44像素');
    await picture('roster-collapsed');
    await summary.click();
    assert.ok(await hint.locator('div').isVisible());
    assert.match(await hint.innerText(), /主动溢疗.*禁疗目标不计/s);
    await picture('roster-open');
    await summary.focus();
    await page.keyboard.press('Enter');
    assert.equal(await hint.getAttribute('open'), null, '键盘可收起');
    assert.deepEqual(stable(await read()), before, '查看与展开不培养、不换装、不扣费');

    await page.getByRole('button', { name: '寻访', exact: true }).click();
    const beforePull = await read(), expected = g.pullGacha(beforePull, 10);
    assert.ok(expected.ok);
    await page.getByRole('button', { name: /^十连/ }).click();
    await page.getByRole('dialog', { name: '寻访结果' }).getByRole('button', { name: '收下', exact: true }).click();
    const actual = await read();
    assert.deepEqual(actual.roster, expected.state.roster);
    assert.deepEqual(actual.currencies, expected.state.currencies);
    assert.equal(await page.locator('.partner-receipt-panel').evaluate(element => getComputedStyle(element).backgroundColor),
      'rgb(22, 45, 49)', '寻访收获面板也须沿用深墨底');
    const receiptHints = page.locator('.partner-receipt .partner-build-hint');
    assert.ok(await receiptHints.count() > 0);
    for (const node of await receiptHints.all()) assert.equal(await node.getAttribute('open'), null);
    const receiptHint = receiptHints.first();
    await receiptHint.scrollIntoViewIfNeeded();
    const afterPull = stable(await read());
    await picture('receipt-collapsed');
    await receiptHint.locator('summary').click();
    assert.ok(await receiptHint.locator('div').isVisible());
    await picture('receipt-open');
    assert.deepEqual(stable(await read()), afterPull);
    checks.push({ 宽度: viewport.width, 高度: viewport.height, 状态: '通过', 内容: '深墨底、单条默认摘要、触控展开、键盘收起、条件可见、真实十连、只读保护、无横向溢出' });
    await context.close();
  }
  assert.deepEqual(errors, []);
  report.状态 = '通过';
} catch (error) {
  report.状态 = '失败'; report.错误 = String(error.stack); throw error;
} finally {
  await writeFile(resolve(out, 'browser-report.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
