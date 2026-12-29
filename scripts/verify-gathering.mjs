import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import * as core from '../packages/game-core/dist/index.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const url = process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/';
const out = resolve('docs/verification/2026-12-15-gathering');
await mkdir(out, { recursive: true });
const key = 'moyu-xiuxian-save-v4';
const browser = await chromium.launch({channel:'chrome', headless:true});
const errors = [];
try {
  for (const [width, height] of [[375,667],[1280,800]]) {
    const page = await browser.newPage({viewport:{width,height}});
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
    page.setDefaultTimeout(6500);
    const player = core.skipPrologueToMainline(core.createInitialPlayer(37));
    player.roster.hero = {...player.roster.hero, level:9, cultivationNodes:8};
    player.roster.zhangfei = {...player.roster.zhangfei, owned:true};
    player.currencies.xiuwei = 400;
    let initial;
    core.persistPlayer({save: value => { initial = value; }}, player);
    const start = Date.now();
    await page.clock.setFixedTime(start);
    await page.addInitScript(({key, initial}) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(initial));
    }, {key, initial});
    const saved = () => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key);
    const btn = name => page.getByRole('button',{name,exact:typeof name === 'string'}).filter({visible:true}).first();
    const click = name => btn(name).click();
    const check = async (label, name) => {
      const button = btn(name);
      await button.waitFor();
      await page.screenshot({path:resolve(out,`${label}-${width}.png`), animations:'disabled'});
      const bounds = await button.evaluate(el => {
        const r = el.getBoundingClientRect();
        const over = [...document.querySelectorAll('.gather-strip,.gather-goods,.alchemy-bench,.stage-subnav,.batch-training')]
          .filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className);
        const top = document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        const main = document.querySelector('main.game-stage-main');
        return {over, hit:el.contains(top), y:Math.round(r.y), top:top?.className, scroll:main.scrollTop, start:main.getBoundingClientRect().top};
      });
      console.log(width, label, bounds);
      assert.ok(bounds.hit);
      assert.deepEqual(bounds.over, []);
    };
    const revisit = async hours => {
      await page.clock.setFixedTime(start + hours * core.GATHER_HOUR);
      await page.reload({waitUntil:'domcontentloaded'});
      await click('工坊');
    };
    await page.goto(url,{waitUntil:'domcontentloaded'});
    await click('工坊');
    await check('start','开启采集');
    await click('开启采集');
    await btn('采集中').waitFor();
    assert.equal((await saved()).gathering.hours, 0);
    await revisit(12);
    await click('炼丹');
    await check('harvest','一键收取');
    const before = await saved();
    assert.equal(before.gathering.hours, 0);
    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k,v) {
        if (k === key && JSON.parse(v).gathering?.hours === 12) {
          Storage.prototype.setItem = original;
          throw new DOMException('模拟保存失败','QuotaExceededError');
        }
        return original.call(this,k,v);
      };
    },key);
    await click('一键收取');
    await btn('重试保存并恢复').waitFor();
    assert.deepEqual(await saved(),before);
    await click('重试保存并恢复');
    await click('工坊');
    await btn('采集中').waitFor();
    const once = await saved();
    assert.equal(once.gathering.hours,12);
    assert.equal(once.materials[core.HERB_ID],12);
    assert.equal(once.enhanceStones,3);
    assert.equal(once.equipmentFragments,2);
    await revisit(24);
    await click('一键收取');
    await click('炼丹');
    await click('历练丹');
    await check('recipe',/^全部制作 4 份/);
    const after = await saved();
    assert.equal(after.materials[core.HERB_ID],27);
    assert.equal(after.enhanceStones,6);
    assert.equal(after.equipmentFragments,4);
    for (const field of ['inventory','roster','formation','seed','currencies','gold','stamina','mineCountToday']) assert.deepEqual(after[field],before[field],field);
    await click(/^全部制作 4 份/);
    await page.getByLabel('选择服用角色').selectOption('zhangfei');
    await click('使用 1 份 · 经验 +80');
    const used = await saved();
    assert.equal(used.materials[core.ADVANCED_PILL_ID],3);
    assert.equal(used.roster.zhangfei.level,2);
    const batch = core.recruitTrainingBatch(used,'zhangfei');
    await click('伙伴');
    await click('查看张飞详情');
    await check('train',/^连训 ·/);
    await click(/^连训 ·/);
    await revisit(24);
    await btn('采集中').waitFor();
    const trained = await saved();
    assert.equal(trained.roster.zhangfei.level,8);
    assert.equal(trained.currencies.xiuwei,400 - batch.cost);
    assert.equal(trained.gathering.hours,24);
    assert.deepEqual(trained.materials, used.materials);
    console.log(width,'训练次数与修为',batch.steps,batch.cost,'剩余材料',trained.materials);
    await page.close();
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
