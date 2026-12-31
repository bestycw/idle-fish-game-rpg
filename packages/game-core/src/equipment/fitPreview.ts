import type { Equipment, PlayerState } from '../shared/types.js';
import { getProgress, deriveGrowthStats, skillWithGrowth } from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import { roleLabel } from '../character/labels.js';
import { RATING_PARAMS, ratingToPct, tenacityNote, type RatingStat } from '../combat/ratings.js';
import { emptyBonuses, EQUIPMENT_FINAL_CAPS, equippedItems, sumEquipmentBonuses, type EquipmentBonuses } from './bonuses.js';
import { characterPower, powerFromBonuses } from './power.js';
import { previewLoadout } from './equipment.js';
import { loadoutT3Ids } from './loadout.js';
import { SET_DEFS, countEquippedSets } from './sets.js';
import { getT3Def } from './catalog/t3.js';
import { listEquipmentSkillModifiers } from './morphs.js';
import { canWearEquipment, wearBlockedReason } from './wear.js';
import { SIGNATURE_GEAR } from './sourceLoot.js';
import { activeEquipmentBuildKeys, equipmentContextState } from './buildSafety.js';
import { ADVANCED_SIGNATURE_GEAR } from './advancedGear.js';

const LABELS: Partial<Record<keyof EquipmentBonuses, string>> = {
  atk: '攻击', maxHp: '生命', def: '防御', res: '灵防', spd: '速度',
  critRating: '暴击', critDmgRating: '暴伤增幅', penRating: '穿透', masteryRating: '精通',
  tenacityRating: '坚韧', fortuneRating: '气运', dodge: '闪避', lifesteal: '吸血',
  critResist: '抗暴', block: '格挡', counter: '反击', echo: '回响', qiSiphon: '锁息', qiRefund: '回元',
};

function panelStats(state: PlayerState, templateId: string, cachedGrowth?: Partial<EquipmentBonuses>) {
  const template = getTemplate(templateId)!;
  const growth = cachedGrowth ?? deriveGrowthStats(template, getProgress(state, templateId)) as Partial<EquipmentBonuses>;
  const gear = sumEquipmentBonuses(state, templateId);
  const stats = emptyBonuses();
  for (const key of Object.keys(stats) as (keyof EquipmentBonuses)[]) stats[key] = (growth[key] ?? 0) + gear[key];
  return stats;
}

function activeSets(state: PlayerState, templateId: string) {
  const counts = countEquippedSets(equippedItems(state, templateId).map(item => item.setId));
  return SET_DEFS.flatMap(set => set.bonuses.filter(bonus => (counts.get(set.id) ?? 0) >= bonus.pieces)
    .map(bonus => ({ id: `${set.id}:${bonus.pieces}`, label: `${set.name} · ${bonus.label}` })));
}

function effectiveStat(key: keyof EquipmentBonuses, raw: number) {
  if (key in RATING_PARAMS) return ratingToPct(raw, key as RatingStat);
  if (key in EQUIPMENT_FINAL_CAPS) return Math.min(raw, EQUIPMENT_FINAL_CAPS[key as keyof typeof EQUIPMENT_FINAL_CAPS]);
  return raw;
}

const ROLE_HINTS: Record<string, string> = {
  tank: '精通作用于减伤与护盾；承伤器纹仍要有人实际攻击才有收益。',
  st_heal: '精通主要提高治疗；治疗触发器纹需要产生对应治疗事件。',
  aoe_heal: '精通主要提高群体治疗；治疗触发器纹需要产生对应治疗事件。',
  st_burst: '精通加成取决于单体命中；暴击、流血和收势需要配合出手。',
  aoe_dps: '精通加成取决于群体命中；单体溅射器纹不能当作额外群攻必触发。',
  st_ctrl: '精通影响控制与状态命中；实际结果还受目标抗性和免疫影响。',
  aoe_ctrl: '精通影响控制与状态命中；实际结果还受目标抗性和免疫影响。',
  flex: '精通提供较小的输出、治疗与控制增效；具体收益看当前技能和敌情。',
};

/** 当前成长+整身装备口径；不创建运行态角色、UID或自动替玩家穿戴。 */
export function createEquipmentFitReader(state: PlayerState, templateId: string) {
  const template = getTemplate(templateId);
  if (!template) return (_itemId: string) => null;
  const progress = getProgress(state, templateId);
  const inventory = new Map(state.inventory.map(item => [item.id, item]));
  const owners = new Map<string, string>();
  for (const [id, slots] of Object.entries(state.characterEquip ?? {})) {
    if (id !== templateId) for (const itemId of Object.values(slots ?? {})) if (itemId) owners.set(itemId, id);
  }
  const beforeState = equipmentContextState(state, templateId);
  const growth = deriveGrowthStats(template, progress) as Partial<EquipmentBonuses>;
  const before = panelStats(beforeState, templateId, growth);
  const beforeSets = activeSets(beforeState, templateId);
  const oldEffects = new Set(loadoutT3Ids(beforeState, templateId));
  const beforePower = characterPower(beforeState, templateId);
  const protectedKeys = activeEquipmentBuildKeys(beforeState, templateId);
  const skill = skillWithGrowth(template, progress, { extraModifiers: listEquipmentSkillModifiers(beforeState, templateId) });
  return (itemId: string) => {
  const item = inventory.get(itemId);
  if (!item) return null;
  const currentId = state.characterEquip?.[templateId]?.[item.slot];
  const owner = owners.get(itemId);
  const blocked = !progress.owned ? '尚未拥有该伙伴' : owner
    ? `${getTemplate(owner)?.name ?? owner}已穿戴此件，请先卸下`
    : !canWearEquipment(item, progress.breakthroughTier, progress.level) ? wearBlockedReason(item, progress.breakthroughTier, progress.level)! : '';
  const afterState = blocked ? beforeState : previewLoadout({
    ...beforeState, inventory: [...beforeState.inventory.filter(existing => existing.id !== item.id), item],
  }, templateId, { [item.slot]: item.id });
  const after = panelStats(afterState, templateId, growth);
  const rows = (Object.keys(LABELS) as (keyof EquipmentBonuses)[]).map(key => {
    const percent = key in RATING_PARAMS || key in EQUIPMENT_FINAL_CAPS && !['qiSiphon', 'qiRefund'].includes(key);
    const effectiveBefore = effectiveStat(key, before[key]), effectiveAfter = effectiveStat(key, after[key]);
    const cap = key in RATING_PARAMS ? RATING_PARAMS[key as RatingStat].cap
      : key in EQUIPMENT_FINAL_CAPS ? EQUIPMENT_FINAL_CAPS[key as keyof typeof EQUIPMENT_FINAL_CAPS] : null;
    return { key, label: LABELS[key]!, before: before[key], after: after[key], percent,
      effectiveBefore, effectiveAfter, delta: effectiveAfter - effectiveBefore,
      capped: cap != null && effectiveAfter >= cap - 1e-8,
      wastedGain: after[key] > before[key] && Math.abs(effectiveAfter - effectiveBefore) < 1e-8 };
  }).filter(row => Math.abs(row.after - row.before) > 1e-8);
  const afterSets = activeSets(afterState, templateId);
  const gainedSets = afterSets.filter(set => !beforeSets.some(old => old.id === set.id));
  const lostSets = beforeSets.filter(set => !afterSets.some(next => next.id === set.id));
  const newEffects = new Set(loadoutT3Ids(afterState, templateId));
  const effectRow = (id: string) => ({ id, name: getT3Def(id)?.name ?? id,
    description: [...SIGNATURE_GEAR, ...ADVANCED_SIGNATURE_GEAR].find(def => def.effectId === id)?.hint ?? getT3Def(id)?.description ?? '',
    scope: getT3Def(id)?.scope, advanced: Boolean(getT3Def(id)?.sourceOnly) });
  const gainedEffects = [...newEffects].filter(id => !oldEffects.has(id)).map(effectRow);
  const lostEffects = [...oldEffects].filter(id => !newEffects.has(id)).map(effectRow);
  const notes: string[] = [];
  if (before.tenacityRating !== after.tenacityRating) notes.push(`换后：${tenacityNote(after.tenacityRating)}`);
  if (before.penRating !== after.penRating && template.role === 'st_burst' && skill.tags.includes('pierce')) {
    notes.push('穿透技能取评级和职能穿甲中较高的一项，不叠加。');
  }
  const prior = inventory.get(currentId ?? '');
  const lostArrow = item.slot === 'weapon' && prior?.ruleId === 'return_arrow' &&
    (!item.ruleId || !!prior.arrowVariant && prior.arrowVariant !== item.arrowVariant);
  if (lostArrow) notes.push(item.ruleId ? '换下后失去原应弦变异。' : '换下后失去应弦，同列队友破盾不再回射。');
  const afterKeys = activeEquipmentBuildKeys(afterState, templateId);
  const weakerRoll = [...protectedKeys].some(key => key.startsWith('roll:') && !afterKeys.has(key));
  if (weakerRoll) notes.push('会降低或失去已生效的高值器纹，本批配装会保留原件。');
  if (item.effectAffixId) {
    notes.push(effectRow(item.effectAffixId).description);
    if (getT3Def(item.effectAffixId)?.sourceOnly) notes.push('来源限定的高阶器纹，不能通过通用重铸或低级锻造保证获取；前提不满足时不一定优于基础器纹。');
    if (loadoutT3Ids(afterState, templateId).filter(id => id === item.effectAffixId).length > 1) notes.push('同名器纹已生效，不会按件数重复触发。');
  }
  for (const condition of item.conditions ?? []) {
    if (condition.defId === 'dmg_taken_reduce') notes.push('同类受伤害减少只取全身最高值，不逐件相加。');
    if (condition.defId === 'dmg_taken_from_back') notes.push('只在伤害来自敌方后排时生效，同类取最高值。');
    if (condition.defId === 'skill_power') notes.push(`技能威力只随技能出手生效${skill.tags.includes('heal') ? '，当前治疗技能也可使用' : ''}；不会提高普攻。`);
    if (condition.defId === 'momentum') notes.push('每有一名本轮已行动的其他本体，首段主动伤害 +词条值，最多4层。');
    if (condition.defId === 'dull') notes.push('身法减半；本轮最后一个可行动本体的首段主动伤害获得词条值。');
  }
  const afterPower = powerFromBonuses(after, equippedItems(afterState, templateId));
  return { templateId, name: template.name, role: roleLabel(template.role), skillName: skill.name,
    blocked, alreadyWorn: currentId === itemId, rows, gainedSets, lostSets, gainedEffects, lostEffects,
    powerDelta: afterPower - beforePower,
    roleHint: ROLE_HINTS[template.role] ?? '精通效果依职能与当前技能而定；器纹还需满足触发条件。',
    notes: [...new Set(notes.filter(Boolean))],
    safeReferenceUpgrade: !blocked && !weakerRoll && !lostArrow && afterPower > beforePower
      && !lostSets.length && !lostEffects.length,
  };
  };
}

export function equipmentFitPreview(state: PlayerState, templateId: string, itemId: string) {
  return createEquipmentFitReader(state, templateId)(itemId);
}

export type EquipmentFitPreview = NonNullable<ReturnType<typeof equipmentFitPreview>>;
