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
import { ascensionOrderBenchmark, resolveThunderMarkMultipliers } from '../combat/numericalModel.js';
import { applyOuterDaoHooksOnBattle, prepareShadows } from '../traits/shadows.js';
import { prepareTwin } from '../traits/twin.js';
import { applyTribulationMechanicOnBattle } from '../traits/endgameTrials.js';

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
  const thunderMultSet = thunderMarks > 0
    ? resolveThunderMarkMultipliers(thunderMarks, overLevelThunderRelief(state))
    : null;
  const thunderMult = thunderMultSet ? thunderMultSet.pressureMult : 1;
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
  const marks = choice.finale && choice.dangerLevel === 0 ? (choice.thunderMarks ?? 0) : 0;
  const relief = marks > 0 ? overLevelThunderRelief(state) : 0;
  const mult = resolveThunderMarkMultipliers(marks, relief);
  // 1~3 重引雷纹时基于该关自身 0 纹底板按雷纹精确倍率（hpMult/atkMult/defMult）同源放大，
  // 彻底杜绝旧版切到高重基准导致 1~3 重 1 纹暴涨 9.7x~24.2x 悬崖的问题！
  const lowOrderThunder = choice.finale && choice.dangerLevel === 0 && choice.regionOrder <= 3 && marks > 0;
  const battlePressure = lowOrderThunder ? details.pressure / Math.max(0.01, mult.pressureMult) : details.pressure;
  const battle = createBattle(buildPlayerParty(state), state.seed + state.wins + 1000, index, {
    ...createBattleDisplayOpts(state, index), pressure: battlePressure,
    encounterDisplayName: details.title, encounterModifierIds: details.modifierIds,
    rollEncounterModifiers: details.modifierIds === undefined,
  });
  prepareTwin(state, battle);
  prepareShadows(state, battle);
  applyOuterDaoHooksOnBattle(state, battle);
  // 4~10 重关底采用统一单调基准表（ASCENSION_ORDER_BENCHMARKS × mult）；1~3 重引雷纹严格按自身 0 纹底板 × mult，
  // 确保全 1~10 重前后端倍率 100% 同源一致且严格单调！
  const useHighOrderBenchmark = choice.finale && choice.dangerLevel === 0 && choice.regionOrder >= 4;
  if (useHighOrderBenchmark) {
    const staticSpec = ascensionOrderBenchmark(choice.regionOrder);
    battle.tribulationThunderMarks = marks;
    for (const foe of battle.enemy.units) {
      if (foe.rank === 'boss') {
        foe.maxHp = Math.max(foe.maxHp, Math.round(staticSpec.bossHp * mult.hpMult));
        foe.hp = foe.maxHp;
        foe.atk = Math.max(foe.atk, Math.round(staticSpec.bossAtk * mult.atkMult));
        foe.def = Math.max(foe.def, Math.round(staticSpec.bossDef * mult.defMult));
        foe.res = Math.max(foe.res, Math.round(staticSpec.bossDef * mult.defMult));
        foe.shield += Math.round(foe.maxHp * (staticSpec.shieldPct + mult.extraShieldPct));
      } else {
        foe.maxHp = Math.max(foe.maxHp, Math.round(staticSpec.mobHp * mult.hpMult));
        foe.hp = foe.maxHp;
        foe.atk = Math.max(foe.atk, Math.round(staticSpec.mobAtk * mult.atkMult));
        foe.def = Math.max(foe.def, Math.round(staticSpec.bossDef * 0.65 * mult.defMult));
        foe.res = Math.max(foe.res, Math.round(staticSpec.bossDef * 0.65 * mult.defMult));
        if (marks >= 2) foe.shield += Math.round(foe.maxHp * 0.1 * marks);
      }
      if (marks > 0 || choice.regionOrder >= 8) {
        foe.critRating = (foe.critRating ?? 0) + (choice.regionOrder >= 8 ? 14 : 0) + mult.critBonus;
      }
    }
  } else if (lowOrderThunder) {
    battle.tribulationThunderMarks = marks;
    for (const foe of battle.enemy.units) {
      foe.maxHp = Math.max(1, Math.round(foe.maxHp * mult.hpMult));
      foe.hp = foe.maxHp;
      foe.atk = Math.max(1, Math.round(foe.atk * mult.atkMult));
      foe.def = Math.max(1, Math.round(foe.def * mult.defMult));
      foe.res = Math.max(1, Math.round(foe.res * mult.defMult));
      if (foe.rank === 'boss') {
        foe.shield += Math.round(foe.maxHp * mult.extraShieldPct);
      } else if (marks >= 2) {
        foe.shield += Math.round(foe.maxHp * 0.08 * marks);
      }
      foe.critRating = (foe.critRating ?? 0) + mult.critBonus;
    }
  }
  // 真实挂载十重破劫劫主反制机制（铁壁/荆棘毒壳/生泉自愈/蜂巢影潮/裂魂抽气/玄盾叠浪/残血狂暴/万毒侵脉/绝域反噬/万法终劫）
  if (choice.finale && choice.dangerLevel === 0) {
    applyTribulationMechanicOnBattle(battle, choice.regionOrder);
  }
  return battle;
}
