import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import * as core from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-17-medic');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const key = 'moyu-xiuxian-save-v4';
const base = regionalGrowthJourney(1004).entries[3];
const charm = core.generateSignature(core.createRng(8), 'cleanse_charm', { itemLevel: 1 });
const save = core.equipItem({ ...base, seed: 7, inventory: [...base.inventory, charm], twin: { learned: ['regen'] } }, charm.id, 'zhinu');
try {
  for (const width of [375, 320, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: width === 1280 ? 800 : 667 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
    await page.addInitScript(({key,save}) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, {key, save});
    const button = name => page.getByRole('button', {name, exact: typeof name === 'string'}).filter({visible:true}).first();
    const click = name => button(name).click();
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const shot = async name => {
      await page.screenshot({path:resolve(out, `${name}-${width}.png`), animations:'disabled'});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 &&
        [...document.querySelectorAll('.twin-panel')].every(el => el.scrollWidth <= el.clientWidth + 1)));
    };
    try {
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', {waitUntil:'domcontentloaded'});
      await click('历练');
      await click('副本');
      await page.locator('.night-route nav button').nth(1).click();
      await click(/^布阵/);
      await page.locator('.twin-head').click();
      await click('织女人物 · ＋');
      await button('织女人物赋予毒医').evaluate(el => el.scrollIntoView({block:'center'}));
      await shot('choice');
      await click('织女人物赋予毒医');
      await button('织女人物 · 毒医').waitFor();
      assert.equal(core.artOn(await read(),'zhinu'),'poison');
      await click(/开始战斗/);
      await click('跳过');
      const report = page.getByText(/本场 · 织女 · 毒医对.*实际扣血 [1-9]/);
      await report.waitFor();
      await page.reload({waitUntil:'domcontentloaded'});
      await report.evaluate(el => el.scrollIntoView({block:'center'}));
      await shot('report');
      await page.locator('.twin-head').click();
      await click('织女人物 · 毒医');
      assert.equal(await button('织女人物解除毒医').getAttribute('aria-pressed'), 'true');
      assert.equal(await button('织女人物赋予再生').getAttribute('aria-pressed'), 'false');
      await click('织女人物赋予再生');
      assert.equal(core.artOn(await read(),'zhinu'),'regen');
      assert.deepEqual(errors, []);
      console.log(width, '转毒医、战报、重载、切回再生通过');
    } catch(e) {
      console.log(await page.locator('body').innerText(), errors);
      throw e;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
