import { deriveGrowthStats, getProgress, isOwned, maxStarForTemplate, skillWithGrowth, starShardCost } from './growth.js';
import { getTemplate } from './templates.js';
import { combatToolsForSkillAndGear } from './combatTools.js';
import { previewRecruitTraining } from './recruitTraining.js';
import { sumEquipmentBonuses } from '../equipment/bonuses.js';
import { listEquipmentSkillModifiers } from '../equipment/morphs.js';
import { characterLoadout, loadoutT3Ids } from '../equipment/loadout.js';
import { normalizeFormation } from '../formation/formation.js';
import { placeUnit } from '../formation/formation.js';
import type { PlayerState } from '../shared/types.js';
import type { GachaPullItem } from '../gacha/gacha.js';

/** 场外成长+当前装备口径；不包含强化连锁、站位或战斗条件，不创建运行态UID。 */
export function partnerOverview(state: PlayerState, templateId: string) {
  const template = getTemplate(templateId);
  if (!template) return null;
  const progress = getProgress(state, templateId);
  const owned = isOwned(state, templateId);
  const skill = skillWithGrowth(template, progress, { extraModifiers: listEquipmentSkillModifiers(state, templateId) });
  const stats = deriveGrowthStats(template, progress);
  const bonus = sumEquipmentBonuses(state, templateId);
  const training = previewRecruitTraining(state, templateId);
  const after = deriveGrowthStats(template, { ...progress, level: training.level,
    breakthroughTier: training.tier, cultivationNodes: training.nodes });
  const tools = combatToolsForSkillAndGear(skill, loadoutT3Ids(state, templateId));
  const maxStar = maxStarForTemplate(templateId);
  const shardsNeeded = progress.star < maxStar ? starShardCost(progress.star) : 0;
  const statRows = [
    { key: 'atk', label: '攻击', before: stats.atk + bonus.atk, after: after.atk + bonus.atk },
    { key: 'maxHp', label: '生命', before: stats.maxHp + bonus.maxHp, after: after.maxHp + bonus.maxHp },
  ];
  return { template, owned, progress, skill, tools, training, statRows,
    onField: normalizeFormation(state.formation)[templateId] != null,
    gearCount: characterLoadout(state, templateId).length,
    shardsNeeded, canStarUp: owned && shardsNeeded > 0 && (progress.cardShards ?? 0) >= shardsNeeded };
}

export function partyToolCoverage(state: PlayerState) {
  const byLabel = new Map<string, { label: string; names: string[]; conditional: boolean }>();
  for (const id of Object.keys(normalizeFormation(state.formation))) {
    if (!isOwned(state, id)) continue;
    const summary = partnerOverview(state, id);
    if (!summary) continue;
    for (const { label, conditional } of summary.tools) {
      const row = byLabel.get(label) ?? { label, names: [], conditional: true };
      row.names.push(summary.template.name);
      row.conditional &&= conditional;
      byLabel.set(label, row);
    }
  }
  return [...byLabel.values()];
}

/**
 * Read-only comparison for adding a newly recruited partner to a full party.
 * It compares actual party tool coverage and leaves equipment on its current owner.
 */
export function comparePartnerSwap(state: PlayerState, incomingId: string, replacedId: string) {
  const formation = normalizeFormation(state.formation);
  const slot = formation[replacedId];
  if (slot == null || replacedId === 'hero' || formation[incomingId] != null ||
      !isOwned(state, incomingId) || !isOwned(state, replacedId)) return null;

  const next = placeUnit(state, incomingId, slot);
  if (next === state || next.formation[incomingId] !== slot || next.formation[replacedId] != null) return null;

  const before = new Map(partyToolCoverage(state).map(row => [row.label, row]));
  const after = new Map(partyToolCoverage(next).map(row => [row.label, row]));
  const gained = [...after.keys()].filter(label => !before.has(label));
  const lost = [...before.keys()].filter(label => !after.has(label));
  const incoming = partnerOverview(state, incomingId);
  const outgoing = partnerOverview(state, replacedId);
  if (!incoming || !outgoing) return null;

  return {
    state: next,
    slot,
    incomingName: incoming.template.name,
    replacedName: outgoing.template.name,
    gained,
    lost,
    retained: [...before.keys()].filter(label => after.has(label)),
    outgoingGearCount: outgoing.gearCount,
    incomingGearCount: incoming.gearCount,
  };
}

export { buildDirectionsForPartner, partyBuildDirections, type BuildDirection, type BuildDirectionId } from './buildDirections.js';

/** 合并同次十连中的新卡/重复卡，保留所有碎片、满星灵石与寻访帖返利，不改变实际资产。 */
export function summarizeGachaReceipts(items: readonly GachaPullItem[]) {
  const byId = new Map<string, {
    templateId: string; name: string; rarity: GachaPullItem['rarity']; isNew: boolean;
    copies: number; shards: number; stardust: number; gold: number; tickets: number;
  }>();
  for (const item of items) {
    const row = byId.get(item.templateId) ?? { templateId: item.templateId, name: item.name, rarity: item.rarity,
      isNew: false, copies: 0, shards: 0, stardust: 0, gold: 0, tickets: 0 };
    row.isNew ||= item.kind === 'new';
    row.copies++;
    row.shards += item.shardsGained;
    row.stardust += item.stardustGained ?? 0;
    row.gold += item.goldGained ?? 0;
    row.tickets += item.ticketGained ?? 0;
    byId.set(item.templateId, row);
  }
  return [...byId.values()];
}
