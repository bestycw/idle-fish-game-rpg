import { useState } from 'react';
import { Dialog } from 'radix-ui';
import {
  cleanupCandidates, confirmCleanup, previewCleanup, resolveWorldPreset, SLOT_NAMES, tItem, type PlayerState,
} from '@moyu/game-core';
import { equipmentDeltaRows } from '@/lib/equipmentComparison';
import { equipmentDisplayName, equipmentRarityLabel, equipmentRarityStyle } from '@/lib/equipmentRarity';
import { EquipmentArt } from '@/components/game/EquipmentArt';

type Props = {
  player: PlayerState;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (message: string) => void;
};

export function BagCleanup(props: Props) {
  const [open, setOpen] = useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger className="cleanup-trigger">批量整理</Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="cleanup-shade" />
      <Dialog.Content className="cleanup-sheet">
        <CleanupList {...props} close={() => setOpen(false)} />
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

function CleanupList({ player, setPlayer, pushNotice, close }: Props & { close: () => void }) {
  const preset = resolveWorldPreset(player);
  const rows = cleanupCandidates(player).sort((a, b) => Number(b.redundant) - Number(a.redundant));
  const defaults = rows.filter(row => row.redundant).map(row => row.item.id);
  const [selected, setSelected] = useState(() => new Set(defaults));
  const preview = previewCleanup(player, [...selected]);
  const [review, setReview] = useState<typeof preview>(null);
  const quote = review ?? preview;
  const [error, setError] = useState('');
  const confirm = () => {
    if (!review) return;
    const result = confirmCleanup(player, review);
    if (!result.ok) {
      setReview(null);
      setSelected(new Set());
      setError('行囊有变化，未分解。请重新选择。');
      return;
    }
    setPlayer(result.state);
    pushNotice(`已分解 ${review.items.length} 件 · 碎片 +${review.fragments} · ${tItem('gold', preset)} +${review.gold} · ${tItem('enhance_stone', preset)} +${review.stones}`);
    close();
  };
  return <>
    <header><Dialog.Title>{review ? `确认分解 ${review.items.length} 件？` : '批量整理'}</Dialog.Title>
      <Dialog.Close>关闭</Dialog.Close></header>
    <Dialog.Description>{review ? '以下装备将永久消失，无法撤销。' : '仅列普通、精良散件。穿戴、预设、收藏、强化及套装、器纹等特殊装备已保护。'}</Dialog.Description>
    {error ? <p role="alert">{error}</p> : null}
    {!review && rows.length ? <div className="cleanup-filter">
      <button type="button" onClick={() => setSelected(new Set(defaults))}>只选可替代 · {defaults.length}</button>
      <span>同槽同门槛，属性均不低</span>
      <button type="button" onClick={() => setSelected(new Set())}>清空</button>
    </div> : null}
    <div className="cleanup-list">
      {!rows.length ? <p className="stage-empty">没有可批量整理的散件。</p> : null}
      {rows.map(({item, redundant}) => {
        if (review && !selected.has(item.id)) return null;
        return <label key={item.id} style={equipmentRarityStyle(item.rarity)}>
          {!review ? <input type="checkbox" checked={selected.has(item.id)} onChange={() => {
            const next = new Set(selected);
            if (next.has(item.id)) next.delete(item.id); else next.add(item.id);
            setSelected(next);
          }} /> : null}
          <EquipmentArt slot={item.slot} preset={preset} itemName={item.name} />
          <span><strong>{equipmentDisplayName(item)}</strong> · {equipmentRarityLabel(item.rarity)} · {SLOT_NAMES[item.slot]}
            <small>{equipmentDeltaRows(item).map(row => `${row.label}${row.text}`).join(' ')}</small></span>
          <span>{redundant ? '可替代' : '手选'}{item.scavenged ? <small>拾遗 · 无收益</small> : null}</span>
        </label>;
      })}
    </div>
    {quote ? <div className="cleanup-yield" role="status">碎片 +{quote.fragments} · {tItem('gold', preset)} +{quote.gold} · {tItem('enhance_stone', preset)} +{quote.stones}
      {quote.scavenged ? <small>其中 {quote.scavenged} 件拾遗装备无收益</small> : null}</div> : null}
    <footer>{review ? <><button type="button" onClick={() => setReview(null)}>返回调整</button>
      <button type="button" className="cleanup-destroy" onClick={confirm}>确认分解</button></> : <>
      <Dialog.Close>取消</Dialog.Close><button type="button" className="stage-primary" disabled={!preview} onClick={() => setReview(preview)}>核对 {selected.size} 件</button></>}</footer>
  </>;
}
