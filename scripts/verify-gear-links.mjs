/** 首战自然掉落引气；同一份结算分两路，只改变屈原站位。 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as core from '../packages/game-core/dist/index.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const out = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-14-gear-links');
await mkdir(out, { recursive: true });
const key = 'moyu-xiuxian-save-v4';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  for (const [width, height] of [[375, 667], [1280, 800]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    // 离线通勤也要可读；避免第三方字体网络波动阻塞截图。
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
    page.setDefaultTimeout(7000);
    page.on('pageerror', e => errors.push(e.message));
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const click = name => page.getByRole('button', { name }).filter({visible:true}).first().click();
    const shot = async name => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.screenshot({ path: resolve(out, `${name}-${width}.png`), animations: 'disabled' });
    };
    await page.addInitScript(({ key, save }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, { key, save: core.createInitialPlayer(1923) });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await click(/^开打 · .*盾鸣廊/);
    await click('跳过');
    await page.locator('.pass-loot-grid button').first().click();
    const preview = page.locator('[aria-label="试穿联动"]');
    assert.match(await preview.innerText(), /身旁无人/);
    await shot('loot');
    await click('装备给主角');
    await page.getByRole('button', {name:'已穿戴', exact:true}).waitFor();
    await click(/返回收获/);
    const checkpoint = await saved();
    const power = core.deployedPartyPower(checkpoint);
    for (const slot of [7, 5]) {
      if (slot === 5) {
        await page.evaluate(({key, checkpoint}) => localStorage.setItem(key, JSON.stringify(checkpoint)), {key, checkpoint});
        await page.reload({ waitUntil: 'domcontentloaded' });
      }
      await click(/调整队伍再战/);
      const hint = page.locator('.night-prep .gear-link-line');
      assert.match(await hint.innerText(), /身旁无人/);
      if (slot === 5) {
        await click('7号位 屈原');
        assert.equal(await page.locator('[data-in-reach]').count(), 3);
        await click('5号位 空位');
        assert.match(await hint.innerText(), /25%.*屈原/);
        await hint.evaluate(el => el.scrollIntoView({block:'start'}));
        await shot('formation');
      }
      const setup = await saved();
      assert.equal(core.deployedPartyPower(setup), power);
      assert.deepEqual(setup.characterEquip, checkpoint.characterEquip);
      assert.equal(setup.formation.quyuan, slot);
      await click(/^开始战斗/);
      await click('跳过');
      await click(/本场战报/);
      await page.locator('.battle-summary-panel').waitFor();
      const after = await saved();
      const battle = after.battleSession.battle;
      const procs = battle.events.filter(e => e.code === 'equipment_proc' && e.payload.effectId === 'fx_qi_share');
      const highlight = page.locator('[aria-label="实战联动"]');
      console.log({width, slot, power, seed:after.battleSession.seed, turns:battle.turn, result:battle.status, gain:procs.map(e => e.payload.amount)});
      assert.equal(after.stamina, 80);
      assert.equal(procs.length, slot === 5 ? 1 : 0);
      if (slot === 7) assert.equal(await highlight.count(), 0);
      else {
        assert.match(await highlight.innerText(), /主角.*屈原.*4/);
        assert.ok(await highlight.evaluate(el => el.getBoundingClientRect().bottom < innerHeight));
        await shot('result');
        await page.locator('.battle-summary-panel summary').click();
        await page.locator('.battle-summary-panel').evaluate(el => el.scrollIntoView({block:'start'}));
        await shot('battle');
        await page.reload({ waitUntil: 'domcontentloaded' });
        await click(/本场战报/);
        assert.match(await highlight.innerText(), /屈原.*4/);
        assert.equal((await saved()).stamina, 80);
      }
      await page.keyboard.press('Escape');
    }
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
