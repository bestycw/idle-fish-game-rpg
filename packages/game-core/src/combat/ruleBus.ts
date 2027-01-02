import type { BattleEvent, BattleState, UnitRuntime } from '../shared/types.js';
import { isLiving } from './lifecycle.js';

/** 跨机制连携最大深度（允许 A→B→C 三段接力，阻断无限递归）。 */
export const MAX_CHAIN_DEPTH = 3;

/** 每深入一层连携的衰减系数：1段 100% / 2段 75% / 3段 50%。 */
export const CHAIN_DECAY_FACTORS = [1, 0.75, 0.5] as const;

export type RuleSourceKind =
  | 'skill'
  | 'soul_aspect'
  | 'equip_t3'
  | 'relic'
  | 'dao_art'
  | 'dao_resonance'
  | 'legacy'
  | 'field';

export type RuleTrigger =
  | 'on_turn_start'
  | 'on_skill_cast'
  | 'on_shield_break'
  | 'on_direct_hit'
  | 'on_crit'
  | 'on_overheal'
  | 'on_shadow_vanish'
  | 'on_shadow_recall'
  | 'on_shadow_guard'
  | 'on_unit_kill'
  | 'on_ally_revive'
  | 'on_poison_apply'
  | 'on_dot_apply'
  | 'on_ally_shield_break'
  | 'on_pursuit'
  | 'on_ally_attacked'
  | 'on_heal_share'
  | 'on_turn_end';

export interface RuleBusActions {
  emit: (state: BattleState, code: BattleEvent['code'], payload: Record<string, unknown>) => void;
  dealRuleDamage: (
    attacker: UnitRuntime,
    victim: UnitRuntime,
    rawAmount: number,
    meta: {
      source: string;
      report: (dealt: number, absorbed: number) => string;
      bypassShield?: boolean;
      resonanceId?: string;
      resonanceName?: string;
      chainGroupId: string;
      chainDepth: number;
      chainFrom?: string;
    },
  ) => { dealt: number; absorbed: number; brokeShield: boolean; killed: boolean };
  healUnit: (
    healer: UnitRuntime,
    target: UnitRuntime,
    rawAmount: number,
    meta: {
      source: string;
      report: (applied: number, overflow: number) => string;
      resonanceId?: string;
      resonanceName?: string;
      chainGroupId: string;
      chainDepth: number;
      chainFrom?: string;
    },
  ) => { applied: number; overflow: number };
  grantShield: (
    sourceUnit: UnitRuntime,
    target: UnitRuntime,
    rawAmount: number,
    meta: {
      source: string;
      report: (amount: number) => string;
      resonanceId?: string;
      resonanceName?: string;
      chainGroupId: string;
      chainDepth: number;
      chainFrom?: string;
    },
  ) => number;
  grantQi: (
    sourceUnit: UnitRuntime,
    target: UnitRuntime,
    rawAmount: number,
    meta: {
      source: string;
      report?: (gained: number) => string;
      resonanceId?: string;
      resonanceName?: string;
      chainGroupId: string;
      chainDepth: number;
      chainFrom?: string;
    },
  ) => number;
  applyStatus: (
    actor: UnitRuntime,
    target: UnitRuntime,
    statusId: string,
    duration: number,
    opts?: { value?: number; layers?: number; suppressDotBus?: boolean },
  ) => void;
  spawnExtraShade?: (owner: UnitRuntime) => UnitRuntime | undefined;
}

export interface RuleBusContext {
  state: BattleState;
  trigger: RuleTrigger;
  actor: UnitRuntime;
  target?: UnitRuntime;
  allies: UnitRuntime[];
  foes: UnitRuntime[];
  amount?: number;
  absorbed?: number;
  overflow?: number;
  isSkill?: boolean;
  chainDepth: number;
  chainGroupId: string;
  chainFrom?: string;
  actions: RuleBusActions;
  dispatchNested: (nextTrigger: RuleTrigger, patch: Partial<Omit<RuleBusContext, 'state' | 'trigger' | 'actions' | 'dispatchNested' | 'chainDepth' | 'chainGroupId'>>) => void;
}

export interface CombatBusRule {
  id: string;
  source: RuleSourceKind;
  name: string;
  priority: number;
  /** 单人每回合同一规则最多触发次数，默认 1（允许 A→B→C 跨规则接力，禁止 A→A 永动）。 */
  perUnitTurnLimit?: number;
  triggers: readonly RuleTrigger[];
  /** 返回 true 表示实际触发并计入本回合配额。 */
  run: (owner: UnitRuntime, ctx: RuleBusContext) => boolean;
}

export function scaleChainValue(
  raw: number,
  chainDepth: number,
  opts?: { noDecay?: boolean; overdrive4?: boolean },
): number {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (opts?.overdrive4 && chainDepth >= 4) {
    return Math.max(1, Math.floor(raw * 1.25));
  }
  if (opts?.noDecay) {
    return Math.max(1, Math.floor(raw));
  }
  const idx = Math.max(0, Math.min(CHAIN_DECAY_FACTORS.length - 1, chainDepth - 1));
  return Math.max(1, Math.floor(raw * CHAIN_DECAY_FACTORS[idx]!));
}

export function nextChainGroupId(state: BattleState): string {
  return `c:${state.turn}:${state.events.length}`;
}

function turnQuotaKey(ruleId: string, turn: number): string {
  return `bus:${ruleId}:t${turn}`;
}

export function canFireUnitRule(unit: UnitRuntime, ruleId: string, turn: number, limit = 1): boolean {
  const used = Number(unit.t3State?.[turnQuotaKey(ruleId, turn)] ?? 0);
  return used < limit;
}

export function markUnitRuleFired(unit: UnitRuntime, ruleId: string, turn: number): void {
  const flags = (unit.t3State ??= {});
  const key = turnQuotaKey(ruleId, turn);
  flags[key] = Number(flags[key] ?? 0) + 1;
}

function unmarkUnitRuleFired(unit: UnitRuntime, ruleId: string, turn: number): void {
  const flags = unit.t3State;
  if (!flags) return;
  const key = turnQuotaKey(ruleId, turn);
  const cur = Number(flags[key] ?? 0);
  if (cur <= 1) delete flags[key];
  else flags[key] = cur - 1;
}

/** 实时重入防线：阻断 A→applyStatus→B→A 跨入口递归爆栈与未记次 189 连击 FTK！ */
const activeRuleStack = new Set<string>();
let activeDispatchDepth = 0;

const busRegistry: CombatBusRule[] = [];

export function registerBusRule(rule: CombatBusRule): void {
  const idx = busRegistry.findIndex((r) => r.id === rule.id);
  if (idx >= 0) busRegistry[idx] = rule;
  else busRegistry.push(rule);
  busRegistry.sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
}

export function unregisterBusRule(ruleId: string): boolean {
  const idx = busRegistry.findIndex((r) => r.id === ruleId);
  if (idx < 0) return false;
  busRegistry.splice(idx, 1);
  return true;
}

export function listBusRules(trigger?: RuleTrigger): readonly CombatBusRule[] {
  if (!trigger) return busRegistry;
  return busRegistry.filter((r) => r.triggers.includes(trigger));
}

export interface DispatchInput {
  state: BattleState;
  trigger: RuleTrigger;
  actor: UnitRuntime;
  target?: UnitRuntime;
  allies: UnitRuntime[];
  foes: UnitRuntime[];
  amount?: number;
  absorbed?: number;
  overflow?: number;
  isSkill?: boolean;
  chainDepth?: number;
  chainGroupId?: string;
  chainFrom?: string;
  actions: RuleBusActions;
  /** 可选指定候选规则拥有者；默认遍历 allies 中所有存活本体（含濒死/刚复起检查场景）。 */
  owners?: UnitRuntime[];
}

/**
 * 统一事件规则总线分发：
 * 1. 严格限制最大连携深度 MAX_CHAIN_DEPTH（3段），超限静默截断；
 * 2. 单人单规则每回合按 perUnitTurnLimit（默认 1）封顶，杜绝自循环；
 * 3. 允许不同规则沿 chainDepth 1→2→3 跨机制接力并共享 chainGroupId 供前端聚合展示。
 */
export function dispatchRuleBus(input: DispatchInput): boolean {
  const isPlayerSide = input.allies === input.state.player.units;
  const maxDepth = isPlayerSide
    ? Math.max(MAX_CHAIN_DEPTH, Math.min(4, Math.floor(input.state.playerMaxChainDepth ?? MAX_CHAIN_DEPTH)))
    : MAX_CHAIN_DEPTH;
  const depth = Math.max(input.chainDepth ?? 1, activeDispatchDepth + 1);
  if (depth > maxDepth) return false;
  const rules = listBusRules(input.trigger);
  if (!rules.length) return false;
  const groupId = input.chainGroupId ?? nextChainGroupId(input.state);
  const owners =
    input.owners ??
    input.allies
      .filter((u) => !u.shadeOf && (isLiving(u) || input.trigger === 'on_ally_revive' || input.trigger === 'on_shadow_guard'))
      .sort((a, b) => a.slot - b.slot);

  let anyFired = false;
  const ctx: RuleBusContext = {
    state: input.state,
    trigger: input.trigger,
    actor: input.actor,
    target: input.target,
    allies: input.allies,
    foes: input.foes,
    amount: input.amount,
    absorbed: input.absorbed,
    overflow: input.overflow,
    isSkill: input.isSkill,
    chainDepth: depth,
    chainGroupId: groupId,
    chainFrom: input.chainFrom,
    actions: input.actions,
    dispatchNested(nextTrigger, patch) {
      if (depth >= maxDepth) return;
      dispatchRuleBus({
        state: input.state,
        trigger: nextTrigger,
        actor: patch.actor ?? input.actor,
        target: patch.target ?? input.target,
        allies: patch.allies ?? input.allies,
        foes: patch.foes ?? input.foes,
        amount: patch.amount,
        absorbed: patch.absorbed,
        overflow: patch.overflow,
        isSkill: patch.isSkill,
        chainDepth: depth + 1,
        chainGroupId: groupId,
        chainFrom: patch.chainFrom ?? input.chainFrom,
        actions: input.actions,
      });
    },
  };

  activeDispatchDepth += 1;
  try {
    for (const rule of rules) {
      const limit = rule.perUnitTurnLimit ?? 1;
      for (const owner of owners) {
        const stackKey = `${owner.uid}:${rule.id}`;
        if (activeRuleStack.has(stackKey)) continue;
        if (!canFireUnitRule(owner, rule.id, input.state.turn, limit)) continue;
        // 原子预占回合配额 + 压入活动栈，彻底杜绝 rule.run() 内部派生事件重入同一规则！
        markUnitRuleFired(owner, rule.id, input.state.turn);
        activeRuleStack.add(stackKey);
        let fired = false;
        try {
          fired = rule.run(owner, ctx);
        } finally {
          activeRuleStack.delete(stackKey);
        }
        if (fired) {
          anyFired = true;
        } else {
          unmarkUnitRuleFired(owner, rule.id, input.state.turn);
        }
      }
    }
  } finally {
    activeDispatchDepth = Math.max(0, activeDispatchDepth - 1);
  }
  return anyFired;
}
