import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';
import * as g from '../packages/game-core/dist/index.js';
import { journey } from './report-m2-journey.mjs';

export function ruleChoiceReport(samples = 100, limit = 100) {
  const points = [10, 30, 100].filter(n => n <= limit);
  const checkpoints = new Map(points.map(n => [n, []]));
  const examples = {};
  for (let index = 0; index < samples; index++) {
    const seed = 7 + index * 997;
    const count = { drops: 0, tried: 0, useful: 0, lowScoreUseful: 0, moveUseful: 0, worse: 0, neutral: 0 };
    const seen = new Set();
    journey(seed, limit, (p, run) => {
      for (const shot of p.battleSession?.ruleTrials ?? []) {
        if (seen.has(shot.itemId)) continue;
        seen.add(shot.itemId); count.drops++;
        const saved = structuredClone(p);
        const rows = g.listRuleItemTrials(p, shot.itemId);
        assert.deepEqual(p, saved, '试穿不得改变观察分支的状态');
        if (rows.length) count.tried++;
        if (rows.some(row => row.verdict.favorable)) count.useful++;
        if (rows.some(row => row.verdict.favorable && row.trial.powerDelta < 0)) count.lowScoreUseful++;
        if (rows.some(row => row.moveVerdict?.favorable)) count.moveUseful++;
        if (rows.some(row => ['loss', 'slower'].includes(row.verdict.kind))) count.worse++;
        if (rows.length && !rows.some(row => row.verdict.favorable || row.moveVerdict?.favorable)) count.neutral++;
        for (const row of rows) {
          const category = row.verdict.favorable && row.trial.powerDelta < 0 ? '低面板有收益'
            : ['loss', 'slower'].includes(row.verdict.kind) ? '换装反例'
            : row.moveVerdict?.favorable ? '同格换装有收益' : null;
          if (category && !examples[category]) examples[category] = {
            seed, run, ruleIndex: p.battleSession.ruleTrials.indexOf(shot), itemId: shot.itemId, ...row,
          };
        }
      }
      if (checkpoints.has(run)) checkpoints.get(run).push({ ...count });
    });
  }
  return {
    说明: '相同自然成长策略的观察分支。只试穿真实掉落与当场上阵伙伴，同种子同敌阵、同站位只换装备；换位另以同格原装对照。试穿不回写成长档，不代表玩家已选择或后续胜率。各列可重叠，收益仅按翻盘或双方获胜时减少回合判断。',
    汇总: [...checkpoints].map(([场次, rows]) => ({
      场次, 样本数: rows.length,
      获得可试穿规则件档数: rows.filter(r => r.drops).length,
      原位换装有收益档数: rows.filter(r => r.useful).length,
      低面板原位有收益档数: rows.filter(r => r.lowScoreUseful).length,
      换位后同格换装有收益档数: rows.filter(r => r.moveUseful).length,
      出现换装反例档数: rows.filter(r => r.worse).length,
      有未见加速或翻盘装备档数: rows.filter(r => r.neutral).length,
      规则件总数: rows.reduce((n, r) => n + r.drops, 0),
    })),
    样本: examples,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = ruleChoiceReport(Number(process.argv[2] ?? 100), Number(process.argv[3] ?? 100));
  if (process.argv[4]) await writeFile(process.argv[4], JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}
