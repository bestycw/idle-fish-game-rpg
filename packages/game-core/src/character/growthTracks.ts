import type { PlayerState } from '../shared/types.js';
import {
  breakthroughCost,
  cultivationNodeMainPct,
  CULTIVATION_NODES_PER_TIER,
  cultivationNodeCost,
  cultivationNodeMinLevel,
  formatMainPct,
  expToNextLevel,
  getProgress,
  isOwned,
  isMaxRealm,
  minBreakthroughLevel,
  overLevelCount,
  maxStarForTemplate,
  isBranchStar,
  starShardCost,
  tryBreakthrough,
  tryCultivateNode,
  tryStarUp,
  type GrowthActionResult,
} from './growth.js';
import { previewBreakthroughStep } from './growthHelpers.js';
import { STARDUST_ASSIST_STAR_CAP, STARDUST_PER_SHARD } from './stardustExchange.js';
import { breakthroughLabel, nextBreakthroughLabel } from './breakthroughDisplay.js';
import { levelUpWithExpPills, previewPillLevelUp } from '../reward/expPills.js';

/** 成长轴 id；awaken/bond 预留，本阶段不注册为 enabled */
export type GrowthTrackId =
  | 'level'
  | 'cultivate'
  | 'breakthrough'
  | 'star'
  | 'awaken'
  | 'bond';

export interface GrowthTrackPreview {
  /** 消耗摘要，如「经验 12/42」 */
  costLine: string;
  /** 效果一句 */
  effectLine: string;
  /** 进度条用：当前值 / 需求值 */
  current: number;
  need: number;
  /** 是否建议高亮（材料够且可点） */
  ready: boolean;
}

export interface GrowthTrackDef {
  id: GrowthTrackId;
  label: string;
  order: number;
  enabled: boolean;
  canApply(state: PlayerState, templateId: string): boolean;
  preview(state: PlayerState, templateId: string): GrowthTrackPreview;
  apply(state: PlayerState, templateId: string): GrowthActionResult;
}

function levelTrack(): GrowthTrackDef {
  return {
    id: 'level',
    label: '升级',
    order: 10,
    enabled: true,
    canApply(state, templateId) {
      return previewPillLevelUp(state, templateId, 1).ready;
    },
    preview(state, templateId) {
      const progress = getProgress(state, templateId);
      const over = overLevelCount(progress.level, progress.breakthroughTier);
      const pill = previewPillLevelUp(state, templateId, 1);
      const need = expToNextLevel(progress.level, progress.breakthroughTier);
      return {
        costLine: pill.costLine,
        effectLine:
          over > 0
            ? `${pill.effectLine} · 压境夯基 +${over}（可无限升，破境凝底蕴）`
            : `${pill.effectLine} · 道脉共鸣同步全队，解锁更高经脉重数`,
        current: pill.haveExpFromPills,
        need: Math.max(1, pill.needExp || need),
        ready: pill.ready,
      };
    },
    apply(state, templateId) {
      return levelUpWithExpPills(state, templateId, 1);
    },
  };
}

function cultivateTrack(): GrowthTrackDef {
  return {
    id: 'cultivate',
    label: '吐纳',
    order: 15,
    enabled: true,
    canApply(state, templateId) {
      return tryCultivateNode(state, templateId).ok;
    },
    preview(state, templateId) {
      const progress = getProgress(state, templateId);
      const tier = Math.max(0, progress.breakthroughTier);
      const nodes = Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, progress.cultivationNodes ?? 0));
      const xiuwei = state.currencies?.xiuwei ?? 0;
      const realm = breakthroughLabel(tier);
      if (nodes >= CULTIVATION_NODES_PER_TIER) {
        return {
          costLine: isMaxRealm(tier)
            ? `${realm}十脉圆满`
            : `十重已满 · 可于 Lv.${minBreakthroughLevel(tier)} 破境`,
          effectLine: `${realm} ${CULTIVATION_NODES_PER_TIER}/${CULTIVATION_NODES_PER_TIER} 重`,
          current: CULTIVATION_NODES_PER_TIER,
          need: CULTIVATION_NODES_PER_TIER,
          ready: false,
        };
      }
      const reqLv = cultivationNodeMinLevel(tier, nodes);
      const need = cultivationNodeCost(tier, nodes);
      const levelOk = progress.level >= reqLv;
      return {
        costLine: levelOk
          ? `修为 ${xiuwei}/${need}`
          : `需 Lv.${reqLv} 启脉（当前 Lv.${progress.level}）· 修为 ${xiuwei}/${need}`,
        effectLine: `${realm}${nodes + 1}重 · ${formatMainPct(cultivationNodeMainPct(tier))}`,
        current: xiuwei,
        need,
        ready: isOwned(state, templateId) && levelOk && xiuwei >= need,
      };
    },
    apply: tryCultivateNode,
  };
}

function breakthroughTrack(): GrowthTrackDef {
  return {
    id: 'breakthrough',
    label: '破境',
    order: 20,
    enabled: true,
    canApply(state, templateId) {
      return tryBreakthrough(state, templateId).ok;
    },
    preview(state, templateId) {
      const progress = getProgress(state, templateId);
      const need = breakthroughCost(progress.breakthroughTier);
      const xiuwei = state.currencies?.xiuwei ?? 0;
      const atMax = isMaxRealm(progress.breakthroughTier);
      const nextName = nextBreakthroughLabel(progress.breakthroughTier);
      const nodes = Math.max(0, Math.min(CULTIVATION_NODES_PER_TIER, progress.cultivationNodes ?? 0));
      const nodesOk = nodes >= CULTIVATION_NODES_PER_TIER;
      const minLv = minBreakthroughLevel(progress.breakthroughTier);
      const levelOk = progress.level >= minLv;
      const step = previewBreakthroughStep(templateId, progress.breakthroughTier);
      return {
        costLine: atMax
          ? '已达当前最高境界（等级仍可无限升）'
          : !levelOk
            ? `需 Lv.${minLv}（当前 Lv.${progress.level}）· 修为 ${xiuwei}/${need}`
            : `修为 ${xiuwei}/${need}${nodesOk ? '' : ` · ${nodes}/${CULTIVATION_NODES_PER_TIER} 重`}`,
        effectLine: atMax
          ? breakthroughLabel(progress.breakthroughTier)
          : `${breakthroughLabel(progress.breakthroughTier)} → ${nextName ?? '下一境'}` +
            `（下境门槛 Lv.${minBreakthroughLevel(progress.breakthroughTier + 1)}）` +
            (step ? ` · ${step.mainLine}` : '') +
            (step?.perkLine ? ` · ${step.perkLabel}（${step.perkLine}）` : ''),
        current: xiuwei,
        need,
        ready: isOwned(state, templateId) && !atMax && levelOk && nodesOk && xiuwei >= need,
      };
    },
    apply: tryBreakthrough,
  };
}

function starTrack(): GrowthTrackDef {
  return {
    id: 'star',
    label: '升星',
    order: 30,
    enabled: true,
    canApply(state, templateId) {
      return tryStarUp(state, templateId).ok;
    },
    preview(state, templateId) {
      const progress = getProgress(state, templateId);
      const starCap = maxStarForTemplate(templateId);
      const atMax = progress.star >= starCap;
      const shards = progress.cardShards ?? 0;
      const shardNeed = starShardCost(progress.star);
      const nextStar = progress.star + 1;
      const branchNext = isBranchStar(templateId, nextStar);
      const owned = isOwned(state, templateId);
      const assistCap = Math.min(STARDUST_ASSIST_STAR_CAP, starCap);
      if (!owned) {
        return {
          costLine: '未获得',
          effectLine: '召唤解锁后可升星',
          current: 0,
          need: 1,
          ready: false,
        };
      }
      if (atMax) {
        return {
          costLine: '已满星',
          effectLine: `★${progress.star}/${starCap}`,
          current: 1,
          need: 1,
          ready: false,
        };
      }
      const useShard = shards >= shardNeed;
      const effectLine = branchNext ? '选定分支' : '';
      return {
        costLine: `命魂 ${shards}/${shardNeed}`,
        effectLine,
        current: shards,
        need: shardNeed,
        ready: useShard,
      };
    },
    apply: tryStarUp,
  };
}

/** 预留轴：不做可玩内容，仅占位说明扩展方式 */
function reservedTrack(id: 'awaken' | 'bond', label: string, order: number): GrowthTrackDef {
  return {
    id,
    label,
    order,
    enabled: false,
    canApply: () => false,
    preview: () => ({
      costLine: '未开放',
      effectLine: '扩展口预留',
      current: 0,
      need: 1,
      ready: false,
    }),
    apply: () => ({ ok: false, message: `${label}尚未开放。` }),
  };
}

const GROWTH_TRACK_REGISTRY: GrowthTrackDef[] = [
  levelTrack(),
  cultivateTrack(),
  breakthroughTrack(),
  starTrack(),
  reservedTrack('awaken', '觉醒', 40),
  reservedTrack('bond', '好感', 50),
];

export function listGrowthTracks(opts?: { includeDisabled?: boolean }): GrowthTrackDef[] {
  const tracks = [...GROWTH_TRACK_REGISTRY].sort((a, b) => a.order - b.order);
  if (opts?.includeDisabled) return tracks;
  return tracks.filter((t) => t.enabled);
}

export function getGrowthTrack(id: GrowthTrackId): GrowthTrackDef | undefined {
  return GROWTH_TRACK_REGISTRY.find((t) => t.id === id);
}

export function applyGrowthTrack(
  state: PlayerState,
  trackId: GrowthTrackId,
  templateId: string,
): GrowthActionResult {
  const track = getGrowthTrack(trackId);
  if (!track || !track.enabled) {
    return { ok: false, message: '该养成轴未开放。' };
  }
  return track.apply(state, templateId);
}
