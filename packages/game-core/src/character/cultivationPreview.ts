import type { PlayerState } from '../shared/types.js';
import { sumEquipmentBonuses } from '../equipment/bonuses.js';
import {
  autoCultivationNodes,
  breakthroughCost,
  cultivationNodeCost,
  CULTIVATION_NODES_PER_TIER,
  deriveGrowthStats,
  getProgress,
  isMaxRealm,
  MAX_TOTAL_FOUNDATION_PCT,
  overLevelFoundationGain,
  tryBreakthrough,
  tryCultivateNode,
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

/** 角色面板口径：含装备基础加成，不含强化连锁与战斗临时效果。资源不足仍展示理论收益，不改状态。 */
export function previewCultivationStep(state: PlayerState, templateId: string): CultivationStepPreview {
  const progress = getProgress(state, templateId);
  const effectiveNodes = Math.max(
    autoCultivationNodes(progress.level, progress.breakthroughTier),
    progress.cultivationNodes ?? 0,
  );
  const full = effectiveNodes >= CULTIVATION_NODES_PER_TIER;
  const action = full ? 'breakthrough' : 'cultivate';
  const finished = full && isMaxRealm(progress.breakthroughTier);
  const cost = finished ? 0 : full ? breakthroughCost(progress.breakthroughTier)
    : cultivationNodeCost(progress.breakthroughTier, effectiveNodes);
  const result = full ? tryBreakthrough(state, templateId) : tryCultivateNode(state, templateId);
  const template = getTemplate(templateId);
  const nextTier = progress.breakthroughTier + 1;
  const foundationGain = full && !finished ? overLevelFoundationGain(progress.level, progress.breakthroughTier) : 0;
  const nextFoundation = Math.min(MAX_TOTAL_FOUNDATION_PCT, (progress.foundationPct ?? 0) + foundationGain);
  const previewProgress = finished
    ? progress
    : full
      ? {
          ...progress,
          breakthroughTier: nextTier,
          cultivationNodes: autoCultivationNodes(progress.level, nextTier),
          ...(nextFoundation > 0 ? { foundationPct: nextFoundation } : {}),
        }
      : { ...progress, cultivationNodes: effectiveNodes + 1 };
  const before = template ? deriveGrowthStats(template, progress) : null;
  const after = template ? deriveGrowthStats(template, previewProgress) : null;
  const bonus = sumEquipmentBonuses(state, templateId);
  const fields = [['atk', '攻击'], ['def', '防御'], ['res', '灵防'], ['maxHp', '生命']] as const;
  return {
    action, cost, ready: Boolean(template && result.ok),
    resourceAfter: (state.currencies?.xiuwei ?? 0) - cost,
    reason: result.ok ? '' : result.message,
    stats: before && after ? fields.map(([key, label]) => ({
      key, label, before: before[key] + bonus[key], after: after[key] + bonus[key],
    })) : [],
  };
}
