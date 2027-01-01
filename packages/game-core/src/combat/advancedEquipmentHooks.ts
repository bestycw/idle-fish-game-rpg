import type { T3Hooks, T3HookCtx } from './effectAffixRuntime.js';
import type { BattleState, UnitRuntime } from '../shared/types.js';
import { adjacentSlots, colOf } from '../formation/grid.js';
import { isLiving } from './lifecycle.js';
import { getT3Def } from '../equipment/catalog/t3.js';
import { formatStat } from '../shared/statScale.js';

function sideUnits(state: BattleState, unit: UnitRuntime) {
  return state.player.units.includes(unit) ? state.player.units : state.enemy.units;
}
function neighbors(state: BattleState, unit: UnitRuntime) {
  const slots = new Set(adjacentSlots(unit.slot));
  return sideUnits(state, unit).filter(ally => isLiving(ally) && slots.has(ally.slot) && ally.uid !== unit.uid);
}
function usedThisTurn(unit: UnitRuntime, state: BattleState, key: string) {
  return unit.t3State?.[key] === state.turn;
}
function markTurn(unit: UnitRuntime, state: BattleState, key: string) {
  unit.t3State = { ...unit.t3State, [key]: state.turn };
}
function proc(ctx: T3HookCtx, actor: UnitRuntime, id: string, amount: number, target?: UnitRuntime, recipients?: UnitRuntime[]) {
  ctx.state.events.push({ code: 'equipment_proc', turn: ctx.state.turn,
    payload: { actor: actor.name, actorUid: actor.uid, target: target?.name, targetUid: target?.uid,
      effectId: id, effectName: getT3Def(id)?.name ?? id, amount, recipientUids: recipients?.map(unit => unit.uid) } });
}

export function registerAdvancedEquipmentHooks(register: (id: string, hooks: T3Hooks) => void) {
  register('fx_shield_intercept', {
    onEnemySelfShield: (wearer, ctx) => {
      const {state, actor, amount} = ctx;
      const uses = Number(wearer.t3State?.shieldInterceptUses ?? 0);
      if (amount <= 0 || uses >= 2 || !isLiving(wearer) || wearer.shadeOf || wearer.weaponSpiritOf ||
          actor.shadeOf || actor.weaponSpiritOf || colOf(wearer.slot) !== colOf(actor.slot)) return false;
      wearer.t3State = {...wearer.t3State, shieldInterceptUses: uses+1};
      wearer.shield += amount;
      // 不再走施法回调：截来的盾既不是新施法，也不是旧盾被击破。
      const report = `${wearer.name}【截盾】截下${actor.name}的 ${formatStat(amount)} 点新盾。`;
      state.events.push({code:'shield_gain', turn:state.turn, payload:{
        actor: wearer.name, actorUid: wearer.uid, target: wearer.name, targetUid: wearer.uid,
        source:'fx_shield_intercept', shieldCasterUid:actor.uid, amount, artReport:report,
      }});
      proc(ctx, wearer, 'fx_shield_intercept', amount, undefined, [wearer]);
      state.log.push(report);
      return true;
    },
  });
  register('fx_bleed_burst', {
    onHitTarget: ctx => {
      const { actor, target, state, foes, secondaryHit } = ctx;
      if (!actor || !target || !foes || !secondaryHit || !ctx.skillHit || !ctx.damage
        || !isLiving(actor) || !isLiving(target) || sideUnits(state, actor) === sideUnits(state, target)
        || usedThisTurn(actor, state, 'advancedBloodTurn')) return;
      const bleed = target.statuses.find(status => status.statusId === 'bleed' && status.remaining > 0 && (status.layers ?? 1) >= 2);
      if (!bleed) return;
      const left = (bleed.layers ?? 1) - 2;
      if (left > 0) bleed.layers = left;
      else target.statuses = target.statuses.filter(status => status !== bleed);
      markTurn(actor, state, 'advancedBloodTurn');
      state.events.push({ code: left > 0 ? 'status_apply' : 'status_remove', turn: state.turn,
        payload: { actor: actor.name, actorUid: actor.uid, target: target.name, targetUid: target.uid,
          status: '流血', reason: '血潮消耗', layers: left, duration: bleed.remaining } });
      const slots = new Set([target.slot, ...adjacentSlots(target.slot)]);
      let dealt = 0;
      for (const victim of foes.filter(unit => isLiving(unit) && slots.has(unit.slot))) {
        if (!isLiving(actor)) break;
        dealt += secondaryHit(victim, .65);
      }
      proc(ctx, actor, 'fx_bleed_burst', dealt, target);
      state.log.push(`${actor.name}【血潮】消耗两层流血，向近邻爆发。`);
    },
  });
  register('fx_shield_link', {
    onShieldBroken: (unit, ctx) => {
      if (!isLiving(unit) || usedThisTurn(unit, ctx.state, 'advancedShieldTurn')) return;
      const allies = neighbors(ctx.state, unit);
      if (!allies.length) return;
      markTurn(unit, ctx.state, 'advancedShieldTurn');
      let total = 0;
      for (const ally of allies) {
        const amount = Math.max(1, Math.floor(ally.maxHp * .04));
        ally.shield += amount; total += amount;
        ctx.state.events.push({ code: 'shield_gain', turn: ctx.state.turn,
          payload: { actor: unit.name, actorUid: unit.uid, target: ally.name, targetUid: ally.uid, amount } });
      }
      proc(ctx, unit, 'fx_shield_link', total, undefined, allies);
      ctx.state.log.push(`${unit.name}【转护】护盾破裂，接护相邻队友。`);
    },
  });
  register('fx_cleanse_qi', {
    onCleanseApplied: ctx => {
      const { actor, target, state } = ctx;
      if (!actor || !target || !isLiving(actor) || !isLiving(target)
        || sideUnits(state, actor) !== sideUnits(state, target)
        || usedThisTurn(actor, state, 'advancedCleanseTurn')) return;
      markTurn(actor, state, 'advancedCleanseTurn');
      const amount = Math.max(0, Math.min(4, target.maxQi - target.qi));
      target.qi += amount;
      if (amount > 0) state.events.push({ code: 'qi_gain', turn: state.turn,
        payload: { actor: actor.name, actorUid: actor.uid, target: target.name, targetUid: target.uid, qiGain: amount } });
      proc(ctx, actor, 'fx_cleanse_qi', amount, target);
      state.log.push(`${actor.name}【清流】净化成功，${target.name}回气${amount}。`);
    },
  });
  register('fx_break_relay', {
    onBreakEnemyShield: (unit, ctx) => {
      if (usedThisTurn(unit, ctx.state, 'breakRelayTurn')) return;
      const target = neighbors(ctx.state, unit).filter(u => !u.shadeOf && !u.weaponSpiritOf && u.qi < u.maxQi)
        .sort((a,b) => (b.maxQi-b.qi) - (a.maxQi-a.qi) || a.slot-b.slot)[0];
      if (!target) return;
      const amount = Math.min(10, target.maxQi-target.qi);
      target.qi += amount;
      markTurn(unit, ctx.state, 'breakRelayTurn');
      proc(ctx, unit, 'fx_break_relay', amount, target);
      ctx.state.log.push(`${unit.name}【引泉】破盾，${target.name}回气${amount}。`);
    },
  });
}
