import { skillAction } from '../combat/skillAction.js';
import type { BattleState, UnitRuntime } from '../shared/types.js';

function leadMedic(battle: BattleState) {
  return battle.enemy.units
    .filter(unit => !unit.shadeOf && !unit.weaponSpiritOf && skillAction(unit.skill) === 'heal')
    .sort((a, b) => Number(b.rank === 'boss') - Number(a.rank === 'boss') || b.atk - a.atk || a.slot - b.slot)[0];
}

const mutations = {
  oil_spring: {
    dungeonId: 'gear_oil_well',
    name: '回春异变',
    art: 'spring',
    target: leadMedic,
    effect: '主动溢疗的 60% 转为自身护盾，每次最多等于攻击力。',
    counter: '输出对位先打主医，或对受治疗的目标施加禁疗。',
  },
  oil_spring_deep: {
    dungeonId: 'gear_oil_furnace',
    name: '回春深井',
    art: 'spring',
    target: leadMedic,
    effect: '主医主动溢疗的 60% 转为自身护盾，每次最多等于攻击力。',
    counter: '对位点杀主医，或用驱散破掉回春盾；禁疗要打受疗者。',
    trialEffects: ['fx_purge_hit', 'fx_skill_heal_block'],
    reward: { id: 'spring_relay', chance: .12 },
  },
} as const;

export type HuntMutationId = keyof typeof mutations;

export function huntMutation(id: unknown) {
  return typeof id === 'string' && Object.hasOwn(mutations, id) ? mutations[id as HuntMutationId] : undefined;
}

export function huntMutationForDungeon(dungeonId: string) {
  return (Object.keys(mutations) as HuntMutationId[]).find(id => mutations[id].dungeonId === dungeonId);
}

export function huntMutationReward(id?: HuntMutationId) {
  const def = huntMutation(id);
  return def && 'reward' in def ? def.reward : undefined;
}

export function huntMutationTrialEffects(id?: HuntMutationId): readonly string[] {
  const def = huntMutation(id);
  return def && 'trialEffects' in def ? def.trialEffects : [];
}

export function mutationTarget(battle: BattleState, id: HuntMutationId): UnitRuntime | undefined {
  return huntMutation(id)?.target(battle);
}

export function prepareHuntMutation(battle: BattleState, id: HuntMutationId) {
  const def = huntMutation(id);
  const target = def?.target(battle);
  if (!def || !target || target.traitArts?.includes(def.art)) return;
  target.traitArts = [...target.traitArts ?? [], def.art];
  battle.log.push(`${def.name} · ${target.slot}号${target.name}：${def.effect}`);
}

export function huntMutationReadout(battle: BattleState, id: HuntMutationId) {
  const def = huntMutation(id);
  const target = mutationTarget(battle, id);
  if (!def || !target) return;
  const shields = battle.events.filter(({code, payload}) =>
    code === 'shield_gain' && payload.source === def.art && payload.actorUid === target.uid);
  const denied = battle.events.filter(({code, payload}) => code === 'heal_denied' && payload.actorUid === target.uid).length;
  return {
    target, denied, shields: shields.length, amount: shields.reduce((sum, event) => sum + Number(event.payload.amount), 0),
  };
}
