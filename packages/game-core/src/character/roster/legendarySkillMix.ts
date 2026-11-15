import type { SkillDef } from '../../shared/types.js';

/** 计入「增益技」的效果（不含伤害条件/斩杀/合围等） */
export const LEGENDARY_BUFF_EFFECT_KINDS = new Set<string>([
  'self_atk_up',
  'self_def_up',
  'self_spd_up',
  'self_low_hp',
  'self_stagger',
  'team_shield',
  'team_heal',
  'ally_grant_qi',
  'heal_low_hp',
  'heal_from_taken',
  'cleanse',
  'atonement',
]);

export type LegendarySkillMixBucket = 'pure' | 'debuff_only' | 'buff_only' | 'mixed';

export function classifyLegendarySkillMix(skill: SkillDef): LegendarySkillMixBucket {
  const hasDebuff = (skill.applyStatus?.length ?? 0) > 0;
  const hasBuffFx = (skill.effects ?? []).some((e) => LEGENDARY_BUFF_EFFECT_KINDS.has(e.kind));
  if (!hasDebuff && !hasBuffFx) return 'pure';
  if (hasDebuff && !hasBuffFx) return 'debuff_only';
  if (!hasDebuff && hasBuffFx) return 'buff_only';
  return 'mixed';
}
