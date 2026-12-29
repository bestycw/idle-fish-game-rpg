import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import * as core from '../packages/game-core/dist/index.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-17-twin');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const key = 'moyu-xiuxian-save-v4';
try {
  for (const [width, height] of [[375, 667], [1280, 800]]) {
    const page = await browser.newPage({ viewport: {width, height} });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
    await page.addInitScript(({key, save}) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, {key, save: core.createInitialPlayer(153)});
    const button = name => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first();
    const click = name => button(name).click();
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const shot = async name => {
      await page.screenshot({path: resolve(out, `${name}-${width}.png`), animations: 'disabled'});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    };
    try {
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
      await click(/^开打 · .*盾鸣廊/);
      await click('跳过');
      await button(/首次领悟 · 双生/).waitFor();
      await shot('learn');
      await page.reload({waitUntil:'domcontentloaded'});
      await click(/首次领悟 · 双生/);
      await shot('choose');
      await click('黄忠人物 · ＋');
      await click('黄忠人物赋予追击');
      await click('再刷一把');
      await click('跳过');
      await page.getByText(/本场 · 黄忠追击/).waitFor();
      await shot('attack');
      assert.equal((await saved()).stamina, 80);
      await click(/调整队伍再战/);
      await page.locator('.twin-head').click();
      await click('黄忠胸甲 · ＋');
      await click('黄忠胸甲赋予护邻');
      await page.locator('[data-formation-slot="8"]').click();
      await page.locator('[data-formation-slot="5"]').click();
      await button('黄忠胸甲 · 护邻').waitFor();
      assert.equal(await page.locator('[data-twin-shield]').getAttribute('data-formation-slot'), '2');
      await shot('prepare');
      await click(/开始战斗/);
      await click('跳过');
      await page.locator('.twin-report summary').click();
      await page.getByText(/黄忠为主角施加/).first().waitFor();
      await page.reload({waitUntil:'domcontentloaded'});
      await page.locator('.twin-report summary').click();
      await page.getByText(/黄忠为主角施加/).first().waitFor();
      const state = await saved();
      assert.equal(state.stamina, 70);
      assert.equal(core.artOn(state,state.characterEquip.huangzhong.chest),'protect');
      await shot('guard');
      await page.locator('.twin-head').click();
      await click('黄忠胸甲 · 护邻');
      await click('黄忠胸甲解除护邻');
      assert.equal(core.artOn(await saved(),state.characterEquip.huangzhong.chest),undefined);
      assert.equal(core.artOn(await saved(),'huangzhong'),'pursuit');
      assert.deepEqual(errors, []);
      console.log(width, '首获、追击、换绑、移位、护盾、读档、解除通过');
    } catch (e) {
      console.log(await page.locator('body').innerText(), errors);
      throw e;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
