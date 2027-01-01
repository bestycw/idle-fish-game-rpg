import { ensureRoster, getProgress, grantCurrency, isOwned, maxStarForTemplate, type GrowthActionResult } from '../character/growth.js';
import { getTemplate } from '../character/templates.js';
import type { PlayerState, Rarity } from '../shared/types.js';

export const MAX_STAR_DUPLICATE_DUST: Record<Rarity, number> = { common: 20, uncommon: 30, rare: 40, epic: 60, legendary: 100 };

export function previewMaxStarConversion(state: PlayerState, templateId: string) {
  const template = getTemplate(templateId);
  const progress = getProgress(state, templateId);
  const shards = progress.cardShards ?? 0;
  const amount = shards * (template ? MAX_STAR_DUPLICATE_DUST[template.rarity] : 0);
  const ready = !!template && !template.isHero && isOwned(state, templateId) &&
    progress.star >= maxStarForTemplate(templateId) && shards > 0;
  return { ready, shards, amount };
}

export function convertMaxStarShards(state: PlayerState, templateId: string): GrowthActionResult {
  const s = ensureRoster(state);
  const preview = previewMaxStarConversion(s, templateId);
  if (!preview.ready) return { ok: false, message: '仅满星道友的剩余同名命魂可转换' };
  const updated: PlayerState = {
    ...s,
    roster: { ...s.roster, [templateId]: { ...getProgress(s, templateId), cardShards: 0 } },
  };
  const next = grantCurrency(updated, 'fateToken', preview.amount);
  const ticketsGained = (next.currencies.ticket ?? 0) - (updated.currencies.ticket ?? 0);
  const ticketBit = ticketsGained > 0 ? `（满100凝成 寻访帖 +${ticketsGained}！）` : '';
  return {
    ok: true,
    state: next,
    message: `${preview.shards} 缕剩余命魂化为寻访缘分 +${preview.amount}${ticketBit}。`,
  };
}
