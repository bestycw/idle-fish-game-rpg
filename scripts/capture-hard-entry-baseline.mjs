import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { hardEntryJourney } from '../packages/game-core/dist/tools/hardEntryJourney.js';
import * as core from '../packages/game-core/dist/index.js';
import { baselineOutput, generateBaselineRecords } from './lib/load-baseline-players.mjs';

const output = baselineOutput;
await mkdir(output, { recursive: true });
try {
  await readFile(resolve(output, 'before-journey.json'), 'utf8');
  console.log('冻结基线已存在，未覆盖；后续请运行 report-hard-entry.mjs。');
  process.exit(0);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const file = resolve(output, 'baseline-players.json');
let records;
try { records = JSON.parse(await readFile(file, 'utf8')); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  records = generateBaselineRecords();
  await writeFile(file, JSON.stringify(records, null, 2), { flag: 'wx' });
}
const samples = records.map(record => {
  const journey = hardEntryJourney(record.player);
  return { seed: record.seed, fourth: core.worldView(journey.player).clearedRegions.includes(4),
    hardWins: journey.hardWins, gearDrops: journey.gearDrops, wearableDrops: journey.wearableDrops,
    equipChanges: journey.equipChanges, steps: journey.steps };
});
const report = { 说明: '改动前冻结的真实规则存档，不是用户存档；同档两次显式八小时恢复、有限塔/普通/困难操作，真实引擎/扣费/结算。没有回满、补资源或强制胜利；不代表玩家胜率/真实通勤耗时。',
  样本数: samples.length, 第四地区通过: samples.filter(sample => sample.fourth).length,
  困难突破档: samples.filter(sample => sample.hardWins > 0).length,
  掉落件数: samples.reduce((sum, sample) => sum + sample.gearDrops, 0),
  可穿掉落件数: samples.reduce((sum, sample) => sum + sample.wearableDrops, 0), 样本: samples };
await writeFile(resolve(output, 'before-journey.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ ...report, 样本: undefined }, null, 2));
