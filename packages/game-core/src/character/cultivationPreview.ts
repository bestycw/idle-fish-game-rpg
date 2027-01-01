import type { PlayerState } from '../shared/types.js';
import { sumEquipmentBonuses } from '../equipment/bonuses.js';
import {
  autoCultivationNodes,
  breakthroughCost,
  deriveGrowthStats,
  getProgress,
  isMaxRealm,
  MAX_TOTAL_FOUNDATION_PCT,
  minBreakthroughLevel,
  overLevelFoundationGain,
  previewXiuweiLevelUp,
  tryBreakthrough,
} from './growth.js';
import { getTemplate } from './templates.js';

export interface CultivationStepPreview {
  action: 'cultivate' | 'breakthrough';
  cost: number;
  resourceAfter: number;
  ready: boolean;
  reason: string;
  stats: { key: 'atk' | 'def' | 'res' | 'maxHp'; label: string; before: number; after: number }[];
}

/**
 * 角色面板口径（修为合一升级版）：
 * - 已达本境破境门槛（如炼气 Lv.100）且未满境：预览【破境】收益；
 * - 未达门槛或已至大罗极境：预览【周天吐纳 · 升 1 级】收益（含自动点亮周天重数增量）。
 */
export function previewCultivationStep(state: PlayerState, templateId: string): CultivationStepPreview {
  const progress = getProgress(state, templateId);
  const finished = isMaxRealm(progress.breakthroughTier);
  const minLv = minBreakthroughLevel(progress.breakthroughTier);
  const canTryBreak = !finished && progress.level >= minLv;
  const action: 'cultivate' | 'breakthrough' = canTryBreak ? 'breakthrough' : 'cultivate';
  const xiuwei = state.currencies?.xiuwei ?? 0;

  let cost: number;
  let ready: boolean;
  let reason: string;
  if (action === 'breakthrough') {
    cost = breakthroughCost(progress.breakthroughTier);
    const bt = tryBreakthrough(state, templateId);
    ready = bt.ok;
    reason = bt.ok ? '' : bt.message;
  } else {
    const xiuPrev = previewXiuweiLevelUp(state, 1, templateId);
    cost = xiuPrev.cost;
    ready = xiuPrev.ready;
    reason = xiuPrev.reason;
  }

  const template = getTemplate(templateId);
  const nextTier = progress.breakthroughTier + 1;
  const foundationGain = canTryBreak ? overLevelFoundationGain(progress.level, progress.breakthroughTier) : 0;
  const nextFoundation = Math.min(MAX_TOTAL_FOUNDATION_PCT, (progress.foundationPct ?? 0) + foundationGain);
  const previewProgress = canTryBreak
    ? {
        ...progress,
        breakthroughTier: nextTier,
        cultivationNodes: autoCultivationNodes(progress.level, nextTier),
        ...(nextFoundation > 0 ? { foundationPct: nextFoundation } : {}),
      }
    : {
        ...progress,
        level: progress.level + 1,
        cultivationNodes: autoCultivationNodes(progress.level + 1, progress.breakthroughTier),
      };
  const before = template ? deriveGrowthStats(template, progress) : null;
  const after = template ? deriveGrowthStats(template, previewProgress) : null;
  const bonus = sumEquipmentBonuses(state, templateId);
  const fields = [['atk', '攻击'], ['def', '防御'], ['res', '灵防'], ['maxHp', '生命']] as const;
  return {
    action,
    cost,
    ready: Boolean(template && ready),
    resourceAfter: xiuwei - cost,
    reason,
    stats: before && after ? fields.map(([key, label]) => ({
      key,
      label,
      before: before[key] + bonus[key],
      after: after[key] + bonus[key],
    })) : [],
  };
}
