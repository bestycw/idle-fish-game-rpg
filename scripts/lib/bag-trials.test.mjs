import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as g from '../../packages/game-core/dist/index.js';
import { bagTrialReport, fiveRuns } from '../report-bag-trials.mjs';

test('真实五连在首败停止且保留已获得奖励，不回写输入存档', () => {
  const player = g.skipPrologueToMainline(g.createInitialPlayer(7));
  player.chapterCleared = 4;
  const saved = structuredClone(player);
  const wall = fiveRuns(player, 'gear_break_wall');
  assert.equal(wall.spent, wall.attempts * 10);
  assert.ok(wall.items >= wall.wins);
  assert.deepEqual(player, saved);
  const hard = fiveRuns(player, 'gear_arrow_hard');
  assert.equal(hard.failedAt, 1);
  assert.equal(hard.spent, g.staminaCostForDungeon('gear_arrow_hard'));
  assert.equal(hard.items, 0);
});

test('自然试配报告分母只包含已开放副本，不注入规则装备或伙伴', () => {
  const report = bagTrialReport(1, 10);
  assert.ok(report.汇总.length);
  for (const row of report.汇总) {
    assert.equal(row.检查点, 10);
    assert.equal(row.自然开放档数, 1);
    assert.ok(row.当前敌阵有收益档数 <= row.有可试装备档数);
    assert.ok(row.原装.实扣体力 > 0);
    assert.equal(row.原装.批次数, 1);
    assert.equal(row.确认单场有益方案.批次数, 1);
  }
});
