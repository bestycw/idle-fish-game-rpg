import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../../packages/game-core/dist/index.js';
import { regionalGrowthJourney } from '../../packages/game-core/dist/tools/regionalGrowthJourney.js';

export const baselineOutput = resolve(dirname(fileURLToPath(import.meta.url)), '../../docs/verification/2026-12-07-hard-entry');
const baselineFile = process.env.VERIFY_BASELINE_FILE ?? resolve(baselineOutput, 'baseline-players.json');

/** 与 capture-hard-entry-baseline.mjs 相同的生成规则：24 个种子，保留已通关第三地区的真实规则轨迹。 */
export function generateBaselineRecords() {
  return Array.from({ length: 24 }, (_, index) => ({ seed: 7 + index * 997,
    player: regionalGrowthJourney(7 + index * 997).player }))
    .filter(record => core.worldView(record.player).clearedRegions.includes(3));
}

/**
 * 读取冻结的真实规则基线存档。文件缺失时不写盘，按当前规则在内存里重建，
 * 并通过 regenerated 标明：此时它不是“改动前”的基线，报告必须写明。
 */
export async function loadBaselinePlayers() {
  try {
    return { records: JSON.parse(await readFile(baselineFile, 'utf8')), regenerated: false };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { records: generateBaselineRecords(), regenerated: true };
  }
}
