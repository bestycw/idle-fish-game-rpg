import type { BattleEvent, BattleState, UnitRuntime as Unit } from '../shared/types.js';
import { canAct, isLiving, reviveUnit } from '../combat/lifecycle.js';
import { unitHasStatusFlag } from '../combat/statusFx.js';
import { restoreHp, type DamageResult } from '../combat/ruleSettlement.js';
import { colOf, isAdjacent, rowOf, rowRank } from '../formation/grid.js';
import { formatStat } from '../shared/statScale.js';
import type { ActiveTwin } from './twin.js';

type Emit = (state: BattleState, code: BattleEvent['code'], payload: Record<string, unknown>) => void;
export type HitContext = {
  state: BattleState; owner: Unit; target: Unit; foes: Unit[];
  loss: number; absorbed: number; skill: boolean;
  emit: Emit;
  strike: (target: Unit, damage: number, report: (result: DamageResult) => Record<string, unknown>) => void;
  gainQi: (amount: number) => number;
};
export type HitRule = (ctx: HitContext) => void;
export type HealShare = { owner: Unit; amount: number; source: string; name: string };
export type OverflowEffect = { kind: 'shield' | 'spirit'; amount: number; source: string; name: string; highlight: boolean };
export interface CombatRules {
  onStateCheck?: (state: BattleState, owner: Unit, emit: Emit) => void;
  onActionStart?: (state: BattleState, owner: Unit, emit: Emit) => void;
  onAllyHealCast?: (state: BattleState, owner: Unit, healer: Unit, emit: Emit) => boolean;
  onShieldBreak?: HitRule;
  onDirectHit?: HitRule;
  onHealReceived?: (owner: Unit, applied: number) => HealShare;
  onOverflow?: (owner: Unit, overflow: number) => OverflowEffect;
  onLinkedDamage?: (ctx: HitContext, link: ActiveTwin) => void;
  onLinkedHurt?: (owner: Unit, link: ActiveTwin, state: BattleState, emit: Emit) => void;
}

/** 在副本阶段转换、濒死保护判定完后才登记阵亡。 */
export function waitForHeal(key: string, name: string, ratio: number): CombatRules {
  return {
    onStateCheck(state, owner) {
      const flags = owner.t3State;
      if (owner.dead && flags?.[key] === true) {
        flags[key] = 'waiting';
        state.log.push(`${owner.name}【${name}】留下残躯，等待治疗。`);
      } else if (isLiving(owner) && flags?.[key] === 'waiting') delete flags[key];
    },
    onAllyHealCast(state, owner, healer, emit) {
      if (!owner.dead || owner.t3State?.[key] !== 'waiting' || unitHasStatusFlag(owner,'healBlocked')) return false;
      reviveUnit(owner,ratio);
      delete owner.t3State[key];
      emit(state,'unit_revive',{source:key,actor:healer.name,actorUid:healer.uid,target:owner.name,
        targetUid:owner.uid,amount:owner.hp,reason:name,artReport:`${healer.name}【${name}】唤回${owner.name}，生命 ${formatStat(owner.hp)}`});
      return true;
    },
  };
}

export function delayedRecovery(key: string, ready: string, pending: string, threshold: number,
  rate: number, source: string, name: string): CombatRules {
  return {
    onStateCheck(state, owner, emit) {
      const flags = owner.t3State;
      if (!flags || !isLiving(owner)) return;
      if (flags[key] === ready && owner.hp <= owner.maxHp * threshold) {
        flags[key] = pending;
        state.log.push(`${owner.name}【${name}】下次行动回复 ${rate*100}% 生命。`);
      }
      if (flags[key] === pending && (!canAct(owner) || unitHasStatusFlag(owner,'healBlocked'))) {
        delete flags[key];
        emit(state,'effect_miss',{source,actorUid:owner.uid,artReport:`${owner.name}【${name}】被打断`});
      }
    },
    onActionStart(state, owner, emit) {
      if (owner.t3State?.[key] !== pending || !isLiving(owner)) return;
      delete owner.t3State[key];
      const amount = unitHasStatusFlag(owner,'healBlocked') ? 0 : restoreHp(owner,Math.ceil(owner.maxHp*rate)).applied;
      emit(state,amount ? 'heal' : 'effect_miss',{source,actor:owner.name,actorUid:owner.uid,
        target:owner.name,targetUid:owner.uid,amount,artReport:`${owner.name}【${name}】${amount ? `回复 ${formatStat(amount)}` : '未能回血'}`});
    },
  };
}

export const convertOverflow = (kind: OverflowEffect['kind'], rate: number, cap: number,
  source: string, name: string, highlight = true): CombatRules['onOverflow'] =>
  (owner, overflow) => ({kind, source, name, highlight, amount: Math.min(owner.atk * cap, Math.floor(overflow * rate))});

export function frontInColumn(owner: Unit, foes: Unit[]) {
  const alive = foes.filter(isLiving);
  const column = alive.filter(u => colOf(u.slot) === colOf(owner.slot));
  return (column.length ? column : alive).sort((a,b) => rowRank(a.slot) - rowRank(b.slot) || a.slot - b.slot)[0];
}

export const shareHealing = (rate: number, source: string, name: string): CombatRules['onHealReceived'] =>
  (owner, applied) => ({owner, source, name, amount: Math.floor(applied * rate)});

function rowMate(allies: Unit[], owner: Unit) {
  return allies.filter(u => u !== owner && !u.shadeOf && isLiving(u) && rowOf(u.slot) === rowOf(owner.slot) &&
    !unitHasStatusFlag(u,'healBlocked')).sort((a,b) => a.hp/a.maxHp - b.hp/b.maxHp || a.slot - b.slot)[0];
}

export function applyHealShare(state: BattleState, allies: Unit[], share: HealShare, emit: Emit) {
  const {owner, amount, name, source} = share;
  const mate = rowMate(allies,owner);
  if (!mate || !amount) return 0;
  const {applied, overflow} = restoreHp(mate, amount);
  emit(state,'heal',{source,actor:owner.name,actorUid:owner.uid,target:mate.name,targetUid:mate.uid,
    amount:applied,artReport:`${owner.name}【${name}】${mate.name} +${formatStat(applied)}${overflow ? `，溢疗 ${formatStat(overflow)}` : ''}`});
  return overflow;
}

/** 只由人物再生的实疗触发，不再转化溢出或派生导流。 */
export const shareRecovery: CombatRules['onLinkedHurt'] = (owner, link, state, emit) => {
  if (link.kind !== 'person' || !link.amount) return;
  const mate = rowMate(state.player.units,owner);
  if (!mate || mate.hp>=mate.maxHp) return;
  const {applied} = restoreHp(mate,link.amount);
  emit(state,'heal',{source:'sharedRoot',actor:owner.name,actorUid:owner.uid,target:mate.name,targetUid:mate.uid,
    amount:applied,artReport:`${owner.name}【同根】${mate.name}回血 ${formatStat(applied)}`});
};

export const finishRelay: CombatRules['onLinkedDamage'] = (ctx, link) => {
  const {owner,state,foes} = ctx;
  const other = state.twins?.find(t => t.actorUid === owner.uid && t.kind !== link.kind && t.trait === 'chain');
  if (!other?.amount || !isLiving(owner)) return;
  const foe = foes.filter(isLiving).sort((a,b) => a.hp - b.hp || a.slot - b.slot)[0];
  if (foe) ctx.strike(foe,owner.atk,({amount}) => ({source:'twinBolt',
    artReport:`${owner.name}【合雷】追击${foe.name} ${formatStat(amount)}`}));
};

export const recoverOnce = (rate: number, threshold = 1): CombatRules['onLinkedHurt'] =>
  (owner, link, state, emit) => {
    if (link.amount || owner.hp > owner.maxHp * threshold || unitHasStatusFlag(owner,'healBlocked')) return;
    const {applied} = restoreHp(owner, Math.floor(owner.maxHp * rate));
    if (!applied) return;
    link.amount = applied;
    link.targetUid = owner.uid;
    emit(state,'heal',{actor:owner.name,actorUid:owner.uid,target:owner.name,targetUid:owner.uid,
      amount:applied,actualAmount:applied,source:'regen',artSlot:link.kind});
  };

export const relayOnce = (skill: boolean, rate: number): CombatRules['onLinkedDamage'] =>
  (ctx, link) => {
    if (ctx.skill !== skill || link.amount) return;
    const damage = Math.floor(ctx.loss * rate);
    const next = ctx.foes.filter(u => u !== ctx.target && isLiving(u)).sort((a,b) => a.slot-b.slot)[0];
    if (!damage || !next) return;
    link.amount = damage;
    link.targetUid = next.uid;
    ctx.strike(next, damage, () => ({source:'chain',artSlot:link.kind}));
  };

export const onceWhileReady = (key: string, rule: HitRule, when: (ctx: HitContext) => boolean): HitRule => ctx => {
  const flags = ctx.owner.t3State;
  if (!flags?.[key] || !when(ctx)) return;
  flags[key] = false;
  rule(ctx);
};
export const hpWasLost = (ctx: HitContext) => ctx.loss > 0;
export const shieldWasLost = (ctx: HitContext) => ctx.absorbed > 0;

type Spread = {
  source: string; name: string; rates: readonly number[];
  range: 'adjacent' | 'column'; base: (ctx: HitContext) => number;
  after?: (ctx: HitContext, jumps: number) => void;
};

/** 每跳重选活目标。已走过的格子不回跳；反击击倒来源后停止。 */
export function spreadDamage({source, name, rates, range, base, after}: Spread): HitRule {
  return ctx => {
    const {owner, target, foes, state, emit} = ctx;
    const value = base(ctx);
    const seen = new Set([target.uid]);
    let from = target;
    for (const rate of rates) {
      if (!isLiving(owner)) break;
      const next = foes.filter(u => isLiving(u) && !seen.has(u.uid) &&
        (range === 'column' ? colOf(u.slot) === colOf(from.slot) : isAdjacent(u.slot,from.slot)))
        .sort((a,b) => a.slot-b.slot)[0];
      if (!next) {
        if (seen.size === 1) emit(state,'effect_miss',{source,actorUid:owner.uid,
          artReport:`${owner.name}【${name}】${range === 'column' ? '同列无人' : '相邻无敌人'}，断链`});
        break;
      }
      seen.add(next.uid);
      ctx.strike(next, Math.max(1, Math.floor(value * rate)), ({amount}) => ({source,
        artReport:`${owner.name}【${name}】${from.slot}→${next.slot}号，传伤 ${formatStat(amount)}`}));
      from = next;
    }
    if (seen.size > 1 && isLiving(owner)) after?.(ctx, seen.size - 1);
  };
}

export const qiPerJump = (rate: number, source: string, name: string): Spread['after'] =>
  ({state, owner, gainQi, emit}, jumps) => {
    const qiGain = gainQi(jumps * rate);
    emit(state,qiGain > 0 ? 'qi_gain' : 'effect_miss',{source,actor:owner.name,actorUid:owner.uid,
      qiGain,qi:owner.qi,maxQi:owner.maxQi,
      artReport:`${owner.name}【${name}】${jumps} 跳 · 回气 ${Number(qiGain.toFixed(2))}`});
  };
