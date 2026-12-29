import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/bag-trials');
await mkdir(out, { recursive: true });
const fixture = JSON.parse(await readFile('docs/verification/bag-trials/fixture.json', 'utf8'));
const key = 'moyu-xiuxian-save-v4';
const errors = [], checks = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const { source } = fixture;
  // 只模拟开战前自然回满体力，伙伴、装备和培养均保持真实快照。
  const player = g.syncStamina(fixture.player, fixture.player.staminaUpdatedAt +
    g.STAMINA_MAX * g.STAMINA_REGEN_MS);
  player.staminaUpdatedAt = Date.now();
  const index = g.pickUnlockedEncounterIndex(player, source, player.encounterIndex);
  const expected = g.trialBagEquipment(player, source, index);
  assert.ok(expected?.rows.some(row => row.verdict.favorable));
  for (const width of [320, 375, 1280]) {
    const height = width === 375 ? 667 : 800;
    let save;
    g.persistPlayer({ load: () => null, save: p => { save = structuredClone(p); }, clear: () => {} }, player);
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
    await context.route(/^https:\/\/fonts\./, route => route.abort());
    await context.addInitScript(({ key, save }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, { key, save });
    const page = await context.newPage();
    await page.clock.install();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const facts = p => ({ stamina: p.stamina, gold: p.gold,
      wins: p.wins, currencies: p.currencies, inventory: p.inventory, huntSeeds: p.huntSeeds });
    const enterPrep = async () => {
      await page.getByRole('button', { name: '历练', exact: true }).click();
      const dungeon = page.getByLabel('猎装秘境', { exact: true });
      await dungeon.waitFor();
      await dungeon.getByRole('tab', { name: '困难', exact: true }).click();
      await dungeon.getByRole('button', { name: /^布阵/ }).click();
      await page.locator('.night-prep').waitFor();
    };
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
    await enterPrep();
    const panel = page.locator('.night-bag-trial');
    const baseline = await read();
    await panel.getByRole('button', { name: /^(试配行囊|重新试配)$/ }).click();
    const result = panel.locator('.night-bag-result');
    await result.waitFor();
    const best = expected.rows.find(row => row.verdict.favorable);
    assert.ok((await result.innerText()).includes(best.verdict.label));
    const before = await read();
    assert.deepEqual(facts(before), facts(baseline), '试配只读，不扣体力不领奖不换装');
    assert.deepEqual(before.characterEquip, player.characterEquip);
    // 改阵后不能继续使用旧的试配结论。恢复原位后重新计算。
    const grid = page.locator('.formation-board');
    await grid.locator('[data-formation-slot="2"]').click();
    await grid.locator('[data-formation-slot="4"]').click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).formation.hero === 4, key);
    assert.equal(await panel.locator('.night-bag-result').count(), 0);
    await grid.locator('[data-formation-slot="4"]').click();
    await grid.locator('[data-formation-slot="2"]').click();
    await panel.getByRole('button', { name: /^(试配行囊|重新试配)$/ }).click();
    await result.waitFor();
    await page.clock.fastForward(60_000);
    assert.equal(await panel.locator('.night-bag-result').count(), 1, '自然体力同步不应丢掉试配结果');
    const afterClock = await read();
    assert.deepEqual(afterClock.characterEquip, before.characterEquip);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const equip = panel.getByRole('button', { name: /^确认穿戴给/ });
    const box = await equip.boundingBox();
    assert.ok(box && box.height >= 44, '确认穿戴按钮至少44像素');
    await equip.scrollIntoViewIfNeeded();
    await page.screenshot({ path: resolve(out, `bag-trial-${width}.png`), fullPage: true, animations: 'disabled' });
    await equip.click();
    await page.waitForFunction(({ key, target, itemId }) =>
      JSON.parse(localStorage.getItem(key)).characterEquip[target].weapon === itemId,
    { key, target: best.target, itemId: best.itemId });
    const equipped = await read();
    assert.equal(equipped.characterEquip[best.target].weapon, best.itemId);
    assert.deepEqual(facts(equipped), facts(afterClock), '手动确认穿戴不消耗或增发资源');
    assert.deepEqual(equipped.formation, before.formation, '试配不自动换位');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await enterPrep();
    const restored = await read();
    assert.equal(restored.characterEquip[best.target].weapon, best.itemId);
    assert.deepEqual(facts(restored), facts(equipped));
    await panel.getByRole('button', { name: '试配行囊' }).click();
    await result.waitFor();
    const recomputed = await read();
    assert.deepEqual(facts(recomputed), facts(restored), '重新试配不重复穿戴或结算');
    assert.deepEqual(recomputed.characterEquip, restored.characterEquip);
    const details = panel.locator('details');
    if (await details.count()) {
      await details.locator('summary').click();
      const current = g.trialBagEquipment(restored, source, index);
      const [first] = current.rows;
      assert.ok((await panel.innerText()).includes(`${first.verdict.label} · ${first.after.turns} 回合`));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    const actualTrial = g.trialBagEquipment(recomputed, source, index);
    await page.locator('.night-actions').getByRole('button', { name: /^开始战斗/ }).click();
    await page.getByRole('button', { name: '跳过', exact: true }).click();
    await page.locator('.night-result').waitFor();
    const settled = await read();
    assert.deepEqual(g.readBagTrialBattle(settled.battleSession.battle), actualTrial.before,
      '页面正式开战必须与该快照试配对照一致');
    assert.equal(settled.stamina, recomputed.stamina - g.staminaCostForDungeon(source));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.night-result').waitFor();
    assert.deepEqual(facts(await read()), facts(settled), '结算后刷新不可重复发奖或扣费');
    checks.push({ 宽度: width, 状态: '通过',
      内容: '当前困难敌阵只读试配、改阵失效与体力同步保留、44像素确认穿戴、穿戴与刷新恢复、正式开战一致、结算刷新不重复发奖' });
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
