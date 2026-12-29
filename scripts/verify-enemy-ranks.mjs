import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
import * as g from '../packages/game-core/dist/index.js';

const require = createRequire(process.env.VERIFY_NODE_MODULES ? resolve(process.env.VERIFY_NODE_MODULES,'package.json') : import.meta.url);
const { chromium } = require('playwright');
const out = resolve('docs/verification/mixed-hunt');
await mkdir(out,{recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true});
const key = 'moyu-xiuxian-save-v4';
function lostLane() {
  const id = 'gear_arrow_lane';
  let p = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  Object.assign(p,{seed:54,huntSeeds:g.huntSeeds(54),chapterCleared:4,twin:{learned:['regen']},formation:{hero:2,huangzhong:8}});
  for (const k of Object.keys(p.formation)) p.roster[k].level=5;
  p=g.setArt(g.setArt(g.setArt(p,'hero','borrow'),'kit_hero_chest','guard'),'kit_hero_weapon','raise');
  for (let i=0;i<8;i++) {
    if (i===1) p=g.placeUnit(p,'huangzhong',7);
    const b = g.createBattle(g.buildPlayerParty(p),p.seed+p.wins,0,{
      mixed:g.mixedHunt(p,id),pressure:g.gearDungeonBattlePressure(id),rollEncounterModifiers:true,
    });
    const started = g.startBattleSession(p,b,{id:`lane-${i}`,source:'dungeon',dungeonId:id,returnTo:'trials'});
    assert.ok(started.ok,started.message);
    const s=started.state.battleSession;
    p=g.settleBattleSession(started.state,g.runAutoBattle(s.battle,s.seed),s.id).state;
  }
  assert.equal(p.wins,6);
  assert.equal(p.battleSession.battle.status,'lost');
  return p;
}
try {
  for (const [width,route] of [[320,'link'],[320,'retry'],[375,'retry'],[1280,'retry'],[320,'empty'],[320,'wall'],[375,'lane'],[375,'oil'],[1280,'wall']]) {
    const page = await browser.newPage({viewport:{width,height:720}});
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https:\/\/fonts\./,route=>route.abort());
    const recovery = route==='retry' || route==='empty';
    const p = recovery ? lostLane() : g.skipPrologueToMainline(g.createInitialPlayer(route==='lane'?2001:route==='link'?73:54));
    if (route==='empty') p.stamina=0;
    if(route==='lane') {
      p.chapterCleared=4; p.seed=201; p.huntSeeds=g.huntSeeds(201);
      for (const key of Object.keys(p.formation)) p.roster[key].level=5;
      p.inventory.find(i=>i.id==='kit_hero_chest').effectAffixId='fx_start_shield';
    }
    if (!recovery) p.encounterIndex = 2;
    await page.addInitScript(({key,p})=>{
      if(!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(p));
    },{key,p});
    const click = name => page.getByRole('button',{name,exact:typeof name==='string'}).filter({visible:true}).first().click();
    const read = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    try {
      await page.goto(process.env.VERIFY_GAME_URL ?? 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded'});
      if (recovery) {
        const loss = page.locator('.night-setback');
        assert.match(await loss.innerText(),/8号落羽.*黄忠.*中排/);
        assert.ok(await loss.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        if (route==='empty') {
          await click('去拾遗 · 0体力');
          await page.locator('.night-prep').waitFor();
          assert.equal(await page.locator('.night-rehearse').count(),0);
          assert.deepEqual((await read()).huntRetries,p.huntRetries);
          assert.deepEqual(errors,[]);
          console.log(width,'体力不足进入拾遗，原阵仍保留');
          continue;
        }
        const original=(await read()).battleSession.battle.mixed;
        if (width===320) await page.screenshot({path:resolve(out,'recovery-loss-320.png'),animations:'disabled'});
        await click('布阵试一试');
        const trial=page.locator('.night-rehearse');
        await trial.waitFor();
        const before=await read();
        if (route==='link') {
          assert.equal(item.arrowVariant,'shadow');
          assert.match(await page.locator('.loot-sheet .gear-link-line').innerText(),/黄忠破敌盾，主角追射/);
        }
        await click('免费试阵');
        assert.match(await trial.innerText(),/试阵败.*黄忠第 4 回合/);
        assert.deepEqual(await read(),before);
        await page.locator('[data-formation-slot="7"]').click();
        await page.locator('[data-formation-slot="4"]').click();
        assert.doesNotMatch(await trial.innerText(),/试阵败/);
        const moved=await read();
        assert.equal(moved.formation.huangzhong,4);
        await click('免费试阵');
        assert.match(await trial.innerText(),/试阵胜 · 9 回合/);
        assert.deepEqual(await read(),moved);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
          [...document.querySelectorAll('.night-scroll,.night-rehearse')].every(el=>el.scrollWidth<=el.clientWidth+1)));
        if (width===375) await page.screenshot({path:resolve(out,'recovery-trial-375.png'),animations:'disabled'});
        await click(/^开始战斗/);
        await click('跳过');
        await page.locator('.night-win').waitFor();
        const saved=await read();
        assert.equal(saved.stamina,before.stamina-10);
        assert.equal(saved.wins,7);
        assert.equal(saved.battleSession.battle.turn,9);
        assert.deepEqual(saved.battleSession.battle.mixed,original);
        assert.deepEqual(errors,[]);
        console.log(width,'原阵换位试阵与实战一致');
        continue;
      }
      await click('历练');
      await click('副本');
      if(route==='lane') await click(/落鸦/);
      assert.match(await page.locator('.night-next-rank').innerText(),route==='lane'?/应弦阵 4人/:/应弦阵 3人/);
      if(route==='oil') await click(/油火井/);
      await click(/^布阵/);
      const prep = page.locator('.night-prep');
      const slots = prep.locator('.night-foe');
      await slots.first().waitFor();
      assert.equal(await page.locator('.night-rehearse').count(),0);
      if(route==='oil') {
        assert.match(await prep.innerText(),/药烟阵/);
        await click(/主角移到 4 号/);
        await prep.locator('.night-scroll').evaluate(el=>el.scrollTop=0);
      }
      const formation = await slots.evaluateAll(nodes=>nodes.map(el=>[Number(el.dataset.slot),el.querySelector('small').textContent.split(' · ')[0]]));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
        [...document.querySelectorAll('.night-enemy,.night-foe,.night-prep .night-scroll')].every(e=>e.scrollWidth<=e.clientWidth+1)));
      await page.screenshot({path:resolve(out,`prep-${route}-${width}.png`),animations:'disabled'});
      await click(/^开始战斗/);
      await click(/^跳过$/);
      await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).battleSession?.phase==='settled',key);
      const saved = await read();
      const battle = saved.battleSession.battle;
      const actual = battle.enemy.units.map(u=>[u.slot,u.shadeOf?'替死':u.skill.name]);
      assert.deepEqual(actual.sort(),formation.sort());
      assert.equal(saved.stamina,90);
      if(route==='oil') assert.equal(saved.formation.hero,4);
      await page.reload({waitUntil:'domcontentloaded'});
      await page.locator('.night-result').waitFor();
      assert.deepEqual((await read()).battleSession.battle.enemy,battle.enemy);
      if (route!=='oil') {
        if(route==='wall') assert.ok(battle.events.some(e=>e.payload.source==='return_arrow'));
        const item = saved.inventory.find(i=>i.ruleId==='return_arrow');
        assert.ok(item?.favorite);
        await click(/应弦/);
        const target=route==='lane'?'huangzhong':'hero';
        await page.getByLabel('掉落比较角色').selectOption(target);
        const before=await read();
        await click(/试穿上阵伙伴/);
        await page.locator('.rule-trial-details > summary').click();
        await page.locator('.rule-trial-recipients button').filter({hasText:g.getTemplate(target).name}).click();
        await page.locator('.arrow-trial [role=status]').waitFor();
        const sheet=page.locator('.loot-sheet');
        if (route==='lane') assert.match(await sheet.innerText(),/应弦 1 次 · 伤害 33/);
        assert.ok(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        if (route==='link') assert.match(await sheet.innerText(),/黄忠破盾 · 借盾追射/);
        await page.screenshot({path:resolve(out,`trial-${route==='link'?'link-':''}${width}.png`),animations:'disabled'});
        const after=await read();
        for(const key of ['inventory','characterEquip','stamina','wins','huntSeeds','discovery','gold']) assert.deepEqual(before[key],after[key]);
        const sampled=g.tryRuleItem(before,item.id,target);
        const move=sampled?.move && !g.compareRuleTrial(sampled.before,sampled.after).favorable &&
          g.compareRuleTrial(sampled.move.control,sampled.move).favorable &&
          g.compareRuleTrial(sampled.before,sampled.move).favorable ? sampled.move : undefined;
        if (route==='wall' && width===320 && move) {
          assert.match(await sheet.innerText(),new RegExp(`换到 ${move.slot} 号`));
          await click(new RegExp(`装备并换到 ${move.slot} 号位`));
          await page.waitForFunction(({key,target,slot})=>JSON.parse(localStorage.getItem(key)).formation[target]===slot,{key,target,slot:move.slot});
          await page.reload({waitUntil:'domcontentloaded'});
          await page.locator('.night-win').waitFor();
          assert.equal((await read()).formation[target],move.slot);
          assert.equal((await read()).stamina,before.stamina);
        } else {
          await click(/装备给/);
          assert.deepEqual((await read()).formation,before.formation);
        }
        await page.waitForFunction(({key,id,target})=>JSON.parse(localStorage.getItem(key)).characterEquip[target].weapon===id,{key,id:item.id,target});
      }
      assert.deepEqual(errors,[]);
      console.log(width,battle.encounterId,actual,battle.status);
    } catch (error) {
      console.error(errors,(await page.locator('body').innerText()).slice(-700));
      throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
