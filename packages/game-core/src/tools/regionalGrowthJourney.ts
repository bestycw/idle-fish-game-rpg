/** 有限真实规则策略；返回时段显式模拟八小时自然恢复，不补等级/材料、不强制胜利。 */
import {
  autoDeployCompanion, autoEquipBest, buildPlayerParty, buildRegionBattle, buildTowerBattle,
  clearBattleSession, createBattle, encounterIndexFromId, buildBagTrialOpening, getProgress, getTemplate, getStaminaView,
  isContentUnlocked, levelUpWithExpPills, listRegionChallenges, normalizeFormation, pickUnlockedEncounterIndex,
  previewPillLevelUp, pullGacha, regionalGearRoute, recruitCatchUpAction, runAutoBattle, selectRegionChallenge, settleBattleSession,
  startBattleSession, syncStamina, trainRecruit, tryClaimDaily, tryCultivateNode, worldFrontier, worldView,
  regionChallengeDetails, THIRD_REGION_BOSS_PRESSURE_MULT, applyTribulationMechanicOnBattle,
  MAX_PARTY_SIZE, type GridSlot, type PlayerState,
} from '../index.js';
import { prepareFirstBoss } from './firstBossJourney.js';

export function regionalGrowthJourney(seed: number, legacyThirdPressure = false) {
  const prepared = prepareFirstBoss(seed);
  let player = prepared.grown;
  const entries: Partial<Record<number, PlayerState>> = {};
  // 保留解锁后第一次满编的状态，不能拿后续过关积累倒推开荒。
  const fullPartyEntries: Partial<Record<number, PlayerState>> = {};
  function rememberParty() {
    if (Object.keys(normalizeFormation(player.formation)).length === MAX_PARTY_SIZE) {
      fullPartyEntries[player.chapterCleared] ??= structuredClone(player);
    }
  }
  const victoryEntries: Partial<Record<number, PlayerState>> = {};
  const steps: { activity: string; result: string; cost: number; staminaSpent: number; stamina: number; xiuwei: number; regionCleared: number }[] = [];
  const record = (activity: string, result: string, cost = 0, staminaSpent = 0) => steps.push({ activity, result, cost, staminaSpent,
    stamina: getStaminaView(player).current, xiuwei: player.currencies.xiuwei, regionCleared: player.chapterCleared });
  let serial = 0;
  function fight(order: number | null, dungeonId = 'gear_break_wall', challengeId?: string) {
    const choice = order == null ? null : challengeId ?? listRegionChallenges(player, order).find(row => row.finale)?.id;
    const selected = order == null ? player : choice ? selectRegionChallenge(player, choice, 0, { bypassRealmGate: true }) : null;
    if (!selected) { record('选择地区', '未开放'); return false; }
    let battle = order != null
      ? (() => {
          const b = buildRegionBattle(selected)!;
          // 历史 V1 三区低压成长轨迹夹具：按原地区压力构建首领以复现经典猎装与双生试阵样本
          if (!challengeId && order <= 3) {
            const boss = listRegionChallenges(selected, order).find(row => row.finale)!;
            const rawPressure = legacyThirdPressure && order === 3
              ? regionChallengeDetails(selected, boss).pressure / THIRD_REGION_BOSS_PRESSURE_MULT
              : regionChallengeDetails(selected, boss).pressure;
            const legacy = createBattle(buildPlayerParty(selected), selected.seed + selected.wins + 1000, encounterIndexFromId(boss.encounterId),
              { pressure: rawPressure, encounterModifierIds: b.encounterModifierIds, enemyDisplayNames: b.enemy.units.map(unit => unit.name) });
            applyTribulationMechanicOnBattle(legacy, order);
            return legacy;
          }
          return b;
        })()
      : dungeonId === 'tower' ? buildTowerBattle(selected)
      : buildBagTrialOpening(selected, dungeonId,
        pickUnlockedEncounterIndex(selected, dungeonId, selected.encounterIndex));
    if (!battle) { record(dungeonId, '未开放'); return false; }
    const id = `growth-${seed}-${serial++}`;
    const opened = startBattleSession(selected, battle, { id, source: order == null ? 'dungeon' : 'chapter', dungeonId, returnTo: 'hub' });
    if (!opened.ok) { record(dungeonId, opened.message); return false; }
    const session = opened.state.battleSession!;
    const result = runAutoBattle(session.battle, session.seed);
    if (result.status === 'won' && order != null && !challengeId) victoryEntries[order] = selected;
    const cost = opened.state.battleSession!.staminaSpent ?? 0;
    player = clearBattleSession(settleBattleSession(opened.state, result, id).state);
    for (const member of Object.keys(normalizeFormation(player.formation))) player = autoEquipBest(player, member).state;
    rememberParty();
    record(order != null ? `地区${order} · ${challengeId ? '普通遭遇' : '首领'}` : dungeonId, result.status, cost, cost);
    return result.status === 'won';
  }
  function grow() {
    const ids = Object.keys(normalizeFormation(player.formation));
    // 只执行当前真实可支付的追赶，不循环训练到目标，不假设最低等级总是更强。
    for (const id of ids) if (recruitCatchUpAction(player, id)) {
      const result = trainRecruit(player, id);
      if (result.ok) { const cost = player.currencies.xiuwei - result.state.currencies.xiuwei;
        player = result.state; record(`${id}追赶`, result.message, cost); }
    }
    // 道脉共鸣同步全队等级，服丹执行 1 次；各出战道友独立周天吐纳点亮已启脉经脉
    if (previewPillLevelUp(player, 'hero', 1).ready) {
      const pill = levelUpWithExpPills(player, 'hero', 1);
      if (pill.ok) { player = pill.state; record('全队经验丹', pill.message); }
    }
    for (const id of ids) {
      const cultivation = tryCultivateNode(player, id);
      if (cultivation.ok) {
        const cost = player.currencies.xiuwei - cultivation.state.currencies.xiuwei;
        player = cultivation.state;
        record(`${id}周天吐纳`, cultivation.message, cost);
      }
    }
  }
  function recruit() {
    for (let draw = 0; draw < 3 && player.currencies.ticket > 0; draw++) {
      const pulled = pullGacha(player, 1);
      if (!pulled.ok) break;
      player = pulled.state;
      const item = pulled.items[0]!;
      if (item.kind === 'new') player = autoDeployCompanion(player, item.templateId);
      record('使用现有寻访帖', `${item.name} · ${item.kind}`, 1);
    }
  }
  function arrangeOnce() {
    const others = Object.keys(normalizeFormation(player.formation)).filter(id => id !== 'hero');
    others.sort((a, b) => Number(['tank', 'guard'].includes(getTemplate(b)!.role))
      - Number(['tank', 'guard'].includes(getTemplate(a)!.role)));
    player = { ...player, formation: { hero: 2, ...Object.fromEntries(others.map((id, index) =>
      [id, [1, 7, 8, 9][index] as GridSlot])) } };
    record('一次固定换位', '主角2，优先坦克1，其余7/8/9；不搜索最优阵位');
  }

  if (!fight(1)) {
    grow();
    player = { ...player, formation: prepared.arranged.formation };
    record('首区固定换位', '补齐同行道友吐纳并使用既有首区准备策略');
    if (!fight(1)) return { player, entries, fullPartyEntries, victoryEntries, steps, preparation: prepared.steps };
  }
  entries[2] = player;
  const daily = tryClaimDaily(player);
  if (daily.ok) { player = daily.state; record('领取已有每日补给', daily.message); }
  for (let period = 0; period < 2 && !worldView(player).clearedRegions.includes(3); period++) {
    if (period > 0) {
      const before = getStaminaView(player).current;
      const recovered = syncStamina(player, (player.staminaUpdatedAt ?? Date.now()) + 8 * 60 * 60 * 1000);
      // 模拟时间经过后重设测试时钟锚，以适配默认使用Date.now的开战API；不修改恢复所得数量。
      player = { ...recovered, staminaUpdatedAt: Date.now() };
      record('八小时后返回（时间模拟）', `自然恢复 ${before}→${player.stamina}；没有直接回满`);
    }
    recruit();
    grow();
    rememberParty();
    for (let target = worldFrontier(player); target <= 3; target = worldFrontier(player)) {
      entries[target] ??= player;
      if (fight(target)) continue;
      for (const encounter of listRegionChallenges(player, target).filter(row => !row.finale).slice(0, 2)) {
        fight(target, 'gear_break_wall', encounter.id); grow();
      }
      if (isContentUnlocked(player, 'dungeon', 'tower')) {
        for (let floor = 0; floor < 3 && getStaminaView(player).current >= 5; floor++) {
          const won = fight(null, 'tower'); grow();
          if (!won) break;
        }
      }
      let source = regionalGearRoute(player, target)?.dungeonId ?? 'gear_break_wall';
      for (let run = 0; run < 3 && getStaminaView(player).current >= 10; run++) {
        const won = fight(null, source); grow();
        if (!won) source = 'gear_break_wall'; // 固定可解释的退路；不再重复消耗打不动的新本。
      }
      if (fight(target)) continue;
      arrangeOnce();
      if (!fight(target)) break;
    }
  }
  return { player, entries, fullPartyEntries, victoryEntries, steps, preparation: prepared.steps };
}

export function regionalGrowthJourneyReport(count = 24, legacyThirdPressure = false) {
  const samples = Array.from({ length: count }, (_, index) => {
    const seed = 7 + index * 997, result = regionalGrowthJourney(seed, legacyThirdPressure);
    return { seed, cleared: worldView(result.player).clearedRegions, stamina: result.player.stamina,
      xiuwei: result.player.currencies.xiuwei, tickets: result.player.currencies.ticket,
      party: Object.keys(normalizeFormation(result.player.formation)).map(id => ({
        id, level: getProgress(result.player, id).level, nodes: getProgress(result.player, id).cultivationNodes })),
      preparation: result.preparation, steps: result.steps };
  });
  return { 说明: '固定有限策略、真实引擎/扣费/结算。无指定装备、新卡或胜利；每日补给最多一次。返回显式模拟八小时自然恢复并重设测试时钟锚，不是实际等候或通勤耗时，也不是总体玩家胜率/留存。',
    模式: legacyThirdPressure ? '第三区原压力对照' : '当前规则', 样本数: count, 首区通过: samples.filter(row => row.cleared.includes(1)).length,
    第二区通过: samples.filter(row => row.cleared.includes(2)).length,
    第三区通过: samples.filter(row => row.cleared.includes(3)).length, 样本: samples };
}

if (process.argv[1]?.endsWith('/regionalGrowthJourney.js')) console.log(JSON.stringify(regionalGrowthJourneyReport(), null, 2));
