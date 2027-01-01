import { getTemplate, type PlayerState } from '@moyu/game-core';

export const DEFAULT_HERO_NAME = '云行者';

/** 全局统一解析主角道号（默认「云行者」）与道友名称，彻底消除硬编码「主角」。 */
export function unitDisplayName(player: PlayerState, templateId: string): string {
  if (templateId === 'hero') {
    return player.narrative?.heroName?.trim() || DEFAULT_HERO_NAME;
  }
  return getTemplate(templateId)?.name ?? templateId;
}
