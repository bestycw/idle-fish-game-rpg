import type { BattleState, PlayerState } from '../shared/types.js';
import { createBattle } from '../combat/combat.js';
import { buildPlayerParty } from '../formation/formation.js';
import { grantDeployedBattleExp } from '../reward/battleExp.js';
import { isContentUnlocked } from '../chapter/progress.js';
import { trySpendStamina } from '../stamina/stamina.js';
import { expToNextLevel, getProgress, grantCurrency } from '../character/growth.js';
import { grantRecruitChallengeProgress } from '../reward/recruitProgress.js';
import { realmExpPillFor } from '../reward/expPills.js';
import { transactItems } from '../items/ledger.js';
import { deployedHasT3 } from '../equipment/loadout.js';
import { localDayKey } from './dailyClaim.js';
import { ENCOUNTERS } from './encounters.js';
import { climbTower, getTowerFloor, isTowerMilestone, xiuweiForFloor } from './tower.js';
import { applyOuterDaoHooksOnBattle, prepareShadows } from '../traits/shadows.js';
import { prepareTwin } from '../traits/twin.js';

const PATTERNS = [
  { encounterId: 'gate_skirmish', title: '守门试锋', hint: '前锋练手；先让输出有机会完整出手。' },
  { encounterId: 'wall', title: '坚盾关', hint: '盾手承伤，破甲与集中输出更有效。' },
  { encounterId: 'archers', title: '落矢关', hint: '箭手威胁脆弱成员，检查同列与站位。' },
  { encounterId: 'raiders', title: '疾袭关', hint: '速攻与控场；不要让脆弱成员集中吃同一形状攻击。' },
  { encounterId: 'boss_wall', title: '守关试炼', hint: '五层守关：护盾与厚甲，需要持续输出或破盾解法。' },
  { encounterId: 'gate_skirmish', title: '破阵试锋', hint: '敌阵压迫加重，善用前排护卫替后排分摊伤害。' },
  { encounterId: 'wall', title: '镇岳重壁', hint: '厚甲成阵，破盾与持续异常可撕开缺口。' },
  { encounterId: 'archers', title: '惊鸿箭雨', hint: '后排暗箭频发，切后或叠盾方能稳住血线。' },
  { encounterId: 'raiders', title: '暗影奇袭', hint: '敌军提速突进，留好控场与护盾反打。' },
  { encounterId: 'boss_wall', title: '登阶镇守', hint: '十层登阶守关：综合检验九宫阵型与灵器强度。' },
] as const;

export function towerStage(floor: number) {
  if (!Number.isSafeInteger(floor) || floor < 1 || floor >= Number.MAX_SAFE_INTEGER) {
    throw new RangeError('修炼塔层数无效。');
  }
  const pattern = PATTERNS[(floor - 1) % PATTERNS.length]!;
  const encounterIndex = ENCOUNTERS.findIndex(e => e.id === pattern.encounterId);
  const basePressure = floor <= 1 ? 0.93 : 0.88 + floor * 0.16 + (floor > 4 ? (floor - 4) * 0.08 : 0);
  // 30 层之上无尽天劫域敌压陡峭攀升，确保筑基/金丹/元婴各有真实攻坚梯度而非无脑直通 68+ 层
  const endlessBoost = floor > 30 ? 0.18 * Math.pow(floor - 30, 1.45) : 0;
  const highModifiers =
    floor > 30 && floor % 10 === 0
      ? (['spirit_surge', 'frontline_pressure', 'qi_overflow'] as const).slice(0, 2)
      : floor <= 5
        ? []
        : [(['spirit_surge', 'frontline_pressure', 'qi_overflow'] as const)[floor % 3]!];
  return {
    ...pattern,
    floor,
    encounterIndex,
    milestone: isTowerMilestone(floor),
    pressure: Number((basePressure + endlessBoost).toFixed(3)),
    xiuwei: xiuweiForFloor(floor),
    modifierIds: [...highModifiers],
  };
}

/** 敌人强度只跟层数；不跟玩家战力、地区或装备漂移。 */
export function buildTowerBattle(state: PlayerState): BattleState {
  const stage = towerStage(getTowerFloor(state));
  const battle: BattleState = { ...createBattle(buildPlayerParty(state), state.seed + state.wins + stage.floor * 71, stage.encounterIndex,
    { pressure: stage.pressure, encounterModifierIds: stage.modifierIds,
      encounterDisplayName: `修炼塔 · 第${stage.floor}层 · ${stage.title}` }), towerFloor: stage.floor };
  prepareTwin(state, battle);
  prepareShadows(state, battle);
  applyOuterDaoHooksOnBattle(state, battle);
  return battle;
}

/** 只结算本次尚未通关层。重复发奖由战斗会话的settled标记阻止。 */
export function grantTowerVictory(state: PlayerState, floor: number) {
  if (floor !== getTowerFloor(state) || !Number.isSafeInteger(floor)) return null;
  const reward = climbTower(state);
  let nextState: PlayerState = { ...reward.state, wins: state.wins + 1 };
  const hero = getProgress(nextState, 'hero');
  const stepExp = expToNextLevel(hero.level, hero.breakthroughTier);
  const legacyExp = Math.round(18 + floor * 4 + (floor > 30 ? Math.pow(floor - 30, 1.35) * 6 : 0));
  // V22.1 G3：前 15 级低层守恒开荒平衡，Lv.16+ 或 10 层以上激活千级自适应经验（单层稳涨 0.7~2.0 级）
  const useAdaptive = hero.level > 15 || floor > 10;
  const adaptiveExp = useAdaptive ? Math.round(stepExp * (0.65 + Math.min(1.35, floor * 0.025))) : 0;
  const expGain = Math.max(legacyExp, adaptiveExp);
  let milestonePill: { itemId: string; label: string; count: number } | undefined;
  if (reward.milestone && (hero.level > 15 || floor >= 10)) {
    const pill = realmExpPillFor(hero.breakthroughTier, hero.level);
    const tx = transactItems(nextState, { gain: [{ itemId: pill.id, count: 2 }] });
    if (tx.ok) {
      nextState = tx.state;
      milestonePill = { itemId: pill.id, label: pill.label, count: 2 };
    }
  }
  const experience = grantDeployedBattleExp(nextState, expGain);
  return { ...reward, state: experience.state, perMember: expGain, partyRows: experience.partyRows, milestonePill };
}

export function towerRevisitReward(state: PlayerState): number {
  const cleared = getTowerFloor(state) - 1;
  return cleared > 0 ? Math.round(xiuweiForFloor(cleared) * .65 * (deployedHasT3(state, 'fx_tower_xp') ? 1.1 : 1)) : 0;
}

/** 修炼塔每日复修上限（防无尽塔靠 5 体力一键复修无限刷修为印级） */
export const TOWER_MAX_REVISIT_PER_DAY = 3;

export function getTowerRevisitRemaining(state: PlayerState, now = Date.now()): number {
  const today = localDayKey(now);
  const used = state.towerRevisitDay === today ? Math.max(0, state.towerRevisitCount ?? 0) : 0;
  return Math.max(0, TOWER_MAX_REVISIT_PER_DAY - used);
}

/** 已通关层的主动补给；不推进纪录、不再发守关星尘或装备（日限 3 次）。 */
export function revisitTower(
  state: PlayerState,
  now = Date.now(),
): { ok: boolean; state: PlayerState; message: string; gainedXiuwei: number } {
  if (!isContentUnlocked(state, 'dungeon', 'tower') || getTowerFloor(state) <= 1) {
    return { ok: false, state, message: '先击败第一层守敌，再开启复修。', gainedXiuwei: 0 };
  }
  if (state.battleSession?.phase === 'running') return { ok: false, state, message: '请先完成当前战斗。', gainedXiuwei: 0 };
  const today = localDayKey(now);
  const used = state.towerRevisitDay === today ? Math.max(0, state.towerRevisitCount ?? 0) : 0;
  if (used >= TOWER_MAX_REVISIT_PER_DAY) {
    return {
      ok: false,
      state,
      message: `今日修炼塔复修已达上限（${TOWER_MAX_REVISIT_PER_DAY}/${TOWER_MAX_REVISIT_PER_DAY} 次），明日重置。`,
      gainedXiuwei: 0,
    };
  }
  const spend = trySpendStamina(state, 5);
  if (!spend.ok) return { ...spend, gainedXiuwei: 0 };
  const amount = towerRevisitReward(spend.state);
  const withXiuwei = grantCurrency(spend.state, 'xiuwei', amount);
  const recruit = grantRecruitChallengeProgress(withXiuwei, 5);
  const next = recruit.state;
  const nextUsed = used + 1;
  const ticketBit = recruit.tickets > 0 ? ` · 历练赠帖 +${recruit.tickets}` : '';
  return {
    ok: true,
    state: {
      ...next,
      seed: next.seed + 1,
      towerRevisitDay: today,
      towerRevisitCount: nextUsed,
    },
    message: `复修第${getTowerFloor(state) - 1}层，修为 +${amount}${ticketBit}（今日 ${nextUsed}/${TOWER_MAX_REVISIT_PER_DAY}）；通层纪录不变。`,
    gainedXiuwei: amount,
  };
}
