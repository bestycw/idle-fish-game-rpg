import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as core from '../packages/game-core/dist/index.js';
import { worldJourney } from '../packages/game-core/dist/tools/worldJourney.js';

const require = process.env.VERIFY_NODE_MODULES ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-12-danger-entry');
await mkdir(output, { recursive: true });
let fixture;
worldJourney((player, initialSeed) => { if (initialSeed === 1004) fixture = player; });
assert.ok(fixture);
const key = 'moyu-xiuxian-save-v4';
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const checks = [], errors = [];
const read = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const assets = state => ({ stamina: state.stamina, roster: state.roster, inventory: state.inventory,
  gold: state.gold, currencies: state.currencies, materials: state.materials, worldProgress: state.worldProgress });
async function show(page, target, file) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox(), viewport = page.viewportSize();
  assert.ok(box && box.x >= -1 && box.x + box.width <= viewport.width + 1, JSON.stringify(box));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await target.screenshot({ path: resolve(output, file) });
}
try {
  for (const viewport of [{ width: 375, height: 667 }, { width: 812, height: 375 }, { width: 1280, height: 800 }, { width: 375, height: 812 }]) {
    const tag = `${viewport.width}x${viewport.height}`;
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    await context.route('https://fonts.googleapis.com/**', route => route.abort());
    const ready = core.selectWorldRegion(fixture, 1, 1);
    assert.ok(ready);
    let save;
    core.persistPlayer({ save: value => { save = value; }, load: () => null, clear: () => {} }, ready);
    await context.addInitScript(({ key, save }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, { key, save });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
    const before = await read(page);
    await button(page, '准备挑战 →').click();
    const brief = page.getByRole('region', { name: '险境首档备战' });
    const text = await brief.innerText();
    assert.match(text, /主角.*受压前排/);
    assert.match(text, /2号→\d号/);
    assert.match(text, /出战 3\/5/);
    await show(page, brief, `prep-${tag}.png`);
    await button(page, /^开始战斗/).click();
    await button(page, '跳过').click();
    const recovery = page.getByRole('region', { name: '战败后的成长选择' });
    await recovery.waitFor();
    const saved = await read(page);
    assert.equal(saved.battleSession.battle.status, 'lost');
    assert.equal(saved.stamina, before.stamina - 8);
    assert.deepEqual(saved.tutorialFlags, before.tutorialFlags);
    assert.equal(await page.getByRole('dialog', { name: '精锐把门' }).count(), 0);
    const diagnosis = core.battleRecovery(saved, saved.battleSession.battle);
    assert.equal(await recovery.locator('.battle-recovery-fact').innerText(), diagnosis.fact);
    assert.equal(await recovery.locator('.battle-recovery-danger-note').innerText(), diagnosis.dangerNote);
    assert.equal(diagnosis.actions[0].kind, 'formation');
    await show(page, recovery, `defeat-${tag}.png`);
    if (viewport.height === 667) {
      await button(recovery, '调整布阵 →').click();
      await page.getByRole('heading', { name: '布阵', exact: true }).waitFor();
      assert.deepEqual(assets(await read(page)), assets(saved));
      const move = core.dangerEntryAdvice(saved, saved.battleSession.battle).move;
      await button(page, `${move.from}号位 主角`).click();
      await button(page, `${move.to}号位 空位`).click();
      await button(page, '← 返回').click();
      await button(page, '准备挑战 →').click();
      assert.doesNotMatch(await brief.innerText(), /主角在受压前排/);
      assert.equal((await read(page)).formation.hero, move.to);
      assert.equal((await read(page)).stamina, saved.stamina);
      checks.push('败后跳布阵不扣资源；实际移动主角并返回，备战不再标记其受压。');
    } else if (viewport.width === 812) {
      await button(recovery, '查看刷装副本 →').click();
      const details = page.getByRole('region', { name: '副本详情' });
      assert.ok((await details.innerText()).includes(core.tGearDungeonName(diagnosis.gearRoute.dungeonId, core.resolveWorldPreset(saved))));
      assert.equal(await details.getByRole('tab', { name: '普通', exact: true }).getAttribute('aria-selected'), 'true');
      assert.deepEqual(assets(await read(page)), assets(saved));
      checks.push('败后刷装入口选中对应地区普通本，不扣资源。');
    }
    checks.push(`${tag}：自然资源档真实战败；风险、首位退场和建议可见，扣 8 体力。`);
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  const report = { 日期: '2026-12-12', 检查: checks, 页面错误: errors };
  await writeFile(resolve(output, 'browser-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
