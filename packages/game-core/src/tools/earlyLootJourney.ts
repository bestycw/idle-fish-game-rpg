/**
 * 新档成长的可复现规则模拟。真实战斗/扣费/结算，选装使用固定试战策略；
 * 不代表玩家行为，不替代浏览器试玩，不额外发资源或强制胜利。
 */
import { createInitialPlayer, loadOrCreatePlayer, persistPlayer } from '../save/player.js';
import { skipPrologueToMainline } from '../narrative/onboarding.js';
import { createBattle, runAutoBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { gearDungeonBattlePressure } from '../chapter/powerSpine.js';
import { chapterBattlePressure, isCh1FirstUnitElite } from '../chapter/ch1TeachGate.js';
import { pullGacha } from '../gacha/gacha.js';
import { levelUpWithExpPills } from '../reward/expPills.js';
import { tryCultivateNode } from '../character/growth.js';
import { currentChapterEncounterIndex, isContentUnlocked, pickUnlockedEncounterIndex } from '../chapter/progress.js';
import { listRegionChallenges, selectRegionChallenge } from '../chapter/region.js';
import { startBattleSession, settleBattleSession, clearBattleSession } from '../session/battleSession.js';
import { equipItem } from '../equipment/equipment.js';
import { deployedPartyPower } from '../equipment/power.js';
import type { PlayerState, Equipment, GridSlot } from '../shared/types.js';

const count = Math.max(1, Math.min(64, Number(process.argv[2]) || 24));
const hunt = 'gear_break_wall';
const round = (value: number) => Number(value.toFixed(2));

function initial(seed: number): PlayerState {
  let saved: PlayerState | null = null;
  const adapter = { load: () => saved, save: (value: PlayerState) => { saved = JSON.parse(JSON.stringify(value)); }, clear: () => undefined };
  persistPlayer(adapter, skipPrologueToMainline(createInitialPlayer(seed)));
  return loadOrCreatePlayer(adapter);
}

function trial(state: PlayerState, seed: number, boss = false) {
  const player = boss
    ? selectRegionChallenge(state, listRegionChallenges(state).find(row => row.finale)!.id)!
    : state;
  const index = boss
    ? currentChapterEncounterIndex(player)!
    : pickUnlockedEncounterIndex(player, hunt, player.encounterIndex);
  const battle = runAutoBattle(createBattle(buildPlayerParty(player), seed, index, {
    pressure: boss ? chapterBattlePressure(player) : gearDungeonBattlePressure(hunt),
    rollEncounterModifiers: true,
  }), seed);
  const ownHp = battle.player.units.reduce((sum, unit) => sum + Math.max(0, unit.hp) / unit.maxHp, 0);
  const enemyHp = battle.enemy.units.reduce((sum, unit) => sum + Math.max(0, unit.hp) / unit.maxHp, 0);
  return { won: battle.status === 'won', turn: battle.turn,
    score: (battle.status === 'won' ? 1000 : 0) + ownHp * 4 - enemyHp * 10 - battle.turn };
}

function score(state: PlayerState): number {
  return [11003, 79193].reduce((sum, seed) => sum + trial(state, seed).score + trial(state, seed, true).score, 0);
}

function chooseGear(state: PlayerState, item: Equipment) {
  const baseline = score(state);
  let best = state;
  let bestScore = baseline;
  let target = '';
  for (const member of Object.keys(state.formation)) {
    const candidate = equipItem(state, item.id, member);
    if (candidate === state) continue;
    const candidateScore = score(candidate);
    if (candidateScore > bestScore + .001) {
      best = candidate; bestScore = candidateScore; target = member;
    }
  }
  return { state: best, upgraded: best !== state, target, delta: round(bestScore - baseline) };
}

function bestFormation(state: PlayerState): PlayerState {
  const members = Object.keys(state.formation);
  if (members.length !== 2 && members.length !== 3) return state;
  let best = state;
  let bestScore = trial(state, 110029, true).score;
  const consider = (slots: GridSlot[]) => {
    const candidate = { ...state, formation: Object.fromEntries(members.map((id, i) => [id, slots[i]!])) };
    const candidateScore = trial(candidate, 110029, true).score;
    if (candidateScore > bestScore) { best = candidate; bestScore = candidateScore; }
  };
  if (members.length === 2) {
    for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) {
      if (a !== b) consider([a as GridSlot, b as GridSlot]);
    }
  } else {
    for (const slots of [[1, 2, 8], [1, 7, 9], [2, 7, 9], [1, 3, 8], [3, 7, 8]] as GridSlot[][]) {
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        if (a !== b) consider([slots[a]!, slots[b]!, slots[3 - a - b]!]);
      }
    }
  }
  return best;
}

function regionalRun(state: PlayerState, challengeId: string, id: string) {
  const selected = selectRegionChallenge(state, challengeId)!;
  const battle = createBattle(buildPlayerParty(selected), selected.seed + selected.wins + 1000,
    currentChapterEncounterIndex(selected)!, { pressure: chapterBattlePressure(selected), rollEncounterModifiers: true });
  const opened = startBattleSession(selected, battle, { id, source: 'chapter', dungeonId: hunt, returnTo: 'hub' });
  if (!opened.ok) throw new Error(opened.message);
  const final = runAutoBattle(battle, selected.seed);
  const next = settleBattleSession(opened.state, final, id).state;
  return { state: clearBattleSession(next), status: final.status };
}

function guidedJourney(seed: number, spendResources = false) {
  let state = initial(seed);
  const log = [];
  const guards = listRegionChallenges(state).filter(row => !row.finale && row.waveIndex < 2).slice(0, 2);
  for (const guard of guards) {
    const result = regionalRun(state, guard.id, `guide-${seed}-${guard.id}`);
    state = result.state;
    log.push({ 内容: guard.title, 结果: result.status });
  }
  const elite = listRegionChallenges(state).find(row =>
    isCh1FirstUnitElite(selectRegionChallenge(state, row.id)!));
  if (elite) {
    const result = regionalRun(state, elite.id, `guide-${seed}-elite`);
    state = result.state;
    log.push({ 内容: '首次精锐', 结果: result.status, 寻访帖: state.currencies.ticket });
  }
  if (state.currencies.ticket > 0) {
    const result = pullGacha(state, 1);
    if (result.ok) {
      state = result.state;
      log.push({ 内容: '使用实际获得的寻访帖', 新伙伴: result.items.map(item => item.templateId) });
    }
  }
  for (let i = 0; i < 5; i++) {
    const battle = createBattle(buildPlayerParty(state), state.seed + state.wins,
      pickUnlockedEncounterIndex(state, hunt, state.encounterIndex), { pressure: gearDungeonBattlePressure(hunt), rollEncounterModifiers: true });
    const started = startBattleSession(state, battle, { id: `guide-${seed}-hunt-${i}`, source: 'dungeon', dungeonId: hunt, returnTo: 'trials' });
    if (!started.ok) break;
    const final = runAutoBattle(battle, state.seed);
    state = settleBattleSession(started.state, final, started.state.battleSession!.id).state;
    const loot = state.battleSession!.settlement!;
    for (const item of [loot.equipment, ...loot.bonusEquipment]) if (item) state = chooseGear(state, item).state;
    state = clearBattleSession(state);
    log.push({ 内容: '刷装', 结果: final.status });
  }
  const cultivationBefore = state.currencies.xiuwei;
  const pillsBefore = { ...state.materials };
  if (spendResources) {
    const members = Object.keys(state.formation).sort((a, b) => state.roster[a]!.level - state.roster[b]!.level);
    for (const member of members) {
      const leveled = levelUpWithExpPills(state, member, 1);
      if (leveled.ok) state = leveled.state;
    }
    for (let i = 0; i < 4; i++) {
      const member = Object.keys(state.formation)[i % Object.keys(state.formation).length]!;
      const trained = tryCultivateNode(state, member);
      if (trained.ok) state = trained.state;
    }
  }
  const normal = [101, 7919, 19103].filter(value => trial(state, value, true).won).length / 3;
  const arranged = bestFormation(state);
  const adjusted = [101, 7919, 19103].filter(value => trial(arranged, value, true).won).length / 3;
  const result = regionalRun(arranged, listRegionChallenges(arranged).find(row => row.finale)!.id, `guide-${seed}-boss`);
  return { 种子: seed, 步骤: log, 上阵人数: Object.keys(state.formation).length,
    默认阵位胜率: normal, 调整阵位胜率: adjusted, 实际首领结果: result.status,
    剩余体力: result.state.stamina, 已通区域: result.state.chapterCleared,
    修为消耗: cultivationBefore - state.currencies.xiuwei, 服用前材料: pillsBefore, 服用后材料: state.materials ?? {} };
}

const journeys = [];
for (let seed = 0; seed < count; seed++) {
  let state = initial(7 + seed * 997);
  const before = { power: deployedPartyPower(state), levels: Object.values(state.roster).filter(row => row.owned).map(row => row.level) };
  const checkpoints = [{ runs: 0, bossWins: [101, 7919, 19103].filter(value => trial(state, value, true).won).length }];
  const steps = [];
  let gained = 0;
  let upgrades = 0;
  let lastWithoutNewGear = 0;
  for (let attempt = 1; attempt <= 10; attempt++) {
    const index = pickUnlockedEncounterIndex(state, hunt, state.encounterIndex);
    const battle = createBattle(buildPlayerParty(state), state.seed + state.wins, index, {
      pressure: gearDungeonBattlePressure(hunt), rollEncounterModifiers: true,
    });
    const started = startBattleSession(state, battle, {
      id: `journey-${seed}-${attempt}`, source: 'dungeon', dungeonId: hunt, returnTo: 'trials',
    });
    if (!started.ok) {
      steps.push({ 场次: attempt, 停止: started.message, 体力: state.stamina });
      break;
    }
    const final = runAutoBattle(battle, state.seed);
    state = settleBattleSession(started.state, final, started.state.battleSession!.id).state;
    const settlement = state.battleSession!.settlement!;
    const items = [settlement.equipment, ...settlement.bonusEquipment].filter((item): item is Equipment => item != null);
    gained += items.length;
    const decisions = [];
    let applied = 0;
    for (const item of items) {
      const decision = chooseGear(state, item);
      state = decision.state;
      if (decision.upgraded) { upgrades++; applied++; }
      decisions.push({ 装备: item.name, 槽位: item.slot, 品级: item.rarity, 换给: decision.target || '保留', 试战评分变化: decision.delta });
    }
    if (final.status === 'won' && applied === 0) lastWithoutNewGear++;
    else if (applied) lastWithoutNewGear = 0;
    steps.push({ 场次: attempt, 结果: final.status, 回合: final.turn, 掉落件数: items.length,
      换装: decisions, 体力: state.stamina, 战力: deployedPartyPower(state),
      等级: Object.values(state.roster).filter(row => row.owned).map(row => row.level) });
    state = clearBattleSession(state);
    if ([3, 6, 10].includes(attempt)) {
      checkpoints.push({ runs: attempt, bossWins: [101, 7919, 19103].filter(value => trial(state, value, true).won).length });
    }
  }
  const noNewGearState = {
    ...state,
    inventory: state.inventory,
    characterEquip: initial(7 + seed * 997).characterEquip,
  };
  const adjusted = bestFormation(state);
  const adjustedRate = [101, 7919, 19103].filter(value => trial(adjusted, value, true).won).length / 3;
  const bossChoice = listRegionChallenges(adjusted).find(row => row.finale)!;
  const selected = selectRegionChallenge(adjusted, bossChoice.id)!;
  const boss = createBattle(buildPlayerParty(selected), selected.seed + selected.wins + 1000,
    currentChapterEncounterIndex(selected)!, { pressure: chapterBattlePressure(selected), rollEncounterModifiers: true });
  const opened = startBattleSession(selected, boss, { id: `boss-${seed}`, source: 'chapter', dungeonId: hunt, returnTo: 'hub' });
  const bossFinal = runAutoBattle(boss, selected.seed);
  if (opened.ok) state = settleBattleSession(opened.state, bossFinal, `boss-${seed}`).state;
  journeys.push({
    种子: 7 + seed * 997, 开局伙伴: state.starterCompanionId, 初始: before, 步骤: steps,
    掉落件数: gained, 试战策略换装次数: upgrades, 末尾连续胜利未换装: lastWithoutNewGear,
    首领试战检查点: checkpoints,
    同等级初始装备首领胜率: [101, 7919, 19103].filter(value => trial(noNewGearState, value, true).won).length / 3,
    换装后首领胜率: checkpoints.at(-1)!.bossWins / 3,
    调整阵位首领胜率: adjustedRate, 调整阵位: adjusted.formation,
    实际首领结果: bossFinal.status, 已通区域: state.chapterCleared, 剩余体力: state.stamina,
    已开放装备本: ['gear_break_wall', 'gear_arrow_lane', 'gear_raider_trail', 'gear_wall_hard']
      .filter(id => isContentUnlocked(state, 'dungeon', id)),
  });
}

const guided = Array.from({ length: count }, (_, i) => guidedJourney(7 + i * 997));
const trained = Array.from({ length: count }, (_, i) => guidedJourney(7 + i * 997, true));
console.log(JSON.stringify({
  类型: '真实规则模拟，非浏览器试玩、非玩家留存', 会话数: count,
  策略: '只比较当前副本与区域首领固定种子的试战，不用战力作为唯一换装标准；不额外发资源',
  汇总: {
    开局伙伴数: new Set(journeys.map(row => row.开局伙伴)).size,
    平均装备件数: round(journeys.reduce((sum, row) => sum + row.掉落件数, 0) / count),
    平均换装次数: round(journeys.reduce((sum, row) => sum + row.试战策略换装次数, 0) / count),
    首领实际通过会话数: journeys.filter(row => row.实际首领结果 === 'won').length,
    同等级未换装首领平均胜率: round(journeys.reduce((sum, row) => sum + row.同等级初始装备首领胜率, 0) / count),
    换装后首领平均胜率: round(journeys.reduce((sum, row) => sum + row.换装后首领胜率, 0) / count),
    调整阵位后首领平均胜率: round(journeys.reduce((sum, row) => sum + row.调整阵位首领胜率, 0) / count),
    已耗尽体力的会话: journeys.filter(row => row.剩余体力 < 10).length,
  },
  会话: journeys,
  合法成长路径对照: {
    策略: '先2场守卫＋首次精锐，有寻访帖才招募，再5场刷装；不补资源。站位选择使用110029，验证使用3个不同种子。',
    首领实际通过会话: guided.filter(row => row.实际首领结果 === 'won').length,
    获得第3位伙伴的会话: guided.filter(row => row.上阵人数 >= 3).length,
    默认阵位平均胜率: round(guided.reduce((sum, row) => sum + row.默认阵位胜率, 0) / count),
    调整阵位平均胜率: round(guided.reduce((sum, row) => sum + row.调整阵位胜率, 0) / count),
    会话: guided,
  },
  使用已有培养资源对照: {
    策略: '同一条5场刷装路线，使用实际掉落经验丹和初始修为，最多4次小节点，不补资源、不突破上限',
    首领实际通过会话: trained.filter(row => row.实际首领结果 === 'won').length,
    默认阵位平均胜率: round(trained.reduce((sum, row) => sum + row.默认阵位胜率, 0) / count),
    调整阵位平均胜率: round(trained.reduce((sum, row) => sum + row.调整阵位胜率, 0) / count),
    会话: trained,
  },
}, null, 2));
