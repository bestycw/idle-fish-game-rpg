import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as core from '../packages/game-core/dist/index.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const key = 'moyu-xiuxian-save-v4';
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const out = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-14-scavenge');
await mkdir(out, {recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true});
const errors = [];
try {
  for (const [width,height] of [[375,667],[1280,800]]) {
    const page = await browser.newPage({viewport:{width,height}});
    page.setDefaultTimeout(8000);
    page.on('pageerror', err => errors.push(err.message));
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
    await page.addInitScript(({key, save}) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
    }, {key,save:core.createInitialPlayer(2001)});
    const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    const button = name => page.getByRole('button',{name,exact:typeof name === 'string'}).filter({visible:true}).first();
    const click = name => button(name).click();
    const shot = async (name, action) => {
      await button(action).waitFor();
      await page.screenshot({path:resolve(out,`${name}-${width}.png`),animations:'disabled'});
      assert.ok(await button(action).evaluate(el => {
        const r = el.getBoundingClientRect();
        return document.documentElement.scrollWidth <= innerWidth + 1 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }), `${name}: ${action} 未在首屏可点`);
    };
    const reload = () => page.reload({waitUntil:'domcontentloaded'});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await click(/^开打 · .*盾鸣廊/);
    await click('跳过');
    await click('连刷 5 场');
    for (let i=0;i<5;i++) await click('跳过');
    await click('连刷 4 场');
    for (let i=0;i<4;i++) await click('跳过');
    await shot('transition','拾遗 · 0体力');
    const paid = await read();
    assert.equal(paid.stamina,0);
    assert.equal(paid.wins,10);
    assert.equal(paid.battleSession.huntBatch.wins,4);
    assert.equal(paid.battleSession.repeatRemaining,0);
    assert.equal(paid.battleSession.staminaSpent,10);
    await click('返回冒险');
    await shot('home','拾遗 · 0体力');
    await click('拾遗 · 0体力');
    await click('跳过');
    await shot('empty','拾遗 5 场');
    assert.match(await page.locator('.stage-empty').innerText(), /未掉落装备/);
    assert.equal((await read()).scavengeMisses,1);
    await click('调整队伍再战 ›');
    await click('开始拾遗 · 0体力');
    await click('跳过');
    await button('拾遗 5 场').waitFor();
    assert.equal((await read()).scavengeMisses,2);
    await click('拾遗 5 场');
    await click('跳过');
    await page.locator('.hunt-intermission').waitFor();
    await reload();
    await button('继续连刷').waitFor();
    const paused = await read();
    assert.equal(paused.scavengeMisses,3);
    assert.equal(paused.battleSession.repeatRemaining,4);
    await click('继续连刷');
    for (let i=0;i<4;i++) await click('跳过');
    await shot('batch','拾遗 · 0体力');
    const done = await read();
    const batch = done.battleSession.huntBatch;
    assert.equal(done.wins,17);
    assert.equal(batch.wins,5);
    assert.ok(batch.itemIds.length >= 1);
    const drops = done.inventory.slice(paid.inventory.length);
    assert.deepEqual(batch.itemIds,drops.map(item=>item.id));
    assert.ok(drops.every(item => item.scavenged));
    for (const field of ['gold','stamina','recruitChallengeProgress','currencies','materials','roster','enhanceStones','realityGrowth']) {
      assert.deepEqual(done[field],paid[field],field);
    }
    await reload();
    await button('拾遗 5 场').waitFor();
    assert.deepEqual((await read()).inventory, done.inventory);
    await page.locator('.pass-loot-grid button').first().click();
    const planned = core.equipHuntBatch(done).state.characterEquip;
    const wearer = Object.keys(done.formation).find(id => planned[id]?.[drops[0].slot] === drops[0].id);
    const target = page.getByRole('combobox', {name:'掉落比较角色'});
    assert.equal(await target.inputValue(),wearer ?? 'hero');
    await target.selectOption('hero');
    await click('装备给主角');
    await click(/返回收获/);
    assert.equal((await read()).characterEquip.hero[drops[0].slot],drops[0].id);
    await click('返回冒险');
    await click('换副本 ›');
    await button(/拾遗布阵/).waitFor();
    assert.equal(await page.locator('.stage-dungeon-detail .loot-preview-resources:visible').count(),0);
    await click(/拾遗布阵/);
    await shot('prep','开始拾遗 · 0体力');
    console.log({width, wins:done.wins, gold:done.gold, tickets:done.currencies.ticket, progress:done.recruitChallengeProgress, drops:drops.map(item=>item.name)});
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
