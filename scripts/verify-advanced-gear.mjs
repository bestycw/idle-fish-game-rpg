import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';
import { advancedGearFeelReport } from '../packages/game-core/dist/tools/advancedGearFeel.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = process.env.VERIFY_NODE_MODULES
  ? createRequire(resolve(process.env.VERIFY_NODE_MODULES, 'package.json')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const output = resolve(root, process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-07-advanced-gear');
const key = 'moyu-xiuxian-save-v4', url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'mechanism-report.json'), JSON.stringify(advancedGearFeelReport(), null, 2));
const report = { 日期: '2026-12-07',
  说明: '独立模拟进阶存档。指定来源搜索种子取得展示装备，模拟开放地区和等级，不是自然开荒或掉率承诺。实战使用真实引擎，不强制胜利。截图为系统字体回退模式。',
  检查: [], 页面错误: [] };
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
let active;
const definitions = [
  ['gear_wall_hell', 'shield_link', 'hero'],
  ['gear_chaos_hell', 'clean_flow', 'huatuo'],
  ['gear_warden_rift', 'blood_tide', 'hero'],
];
function fixture() {
  const state = core.skipPrologueToMainline(core.createInitialPlayer(7));
  state.chapterCleared = 10;
  state.worldProgress = core.normalizeWorldProgress(undefined, state);
  for (const id of ['hero', 'xuchu', 'huatuo']) {
    state.roster[id] = { ...core.getProgress(state, id), owned: true, level: 30,
      breakthroughTier: 3, cultivationNodes: 5 };
  }
  state.formation = { hero: 2, xuchu: 3, huatuo: 8 };
  for (const [source, signature] of definitions) {
    const def = core.ADVANCED_SIGNATURE_GEAR.find(entry => entry.id === signature);
    let item;
    for (let seed = 0; seed < 2000; seed++) {
      const generated = core.generateSourceDrop(source, core.createRng(seed), { itemLevel: 20 });
      if (generated.effectAffixId === def.effectId) { item = generated; break; }
    }
    assert.ok(item, `没有找到展示样本${signature}`);
    state.inventory.push({ ...item, id: `advanced-ui-${signature}` });
  }
  return state;
}
function procFixture() {
  let state = fixture();
  for (const [signature, member] of [['blood_tide', 'hero'], ['shield_link', 'xuchu'], ['clean_flow', 'huatuo']]) {
    state = core.equipItem(state, `advanced-ui-${signature}`, member);
  }
  const battle = core.createBattle(core.buildPlayerParty(state), state.seed, 0);
  battle.maxTurns = 2;
  for (const unit of [...battle.player.units, ...battle.enemy.units]) {
    Object.assign(unit, { maxHp: 2000, hp: 2000, atk: 40, def: 0, res: 0, critRating: 0,
      masteryRating: 0, block: 0, dodge: 0, counter: 0, thorns: 0, shield: 0, statuses: [], qi: 100 });
    unit.skill = { ...core.getSkill('skill_hero_strike'), multiplier: .1, qiCost: 0, aiWeight: 1,
      targetPattern: 'single', applyStatus: [], effects: [], tags: [] };
  }
  const hero = battle.player.units.find(unit => unit.templateId === 'hero');
  const tank = battle.player.units.find(unit => unit.templateId === 'xuchu');
  const healer = battle.player.units.find(unit => unit.templateId === 'huatuo');
  hero.hp = 1000; hero.spd = 900; hero.qi = 90;
  hero.statuses = [{ statusId: 'bleed', remaining: 3, layers: 1, value: .03 }];
  tank.shield = 1; tank.spd = 1;
  healer.spd = 1000;
  healer.skill = { ...healer.skill, tags: ['heal'], effects: [{ kind: 'cleanse' }] };
  battle.enemy.units.forEach((unit, index) => { unit.slot = index ? 3 : 2; unit.spd = index ? 700 : 800; });
  battle.enemy.units[0].statuses = [{ statusId: 'bleed', remaining: 3, layers: 2, value: .03 }];
  const started = core.startBattleSession(state, battle, { id: 'advanced-proc-ui', source: 'dungeon',
    dungeonId: 'gear_break_wall', returnTo: 'trials' });
  assert.ok(started.ok);
  return started.state;
}
async function open(state, viewport) {
  let save;
  core.persistPlayer({ load: () => null, save: value => { save = value; }, clear: () => {} }, state);
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await context.route('https://fonts.googleapis.com/**', route => route.abort());
  await context.addInitScript(({ key, save }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  const page = await context.newPage();
  active = page;
  page.on('pageerror', error => report.页面错误.push(error.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  return { context, page };
}
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
const assets = state => ({ gold: state.gold, inventory: state.inventory, currencies: state.currencies,
  stamina: state.stamina, materials: state.materials, formation: state.formation, wins: state.wins,
  seed: state.seed, roster: state.roster, enhanceStones: state.enhanceStones,
  equipmentFragments: state.equipmentFragments, worldProgress: state.worldProgress });
async function click(page, name) {
  for (const button of await page.getByRole('button', { name, exact: typeof name === 'string' }).all()) {
    if (await button.isVisible()) { await button.click(); return; }
  }
  throw new Error(`找不到按钮：${name}`);
}
async function bounds(page, locator, touch = false) {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox(), view = page.viewportSize();
  assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= view.width + 1
    && box.y + box.height <= view.height + 1, JSON.stringify({ box, view }));
  if (touch) assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
}
async function picture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '页面横向溢出');
  await page.screenshot({ path: resolve(output, `${name}.png`), fullPage: true });
}
async function selectSource(page, id) {
  const state = await saved(page);
  const line = core.buildGearLineCatalog(state, core.resolveWorldPreset(state))
    .find(line => line.tiers.some(tier => tier.dungeonId === id));
  assert.ok(line);
  await page.getByRole('searchbox', { name: '搜索副本' }).fill(line.lineName);
  await page.locator('.stage-dungeon-row').filter({ hasText: line.lineName }).click();
  const tier = line.tiers.find(tier => tier.dungeonId === id).tier;
  await page.getByRole('tab', { name: core.GEAR_TIER_LABELS[tier], exact: true }).click();
}
try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 375, height: 812 },
    { width: 375, height: 667 }, { width: 812, height: 375 }]) {
    const { context, page } = await open(fixture(), viewport);
    const initial = await saved(page), tag = `${viewport.width}x${viewport.height}`;
    await click(page, '历练');
    for (const [source, signature] of definitions) {
      const def = core.ADVANCED_SIGNATURE_GEAR.find(entry => entry.id === signature);
      await selectSource(page, source);
      const tile = page.getByRole('button', { name: `检视来源装备${def.name}`, exact: true });
      assert.ok((await tile.innerText()).includes('高阶'));
      const chance = core.sourceSignatureDropProfile(source).find(entry => entry.id === signature).chance;
      assert.ok((await tile.innerText()).includes(`${chance * 100}%`));
      const contentBounds = await tile.evaluate(element => {
        const card = element.getBoundingClientRect();
        return [...element.querySelectorAll('.equipment-advanced-tag, .equip-signature-name')].map(child => {
          const box = child.getBoundingClientRect();
          return { text: child.textContent, inside: box.left >= card.left && box.right <= card.right
            && box.top >= card.top && box.bottom <= card.bottom };
        });
      });
      assert.ok(contentBounds.every(entry => entry.inside), JSON.stringify(contentBounds));
      await bounds(page, tile, true);
      await picture(page, `${signature}-catalog-${tag}`);
      await tile.click();
      const dialog = page.getByRole('dialog', { name: def.name, exact: true });
      const text = await dialog.innerText();
      assert.ok(text.includes('来源限定') && text.includes('每回合一次') && text.includes(`${chance * 100}%/件`));
      assert.ok(text.includes('通用重铸') && text.includes('不是无条件更强'));
      await bounds(page, dialog);
      await bounds(page, dialog.getByRole('button', { name: '关闭', exact: true }), true);
      await picture(page, `${signature}-source-${tag}`);
      await dialog.getByRole('button', { name: '关闭', exact: true }).click();
    }
    assert.deepEqual(assets(await saved(page)), assets(initial), '来源检视不改变资产');
    await click(page, '行囊');
    for (const [, signature, member] of definitions) {
      const def = core.ADVANCED_SIGNATURE_GEAR.find(entry => entry.id === signature);
      await click(page, new RegExp(def.name));
      const choice = page.getByRole('combobox', { name: '装备比较角色' });
      await choice.selectOption(member);
      const panel = page.locator('.equipment-fit-panel');
      assert.ok((await panel.innerText()).includes('新增高阶器纹'));
      await panel.locator('summary').click();
      assert.ok((await panel.innerText()).includes('来源限定'));
      await bounds(page, panel.locator('details > p').last());
      const surface = page.locator('.equip-popover-surface');
      await bounds(page, surface);
      await picture(page, `${signature}-fit-${tag}`);
      const wear = page.getByRole('button', { name: `装备给${core.getTemplate(member).name}`, exact: true });
      await bounds(page, wear, true);
      await wear.click();
      await page.waitForFunction(({ key, member, slot, itemId }) =>
        JSON.parse(localStorage.getItem(key)).characterEquip[member][slot] === itemId,
      { key, member, slot: def.slot, itemId: `advanced-ui-${signature}` });
      const notice = page.getByRole('button', { name: '关闭提示', exact: true });
      if (await notice.isVisible()) await notice.click();
      assert.deepEqual(assets(await saved(page)), assets(initial), '手动穿戴不消费或重掷');
    }
    report.检查.push(`${tag}：三来源真实每件概率、高阶条件、来源限定、四边/触控、比较与手动穿戴不消费`);
    await context.close();
  }
  const state = fixture();
  for (const [, signature, member] of definitions) {
    const next = core.equipItem(state, `advanced-ui-${signature}`, member);
    Object.assign(state, next);
  }
  const { context, page } = await open(state, { width: 375, height: 667 });
  await click(page, '历练');
  await selectSource(page, 'gear_wall_hell');
  await click(page, '准备挑战 →');
  const tools = await page.getByRole('region', { name: '当前队伍手段' }).innerText();
  assert.ok(tools.includes('流血引爆') && tools.includes('破盾接护') && tools.includes('净化后回气'));
  await picture(page, 'conditional-tools-375x667');
  await click(page, /^开始战斗/);
  await click(page, '跳过');
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const settled = await saved(page);
  assert.ok(['won', 'lost'].includes(settled.battleSession.battle.status));
  assert.ok(settled.battleSession.battle.player.units.find(unit => unit.templateId === 'hero').effectAffixIds.includes('fx_bleed_burst'));
  await picture(page, 'actual-result-375x667');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.game-stage-shell').waitFor();
  await page.locator('.result-stage').waitFor();
  assert.deepEqual(assets(await saved(page)), assets(settled));
  assert.deepEqual((await saved(page)).battleSession.battle.events, settled.battleSession.battle.events);
  report.检查.push(`模拟进阶档真实地狱开战、条件手段、实际${settled.battleSession.battle.status === 'won' ? '胜利' : '战败'}结算；刷新后资产和事件不重复`);
  await context.close();
  const victory = await open(state, { width: 375, height: 667 });
  await click(victory.page, '历练');
  await selectSource(victory.page, 'gear_break_wall');
  await click(victory.page, '准备挑战 →');
  await click(victory.page, /^开始战斗/);
  await click(victory.page, '跳过');
  await victory.page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const won = await saved(victory.page);
  assert.equal(won.battleSession.battle.status, 'won', '胜利发奖防重必须经过真实胜利');
  assert.ok(won.inventory.length > state.inventory.length);
  await victory.page.reload({ waitUntil: 'domcontentloaded' });
  await victory.page.locator('.result-stage').waitFor();
  assert.deepEqual(assets(await saved(victory.page)), assets(won));
  assert.deepEqual((await saved(victory.page)).battleSession.battle.events, won.battleSession.battle.events);
  await picture(victory.page, 'actual-victory-375x667');
  report.检查.push('模拟进阶档真实普通副本胜利、实际装备奖励；刷新后货币/材料/种子/经验/装备不重复');
  await victory.context.close();
  const procCase = await open(procFixture(), { width: 375, height: 667 });
  const resume = procCase.page.getByRole('button', { name: '继续战斗', exact: true });
  if (await resume.isVisible()) await resume.click();
  await click(procCase.page, '跳过');
  await procCase.page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).battleSession?.phase === 'settled', key);
  const procState = await saved(procCase.page);
  const events = procState.battleSession.battle.events.filter(event => event.code === 'equipment_proc');
  const summary = core.summarizeBattle(procState.battleSession.battle);
  for (const [effectId, member] of [['fx_bleed_burst', 'hero'], ['fx_shield_link', 'xuchu'], ['fx_cleanse_qi', 'huatuo']]) {
    const holder = procState.battleSession.battle.player.units.find(unit => unit.templateId === member);
    assert.ok(events.some(event => event.payload.effectId === effectId && event.payload.actorUid === holder.uid));
    assert.equal(summary.equipmentProcs.find(proc => proc.effectId === effectId).actorUid, holder.uid);
  }
  assert.equal(events.find(event => event.payload.effectId === 'fx_cleanse_qi').payload.amount, 4);
  if (await procCase.page.locator('.night-win button').count()) await procCase.page.locator('.night-win button').click();
  await procCase.page.locator('.battle-summary-panel > summary').click();
  const procText = await procCase.page.locator('[aria-label="装备实际触发"]').innerText();
  for (const [member, name] of [['hero', '血潮'], ['xuchu', '转护'], ['huatuo', '清流']]) {
    assert.ok(procText.includes(`${core.getTemplate(member).name} · ${name}`));
  }
  await procCase.page.locator('[aria-label="装备实际触发"]').scrollIntoViewIfNeeded();
  await picture(procCase.page, 'actual-conditional-procs-375x667');
  await procCase.page.reload({ waitUntil: 'domcontentloaded' });
  await procCase.page.locator('.result-stage').waitFor();
  assert.deepEqual((await saved(procCase.page)).battleSession.battle, procState.battleSession.battle);
  report.检查.push('明确标记的条件运行档：实际引擎触发三种高阶器纹、复盘归属与刷新保留频次；非自然开荒');
  await procCase.context.close();
  assert.equal(report.页面错误.length, 0);
  report.状态 = '通过';
} catch (error) {
  report.状态 = '失败'; report.错误 = error.stack;
  if (active && !active.isClosed()) await active.screenshot({ path: resolve(output, 'failed.png'), fullPage: true }).catch(() => {});
  throw error;
} finally {
  await writeFile(resolve(output, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify(report, null, 2));
