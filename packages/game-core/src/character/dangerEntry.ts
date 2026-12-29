import { getEncounterModifier } from '../dungeon/encounterModifiers.js';
import { ALL_SLOTS, colOf, rowLabel, rowOf } from '../formation/grid.js';
import { MAX_PARTY_SIZE, type BattleState, type PlayerState, type SkillDef } from '../shared/types.js';
import { isOwned } from './growth.js';
import { partnerOverview } from './partnerOverview.js';
import { formationTacticalHints } from '../formation/tacticalHints.js';
import { normalizeFormation } from '../formation/formation.js';

export function isDangerEntryBoss(choice: Pick<NonNullable<PlayerState['regionChallenge']>, 'dangerLevel' | 'finale'> | null | undefined) {
  return choice?.finale === true && choice.dangerLevel === 1;
}

/** 读取开战时实际保存的规则，不从地区或当前档位重新推算。 */
export function dangerPressureRow(battle: BattleState) {
  for (const id of battle.encounterModifierIds ?? []) {
    const effect = getEncounterModifier(id)?.effects.find(effect => effect.kind === 'incoming_hit_row_mult' && effect.side === 'player');
    if (effect?.kind === 'incoming_hit_row_mult') return effect.row;
  }
  return null;
}

function supportTool(skill: SkillDef) {
  if (skill.tags.includes('heal') && skill.targetPattern !== 'self') return '治疗';
  if (skill.effects?.some(effect => effect.kind === 'team_shield')) return '团队护盾';
  // 自身护盾不代表能保护其他成员。
  return undefined;
}

export function dangerEntryAdvice(player: PlayerState, battle: BattleState) {
  const formation = normalizeFormation(player.formation);
  const deployed = new Set(Object.keys(formation).filter(id => isOwned(player, id)));
  const owned = battle.player.units.filter(unit => deployed.has(unit.templateId))
    .map(unit => ({ ...unit, slot: formation[unit.templateId]! }));
  const row = dangerPressureRow(battle);
  const exposed = row ? owned.filter(unit => unit.role !== 'tank' && rowOf(unit.slot) === row) : [];
  const unit = exposed[0];
  const free = row && unit ? ALL_SLOTS.filter(slot => rowOf(slot) !== row && !Object.values(formation).includes(slot)) : [];
  const unpaired = free.filter(slot => !battle.enemy.units.some(enemy => enemy.slot === slot));
  const choices = unpaired.length ? unpaired : free;
  const slot = unit ? choices.find(slot => colOf(unit.slot) === colOf(slot)) ?? choices[0] : undefined;
  const move = unit && slot != null ? { id: unit.templateId, from: unit.slot, to: slot } : null;
  const fallback = formationTacticalHints({ ...battle, player: { ...battle.player, units: owned } }).at(-1)!;
  const positioning = unit && row
    ? `${exposed.map(member => member.name).join('、')}在受压${rowLabel(row)}。${move ? `可试${unit.name} ${move.from}号→${move.to}号避开加伤；换位也会改变对位。` : '先检查能否换出该排，不必清空整排。'}`
    : row ? `当前受压${rowLabel(row)}没有非坦克成员。${fallback}` : fallback;

  let candidate: { id: string; name: string; tool?: string } | null = null;
  if (deployed.size < MAX_PARTY_SIZE) {
    const needsSupport = !owned.some(unit => supportTool(unit.skill));
    for (const id of Object.keys(player.roster)) {
      if (deployed.has(id) || !isOwned(player, id)) continue;
      const overview = partnerOverview(player, id);
      if (!overview || overview.template.isHero) continue;
      const tool = supportTool(overview.skill);
      const next = { id, name: overview.template.name, tool };
      if (needsSupport && tool) { candidate = next; break; }
      candidate ??= next;
      if (!needsSupport) break;
    }
  }
  const roster = candidate ? `出战 ${deployed.size}/${MAX_PARTY_SIZE} · ${candidate.name}可补位${candidate.tool ? `（${candidate.tool}）` : ''}。`
    : deployed.size < MAX_PARTY_SIZE ? `出战 ${deployed.size}/${MAX_PARTY_SIZE} · 暂无候补，可先培养现有成员。` : `出战 ${deployed.size}/${MAX_PARTY_SIZE} · 已满编。`;
  return { row, exposed, positioning, candidate, roster, move };
}
