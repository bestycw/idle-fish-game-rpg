import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { journey } from './report-m2-journey.mjs';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve('docs/verification/rule-choice');
await mkdir(out, { recursive: true });
const natural = JSON.parse(await readFile(process.env.VERIFY_CHOICE_REPORT ?? '/tmp/moyu-rule-choice-report.json', 'utf8'));
const key = 'moyu-xiuxian-save-v4';
const errors = [], checks = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const entry = natural.样本.低面板有收益 ?? natural.样本.同格换装有收益 ?? natural.样本.换装反例;
  assert.ok(entry, '自然样本必须至少有一份可复现对照');
  let fixture;
  journey(entry.seed, entry.run, (p, run) => { if (run === entry.run) fixture = p; });
  assert.ok(fixture?.battleSession?.phase === 'settled');
  // 装备实例ID含进程内序号，跨次运行按掉落当场的记录顺序定位。
  const shot = fixture.battleSession.ruleTrials[entry.ruleIndex ?? 0];
  const item = fixture.inventory.find(item => item.id === shot.itemId);
  assert.ok(item);
  for (const width of [320, 375, 1280]) {
    let save;
    g.persistPlayer({ load: () => null, save: p => { save = p; }, clear: () => {} }, fixture);
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
    await context.route(/^https:\/\/fonts\./, route => route.abort());
    await context.addInitScript(({ key, save }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, { key, save });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(10000);
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const resources = p => ({ stamina: p.stamina, gold: p.gold, currencies: p.currencies, wins: p.wins,
      inventory: p.inventory, huntSeeds: p.huntSeeds, materials: p.materials, equipmentFragments: p.equipmentFragments });
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
    await page.locator('.pass-loot-grid button').filter({ hasText: g.arrowName(item.arrowVariant) }).first().click();
    const dialog = page.getByRole('dialog', { name: '装备比较' });
    const before = await read();
    await dialog.getByRole('button', { name: /试穿上阵伙伴/ }).click();
    const result = dialog.locator('.rule-trial-result');
    await result.waitFor();
    const rows = g.listRuleItemTrials(before, item.id);
    const selected = await dialog.getByLabel('掉落比较角色').inputValue();
    const row = rows.find(row => row.target === selected);
    assert.ok(row);
    const move = !row.verdict.favorable && row.moveVerdict?.favorable &&
      g.compareRuleTrial(row.trial.before, row.trial.move).favorable ? row.trial.move : undefined;
    const verdict = move ? row.moveVerdict : row.verdict;
    assert.ok((await result.innerText()).includes(verdict.label));
    const after = await read();
    assert.deepEqual(resources(after), resources(before));
    assert.deepEqual(after.characterEquip, before.characterEquip);
    assert.deepEqual(after.formation, before.formation);
    await dialog.locator('.rule-trial-details > summary').click();
    const recipients = dialog.locator('.rule-trial-recipients button');
    assert.equal(await recipients.count(), rows.length);
    for (let index = 0; index < rows.length; index++) {
      await recipients.nth(index).click();
      const alternative = rows[index];
      const decision = !alternative.verdict.favorable && alternative.moveVerdict?.favorable &&
        g.compareRuleTrial(alternative.trial.before, alternative.trial.move).favorable
        ? alternative.moveVerdict : alternative.verdict;
      assert.ok((await result.innerText()).includes(decision.label));
    }
    await recipients.nth(rows.indexOf(row)).click();
    await dialog.locator('.rule-trial-details > summary').click();
    await result.scrollIntoViewIfNeeded();
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), '弹窗不得横向溢出');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const start = dialog.getByRole('button', { name: /重新试穿/ });
    const box = await start.boundingBox();
    assert.ok(box && box.height >= 44, '试穿按钮触控高度至少44像素');
    await page.screenshot({ path: resolve(out, `trial-${width}.png`), animations: 'disabled' });
    const canApplyMove = move && fixture.formation[selected] === move.from &&
      !Object.values(fixture.formation).includes(move.slot);
    if (canApplyMove) await dialog.getByRole('button', { name: new RegExp(`装备并换到 ${move.slot} 号位`) }).click();
    else await dialog.getByRole('button', { name: new RegExp(`^装备给${g.getTemplate(selected).name}$`) }).click();
    await page.waitForFunction(({ key, id, selected }) =>
      JSON.parse(localStorage.getItem(key)).characterEquip[selected].weapon === id,
    { key, id: item.id, selected });
    const equipped = await read();
    assert.deepEqual(resources(equipped), resources(before), '手动装备不消耗或增发资源');
    if (canApplyMove) assert.equal(equipped.formation[selected], move.slot);
    else assert.deepEqual(equipped.formation, before.formation);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('.night-result').waitFor();
    const restored = await read();
    assert.equal(restored.characterEquip[selected].weapon, item.id);
    assert.deepEqual(restored.formation, equipped.formation);
    assert.deepEqual(resources(restored), resources(equipped));
    checks.push({ 宽度: width, 自然种子: entry.seed, 猎装场次: entry.run, 角色: selected,
      试穿结论: verdict.label, 检查: '伙伴切换、原阵只读、触控尺寸、无横向溢出、手动装备与刷新恢复' });
    await context.close();
  }
  for (const label of ['同格换装有收益', '换装反例']) {
    const sample = natural.样本[label];
    assert.ok(sample);
    let state;
    journey(sample.seed, sample.run, (p, run) => { if (run === sample.run) state = p; });
    const shot = state.battleSession.ruleTrials[sample.ruleIndex ?? 0];
    const gear = state.inventory.find(item => item.id === shot.itemId);
    const row = g.listRuleItemTrials(state, gear.id).find(row => row.target === sample.target);
    assert.ok(row);
    const context = await browser.newContext({ viewport: { width: 375, height: 800 }, reducedMotion: 'reduce' });
    await context.route(/^https:\/\/fonts\./, route => route.abort());
    await context.addInitScript(({ key, state }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state));
    }, { key, state });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded' });
    await page.locator('.pass-loot-grid button').filter({ hasText: g.arrowName(gear.arrowVariant) }).first().click();
    const dialog = page.getByRole('dialog', { name: '装备比较' });
    await dialog.getByRole('button', { name: /试穿上阵伙伴/ }).click();
    await dialog.locator('.rule-trial-details > summary').click();
    await dialog.locator('.rule-trial-recipients button').filter({ hasText: g.getTemplate(sample.target).name }).click();
    await dialog.locator('.rule-trial-details > summary').click();
    const result = dialog.locator('.rule-trial-result');
    if (label === '同格换装有收益') {
      assert.ok(row.moveVerdict.favorable && g.compareRuleTrial(row.trial.before, row.trial.move).favorable);
      assert.match(await result.innerText(), /对比同格原装与新装/);
      await dialog.getByRole('button', { name: new RegExp(`装备并换到 ${row.trial.move.slot} 号位`) }).click();
      await page.waitForFunction(({ key, id, target, slot }) => {
        const p = JSON.parse(localStorage.getItem(key));
        return p.characterEquip[target].weapon === id && p.formation[target] === slot;
      }, { key, id: gear.id, target: sample.target, slot: row.trial.move.slot });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.night-result').waitFor();
      const restored = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
      assert.equal(restored.formation[sample.target], row.trial.move.slot);
      assert.equal(restored.stamina, state.stamina);
    } else {
      assert.equal(row.verdict.kind, 'slower');
      assert.ok(!g.compareRuleTrial(row.trial.before, row.trial.move).favorable,
        '反例的换位虽然优于同格原装，仍没有优于原阵');
      assert.match(await result.innerText(), /多用 1 回合获胜/);
      assert.match(await result.innerText(), /可保留原装/);
      assert.equal(await dialog.locator('.arrow-apply').count(), 0, '不能推荐没有改善原阵的换位');
      await result.scrollIntoViewIfNeeded();
      await page.screenshot({ path: resolve(out, 'counterexample-375.png'), animations: 'disabled' });
    }
    checks.push({ 宽度: 375, 自然种子: sample.seed, 猎装场次: sample.run,
      角色: sample.target, 检查: label === '同格换装有收益' ? '同格原装对照、手动装备并换位、刷新保留' : '变慢反例不推荐、换位本身无净收益时不推荐' });
    await context.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await writeFile(resolve(out, 'browser-report.json'), JSON.stringify({
    状态: checks.length === 5 && !errors.length ? '通过' : '未通过', 检查: checks, 页面错误: errors,
  }, null, 2) + '\n');
  await writeFile(resolve(out, 'natural-choice-report.json'), JSON.stringify(natural, null, 2) + '\n');
  await browser.close();
}
console.log(JSON.stringify({ 检查: checks, 页面错误: errors }, null, 2));
