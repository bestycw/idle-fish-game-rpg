import {
  createInitialPlayer, skipPrologueToMainline, buildTowerBattle, runAutoBattle, startBattleSession, settleBattleSession,
  clearBattleSession, tryCultivateNode, tryBreakthrough, getProgress, getTowerFloor,
} from '../index.js';

const journeys = [];
for (const seed of [7, 1004, 2001, 2998, 3995, 4992, 5989, 6986]) for (const cultivate of [false, true]) {
  let state = skipPrologueToMainline(createInitialPlayer(seed));
  const steps = [];
  for (let attempt = 0; attempt < 20; attempt++) {
    const floor = getTowerFloor(state), battle = buildTowerBattle(state);
    const opened = startBattleSession(state, battle, { id: `tower-journey-${seed}-${cultivate}-${floor}`,
      source: 'dungeon', dungeonId: 'tower', returnTo: 'trials' });
    if (!opened.ok) { steps.push({ 层: floor, 停止: opened.message }); break; }
    const result = runAutoBattle(battle, state.seed);
    state = clearBattleSession(settleBattleSession(opened.state, result, opened.state.battleSession!.id).state);
    steps.push({ 层: floor, 结果: result.status, 回合: result.turn, 修为: state.currencies.xiuwei,
      体力: state.stamina, 阵位: state.formation });
    if (result.status !== 'won') break;
    if (cultivate) {
      for (let step = 0; step < 20; step++) {
        const heroProg = getProgress(state, 'hero');
        const training = (heroProg.cultivationNodes ?? 0) >= 10
          ? tryBreakthrough(state, 'hero')
          : tryCultivateNode(state, 'hero');
        if (training.ok) { state = training.state; }
        else break;
      }
    }
  }
  journeys.push({ 种子: seed, 开局伙伴: state.starterCompanionId, 策略: cultivate ? '使用已有修为培养' : '不使用修为',
    已通层: getTowerFloor(state) - 1, 修为: state.currencies.xiuwei, 剩余体力: state.stamina,
    培养节点: Object.fromEntries(Object.keys(state.formation).map(id => [id, getProgress(state, id).cultivationNodes])),
    步骤: steps });
}
console.log(JSON.stringify({ 类型: '固定初始阵位的合法规则模拟，不是玩家留存或全楼层平衡；每次实际扣费、战斗与结算',
  会话: journeys }, null, 2));
