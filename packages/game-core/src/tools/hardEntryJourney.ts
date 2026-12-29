/** 冻结的真实第三区存档 → 有限普通积累/困难尝试；没有额外发装或强制胜利。 */
import {
  autoEquipBest, buildBagTrialOpening, buildRegionBattle, buildTowerBattle, clearBattleSession,
  getProgress, getStaminaView, levelUpWithExpPills,
  listRegionChallenges, normalizeFormation, pickUnlockedEncounterIndex, previewPillLevelUp,
  runAutoBattle, selectRegionChallenge, settleBattleSession, startBattleSession, syncStamina,
  tryCultivateNode, tryStarUp, worldView, canWearEquipment,
  type PlayerState,
} from '../index.js';

export function hardEntryJourney(initial: PlayerState) {
  let player = { ...structuredClone(initial), staminaUpdatedAt: Date.now() }, serial = 0;
  const steps: { activity: string; result: string; stamina: number; xiuwei: number;
    drops: { id: string; name: string; level: number; rarity: string; wearable: boolean }[]; equipped: number }[] = [];
  const record = (activity: string, result: string, drops: typeof steps[number]['drops'] = [], equipped = 0) =>
    steps.push({ activity, result, stamina: getStaminaView(player).current, xiuwei: player.currencies.xiuwei, drops, equipped });
  const victoryEntries: Partial<Record<string, PlayerState>> = {};
  function grow() {
    for (const id of Object.keys(normalizeFormation(player.formation))) {
      const star = tryStarUp(player, id);
      if (star.ok) { player = star.state; record(`${id}升星`, star.message); }
      if (previewPillLevelUp(player, id, 1).ready) {
        const pill = levelUpWithExpPills(player, id, 1);
        if (pill.ok) { player = pill.state; record(`${id}经验丹`, pill.message); }
      }
      const trained = tryCultivateNode(player, id);
      if (trained.ok) { player = trained.state; record(`${id}修炼`, trained.message); }
    }
  }
  function fight(id: string) {
    const selected = id === 'region4'
      ? selectRegionChallenge(player, listRegionChallenges(player, 4).find(row => row.finale)!.id)! : player;
    const battle = id === 'region4' ? buildRegionBattle(selected)! : id === 'tower' ? buildTowerBattle(selected)
      : buildBagTrialOpening(selected, id, pickUnlockedEncounterIndex(selected, id, selected.encounterIndex));
    if (!battle) { record(id, '未开放'); return false; }
    const key = `hard-entry-${initial.seed}-${serial++}`;
    const opened = startBattleSession(selected, battle, { id: key, source: id === 'region4' ? 'chapter' : 'dungeon',
      dungeonId: id === 'region4' ? 'gear_break_wall' : id, returnTo: 'hub' });
    if (!opened.ok) { record(id, opened.message); return false; }
    const session = opened.state.battleSession!;
    const result = runAutoBattle(session.battle, session.seed);
    if (result.status === 'won') victoryEntries[id] = selected;
    const settled = settleBattleSession(opened.state, result, key).state;
    const loot = settled.battleSession!.settlement!;
    const drops = [loot.equipment, ...loot.bonusEquipment].filter(item => item != null).map(item => ({
      id: item.id, name: item.name, level: item.itemLevel, rarity: item.rarity,
      wearable: Object.keys(normalizeFormation(settled.formation)).some(member =>
        canWearEquipment(item, getProgress(settled, member).breakthroughTier)),
    }));
    player = clearBattleSession(settled);
    let equipped = 0;
    for (const member of Object.keys(normalizeFormation(player.formation))) {
      const dressed = autoEquipBest(player, member); player = dressed.state; equipped += dressed.changed;
    }
    record(id, result.status, drops, equipped);
    return result.status === 'won';
  }
  for (let period = 0; period < 2 && !worldView(player).clearedRegions.includes(4); period++) {
    const before = getStaminaView(player).current;
    const recovered = syncStamina(player, (player.staminaUpdatedAt ?? Date.now()) + 8 * 60 * 60 * 1000);
    player = { ...recovered, staminaUpdatedAt: Date.now() };
    record('八小时后返回（时间模拟）', `${before}→${player.stamina}，自然恢复、随后重设测试时钟锚`);
    for (let floor = 0; floor < 3 && getStaminaView(player).current >= 5; floor++) {
      if (!fight('tower')) break;
      grow();
    }
    for (let run = 0; run < 4 && getStaminaView(player).current >= 10; run++) {
      fight(run % 2 ? 'gear_spirit_gate' : 'gear_shield_vault'); grow();
    }
    for (const source of ['gear_wall_hard', 'gear_raider_hard', 'gear_arrow_hard']) {
      if (getStaminaView(player).current < 11) break;
      const won = fight(source); grow();
      if (!won) break;
    }
    if (fight('region4')) break;
  }
  return { player, steps, victoryEntries,
    hardWins: steps.filter(step => step.activity.endsWith('_hard') && step.result === 'won').length,
    gearDrops: steps.flatMap(step => step.drops).length,
    wearableDrops: steps.flatMap(step => step.drops).filter(drop => drop.wearable).length,
    equipChanges: steps.reduce((sum, step) => sum + step.equipped, 0) };
}
