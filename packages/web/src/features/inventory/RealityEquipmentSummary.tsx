import {
  dismissRealityComparison, getTemplate, realityView, SLOT_NAMES,
  type PlayerState,
} from '@moyu/game-core';
import { useState } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { EquipTooltip } from './EquipTooltip';

/** 只读摘要，不自动穿戴；通过结算或现实页打开。 */
export function RealityEquipmentSummary({ player, setPlayer, onClose }: {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  onClose: () => void;
}) {
  useDialogKeyboard(true, onClose);
  const comparison = realityView(player).comparison;
  const owned = Object.entries(player.roster).filter(([, progress]) => progress.owned);
  const [targetId, setTargetId] = useState(owned[0]?.[0] ?? 'hero');
  if (!comparison) return null;
  return (
    <div className="battle-log-backdrop" role="presentation" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label="装备目标摘要"
        className="reality-compare-dialog" onClick={event => event.stopPropagation()}>
        <header><h3>{SLOT_NAMES[comparison.slot]} · 本次装备摘要</h3><button onClick={onClose}>关闭</button></header>
        <label className="reality-comparison-target">与谁的装备比较？
          <select value={targetId} onChange={event => setTargetId(event.target.value)}>
            {owned.map(([id]) => <option key={id} value={id}>{getTemplate(id)?.name ?? id}</option>)}
          </select>
        </label>
        {comparison.itemIds.length ? comparison.itemIds.map(id => {
          const item = player.inventory.find(entry => entry.id === id);
          if (!item) return <p key={id}>这件装备已离开行囊。</p>;
          const currentId = player.characterEquip?.[targetId]?.[item.slot];
          const current = player.inventory.find(entry => entry.id === currentId);
          return <div key={id} className="reality-equipment-compare">
            <div><h4>本场掉落</h4><EquipTooltip item={item} /></div>
            <div><h4>{getTemplate(targetId)?.name} · 当前装备</h4>{current ? <EquipTooltip item={current} /> : <p>该槽位未装备。</p>}</div>
          </div>;
        }) : <p>本场没有目标槽位的装备掉落。没有增加掉率，安排已完成。</p>}
        <button className="reality-records" onClick={() => {
          setPlayer(previous => dismissRealityComparison(previous));
          onClose();
        }}>完成查看</button>
      </section>
    </div>
  );
}
