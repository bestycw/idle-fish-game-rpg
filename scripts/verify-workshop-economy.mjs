import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { makePlayer } from './report-m2-integration.mjs';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve('docs/verification/workshop-economy'), key = 'moyu-xiuxian-save-v4';
await mkdir(out, { recursive: true });
const now = Date.now();
let fixture = makePlayer(17000, { hero: 2, huangzhong: 8, tieguaili: 5 }, 2);
fixture = { ...fixture, gold: 6000, equipmentFragments: 36, enhanceStones: 40, inventory: [], characterEquip: {},
  gathering: { since: now - 6 * g.GATHER_HOUR, hours: 24 }, materials: { [g.HERB_ID]: 30, [g.BREW_PILL_ID]: 1, [g.ADVANCED_PILL_ID]: 2 } };
function add(id, slot, setId, member, rarity = 'uncommon') {
  const generated = g.generateEquipment(g.createRng(id.length * 37), slot, { rarity, itemLevel: 1,
    setIdChance: setId ? 1 : 0, setIdWeights: setId ? [{ id: setId, weight: 1 }] : undefined });
  const item = { ...generated, id, name: id === 'wash-me' ? '试炼长剑' : generated.name };
  fixture = { ...fixture, inventory: [...fixture.inventory, item] };
  if (member) fixture = g.equipItem(fixture, item.id, member);
}
add('own-feet', 'feet', 'set_tiebi', 'hero');
add('own-head', 'head', 'set_pojun', 'hero');
add('own-chest', 'chest', 'set_pojun', 'hero');
add('bag-hands', 'hands', 'set_tiebi');
add('ally-offhand', 'offhand', 'set_tiebi', 'huangzhong');
add('wash-me', 'weapon', undefined, undefined, 'epic');
let save;
g.persistPlayer({ load: () => null, save: value => { save = value; }, clear() {} }, fixture);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const report = { 日期: '2026-12-20', 口径: '独立浏览器上下文中的实验存档，正式函数扣费与保存，不改用户存档。', 检查: [], 页面错误: [] };
try {
  for (const viewport of [{ width: 320, height: 667 }, { width: 375, height: 812 }, { width: 1280, height: 800 }, { width: 812, height: 375 }]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    await context.route(/^https:\/\/fonts\./, route => route.abort());
    await context.addInitScript(({ key, save }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save)); }, { key, save });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => report.页面错误.push(error.message));
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first().click();
    const shot = async name => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
      const overflow = await page.locator('.alchemy-bench,.equipment-forge-panel,.forge-set-plan,.reroll-choice,.mining-bench,.cleanup-sheet').evaluateAll(nodes =>
        nodes.filter(node => node.scrollWidth > node.clientWidth + 2).map(node => node.className));
      assert.deepEqual(overflow, []);
      await page.screenshot({ path: resolve(out, `${name}-${viewport.width}x${viewport.height}.png`), animations: 'disabled' });
    };
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
    await click('工坊');
    assert.equal(await page.locator('.stage-workbench').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(22, 45, 49)');
    await shot('enhance');

    // 路线选择只预约，当前收益仍用原路线。随后真实领取并切换。
    await page.locator('.gather-routes summary').click();
    const beforeRoute = await read();
    await click(/古战场拾荒/);
    const queued = await read();
    assert.equal(queued.gathering.pendingRoute, 'salvage');
    assert.deepEqual(queued.materials, beforeRoute.materials);
    await shot('routes');
    const quote = g.gatheringView(queued);
    await click('一键收取');
    const collected = await read();
    assert.equal(collected.gathering.route, 'salvage');
    assert.equal(collected.equipmentFragments - queued.equipmentFragments, quote.fragments);

    await page.locator('.gather-mining summary').click();
    const beforeMine = await read(), mineQuote = g.mineBatchPreview(beforeMine, 'mine_iron');
    await click(`采矿 ${mineQuote.count} 次 · ${mineQuote.cost}体力`);
    const afterMine = await read();
    assert.equal(beforeMine.stamina - afterMine.stamina, mineQuote.cost);
    assert.equal(afterMine.mineCountToday, 5);
    assert.equal(afterMine.seed, beforeMine.seed + 5);
    await shot('mining');
    await page.locator('.gather-mining summary').click();
    await page.locator('.gather-routes summary').click();

    await click('定向锻造');
    await click(/铁壁套装/);
    const headName = g.SLOT_NAMES.head;
    await page.locator('.forge-slot-grid').getByRole('button', { name: headName, exact: true }).click();
    assert.match(await page.locator('.forge-set-plan').innerText(), /主角.*1 → 2 件.*激活.*铁壁骨.*失去.*破军锋/s);
    assert.match(await page.locator('.forge-recipe-grid').innerText(), /本人穿戴 1 件/);
    const beforeForge = await read();
    await shot('forge-plan');
    await click('锻造 · 12碎片');
    const forged = await read();
    assert.equal(beforeForge.equipmentFragments - forged.equipmentFragments, 12);
    assert.deepEqual(forged.characterEquip, beforeForge.characterEquip, '制作后不自动穿戴');
    assert.equal(forged.inventory.length, beforeForge.inventory.length + 1);
    await page.locator('.forge-ready').scrollIntoViewIfNeeded();
    await shot('forge-result');

    await click('炼丹');
    assert.equal(await page.locator('.brew-reserve').getAttribute('open'), null);
    await page.getByRole('combobox', { name: '选择服用角色' }).selectOption('hero');
    const beforePill = await read(), pillPlan = g.pillStepPreview(beforePill, 'hero');
    await page.locator('.pill-step button').click();
    const afterPill = await read();
    assert.equal(afterPill.roster.hero.level, beforePill.roster.hero.level + 1);
    assert.equal(beforePill.materials[g.HERB_ID] - afterPill.materials[g.HERB_ID], pillPlan.cost);
    assert.equal(afterPill.materials[g.ADVANCED_PILL_ID], beforePill.materials[g.ADVANCED_PILL_ID]);
    assert.equal(afterPill.seed, beforePill.seed);
    await shot('alchemy');
    await page.locator('.brew-reserve summary').click();
    await shot('alchemy-reserve');

    await click('洗练与封存');
    await page.locator('.stage-workshop-items').getByRole('button', { name: /试炼长剑/ }).click();
    await click(/^洗练 \(/);
    const beforeWash = await read();
    await page.locator('.stage-workshop-selected').getByRole('button', { name: '洗', exact: true }).first().click();
    const afterWash = await read();
    assert.equal(afterWash.enhanceStones, beforeWash.enhanceStones - 1);
    assert.equal(afterWash.seed, beforeWash.seed + 1);
    assert.ok(afterWash.pendingReroll);
    await page.getByRole('region', { name: '选择洗练结果' }).scrollIntoViewIfNeeded();
    await shot('wash-choice');
    await page.reload({ waitUntil: 'networkidle' });
    await click('工坊');
    await click(/洗练与封存/);
    await page.getByRole('region', { name: '选择洗练结果' }).waitFor();
    await click('保留原词条');
    const kept = await read();
    assert.equal(kept.pendingReroll, undefined);
    assert.equal(kept.enhanceStones, afterWash.enhanceStones);
    assert.equal(kept.seed, afterWash.seed);
    const old = beforeWash.inventory.find(item => item.id === 'wash-me'), current = kept.inventory.find(item => item.id === 'wash-me');
    assert.deepEqual(current.affixes, old.affixes);
    assert.equal(current.rerollAffixIndex, 0);
    await page.locator('.stage-workshop-items').getByRole('button', { name: /试炼长剑/ }).click();
    await click(/^封存 \(/);
    await click('封此行');
    const beforeSeal = await read();
    await click('确认销毁并封存');
    const sealed = await read();
    assert.equal(beforeSeal.gold - sealed.gold, g.SEAL_GOLD_COST);
    assert.equal(beforeSeal.enhanceStones - sealed.enhanceStones, g.SEAL_STONE_COST);
    assert.ok(!sealed.inventory.some(item => item.id === 'wash-me'));
    assert.ok(sealed.sealStamp);
    await shot('seal-stamp');
    await click('定向锻造');
    await click('批量整理');
    await page.getByRole('dialog').waitFor();
    await shot('cleanup');
    await click('取消');
    report.检查.push({ 宽度: viewport.width, 高度: viewport.height, 状态: '通过', 内容: '四分类深色、预约采集、实际批次采矿、本人套装收益损失、锻造不自动穿戴、按需炼服、默认收起、洗练付费与跨刷新保留、封存实际扣费毁件、弹窗无溢出' });
    await context.close();
  }
  assert.deepEqual(report.页面错误, []);
  report.状态 = '通过';
} catch (error) { report.状态 = '失败'; report.错误 = String(error.stack); throw error; }
finally { await writeFile(resolve(out, 'browser-report.json'), JSON.stringify(report, null, 2) + '\n'); await browser.close(); }
console.log(JSON.stringify(report, null, 2));
