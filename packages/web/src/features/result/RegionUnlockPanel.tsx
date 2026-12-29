import {
  GEAR_TIER_LABELS, gearUnlocksForRegionClear, maxRarityForGearTier, resolveWorldPreset, getSourceDropProfile,
  type PlayerState,
} from '@moyu/game-core';
import { equipmentRarityLabel } from '@/lib/equipmentRarity';

export function RegionUnlockPanel({ player, order, onView }: {
  player: PlayerState; order: number; onView?: () => void;
}) {
  const sources = gearUnlocksForRegionClear(player, order, resolveWorldPreset(player));
  if (!sources.length) return null;
  return <section className="stage-unlock-panel" aria-label="首通新开放">
    <header><div><strong>新刷装来源已开放</strong><span>可以继续原本，也可换一个目标</span></div>
      {onView ? <button type="button" className="stage-ghost" onClick={onView}>查看副本 ›</button> : null}</header>
    <div>{sources.map(source => <article key={source.dungeonId}>
      <strong>{source.view.name}</strong>
      <p>{GEAR_TIER_LABELS[source.tier]} · 体力 {source.view.staminaCost} · 品级上限 {equipmentRarityLabel(maxRarityForGearTier(source.tier))}</p>
      <p>随机掉落倾向：{getSourceDropProfile(source.dungeonId)?.label ?? '全槽位'}</p>
    </article>)}</div>
    <p className="stage-help">新来源有不同敌情和器纹倾向；品级上限不是必掉品级。</p>
  </section>;
}
