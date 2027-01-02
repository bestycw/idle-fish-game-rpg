import { getSkill } from '../character/skills.js';
import { advanceField } from '../traits/fields.js';
import { battleLinks, POISON_MEDIC, TWIN } from '../traits/twin.js';
import { shadowRankPower, raiseShadow, saveByShadow, shadowEvent, vanish, copyDamageRate, spawnSingleShade,
  onShadowDefeat, runRoundEnd, hooks as traitHooks, linkedHooks, pairedHooks, overflowRule, discipleDefeatHint } from '../traits/shadows.js';
import { dispatchRuleBus, type RuleBusActions, type RuleTrigger } from './ruleBus.js';
import type { Strike } from '../traits/abilityHooks.js';
import { applyHealShare, frontInColumn, type HitContext, type HealShare } from '../traits/combatRules.js';
import { absorbDamage, restoreHp, type DamageResult } from './ruleSettlement.js';
import { addShieldCapped, isEscalationBattle, turnEscalationDamageMult, turnEscalationSustainMult } from './numericalModel.js';
import { displayStat, formatStat } from '../shared/statScale.js';
import { RETURN_ARROW, arrowName } from '../dungeon/mixedHunt.js';
import { damageAfterArmor } from './armor.js';
import {
  applyEncounterRowDots,
  encounterHealSkillMult,
  encounterOutgoingSchoolMult,
  encounterQiRegenMult,
  modifierLogLines,
  resolveEncounterModifiers,
  rollEncounterModifiers,
} from '../dungeon/encounterModifiers.js';
import { resolveEncounterEnemies } from '../dungeon/encounterResolve.js';
import { expandEncounterToFive } from '../dungeon/fiveSquad.js';
import type { GearDungeonDef, GearDungeonTier } from '../dungeon/gearDungeons.js';
import {
  DEFAULT_BATTLE_MAX_TURNS,
  ENCOUNTERS,
  type EnemySpec,
} from '../dungeon/encounters.js';
import { ALL_SLOTS, colOf, rowOf, rowRank } from '../formation/grid.js';
import {
  applyFormationResonanceEffects,
  resonanceLogLines,
  resolveFormationResonances,
} from '../formation/resonance.js';
import {
  applyLegendTagEffects,
  legendTagLogLines,
  resolveActiveLegendTagsForUnits,
} from '../character/roster/legendTagBonds.js';
import '../character/soulAspects.js';
import '../character/signatureAspects.js';
import { runBattleCreateHooks } from '../plugins/lifecycleHooks.js';
import { createRng } from '../shared/rng.js';
import type {
  ActionKind,
  ApplyStatusDef,
  BattleEvent,
  BattleSide,
  BattleState,
  DamageSchool,
  Rng,
  SkillDef,
  StepOptions,
  UnitRuntime,
} from '../shared/types.js';
import {
  canAct,
  isLiving,
  livingUnits,
  markDeadIfNeeded,
  positionAtkMod,
  positionDefMod,
  tryStandFromLethal,
  type LethalSaveKind,
} from './lifecycle.js';
import {
  burstCritDmgExtra,
  controlDurationMult,
  healMasteryMult,
  markPreyValueWithMastery,
  outputMasteryMult,
  pierceDefReduction,
  shieldMasteryMult,
  shredValueWithMastery,
  STATUS_LAND_BASE,
  hostileStatusApplyRate,
  tankDamageTakenMult,
} from './mastery.js';

export { STATUS_LAND_BASE };
import { ratingToPct, receivedHealingBonus, tenaciousDuration } from './ratings.js';
import {
  applyCcDrDuration,
  enforceStatusSoftCap,
  getStatusDef,
  rankGate,
  statusCcDrBucket,
  statusLabel,
  tickCcDrOnAct,
  unitHasStatusFlag,
} from './statusFx.js';
import { skillAction } from './skillAction.js';
import { eventUnits } from './eventUnits.js';
import { runSkillEffects } from './effectRegistry.js';
import { runStatusTicksOnAct } from './tickRegistry.js';
import {
  ccDurationReduction,
  followUpAttackMult,
  grantSelfSkillShield,
  grantShieldBreakQi,
  onBattleStart,
  onBlock,
  onCritHit,
  onDodge,
  onHealApplied,
  onHitTarget,
  onKill,
  onLethalDamage,
  onSkillCast,
  onShieldBroken,
  onStatusApplied,
  onStatusExpire,
  onTakeDamage,
  onTurnStart as fxTurnStart,
  tryAllyCover,
  tryFrontGuard,
} from './effectAffixRuntime.js';
import {
  conditionHealMult,
  conditionIncomingMult,
  conditionOutgoingMult,
  consumeTempoBonus,
  prepareTempoAction,
} from './conditionRuntime.js';
import { activeSoftModeCopies, resolveSoftModes } from './softModeRuntime.js';
import {
  pickAllyHealFocus,
  hostileSkillTargets,
  pickEnemyFocus,
  resolveFocusPolicy,
  resolveTargets,
} from './targeting.js';
import {
  atonementHealAmount,
  bumpFocusStreak,
  healFromTakenAmount,
  hpHealOnKill,
  pickLowestHpLiving,
  qiRefundOnKill,
  skillHealMult,
  skillOutgoingDamageMult,
  statusIncomingDamageMult,
} from './skillRules.js';
import {
  afterHealSkill,
  afterOffensiveSkill,
  applyBloodPactCost,
  applyLinkHealOverflow,
  applyQiOnHit,
  capIncomingHit,
  consumeNextSkillCrit,
  coverFrontIncoming,
  shareIncomingHpLoss,
  statusCritChanceBonus,
  tauntLockedFocus,
  tryPreventLethalStatus,
  tryReflectCc,
  trySecondWind,
} from './abilityRuntime.js';

export type { StepOptions };

const BLOCK_REDUCTION = 0.3;
/** 开战能量：不够放技能，需普攻攒能 */
export const BATTLE_START_QI = 20;

function unitBattleSide(state: BattleState, unit: UnitRuntime): 'player' | 'enemy' {
  return state.player.units.some((u) => u.uid === unit.uid) ? 'player' : 'enemy';
}

function cloneUnit(u: UnitRuntime): UnitRuntime {
  return {
    ...u,
    skill: {
      ...u.skill,
      applyStatus: u.skill.applyStatus.map((s) => ({ ...s })),
      tags: [...u.skill.tags],
      effects: u.skill.effects?.map((e) => ({ ...e })),
      followUp: u.skill.followUp ? { ...u.skill.followUp } : undefined,
    },
    statuses: u.statuses.map((s) => ({ ...s })),
    ccDr: Object.fromEntries(
      Object.entries(u.ccDr ?? {}).map(([k, v]) => [k, v ? { ...v } : v]),
    ) as UnitRuntime['ccDr'],
    statusApplyCounts: { ...(u.statusApplyCounts ?? {}) },
    skillCastCount: u.skillCastCount ?? 0,
    effectAffixIds: u.effectAffixIds ? [...u.effectAffixIds] : undefined,
    effectRolls: u.effectRolls ? { ...u.effectRolls } : undefined,
    conditionAffixes: u.conditionAffixes?.map((c) => ({ ...c })),
    qiSiphon: u.qiSiphon ?? 0,
    qiRefund: u.qiRefund ?? 0,
    t3State: u.t3State ? { ...u.t3State } : undefined,
  };
}

function cloneSide(side: BattleSide): BattleSide {
  return { units: side.units.map(cloneUnit) };
}

function cloneBattle(state: BattleState): BattleState {
  return {
    ...state,
    ...(state.twin && {twin:{...state.twin}}),
    ...(state.twins && {twins:state.twins.map(link=>({...link}))}),
    player: cloneSide(state.player),
    enemy: cloneSide(state.enemy),
    events: [...state.events],
    log: [...state.log],
    actedUids: [...state.actedUids],
  };
}

function emit(state: BattleState, code: BattleEvent['code'], payload: Record<string, unknown>): void {
  const event: BattleEvent = { code, turn: state.turn, payload };
  state.events.push(event);
  const line = formatEvent(event);
  if (line) state.log.push(line);
}

function announceLethalSave(state: BattleState, unit: UnitRuntime, save: LethalSaveKind): void {
  if (save === 'nirvana') {
    emit(state, 'unit_revive', { target: unit.name, reason: '涅槃' });
    return;
  }
  state.log.push(`${unit.name}【不屈】绝处逢生，存活！`);
}

/** T3 逆天改命 → 涅槃（必发一次）→ 不屈（概率 1 血）。未救则倒下。 */
function resolveLethal(
  state: BattleState,
  unit: UnitRuntime,
  rng: Rng | undefined,
  source?: UnitRuntime,
  credit = true,
): boolean {
  if (unit.dead) return false;
  const killer = credit ? source : undefined;
  if (unit.shadeOf) {
    const ownerSide = state.player.units.includes(unit) ? state.player.units : state.enemy.units;
    const foeSide = ownerSide === state.player.units ? state.enemy.units : state.player.units;
    const shadeOwner = ownerSide.find((u) => u.uid === unit.shadeOf);
    vanish(state, ownerSide, unit);
    const hit=source && onShadowDefeat(state,unit,source);
    if (hit) resolveTraitStrike(state,hit.owner,hit,rng);
    if (!unit.weaponSpiritOf && shadeOwner && source && foeSide.includes(source)) {
      dispatchRuleBus({
        state,
        trigger: 'on_shadow_vanish',
        actor: shadeOwner,
        target: source,
        allies: ownerSide,
        foes: foeSide,
        chainFrom: `${unit.name}消散`,
        actions: buildBusActions(state, rng),
      });
    }
    if (killer) {
      const recalled = raiseShadow(state,killer);
      if (recalled) {
        const kAllies = state.player.units.includes(killer) ? state.player.units : state.enemy.units;
        const kFoes = kAllies === state.player.units ? state.enemy.units : state.player.units;
        dispatchRuleBus({
          state,
          trigger: 'on_shadow_recall',
          actor: killer,
          target: recalled,
          allies: kAllies,
          foes: kFoes,
          chainFrom: '还阳召影',
          actions: buildBusActions(state, rng),
        });
      }
    }
    if (killer && isLiving(killer)) triggerReturnArrow(state,unit,killer,rng,'shade');
    return false;
  }
  if (state.shadowRules && saveByShadow(state,unit)) {
    const uAllies = state.player.units.includes(unit) ? state.player.units : state.enemy.units;
    const uFoes = uAllies === state.player.units ? state.enemy.units : state.player.units;
    dispatchRuleBus({
      state,
      trigger: 'on_shadow_guard',
      actor: unit,
      target: unit,
      allies: uAllies,
      foes: uFoes,
      chainFrom: '替身挡死',
      actions: buildBusActions(state, rng),
    });
    return true;
  }
  if (rng && onLethalDamage(state, unit, rng)) return true;
  if (tryPreventLethalStatus(unit)) {
    state.log.push(`${unit.name}【金身】免死，余 1 血。`);
    return true;
  }
  const save = tryStandFromLethal(unit, rng);
  if (save) {
    announceLethalSave(state, unit, save);
    return true;
  }
  markDeadIfNeeded(unit);
  emit(state, 'unit_down', { target: unit.name, targetUid: unit.uid });
  if (killer) {
    const recalled = raiseShadow(state,killer);
    if (recalled) {
      const kAllies = state.player.units.includes(killer) ? state.player.units : state.enemy.units;
      const kFoes = kAllies === state.player.units ? state.enemy.units : state.player.units;
      dispatchRuleBus({
        state,
        trigger: 'on_shadow_recall',
        actor: killer,
        target: recalled,
        allies: kAllies,
        foes: kFoes,
        chainFrom: '还阳召影',
        actions: buildBusActions(state, rng),
      });
    }
  }
  if (rng && killer) onKill(state, killer, unit, rng);
  if (killer && isLiving(killer)) triggerReturnArrow(state,unit,killer,rng,'down');
  return false;
}

function formatEvent(event: BattleEvent): string | null {
  const p = event.payload;
  if (typeof p.artReport === 'string') return p.artReport;
  if ((event.code === 'heal' || event.code === 'status_apply') && typeof p.report === 'string') return p.report;
  switch (event.code) {
    case 'turn_start':
      return `${p.actor} 行动开始，灵气 +${p.qiGain}（${p.qi}/${p.maxQi}）。`;
    case 'action':
      return `${p.actor} 使用${p.action}。`;
    case 'hit':
      if (p.source === 'medic_poison') return `${p.actor}【毒医】毒雾使${p.target}损失 ${formatStat(Number(p.amount ?? 0))} 生命。`;
      return `${p.actor}→${p.target}，伤害 ${formatStat(Number(p.amount ?? 0))}${p.knockdown ? '，击倒' : ''}。`;
    case 'crit':
      return `${p.actor}→${p.target}【暴击】，伤害 ${formatStat(Number(p.amount ?? 0))}${p.knockdown ? '，击倒' : ''}。`;
    case 'heal':
      return `${p.actor} 为 ${p.target} 回复 ${formatStat(Number(p.amount ?? 0))} 点生命。`;
    case 'heal_denied':
      return `${p.actor} 对 ${p.target} 的治疗被禁疗拦下。`;
    case 'shield_gain':
      return `${p.target ?? p.actor} 获得 ${formatStat(Number(p.amount ?? 0))} 点护盾。`;
    case 'resist':
      return `${p.target} 抵抗了 ${p.status}。`;
    case 'status_apply':
      return `${p.target} 获得 ${p.status}（${p.duration} 动）。`;
    case 'status_block':
      return `${p.target} ${p.reason ?? '免疫'}，未能挂上 ${p.status}。`;
    case 'status_remove':
      return `${p.target} 的 ${p.status} 被${p.reason ?? '移除'}。`;
    case 'follow_up':
      if (p.source === 'return_arrow') return String(p.report);
      if (p.source === 'overheal_flow') return String(p.report);
      if (p.source === 'twin_assist') return `${p.actor}【穿阵合击】接应${p.owner}，对${p.target}造成 ${formatStat(Number(p.amount ?? 0))} 伤害。`;
      if (p.source === 'twin_guard') return `${p.actor}【双生护阵】替${p.target}挡下致命一击，承受 ${formatStat(Number(p.amount ?? 0))} 伤害${p.absorbed ? `（护盾吸收 ${formatStat(Number(p.absorbed))}）` : ''}。`;
      if (p.source === 'twin_stop_bleed') return `${p.actor}【双生护阵】压住本次行动的流血伤害。`;
      if (p.source === 'chain') return `${p.actor}【连锁】传导至${p.target}，伤害 ${formatStat(Number(p.amount ?? 0))}。`;
      if (p.source === 'twin') return `${p.actor}【双生】追击${p.target}，伤害 ${formatStat(Number(p.amount ?? 0))}。`;
      return `${p.actor} 连击→${p.target}，伤害 ${formatStat(Number(p.amount ?? 0))}。`;
    case 'effect_miss':
      return `${p.actor} ${p.effect ?? '效果'}未触发。`;
    case 'block':
      return `${p.target} 格挡，伤害降至 ${formatStat(Number(p.amount ?? 0))}。`;
    case 'dodge':
      return `${p.target} 闪避。`;
    case 'unit_down':
      return `${p.target} 倒下。`;
    case 'unit_revive':
      return `${p.actor ? `${p.actor}【${p.reason ?? '招魂'}】唤回 ${p.target}` : `${p.target}【${p.reason ?? '涅槃'}】浴火重生`}。`;
    case 'qi_gain':
      return `${p.actor} 灵气 +${p.qiGain}（${p.qi}/${p.maxQi}）。`;
    default:
      return null;
  }
}

function actionWeight(unit: UnitRuntime): number {
  /** 先手只看身法；状态可乘 actionWeightMult（如迟缓） */
  let w = unit.spd;
  for (const s of unit.statuses) {
    if (s.remaining <= 0) continue;
    const mult = getStatusDef(s.statusId)?.actionWeightMult;
    if (mult != null) w *= mult;
  }
  return w;
}

export function initiativeOrder(units: UnitRuntime[]): UnitRuntime[] {
  return livingUnits(units).filter(u=>!u.shadeOf && !u.weaponSpiritOf).sort((a, b) => {
    const wa = actionWeight(a);
    const wb = actionWeight(b);
    if (wb !== wa) return wb - wa;
    if (rowRank(a.slot) !== rowRank(b.slot)) return rowRank(a.slot) - rowRank(b.slot);
    return a.slot - b.slot;
  });
}

/** 普攻默认力；治疗/护盾默认灵；否则看技能配置 */
export function resolveDamageSchool(
  skill: SkillDef | null | undefined,
  kind: 'attack' | 'skill' | 'heal' | 'guard' = 'attack',
): DamageSchool {
  if (skill?.damageSchool) return skill.damageSchool;
  if (kind === 'heal' || kind === 'guard') return 'spirit';
  if (skill?.tags.includes('heal') || skill?.tags.includes('guard')) return 'spirit';
  return 'phys';
}

function resolveTraitStrike(state: BattleState, owner: UnitRuntime, hit: Strike, rng?: Rng) {
  const {target,percent,minimum,report,source,lesson,count}=hit;
  const raw = Math.max(1, Math.floor(owner.atk * percent / 100));
  const damage = Math.max(1, minimum ?? 0, Math.floor(damageAfterArmor(raw, effectiveDef(target, 'phys'))));
  resolveRuleDamage(state, owner, target, damage, ({amount,absorbed}) => ({source,lesson,count,
    ...(hit.sources && hit.sources.length>1 && {sources:hit.sources}),
    artReport:`${report} ${formatStat(amount)}${absorbed ? `（破盾 ${formatStat(absorbed)}）` : ''}`}), rng, {credit:true});
}

/** 派生伤害不进入普攻/技能管线。按原规则显式选用击杀归属、破盾响应和无视护盾。 */
function resolveRuleDamage(state: BattleState, owner: UnitRuntime, target: UnitRuntime, damage: number,
  report: Parameters<HitContext['strike']>[2], rng?: Rng,
  options: {credit?: boolean; arrow?: boolean; bypass?: boolean; beforeReport?: (result: DamageResult) => void} = {}) {
  let effectiveDmg = damage;
  // 统一接入首回合防 1T FTK 校验（与 ruleBus.dealRuleDamage 100% 同源）
  if (state.antiFtkTurn1 && state.turn <= 1 && state.enemy.units.includes(target)) {
    const capHit = Math.max(1, Math.floor(target.maxHp * 0.36));
    const floorHp = Math.max(1, Math.floor(target.maxHp * 0.22));
    const maxHpLoss = Math.max(0, target.hp - floorHp);
    const maxAllowed = options.bypass ? maxHpLoss : target.shield + maxHpLoss;
    effectiveDmg = Math.max(0, Math.min(effectiveDmg, capHit, maxAllowed));
  }
  const result = absorbDamage(target, effectiveDmg, options.bypass);
  options.beforeReport?.(result);
  emit(state, 'follow_up', {actor:owner.name,actorUid:owner.uid,target:target.name,targetUid:target.uid,
    amount:result.amount, ...(options.bypass ? {} : {absorbed:result.absorbed}),
    standaloneDamage:true, ...report(result)});
  if (target.hp <= 0) resolveLethal(state, target, rng, owner, !!options.credit);
  else trySecondWind(state, target, emit);
  if (options.arrow && result.absorbed && !target.shield) triggerReturnArrow(state,target,owner,rng);
  return result;
}

function hitContext(state: BattleState, owner: UnitRuntime, target: UnitRuntime, loss: number,
  absorbed: number, skill: boolean, rng?: Rng): HitContext {
  const side = unitBattleSide(state, owner);
  return {state, owner, target, foes: side === 'player' ? state.enemy.units : state.player.units,
    loss, absorbed, skill, emit,
    strike: (next, damage, report) => resolveRuleDamage(state,owner,next,damage,report,rng,{arrow:true}),
    gainQi: amount => applyQiGain(state,owner,amount,side)};
}

function runHitRules(ctx: HitContext, on: 'onShieldBreak' | 'onDirectHit') {
  if (!ctx.foes.includes(ctx.target)) return;
  for (const rule of traitHooks(ctx.owner)) {
    if (!isLiving(ctx.owner)) break;
    rule[on]?.(ctx);
  }
}

function attackPower(unit: UnitRuntime, _school: DamageSchool): number {
  return unit.atk;
}

function buildBusActions(state: BattleState, rng?: Rng): RuleBusActions {
  return {
    emit,
    dealRuleDamage(attacker, victim, rawAmount, meta) {
      if (!isLiving(victim) || rawAmount <= 0) {
        return { dealt: 0, absorbed: 0, brokeShield: false, killed: false };
      }
      const shieldBefore = victim.shield;
      const wasAlive = isLiving(victim);
      const escDmg = isEscalationBattle(state) ? turnEscalationDamageMult(state.turn) : 1;
      let effectiveRaw = Math.max(1, Math.round(rawAmount * escDmg));
      // 三纹九霄雷劫（第四劫起）鼓励法则/法相/本命连携破阵：规则伤害获得 +75%（第八劫起 +200%）破劫增幅！
      if ((state.tribulationThunderMarks ?? 0) >= 3 && (state.tribulationOrder ?? 0) >= 4 && state.enemy.units.includes(victim)) {
        effectiveRaw = Math.round(effectiveRaw * ((state.tribulationOrder ?? 0) >= 8 ? 3.0 : 1.75));
      }
      // 每日天劫 / 活体心魔劫第 1 回合防 1T FTK：限制单次规则直伤上限并保留敌方 22% 气血下限，第 2 回合起全额解禁
      if (state.antiFtkTurn1 && state.turn <= 1 && state.enemy.units.includes(victim)) {
        const capHit = Math.max(1, Math.floor(victim.maxHp * 0.36));
        const floorHp = Math.max(1, Math.floor(victim.maxHp * 0.22));
        const maxHpLoss = Math.max(0, victim.hp - floorHp);
        const maxAllowed = meta.bypassShield ? maxHpLoss : victim.shield + maxHpLoss;
        effectiveRaw = Math.max(0, Math.min(effectiveRaw, capHit, maxAllowed));
      }
      if (effectiveRaw <= 0) {
        return { dealt: 0, absorbed: 0, brokeShield: false, killed: false };
      }
      const result = absorbDamage(victim, effectiveRaw, meta.bypassShield);
      const brokeShield = shieldBefore > 0 && victim.shield <= 0;
      const artReport = meta.report(displayStat(result.amount), displayStat(result.absorbed));
      emit(state, 'follow_up', {
        actor: attacker.name,
        actorUid: attacker.uid,
        target: victim.name,
        targetUid: victim.uid,
        amount: result.amount,
        ...(meta.bypassShield ? { bypassShield: true } : { absorbed: result.absorbed }),
        hpAfter: victim.hp,
        shieldAfter: victim.shield,
        standaloneDamage: true,
        source: meta.source,
        resonanceId: meta.resonanceId,
        resonanceName: meta.resonanceName,
        chainGroupId: meta.chainGroupId,
        chainDepth: meta.chainDepth,
        chainFrom: meta.chainFrom,
        artReport,
      });
      if (victim.hp <= 0) resolveLethal(state, victim, rng, attacker, true);
      else trySecondWind(state, victim, emit);
      return {
        dealt: result.amount,
        absorbed: result.absorbed,
        brokeShield,
        killed: wasAlive && victim.dead,
      };
    },
    healUnit(healer, target, rawAmount, meta) {
      if (!isLiving(target) || rawAmount <= 0 || unitHasStatusFlag(target, 'healBlocked')) {
        return { applied: 0, overflow: 0 };
      }
      const escSustain = isEscalationBattle(state) ? turnEscalationSustainMult(state.turn) : 1;
      const scaledHeal = Math.max(1, Math.floor(rawAmount * escSustain));
      const { applied, overflow } = restoreHp(target, scaledHeal);
      if (applied > 0) {
        emit(state, 'heal', {
          actor: healer.name,
          actorUid: healer.uid,
          target: target.name,
          targetUid: target.uid,
          amount: applied,
          source: meta.source,
          resonanceId: meta.resonanceId,
          resonanceName: meta.resonanceName,
          chainGroupId: meta.chainGroupId,
          chainDepth: meta.chainDepth,
          chainFrom: meta.chainFrom,
          artReport: meta.report(displayStat(applied), displayStat(overflow)),
        });
      }
      return { applied, overflow };
    },
    grantShield(sourceUnit, target, rawAmount, meta) {
      if (!isLiving(target) || rawAmount <= 0) return 0;
      const gained = addShieldCapped(target, rawAmount, state.turn, isEscalationBattle(state));
      if (gained <= 0) return 0;
      emit(state, 'shield_gain', {
        actor: sourceUnit.name,
        actorUid: sourceUnit.uid,
        target: target.name,
        targetUid: target.uid,
        amount: gained,
        shieldAfter: target.shield,
        source: meta.source,
        resonanceId: meta.resonanceId,
        resonanceName: meta.resonanceName,
        chainGroupId: meta.chainGroupId,
        chainDepth: meta.chainDepth,
        chainFrom: meta.chainFrom,
        artReport: meta.report(displayStat(gained)),
      });
      return gained;
    },
    grantQi(sourceUnit, target, rawAmount, meta) {
      if (!isLiving(target) || rawAmount <= 0 || target.shadeOf) return 0;
      const side = unitBattleSide(state, target);
      const gained = applyQiGain(state, target, rawAmount, side);
      if (gained > 0) {
        emit(state, 'qi_gain', {
          actor: target.name,
          actorUid: target.uid,
          source: meta.source,
          qiGain: gained,
          qi: target.qi,
          maxQi: target.maxQi,
          resonanceId: meta.resonanceId,
          resonanceName: meta.resonanceName,
          chainGroupId: meta.chainGroupId,
          chainDepth: meta.chainDepth,
          chainFrom: meta.chainFrom,
          ...(meta.report ? { artReport: meta.report(gained) } : {}),
        });
      }
      return gained;
    },
    applyStatus(actor, target, statusId, duration, opts) {
      if (!isLiving(target) || !rng) return;
      applyOneStatus(
        state,
        actor,
        target,
        { statusId, duration, value: opts?.value, layers: opts?.layers },
        rng,
        Boolean(opts?.suppressDotBus),
      );
    },
    spawnExtraShade(owner) {
      const units = state.player.units.includes(owner) ? state.player.units : state.enemy.units;
      return spawnSingleShade(units, owner);
    },
  };
}

function triggerBusForSide(
  state: BattleState,
  trigger: RuleTrigger,
  actor: UnitRuntime,
  opts: { target?: UnitRuntime; amount?: number; absorbed?: number; overflow?: number; isSkill?: boolean; chainFrom?: string },
  rng?: Rng,
) {
  const allies = state.player.units.includes(actor) ? state.player.units : state.enemy.units;
  const foes = allies === state.player.units ? state.enemy.units : state.player.units;
  dispatchRuleBus({
    state,
    trigger,
    actor,
    target: opts.target,
    allies,
    foes,
    amount: opts.amount,
    absorbed: opts.absorbed,
    overflow: opts.overflow,
    isSkill: opts.isSkill,
    chainFrom: opts.chainFrom,
    actions: buildBusActions(state, rng),
  });
}

/** 主动治疗造成的溢出，转换为有限的单次灵伤，不再派生治疗或攻击钩子。 */
function triggerOverhealFlow(state: BattleState, healer: UnitRuntime, allies: UnitRuntime[], foes: UnitRuntime[],
  overflow: number, rng: Rng) {
  if (overflow <= 0 || !isLiving(healer) || healer.shadeOf ||
    healer.t3State?.overhealFlowTurn === state.turn) return;
  const link = battleLinks(state).find(t=>t.kind==='person' && t.actorUid===healer.uid);
  const effect = overflowRule(healer, allies, link)?.(healer, overflow);
  if (!effect || effect.amount <= 0) {
    (healer.t3State ??= {}).overhealFlowTurn = state.turn;
    dispatchRuleBus({
      state,
      trigger: 'on_overheal',
      actor: healer,
      allies,
      foes,
      overflow,
      chainFrom: '主动溢疗',
      actions: buildBusActions(state, rng),
    });
    return;
  }
  const {amount, name, source} = effect;
  if (effect.kind === 'shield') {
    const gained = addShieldCapped(healer, amount, state.turn, isEscalationBattle(state));
    (healer.t3State ??= {}).overhealFlowTurn = state.turn;
    if (gained > 0) {
      emit(state,'shield_gain',{actor:healer.name,actorUid:healer.uid,target:healer.name,targetUid:healer.uid,
        source,amount:gained,overflow,shieldAfter:healer.shield,artReport:`${healer.name}【${name}】溢疗 ${formatStat(overflow)}，护盾 +${formatStat(gained)}`});
    }
    dispatchRuleBus({
      state,
      trigger: 'on_overheal',
      actor: healer,
      allies,
      foes,
      overflow,
      chainFrom: name,
      actions: buildBusActions(state, rng),
    });
    return;
  }
  const target = frontInColumn(healer, foes);
  if (!target) return;
  const damage = Math.max(1, Math.floor(damageAfterArmor(amount, effectiveDef(target, 'spirit'))));
  const {absorbed} = resolveRuleDamage(state, healer, target, damage, ({amount,absorbed}) => {
    const report = `${healer.name}【${name}】溢疗 ${formatStat(overflow)} · 灵伤 ${formatStat(amount)}${absorbed ? `（破盾 ${formatStat(absorbed)}）` : ''}`;
    return {source,overflow,report,...(effect.highlight && {artReport:report})};
  }, rng, {credit:true, beforeReport:({absorbed})=>{
    (healer.t3State ??= {}).overhealFlowTurn = state.turn;
    if (absorbed && !target.shield && isLiving(target)) onShieldBroken(state,target,healer,rng,true);
  }});
  if (absorbed && !target.shield) {
    runHitRules(hitContext(state,healer,target,0,absorbed,true,rng),'onShieldBreak');
    dispatchRuleBus({
      state,
      trigger: 'on_shield_break',
      actor: healer,
      target,
      allies,
      foes,
      absorbed,
      chainFrom: name,
      actions: buildBusActions(state, rng),
    });
  }
  dispatchRuleBus({
    state,
    trigger: 'on_overheal',
    actor: healer,
    allies,
    foes,
    overflow,
    chainFrom: name,
    actions: buildBusActions(state, rng),
  });
}

function effectiveDef(
  target: UnitRuntime,
  school: DamageSchool,
  pierceReduction = 0,
): number {
  const base = school === 'spirit' ? target.res : target.def;
  let def = base * positionDefMod(target.slot);
  for (const s of target.statuses) {
    if (s.remaining <= 0 || s.value == null) continue;
    if (getStatusDef(s.statusId)?.incomingDefMultFromValue) def *= s.value;
  }
  def *= Math.max(0.1, 1 - pierceReduction);
  return def;
}

function rollCrit(actor: UnitRuntime, target: UnitRuntime, rng: Rng, skillHit = false): boolean {
  if (skillHit && consumeNextSkillCrit(actor)) return true;
  const critRate = Math.min(0.6, ratingToPct(actor.critRating, 'critRating') + statusCritChanceBonus(actor));
  const p = Math.max(0, Math.min(0.95, critRate - target.critResist));
  return rng.next() < p;
}

/** 查找与目标同列且站在前排的存活己方护卫（自然护列分摊穿透/切后伤） */
function findColumnFrontTank(state: BattleState, target: UnitRuntime): UnitRuntime | null {
  if (!state.player.units.includes(target) || target.shadeOf) return null;
  if (rowOf(target.slot) === 'front') return null;
  const targetCol = ((target.slot - 1) % 3) + 1;
  return (
    state.player.units.find(
      (u) =>
        isLiving(u) &&
        !u.shadeOf &&
        u.uid !== target.uid &&
        u.role === 'tank' &&
        rowOf(u.slot) === 'front' &&
        ((u.slot - 1) % 3) + 1 === targetCol,
    ) ?? null
  );
}

function computeDamage(
  state: BattleState,
  actor: UnitRuntime,
  target: UnitRuntime,
  multiplier: number,
  opts: {
    pierce?: boolean;
    aoe?: boolean;
    single?: boolean;
    school?: DamageSchool;
    skill?: SkillDef;
    hitKind?: 'attack' | 'skill' | 'equipment';
    foes?: UnitRuntime[];
  },
  rng: Rng,
): { amount: number; crit: boolean; blocked: boolean; dodged: boolean } {
  const school = opts.school ?? 'phys';
  const penPct = ratingToPct(actor.penRating, 'penRating');
  const critDmgExtra = ratingToPct(actor.critDmgRating, 'critDmgRating') + burstCritDmgExtra(actor);

  let raw = attackPower(actor, school) * multiplier * positionAtkMod(actor.slot);
  for (const s of actor.statuses) {
    if (s.remaining <= 0) continue;
    const mult = getStatusDef(s.statusId)?.outgoingDamageMult;
    if (mult != null) raw *= mult;
  }
  if (opts.hitKind !== 'equipment') raw *= skillOutgoingDamageMult(actor, target, opts.skill, { foes: opts.foes });
  raw *= statusIncomingDamageMult(target);
  const hitKind = opts.hitKind ?? (opts.skill ? 'skill' : 'attack');
  const tempo = consumeTempoBonus(actor, hitKind);
  const conditionMult = conditionOutgoingMult(actor, target, hitKind, tempo.total);
  raw *= conditionMult;
  if (tempo.total > 0) {
    const parts = [
      tempo.momentum > 0 ? `蓄势 ${tempo.stacks} 人 +${Math.round(tempo.momentum * 100)}%` : '',
      tempo.finale > 0 ? `压轴 +${Math.round(tempo.finale * 100)}%` : '',
    ].filter(Boolean);
    const capped = conditionMult < 1 + tempo.total ? `（条件合计封顶 ${Math.round((conditionMult - 1) * 100)}%）` : '';
    state.log.push(`${actor.name} · ${parts.join(' · ')}${capped}`);
    emit(state, 'follow_up', {
      actor: actor.name, actorUid: actor.uid, target: target.name, targetUid: target.uid,
      source: 'tempo_condition', amount: 0, momentum: tempo.momentum, finale: tempo.finale,
      stacks: tempo.stacks, conditionTotal: conditionMult - 1,
    });
  }
  if (state.encounterModifierIds?.length) {
    raw *= encounterOutgoingSchoolMult(state, school, unitBattleSide(state, actor), {
      side: unitBattleSide(state, target), row: rowOf(target.slot),
    });
  }
  if (hitKind === 'attack') raw *= followUpAttackMult(actor);
  const crit = hitKind === 'equipment' ? false : rollCrit(actor, target, rng, hitKind === 'skill');
  if (crit) raw *= 1.5 + critDmgExtra;

  const pierce = opts.pierce
    ? Math.max(pierceDefReduction(actor), state.attributeSeed == null ? 0 : penPct)
    : penPct;
  const effDef = effectiveDef(target, school, pierce);
  const afterDef = damageAfterArmor(raw, effDef);

  let middle = afterDef;
  middle *= tankDamageTakenMult(target);
  middle *= conditionIncomingMult(target, actor);
  // 自然九宫阵位规则（成阵 ≥4 人启用，清晰兑现“坦护后排”战棋布局价值）：
  // 1) 中/后排若同列前排有存活护卫，护卫自然分摊 35% 伤害（目标吃 65%、护卫吃 35%，总伤守恒 100%）；
  // 2) 后排若同列前方无任何存活屏障直面敌方攻击，额外承受 +25% 暴露伤；
  // 3) 脆皮（非护卫/非全能）硬顶前排时：若队内护卫龟缩后排，承受 ×1.95 正面崩阵压制伤且输出 -22%；若全队无前排护卫，前排脆皮仍承受 ×1.45 正面暴露伤。
  const playerOriginals = state.player.units.filter((u) => !u.shadeOf).length;
  if (playerOriginals >= 4 && state.player.units.includes(actor) && !actor.shadeOf && hitKind !== 'equipment') {
    if (rowOf(actor.slot) === 'front' && actor.role !== 'tank' && actor.role !== 'flex') {
      const liveAllies = state.player.units.filter((u) => isLiving(u) && !u.shadeOf);
      const hasAnyTank = liveAllies.some((u) => u.role === 'tank');
      const hasFrontTank = liveAllies.some((u) => u.role === 'tank' && rowOf(u.slot) === 'front');
      if (hasAnyTank && !hasFrontTank) middle *= 0.78;
    }
  }
  if (playerOriginals >= 4 && state.player.units.includes(target) && !target.shadeOf) {
    const r = rowOf(target.slot);
    const liveAllies = state.player.units.filter((u) => isLiving(u) && !u.shadeOf);
    const hasAnyTank = liveAllies.some((u) => u.role === 'tank');
    const hasFrontTank = liveAllies.some((u) => u.role === 'tank' && rowOf(u.slot) === 'front');
    const hasAnyFront = liveAllies.some((u) => rowOf(u.slot) === 'front');
    if (r === 'front' && target.role !== 'tank' && target.role !== 'flex') {
      if (hasAnyTank && !hasFrontTank) middle *= 1.95;
      else if (!hasFrontTank) middle *= 1.45;
    } else if (r !== 'front') {
      const colTank = findColumnFrontTank(state, target);
      if (colTank) {
        middle *= 0.65;
      } else if (r === 'back' && hitKind !== 'equipment' && !hasAnyFront) {
        middle *= 1.25;
      }
    }
  }

  // 三纹九霄雷劫（第四劫起）拥有「雷劫金身」：常规纯白板直伤减免 58%（第八劫起 78%）且不享受第 10 回合战意白送升温，
  // 彻底杜绝满级无构筑纯白板拖回合硬磨十劫三纹，迫使玩家以自编因果法阵/法相/本命法宝连携破劫！
  const isThreeMarkHighTrib =
    (state.tribulationThunderMarks ?? 0) >= 3 &&
    (state.tribulationOrder ?? 0) >= 4 &&
    state.enemy.units.includes(target);
  const escDmg =
    isEscalationBattle(state) && !isThreeMarkHighTrib
      ? turnEscalationDamageMult(state.turn)
      : 1;
  let final = Math.max(
    1,
    Math.floor(
      middle *
        (1 + actor.finalDmgBonus) *
        (hitKind === 'equipment' ? 1 : outputMasteryMult(actor, opts)) *
        escDmg,
    ),
  );
  if (isThreeMarkHighTrib) {
    const directKeep = (state.tribulationOrder ?? 0) >= 8 ? 0.2 : 0.42;
    final = Math.max(1, Math.floor(final * directKeep));
  }

  let blocked = false;
  if (target.block > 0 && rng.next() < target.block) {
    final = Math.max(1, Math.floor(final * (1 - BLOCK_REDUCTION)));
    blocked = true;
  }

  const effectiveDodge = Math.max(0, target.dodge - penPct * 0.3);
  if (effectiveDodge > 0 && rng.next() < effectiveDodge) {
    return { amount: 0, crit, blocked: false, dodged: true };
  }

  return { amount: final, crit, blocked, dodged: false };
}

function applyDamageToTarget(
  state: BattleState,
  actor: UnitRuntime,
  target: UnitRuntime,
  amount: number,
  crit: boolean,
  blocked: boolean,
  dodged: boolean,
  rng?: Rng,
  skillHit = false,
  singleHit = true,
  equipmentHit = false,
): number {
  if (dodged) {
    emit(state, 'dodge', { actor: actor.name, actorUid: actor.uid, target: target.name, targetUid: target.uid });
    if (rng) onDodge(state, target, rng);
    return 0;
  }

  let incoming = tryFrontGuard(state, target, amount);
  incoming = coverFrontIncoming(state, target, incoming);
  incoming = capIncomingHit(target, incoming);
  // 首回合防秒线（每日天劫 / 心魔劫 / 第四劫起破劫飞升）：直伤/技能与规则伤同步守住敌方 22% 血线，杜绝 1T FTK！
  if (state.antiFtkTurn1 && state.turn <= 1 && state.enemy.units.includes(target)) {
    const floorHp = Math.max(1, Math.floor(target.maxHp * 0.22));
    const maxHpLoss = Math.max(0, target.hp - floorHp);
    const maxAllowed = target.shield + maxHpLoss;
    incoming = Math.max(0, Math.min(incoming, maxAllowed));
  }
  const shieldBefore = target.shield;
  let shieldAbsorb = Math.min(target.shield, incoming);
  let hpLoss = Math.max(0, incoming - shieldAbsorb);
  if (rng && hpLoss >= target.hp) {
    hpLoss = tryAllyCover(state, target, hpLoss, rng);
  }
  hpLoss = shareIncomingHpLoss(state, target, hpLoss, emit);

  // 先由目标护盾吸收，再把足以击倒目标的溢出生命伤害交给守护者。
  const guardTwin = hpLoss >= target.hp && state.player.units.includes(target)
    ? battleLinks(state).find(t=>t.kind==='chest' && !t.trait && !t.guardUsed && t.targetUid===target.uid &&
      state.player.units.some(u=>u.uid===t.actorUid && u!==target && isLiving(u)))
    : undefined;
  const guardian = guardTwin && state.player.units.find(u=>u.uid===guardTwin.actorUid);
  if (guardian && guardTwin?.kind === 'chest' && hpLoss >= target.hp) {
    const redirected = hpLoss - Math.max(0, target.hp - 1);
    hpLoss -= redirected;
    guardTwin.guardUsed = true;
    guardTwin.guardBleed = guardTwin.guardBleed === 'ready' ? 'pending' : undefined;
    const guardianShield = Math.min(guardian.shield, redirected);
    guardian.shield -= guardianShield;
    const guardianLoss = redirected - guardianShield;
    const hpLost = Math.min(guardian.hp, guardianLoss);
    guardian.hp -= hpLost;
    if (guardianLoss > 0) guardian.recentDamageTaken = (guardian.recentDamageTaken ?? 0) + guardianLoss;
    emit(state, 'follow_up', { actor: guardian.name, actorUid: guardian.uid, target: target.name,
      targetUid: target.uid, amount: redirected, absorbed: guardianShield, source: 'twin_guard', hpLost });
    if (guardian.hp <= 0) resolveLethal(state, guardian, rng, actor);
    else trySecondWind(state, guardian, emit);
    if (guardianShield && !guardian.shield) triggerReturnArrow(state, guardian, actor, rng);
  }
  const knockdown = target.hp - hpLoss <= 0;
  incoming = shieldAbsorb + hpLoss;
  const expectedShieldAfter = Math.max(0, target.shield - Math.min(target.shield, incoming));
  const expectedHpAfter = Math.max(0, target.hp - hpLoss);

  if (blocked) {
    emit(state, 'block', {
      actor: actor.name,
      actorUid: actor.uid,
      target: target.name,
      targetUid: target.uid,
      amount: incoming,
      absorbed: shieldAbsorb,
      hpLoss,
      hpAfter: expectedHpAfter,
      shieldAfter: expectedShieldAfter,
    });
    if (rng) onBlock(state, target, rng);
  } else if (crit) {
    emit(state, 'crit', {
      actor: actor.name,
      actorUid: actor.uid,
      target: target.name,
      targetUid: target.uid,
      amount: incoming,
      absorbed: shieldAbsorb,
      hpLoss,
      hpAfter: expectedHpAfter,
      shieldAfter: expectedShieldAfter,
      knockdown,
    });
    if (rng) onCritHit(state, actor, target, rng);
  } else {
    emit(state, 'hit', {
      actor: actor.name,
      actorUid: actor.uid,
      target: target.name,
      targetUid: target.uid,
      amount: incoming,
      absorbed: shieldAbsorb,
      hpLoss,
      hpAfter: expectedHpAfter,
      shieldAfter: expectedShieldAfter,
      knockdown,
    });
  }

  const hpBefore = target.hp;
  let remain = incoming;
  if (target.shield > 0) {
    const absorb = Math.min(target.shield, remain);
    target.shield -= absorb;
    remain -= absorb;
  }
  if (!equipmentHit && shieldBefore > 0 && target.shield <= 0 && rng) {
    grantShieldBreakQi(state, actor);
  }
  if (remain > 0) {
    const stag = target.statuses.find(
      (s) => s.remaining > 0 && getStatusDef(s.statusId)?.deferIncomingRatio,
    );
    if (stag) {
      const ratio = getStatusDef(stag.statusId)!.deferIncomingRatio!;
      const defer = Math.floor(remain * ratio);
      if (defer > 0) {
        remain -= defer;
        stag.value = (stag.value ?? 0) + defer;
      }
    }
    target.hp = Math.max(0, target.hp - remain);
    if (remain > 0) {
      target.recentDamageTaken = (target.recentDamageTaken ?? 0) + remain;
    }
  if (unitHasStatusFlag(target, 'wakeOnDamage')) {
    const woke = target.statuses.filter((s) => {
      if (s.remaining <= 0) return false;
      return Boolean(getStatusDef(s.statusId)?.wakeOnDamage);
    });
    for (const s of woke) {
      target.statuses = target.statuses.filter((x) => x.statusId !== s.statusId);
      emit(state, 'status_remove', {
        target: target.name,
        status: statusLabel(s.statusId),
        reason: '受伤惊醒',
      });
    }
  }
  }

  const pursuitBase = remain > 0 && isLiving(target) ? remain : 0;
  const dealt = incoming;

  if (dealt > 0 && isLiving(target)) {
    const earth = target.statuses.find(
      (s) => s.remaining > 0 && getStatusDef(s.statusId)?.healOnTakenHit,
    );
    if (earth && !unitHasStatusFlag(target, 'healBlocked')) {
      const heal = Math.max(1, Math.floor(target.maxHp * (earth.value ?? 0.05)));
      const before = target.hp;
      target.hp = Math.min(target.maxHp, target.hp + heal);
      const got = target.hp - before;
      if (got > 0) {
        emit(state, 'heal', { ...eventUnits(target), amount: got });
      }
      const layers = (earth.layers ?? 1) - 1;
      if (layers <= 0) {
        target.statuses = target.statuses.filter((s) => s !== earth);
        emit(state, 'status_remove', {
          target: target.name,
          status: statusLabel(earth.statusId),
          reason: '层数耗尽',
        });
      } else {
        earth.layers = layers;
      }
    }
  }

  if (target.hp <= 0 && !target.dead) {
    resolveLethal(state, target, rng, actor, !equipmentHit);
  }
  const brokeShield = shieldBefore > 0 && target.shield <= 0;
  const absorbedByShield = shieldBefore > 0 && target.shield < shieldBefore;
  if (brokeShield && isLiving(target) && rng) {
    onShieldBroken(state, target, actor, rng);
    triggerBusForSide(state, 'on_ally_shield_break', target, { target: actor, chainFrom: '护盾碎裂' }, rng);
  } else if (absorbedByShield && isLiving(target) && rng) {
    // 己方厚盾受击承震（每名友军每回合限 1 次）：让正统「护盾反震」在常规 PVE 厚盾未被击穿时也能触发因果反打！
    const absorbKey = `sh_abs_t${state.turn}`;
    if (!target.t3State?.[absorbKey]) {
      (target.t3State ??= {})[absorbKey] = 1;
      triggerBusForSide(state, 'on_ally_shield_break', target, { target: actor, chainFrom: '护盾承震' }, rng);
    }
  }
  if (isLiving(target)) trySecondWind(state, target, emit);

  // ─── 吸血 ───
  if (dealt > 0 && actor.lifesteal > 0 && !dodged && isLiving(actor)) {
    const heal = Math.floor(dealt * actor.lifesteal);
    if (heal > 0) {
      actor.hp = Math.min(actor.maxHp, actor.hp + heal);
    }
  }

  // ─── 反伤 (thorns) ───
  if (dealt > 0 && target.thorns > 0 && isLiving(target) && rng) {
    const thornsDmg = Math.max(1, Math.floor(dealt * target.thorns));
    actor.hp = Math.max(0, Math.round((actor.hp - thornsDmg) * 10) / 10);
    state.log.push(`${target.name}【反伤】反弹 ${formatStat(thornsDmg)} 伤害给 ${actor.name}。`);
    if (actor.hp <= 0 && !actor.dead) {
      resolveLethal(state, actor, rng, target);
    }
  }

  // ─── 反击 (counter) ───
  if (dealt > 0 && target.counter > 0 && isLiving(target) && isLiving(actor) && rng) {
    if (rng.next() < target.counter) {
      const counterDmg = Math.max(1, Math.floor(target.atk * 0.5));
      actor.hp = Math.max(0, Math.round((actor.hp - counterDmg) * 10) / 10);
      state.log.push(`${target.name}【反击】反手攻击 ${actor.name}，伤害 ${formatStat(counterDmg)}。`);
      emit(state, 'hit', { actor: target.name, actorUid: target.uid, target: actor.name, targetUid: actor.uid, amount: counterDmg, bypassShield: true, hpAfter: actor.hp, shieldAfter: actor.shield, knockdown: actor.hp <= 0 });
      if (actor.hp <= 0 && !actor.dead) {
        resolveLethal(state, actor, rng, target);
      }
      if (target.counterFollow && isLiving(actor)) {
        const extra = Math.max(1, Math.floor(target.atk * 0.35));
        actor.hp = Math.max(0, Math.round((actor.hp - extra) * 10) / 10);
      emit(state, 'follow_up', { actor: target.name, actorUid: target.uid, target: actor.name, targetUid: actor.uid, amount: extra, bypassShield: true, hpAfter: actor.hp, shieldAfter: actor.shield, standaloneDamage: true });
        if (actor.hp <= 0 && !actor.dead) {
          resolveLethal(state, actor, rng, target);
        }
      }
    }
  }

  // ─── 偷取 (steal) ───
  if (dealt > 0 && actor.steal > 0 && isLiving(target) && rng) {
    if (rng.next() < actor.steal) {
      const buffs = target.statuses.filter((s) => s.remaining > 0 && getStatusDef(s.statusId)?.kind === 'buff');
      if (buffs.length > 0) {
        const stolen = rng.pick(buffs);
        target.statuses = target.statuses.filter((s) => s !== stolen);
        actor.statuses.push({ ...stolen });
        state.log.push(`${actor.name}【偷取】窃取了 ${target.name} 的 ${statusLabel(stolen.statusId)}！`);
      }
    }
  }

  // ─── T3 onTakeDamage + onHitTarget；锁息 ───
  if (dealt > 0 && rng) {
    if (isLiving(target)) {
      onTakeDamage(state, actor, target, dealt, rng);
      if (!target.shadeOf) {
        applyQiOnHit(target, (u, amt) => gainQi(state, u, amt, unitBattleSide(state, u)));
      }
    }
    // 同列前排护卫分摊被切后排的部分实伤（经护卫自身重甲减免，优先吃护盾，直观看见“坦护后排”战棋联动）
    if (!equipmentHit && dealt > 0 && state.player.units.filter((u) => !u.shadeOf).length >= 4) {
      const colTank = findColumnFrontTank(state, target);
      if (colTank && isLiving(colTank)) {
        const share = Math.max(1, Math.round(dealt * 0.28));
        const fromShield = Math.min(colTank.shield, share);
        colTank.shield = Math.max(0, Math.round((colTank.shield - fromShield) * 10) / 10);
        const rem = Math.max(0, share - fromShield);
        if (rem > 0 && colTank.hp > 1) {
          colTank.hp = Math.max(1, Math.round((colTank.hp - rem) * 10) / 10);
        }
      }
    }
    const foes = state.player.units.includes(target) ? state.player.units : state.enemy.units;
    if (!equipmentHit) onHitTarget(state, actor, target, dealt, foes, rng, skillHit, singleHit, (victim, multiplier) => {
      if (!isLiving(actor) || !isLiving(victim)) return 0;
      const extra = computeDamage(state, actor, victim, multiplier, { school: 'phys', hitKind: 'equipment', aoe: true }, rng);
      return applyDamageToTarget(state, actor, victim, extra.amount, extra.crit, extra.blocked, extra.dodged, rng, false, false, true);
    });
    if (!equipmentHit && actor.qiSiphon > 0 && isLiving(target)) {
      const key = `siphon:${state.turn}`;
      target.t3State = target.t3State ?? {};
      if (!target.t3State[key]) {
        const drain = Math.min(actor.qiSiphon, target.qi);
        if (drain > 0) {
          target.qi -= drain;
          target.t3State[key] = true;
          const siphonLabel =
            state.tribulationOrder === 5 && state.enemy.units.includes(actor) ? '裂魂抽气' : '汲灵';
          state.log.push(`【${siphonLabel}】${actor.name} 命中吸取 ${target.name} ${Math.round(drain)} 点灵气！`);
        }
      }
    }
  }

  const links = battleLinks(state);
  const hit = !equipmentHit && isLiving(actor)
    ? hitContext(state,actor,target,Math.min(remain,hpBefore),shieldAbsorb,skillHit,rng) : undefined;
  if (hit && brokeShield) {
    runHitRules({...hit,absorbed:shieldBefore},'onShieldBreak');
    triggerBusForSide(state, 'on_shield_break', actor, { target, absorbed: shieldBefore, isSkill: skillHit, chainFrom: '破盾' }, rng);
  }
  if (hit && dealt > 0) {
    runHitRules(hit,'onDirectHit');
    triggerBusForSide(state, 'on_direct_hit', actor, { target, amount: hit.loss, isSkill: skillHit, chainFrom: skillHit ? '技能直击' : '普攻直击' }, rng);
    if (crit) {
      triggerBusForSide(state, 'on_crit', actor, { target, amount: dealt, isSkill: skillHit, chainFrom: '暴击' }, rng);
    }
  }
  if (!equipmentHit && dealt > 0 && isLiving(target) && unitBattleSide(state, actor) !== unitBattleSide(state, target)) {
    const defAllies = state.player.units.includes(target) ? state.player.units : state.enemy.units;
    const defFoes = defAllies === state.player.units ? state.enemy.units : state.player.units;
    dispatchRuleBus({
      state,
      trigger: 'on_ally_attacked',
      actor,
      target,
      allies: defAllies,
      foes: defFoes,
      amount: dealt,
      chainFrom: '受击反震',
      actions: buildBusActions(state, rng),
    });
  }
  if (remain > 0 && isLiving(target)) for (const link of links) {
    if (link.actorUid !== target.uid || link.amount) continue;
    linkedHooks(link)?.onLinkedHurt?.(target,link,state,emit);
    if (link.amount) pairedHooks(target)?.onLinkedHurt?.(target,link,state,emit);
  }
  const twin = links.find(t=>t.actorUid===actor.uid && t.kind===(skillHit?'chest':'person'));
  if (twin && !twin.amount && hit && hit.loss > 0 && isLiving(actor) && state.enemy.units.includes(target)) {
    linkedHooks(twin)?.onLinkedDamage?.(hit,twin);
    if (twin.amount) pairedHooks(actor)?.onLinkedDamage?.(hit,twin);
  }
  if (!equipmentHit && !skillHit && twin?.kind === 'person' && !twin.trait && !twin.amount && twin.actorUid === actor.uid &&
      pursuitBase && isLiving(actor) && isLiving(target) && state.enemy.units.includes(target)) {
    // 已结算的扣血作为基数。追击只结算一次扣血和濒死，不递归普攻、回气或器纹。
    const extra = Math.min(target.hp, Math.floor(pursuitBase * TWIN.pursuitPercent / 100));
    if (extra > 0) {
      twin.amount = extra;
      twin.targetUid = target.uid;
      resolveRuleDamage(state,actor,target,extra,()=>({source:'twin'}),rng,{bypass:true});
      triggerBusForSide(state, 'on_pursuit', actor, { target, amount: extra, chainFrom: '追击' }, rng);
      // 追击已经消耗本场唯一机会；接应只产生一次独立伤害，不派生命中、回气或额外追击。
      const helper = state.player.units.find(u => u.uid === twin.assistUid && isLiving(u));
      if (helper) {
        const victim = isLiving(target) ? target :
          state.enemy.units.filter(isLiving).sort((a,b) => b.slot - a.slot)[0];
        if (victim) {
          const hit = Math.floor(helper.atk * TWIN.assistPercent / 100);
          resolveRuleDamage(state,helper,victim,hit,()=>({source:'twin_assist',owner:actor.name}),rng,{arrow:true});
        }
      }
    }
  }
  if (brokeShield) triggerReturnArrow(state, target, actor, rng);
  return dealt;
}

function applyOneStatus(
  state: BattleState,
  actor: UnitRuntime,
  target: UnitRuntime,
  def: ApplyStatusDef,
  rng: Rng,
  suppressDotBus = false,
): void {
  if (!isLiving(target)) return;
  const statusMeta = getStatusDef(def.statusId);
  const label = statusLabel(def.statusId);
  const gate = rankGate(target.rank ?? 'normal', def.statusId);
  if (gate === 'immune') {
    emit(state, 'status_block', {
      actor: actor.name,
      target: target.name,
      status: label,
      reason: '抗控免疫',
    });
    return;
  }

  const maxApplies = statusMeta?.maxBattleApplies;
  if (maxApplies != null) {
    const landed = target.statusApplyCounts[def.statusId] ?? 0;
    if (landed >= maxApplies) {
      emit(state, 'status_block', {
        actor: actor.name,
        target: target.name,
        status: label,
        reason: '本场已达上限',
      });
      return;
    }
  }

  const isAllyBuff = statusMeta?.kind === 'buff';
  const guaranteed = isAllyBuff || !!statusMeta?.guaranteedLand;
  const applyRate = guaranteed
    ? (def.chance ?? 1)
    : hostileStatusApplyRate(actor.role, actor.masteryRating, def, target.fortuneRating);
  if (rng.next() > applyRate) {
    if (!guaranteed && statusMeta?.kind !== 'buff') {
      emit(state, 'resist', { actor: actor.name, target: target.name, status: label });
    }
    return;
  }

  let duration = def.duration ?? 1;
  if (gate === 'halve') duration = Math.max(1, Math.floor(duration * 0.5));
  // 控制精通：硬控/有 DR 桶 / 强扰乱 加时长
  const needsCtrlDuration =
    statusMeta?.kind === 'cc' ||
    !!statusMeta?.ccDrBucket ||
    statusMeta?.forceRandomTarget === true;
  if (needsCtrlDuration) {
    duration = Math.max(1, Math.round(duration * controlDurationMult(actor)));
    duration = ccDurationReduction(target, duration);
  }

  const ccBucket = statusCcDrBucket(def.statusId);
  if (ccBucket) {
    const adjusted = applyCcDrDuration(target, ccBucket, duration);
    if (adjusted == null) {
      emit(state, 'status_block', {
        actor: actor.name,
        target: target.name,
        status: label,
        reason: '控制衰减免疫',
      });
      return;
    }
    duration = adjusted;
  }

  const beforeTenacity = duration;
  if (state.attributeSeed != null && statusMeta?.blocksAct && unitBattleSide(state, actor) !== unitBattleSide(state, target)) {
    duration = tenaciousDuration(duration, target.tenacityRating, state.attributeSeed, state.events.length);
  }

  if (statusMeta?.appliesAsShield) {
    const shieldAmt = Math.max(
      1,
      Math.floor(
        attackPower(actor, resolveDamageSchool(actor.skill, 'guard')) *
          (actor.skill.multiplier || 1) *
          shieldMasteryMult(actor),
      ),
    );
    const gained = addShieldCapped(target, shieldAmt, state.turn, isEscalationBattle(state));
    if (gained > 0) {
      emit(state, 'shield_gain', { ...eventUnits(actor, target), amount: gained, shieldAfter: target.shield });
    }
    return;
  }

  let value = def.value;
  if (statusMeta?.incomingDefMultFromValue && value != null) {
    value = shredValueWithMastery(actor, value);
  } else if (statusMeta?.incomingDamageTakenFromValue && value != null) {
    value = markPreyValueWithMastery(actor, value);
  }

  if (statusMeta?.stack === 'layers') {
    const existing = target.statuses.find((s) => s.statusId === def.statusId);
    const maxLayers = statusMeta.maxLayers ?? 99;
    const layers = Math.min(maxLayers, (existing?.layers ?? 0) + (def.layers ?? 1));
    target.statuses = target.statuses.filter((s) => s.statusId !== def.statusId);
    target.statuses.push({
      statusId: def.statusId,
      layers,
      remaining: duration,
      value: value ?? 0.03,
      sourceUid: actor.uid,
    });
  } else {
    target.statuses = target.statuses.filter((s) => s.statusId !== def.statusId);
    target.statuses.push({
      statusId: def.statusId,
      remaining: duration,
      value,
      layers: def.layers,
      sourceUid: actor.uid,
    });
  }

  if (maxApplies != null) {
    target.statusApplyCounts[def.statusId] = (target.statusApplyCounts[def.statusId] ?? 0) + 1;
  }

  enforceStatusSoftCap(target);

  emit(state, 'status_apply', {
    actor: actor.name,
    actorUid: actor.uid,
    target: target.name,
    targetUid: target.uid,
    status: label,
    duration,
    ...(duration < beforeTenacity && {
      tenacitySaved: beforeTenacity - duration,
      report: `${target.name} 获得${label}（坚韧 ${beforeTenacity}→${duration} 动）。`,
    }),
  });

  tryReflectCc(state, actor, target, def.statusId, duration, emit);

  // T3 hook: onStatusApplied (handles fx_heal_on_cc, fx_debuff_reflect)
  onStatusApplied(state, actor, target, def.statusId, rng);

  if (
    !suppressDotBus &&
    (def.statusId === 'bleed' || def.statusId === 'poison' || def.statusId === 'burn') &&
    unitBattleSide(state, actor) !== unitBattleSide(state, target)
  ) {
    triggerBusForSide(state, 'on_dot_apply', actor, { target, chainFrom: label }, rng);
  }
}

function applySkillEffects(
  state: BattleState,
  actor: UnitRuntime,
  targets: UnitRuntime[],
  skill: SkillDef,
  rng: Rng,
  allies?: UnitRuntime[],
): void {
  runSkillEffects(skill.effects, {
    state,
    actor,
    targets,
    allies: allies ?? [],
    rng,
    emit,
    grantQi: (s, u, amt) => gainQi(s, u, amt, unitBattleSide(s, u)),
    attackPower,
    shieldMasteryMult,
  });
}

function applyStatuses(
  state: BattleState,
  actor: UnitRuntime,
  targets: UnitRuntime[],
  skill: SkillDef,
  rng: Rng,
): void {
  for (const target of targets) {
    for (const def of skill.applyStatus) {
      applyOneStatus(state, actor, target, def, rng);
    }
  }
}

function tickStatusesOnAct(state: BattleState, unit: UnitRuntime, rng: Rng): void {
  const expired: string[] = [];
  unit.statuses = unit.statuses
    .map((s) => ({ ...s, remaining: s.remaining - 1 }))
    .filter((s) => {
      if (s.remaining > 0) return true;
      expired.push(s.statusId);
      return false;
    });
  for (const id of expired) onStatusExpire(state, unit, id, rng);
}

function roundQi(v: number): number {
  return Math.round(v * 100) / 100;
}

function applyQiGain(state: BattleState, unit: UnitRuntime, amount: number, side: 'player' | 'enemy'): number {
  if (unitHasStatusFlag(unit, 'blocksQiGain')) return 0;
  const scaled = Math.max(0, roundQi(amount * encounterQiRegenMult(state, side)));
  const before = unit.qi;
  unit.qi = Math.min(unit.maxQi, roundQi(unit.qi + scaled));
  return roundQi(unit.qi - before);
}

function turnStart(state: BattleState, unit: UnitRuntime, side: 'player' | 'enemy', rng: Rng): void {
  const dot = applyEncounterRowDots(state, unit, side);
  if (dot > 0) {
    state.log.push(`${unit.name} 受词缀压迫 ${formatStat(dot)} 点。`);
    if (unit.hp <= 0 && !resolveLethal(state,unit,rng)) return;
  }
  const room = Math.min(5, unit.maxQi - unit.qi);
  const gained = room > 0 ? applyQiGain(state, unit, room, side) : 0;
  emit(state, 'turn_start', {
    actor: unit.name,
    qiGain: gained,
    qi: unit.qi,
    maxQi: unit.maxQi,
  });

  let suppressBleed = false;
  for (const link of battleLinks(state)) {
    if (link.kind !== 'chest' || link.guardBleed !== 'pending' || link.targetUid !== unit.uid) continue;
    link.guardBleed = undefined;
    suppressBleed = true;
  }
  runStatusTicksOnAct(state, unit, emit, status => {
    const source = status.sourceUid && [...state.player.units,...state.enemy.units].find(u=>u.uid===status.sourceUid);
    resolveLethal(state,unit,rng,source || undefined,false);
  }, suppressBleed);
  if (!isLiving(unit)) return;
  for (const hook of traitHooks(unit)) hook.onActionStart?.(state,unit,emit);
  if (unit.recentDamageTaken) {
    unit.recentDamageTaken = Math.floor(unit.recentDamageTaken * 0.5);
  }
  fxTurnStart(state, unit, rng);
}

function gainQi(state: BattleState, unit: UnitRuntime, amount: number, side: 'player' | 'enemy'): void {
  if ((state.shadowRules ?? 0) >= 2 && unit.shadeOf) return;
  const gained = applyQiGain(state, unit, amount, side);
  if (gained > 0) {
    emit(state, 'qi_gain', { actor: unit.name, qiGain: gained, qi: unit.qi, maxQi: unit.maxQi });
  }
}

function pickHavocTarget(allUnits: UnitRuntime[], rng: Rng): UnitRuntime | null {
  const living = livingUnits(allUnits);
  if (living.length === 0) return null;
  return rng.pick(living);
}

function resolveSkillTargets(
  state: BattleState,
  actor: UnitRuntime,
  skill: SkillDef,
  allies: UnitRuntime[],
  foes: UnitRuntime[],
  allUnits: UnitRuntime[],
  rng: Rng,
): { targets: UnitRuntime[]; focus: UnitRuntime | null } {
  const isHeal = skill.tags.includes('heal');

  if (unitHasStatusFlag(actor, 'forceRandomTarget')) {
    const t = pickHavocTarget(allUnits, rng);
    return { targets: t ? [t] : [], focus: t };
  }

  if (isHeal) {
    const wounded = (state.shadowRules ?? 0) >= 2 && allies.some(u=>u.shadeOf)
      ? allies.filter(u => !u.shadeOf && u.hp < u.maxHp && !unitHasStatusFlag(u,'healBlocked')) : [];
    const focus = pickAllyHealFocus(wounded) ?? pickAllyHealFocus(allies);
    const targets = resolveTargets(skill.targetPattern, allies, focus, rng);
    return { targets, focus };
  }

  return hostileSkillTargets(actor,skill,foes,rng);
}

function canUseSkill(unit: UnitRuntime): boolean {
  if (unitHasStatusFlag(unit, 'blocksSkill')) return false;
  if (unitHasStatusFlag(unit, 'forceBasicAttack')) return false;
  return unit.qi >= unit.skill.qiCost;
}

function chooseAiAction(
  unit: UnitRuntime,
  allies: UnitRuntime[],
  foes: UnitRuntime[],
  rng: Rng,
): ActionKind {
  if (unitHasStatusFlag(unit, 'forceBasicAttack')) return 'attack';
  if (unitHasStatusFlag(unit, 'blocksBasic') && canUseSkill(unit)) return 'skill';

  const skill = unit.skill;
  const roll = rng.next();

  if (canUseSkill(unit)) {
    if (skill.tags.includes('heal')) {
      const hurt = livingUnits(allies).some((u) => u.hp / u.maxHp < 0.7);
      const canRevive =
        Boolean(skill.effects?.some((e) => e.kind === 'revive_ally')) &&
        allies.some((u) => u.dead || u.hp <= 0);
      if ((hurt || canRevive) && roll < skill.aiWeight) return 'skill';
    }
    if (skill.tags.includes('guard')) {
      const keepStacking = skill.tags.includes('sustain');
      const need =
        keepStacking ||
        unit.hp / unit.maxHp < 0.55 ||
        livingUnits(allies).some((u) => rowOf(u.slot) === 'front' && u.hp / u.maxHp < 0.5);
      if (need && roll < skill.aiWeight) return 'skill';
    }
    if (skill.tags.includes('pierce')) {
      const backAlive = livingUnits(foes).some((u) => rowOf(u.slot) !== 'front');
      if (backAlive && roll < skill.aiWeight) return 'skill';
    }
    if (skill.tags.includes('aoe') && roll < skill.aiWeight) return 'skill';
    if (roll < skill.aiWeight) return 'skill';
  }

  return 'attack';
}

function labelAction(kind: ActionKind, skill?: SkillDef): string {
  if (kind === 'skill') return `技能·${skill?.name ?? ''}`;
  return '普攻';
}

function applyAttack(
  state: BattleState,
  actor: UnitRuntime,
  foes: UnitRuntime[],
  allUnits: UnitRuntime[],
  rng: Rng,
): void {
  if (unitHasStatusFlag(actor, 'blocksBasic')) return;

  let target: UnitRuntime | null;
  if (unitHasStatusFlag(actor, 'forceRandomTarget')) {
    target = pickHavocTarget(allUnits, rng);
  } else {
    const policy = resolveFocusPolicy(undefined, actor.focusPolicy);
    target = tauntLockedFocus(actor, foes) ?? pickEnemyFocus(foes, actor, { pierce: false, policy, rng });
  }
  if (!target) return;

  const result = computeDamage(state, actor, target, 1, { single: true, school: 'phys', hitKind: 'attack', foes }, rng);
  applyDamageToTarget(state, actor, target, result.amount, result.crit, result.blocked, result.dodged, rng, false);
  gainQi(state, actor, 20 + (actor.basicQiBonus ?? 0), unitBattleSide(state, actor));
}

function applySkill(
  state: BattleState,
  actor: UnitRuntime,
  allies: UnitRuntime[],
  foes: UnitRuntime[],
  allUnits: UnitRuntime[],
  rng: Rng,
): void {
  const baseSkill = actor.skill;
  if (!canUseSkill(actor)) {
    applyAttack(state, actor, foes, allUnits, rng);
    return;
  }

  actor.qi -= baseSkill.qiCost;
  const castIndex = actor.skillCastCount ?? 0;

  if (skillAction(baseSkill) === 'shield') {
    const skill = resolveSoftModes(baseSkill, {
      actor,
      allies,
      foes,
      targets: [actor],
    });
    const school = resolveDamageSchool(skill, 'guard');
    const shieldAmt = Math.max(
      1,
      Math.floor(
        attackPower(actor, school) *
          skill.multiplier *
          shieldMasteryMult(actor) *
          skillOutgoingDamageMult(actor, actor, skill),
      ),
    );
    grantSelfSkillShield(state, actor, shieldAmt, rng);
    actor.skillCastCount = castIndex + 1;
    applySkillEffects(state, actor, [actor], skill, rng, allies);
    const fromTaken = healFromTakenAmount(actor, skill);
    if (fromTaken > 0 && !unitHasStatusFlag(actor, 'healBlocked')) {
      const actualAmount = Math.min(actor.maxHp - actor.hp, fromTaken);
      actor.hp = Math.min(actor.maxHp, actor.hp + fromTaken);
      actor.recentDamageTaken = 0;
      emit(state, 'heal', { ...eventUnits(actor), amount: fromTaken, actualAmount });
    }
    onSkillCast(state, actor, rng, allies);
    triggerBusForSide(state, 'on_skill_cast', actor, { isSkill: true, chainFrom: skill.name }, rng);
    if (actor.qiRefund > 0) gainQi(state, actor, actor.qiRefund, unitBattleSide(state, actor));
    return;
  }

  const actorSide = unitBattleSide(state, actor);
  const { targets } = resolveSkillTargets(state, actor, baseSkill, allies, foes, allUnits, rng);
  const context = { actor, allies, foes, targets };
  const skill = resolveSoftModes(baseSkill, context);
  if (skill !== baseSkill && state.enemy.units.includes(actor) && targets.length) {
    emit(state,'follow_up',{source:'enemy_mode', actor:actor.name,actorUid:actor.uid,
      targetUid:targets[0]!.uid,skillId:skill.id,
      artReport:`${actor.name}【${skill.name}】${targets[0]!.name} · ${activeSoftModeCopies(baseSkill,context).join('、')}`});
  }

  if (skill.tags.includes('heal')) {
    const school = resolveDamageSchool(skill, 'heal');
    const shares: HealShare[] = [];
    let unblocked = false;
    const encounterHealMult = encounterHealSkillMult(state, actorSide);
    let healedAmount = 0;
    let overflowAmount = 0;
    for (const target of targets) {
      if (!isLiving(target)) continue;
      if (unitHasStatusFlag(target, 'healBlocked')) {
        if (target.hp < target.maxHp) emit(state, 'heal_denied', { actor: actor.name, actorUid: actor.uid,
          target: target.name, targetUid: target.uid });
        continue;
      }
      const amount = Math.max(
        1,
        Math.floor(
          attackPower(actor, school) *
            skill.multiplier *
            healMasteryMult(actor, skill.tags.includes('aoe')) *
            skillHealMult(target, skill, actor) *
            conditionHealMult(actor) *
            encounterHealMult *
            (isEscalationBattle(state) ? turnEscalationSustainMult(state.turn) : 1),
        ),
      );
      if (!target.shadeOf) unblocked = true;
      const {applied, overflow} = restoreHp(target, amount);
      // 额外回复仅补剩余缺口，不进入导流、逆流、追疗和分身复制的基数。
      const extra = state.attributeSeed == null ? 0 :
        restoreHp(target, Math.floor(applied * receivedHealingBonus(target.tenacityRating))).applied;
      applyLinkHealOverflow(state, actor, target, overflow, emit);
      if (!target.shadeOf) overflowAmount += overflow;
      if (applied > 0) for (const hook of traitHooks(target)) {
        if (hook.onHealReceived) shares.push(hook.onHealReceived(target, applied));
      }
      if (applied > 0) emit(state, 'heal', { actor: actor.name, actorUid:actor.uid, target: target.name, targetUid:target.uid,
        amount: Math.round((applied + extra) * 10) / 10, source:'direct_heal', ...(extra > 0 && {
          tenacityBonus: extra, report: `${actor.name} 为${target.name}回复 ${formatStat(applied + extra)} 生命（含坚韧 +${formatStat(extra)}）。`,
        }) });
      healedAmount += applied;
      onHealApplied(state, actor, target, rng);
    }
    // 群疗先按原值逐人结算，避免导流抢占后续目标的直疗。
    for (const share of shares) {
      overflowAmount += applyHealShare(state, allies, share, emit);
      dispatchRuleBus({
        state,
        trigger: 'on_heal_share',
        actor: share.owner,
        allies,
        foes,
        amount: share.amount,
        chainFrom: share.name,
        actions: buildBusActions(state, rng),
      });
    }
    triggerOverhealFlow(state, actor, allies, foes, overflowAmount, rng);
    applySkillEffects(state, actor, targets, skill, rng, allies);
    if (unblocked && !actor.shadeOf) {
      // 一次主动施疗只有一个复起名额，按阵位而非入队顺序处理。
      for (const fallen of allies.filter(u=>u.dead).sort((a,b)=>a.slot-b.slot)) {
        if (traitHooks(fallen).some(h=>h.onAllyHealCast?.(state,fallen,actor,emit))) {
          dispatchRuleBus({
            state,
            trigger: 'on_ally_revive',
            actor,
            target: fallen,
            allies,
            foes,
            chainFrom: '返魂复起',
            actions: buildBusActions(state, rng),
          });
          break;
        }
      }
    }
    afterHealSkill(state, actor, skill, allies, healedAmount, emit);
    actor.skillCastCount = castIndex + 1;
    onSkillCast(state, actor, rng, allies);
    triggerBusForSide(state, 'on_skill_cast', actor, { isSkill: true, chainFrom: skill.name }, rng);
    if (actor.qiRefund > 0) gainQi(state, actor, actor.qiRefund, actorSide);
    const link = battleLinks(state).find(t=>t.kind==='person' && t.actorUid===actor.uid);
    if (healedAmount > 0 && link?.kind === 'person' && link.poisonMedic && !link.targetUid && link.actorUid === actor.uid) {
      const victim = livingUnits(foes).sort((a, b) => b.hp - a.hp || a.slot - b.slot)[0];
      if (victim) {
        link.targetUid = victim.uid;
        applyOneStatus(state, actor, victim, { statusId: 'poison', duration: POISON_MEDIC.duration,
          value: POISON_MEDIC.percent / 100 }, rng);
        dispatchRuleBus({
          state,
          trigger: 'on_poison_apply',
          actor,
          target: victim,
          allies,
          foes,
          chainFrom: '毒医施毒',
          actions: buildBusActions(state, rng),
        });
      }
    }
    return;
  }

  if (targets.length === 0) {
    applyAttack(state, actor, foes, allUnits, rng);
    return;
  }

  const pierce = skill.tags.includes('pierce');
  const aoe = skill.tags.includes('aoe') || skill.targetPattern !== 'single';
  const school = resolveDamageSchool(skill, 'skill');
  const livingBefore = new Set(targets.filter((t) => isLiving(t)).map((t) => t.uid));

  applyBloodPactCost(state, actor, skill, emit);

  let totalDealt = 0;
  for (const target of targets) {
    // 前一次命中的即时器纹可能已击倒后续目标，不能再计算尸体伤害或消耗随机数。
    if (!isLiving(target)) continue;
    const result = computeDamage(
      state,
      actor,
      target,
      skill.multiplier,
      { pierce, aoe, single: !aoe, school, skill, hitKind: 'skill', foes },
      rng,
    );
    totalDealt += applyDamageToTarget(state, actor, target, result.amount, result.crit, result.blocked, result.dodged, rng, true, !aoe);
    if (!isLiving(actor)) return;
  }

  // ─── echo（回响）：技能后概率再次触发（50%伤害）───
  if (actor.echo > 0 && rng.next() < actor.echo && targets.length > 0) {
    const echoTarget = targets.find((t) => isLiving(t));
    if (echoTarget) {
      const echoResult = computeDamage(
        state,
        actor,
        echoTarget,
        skill.multiplier * 0.5,
        { pierce, aoe: false, single: true, school, skill, hitKind: 'skill', foes },
        rng,
      );
      state.log.push(`${actor.name}【回响】技能再次爆发！`);
      applyDamageToTarget(state, actor, echoTarget, echoResult.amount, echoResult.crit, echoResult.blocked, echoResult.dodged, rng, true);
      if (!isLiving(actor)) return;
    }
  }

  applyStatuses(state, actor, targets, skill, rng);
  applySkillEffects(state, actor, targets, skill, rng, allies);

  // 升星等点亮的连击钩子（配置 followUp）
  if (skill.followUp && targets.length > 0 && rng.next() < skill.followUp.chance) {
    const mult = skill.followUp.multiplier ?? 0.5;
    const focus = targets[0]!;
    if (isLiving(focus)) {
      const result = computeDamage(
        state,
        actor,
        focus,
        mult,
        { pierce, aoe: false, single: true, school, skill, hitKind: 'skill', foes },
        rng,
      );
      applyDamageToTarget(state, actor, focus, result.amount, result.crit, result.blocked, result.dodged, rng, true);
      emit(state, 'follow_up', {
        actor: actor.name,
        target: focus.name,
        amount: result.amount,
      });
    }
  }

  if (!isLiving(actor)) return;
  const killCount = targets.filter((t) => livingBefore.has(t.uid) && t.dead).length;
  const refund = qiRefundOnKill(skill, killCount, actor);
  if (refund > 0) {
    gainQi(state, actor, refund, actorSide);
  }
  const killHeal = hpHealOnKill(actor, skill, killCount);
  if (killHeal > 0 && !unitHasStatusFlag(actor, 'healBlocked')) {
    const actualAmount = Math.min(actor.maxHp - actor.hp, killHeal);
    actor.hp = Math.min(actor.maxHp, actor.hp + killHeal);
    emit(state, 'heal', { ...eventUnits(actor), amount: killHeal, actualAmount });
  }

  bumpFocusStreak(actor, targets[0]);
  const atone = atonementHealAmount(skill, totalDealt, actor);
  if (atone > 0) {
    const lowest = pickLowestHpLiving(allies);
    if (lowest && !unitHasStatusFlag(lowest, 'healBlocked')) {
      const before = lowest.hp;
      lowest.hp = Math.min(lowest.maxHp, lowest.hp + atone);
      const got = lowest.hp - before;
      if (got > 0) emit(state, 'heal', { ...eventUnits(actor, lowest), amount: got });
    }
  }
  const fromTaken = healFromTakenAmount(actor, skill);
  if (fromTaken > 0 && !unitHasStatusFlag(actor, 'healBlocked')) {
    const actualAmount = Math.min(actor.maxHp - actor.hp, fromTaken);
    actor.hp = Math.min(actor.maxHp, actor.hp + fromTaken);
    actor.recentDamageTaken = 0;
    emit(state, 'heal', { ...eventUnits(actor), amount: fromTaken, actualAmount });
  }

  afterOffensiveSkill({
    state,
    actor,
    skill,
    targets,
    foes,
    rng,
    totalDealt,
    killCount,
    emit,
    hitTarget: (t, multiplier) => {
      if (!isLiving(actor) || !isLiving(t)) return 0;
      const result = computeDamage(
        state,
        actor,
        t,
        multiplier,
        { pierce, aoe: false, single: true, school, skill, hitKind: 'skill', foes },
        rng,
      );
      return applyDamageToTarget(state, actor, t, result.amount, result.crit, result.blocked, result.dodged, rng, true);
    },
  });

  if (!isLiving(actor)) return;
  actor.skillCastCount = castIndex + 1;
  onSkillCast(state, actor, rng, allies);
  triggerBusForSide(state, 'on_skill_cast', actor, { isSkill: true, chainFrom: skill.name }, rng);
  if (actor.qiRefund > 0) gainQi(state, actor, actor.qiRefund, actorSide);
  triggerWeaponSpirit(state,actor,rng);
}

function applyAction(
  state: BattleState,
  actor: UnitRuntime,
  kind: ActionKind,
  allies: UnitRuntime[],
  foes: UnitRuntime[],
  allUnits: UnitRuntime[],
  rng: Rng,
): void {
  if (!isLiving(actor)) return;

  let resolved = kind;
  if (unitHasStatusFlag(actor, 'forceBasicAttack')) resolved = 'attack';

  emit(state, 'action', { actor: actor.name, actorUid: actor.uid, action: labelAction(resolved, actor.skill) });
  prepareTempoAction(state, actor);

  const from = state.events.length;
  const casts = actor.skillCastCount ?? 0;
  if (resolved === 'attack') applyAttack(state, actor, foes, allUnits, rng);
  else applySkill(state, actor, allies, foes, allUnits, rng);
  // 技能和器纹驱散不走直接扣血路径。
  for (const victim of foes) {
    if (victim.t3State?.arrowBreaker === actor.uid) triggerReturnArrow(state, victim, actor, rng);
    if (victim.t3State?.borrowedBy === actor.uid) {
      delete victim.t3State.borrowedBy;
      if (isLiving(actor) && isLiving(victim)) triggerReturnArrow(state,actor,victim,rng,'borrow');
    }
  }
  if (!state.shadowRules || !isLiving(actor)) return;
  const skill = (actor.skillCastCount ?? 0) > casts;
  const heal = skill && skillAction(actor.skill)==='heal';
  if (heal) {
    const recalled = raiseShadow(state,actor,true);
    if (recalled) {
      dispatchRuleBus({
        state,
        trigger: 'on_shadow_recall',
        actor,
        target: recalled,
        allies,
        foes,
        chainFrom: '回魂骨召影',
        actions: buildBusActions(state, rng),
      });
    }
  }
  const rankedRules = state.shadowRules >= 2;
  const hits = state.events.slice(from).filter(e=>{
    if (heal) return rankedRules ? e.payload.source==='direct_heal' && e.payload.actorUid===actor.uid
      : e.code==='heal' && e.payload.actor===actor.name;
    return ['hit','crit','block'].includes(e.code) && e.payload.actorUid===actor.uid &&
      (!rankedRules || Number(e.payload.amount)>0) && foes.some(f=>f.uid===e.payload.targetUid);
  });
  if (!hits.length) return;
  // 只读取本次直击的基数，派生伤害不进入下一轮复制、吸血或回气。
  const copies = allies.filter(u=>u.shadeOf===actor.uid && !u.weaponSpiritOf && isLiving(u));
  const power = !heal && allies === state.player.units
    ? shadowRankPower(copies.map(u=>u.slot), allies, state.shadowRules) : 0;
  if (power) {
    const victim = livingUnits(foes).filter(u=>u.shield>0).sort((a,b)=>b.shield-a.shield || a.slot-b.slot)[0];
    if (victim) {
      const taken = Math.round(Math.min(victim.shield, actor.atk * power) * 10) / 10;
      const loss = Math.round(Math.min(victim.hp, taken) * 10) / 10;
      victim.shield = Math.max(0, Math.round((victim.shield - taken) * 10) / 10);
      victim.hp = Math.max(0, Math.round((victim.hp - loss) * 10) / 10);
      shadowEvent(state, actor, `夺盾阵 · 碎${victim.name}护盾 ${formatStat(taken)}，反噬 ${formatStat(loss)}`, {
        art:'shatter', target:victim.name, targetUid:victim.uid, amount:Math.round((taken+loss)*10)/10, absorbed:taken, standaloneDamage:true,
      });
      if (victim.hp<=0) resolveLethal(state,victim,undefined,actor);
      if (!victim.shield) triggerReturnArrow(state, victim, actor, rng);
      if (!isLiving(actor)) return;
    }
  }
  if (skill && actor.reflection) {
    actor.reflection=false;
    copies.unshift({...actor,slot:(10-actor.slot) as UnitRuntime['slot'],name:`${actor.name}·倒影`});
  }
  const targets = new Set(hits.map(e=>e.payload.targetUid ?? e.payload.target));
  const amount = Number(hits[0]!.payload.amount) - Number(hits[0]!.payload.tenacityBonus ?? 0);
  const copyRate = heal ? .25 : copyDamageRate(actor);
  for (const copy of copies) {
    if (!isLiving(actor)) break;
    if (!isLiving(copy)) continue;
    const base=Math.max(1,Math.floor(amount*(copy.shadeOf ? copyRate : 1)));
    const pool=livingUnits(heal ? allies : foes)
      .filter(u=>!heal || (!rankedRules || u.hp < u.maxHp) && !unitHasStatusFlag(u,'healBlocked'));
    const dist=(u:UnitRuntime)=>Math.abs((u.slot-1)%3-(copy.slot-1)%3);
    pool.sort((a,b)=>{
      const priority = heal && rankedRules ? Number(!!a.shadeOf)-Number(!!b.shadeOf) : 0;
      return priority || (heal ? a.hp/a.maxHp-b.hp/b.maxHp : rowRank(a.slot)-rowRank(b.slot)) ||
        dist(a)-dist(b) || a.slot-b.slot;
    });
    for (const target of pool.slice(0,targets.size)) {
      if (!isLiving(actor) || !isLiving(copy)) break;
      if(!isLiving(target)) continue;
      if(heal) {
        const restored=Math.round(Math.min(Math.max(0, target.maxHp-target.hp),base)*10)/10;
        target.hp=Math.min(target.maxHp, Math.round((target.hp+restored)*10)/10);
        if(restored) emit(state,'heal',{actor:copy.name,actorUid:copy.uid,target:target.name,targetUid:target.uid,amount:restored,source:'shadow'});
      } else {
        const absorbed=Math.round(Math.min(target.shield,base)*10)/10;
        target.shield=Math.max(0, Math.round((target.shield-absorbed)*10)/10);
        const loss=Math.round(Math.min(target.hp,Math.max(0, base-absorbed))*10)/10;
        target.hp=Math.max(0, Math.round((target.hp-loss)*10)/10);
        const totalAmt = Math.round((loss+absorbed)*10)/10;
        shadowEvent(state,copy,`${copy.name} → ${target.name} · ${formatStat(totalAmt)}`,{target:target.name,targetUid:target.uid,
          amount:totalAmt,absorbed,standaloneDamage:true});
        if(target.hp<=0) resolveLethal(state,target,undefined,actor);
        if (absorbed && !target.shield) triggerReturnArrow(state, target, copy.shadeOf ? copy : actor, rng);
      }
    }
  }
}

/** 化形武器只补一次物理攻击，不复制技能和器纹，也不继续触发副作用。 */
function triggerWeaponSpirit(state: BattleState, owner: UnitRuntime, rng: Rng) {
  if (!isLiving(owner) || owner.shadeOf) return;
  const playerSide = state.player.units.includes(owner);
  const allies = playerSide ? state.player.units : state.enemy.units;
  const foes = playerSide ? state.enemy.units : state.player.units;
  const spirit = allies.find(unit => unit.weaponSpiritOf === owner.uid && isLiving(unit));
  if (!spirit) return;
  const target = livingUnits(foes).filter(unit => colOf(unit.slot) === colOf(spirit.slot))
    .sort((a, b) => rowRank(a.slot) - rowRank(b.slot) || a.slot - b.slot)[0];
  if (!target) return;
  const shieldBefore = target.shield;
  const hit = computeDamage(state, spirit, target, 0.75, {
    school: 'phys', hitKind: 'equipment', single: true, foes,
  }, rng);
  const amount = applyDamageToTarget(state, spirit, target, hit.amount, false, false, hit.dodged, rng, false, true, true);
  const report = `${spirit.name}应招 · ${target.name} ${formatStat(amount)}`;
  state.log.push(report);
  emit(state, 'follow_up', { source: 'weapon_spirit', actor: spirit.name, actorUid: spirit.uid,
    owner: owner.name, ownerUid: owner.uid, target: target.name, targetUid: target.uid,
    amount, report });
  // 剑灵击破护盾接入统一规则总线，打通「剑灵破盾 → 引泉/雷影分身/断魂追命」跨机制因果链。
  if (shieldBefore > 0 && target.shield <= 0) {
    dispatchRuleBus({
      state,
      trigger: 'on_shield_break',
      actor: owner,
      target,
      allies,
      foes,
      absorbed: shieldBefore,
      chainFrom: spirit.name,
      actions: buildBusActions(state, rng),
    });
  }
}

const arrowLinks = {
  down: { variant:'requiem', key:'requiemSpent', rate:1.5, name:'殉爆', cause:'倒下' },
  shade: { variant:'requiem', key:'burialSpent', rate:.75, name:'葬影', cause:'被击散' },
  borrow: { variant:'shadow', key:'borrowSpent', rate:.7, name:'借盾', cause:'破敌盾' },
} as const;

/** 普通回射按破盾者的目标计次，联动按持有者独立计次。派生箭不复制、不循环。 */
function triggerReturnArrow(state: BattleState, protectedUnit: UnitRuntime, breaker: UnitRuntime, rng?: Rng,
  cause?: keyof typeof arrowLinks) {
  const link = cause && arrowLinks[cause];
  if (!link && protectedUnit.t3State?.arrowSpent) return;
  const player = state.player.units.includes(protectedUnit);
  const allies = player ? state.player.units : state.enemy.units;
  const foes = player ? state.enemy.units : state.player.units;
  if (!foes.includes(breaker) || !allies.some(u => u.ruleId === 'return_arrow')) return;
  if (!link) {
    protectedUnit.t3State = { ...protectedUnit.t3State, arrowSpent: true };
    delete protectedUnit.t3State.arrowBreaker;
  }
  for (const owner of allies) {
    if (!isLiving(breaker)) break;
    if (owner === protectedUnit || owner.ruleId !== 'return_arrow' || !isLiving(owner) ||
      colOf(owner.slot) !== colOf(protectedUnit.slot)) continue;
    const variant = owner.arrowVariant;
    if (link) {
      if (variant !== link.variant || owner.t3State?.[link.key]) continue;
      owner.t3State = {...owner.t3State,[link.key]:true};
    }
    // 独立判定，避免未暴击也挪动同一技能后续目标的随机序列。
    const crit = variant==='swift' && rollCrit(owner,breaker,createRng((state.mixed?.seed ?? state.turn) ^
      (state.turn*1009 + owner.slot*101 + protectedUnit.slot*17 + breaker.slot)));
    const copies = !link && variant==='shadow' ? Math.min(3,allies.filter(u=>u.shadeOf && !u.weaponSpiritOf && isLiving(u)).length) : 0;
    const hits = [link?.rate ?? (crit ? 1.5 : 1), ...Array<number>(copies).fill(.35)];
    if (crit) hits.push(.5);
    let damage=0, absorbed=0, shots=0, healed=0;
    for (const rate of hits) {
      if (!isLiving(breaker)) break;
      const raw=Math.max(1,Math.round(owner.atk*rate));
      const shield=Math.round(Math.min(breaker.shield,raw)*10)/10;
      const loss=Math.round(Math.min(breaker.hp,Math.max(0, raw-shield))*10)/10;
      breaker.shield=Math.max(0, Math.round((breaker.shield-shield)*10)/10);
      breaker.hp=Math.max(0, Math.round((breaker.hp-loss)*10)/10);
      damage=Math.round((damage+shield+loss)*10)/10;
      absorbed=Math.round((absorbed+shield)*10)/10;
      shots++;
      if (shield && !breaker.shield) {
        breaker.t3State = { ...breaker.t3State, arrowSpent:true };
        if (rng && isLiving(breaker)) onShieldBroken(state,breaker,owner,rng,true);
      }
      if (!breaker.hp) break;
      trySecondWind(state,breaker,emit);
    }
    if (variant==='mender') {
      const patient=allies.filter(u=>isLiving(u) && !u.shadeOf && u.hp<u.maxHp)
        .sort((a,b)=>a.hp/a.maxHp-b.hp/b.maxHp || a.slot-b.slot)[0];
      if (patient && !unitHasStatusFlag(patient,'healBlocked')) {
        healed=Math.round(Math.min(Math.max(0, patient.maxHp-patient.hp),Math.round(damage*.5))*10)/10;
        patient.hp=Math.min(patient.maxHp, Math.round((patient.hp+healed)*10)/10);
        if (healed) emit(state,'heal',{source:'arrow_heal',actor:owner.name,actorUid:owner.uid,
          target:patient.name,targetUid:patient.uid,amount:healed});
      }
    }
    const extra=link?.name ?? (crit?'暴击'+(shots>1?'追射':''):copies && shots>1?'跟射 '+(shots-1):healed?'治疗 +'+formatStat(healed):'');
    const action=cause==='borrow'?'追射':'回射';
    const report=`${protectedUnit.name}${link?.cause ?? '盾破'} · ${owner.name}【${arrowName(variant)}】${action}${breaker.name} ${formatStat(damage)}${extra?' · '+extra:''}`;
    emit(state,'follow_up',{source:'return_arrow',actor:owner.name,actorUid:owner.uid,owner:protectedUnit.name,
      ownerUid:protectedUnit.uid,target:breaker.name,targetUid:breaker.uid,amount:damage,absorbed,standaloneDamage:true,
      report,extra,shots,healed,crit,death:cause==='down' || cause==='shade',cause});
    if (!breaker.hp) resolveLethal(state,breaker,rng);
  }
}

export function pickTarget(
  enemies: UnitRuntime[],
  actor: UnitRuntime,
  rng: Rng,
  pierce = false,
): UnitRuntime | null {
  const policy = resolveFocusPolicy(undefined, actor.focusPolicy);
  return pickEnemyFocus(enemies, actor, { pierce, policy, rng });
}

export function buildDefeatHint(state: BattleState): string {
  const discipleAdvice = discipleDefeatHint(state);
  if (discipleAdvice) return discipleAdvice;
  if (state.mixed) return state.mixed.prepHint ?? `敌阵：${state.mixed.formationName ?? state.mixed.name}`;
  const rank = ENCOUNTERS.find(e => e.id === state.encounterId && e.formationOf);
  if (rank?.prepHint) return `${rank.name}：${rank.prepHint}`;
  const foes = state.enemy.units;
  const allies = state.player.units;
  const highDefFront =
    foes.filter((u) => rowOf(u.slot) === 'front' && u.def >= 14).length >= 2;
  const hadPierceDeath = allies.some((u) => u.dead && rowOf(u.slot) !== 'front');
  const lowHeal = !allies.some((u) => u.role === 'st_heal' && isLiving(u));
  const avgEnemySpd = foes.reduce((s, u) => s + u.spd, 0) / Math.max(1, foes.length);
  const avgAllySpd = allies.reduce((s, u) => s + u.spd, 0) / Math.max(1, allies.length);

  // 已知遭遇优先，避免「后排有人倒」盖过速攻/盾墙套路提示
  if (state.encounterId === 'hunt_wall_patrol') {
    return '盾手开场有盾。可试驱散护盾，或把输出集中到同一名盾手。';
  }
  if (state.encounterId === 'wall') {
    return '战败提示：敌方前排很肉，试试群体攻击或终伤磨盾，术士沉默掐禁疗。';
  }
  if (state.encounterId === 'archers') {
    return '战败提示：后排被点爆了。调整九宫站位让护卫挡前排，或去秘境/工坊补强装备。';
  }
  if (state.encounterId === 'raiders') {
    return '战败提示：敌方身法太快且有控制/混乱。给坦克开护盾，或调整站位优先秒脆皮。';
  }
  if (state.encounterId === 'spirit_wall') {
    return '战败提示：敌方物防极高，纯力队吃瘪。换灵伤输出或带破甲/裂甲器纹破防。';
  }
  if (state.encounterId === 'chaos_rite') {
    return '战败提示：敌方群乱心。优先斩祭师，上净化治疗或护盾稳住阵脚。';
  }
  if (state.encounterId === 'boss_warden') {
    return '战败提示：首领肉且会控。破甲/流血磨血，先清侧卫再集火首领。';
  }
  if (state.encounterId === 'boss_oil_furnace') {
    return '战败提示：双医在中排持续抬血。检查5、6号对位，尝试禁疗、沉默或点杀医士。';
  }
  if (state.encounterId === 'boss_oil') {
    return '双医位于后排8、9号；尝试同号对位点杀，或给受治疗的目标施加禁疗。';
  }
  if (state.encounterId === 'oil_cask') {
    return '战败提示：敌方后排持续抬血。带禁疗/斩杀或穿透直切医士，也可配因果连携集火。';
  }
  if (state.encounterId === 'shield_stack') {
    return '战败提示：敌方反复叠盾。带破盾器纹或破盾因果连携，别和盾墙硬磨。';
  }
  if (highDefFront) {
    return '战败提示：敌方前排很肉，试试群体攻击或终伤磨盾，术士沉默掐禁疗。';
  }
  if (hadPierceDeath) {
    return '战败提示：后排被点爆了。可上刺客穿透反打，或加强前排尽快撕开口子。';
  }
  if (avgEnemySpd > avgAllySpd + 2) {
    return '战败提示：敌方身法太快且有控制/混乱。给坦克开护盾，或调整站位优先秒脆皮。';
  }
  if (lowHeal) {
    return '战败提示：续航不足。把治疗放后排，注意禁疗遭遇。';
  }
  return '战败提示：调整九宫站位再试——前排抗、后排输出/治疗，穿透与群体按敌阵选用。';
}

function refreshStatus(state: BattleState): void {
  advanceField(state);
  for (const side of [state.player,state.enemy]) {
    for (const u of side.units) for (const h of traitHooks(u)) h.onStateCheck?.(state,u,emit);
  }
  if (state.player.units.some(u=>u.shadeOf) && !state.player.units.some(u=>!u.shadeOf && isLiving(u))) {
    state.status='lost';
    state.defeatHint=`本体全部倒下，影子无法独自作战。${buildDefeatHint(state)}`;
    emit(state,'battle_end',{result:'lost'});
    state.log.push(state.defeatHint);
  } else if (!state.enemy.units.some(u=>!u.shadeOf && isLiving(u))) {
    state.status = 'won';
    state.defeatHint = null;
    emit(state, 'battle_end', { result: 'won' });
    state.log.push('战斗胜利。');
  } else if (livingUnits(state.player.units).length === 0) {
    state.status = 'lost';
    state.defeatHint = buildDefeatHint(state);
    emit(state, 'battle_end', { result: 'lost' });
    state.log.push('队伍溃败。');
    state.log.push(state.defeatHint);
  }
}

function nextActor(state: BattleState): UnitRuntime | null {
  const all = [...state.player.units, ...state.enemy.units];
  const order = initiativeOrder(all).filter(
    (u) => canAct(u) && !state.actedUids.includes(u.uid),
  );
  return order[0] ?? null;
}

function scaleStat(n: number, pressure: number): number {
  return Math.max(1, Math.round(n * pressure));
}

function enemyFromSpec(spec: EnemySpec, index: number, pressure = 1): UnitRuntime {
  const maxHp = scaleStat(spec.maxHp, pressure);
  return {
    uid: `enemy_${spec.name}_${index}`,
    templateId: `enemy_${index}`,
    name: spec.name,
    role: spec.role,
    job: spec.job,
    slot: spec.slot,
    isHero: false,
    dead: false,
    damageSchool: spec.damageSchool ?? 'phys',
    atk: scaleStat(spec.atk, pressure),
    def: scaleStat(spec.def, pressure),
    res: scaleStat(spec.res, pressure),
    maxHp,
    hp: maxHp,
    spd: spec.spd,
    critRating: spec.critRating ?? 5,
    critDmgRating: spec.critDmgRating ?? 5,
    penRating: spec.penRating ?? 0,
    masteryRating: spec.masteryRating ?? 0,
    tenacityRating: spec.tenacityRating ?? 0,
    fortuneRating: spec.fortuneRating ?? 8,
    dodge: 0,
    lifesteal: 0,
    critResist: 0,
    block: 0,
    counter: 0,
    resilience: 0,
    echo: 0,
    thorns: 0,
    steal: 0,
    qiSiphon: 0,
    qiRefund: 0,
    finalDmgBonus: 0,
    qi: BATTLE_START_QI,
    maxQi: 100,
    skill: getSkill(spec.skillId),
    shield: spec.startShield ? scaleStat(spec.startShield, pressure) : 0,
    shieldPurgeFactor: spec.shieldPurgeFactor,
    statuses: [],
    rank: spec.rank ?? 'normal',
    ccDr: {},
    statusApplyCounts: {},
    skillCastCount: 0,
    focusStreak: 0,
    recentDamageTaken: 0,
  };
}

export type CreateBattleOpts = {
  mixed?: BattleState['mixed'];
  /** 敌人攻防血压力系数，默认 1。开战侧传 章档 × 本种压力。 */
  pressure?: number;
  /** 秘境/云游等跨场玩法保留调用方传入的己方当前血量、灵气与开局护盾（不强制重置为满血/20气/0盾） */
  preservePlayerVitals?: boolean;
  /** E1：本场遭遇词缀 id（0–1 条常见） */
  encounterModifierIds?: string[];
  /** 未传 ids 时用 seed 掷词缀（约 65% 无、35% 有 1 条） */
  rollEncounterModifiers?: boolean;
  /** 世界观换皮：战前/日志遭遇标题 */
  encounterDisplayName?: string;
  /** 世界观换皮：按敌人下标覆盖显示名 */
  enemyDisplayNames?: string[];
  /** 旧版正式猎装按 5 人敌阵开战；编队快照保留生成的人数。 */
  enemySquadTier?: GearDungeonTier;
  enemySquadBudget?: number;
  enemySquadTempo?: GearDungeonDef['squadTempo'];
  /** 自定义敌阵（如活体心魔 / 叛逃元婴镜像战）：在开战钩子前直接注入，杜绝幽灵遭遇兵吃首回合减益 */
  customEnemies?: UnitRuntime[];
};

export function createBattle(
  playerUnits: UnitRuntime[],
  _seed: number,
  encounterIndex = 0,
  opts: CreateBattleOpts = {},
): BattleState {
  const pressure = opts.pressure ?? 1;
  const encounter = opts.mixed ?? ENCOUNTERS[encounterIndex % ENCOUNTERS.length]!;
  const resolved = resolveEncounterEnemies(encounter);
  const enemySpecs = opts.enemySquadTier && opts.mixed?.version !== 2
    ? expandEncounterToFive(encounter, resolved, ENCOUNTERS, opts.enemySquadTier, opts.enemySquadBudget)
    : resolved;
  const enemies = opts.customEnemies
    ? opts.customEnemies.map((u) => cloneUnit(u))
    : enemySpecs.map((spec, i) => {
        const unit = enemyFromSpec(spec, i, pressure);
        const skin = !opts.mixed && opts.enemyDisplayNames?.[i];
        if (skin) unit.name = skin;
        return unit;
      });
  const tempo = opts.enemySquadTempo;
  if (tempo) {
    // 在原阵、补位和压力结算后调整本场单位，保留各兵种的攻击占比，不改共享技能表。
    const attackScale = tempo.attack * pressure / Math.max(1, enemies.reduce((sum, u) => sum + u.atk, 0));
    for (const unit of enemies) {
      // v2 已用战术与人数核算攻血，只继承本图的技能时序规则。
      if (opts.mixed?.version !== 2) {
        unit.hp = unit.maxHp = scaleStat(unit.maxHp, tempo.durability);
        if (unit.shield) unit.shield = scaleStat(unit.shield, tempo.durability);
        unit.atk = scaleStat(unit.atk, attackScale);
      }
      const qiCost = tempo.skillCosts[unit.skill.id];
      if (qiCost != null) unit.skill = { ...unit.skill, qiCost };
    }
  }
  const encounterLabel = opts.mixed?.name ?? opts.encounterDisplayName ?? encounter.name;

  const state: BattleState = {
    attributeSeed: _seed,
    turn: 1,
    player: {
      units: playerUnits.map((u) => {
        const cloned = cloneUnit(u);
        const preserve = Boolean(opts.preservePlayerVitals);
        return {
          ...cloned,
          shield: preserve ? Math.max(0, Math.round(cloned.shield ?? 0)) : 0,
          qi: preserve
            ? Math.max(0, Math.min(cloned.maxQi, cloned.qi))
            : Math.min(cloned.maxQi, BATTLE_START_QI + (cloned.startQiBonus ?? 0)),
          dead: false,
          hp: preserve ? Math.max(1, Math.min(cloned.maxHp, Math.round(cloned.hp))) : cloned.maxHp,
          statuses: [],
          ccDr: {},
          statusApplyCounts: {},
          skillCastCount: 0,
          rank: cloned.rank ?? 'normal',
          focusStreak: 0,
          lastSkillTargetUid: undefined,
          recentDamageTaken: 0,
        };
      }),
    },
    enemy: { units: enemies },
    events: [],
    log: [],
    status: 'ongoing',
    actedUids: [],
    awaitingHeroAction: false,
    pendingHeroUid: null,
    mixed: opts.mixed,
    enemySquad: opts.enemySquadTier ? { tier: opts.enemySquadTier, budget: opts.enemySquadBudget } : undefined,
    encounterId: encounter.id,
    encounterDisplayName: opts.encounterDisplayName,
    maxTurns: encounter.maxTurns ?? DEFAULT_BATTLE_MAX_TURNS,
    defeatHint: null,
    encounterModifierIds:
      opts.encounterModifierIds ??
      (opts.rollEncounterModifiers ? rollEncounterModifiers(_seed) : []),
  };
  state.log.push(`遭遇【${encounterLabel}】，开战。`);
  for (const line of modifierLogLines(resolveEncounterModifiers(state.encounterModifierIds ?? []))) {
    state.log.push(line);
  }
  const resonances = resolveFormationResonances(state.player.units);
  state.formationResonanceIds = resonances.map((r) => r.id);
  for (const line of resonanceLogLines(resonances)) state.log.push(line);
  applyFormationResonanceEffects(state.player.units, resonances);
  const tagBonds = resolveActiveLegendTagsForUnits(state.player.units);
  for (const line of legendTagLogLines(tagBonds)) state.log.push(line);
  applyLegendTagEffects(state.player.units, tagBonds);
  const startRng = createRng(_seed);
  for (const u of [...state.player.units, ...state.enemy.units]) {
    onBattleStart(state, u, startRng);
  }
  const pLeadStart = state.player.units.find((u) => !u.shadeOf && isLiving(u));
  if (pLeadStart) {
    dispatchRuleBus({
      state,
      trigger: 'on_turn_start',
      actor: pLeadStart,
      allies: state.player.units,
      foes: state.enemy.units,
      chainFrom: '开战敕令',
      actions: buildBusActions(state, startRng),
    });
  }
  if (state.mixed?.archer !== undefined) {
    const holder = state.enemy.units.find(u => u.slot === state.mixed!.archer);
    if (holder) holder.ruleId = 'return_arrow';
    state.log.push(`【应弦】${holder?.name ?? '弓手'}与同列队友成阵：${RETURN_ARROW.hint}`);
  }
  // 原生盾、器纹和开场技能先结算；影子尚未入场，不参与补盾。
  for (const side of [state.player, state.enemy]) {
    for (const owner of side.units) {
      if (owner.ruleId !== 'return_arrow') continue;
      const mate = side.units.filter(u => u !== owner && !u.shadeOf && colOf(u.slot) === colOf(owner.slot))
        .sort((a,b) => a.slot - b.slot)[0];
      if (!mate || mate.shield > 0) continue;
      mate.shield = Math.max(1, Math.round(mate.maxHp * .03));
      emit(state, 'shield_gain', { source:'arrow_guard', actor:owner.name, actorUid:owner.uid,
        target:mate.name, targetUid:mate.uid, amount:mate.shield });
    }
  }
  runBattleCreateHooks(state, { encounterId: encounter.id, seed: _seed });
  return state;
}

export function stepBattle(state: BattleState, seed: number, options: StepOptions = {}): BattleState {
  if (state.status !== 'ongoing') return state;

  const heroManual = Boolean(options.heroManual);
  const next = cloneBattle(state);

  if (next.turn===1 && next.shadowRules && !next.actedUids.length) {
    const shade=next.player.units.find(u=>u.shadeOf && !u.weaponSpiritOf && u.t3State?.trainingTarget && isLiving(u));
    const foe=next.enemy.units.find(u=>!u.shadeOf && isLiving(u));
    if (shade && foe) {
      delete shade.t3State!.trainingTarget;
      emit(next,'follow_up',{source:'training',actor:foe.name,actorUid:foe.uid,target:shade.name,targetUid:shade.uid,
        amount:shade.hp+shade.shield,absorbed:shade.shield,standaloneDamage:true,
        artReport:`首领试招 · ${foe.name}击破${shade.name}`});
      resolveLethal(next,shade,createRng(seed),foe);
      refreshStatus(next);
      return next;
    }
  }

  if (next.awaitingHeroAction && next.pendingHeroUid) {
    const pendingUid = next.pendingHeroUid;
    const hero = next.player.units.find((u) => u.uid === pendingUid);
    if (!hero || !canAct(hero)) {
      next.awaitingHeroAction = false;
      next.pendingHeroUid = null;
      if (pendingUid) next.actedUids.push(pendingUid);
      return next;
    }

    const rng = createRng(seed + next.turn * 1009 + next.actedUids.length * 17 + hero.slot);
    turnStart(next, hero, 'player', rng);

    let kind = options.heroAction;
    if (!kind) {
      if (heroManual) return next;
      kind = chooseAiAction(hero, next.player.units, next.enemy.units, rng);
      next.log.push('（主角改回自动，继续出手）');
    } else {
      next.log.push(`（主角手动：${labelAction(kind, hero.skill)}）`);
    }

    tickStatusesOnAct(next, hero, rng);
    tickCcDrOnAct(hero);
    const allUnits = [...next.player.units, ...next.enemy.units];
    applyAction(next, hero, kind, next.player.units, next.enemy.units, allUnits, rng);
    next.actedUids.push(hero.uid);
    next.awaitingHeroAction = false;
    next.pendingHeroUid = null;
    refreshStatus(next);
    return next;
  }

  const actorRef = nextActor(next);
  if (!actorRef) {
    let endFired = false;
    if (next.shadowRules && runRoundEnd(next,(owner,hit)=>
      resolveTraitStrike(next,owner,hit,createRng(seed + next.turn * 1009 + owner.slot)))) endFired = true;
    const endRng = createRng(seed + next.turn * 1301);
    const pLead = next.player.units.find((u) => !u.shadeOf && isLiving(u));
    if (pLead && dispatchRuleBus({
      state: next,
      trigger: 'on_turn_end',
      actor: pLead,
      allies: next.player.units,
      foes: next.enemy.units,
      chainFrom: '回合末',
      actions: buildBusActions(next, endRng),
    })) endFired = true;
    if (next.tribulationOrder) {
      const eLead =
        next.enemy.units.find((u) => !u.shadeOf && isLiving(u) && u.rank === 'boss') ??
        next.enemy.units.find((u) => !u.shadeOf && isLiving(u));
      if (eLead && dispatchRuleBus({
        state: next,
        trigger: 'on_turn_end',
        actor: eLead,
        allies: next.enemy.units,
        foes: next.player.units,
        chainFrom: '破劫回合末',
        actions: buildBusActions(next, createRng(seed + next.turn * 1559)),
      })) endFired = true;
    }
    if (endFired) refreshStatus(next);
    if (next.status !== 'ongoing') return next;
    if (next.turn >= next.maxTurns) {
      next.status = 'lost';
      next.defeatHint =
        `战败提示：超过回合上限，输出不足或敌方过肉。${buildDefeatHint(next)}`;
      emit(next, 'battle_end', { result: 'lost', reason: 'timeout' });
      next.log.push(`—— 第 ${next.maxTurns} 回合已尽，战局超时。——`);
      next.log.push(next.defeatHint);
      return next;
    }
    next.turn += 1;
    next.actedUids = [];
    next.log.push(`—— 第 ${next.turn} 回合 ——`);
    const nextLead = next.player.units.find((u) => !u.shadeOf && isLiving(u));
    if (nextLead) {
      dispatchRuleBus({
        state: next,
        trigger: 'on_turn_start',
        actor: nextLead,
        allies: next.player.units,
        foes: next.enemy.units,
        chainFrom: '回合初',
        actions: buildBusActions(next, createRng(seed + next.turn * 1777)),
      });
    }
    if (next.tribulationOrder) {
      const nextELead =
        next.enemy.units.find((u) => !u.shadeOf && isLiving(u) && u.rank === 'boss') ??
        next.enemy.units.find((u) => !u.shadeOf && isLiving(u));
      if (nextELead) {
        dispatchRuleBus({
          state: next,
          trigger: 'on_turn_start',
          actor: nextELead,
          allies: next.enemy.units,
          foes: next.player.units,
          chainFrom: '破劫回合初',
          actions: buildBusActions(next, createRng(seed + next.turn * 1901)),
        });
      }
    }
    return next;
  }

  const isPlayer = next.player.units.some((u) => u.uid === actorRef.uid);
  const liveActor = (isPlayer ? next.player : next.enemy).units.find((u) => u.uid === actorRef.uid)!;

  if (!canAct(liveActor)) {
    tickStatusesOnAct(next, liveActor, createRng(next.turn * 13 + liveActor.slot));
    tickCcDrOnAct(liveActor);
    next.log.push(`${liveActor.name} 无法行动，跳过。`);
    next.actedUids.push(liveActor.uid);
    refreshStatus(next);
    return next;
  }

  if (heroManual && isPlayer && liveActor.isHero) {
    next.awaitingHeroAction = true;
    next.pendingHeroUid = liveActor.uid;
    next.log.push(`轮到 ${liveActor.name}，请选择行动。`);
    return next;
  }

  const rng = createRng(seed + next.turn * 1009 + next.actedUids.length * 17 + liveActor.slot);
  turnStart(next, liveActor, isPlayer ? 'player' : 'enemy', rng);

  const allies = isPlayer ? next.player.units : next.enemy.units;
  const foes = isPlayer ? next.enemy.units : next.player.units;
  const allUnits = [...next.player.units, ...next.enemy.units];
  const kind = chooseAiAction(liveActor, allies, foes, rng);
  tickStatusesOnAct(next, liveActor, rng);
  tickCcDrOnAct(liveActor);
  applyAction(next, liveActor, kind, allies, foes, allUnits, rng);
  next.actedUids.push(liveActor.uid);
  refreshStatus(next);
  return next;
}

export function stepAuto(state: BattleState, seed: number): BattleState {
  return stepBattle(state, seed, { heroManual: false });
}

// 每回合双方每格最多行动一次，另有一步换轮或判超时。用配置上界兜底，
// 不让满员长战被提前判负，也不信任异常存档中的 maxTurns 来扩大循环。
const AUTO_STEP_LIMIT = (2 * ALL_SLOTS.length + 1) *
  Math.max(DEFAULT_BATTLE_MAX_TURNS, ...ENCOUNTERS.map(e => e.maxTurns ?? 0));

export function runAutoBattle(state: BattleState, seed: number, maxSteps = AUTO_STEP_LIMIT): BattleState {
  let cur = state;
  let steps = 0;
  while (cur.status === 'ongoing' && steps < maxSteps) {
    if (cur.awaitingHeroAction) {
      cur = stepBattle(cur, seed, { heroManual: true, heroAction: 'attack' });
    } else {
      cur = stepBattle(cur, seed, { heroManual: false });
    }
    steps += 1;
  }
  if (cur.status === 'ongoing') {
    cur = {
      ...cur,
      status: 'lost',
      defeatHint: '战败提示：步数上限，战局异常拖长。',
      log: [...cur.log, '战局过久，强制收场。'],
    };
  }
  return cur;
}

export { livingUnits, canAct, isLiving };
