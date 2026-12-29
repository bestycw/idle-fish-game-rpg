import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as core from '../packages/game-core/dist/index.js';
import { loadBaselinePlayers } from './lib/load-baseline-players.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-12-danger-rules');
const { records, regenerated } = await loadBaselinePlayers();
assert.ok(records.length >= 7);

const oldRules = [[], ['frontline_pressure'], ['spirit_surge'],
  ['frontline_pressure', 'spirit_surge'], ['frontline_pressure', 'region_enemy_qi']];

function play(ready, boss, mode) {
  const selected = core.selectRegionChallenge(ready, boss.id);
  assert.ok(selected);
  const details = core.regionChallengeDetails(selected, boss);
  const wins = [];
  let timeout = 0;
  for (let i = 1; i <= 60; i++) {
    const seed = i + 1000;
    const index = core.encounterIndexFromId(boss.encounterId);
    const battle = core.createBattle(core.buildPlayerParty(selected), seed, index, {
      pressure: mode === 'old' ? core.mainlineStoryPressure(boss.regionOrder - 1, boss.regionOrder) * (1 + .18 * boss.dangerLevel) : details.pressure,
      encounterModifierIds: mode === 'old' ? oldRules[boss.dangerLevel - 1] : mode === 'new' ? details.modifierIds : [],
    });
    const final = core.runAutoBattle(battle, seed, 500);
    if (final.status === 'won') wins.push(final.turn);
    if (final.events.some(event => event.code === 'battle_end' && event.payload.reason === 'timeout')) timeout++;
  }
  return { 胜场: wins.length, 超时: timeout,
    胜局平均回合: wins.length ? +(wins.reduce((total, turn) => total + turn, 0) / wins.length).toFixed(1) : null };
}

const rows = [0, 3, 6].flatMap(index => {
  const { seed, player } = records[index];
  const view = core.worldView(player);
  const ready = { ...player, worldProgress: { ...view, dangerClears: { ...view.dangerClears, 1: 4, 2: 4, 3: 4 } } };
  return [[1, 1], [1, 3], [1, 5], [2, 2], [2, 4], [3, 1]].map(([region, tier]) => {
    const boss = core.listRegionChallenges(ready, region, tier).find(choice => choice.finale);
    assert.ok(boss, `缺少地区 ${region} 险境 ${tier} 首领`);
    return { 存档种子: seed, 地区: region, 险境: tier,
      规则: core.regionChallengeDetails(ready, boss).rules.map(rule => rule.label),
      旧档规则与压力: play(ready, boss, 'old'), 新压力无规则: play(ready, boss, 'none'), 新双规则: play(ready, boss, 'new') };
  });
});

// 同栏换排，保留成员、装备、其他四人站位和新规则。用第 5 档的中排承压测试徐庶向后撤。
const reposition = [0, 3, 6].map(index => {
  const { seed, player } = records[index];
  const view = core.worldView(player);
  const ready = { ...player, worldProgress: { ...view, dangerClears: { ...view.dangerClears, 1: 4 } } };
  const boss = core.listRegionChallenges(ready, 1, 5).find(choice => choice.finale);
  assert.ok(boss);
  if (player.formation.xushu !== 5) return { 存档种子: seed, 说明: '中路队伍与冻结样本不同，不替换角色。' };
  // 8 可能已有队友；用同栏无人占用的前/后排，若一个也没有则不改该样本。
  const free = [8, 2].find(slot => !Object.values(player.formation).includes(slot));
  if (!free) return { 存档种子: seed, 说明: '同栏其他两格均已占用，不移动其他角色。' };
  const moved = { ...ready, formation: { ...ready.formation, xushu: free } };
  return { 存档种子: seed, 徐庶原格: 5, 徐庶新格: free,
    原站位: play(ready, boss, 'new'), 新站位: play(moved, boss, 'new'),
    无规则原站位: play(ready, boss, 'none'), 无规则新站位: play(moved, boss, 'none') };
});

const report = { 日期: '2026-12-12', 基线来源: regenerated ? '当前规则重建的资源轨迹' : '此前冻结的规则资源存档',
  说明: '同一场景的三组使用相同阵容、资源与 60 个战斗种子。只模拟档位开放，不加成长资源。旧规则组用旧压力和旧词缀，新压力无规则组用于隔离规则影响。第一区以外的首档和高档未用当地自然成长档，不能当开荒胜率或及格线。',
  对照: rows, 同栏换位: reposition };
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'engine-comparison.json'), JSON.stringify(report, null, 2));
for (const row of rows) console.log(`${row.存档种子} · ${row.地区}-${row.险境}：${row.旧档规则与压力.胜场} / ${row.新压力无规则.胜场} / ${row.新双规则.胜场}（每组60）`);
console.log(JSON.stringify({ 同栏换位: reposition }, null, 2));
