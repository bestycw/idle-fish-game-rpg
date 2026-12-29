import assert from 'node:assert/strict';
import { test } from 'node:test';
import { regionalGrowthJourneyReport } from './regionalGrowthJourney.js';

test('bounded real-resource regional journeys retain failures and improve with only local third-boss calibration', () => {
  // 猎装同一首领有三阵，使用完整的 24 档对照，避免只看最前 8 档。
  const before = regionalGrowthJourneyReport(24, true);
  const after = regionalGrowthJourneyReport(24);
  assert.equal(after.首区通过, before.首区通过);
  assert.equal(after.第二区通过, before.第二区通过);
  const withLoot = after.样本.filter(row =>
    row.preparation.some(step => step.content === '刷装' && step.result === 'won'));
  assert.ok(withLoot.length >= 20, `首本六次内应有至少 20/24 条路径获得刷装胜利，实际 ${withLoot.length}`);
  assert.ok(after.样本.filter(row => row.party.length === 5).length >= 18, '开局不能阻断大多数路径满编');
  assert.ok(after.第三区通过 > before.第三区通过);
  assert.ok(after.第三区通过 < after.首区通过, '有限策略仍保留失败，不能把样本调成必胜');
  for (const sample of after.样本) {
    assert.ok(sample.stamina! >= 0 && sample.stamina! <= 100);
    assert.ok(sample.xiuwei >= 0 && sample.tickets >= 0);
    assert.ok(sample.steps.filter(step => step.activity === '领取已有每日补给').length <= 1);
    assert.ok(sample.steps.filter(step => step.activity === '八小时后返回（时间模拟）').length <= 1);
    assert.ok(sample.preparation.every(step => step.stamina >= 0));
    assert.ok(sample.steps.every(step => step.stamina >= 0 && step.xiuwei >= 0));
  }
  assert.ok(after.说明.includes('不是实际等候'));
});
