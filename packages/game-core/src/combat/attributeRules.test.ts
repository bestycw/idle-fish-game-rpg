import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../index.js';

function scene(seed = 7) {
  const p = g.skipPrologueToMainline(g.createInitialPlayer(2001));
  p.formation = {hero: 2, huatuo: 7};
  p.roster.huatuo = {...g.defaultProgress('huatuo'), owned:true};
  const b = g.createBattle(g.buildPlayerParty(p), seed, 0);
  b.enemy.units = b.enemy.units.slice(0, 1);
  const hero = b.player.units.find(u => u.isHero)!;
  const healer = b.player.units.find(u => !u.isHero)!;
  const enemy = b.enemy.units[0]!;
  for (const u of [hero, healer, enemy]) {
    Object.assign(u, { hp:1000, maxHp:1000, spd:1, qi:100, def:0, res:0, block:0, dodge:0,
      atk:100, critRating:0, masteryRating:0, tenacityRating:0, penRating:0, fortuneRating:0 });
    u.skill = {...u.skill, aiWeight:1, qiCost:10, targetPattern:'single', multiplier:1,
      softModes:undefined, effects:[], applyStatus:[]};
  }
  healer.skill.tags = ['heal'];
  healer.spd = 999;
  hero.hp = 500;
  hero.tenacityRating = 60;
  return {b, hero, healer, enemy};
}

test('坚韧只提高主动实疗，禁疗优先，额外部分不制造逆流', () => {
  const {b,hero,healer} = scene();
  healer.ruleId = 'return_arrow';
  healer.arrowVariant = 'mender';
  for (const [missing, expected, extra, overflow] of [[500,120,20,0],[110,110,10,0],[70,70,0,30]] as const) {
    hero.hp = hero.maxHp - missing;
    const end = g.stepAuto(b,7);
    const heal = end.events.find(e => e.payload.source === 'direct_heal')!.payload;
    assert.equal(heal.amount, expected);
    assert.equal(heal.tenacityBonus ?? 0, extra);
    assert.equal(end.events.find(e => e.payload.source === 'overheal_flow')?.payload.overflow ?? 0, overflow);
  }
  hero.statuses = [{statusId:'heal_block', remaining:3}];
  assert.equal(g.stepAuto(b,7).player.units.find(u => u.isHero)!.hp, hero.hp);
});

test('坚韧缩短已命中的长硬控，不取消一动控制，读档与后续主随机流一致', () => {
  let landed = 0, shorter = 0;
  for (let i=0; i<500; i++) {
    const seed = 7 + i * 997;
    const {b, hero, enemy} = scene(seed);
    b.player.units = [hero];
    enemy.spd = 999;
    enemy.skill.tags = ['damage'];
    enemy.skill.applyStatus = [{statusId:'sleep', duration:2}, {statusId:'stun', duration:1}];
    const step = (state:g.BattleState) => g.stepAuto(state,seed).events.filter(e => e.code === 'status_apply');
    const events = step(b);
    assert.deepEqual(step(JSON.parse(JSON.stringify(b))), events);
    hero.tenacityRating = 0;
    const original = step(b);
    assert.deepEqual(events.map(e=>e.payload.status), original.map(e=>e.payload.status));
    for (const [index,e] of events.entries()) {
      if (original[index]!.payload.duration === 1) assert.equal(e.payload.duration,1);
      else {
        landed++;
        if (e.payload.duration === 1) shorter++;
      }
    }
  }
  assert.ok(landed > 100 && shorter / landed > .65 && shorter / landed < .95, `${shorter}/${landed}`);
});

test('穿透技能保留评级与精通中较高的穿甲，不重复相乘', () => {
  const {b,hero,enemy} = scene();
  hero.spd = 2000;
  hero.role = 'st_burst';
  hero.skill.tags = ['pierce','damage'];
  hero.skill.damageSchool = 'phys';
  enemy.def = 60;
  const damage = () => Number(g.stepAuto(b,7).events.find(e=>e.code==='hit')!.payload.amount);
  const plain = damage();
  hero.penRating = 85;
  assert.ok(damage() > plain);
  hero.masteryRating = 50;
  const strong = damage();
  hero.skill.tags = ['damage'];
  assert.equal(damage(), strong);
  hero.penRating = 0;
  const zeroPen = damage();
  hero.skill.tags = ['pierce','damage'];
  assert.ok(damage() > zeroPen);
});

test('旧战斗仍按原规则受疗，新战斗支持零种子且战报不重复记账', () => {
  const {b,hero,healer} = scene(0);
  const old = structuredClone(b);
  delete old.attributeSeed;
  const healed = (state:g.BattleState) => g.summarizeBattle(state).rows.find(u=>u.uid===healer.uid)!.healing;
  assert.equal(healed(g.stepAuto(old,0)),100);
  const end = g.stepAuto(b,0);
  assert.equal(healed(end),120);
  assert.match(end.log.join(' '),/含坚韧 \+20/);
  assert.equal(hero.hp,500);
});
