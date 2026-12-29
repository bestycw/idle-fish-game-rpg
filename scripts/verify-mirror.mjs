import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import * as core from '../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../packages/game-core/dist/tools/regionalGrowthJourney.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES, 'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-17-mirror');
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const key = 'moyu-xiuxian-save-v4';
async function visit(width, save, flow) {
  const page = await browser.newPage({ viewport: { width, height: width > 600 ? 800 : 667 } });
  page.setDefaultTimeout(5500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.abort());
  await page.addInitScript(({key,save}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(save));
  }, { key, save });
  const button = name => page.getByRole('button', {name, exact:typeof name === 'string'}).filter({ visible:true }).first();
  const click = name => button(name).click();
  const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const shot = async name => {
    await page.screenshot({path:resolve(out, `${name}-${width}.png`), animations:'disabled'});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  };
  try {
    await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
    await click('历练');
    await click('副本');
    await flow({page,click,button,read,shot});
    assert.deepEqual(errors, []);
  } catch(e) {
    console.log(await page.locator('body').innerText(),errors);
    throw e;
  } finally { await page.close(); }
}
try {
  await visit(320,core.skipPrologueToMainline(core.createInitialPlayer(44)),async ({page,click,button,read,shot})=>{
    assert.equal(await button(/镜界.*开启/).count(),0);
    await click(/^连刷 5 场/);
    await click(/跳过整批/);
    await button(/首次领悟 · 再生、双生/).waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await button(/首次领悟 · 再生、双生/).waitFor();
    const save = await read();
    assert.equal(save.stamina,50);
    assert.equal(save.discovery.wins,5);
    const mark = save.inventory.map(core.wildAffix).find(Boolean);
    assert.ok(mark);
    await page.locator('.pass-loot-stats').getByText(mark.name).waitFor();
    await shot('wild-batch');
    console.log('320 五连多特性、异纹、重载通过');
  });
  for (const width of [375,320,1280]) {
    const initial = {...core.skipPrologueToMainline(core.createInitialPlayer(105)), twin:{}};
    await visit(width,initial,async ({page,click,button,read,shot}) => {
      await click(/镜界.*开启/);
      // 养敌、掉落与队伍位于同一个可滚动区域；验证滚动后按钮没有被固定操作栏遮挡。
      await page.locator('.night-crew button').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      assert.ok(await page.evaluate(() => {
        const main = document.querySelector('main');
        const crew = document.querySelector('.night-crew button').getBoundingClientRect();
        return getComputedStyle(main).backgroundColor === 'rgb(14, 32, 38)' &&
          getComputedStyle(main).paddingLeft === '0px' &&
          crew.top >= document.querySelector('.night-scroll').getBoundingClientRect().top &&
          crew.bottom <= document.querySelector('.night-actions').getBoundingClientRect().top &&
          document.elementFromPoint(crew.x+crew.width/2,crew.y+crew.height/2)?.closest('.night-crew button');
      }), '夜行图背景或出战栏未完整显示');
      await shot('entry');
      const batch = width !== 320;
      await click(batch ? /镜界连刷 5 场/ : /镜界 · 单刷/);
      for(let i=0;i<(batch ? 5 : 1);i++) await click('跳过');
      await button('再战镜界').waitFor();
      await shot('offers');
      const before = await read();
      assert.equal(before.twin.foldStone,'stored');
      await page.getByText('奇物入手 · 折叠空间石').waitFor();
      assert.equal(before.stamina,batch ? 50 : 90);
      const offer = before.battleSession.mirrorOffers[0];
      await page.reload({waitUntil:'domcontentloaded'});
      const toggle = page.locator('.mirror-loot > summary');
      await toggle.waitFor();
      assert.equal(await page.locator('.mirror-pair button').first().isVisible(),false);
      await toggle.click();
      assert.deepEqual((await read()).inventory,before.inventory);
      await shot('compare-mirror');
      await click(/用原件换镜像/);
      await page.getByText(/已换入/).first().waitFor();
      const after = await read();
      assert.equal(after.inventory.length,before.inventory.length);
      assert.ok(after.inventory.some(e => e.id === offer.alternative.id));
      assert.ok(!after.inventory.some(e => e.id === offer.originalId));
      await page.reload({waitUntil:'domcontentloaded'});
      await button('再战镜界').waitFor();
      assert.equal((await read()).battleSession.mirrorSwaps,1);
      await shot('swapped');
      await click('收下 · 返回副本');
      assert.equal(await button(/镜界.*关闭/).getAttribute('aria-pressed'), 'true');
      await click(/^布阵/);
      await click(/镜界.*关闭/);
      assert.equal((await read()).twin.mirrorPreferred, undefined);
      await page.locator('.twin-head').click();
      await click(/折阵 · 关/);
      await click('主角人物 · ＋');
      await click('主角人物赋予追击');
      assert.equal(await page.locator('[data-twin-assist]').getAttribute('data-formation-slot'),'8');
      await shot('link');
      await click(/开始战斗/);
      await click('跳过');
      await page.getByText(/本场 · 折阵.*黄忠合击/).waitFor();
      assert.equal((await read()).battleSession.battle.events.filter(e=>e.payload.source==='twin_assist').length,1);
      await shot('assist');
      console.log(width,'异变、刷新、替换通过');
    });
  }
  for (const [seed,trait,index] of [[7,'chain',1],[2001,'regen',2]]) {
    const n = trait === 'regen' ? 46 : 16;
    const save = {...regionalGrowthJourney(seed).entries[3], twin:undefined, discovery:{attempts:n,wins:n,met:true}};
    const name = core.VARIANTS[trait].name;
    await visit(375,save,async ({page,click,button,read,shot}) => {
      await page.locator('.night-route nav button').nth(index).click();
      await click(/^单刷/);
      await click('跳过');
      await page.getByText(`首次领悟 · ${name}`).waitFor();
      await click(/试一试/);
      await click('主角人物 · ＋');
      assert.equal(await page.locator('.art-picker button').count(),1);
      assert.equal(await button('主角人物赋予借影').count(),0);
      await shot(trait);
      await click(`主角人物赋予${name}`);
      await page.reload({waitUntil:'domcontentloaded'});
      await page.getByText(`首次领悟 · ${name}`).waitFor();
      assert.equal(core.artOn(await read(),'hero'),trait);
      console.log(name,'领悟、赋予、刷新通过');
    });
  }
} finally { await browser.close(); }
