/** 真实资源准备、有限培养和一次固定换位；不补资源，不搜索最优站位。 */
import {
  autoEquipBest, buildPlayerParty, buildRegionBattle, chapterBattlePressure, clearBattleSession,
  createBattle, createInitialPlayer, encounterIndexFromId, buildBagTrialOpening, getProgress,
  isCh1FirstUnitElite, levelUpWithExpPills, listRegionChallenges, pickUnlockedEncounterIndex,
  pullGacha, runAutoBattle, selectRegionChallenge, settleBattleSession, skipPrologueToMainline,
  startBattleSession, tryCultivateNode, type PlayerState,
} from '../index.js';

export const FIRST_BOSS_SAMPLE_SEEDS = [7, 1004, 2001, 2998, 3995, 4992, 5989, 6986];

export function prepareFirstBoss(seed: number) {
  let player = skipPrologueToMainline(createInitialPlayer(seed));
  const initial = player;
  const steps: { content: string; result: string; stamina: number; staminaSpent: number }[] = [];
  function fight(source: 'chapter' | 'dungeon', id: string, challenge?: string) {
    const selected = challenge ? selectRegionChallenge(player, challenge)! : player;
    const battle = source === 'chapter' ? buildRegionBattle(selected)!
      : buildBagTrialOpening(selected, 'gear_break_wall',
        pickUnlockedEncounterIndex(selected, 'gear_break_wall', selected.encounterIndex));
    if (!battle) throw new Error(`无法构造首次刷装：${id}`);
    const opened = startBattleSession(selected, battle, { id, source, dungeonId: 'gear_break_wall', returnTo: 'hub' });
    if (!opened.ok) throw new Error(opened.message);
    const session = opened.state.battleSession!;
    const final = runAutoBattle(session.battle, session.seed);
    player = clearBattleSession(settleBattleSession(opened.state, final, id).state);
    for (const member of Object.keys(player.formation)) player = autoEquipBest(player, member).state;
    steps.push({ content: challenge ?? '刷装', result: final.status, stamina: player.stamina,
      staminaSpent: session.staminaSpent ?? 0 });
  }
  const rows = listRegionChallenges(player);
  for (const guard of rows.filter(row => !row.finale).slice(0, 2)) fight('chapter', `guard-${seed}-${guard.id}`, guard.id);
  const elite = rows.find(row => isCh1FirstUnitElite(selectRegionChallenge(player, row.id)!));
  if (elite) fight('chapter', `elite-${seed}`, elite.id);
  if (player.currencies.ticket > 0) {
    const drawn = pullGacha(player, 1);
    if (drawn.ok) player = drawn.state;
  }
  for (let run = 0; run < 6; run++) fight('dungeon', `gear-${seed}-${run}`);
  const geared = player;
  const growth: string[] = [];
  // 道脉共鸣同步全队等级，首区整备在仙途执行 1 次服丹升级 + 1 次主角周天吐纳冲重
  const level = levelUpWithExpPills(player, 'hero', 1);
  if (level.ok) { player = level.state; growth.push(`全队：${level.message}`); }
  const cultivation = tryCultivateNode(player, 'hero');
  if (cultivation.ok) { player = cultivation.state; growth.push(`主角：${cultivation.message}`); }
  const grown = player;
  const members = Object.keys(player.formation).filter(id => id !== 'hero');
  const arranged = { ...player, formation: { hero: 2, [members[0]!]: 1, [members[1]!]: 8 } } as PlayerState;
  return { initial, geared, grown, arranged, steps, growth };
}

export function firstBossTrial(player: PlayerState, legacyPressure = false) {
  const boss = listRegionChallenges(player, 1).find(row => row.finale)!;
  const selected = selectRegionChallenge(player, boss.id)!;
  const pressure = legacyPressure
    ? chapterBattlePressure(selected)
    : chapterBattlePressure(selected) * 0.8;
  const battle = createBattle(buildPlayerParty(selected), selected.seed + selected.wins + 1000,
    encounterIndexFromId(boss.encounterId), { pressure, rollEncounterModifiers: true });
  return runAutoBattle(battle, selected.seed);
}

export function firstBossCalibrationReport(count = 24) {
  const rows = Array.from({ length: count }, (_, index) => {
    const seed = 7 + index * 997;
    const journey = prepareFirstBoss(seed);
    const summarize = (legacy: boolean) => Object.fromEntries(
      (['initial', 'geared', 'grown', 'arranged'] as const).map(stage => {
        const final = firstBossTrial(journey[stage], legacy);
        return [stage, { status: final.status, turn: final.turn,
          enemyHp: final.enemy.units.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0) }];
      }));
    return { seed, starter: journey.grown.starterCompanionId, before: summarize(true), after: summarize(false),
      stamina: journey.grown.stamina, xiuwei: journey.grown.currencies.xiuwei,
      unspentTickets: journey.grown.currencies.ticket, steps: journey.steps, growth: journey.growth,
      members: Object.keys(journey.grown.formation).map(id => ({ id, ...getProgress(journey.grown, id) })) };
  });
  const totals = (side: 'before' | 'after') => ({
    initial: rows.filter(row => row[side].initial.status === 'won').length,
    geared: rows.filter(row => row[side].geared.status === 'won').length,
    grown: rows.filter(row => row[side].grown.status === 'won').length,
    grownOrOneReposition: rows.filter(row => row[side].grown.status === 'won' || row[side].arranged.status === 'won').length,
  });
  return { 说明: '真实战斗/扣费/结算准备；对照试战不发奖。六场刷装、已有经验丹、每人最多一层修炼、一次固定换位；不补资源、不使用新增抽券或穷举阵位。不是玩家胜率或长期留存验证。',
    样本数: count, 原压力: totals('before'), 当前压力: totals('after'), 样本: rows };
}

if (process.argv[1]?.endsWith('/firstBossJourney.js')) {
  console.log(JSON.stringify(firstBossCalibrationReport(), null, 2));
}
