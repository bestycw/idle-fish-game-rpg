import type { PlayerState } from '../shared/types.js';
import { sumEquipmentBonuses } from '../equipment/bonuses.js';
import {
  breakthroughCost,
  breakthroughLabel,
  CULTIVATION_NODES_PER_TIER,
  cultivationNodeCost,
  cultivationNodeMinLevel,
  deriveGrowthStats,
  getProgress,
  isMaxRealm,
  isOwned,
  MAX_TOTAL_FOUNDATION_PCT,
  minBreakthroughLevel,
  overLevelFoundationGain,
  tryBreakthrough,
  tryCultivateNode,
} from './growth.js';
import { getTemplate } from './templates.js';

export interface CultivationStepPreview {
  action: 'cultivate' | 'breakthrough' | 'maxed';
  cost: number;
  resourceAfter: number;
  ready: boolean;
  levelMet: boolean;
  requiredLevel: number;
  nextNodeIndex: number | null;
  reason: string;
  stats: { key: 'atk' | 'def' | 'res' | 'maxHp'; label: string; before: number; after: number }[];
}

/**
 * 角色境界与周天吐纳预览（流派 1 双节拍阶梯互锁）：
 * - 本境十重未满：预览【周天吐纳 · 点亮下一重】的即时百分比爆发收益（受阶梯等级门槛约束）；
 * - 本境十重已满且未至大罗极境：预览【破境突破】收益；
 * - 大罗十脉圆满：返回 maxed，提示可继续无限升级。
 */
export function previewCultivationStep(state: PlayerState, templateId: string): CultivationStepPreview {
  const progress = getProgress(state, templateId);
  const owned = isOwned(state, templateId);
  const tier = Math.max(0, progress.breakthroughTier);
  const nodes = Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, progress.cultivationNodes ?? 0));
  const finished = isMaxRealm(tier);
  const nodesFull = nodes >= CULTIVATION_NODES_PER_TIER;
  const xiuwei = state.currencies?.xiuwei ?? 0;

  if (nodesFull && finished) {
    return {
      action: 'maxed',
      cost: 0,
      resourceAfter: xiuwei,
      ready: false,
      levelMet: true,
      requiredLevel: minBreakthroughLevel(tier),
      nextNodeIndex: null,
      reason: `${breakthroughLabel(tier)}十脉已圆满，等级仍可无限提升！`,
      stats: [],
    };
  }

  const action: 'cultivate' | 'breakthrough' = nodesFull ? 'breakthrough' : 'cultivate';
  const requiredLevel =
    action === 'breakthrough'
      ? minBreakthroughLevel(tier)
      : cultivationNodeMinLevel(tier, nodes);
  const levelMet = progress.level >= requiredLevel;
  const cost =
    action === 'breakthrough'
      ? breakthroughCost(tier)
      : cultivationNodeCost(tier, nodes);

  let ready = false;
  let reason = '';
  if (!owned) {
    reason = '尚未拥有该角色。';
  } else if (action === 'breakthrough') {
    const bt = tryBreakthrough(state, templateId);
    ready = bt.ok;
    reason = bt.ok ? '' : bt.message;
  } else {
    const cult = tryCultivateNode(state, templateId);
    ready = cult.ok;
    reason = cult.ok ? '' : cult.message;
  }

  const template = getTemplate(templateId);
  const nextTier = tier + 1;
  const foundationGain =
    action === 'breakthrough' ? overLevelFoundationGain(progress.level, tier) : 0;
  const nextFoundation = Math.min(
    MAX_TOTAL_FOUNDATION_PCT,
    (progress.foundationPct ?? 0) + foundationGain,
  );
  const previewProgress =
    action === 'breakthrough'
      ? {
          ...progress,
          breakthroughTier: nextTier,
          cultivationNodes: 0,
          ...(nextFoundation > 0 ? { foundationPct: nextFoundation } : {}),
        }
      : {
          ...progress,
          cultivationNodes: Math.min(CULTIVATION_NODES_PER_TIER, nodes + 1),
        };
  const before = template ? deriveGrowthStats(template, progress) : null;
  const after = template ? deriveGrowthStats(template, previewProgress) : null;
  const bonus = sumEquipmentBonuses(state, templateId);
  const fields = [['atk', '攻击'], ['def', '防御'], ['res', '灵防'], ['maxHp', '生命']] as const;
  return {
    action,
    cost,
    ready: Boolean(template && ready),
    levelMet,
    requiredLevel,
    nextNodeIndex: action === 'cultivate' ? nodes : null,
    resourceAfter: xiuwei - cost,
    reason,
    stats:
      before && after
        ? fields.map(([key, label]) => ({
            key,
            label,
            before: before[key] + bonus[key],
            after: after[key] + bonus[key],
          }))
        : [],
  };
}
