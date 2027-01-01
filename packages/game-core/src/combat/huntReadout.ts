import { OPENING_TECHNIQUES } from '../equipment/openingTechnique.js';
import { ENCOUNTERS } from '../dungeon/encounters.js';
import { discipleDefeatHint } from '../traits/shadows.js';
import type { BattleState, UnitRuntime } from '../shared/types.js';
import { skillAction } from './skillAction.js';
import { formatStat } from '../shared/statScale.js';

export const HUNT_MATCHUPS = {
  gear_break_wall: { effectId: OPENING_TECHNIQUES.purge.effectId, label: '破盾',
    plan: '盾手开场带盾。可以用驱散，也可以把输出集中在一名盾手身上。' },
  gear_oil_well: { effectId: OPENING_TECHNIQUES.antiheal.effectId, label: '禁疗',
    plan: '输出可试同号对位先杀医士，或对受治疗的目标施加禁疗。' },
} as const;

export function huntMatchup(dungeonId: string) {
  return dungeonId === 'gear_break_wall' || dungeonId === 'gear_oil_well' ? HUNT_MATCHUPS[dungeonId] : undefined;
}

export function huntPracticeTarget(effectId?: string) {
  return Object.values(OPENING_TECHNIQUES).find(technique => technique.effectId === effectId)?.target;
}

export function canTriggerHuntEffect(unit: UnitRuntime, effectId: string) {
  return effectId !== 'fx_skill_heal_block' || skillAction(unit.skill) === 'hit';
}

/** 只陈述实际事件；禁疗命中与阻止治疗分开，后者不冒认是某一件装备的贡献。 */
export function huntBattleReadout(battle: BattleState, dungeonId: string) {
  const matchup = huntMatchup(dungeonId);
  if (!matchup) return null;
  const carriers = battle.player.units.filter(unit => unit.effectAffixIds?.includes(matchup.effectId));
  const partyIds = new Set(battle.player.units.map(unit => unit.uid));
  const enemyIds = new Set(battle.enemy.units.map(unit => unit.uid));
  const procs = battle.events.filter(event => event.code === 'equipment_proc' && event.payload.effectId === matchup.effectId
    && partyIds.has(String(event.payload.actorUid)));
  const notices: string[] = [];
  if (dungeonId === 'gear_break_wall') {
    if (procs.length) notices.push(`破灵触发 ${procs.length} 次，驱散护盾 ${formatStat(procs.reduce((sum, event) => sum + (Number(event.payload.amount) || 0), 0))} 点。`);
    else if (carriers.length) notices.push('本场破灵未触发：只有持有者命中仍有盾的目标才会生效。');
  } else {
    const denied = battle.events.filter(event => event.code === 'heal_denied' &&
      enemyIds.has(String(event.payload.actorUid)) && enemyIds.has(String(event.payload.targetUid))).length;
    if (procs.length) notices.push(`封生施加禁疗 ${procs.length} 次。`);
    else if (carriers.length) notices.push(carriers.every(unit => !canTriggerHuntEffect(unit, matchup.effectId))
      ? '封生未触发：当前佩戴者没有伤害技能。' : carriers.every(unit => !(unit.skillCastCount ?? 0))
        ? '封生未触发：佩戴者本场没有释放技能。' : '封生未触发：需要伤害技能命中且通过概率判定。');
    if (denied) notices.push(`敌方有 ${denied} 次对受伤目标的治疗被拦下。`);
    else if (procs.length || battle.events.some(event => event.code === 'status_apply' && event.payload.status === '禁疗' &&
      partyIds.has(String(event.payload.actorUid)) && enemyIds.has(String(event.payload.targetUid)))) {
      notices.push('本场已挂禁疗，但没拦到对受伤目标的治疗。');
    }
  }
  if (!notices.length && battle.status === 'won') return null;
  const rank = ENCOUNTERS.find(e => e.id === battle.encounterId);
  return { label: matchup.label, notices, next: battle.status === 'lost' && !discipleDefeatHint(battle)
    ? rank?.prepHint ?? matchup.plan : undefined };
}
