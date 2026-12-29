import type { BattleState } from '../shared/types.js';
import { colOf, rowOf } from './grid.js';
import { isolatedBody } from '../combat/softModeRuntime.js';
import { hostileSkillTargets, resolveFocusPolicy } from '../combat/targeting.js';
import { isLiving } from '../combat/lifecycle.js';
import { createRng } from '../shared/rng.js';

/** 按当前阵位试投技能，不推进战斗。分身参与索敌和挡位，但不计入受压人数。 */
export function formationPressure(battle: BattleState) {
  const party=battle.player.units;
  const bodies=party.filter(u=>!u.shadeOf && isLiving(u));
  const attackers=battle.enemy.units.filter(u=>!u.shadeOf && isLiving(u) && u.skill.tags.includes('damage'));
  const hunters=attackers.filter(u=>u.skill.softModes?.some(m=>m.when.kind==='target_isolated'));
  const hunt=hunters[0];
  const exposed=bodies.filter(u=>isolatedBody(u,party));
  const area=attackers.flatMap(actor=>{
    const skill=actor.skill;
    const policy=resolveFocusPolicy(skill.focusPolicy,actor.focusPolicy);
    if (skill.targetPattern==='single' || policy==='random' || policy.startsWith('lowest_')) return [];
    const {targets}=hostileSkillTargets(actor,skill,party,createRng(1));
    return [{actor,slots:targets.filter(u=>!u.shadeOf).map(u=>u.slot)}];
  }).sort((a,b)=>b.slots.length-a.slots.length || a.actor.slot-b.actor.slot)[0];
  if (hunt && (!area || area.slots.length<2)) {
    const slots=exposed.map(u=>u.slot);
    const text=!slots.length?'相邻掩护中 · 留意残血'
      : bodies.length===1?'独行易受重击 · 可带伙伴'
      : `${slots.length} 人落单 · 靠近队友减伤`;
    const sources=hunters.filter(u=>u.skill.id===hunt.skill.id).map(u=>u.slot);
    return {sources,skill:hunt.skill.name,slots,text};
  }
  if (!area) return;
  const {actor,slots}=area;
  const pattern=actor.skill.targetPattern;
  const avoid=pattern.startsWith('row_')?'分排':pattern.startsWith('col_')?'分列':pattern==='cross'?'错开十字':'留意护盾';
  const text=slots.length>=2 ? `预估波及 ${slots.length} 人 · ${hunt?'错位相邻':avoid}`
    : slots.length ? '当前范围内 1 人' : '当前范围内无本体';
  return {sources:[actor.slot],skill:actor.skill.name,slots,text};
}

/** 只解释当前攻击形状与阵位风险，不代替布阵、不预测胜率。 */
export function formationTacticalHints(battle: BattleState, firstDownUid?: string): string[] {
  // 影子会随本体重新铺位，不能当成可挪动的成员或占用可用格。
  const own = battle.player.units.filter(unit => !unit.shadeOf);
  const attackers = battle.enemy.units.filter(unit => !unit.shadeOf && unit.skill.tags.includes('damage'));
  const damagePatterns = attackers.map(unit => unit.skill.targetPattern);
  const hints: string[] = ['默认索敌优先同号格，对位为空才找同列；后排并非天然安全，换位也会改变集火目标。'];
  const stacked = own.find(u => own.some(v => v !== u && colOf(v.slot) === colOf(u.slot)));
  if (stacked && damagePatterns.some(pattern => pattern.startsWith('col_'))) {
    const archer = battle.mixed && attackers.find(u => u.skill.targetPattern === 'col_focus' &&
      !own.some(v => colOf(v.slot) === colOf(u.slot)));
    hints.push(archer
      ? `队员同列易被贯穿，可把一名输出移到${archer.slot}号，对位压制${archer.skill.name}弓手。`
      : '敌方有贯穿列攻击，当前成员有同列站位；可尝试分散到不同列。');
  }
  if (battle.mixed) {
    const volley = attackers.find(u => u.skill.targetPattern === 'row_back');
    const exposed = own.filter(u => rowOf(u.slot) === 'back');
    const target = exposed.find(u => u.uid === firstDownUid) ?? exposed[0];
    if (volley && target && own.filter(u => rowOf(u.slot) === 'mid').length < 3) {
      hints.push(`${volley.slot}号${volley.skill.name}扫后排，可试着把${target.name}从${target.slot}号移到中排。`);
    }
  }
  if (damagePatterns.some(pattern => pattern.startsWith('row_')) &&
    ['front', 'mid', 'back'].some(row => own.filter(unit => rowOf(unit.slot) === row).length >= 2)) {
    hints.push('敌方有横排攻击，当前成员有同排集中；前后分散可能减少同时受击。');
  }
  if (own.length > 1 && own.every(unit => rowOf(unit.slot) === 'front')) {
    hints.push('当前成员都在前排；若输出先退场，先检查它对应的敌人，再尝试换列或避开危险对位。');
  }
  if (own.some(unit => ['st_heal', 'aoe_heal'].includes(unit.role) && rowOf(unit.slot) === 'front')) {
    hints.push('治疗成员在前排；优先避开敌方高伤害对位，再考虑后移或控制保护。');
  }
  return hints.slice(0, 2);
}

/** 只在本场存在叠盾敌人时给出简短战前提示，按真实技能、器纹和气值生成。 */
export function shieldTacticalHint(battle: BattleState): string | undefined {
  const shielders = battle.enemy.units.filter(unit =>
    !unit.shadeOf && isLiving(unit) &&
    (unit.shield > 0 || unit.shieldPurgeFactor != null ||
      unit.skill.applyStatus.some(status => status.statusId === 'shield')));
  if (!shielders.length) return;

  const skillPurge = battle.player.units.filter(unit =>
    !unit.shadeOf && unit.skill.effects?.some(effect => effect.kind === 'purge'));
  const gearPurge = battle.player.units.filter(unit =>
    !unit.shadeOf && unit.effectAffixIds?.includes('fx_purge_hit'));
  const vsShield = battle.player.units.filter(unit =>
    !unit.shadeOf && unit.skill.effects?.some(effect => effect.kind === 'vs_shield'));
  const core = shielders.find(unit => unit.rank === 'boss') ?? shielders[0]!;
  const tools: string[] = [];

  for (const unit of skillPurge.slice(0, 2)) {
    const ready = unit.qi >= unit.skill.qiCost;
    tools.push(`${unit.name}的${unit.skill.name}可驱散${ready ? '（已蓄气）' : '（需蓄气）'}`);
  }
  if (gearPurge.length) tools.push(`${gearPurge.slice(0, 2).map(unit => unit.name).join('、')}有破灵器纹（每人每回合最多一次）`);
  if (vsShield.length) tools.push(`${vsShield.slice(0, 2).map(unit => unit.name).join('、')}有对盾增伤`);

  const counterText = tools.length ? tools.join('；') : '当前队伍暂无驱散或对盾增伤';
  const bossTarget = core.rank === 'boss' ? `首领在${core.slot}号` : `持盾者在${core.slot}号`;
  const stack = core.skill.id === 'mob_stack_shield';
  const timing = stack ? `，${core.skill.qiCost} 气补盾，破盾后集火` : '';
  return `叠盾敌人 ${shielders.length} 名，${bossTarget}${timing}。${counterText}。`;
}
