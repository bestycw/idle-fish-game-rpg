import { breakthroughCost, ensureRoster, expToNextLevel, getProgress, isOwned, levelCapForTier, cultivationNodeCost, type GrowthActionResult } from './growth.js';
import { getTemplate } from './templates.js';
import type { PlayerState } from '../shared/types.js';

export const RECRUIT_TRAINING_EXP_RATE = 0.15;
export const RECRUIT_TRAINING_CULTIVATION_RATE = 0.35;

/** 一境十层加一次破境；只使用异界主角进度，不读取现实成长。 */
export function previewRecruitTraining(state: PlayerState, templateId: string) {
  const progress = getProgress(state, templateId);
  const hero = getProgress(state, 'hero');
  const rank = progress.breakthroughTier * 11 + (progress.cultivationNodes ?? 0);
  const heroRank = hero.breakthroughTier * 11 + (hero.cultivationNodes ?? 0);
  const targetRank = Math.max(rank, Math.min(rank + 2, heroRank - 2));
  const tier = Math.floor(targetRank / 11);
  const nodes = targetRank % 11;
  const level = Math.max(progress.level, Math.min(progress.level + 3, hero.level - 1, levelCapForTier(tier)));
  let cultivationCost = 0;
  for (let step = rank; step < targetRank; step += 1) {
    const stepTier = Math.floor(step / 11);
    const stepNode = step % 11;
    cultivationCost += stepNode === 10 ? breakthroughCost(stepTier) : cultivationNodeCost(stepTier, stepNode);
  }
  let totalExp = 0;
  for (let lv = progress.level; lv < level; lv += 1) totalExp += expToNextLevel(lv);
  const expNeeded = Math.max(0, totalExp - progress.exp);
  const cost = Math.ceil(expNeeded * RECRUIT_TRAINING_EXP_RATE + cultivationCost * RECRUIT_TRAINING_CULTIVATION_RATE);
  const have = state.currencies?.xiuwei ?? 0;
  let blockedReason: string | null = null;
  if (!getTemplate(templateId) || !isOwned(state, templateId)) blockedReason = '尚未拥有该伙伴';
  else if (getTemplate(templateId)?.isHero) blockedReason = '主角通过升级和修炼成长';
  else if (level === progress.level && targetRank === rank) blockedReason = '已接近主角进度，可正常培养';
  else if (have < cost) blockedReason = `修为不足（${have}/${cost}）`;
  return { level, tier, nodes, cost, have, exp: Math.max(0, progress.exp - totalExp), ready: blockedReason == null, blockedReason };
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
      roster: { ...s.roster, [templateId]: { ...getProgress(s, templateId), level: preview.level,
        exp: preview.exp, breakthroughTier: preview.tier, cultivationNodes: preview.nodes } },
    },
    message: `训练完成：Lv${preview.level}，第${preview.tier + 1}境 ${preview.nodes}/10层；消耗${preview.cost}修为。`,
  };
}

/** 预演逐次训练，费用逐次向上取整。到达等级目标就停，不额外购买纯修炼步骤。 */
export function recruitTrainingBatch(player: PlayerState, templateId: string) {
  const target = getProgress(player, 'hero').level - 1;
  if (player.battleSession || !getTemplate(templateId) || !player.roster[templateId]?.owned) return null;
  let state = player;
  let steps = 0;
  while (getProgress(state, templateId).level < target) {
    const result = trainRecruit(state, templateId);
    if (!result.ok) break;
    const before = state.roster[templateId]!;
    const after = result.state.roster[templateId]!;
    if (before.level === after.level && before.breakthroughTier === after.breakthroughTier &&
        before.cultivationNodes === after.cultivationNodes) break;
    state = result.state;
    steps++;
  }
  if (!steps) return null;
  return { state, steps, cost: player.currencies.xiuwei - state.currencies.xiuwei,
    progress: getProgress(state, templateId) };
}
