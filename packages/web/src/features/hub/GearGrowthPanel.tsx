import { GEAR_TIER_LABELS, gearDungeonGrowthReadout, type PlayerState } from '@moyu/game-core';
import { equipmentRarityLabel, equipmentRarityStyle } from '@/lib/equipmentRarity';

export function GearGrowthPanel({ player, dungeonId, dungeonIds }: {
  player: PlayerState; dungeonId: string; dungeonIds: readonly string[];
}) {
  const current = gearDungeonGrowthReadout(player, dungeonId);
  if (!current) return null;
  const choices = [...new Set(dungeonIds)].map(id => gearDungeonGrowthReadout(player, id)).filter(row => row != null);
  return <section className="gear-growth-panel" aria-label="副本成长收益">
    <div className="gear-wear-facts">
      <strong>装等 {current.itemLevel}</strong><span>需{current.wearLabel}</span>
      <span data-ready={current.eligibleCount > 0}>出战境界 {current.eligibleCount}/{current.partyCount} 达标</span>
    </div>
    {current.eligibleCount === 0 ? <p className="gear-wear-warning">境界尚未达到，掉落可留存；挑战不保证胜利。</p> : null}
    <details>
      <summary>难度收益对照 <span>常规消耗体力 · <i className="gear-growth-closed-label">展开</i><i className="gear-growth-open-label">收起</i></span></summary>
      <div className="gear-growth-comparison">
        {choices.map(row => <article data-selected={row.id === dungeonId} key={row.id}>
          <header><strong>{GEAR_TIER_LABELS[row.tier]}</strong>{row.id === dungeonId ? <span>当前</span> : null}</header>
          <dl>
            <div><dt>体力</dt><dd>{row.stamina}</dd></div>
            <div><dt>经验／人</dt><dd>{row.experience[0] === row.experience[1] ? row.experience[0] : row.experience.join('～')}</dd></div>
            <div><dt>装等</dt><dd>{row.itemLevel} · {row.wearLabel}</dd></div>
            <div><dt>平均装数</dt><dd>{row.expectedEquipment.toFixed(2)}件／胜</dd></div>
          </dl>
          <p>通用基础 · {row.rarityMix.map(entry => <span className="equip-rarity-name" style={equipmentRarityStyle(entry.rarity)} key={entry.rarity}>
            {equipmentRarityLabel(entry.rarity)} {entry.pct}% </span>)}</p>
        </article>)}
      </div>
      <p className="gear-growth-note">平均数不是每场保底数量；未计气运。特色占用同次掉落，不额外加件，品级上限不代表必出。</p>
    </details>
  </section>;
}
