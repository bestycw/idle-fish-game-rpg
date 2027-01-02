import { grantCurrency } from '../character/growth.js';
import { deployedHasT3 } from '../equipment/loadout.js';
import { grantFreeTicket } from '../reward/grantFreeTicket.js';
import type { PlayerState } from '../shared/types.js';

/** 当前层数（从 1 起）；缺省按 1 */
export function getTowerFloor(state: PlayerState): number {
  const floor = Math.floor(state.towerFloor ?? 1);
  return Number.isSafeInteger(floor) && floor > 0 && floor < Number.MAX_SAFE_INTEGER ? floor : 1;
}

/** 打通第 floor 层的修为产出（1~30 层厚实收益防 5 体力只得 13 修为挫败，30 层之上平滑平方根递进） */
export function xiuweiForFloor(floor: number): number {
  const f = Math.max(1, floor);
  const base = 24 + f * 6;
  const endlessBonus = f > 30 ? Math.round(Math.sqrt(f - 30) * 18) : 0;
  return base + endlessBonus;
}

/** 每 N 层里程碑赠整张寻访帖（V25 取消寻访缘分碎片） */
export const TOWER_MILESTONE_EVERY = 5;
export const TOWER_MILESTONE_TICKETS = 1;
/** @deprecated 保留导出兼容为 0 */
export const TOWER_MILESTONE_FATE_TOKENS = 0;

export function isTowerMilestone(floor: number): boolean {
  return floor > 0 && floor % TOWER_MILESTONE_EVERY === 0;
}

export type ClimbTowerResult = {
  ok: true;
  state: PlayerState;
  /** 刚打通的层号 */
  clearedFloor: number;
  gainedXiuwei: number;
  gainedTickets: number;
  /** @deprecated 保留字段为 0 */
  gainedFateTokens: number;
  /** @deprecated 保留字段为 0，不再产出旧货币星尘 */
  gainedStardust: number;
  /** 打完后的下一层 */
  nextFloor: number;
  milestone: boolean;
};

/**
 * 爬塔薄壳：不进战斗，直接结算一层修为并推进层数。
 * 每 5 层额外发放整张寻访帖。
 */
export function climbTower(state: PlayerState): ClimbTowerResult {
  const clearedFloor = getTowerFloor(state);
  const gainedXiuwei = Math.round(
    xiuweiForFloor(clearedFloor) * (deployedHasT3(state, 'fx_tower_xp') ? 1.1 : 1),
  );
  const milestone = isTowerMilestone(clearedFloor);
  const gainedTickets = milestone ? TOWER_MILESTONE_TICKETS : 0;
  const nextFloor = clearedFloor + 1;
  let next = grantCurrency(state, 'xiuwei', gainedXiuwei);
  if (gainedTickets > 0) next = grantFreeTicket(next, gainedTickets, 'tower_milestone');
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
    gainedTickets,
    gainedFateTokens: 0,
    gainedStardust: 0,
    nextFloor,
    milestone,
  };
}
