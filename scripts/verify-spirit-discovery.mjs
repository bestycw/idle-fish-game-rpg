import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import * as g from '../packages/game-core/dist/index.js';
import { journey } from './report-m2-journey.mjs';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve('docs/verification/profession-economy');
await mkdir(out, { recursive: true });
const key = 'moyu-xiuxian-save-v4';
let save;
journey(7, 30, undefined, (player, point) => {
  if (point !== 30) return;
  // 只模拟等待回体，不补发装备或素材。
  player.staminaUpdatedAt = Date.now() - g.MINE_STAMINA_COST * g.STAMINA_REGEN_MS;
  g.persistPlayer({ load: () => null, save: value => { save = value; }, clear() {} }, player);
});
assert.equal(save.stamina, g.MINE_STAMINA_COST);
assert.ok(!g.hasDiscoveredSpiritOre(save));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const report = { 说明: '新档种子7，30次猎装后模拟等6点体力。独立上下文，不覆盖玩家存档。', 检查: [], 页面错误: [] };
try {
  for (const [width, height] of [[320, 667], [375, 812], [812, 375], [1280, 800]]) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await context.route(/^https:\/\/fonts\./, route => route.abort());
    await context.addInitScript(({ key, save }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, { key, save });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => report.页面错误.push(e.message));
    const read = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
    const click = name => page.getByRole('button', { name, exact: true }).first().click();
    const check = async selector => {
      const panel = page.locator(selector);
      await panel.scrollIntoViewIfNeeded();
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
        document.documentElement.scrollWidth <= innerWidth + 1));
    };
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
    await click('工坊');
    const summary = page.locator('.gather-mining summary');
    assert.match(await summary.innerText(), /首采留影矿/);
    await summary.click();
    await click('灵矿');
    assert.equal(await page.locator('.mining-actions button').count(), 1);
    assert.match(await page.locator('.mine-ore-hint').innerText(), /首采必得留影矿/);
    await check('.mining-bench');
    await page.screenshot({ path: resolve(out, `first-mine-${width}.png`), animations: 'disabled' });
    await click('采矿一次 · 6体力');
    const mined = await read();
    assert.equal(mined.stamina, 0);
    assert.equal(mined.materials[g.SPIRIT_ORE_ID], 1);
    assert.equal(mined.spiritOreDiscoveryClaimed, true);
    assert.ok(await page.locator('.mining-actions button').isDisabled());
    assert.match(await page.locator('.mine-ore-hint').innerText(), /8%.*持有 1/);
    await summary.click();
    await click('定向锻造');
    await check('.weapon-spirit-bench');
    await click('化形 · 留影矿×1');
    assert.equal((await read()).materials[g.SPIRIT_ORE_ID], 0);
    await click('炼丹');
    await click('炼制镜饵 · 灵草×2');
    const brewed = await read();
    assert.equal(brewed.mirrorBait.itemId, brewed.weaponSpirit.itemId);
    assert.equal(save.materials[g.HERB_ID] - brewed.materials[g.HERB_ID], 2);
    await page.reload({ waitUntil: 'networkidle' });
    await click('工坊');
    assert.doesNotMatch(await summary.innerText(), /首采/);
    assert.deepEqual((await read()).mirrorBait, brewed.mirrorBait);
    report.检查.push({ width, height, 首采化形炼饵刷新: '通过' });
    await context.close();
  }
  assert.deepEqual(report.页面错误, []);
  await writeFile(resolve(out, 'browser-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(report);
} finally {
  await browser.close();
}
