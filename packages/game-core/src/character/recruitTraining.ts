import {
  breakthroughCost,
  breakthroughLabel,
  CULTIVATION_NODES_PER_TIER,
  cultivationNodeCost,
  ensureRoster,
  getProgress,
  isOwned,
  type GrowthActionResult,
} from './growth.js';
import { getTemplate } from './templates.js';
import type { PlayerState } from '../shared/types.js';

export const RECRUIT_TRAINING_EXP_RATE = 0.15;
export const RECRUIT_TRAINING_CULTIVATION_RATE = 0.35;

/**
 * 境界与重数追赶（流派 1 双节拍版）：
 * - 等级已通过道脉共鸣免费同步主角，不再重复收取等级或经验丹费用；
 * - 当主角经脉重数或大境领先时，新入队或落后道友可按原修为消耗 35% 折价一键追赶至主角境界与重数！
 */
export function previewRecruitTraining(state: PlayerState, templateId: string) {
  const progress = getProgress(state, templateId);
  const hero = getProgress(state, 'hero');
  const level = Math.max(progress.level, hero.level);
  const currentTier = Math.max(0, progress.breakthroughTier);
  const currentNodes = Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, progress.cultivationNodes ?? 0));
  const heroTier = Math.max(0, hero.breakthroughTier);
  const heroNodes = Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, hero.cultivationNodes ?? 0));

  let targetTier = currentTier;
  let targetNodes = currentNodes;
  let rawCost = 0;

  if (currentTier < heroTier) {
    for (let n = currentNodes; n < CULTIVATION_NODES_PER_TIER; n += 1) {
      rawCost += cultivationNodeCost(currentTier, n);
    }
    rawCost += breakthroughCost(currentTier);
    targetTier = currentTier + 1;
    targetNodes = targetTier === heroTier ? heroNodes : 0;
    for (let n = 0; n < targetNodes; n += 1) {
      rawCost += cultivationNodeCost(targetTier, n);
    }
  } else if (currentTier === heroTier && currentNodes < heroNodes) {
    targetTier = currentTier;
    targetNodes = heroNodes;
    for (let n = currentNodes; n < heroNodes; n += 1) {
      rawCost += cultivationNodeCost(currentTier, n);
    }
  }

  const caughtUp = targetTier === currentTier && targetNodes === currentNodes;
  const cost = rawCost > 0 ? Math.max(1, Math.ceil(rawCost * RECRUIT_TRAINING_CULTIVATION_RATE)) : 0;
  const have = state.currencies?.xiuwei ?? 0;
  let blockedReason: string | null = null;
  if (!getTemplate(templateId) || !isOwned(state, templateId)) blockedReason = '尚未拥有该伙伴';
  else if (getTemplate(templateId)?.isHero) blockedReason = '主角通过周天吐纳与破境成长';
  else if (caughtUp) blockedReason = '已追平主角境界与重数';
  else if (have < cost) blockedReason = `修为不足（${have}/${cost}）`;
  return {
    level,
    tier: targetTier,
    nodes: targetNodes,
    cost,
    have,
    exp: progress.exp,
    ready: blockedReason == null,
    blockedReason,
  };
}

export function trainRecruit(state: PlayerState, templateId: string): GrowthActionResult {
  const s = ensureRoster(state);
  const preview = previewRecruitTraining(s, templateId);
  if (!preview.ready) return { ok: false, message: preview.blockedReason ?? '暂不能训练' };
  return {
    ok: true,
    state: {
      ...s,
      currencies: { ...s.currencies, xiuwei: s.currencies.xiuwei - preview.cost },
      roster: {
        ...s.roster,
        [templateId]: {
          ...getProgress(s, templateId),
          level: preview.level,
          exp: preview.exp,
          breakthroughTier: preview.tier,
          cultivationNodes: preview.nodes,
        },
      },
    },
    message: `修为追赶完成：Lv.${preview.level} · ${breakthroughLabel(preview.tier)} ${preview.nodes}/10重；消耗${preview.cost}修为。`,
  };
}

/** 预演逐境追赶破境，费用逐次向上取整；追平主角大境与重数或修为不足即停。 */
export function recruitTrainingBatch(player: PlayerState, templateId: string) {
  const hero = getProgress(player, 'hero');
  const targetTier = Math.max(0, hero.breakthroughTier);
  const targetNodes = Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, hero.cultivationNodes ?? 0));
  if (player.battleSession || !getTemplate(templateId) || !player.roster[templateId]?.owned) return null;
  const posOf = (s: PlayerState) => {
    const p = getProgress(s, templateId);
    return Math.max(0, p.breakthroughTier) * 20 + Math.max(0, p.cultivationNodes ?? 0);
  };
  const goalPos = targetTier * 20 + targetNodes;
  let state = player;
  let steps = 0;
  while (posOf(state) < goalPos && steps < 30) {
    const result = trainRecruit(state, templateId);
    if (!result.ok) break;
    if (posOf(result.state) <= posOf(state)) break;
    state = result.state;
    steps++;
  }
  if (!steps) return null;
  return {
    state,
    steps,
    cost: player.currencies.xiuwei - state.currencies.xiuwei,
    progress: getProgress(state, templateId),
  };
}
