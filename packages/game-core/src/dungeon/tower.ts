import { grantCurrency } from '../character/growth.js';
import { deployedHasT3 } from '../equipment/loadout.js';
import type { PlayerState } from '../shared/types.js';

/** 当前层数（从 1 起）；缺省按 1 */
export function getTowerFloor(state: PlayerState): number {
  const floor = Math.floor(state.towerFloor ?? 1);
  return Number.isSafeInteger(floor) && floor > 0 && floor < Number.MAX_SAFE_INTEGER ? floor : 1;
}

/** 打通第 floor 层的修为产出（1~30 层保底曲线，30 层之上无尽天劫域平滑平方根递进，防修为通胀核爆） */
export function xiuweiForFloor(floor: number): number {
  const f = Math.max(1, floor);
  const base = 10 + f * 3;
  const endlessBonus = f > 30 ? Math.round(Math.sqrt(f - 30) * 16) : 0;
  return base + endlessBonus;
}

/** 每 N 层里程碑额外命缘币 */
export const TOWER_MILESTONE_EVERY = 5;
/** 里程碑命缘币（替代旧版星尘，纳入五大核心资源闭环） */
export const TOWER_MILESTONE_FATE_TOKENS = 25;
/** @deprecated 兼容导出 */
export const TOWER_MILESTONE_STARDUST = TOWER_MILESTONE_FATE_TOKENS;

export function isTowerMilestone(floor: number): boolean {
  return floor > 0 && floor % TOWER_MILESTONE_EVERY === 0;
}

export type ClimbTowerResult = {
  ok: true;
  state: PlayerState;
  /** 刚打通的层号 */
  clearedFloor: number;
  gainedXiuwei: number;
  gainedFateTokens: number;
  /** @deprecated 保留字段为 0，不再产出旧货币星尘 */
  gainedStardust: number;
  /** 打完后的下一层 */
  nextFloor: number;
  milestone: boolean;
};

/**
 * 爬塔薄壳：不进战斗，直接结算一层修为并推进层数。
 * 每 5 层额外发放统一命缘币。
 */
export function climbTower(state: PlayerState): ClimbTowerResult {
  const clearedFloor = getTowerFloor(state);
  const gainedXiuwei = Math.round(
    xiuweiForFloor(clearedFloor) * (deployedHasT3(state, 'fx_tower_xp') ? 1.1 : 1),
  );
  const milestone = isTowerMilestone(clearedFloor);
  const gainedFateTokens = milestone ? TOWER_MILESTONE_FATE_TOKENS : 0;
  const nextFloor = clearedFloor + 1;
  let next = grantCurrency(state, 'xiuwei', gainedXiuwei);
  if (gainedFateTokens > 0) next = grantCurrency(next, 'fateToken', gainedFateTokens);
  next = {
    ...next,
    towerFloor: nextFloor,
    seed: next.seed + 1,
  };
  return {
    ok: true,
    state: next,
    clearedFloor,
    gainedXiuwei,
    gainedFateTokens,
    gainedStardust: 0,
    nextFloor,
    milestone,
  };
}
