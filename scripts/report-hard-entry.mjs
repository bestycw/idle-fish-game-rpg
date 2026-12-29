import { writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hardEntryJourney } from '../packages/game-core/dist/tools/hardEntryJourney.js';
import * as core from '../packages/game-core/dist/index.js';
import { loadBaselinePlayers } from './lib/load-baseline-players.mjs';

const output = resolve(dirname(fileURLToPath(import.meta.url)), '../docs/verification/2026-12-07-hard-entry');
const { records, regenerated } = await loadBaselinePlayers();
const samples = records.map(record => {
  const journey = hardEntryJourney(record.player);
  return { seed: record.seed, fourth: core.worldView(journey.player).clearedRegions.includes(4),
    hardWins: journey.hardWins, gearDrops: journey.gearDrops, wearableDrops: journey.wearableDrops,
    equipChanges: journey.equipChanges, steps: journey.steps };
});
const report = { 说明: '使用改动前冻结的同一批真实规则档，执行相同有限策略。新掉落来源刻度；真实引擎/扣费/结算，没有补资源或强制胜利。八小时恢复是明确的时间模拟，不代表总体胜率/留存。',
  基线来源: regenerated ? '冻结基线文件缺失，按当前规则重建的存档；不是改动前基线' : '冻结基线',
  样本数: samples.length, 第四地区通过: samples.filter(sample => sample.fourth).length,
  困难突破档: samples.filter(sample => sample.hardWins > 0).length,
  掉落件数: samples.reduce((sum, sample) => sum + sample.gearDrops, 0),
  可穿掉落件数: samples.reduce((sum, sample) => sum + sample.wearableDrops, 0), 样本: samples };
await writeFile(resolve(output, 'after-journey.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, 样本: undefined }, null, 2));
