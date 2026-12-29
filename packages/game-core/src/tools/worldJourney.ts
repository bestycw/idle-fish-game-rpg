/** 新档真实规则准备；固定有限策略，不补资源、不穷举阵位、不强制胜利。 */
import {
  autoEquipBest, buildPlayerParty, buildRegionBattle, clearBattleSession,
  createBattle, createInitialPlayer, gearDungeonBattlePressure,
  isCh1FirstUnitElite, listRegionChallenges, pickUnlockedEncounterIndex, placeUnit, pullGacha,
  runAutoBattle, selectRegionChallenge, settleBattleSession, skipPrologueToMainline, startBattleSession,
  tryCultivateNode, worldView,
} from '../index.js';
import type { PlayerState } from '../shared/types.js';

export function worldJourney(beforeDanger?: (player: PlayerState, initialSeed: number) => void) {
const journeys = [];
for (const seed of [7, 1004, 2001, 2998, 3995, 4992, 5989, 6986]) {
  let player = skipPrologueToMainline(createInitialPlayer(seed));
  const steps = [];
  const fight = (id: string, kind: 'chapter' | 'dungeon', challenge?: string) => {
    const selected = challenge ? selectRegionChallenge(player, challenge) : player;
    if (!selected) throw new Error('规则选择失败');
    const battle = kind === 'chapter' ? buildRegionBattle(selected)! : createBattle(buildPlayerParty(selected),
      selected.seed + selected.wins, pickUnlockedEncounterIndex(selected, 'gear_break_wall', selected.encounterIndex),
      { pressure: gearDungeonBattlePressure('gear_break_wall'), rollEncounterModifiers: true });
    const opened = startBattleSession(selected, battle, { id, source: kind, dungeonId: 'gear_break_wall', returnTo: 'hub' });
    if (!opened.ok) return { status: 'blocked', message: opened.message };
    const result = runAutoBattle(battle, selected.seed);
    player = clearBattleSession(settleBattleSession(opened.state, result, id).state);
    for (const member of Object.keys(player.formation)) player = autoEquipBest(player, member).state;
    return { status: result.status, turn: result.turn, stamina: player.stamina,
      enemyHpLeft: result.enemy.units.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0) };
  };
  const guards = listRegionChallenges(player).filter(row => !row.finale).slice(0, 2);
  for (const guard of guards) steps.push({ 内容: guard.title, ...fight(`guard-${seed}-${guard.id}`, 'chapter', guard.id) });
  const elite = listRegionChallenges(player).find(row => isCh1FirstUnitElite(selectRegionChallenge(player, row.id)!));
  if (elite) steps.push({ 内容: '首次精锐', ...fight(`elite-${seed}`, 'chapter', elite.id) });
  if (player.currencies.ticket > 0) {
    const result = pullGacha(player, 1);
    if (result.ok) { player = result.state; steps.push({ 内容: '使用真实支援寻访帖', 结果: result.items }); }
  }
  for (let run = 0; run < 6; run++) steps.push({ 内容: '刷装', ...fight(`gear-${seed}-${run}`, 'dungeon') });
  for (let step = 0; step < 2; step++) {
    const trained = tryCultivateNode(player, 'hero');
    if (trained.ok) player = trained.state;
  }
  const boss = listRegionChallenges(player, 1).find(row => row.finale)!;
  steps.push({ 内容: '地区首领', ...fight(`boss-${seed}`, 'chapter', boss.id) });
  if (player.chapterCleared === 0) {
    const ids = Object.keys(player.formation).filter(id => id !== 'hero');
    player = placeUnit(player, 'hero', 2);
    if (ids[0]) player = placeUnit(player, ids[0], 1);
    if (ids[1]) player = placeUnit(player, ids[1], 8);
    steps.push({ 内容: '只按固定护后排站位重试首领', ...fight(`boss-retry-${seed}`, 'chapter', boss.id) });
  }
  if (worldView(player).clearedRegions.includes(1)) {
    const tickets = player.currencies.ticket, dust = player.currencies.stardust;
    steps.push({ 内容: '回访已通首领', ...fight(`boss-revisit-${seed}`, 'chapter', boss.id) });
    if (player.currencies.ticket !== tickets || player.currencies.stardust !== dust) throw new Error('首通奖励重复');
    beforeDanger?.(player, seed);
    const danger = listRegionChallenges(player, 1, 1).find(row => row.finale)!;
    steps.push({ 内容: '尝试险境1', ...fight(`danger-${seed}`, 'chapter', danger.id) });
  }
  journeys.push({ 种子: seed, 开局伙伴: player.starterCompanionId, 世界进度: worldView(player),
    上阵: player.formation, 修为: player.currencies.xiuwei, 体力: player.stamina, 步骤: steps });
}
return { 说明: '新档真实扣费和结算；固定少量策略，不代表玩家行为/长期平衡；失败样本保留', 样本: journeys };
}

if (process.argv[1]?.endsWith('/worldJourney.js')) console.log(JSON.stringify(worldJourney(), null, 2));
