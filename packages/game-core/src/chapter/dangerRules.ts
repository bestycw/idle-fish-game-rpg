import { registerEncounterModifier, type EncounterRuleBrief, type ModifierEffect } from '../dungeon/encounterModifiers.js';
import type { Row } from '../shared/types.js';
import { REGION_DANGER_MAX, WORLD_REGIONS } from './world.js';

type Strength = 0 | 1 | 2;
type RuleFamily = (strength: Strength) => EncounterRuleBrief;

function defineRule(id: string, label: string, effect: string, counter: string, modifier: ModifierEffect): EncounterRuleBrief {
  registerEncounterModifier({ id, label, effects: [modifier] });
  return Object.freeze({ id, label, effect, counter });
}

function family(build: (strength: Strength) => EncounterRuleBrief): RuleFamily {
  const variants = ([0, 1, 2] as const).map(build);
  return strength => variants[strength]!;
}

const ROW_RULES = ([['front', '前排'], ['mid', '中排'], ['back', '后排']] as const satisfies readonly [Row, string][])
  .map(([row, name]) => family(strength => {
    const pct = [8, 16, 24][strength]!;
    return defineRule(`danger_row_${row}_${strength + 1}`, `${name}承压`, `我方${name}被直击时，破甲前伤害 +${pct}%。`,
      `核心避开${name}；需要留人时，优先放能抗的角色。`,
      { kind: 'incoming_hit_row_mult', row, side: 'player', mult: 1 + pct / 100 });
  }));

const BUILD_RULES: readonly RuleFamily[] = [
  family(strength => {
    const pct = [10, 16, 22][strength]!;
    return defineRule(`danger_phys_${strength + 1}`, '锋刃共振', `我方直击物伤在破甲前 +${pct}%。`,
      '用普攻或物伤技能打主输出。', { kind: 'damage_school_mult', school: 'phys', side: 'player', mult: 1 + pct / 100 });
  }),
  family(strength => {
    const pct = [10, 16, 22][strength]!;
    return defineRule(`danger_spirit_${strength + 1}`, '灵潮共振', `我方直击灵伤在破甲前 +${pct}%。`,
      '让灵伤技能承担主输出。', { kind: 'damage_school_mult', school: 'spirit', side: 'player', mult: 1 + pct / 100 });
  }),
  family(strength => {
    const pct = [10, 18, 26][strength]!;
    return defineRule(`danger_enemy_qi_${strength + 1}`, '敌阵催气', `敌方行动、普攻等常规回气 +${pct}%。`,
      '优先压制或击杀敌方关键输出，别让它顺利开技能。', { kind: 'qi_regen_mult', side: 'enemy', mult: 1 + pct / 100 });
  }),
  family(strength => {
    const pct = [10, 18, 26][strength]!;
    return defineRule(`danger_player_qi_${strength + 1}`, '凝气迟滞', `我方行动、普攻等常规回气 -${pct}%。`,
      '用普攻稳住前几轮，或带额外回气手段。', { kind: 'qi_regen_mult', side: 'player', mult: 1 - pct / 100 });
  }),
  family(strength => {
    const pct = [8, 16, 24][strength]!;
    return defineRule(`danger_heal_${strength + 1}`, '药灵受抑', `我方常规治疗技能的回复量 -${pct}%。`,
      '用护盾、减伤或速战补足续航；治疗仍可用。', { kind: 'heal_skill_mult', side: 'player', mult: 1 - pct / 100 });
  }),
];

/** 旧险境运行快照仍引用这个 ID。保留原定义，不放进新规则或常规随机池。 */
registerEncounterModifier({ id: 'region_enemy_qi', label: '敌阵蓄势',
  effects: [{ kind: 'qi_regen_mult', side: 'enemy', mult: 1.15 }] });

export function regionDangerRules(regionOrder: number, dangerLevel: number): readonly EncounterRuleBrief[] {
  if (!Number.isInteger(regionOrder) || regionOrder < 1 || regionOrder > WORLD_REGIONS.length ||
    !Number.isInteger(dangerLevel) || dangerLevel < 1 || dangerLevel > REGION_DANGER_MAX) return [];
  const region = regionOrder - 1;
  const tier = dangerLevel - 1;
  const strength: Strength = dangerLevel <= 2 ? 0 : dangerLevel <= 4 ? 1 : 2;
  return [ROW_RULES[(region + tier) % ROW_RULES.length]!(strength),
    BUILD_RULES[(region + 2 * tier) % BUILD_RULES.length]!(strength)];
}

export const DANGER_PRESSURE_MULT = [1.18, 1.26, 1.34, 1.42, 1.50] as const;
