import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import * as core from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-17-simple');
await mkdir(out, {recursive:true});
const browser = await chromium.launch({channel:'chrome', headless:true});
const key = 'moyu-xiuxian-save-v4';
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const fresh = seed => ({...core.skipPrologueToMainline(core.createInitialPlayer(seed)), twin:{}});
const growth = regionalGrowthJourney(1004).entries[3];
const prepare = {...growth, twin:{learned:['regen'], binding:{kind:'person', id:'zhinu', trait:'regen'}},
  equipmentFragments:core.SIGNATURE_FORGE_COST, gathering:{since:Date.now(),hours:24}, materials:{[core.HERB_ID]:7}};

async function check(width, save, flow) {
  const page = await browser.newPage({viewport:{width,height:width > 600 ? 800 : 667}});
  const errors = [];
  page.setDefaultTimeout(5500);
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
  await page.addInitScript(({key,save}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(save));
  }, {key,save});
  const button = name => page.getByRole('button',{name,exact:typeof name === 'string'}).filter({visible:true}).first();
  const click = name => button(name).click();
  const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)),key);
  const shot = async name => {
    await page.screenshot({path:resolve(out,`${name}-${width}.png`),animations:'disabled'});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1 &&
      [...document.querySelectorAll('.battle-toolbar,.battle-batch-actions,.medic-choice,.forge-wear,.pill-step')].every(el => el.scrollWidth <= el.clientWidth+1)));
  };
  try {
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const result = await flow({page,button,click,read,shot});
    assert.deepEqual(errors,[]);
    return result;
  } catch (e) {
    console.log(width,await page.locator('body').innerText(),errors);
    throw e;
  } finally { await page.close(); }
}

const run = (width, fast) => check(width,fresh(2001), async ({page,button,click,read,shot}) => {
  await click('历练'); await click('副本');
  const begin = Date.now();
  await click(/^连刷 5 场/);
  if (fast) {
    await button(/跳过整批/).waitFor();
    await shot('battle');
    await click(/跳过整批/);
  } else for (let i=0;i<5;i++) await click('跳过');
  await button('再刷一把').waitFor();
  const state = await read();
  assert.equal(state.stamina,50);
  assert.equal(state.battleSession.huntBatch.wins,5);
  console.log(width,fast?'整批':'逐场','连刷到结算毫秒',Date.now()-begin);
  if (fast) {
    await page.reload({waitUntil:'domcontentloaded'});
    await button('再刷一把').waitFor();
    assert.deepEqual((await read()).inventory,state.inventory);
    const planned = core.equipHuntBatch(state);
    const cards = page.locator('.pass-loot-grid button');
    assert.equal(await cards.count(),state.battleSession.huntBatch.itemIds.length);
    assert.equal(await page.locator('.loot-up').count(),planned.changed);
    for (const action of [/本批配装/, /调整队伍再战/, '再刷一把', '连刷 5 场', '收下 · 返回副本']) {
      assert.ok(await button(action).evaluate(el => {
        const r = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
      }), `${action} 首屏应可直接点击`);
    }
    await shot('result');
    for (const [i,id] of state.battleSession.huntBatch.itemIds.entries()) {
      const wearer = Object.keys(state.formation).find(member => Object.values(planned.state.characterEquip[member] ?? {}).includes(id));
      if (!wearer) continue;
      await cards.nth(i).click();
      assert.equal(await page.getByRole('combobox',{name:'掉落比较角色'}).inputValue(),wearer);
      await click(/返回收获/);
      await page.locator('.loot-sheet').waitFor({state:'detached'});
    }
    await click(/^本批配装/);
    const equipped = await read();
    assert.deepEqual(equipped.characterEquip,planned.state.characterEquip);
    assert.deepEqual(equipped.inventory,state.inventory);
    assert.equal(equipped.stamina,state.stamina);
    assert.equal(await page.locator('.loot-up').count(),0);
    const gain = core.deployedPartyPower(equipped) - core.deployedPartyPower(state);
    assert.ok((await page.locator('.loot-equipped').innerText()).includes(`+${gain}`));
    await shot('equipped');
  }
  return {loot:state.inventory.map(({id,...item})=>item), gold:state.gold, materials:state.materials,
    currencies:state.currencies, roster:state.roster, seed:state.seed};
});
try {
  for (const width of [320,375,1280]) await check(width,core.createInitialPlayer(1),async ({page,button,click,read,shot}) => {
    await click(/^开打 · .*盾鸣廊/); await click('跳过');
    await button('再刷一把').waitFor();
    const before = await read();
    const cards = page.locator('.pass-loot-grid button');
    const sheet = page.getByRole('dialog',{name:'装备比较'});
    const [first,second] = [before.battleSession.settlement.equipment,...before.battleSession.settlement.bonusEquipment];
    assert.equal(await cards.count(),2);
    assert.equal(await page.locator('.stage-loot-compare,.battle-summary-panel').count(),0);
    assert.ok(await page.locator('.stage-result-scroll').evaluate(el => el.scrollHeight <= el.clientHeight+1));
    assert.match(await button(/^一键配装/).innerText(),/全队战力/);
    await shot('pair');
    await cards.first().click();
    await sheet.waitFor();
    assert.equal(await sheet.locator('h3').innerText(),core.equipmentDisplayName(first));
    await click('下一件');
    assert.equal(await sheet.locator('h3').innerText(),core.equipmentDisplayName(second));
    await sheet.getByRole('combobox').selectOption('huangzhong');
    await shot('compare');
    await sheet.locator('.loot-inspection > summary').click();
    assert.ok(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth+1));
    await click('☆ 收藏保护');
    await page.keyboard.press('Escape');
    await sheet.waitFor({state:'detached'});
    const after = await read();
    assert.equal(after.inventory.find(entry=>entry.id===second.id).favorite,true);
    assert.deepEqual(after.characterEquip,before.characterEquip);
    assert.equal(after.stamina,before.stamina);
    await click(/本场战报/);
    await page.locator('.battle-summary-panel > summary').click();
    assert.equal(await page.locator('.battle-summary-panel tbody tr').count(),before.battleSession.battle.player.units.length);
    await page.keyboard.press('Escape');
    await click(/^一键配装/);
    assert.ok(!Object.values((await read()).characterEquip).some(slots => Object.values(slots).includes(second.id)));
    console.log(width,'双掉落首屏、切件、换角色、收藏保护、战报通过');
  });
  await check(375,fresh(2001),async ({button,click,read,shot}) => {
    await click('历练'); await click('副本'); await click(/^单刷/); await click('跳过');
    await button(/^一键配装/).waitFor();
    await shot('single');
    const before = await read();
    await click(/^一键配装/);
    const equipped = await read();
    assert.ok(core.deployedPartyPower(equipped) > core.deployedPartyPower(before));
    assert.equal(equipped.stamina,90);
    assert.deepEqual(equipped.inventory,before.inventory);
    await click('再刷一把'); await click('跳过');
    await button('再刷一把').waitFor();
    const repeated = await read();
    assert.equal(repeated.stamina,80);
    assert.deepEqual(repeated.characterEquip,equipped.characterEquip);
  });
  const normal = await run(375,false);
  for (const width of [320,375,1280]) {
    assert.deepEqual(await run(width,true),normal);
    await check(width,prepare,async ({page,click,button,read,shot}) => {
      await click('工坊'); await click('定向锻造');
      await page.locator('.forge-source-tabs button').filter({hasText:'林蹊'}).click();
      await click(/林蹊·净疗/); await click(/^锻造 ·/);
      await click('装备给织女');
      await button('织女启用毒医').evaluate(el => el.scrollIntoView({block:'center'}));
      await shot('medic');
      const before = await read();
      assert.equal(before.equipmentFragments,0);
      assert.equal(before.characterEquip.zhinu.trinket1,before.inventory.at(-1).id);
      assert.equal(core.artOn(before,'zhinu'),'regen');
      if (width === 320) await click('保留再生');
      else {
        await click('织女启用毒医');
        assert.equal(core.artOn(await read(),'zhinu'),'poison');
        if (width === 375) await click('撤销');
      }
      await page.reload({waitUntil:'domcontentloaded'});
      await click('工坊'); await click('定向锻造');
      const after = await read();
      assert.equal(after.twin.medicSeen,true);
      assert.equal(core.artOn(after,'zhinu'),width === 1280?'poison':'regen');
      assert.equal(await page.locator('.medic-choice').count(),0);
      assert.equal(after.stamina,before.stamina);
      await click('炼丹'); await click(core.tItem(core.ADVANCED_PILL_ID,core.resolveWorldPreset(after)));
      await shot('alchemy');
      await click(/^炼服 1 份/);
      assert.equal((await read()).materials[core.HERB_ID],1);
    });
  }
  for (const stop of [true,false]) await check(375,fresh(2001),async ({page,button,click,read}) => {
    await click('历练'); await click('副本'); await click(/^连刷 5 场/); await click(/跳过整批/);
    await page.locator('.hunt-intermission').waitFor();
    if (stop) await click('停止连刷');
    await page.reload({waitUntil:'domcontentloaded'});
    await button(stop ? '再刷一把' : '继续连刷').waitFor();
    assert.equal((await read()).stamina,90);
    assert.equal((await read()).battleSession.repeatRemaining,stop?0:4);
  });
  await check(375,fresh(8980),async ({page,button,click,read}) => {
    await click('历练'); await click('副本'); await click(/镜界.*开启/);
    await page.reload({waitUntil:'domcontentloaded'});
    await click('历练'); await click('副本');
    assert.equal(await button(/镜界.*关闭/).getAttribute('aria-pressed'),'true');
    await click(/镜界连刷 5 场/); await click(/跳过整批/);
    await button('收下 · 返回副本').waitFor();
    const p = await read();
    assert.equal(p.battleSession.battle.status,'lost');
    assert.equal(p.battleSession.repeatRemaining,0);
    assert.equal(p.stamina,90);
  });
  console.log('掉落等价、战败停止、中断、刷新、锻造穿戴、毒医选择、高阶炼服通过');
} finally { await browser.close(); }
