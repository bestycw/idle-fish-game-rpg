import { ensureRoster, getProgress, isOwned, maxStarForTemplate, type GrowthActionResult } from '../character/growth.js';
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
  if (!preview.ready) return { ok: false, message: '仅满星道友的剩余同名碎片可转换' };
  return {
    ok: true,
    state: {
      ...s,
      roster: { ...s.roster, [templateId]: { ...getProgress(s, templateId), cardShards: 0 } },
      currencies: { ...s.currencies, fateToken: (s.currencies.fateToken ?? 0) + preview.amount },
    },
    message: `${preview.shards}枚剩余碎片转为${preview.amount}命缘币。`,
  };
}
