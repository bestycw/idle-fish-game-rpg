import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as g from '../../packages/game-core/dist/index.js';
import { ablate, fixedComparison, growthComparison } from '../report-build-tradeoffs.mjs';
import { journey } from '../report-m2-journey.mjs';
import { makePlayer, withArrow } from '../report-m2-integration.mjs';

test('每种成长诊断只移除对应来源，原档不被污染', () => {
  const p = makePlayer(17000, { hero: 2, tieguaili: 5, huangzhong: 8 });
  const saved = structuredClone(p);
  const gear = ablate(p, 'gear');
  assert.deepEqual(gear.characterEquip, {});
  assert.deepEqual(gear.roster, p.roster);
  assert.deepEqual(gear.formation, p.formation);
  const growth = ablate(p, 'growth');
  assert.deepEqual(growth.characterEquip, p.characterEquip);
  assert.deepEqual(growth.formation, p.formation);
  assert.ok(Object.keys(growth.formation).every(id => growth.roster[id].level === 1));
  const recruits = ablate(p, 'recruits');
  assert.deepEqual(recruits.roster, p.roster);
  assert.deepEqual(recruits.characterEquip, p.characterEquip);
  assert.deepEqual(p, saved);
});

test('成长检查点在正式结算培养之后，观察分支不影响原成长路线', () => {
  const normal = journey(7, 10);
  let snapshot;
  const observed = journey(7, 10, undefined, (p, run) => {
    assert.equal(run, 10);
    assert.equal(p.battleSession, undefined);
    snapshot = structuredClone(p);
    p.gold = 999999;
    p.formation = {};
  });
  assert.deepEqual(observed.检查点, normal.检查点);
  assert.ok(Object.keys(snapshot.formation).length >= 2);
});

test('构筑报告保留相反胜负种子，成长报告只测试自然开放图', () => {
  const rows = fixedComparison(2);
  assert.equal(rows.length, 3);
  for (const row of rows) {
    assert.equal(row.构筑.length, 4);
    assert.ok(row.构筑.every(build => build.场次 === 2));
    assert.equal(row.两两对照.length, 6);
  }
  const natural = growthComparison(1, 10);
  assert.ok(natural.汇总.every(row => row.场次 === 10 && row.完整快照.场次 === 1));
  assert.ok(natural.快照样例[0].平均等级 > 1);
  assert.ok(g.getGearDungeon(natural.汇总[0].副本));
});

test('移除应弦不损失底材、其他器纹或套装，防止把属性算成变异收益', () => {
  const p = withArrow(makePlayer(17000, { hero: 2, huangzhong: 8 }), 'huangzhong', 'shadow');
  const changed = ablate(p, 'arrow');
  assert.ok(changed.inventory.every(item => !item.ruleId && !item.arrowVariant));
  const stats = player => g.buildPlayerParty(player).map(({ atk, def, res, maxHp, spd }) =>
    ({ atk, def, res, maxHp, spd }));
  assert.deepEqual(stats(changed), stats(p));
  assert.deepEqual(changed.characterEquip, p.characterEquip);
  assert.ok(p.inventory.some(item => item.ruleId));
});
