import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as core from '../packages/game-core/dist/index.js';
import { worldJourney } from '../packages/game-core/dist/tools/worldJourney.js';

const output = resolve(process.env.VERIFY_OUTPUT_DIR ?? 'docs/verification/2026-12-12-danger-entry');
const samples = [];
const fight = (base, tierChoice, gearId = 'gear_break_wall') => {
  const player = tierChoice ? core.selectRegionChallenge(base, tierChoice.id) : base;
  assert.ok(player);
  const kind = tierChoice ? 'chapter' : 'dungeon';
  const battle = tierChoice ? core.buildRegionBattle(player) : core.createBattle(core.buildPlayerParty(player),
    player.seed + player.wins, core.pickUnlockedEncounterIndex(player, gearId, player.encounterIndex),
    { pressure: core.gearDungeonBattlePressure(gearId), rollEncounterModifiers: true });
  const opened = core.startBattleSession(player, battle, { id: `entry-${kind}`, source: kind, dungeonId: gearId, returnTo: 'hub' });
  if (!opened.ok) return { player, readout: { 结果: '未开战', 原因: opened.message } };
  const final = core.runAutoBattle(battle, player.seed);
  const settled = core.settleBattleSession(opened.state, final, opened.state.battleSession.id);
  assert.ok(settled.applied);
  return { player: core.clearBattleSession(settled.state), readout: { 结果: final.status, 回合: final.turn,
    敌方剩余气血: final.enemy.units.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0) } };
};
const path = worldJourney((base, initialSeed) => {
  const choice = core.listRegionChallenges(base, 1, 1).find(row => row.finale);
  const preview = core.buildRegionBattle(core.selectRegionChallenge(base, choice.id));
  const advice = core.dangerEntryAdvice(base, preview);
  const move = advice.move;
  const arranged = move ? core.placeUnit(base, move.id, move.to) : base;
  const source = core.regionalGearRoute(arranged, 1);
  let prepared = arranged;
  const actions = [];
  for (let n = 0; source?.dungeonId && n < 2 && prepared.stamina >= source.cost + 8; n++) {
    const trial = fight(prepared, null, source.dungeonId);
    prepared = trial.player;
    actions.push({ 行动: source.title, ...trial.readout });
    if (trial.readout.结果 === '未开战') break;
  }
  for (const id of Object.keys(prepared.formation)) prepared = core.autoEquipBest(prepared, id).state;
  const id = move?.id ?? 'hero';
  const cultivate = core.tryCultivateNode(prepared, id);
  if (cultivate.ok) { prepared = cultivate.state; actions.push({ 行动: `${id} 修炼`, 结果: cultivate.message }); }
  const level = core.levelUpWithExpPills(prepared, id, 1);
  if (level.ok) { prepared = level.state; actions.push({ 行动: `${id} 使用已有经验丹`, 结果: level.message }); }
  samples.push({ 开局种子: initialSeed, 战斗种子: base.seed, 出战: base.formation, 备战建议: advice.positioning, 候补: advice.candidate,
    原阵: fight(base, choice).readout, 一次换位: move ? fight(arranged, choice).readout : null,
    换位再培养: fight(prepared, choice).readout, 培养步骤: actions });
});
const report = { 日期: '2026-12-12', 说明: '同一批新档真实资源快照分叉对照；每支队伍每条路线只打一场险境，不补资源、不发额外奖励、不穷举布阵。培养分支先执行所建议的一次换位，再最多刷两个普通本、整理现有装备、修炼一次及使用现有经验丹升一级。不是玩家胜率，也不代表所有地区。',
  开荒样本: path.样本.length, 可挑战样本: samples.length, 样本: samples };
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'journey-comparison.json'), JSON.stringify(report, null, 2));
for (const row of samples) console.log(row.开局种子, JSON.stringify([row.原阵, row.一次换位, row.换位再培养]));
