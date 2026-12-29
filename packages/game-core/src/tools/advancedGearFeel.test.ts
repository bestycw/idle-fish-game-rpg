import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advancedGearFeelReport } from './advancedGearFeel.js';

test('fixed same-stat mechanism windows exercise triggers and preserve situational disadvantages', () => {
  const report = advancedGearFeelReport();
  const [clustered, isolated, shielded, noShield, cleansed, empty] = report.对照;
  for (const scenario of [clustered!, isolated!, shielded!, cleansed!]) {
    assert.ok(scenario.advanced.procs.length > 0, `场景未触发器纹：${scenario.场景}`);
  }
  assert.ok(clustered!.advanced.enemyHp < clustered!.ordinary.enemyHp);
  assert.ok(isolated!.advanced.enemyHp > isolated!.ordinary.enemyHp, '孤立目标保留流血应有持续伤害优势');
  assert.ok(shielded!.advanced.partyHp > shielded!.ordinary.partyHp);
  assert.deepEqual(noShield!.advanced, noShield!.ordinary);
  assert.equal(cleansed!.ordinary.skills[0]!.casts, 0);
  assert.equal(cleansed!.advanced.skills[0]!.casts, 1);
  assert.deepEqual(empty!.advanced, empty!.ordinary);
  assert.ok(report.说明.includes('不是自然开荒'));
});
