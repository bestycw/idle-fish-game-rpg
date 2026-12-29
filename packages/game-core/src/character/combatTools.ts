import type { SkillDef, UnitRuntime } from '../shared/types.js';
import { getStatusDef } from '../combat/statusFx.js';
import { skillAction } from '../combat/skillAction.js';

export function skillCombatTools(skill: SkillDef): string[] {
  const tools: string[] = [];
  const action = skillAction(skill);
  const friendly = action !== 'hit';
  if (action === 'heal') tools.push('治疗');
  if (action === 'shield') tools.push('护盾');
  if (skill.effects?.some(e => ['purge', 'purge_all'].includes(e.kind))) tools.push('驱散');
  if (skill.effects?.some(e => ['cleanse', 'team_cleanse'].includes(e.kind))) tools.push('净化');
  if (skill.effects?.some(e => e.kind === 'cleanse_self')) tools.push('自净');
  if (skill.effects?.some(e => e.kind === 'vs_shield')) tools.push('对盾增伤');
  // 治疗、护盾分支提前结束，不会执行对敌 applyStatus。
  for (const status of action === 'hit' ? skill.applyStatus : []) {
    if (status.statusId === 'heal_block') tools.push('禁疗');
    else if (status.statusId === 'shred') tools.push('破甲');
    else if (getStatusDef(status.statusId)?.kind === 'cc') tools.push('控制');
    else if (getStatusDef(status.statusId)?.kind === 'buff') tools.push('增益');
    else if (status.statusId === 'bleed') tools.push('流血');
  }
  if (skill.targetPattern === 'row_front') tools.push(friendly ? '前排作用' : '前排群攻');
  else if (skill.targetPattern === 'col_focus') tools.push(friendly ? '同列作用' : '同列攻击');
  else if (skill.targetPattern === 'cross') tools.push(friendly ? '十字作用' : '十字攻击');
  else if (skill.targetPattern === 'all') tools.push('全体作用');
  return [...new Set(tools)];
}

const GEAR_TOOLS: Record<string, string> = {
  fx_shield_qi: '破盾回气', fx_start_shield: '先手护盾', fx_crit_bleed: '暴击流血',
  fx_splash: '邻位溅射', fx_heal_cleanse: '治疗净化', fx_qi_share: '邻位回气',
  fx_skill_heal_block: '禁疗', fx_soul_rip: '击杀回气', fx_purge_hit: '驱散护盾', fx_hit_shield: '受击护盾',
  fx_bleed_burst: '流血引爆', fx_shield_link: '破盾接护', fx_cleanse_qi: '净化后回气',
};

/** 标签只说明真实当前技能/装备能力，不预测胜率或保证触发。 */
function compactToolsForSkillAndGear(skill: SkillDef, effectIds: readonly string[] = []) {
  const tools = skillCombatTools(skill).map(label => ({ label, source: 'skill' as 'skill' | 'gear' }));
  for (const id of effectIds) {
    if (['fx_skill_heal_block', 'fx_bleed_burst'].includes(id) && skillAction(skill) !== 'hit') continue;
    if (id === 'fx_heal_cleanse' && skillAction(skill) !== 'heal') continue;
    const label = GEAR_TOOLS[id];
    if (label && !tools.some(tool => tool.label === label)) tools.push({ label, source: 'gear' });
  }
  return tools;
}

/** 只读的能力清单：包含已解锁的条件分支，条件不满足时并不保证触发。 */
export function combatToolsForSkillAndGear(skill: SkillDef, effectIds: readonly string[] = []) {
  const tools = compactToolsForSkillAndGear(skill, effectIds).map(tool => ({ ...tool,
    conditional: tool.source === 'gear' && ['流血引爆', '破盾接护', '净化后回气'].includes(tool.label) }));
  const add = (label: string, conditional: boolean) => {
    const existing = tools.find(tool => tool.label === label);
    if (existing) existing.conditional &&= conditional;
    else tools.push({ label, source: 'skill', conditional });
  };
  const effectLabels: Record<string, string> = {
    team_shield: '护盾', self_shield: '自身护盾', self_earth_shield: '自身护盾',
    grant_qi: '自身回气', ally_grant_qi: '回气', refund_qi_on_kill: '击杀回气',
    revive_ally: '复活', purge: '驱散', purge_all: '驱散', vs_shield: '对盾增伤',
    cleanse: '净化', team_cleanse: '净化', cleanse_self: '自净',
    heal_on_kill: '击杀续航', heal_from_taken: '受击续航', heal_on_skill: '技能续航', follow_heal: '追加治疗',
    steal_qi: '夺气', execute: '斩杀',
  };
  const readEffects = (effects: SkillDef['effects'], conditional: boolean) => {
    for (const effect of effects ?? []) {
      const label = effectLabels[effect.kind];
      if (label) add(label, conditional);
    }
  };
  readEffects(skill.effects, false);
  if (skill.followUp) add('追击', false);
  for (const mode of skill.softModes ?? []) {
    readEffects(mode.then.effectPatches, true);
    if (mode.then.reviveAlly) add('复活', true);
    if (mode.then.followUp) add('追击', true);
    for (const status of skillAction(skill) === 'hit' ? mode.then.statusPatches ?? [] : []) {
      if (status.statusId === 'heal_block') add('禁疗', true);
      else if (status.statusId === 'shred') add('破甲', true);
      else if (status.statusId === 'bleed') add('流血', true);
      else if (getStatusDef(status.statusId)?.kind === 'cc') add('控制', true);
      else if (getStatusDef(status.statusId)?.kind === 'buff') add('增益', true);
    }
  }
  return tools;
}

export function unitCombatTools(unit: UnitRuntime) {
  return compactToolsForSkillAndGear(unit.skill, unit.effectAffixIds).slice(0, 4);
}
