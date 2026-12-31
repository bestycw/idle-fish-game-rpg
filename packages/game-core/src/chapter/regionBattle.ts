import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { encounterIndexFromId } from './battleWaves.js';
import { chapterBattlePressure } from './ch1TeachGate.js';
import { mainlineStoryPressure } from './bands.js';
import { activeRegionChallenge, type RegionChallenge } from './region.js';
import { REGION_DANGER_STAMINA, WORLD_REGIONS } from './world.js';
import { rollEncounterModifiers } from '../dungeon/encounterModifiers.js';
import { createBattleDisplayOpts } from '../dungeon/resolveEncounterDisplay.js';
import type { PlayerState } from '../shared/types.js';
import { DANGER_PRESSURE_MULT, regionDangerRules } from './dangerRules.js';
import { overLevelThunderRelief, thunderSpecForMarks } from './daoOpen.js';
import { applyOuterDaoHooksOnBattle, prepareShadows } from '../traits/shadows.js';
import { prepareTwin } from '../traits/twin.js';

/** 开荒首领局部标定；回访相同，绝不读取玩家强度或失败次数。 */
export const FIRST_REGION_BOSS_PRESSURE_MULT = .8;
/** 第三区首领的成长接缝；普通遭遇、其他地区和险境仍使用原强度。 */
export const THIRD_REGION_BOSS_PRESSURE_MULT = .85;

export function regionChallengeDetails(state: PlayerState, choice: RegionChallenge) {
  const danger = choice.dangerLevel;
  const thunderMarks = danger === 0 && choice.finale ? (choice.thunderMarks ?? 0) : 0;
  const thunderSpec = thunderMarks > 0 ? thunderSpecForMarks(thunderMarks) : null;
  const rules = danger > 0
    ? regionDangerRules(choice.regionOrder, danger)
    : thunderMarks > 0
      ? regionDangerRules(choice.regionOrder, thunderMarks)
      : [];
  const modifierIds = danger === 0 && thunderMarks === 0 ? undefined : rules.map(rule => rule.id);
  const basePressure = danger > 0
    ? mainlineStoryPressure(choice.regionOrder - 1, choice.regionOrder) * DANGER_PRESSURE_MULT[danger - 1]!
    : chapterBattlePressure({ ...state, regionChallenge: { regionOrder: choice.regionOrder, nodeId: choice.nodeId,
        waveIndex: choice.waveIndex, finale: choice.finale }, chapterNodeIndex: choice.nodeIndex, chapterBattleWaveIndex: choice.waveIndex });
  const calibration = danger === 0 && choice.finale
    ? choice.regionOrder === 1 ? FIRST_REGION_BOSS_PRESSURE_MULT
      : choice.regionOrder === 3 ? THIRD_REGION_BOSS_PRESSURE_MULT : 1 : 1;
  const thunderMult = thunderSpec
    ? Math.max(1.0, thunderSpec.pressureMult * (1 - overLevelThunderRelief(state)))
    : 1;
  const pressure = basePressure * calibration * thunderMult;
  const environmentIds = modifierIds ?? rollEncounterModifiers(state.seed + state.wins + 1000);
  const thunderBit = thunderSpec ? ` · ${thunderSpec.label}` : '';
  return { stamina: danger > 0 ? REGION_DANGER_STAMINA : 0, rules, modifierIds, environmentIds, pressure, thunderMarks,
    title: `${WORLD_REGIONS.find(region => region.order === choice.regionOrder)!.name}${thunderBit} · ${danger ? `险境${danger} · ` : ''}${choice.title}` };
}

/** 战前和开战共用。危险档阵容/环境不因胜场、采集或刷新改变。 */
export function buildRegionBattle(state: PlayerState) {
  const choice = activeRegionChallenge(state);
  if (!choice) return null;
  const details = regionChallengeDetails(state, choice);
  const index = encounterIndexFromId(choice.encounterId);
  const battle = createBattle(buildPlayerParty(state), state.seed + state.wins + 1000, index, {
    ...createBattleDisplayOpts(state, index), pressure: details.pressure,
    encounterDisplayName: details.title, encounterModifierIds: details.modifierIds,
    rollEncounterModifiers: details.modifierIds === undefined,
  });
  prepareTwin(state, battle);
  prepareShadows(state, battle);
  applyOuterDaoHooksOnBattle(state, battle);
  // 修正破劫七重伏弓首领血量低于五/六重的倒挂（不改动第一章伏弓开荒底稿）
  if (choice.regionOrder === 7 && choice.finale && choice.dangerLevel === 0) {
    for (const foe of battle.enemy.units) {
      if (foe.rank === 'boss') {
        foe.maxHp = Math.round(foe.maxHp * 2.5);
        foe.hp = foe.maxHp;
        foe.def = Math.round(foe.def * 1.35);
      }
    }
  }
  return battle;
}
