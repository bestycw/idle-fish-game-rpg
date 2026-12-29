import { equipmentDisplayName, RARITY_LABELS_EQUIP, type Rarity } from '@moyu/game-core';
import type { CSSProperties } from 'react';

/** 装备专用视觉（玄墨宝石五档色板，保证深底 >= 4.5 对比度）。 */
export const EQUIPMENT_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
export const EQUIPMENT_RARITY_PALETTE: Record<Rarity, { ink: string; edge: string; tint: string; short: string }> = {
  common: { ink: '#d2ddd9', edge: '#6d8380', tint: '#16272b', short: '普' },
  uncommon: { ink: '#8de5b5', edge: '#46a373', tint: '#122b26', short: '精' },
  rare: { ink: '#8ccdf9', edge: '#4a90c8', tint: '#122638', short: '稀' },
  epic: { ink: '#ddb3f9', edge: '#a26cc8', tint: '#221c33', short: '史' },
  legendary: { ink: '#fbd383', edge: '#d39a42', tint: '#2b2214', short: '传' },
};

export function equipmentRarity(rarity: string | undefined): Rarity {
  return EQUIPMENT_RARITIES.includes(rarity as Rarity) ? rarity as Rarity : 'common';
}

export function equipmentRarityLabel(rarity: string | undefined): string {
  return RARITY_LABELS_EQUIP[equipmentRarity(rarity)];
}

export function equipmentRarityStyle(rarity: string | undefined): CSSProperties & Record<string, string> {
  const palette = EQUIPMENT_RARITY_PALETTE[equipmentRarity(rarity)];
  return { '--equip-ink': palette.ink, '--equip-edge': palette.edge, '--equip-tint': palette.tint };
}

/** 显示名口径与核心一致；此处只做转发，避免两套实现漂移。 */
export { equipmentDisplayName };
