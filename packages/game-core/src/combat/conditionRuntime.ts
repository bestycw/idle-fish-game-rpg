import type { BattleState, ConditionAffix, UnitRuntime } from '../shared/types.js';
import { rowOf } from '../formation/grid.js';
import { getStatusDef } from './statusFx.js';
import { canAct, isLiving } from './lifecycle.js';
import {
  CONDITION_OUTGOING_CAP,
  CONDITION_TAKEN_CAP,
} from '../equipment/catalog/conditions.js';

export type HitKind = 'attack' | 'skill' | 'equipment';

const TEMPO_BONUS_KEY = 'tempoBonusPct';
const TEMPO_CONSUMED_KEY = 'tempoBonusConsumed';
const TEMPO_MOMENTUM_KEY = 'tempoMomentumPct';
const TEMPO_FINALE_KEY = 'tempoFinalePct';
const TEMPO_STACKS_KEY = 'tempoStacks';
const MAX_MOMENTUM_STACKS = 4;

export type TempoBonus = {
  total: number;
  momentum: number;
  finale: number;
  stacks: number;
};

function conditionValue(actor: UnitRuntime, id: ConditionAffix['defId']): number {
  return Math.max(0, ...((actor.conditionAffixes ?? [])
    .filter((c) => c.defId === id)
    .map((c) => c.value)));
}

/** 迟钝只改变运行态身法，不回写角色成长底值。 */
export function conditionSpeedMultiplier(conditions: ConditionAffix[] | undefined): number {
  return (conditions ?? []).some((c) => c.defId === 'dull') ? 0.5 : 1;
}

/** 在一次正式行动开始时锁定本轮蓄势，避免群攻逐目标重复计算。 */
export function prepareTempoAction(state: BattleState, actor: UnitRuntime): void {
  const momentum = conditionValue(actor, 'momentum');
  const dull = conditionValue(actor, 'dull');
  if (!momentum && !dull) return;

  const all = [...state.player.units, ...state.enemy.units];
  const actedBodies = all.filter((unit) =>
    unit.uid !== actor.uid &&
    !unit.shadeOf &&
    !unit.weaponSpiritOf &&
    state.actedUids.includes(unit.uid),
  ).length;
  const stacks = Math.min(MAX_MOMENTUM_STACKS, actedBodies);
  const momentumPct = stacks * momentum;
  const remainingCanAct = all.some((unit) =>
    unit.uid !== actor.uid &&
    isLiving(unit) &&
    !unit.shadeOf &&
    !unit.weaponSpiritOf &&
    !state.actedUids.includes(unit.uid) &&
    canAct(unit),
  );
  const terminalPct = dull > 0 && actedBodies > 0 && !remainingCanAct ? dull : 0;
  actor.t3State = {
    ...(actor.t3State ?? {}),
    [TEMPO_BONUS_KEY]: momentumPct + terminalPct,
    [TEMPO_MOMENTUM_KEY]: momentumPct,
    [TEMPO_FINALE_KEY]: terminalPct,
    [TEMPO_STACKS_KEY]: stacks,
    [TEMPO_CONSUMED_KEY]: false,
  };
}

/** 只让本次主动攻击/技能的第一段伤害消费蓄势。 */
export function consumeTempoBonus(actor: UnitRuntime, kind: HitKind): TempoBonus {
  const empty = { total: 0, momentum: 0, finale: 0, stacks: 0 };
  if (kind === 'equipment' || !actor.t3State) return empty;
  if (actor.t3State[TEMPO_CONSUMED_KEY]) return empty;
  const read = (key: string) => {
    const value = Number(actor.t3State?.[key] ?? 0);
    return Number.isFinite(value) ? Math.max(0, value) : 0;
  };
  actor.t3State[TEMPO_CONSUMED_KEY] = true;
  return {
    total: read(TEMPO_BONUS_KEY),
    momentum: read(TEMPO_MOMENTUM_KEY),
    finale: read(TEMPO_FINALE_KEY),
    stacks: Math.floor(read(TEMPO_STACKS_KEY)),
  };
}

function activeDebuff(target: UnitRuntime): boolean {
  return target.statuses.some((s) => {
    if (s.remaining <= 0) return false;
    const def = getStatusDef(s.statusId);
    return def?.kind === 'debuff' || def?.kind === 'cc';
  });
}

function outgoingValue(cond: ConditionAffix, ctx: {
  kind: HitKind;
  actor: UnitRuntime;
  target: UnitRuntime;
}): number {
  switch (cond.defId) {
    case 'skill_power':
      return ctx.kind === 'skill' ? cond.value : 0;
    case 'basic_attack':
      return ctx.kind === 'attack' ? cond.value : 0;
    case 'vs_front':
      return rowOf(ctx.target.slot) === 'front' ? cond.value : 0;
    case 'vs_back':
      return rowOf(ctx.target.slot) === 'back' ? cond.value : 0;
    case 'vs_healthy':
      return ctx.target.maxHp > 0 && ctx.target.hp / ctx.target.maxHp >= 0.8 ? cond.value : 0;
    case 'vs_wounded':
      return ctx.target.maxHp > 0 && ctx.target.hp / ctx.target.maxHp <= 0.35 ? cond.value : 0;
    case 'vs_status':
      return activeDebuff(ctx.target) ? cond.value : 0;
    case 'while_shielded':
      return ctx.actor.shield > 0 ? cond.value : 0;
    case 'momentum':
    case 'dull':
      return 0;
    default:
      return 0;
  }
}

export function conditionOutgoingMult(
  actor: UnitRuntime,
  target: UnitRuntime,
  kind: HitKind,
  extra = 0,
): number {
  let sum = Math.max(0, extra);
  for (const c of actor.conditionAffixes ?? []) {
    sum += outgoingValue(c, { kind, actor, target });
  }
  return 1 + Math.min(CONDITION_OUTGOING_CAP, sum);
}

export function conditionHealMult(actor: UnitRuntime): number {
  let sum = 0;
  for (const c of actor.conditionAffixes ?? []) {
    if (c.defId === 'skill_power') sum += c.value;
  }
  return 1 + Math.min(CONDITION_OUTGOING_CAP, sum);
}

export function conditionIncomingMult(
  target: UnitRuntime,
  attacker: UnitRuntime,
): number {
  let takenReduce = 0;
  let fromBack = 0;
  for (const c of target.conditionAffixes ?? []) {
    if (c.defId === 'dmg_taken_reduce') takenReduce = Math.max(takenReduce, c.value);
    if (c.defId === 'dmg_taken_from_back' && rowOf(attacker.slot) === 'back') {
      fromBack = Math.max(fromBack, c.value);
    }
  }
  takenReduce = Math.min(CONDITION_TAKEN_CAP, takenReduce);
  return (1 - takenReduce) * (1 - fromBack);
}
