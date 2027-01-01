import { autoCultivationNodes, breakthroughCost, breakthroughLabel, ensureRoster, getProgress, isOwned, type GrowthActionResult } from './growth.js';
import { getTemplate } from './templates.js';
import type { PlayerState } from '../shared/types.js';

export const RECRUIT_TRAINING_EXP_RATE = 0.15;
export const RECRUIT_TRAINING_CULTIVATION_RATE = 0.35;

/**
 * 大境追赶破境（道脉共鸣合一版）：
 * - 等级与本境重数（autoCultivationNodes）已通过道脉共鸣免费同步主角，不再重复收等级或小节点费；
 * - 当主角已破入更高大境（如筑基/开光/金丹），新入队或落后道友可按原破境费 35% 逐境追赶至主角同境！
 */
export function previewRecruitTraining(state: PlayerState, templateId: string) {
  const progress = getProgress(state, templateId);
  const hero = getProgress(state, 'hero');
  const level = Math.max(progress.level, hero.level);
  const currentTier = Math.max(0, progress.breakthroughTier);
  const targetTier = Math.max(currentTier, Math.min(currentTier + 1, Math.max(0, hero.breakthroughTier)));
  const nodes = autoCultivationNodes(level, targetTier);
  const cost =
    targetTier > currentTier
      ? Math.ceil(breakthroughCost(currentTier) * RECRUIT_TRAINING_CULTIVATION_RATE)
      : 0;
  const have = state.currencies?.xiuwei ?? 0;
  let blockedReason: string | null = null;
  if (!getTemplate(templateId) || !isOwned(state, templateId)) blockedReason = '尚未拥有该伙伴';
  else if (getTemplate(templateId)?.isHero) blockedReason = '主角通过周天吐纳与破境成长';
  else if (targetTier === currentTier) blockedReason = '已随道脉共鸣同步至主角境界';
  else if (have < cost) blockedReason = `修为不足（${have}/${cost}）`;
  return { level, tier: targetTier, nodes, cost, have, exp: progress.exp, ready: blockedReason == null, blockedReason };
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
    message: `大境追赶完成：Lv.${preview.level} · 破入${breakthroughLabel(preview.tier)} ${preview.nodes}/10重；消耗${preview.cost}修为。`,
  };
}

/** 预演逐境追赶破境，费用逐次向上取整；追平主角大境或修为不足即停。 */
export function recruitTrainingBatch(player: PlayerState, templateId: string) {
  const hero = getProgress(player, 'hero');
  const targetTier = Math.max(0, hero.breakthroughTier);
  if (player.battleSession || !getTemplate(templateId) || !player.roster[templateId]?.owned) return null;
  const tierOf = (s: PlayerState) => Math.max(0, getProgress(s, templateId).breakthroughTier);
  let state = player;
  let steps = 0;
  while (tierOf(state) < targetTier) {
    const result = trainRecruit(state, templateId);
    if (!result.ok) break;
    if (tierOf(result.state) <= tierOf(state)) break;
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
