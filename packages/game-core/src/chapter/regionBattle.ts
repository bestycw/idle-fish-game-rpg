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
  const thunderMult = thunderSpec
    ? Math.max(1.0, thunderSpec.pressureMult * (1 - overLevelThunderRelief(state)))
    : 1;
  const pressure = basePressure * calibration * thunderMult;
  const environmentIds = modifierIds ?? rollEncounterModifiers(state.seed + state.wins + 1000);
  const thunderBit = thunderSpec ? ` · ${thunderSpec.label}` : '';
  return { stamina: danger > 0 ? REGION_DANGER_STAMINA : 0, rules, modifierIds, environmentIds, pressure, thunderMarks,
    title: `${WORLD_REGIONS.find(region => region.order === choice.regionOrder)!.name}${thunderBit} · ${danger ? `险境${danger} · ` : ''}${choice.title}` };
}

/**
 * 破劫 4~10 重纯静态首领标定表（平滑衔接 3→4 重 2.6× 递进，告别 6.6× 断崖；全程按固定境界锚定零橡皮筋反噬！）。
 * 1~3 重保持原有单测标定不动。
 */
const STATIC_FINALE_SPECS: Record<
  number,
  { bossHp: number; bossAtk: number; bossDef: number; mobHp: number; mobAtk: number; shieldPct: number }
> = {
  4: { bossHp: 4600, bossAtk: 310, bossDef: 120, mobHp: 1650, mobAtk: 210, shieldPct: 0.14 },
  5: { bossHp: 13500, bossAtk: 520, bossDef: 220, mobHp: 4800, mobAtk: 340, shieldPct: 0.15 },
  6: { bossHp: 20500, bossAtk: 820, bossDef: 320, mobHp: 7200, mobAtk: 520, shieldPct: 0.16 },
  7: { bossHp: 52000, bossAtk: 1280, bossDef: 520, mobHp: 18000, mobAtk: 800, shieldPct: 0.16 },
  8: { bossHp: 96000, bossAtk: 1850, bossDef: 760, mobHp: 33000, mobAtk: 1150, shieldPct: 0.16 },
  9: { bossHp: 155000, bossAtk: 2550, bossDef: 1040, mobHp: 54000, mobAtk: 1550, shieldPct: 0.16 },
  10: { bossHp: 230000, bossAtk: 3300, bossDef: 1320, mobHp: 80000, mobAtk: 2050, shieldPct: 0.15 },
};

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
  // 4~10 重关底采用纯静态境界表标定：破境/换装永远严格变快变强，零橡皮筋追踪、零等级断崖！
  const staticSpec =
    choice.finale && choice.dangerLevel === 0 ? STATIC_FINALE_SPECS[choice.regionOrder] : undefined;
  if (staticSpec) {
    const marks = choice.thunderMarks ?? 0;
    const hpMult = 1 + marks * 0.16;
    const atkMult = 1 + marks * 0.11;
    const defMult = 1 + marks * 0.08;
    for (const foe of battle.enemy.units) {
      if (foe.rank === 'boss') {
        foe.maxHp = Math.max(foe.maxHp, Math.round(staticSpec.bossHp * hpMult));
        foe.hp = foe.maxHp;
        foe.atk = Math.max(foe.atk, Math.round(staticSpec.bossAtk * atkMult));
        foe.def = Math.max(foe.def, Math.round(staticSpec.bossDef * defMult));
        foe.res = Math.max(foe.res, Math.round(staticSpec.bossDef * defMult));
        foe.shield += Math.round(foe.maxHp * (staticSpec.shieldPct + marks * 0.03));
      } else {
        foe.maxHp = Math.max(foe.maxHp, Math.round(staticSpec.mobHp * hpMult));
        foe.hp = foe.maxHp;
        foe.atk = Math.max(foe.atk, Math.round(staticSpec.mobAtk * atkMult));
        foe.def = Math.max(foe.def, Math.round(staticSpec.bossDef * 0.65 * defMult));
        foe.res = Math.max(foe.res, Math.round(staticSpec.bossDef * 0.65 * defMult));
      }
      if (marks > 0 || choice.regionOrder >= 8) {
        foe.critRating = (foe.critRating ?? 0) + (choice.regionOrder >= 8 ? 14 : 0) + marks * 14;
      }
    }
  }
  // 真实挂载十重破劫劫主反制机制（铁壁/荆棘毒壳/生泉自愈/蜂巢影潮/裂魂抽气/玄盾叠浪/残血狂暴/万毒侵脉/绝域反噬/万法终劫）
  if (choice.finale && choice.dangerLevel === 0) {
    applyTribulationMechanicOnBattle(battle, choice.regionOrder);
  }
  return battle;
}
