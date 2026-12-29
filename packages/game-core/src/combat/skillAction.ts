import type { SkillDef } from '../shared/types.js';
import { getStatusDef } from './statusFx.js';

/** 复合标签不等于多次出手：护盾专用分支、治疗分支都会提前结束技能。 */
export function skillAction(skill: Pick<SkillDef, 'tags' | 'applyStatus'>) {
  if (skill.tags.includes('guard') && skill.applyStatus.some(s => getStatusDef(s.statusId)?.appliesAsShield)) return 'shield';
  return skill.tags.includes('heal') ? 'heal' : 'hit';
}
