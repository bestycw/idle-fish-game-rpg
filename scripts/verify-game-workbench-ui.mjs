import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as g from '../packages/game-core/dist/index.js';
import { makePlayer } from './report-m2-integration.mjs';

const require = createRequire(process.env.VERIFY_NODE_MODULES
  ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve('docs/verification/game-workbench-ui');
const key = 'moyu-xiuxian-save-v4';
await mkdir(out, { recursive: true });
let fixture = { ...makePlayer(17000, { hero: 2, huangzhong: 8, tieguaili: 5 }, 2),
  gold: 6000, enhanceStones: 40, equipmentFragments: 48,
  materials: { [g.HERB_ID]: 40, [g.SPIRIT_ORE_ID]: 1, [g.BREW_PILL_ID]: 2 } };
const inspectItem = { ...g.generateEquipment(g.createRng(735), 'weapon', { rarity: 'epic', itemLevel: 1 }),
  id: 'ui-inspect-weapon', name: '留影试炼长剑', effectAffixId: 'fx_bleed_burst' };
const idleItem = { ...g.generateEquipment(g.createRng(739), 'weapon', { rarity: 'uncommon', itemLevel: 1 }),
  id: 'ui-spirit-weapon', name: '旧日法器' };
const rarityItems = ['common', 'uncommon', 'rare', 'epic', 'legendary'].map((rarity, index) => ({
  ...g.generateEquipment(g.createRng(800 + index), 'hands', { rarity, itemLevel: 1 }),
  id: `ui-rarity-${rarity}`, name: `品级检视${index + 1}`,
}));
fixture = { ...fixture, inventory: [...fixture.inventory, inspectItem, idleItem, ...rarityItems] };
let save;
g.persistPlayer({ load: () => null, save: value => { save = value; }, clear() {} }, fixture);
const report = { 口径: '独立实验存档，运行正式加工与穿戴函数，不读取或修改用户存档。', 检查: [], 页面错误: [] };
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const viewport of [{ width: 320, height: 667 }, { width: 375, height: 812 },
    { width: 1280, height: 800 }, { width: 812, height: 375 }]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
    await context.route(/^https:\/\/fonts\./, route => route.abort());
    await context.addInitScript(({ key, save }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, { key, save });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => report.页面错误.push(error.message));
    const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).filter({ visible: true }).first().click();
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const shot = async name => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
      const overflow = await page.locator('.forge-outcome,.forge-catalog,.alchemy-formula,.weapon-spirit-bench,.equip-popover-surface')
        .evaluateAll(nodes => nodes.filter(node => node.scrollWidth > node.clientWidth + 2).map(node => node.className));
      assert.deepEqual(overflow, []);
      await page.waitForFunction(() => [...document.querySelectorAll('.equip-popover-surface')].every(node => {
        const r = node.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight + 1 && r.left >= 0 && r.right <= innerWidth + 1 && r.width <= 353;
      }));
      await page.screenshot({ path: resolve(out, `${name}-${viewport.width}x${viewport.height}.png`), animations: 'disabled' });
      const bounds = await page.locator('.equip-popover-surface').evaluateAll(nodes =>
        nodes.map(node => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: innerHeight, viewportWidth: innerWidth }; }));
      assert.ok(bounds.every(r => r.top >= 0 && r.bottom <= r.height + 1 && r.left >= 0 &&
        r.right <= r.viewportWidth + 1 && r.width <= 353), `装备详情超出预期尺寸 ${JSON.stringify(bounds)}`);
      if (name === 'inspect' && viewport.height < 500) {
        assert.ok(await page.locator('.equip-popover-scroll').evaluate(node => node.clientHeight >= innerHeight * .65),
          '横屏检视应充分利用可用高度');
      }
    };
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'networkidle' });
    await click('工坊');
    await shot('enhance');
    await click('定向锻造');
    await shot('forge');
    const before = await read();
    await page.locator('.equipment-forge-actions button').click();
    const forged = await read();
    assert.equal(before.equipmentFragments - forged.equipmentFragments, g.SIGNATURE_FORGE_COST);
    assert.deepEqual(forged.characterEquip, before.characterEquip, '锻造不可自动换装');
    await page.locator('.forge-ready').scrollIntoViewIfNeeded();
    await shot('forge-result');
    await page.getByLabel('选择化形武器').selectOption(idleItem.id);
    await page.getByLabel('选择剑灵绑定伙伴').selectOption('hero');
    await click('化形 · 留影矿×1');
    assert.equal((await read()).weaponSpirit.itemId, idleItem.id);
    const oreAfterForge = (await read()).materials[g.SPIRIT_ORE_ID];
    await page.getByLabel('更换剑灵绑定伙伴').selectOption('huangzhong');
    await click('更换绑定');
    assert.equal((await read()).weaponSpirit.ownerId, 'huangzhong');
    assert.equal((await read()).materials[g.SPIRIT_ORE_ID], oreAfterForge, '改绑不可再次消耗留影矿');
    await page.locator('.weapon-spirit-bench').scrollIntoViewIfNeeded();
    await shot('spirit');
    await click('炼丹');
    // 切换后仅在测试中把主区域滚回顶部，以检查首屏构图。
    await page.locator('.game-stage-main').evaluate(node => { node.scrollTop = 0; });
    await shot('alchemy');
    const beforeBait = await read();
    await click(`炼制镜饵 · 灵草×${g.MIRROR_BAIT_HERB_COST}`);
    const baited = await read();
    assert.equal(beforeBait.materials[g.HERB_ID] - baited.materials[g.HERB_ID], g.MIRROR_BAIT_HERB_COST);
    assert.equal(baited.mirrorBait.itemId, idleItem.id);
    assert.ok(await page.getByRole('button', { name: '镜饵已准备', exact: true }).isDisabled());
    await click('行囊');
    await page.getByRole('button', { name: /留影试炼长剑/ }).first().click();
    const popover = page.locator('.equip-popover-surface');
    await popover.waitFor();
    assert.ok(await popover.getByRole('heading', { name: '基础属性', exact: true }).count());
    assert.equal(await popover.getByRole('heading', { name: '器纹', exact: true }).count(), 1);
    assert.match(await popover.locator('.equip-inspect-feature').innerText(), /血潮/);
    assert.equal(await popover.locator('.inventory-item-differences').getAttribute('open'), null);
    assert.equal(await popover.evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(16, 38, 43)');
    await shot('inspect');
    await popover.getByLabel('装备比较角色').selectOption('hero');
    await popover.locator('.inventory-item-differences summary').click();
    await shot('compare');
    await click('装备给主角');
    assert.equal((await read()).characterEquip.hero.weapon, inspectItem.id);
    assert.equal(await popover.count(), 0);
    await page.getByRole('button', { name: /旧日法器/ }).first().click();
    await click('关闭装备详情');
    assert.equal(await popover.count(), 0);
    for (const item of rarityItems) {
      await page.getByRole('button', { name: new RegExp(item.name) }).first().click();
      await popover.waitFor();
      assert.equal(await popover.locator('.equip-tooltip-body').getAttribute('data-rarity'), item.rarity);
      await shot(`rarity-${item.rarity}`);
      await click('关闭装备详情');
    }
    report.检查.push({ ...viewport, 状态: '通过',
      内容: '锻造扣费不自动穿戴、成品预览、影铸绑定与免费改绑、镜饵成本、装备分层、折叠差值、比较穿戴和关闭、五档品级、无横向溢出' });
    await context.close();
  }
  assert.deepEqual(report.页面错误, []);
  report.状态 = '通过';
} catch (error) {
  report.状态 = '失败'; report.错误 = String(error.stack); throw error;
} finally {
  await writeFile(resolve(out, 'browser-report.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
