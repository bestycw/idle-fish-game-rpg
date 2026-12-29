/** 固定种子同装备/等级/站位对照；合法修为支出，不表示真实玩家胜率。 */
import {
  createInitialPlayer, skipPrologueToMainline, buildPlayerParty, createBattle, runAutoBattle,
  tryCultivateNode, deriveGrowthStats, getProgress, getTemplate, listRegionChallenges,
  selectRegionChallenge, currentChapterEncounterIndex, chapterBattlePressure,
  startBattleSession, settleBattleSession, clearBattleSession, autoEquipBest,
  pickUnlockedEncounterIndex, gearDungeonBattlePressure,
} from '../index.js';
import type { PlayerState } from '../shared/types.js';

const rows = [];
for (const seed of [7, 1004, 2001, 2998, 3995, 4992, 5989, 6986]) {
  let state = skipPrologueToMainline(createInitialPlayer(seed));
  for (let run = 0; run < 5; run++) {
    const battle = createBattle(buildPlayerParty(state), state.seed + state.wins,
      pickUnlockedEncounterIndex(state, 'gear_break_wall', state.encounterIndex),
      { pressure: gearDungeonBattlePressure('gear_break_wall'), rollEncounterModifiers: true });
    const opened = startBattleSession(state, battle, { id: `cultivation-${seed}-${run}`,
      source: 'dungeon', dungeonId: 'gear_break_wall', returnTo: 'trials' });
    if (!opened.ok) break;
    state = clearBattleSession(settleBattleSession(opened.state, runAutoBattle(battle, state.seed), opened.state.battleSession!.id).state);
    for (const id of Object.keys(state.formation)) state = autoEquipBest(state, id).state;
  }
  let trained = state;
  for (let node = 0; node < 2; node++) {
    const step = tryCultivateNode(trained, 'hero');
    if (step.ok) trained = step.state;
  }
  const test = (s: PlayerState) => {
    const selected = selectRegionChallenge(s, listRegionChallenges(s).find(choice => choice.finale)!.id)!;
    return [101, 7919, 19103, 29009, 44017].map(battleSeed => {
      const result = runAutoBattle(createBattle(buildPlayerParty(selected), battleSeed, currentChapterEncounterIndex(selected)!,
        { pressure: chapterBattlePressure(selected), rollEncounterModifiers: true }), battleSeed);
      return { 种子: battleSeed, 结果: result.status, 回合: result.turn,
        敌方剩余生命: result.enemy.units.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0) };
    });
  };
  const before = deriveGrowthStats(getTemplate('hero')!, getProgress(state, 'hero'));
  const after = deriveGrowthStats(getTemplate('hero')!, getProgress(trained, 'hero'));
  rows.push({ 种子: seed, 开局伙伴: state.starterCompanionId, 修为消耗: state.currencies.xiuwei - trained.currencies.xiuwei,
    属性: { 攻击: [before.atk, after.atk], 防御: [before.def, after.def], 灵防: [before.res, after.res], 生命: [before.maxHp, after.maxHp] },
    未修炼: test(state), 两层修炼: test(trained) });
}
console.log(JSON.stringify({ 类型: '同状态规则对照，非玩家胜率；5场实际刷装后用29修为修炼主角两层', 样本: rows }, null, 2));
