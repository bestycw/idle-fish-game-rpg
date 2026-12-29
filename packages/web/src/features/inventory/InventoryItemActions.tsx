import {
  equipItem, getTemplate, toggleEquipmentFavorite, medicWearerHint,
  type Equipment, type PlayerState,
} from '@moyu/game-core';
import { useState } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { equipmentDeltaRows, equipmentWearReason } from '@/lib/equipmentComparison';
import { equipmentDisplayName } from '@/lib/equipmentRarity';
import { EquipmentFitPanel } from '@/components/game/EquipmentFitPanel';

/** 检视时直接选择已有角色，比较同槽位并穿戴；分解必须二次确认。 */
export function InventoryItemActions({ player, item, setPlayer, pushNotice, onGone }: {
  player: PlayerState; item: Equipment;
  setPlayer: React.Dispatch<React.SetStateAction<PlayerState>>;
  pushNotice: (message: string) => void;
  onGone: () => void;
}) {
  const owned = Object.entries(player.roster).filter(([, progress]) => progress.owned);
  const [target, setTarget] = useState(() => medicWearerHint(player, item) ?? owned[0]?.[0] ?? 'hero');
  const currentId = player.characterEquip?.[target]?.[item.slot];
  const current = player.inventory.find(entry => entry.id === currentId);
  const blocked = equipmentWearReason(player, item, target);
  const changes = equipmentDeltaRows(item, current);
  return <section className="inventory-item-actions">
    <button type="button" aria-pressed={Boolean(item.favorite)} onClick={() =>
      setPlayer(previous => toggleEquipmentFavorite(previous, item.id))}>
      {item.favorite ? '★ 已收藏保护 · 取消' : '☆ 收藏保护'}
    </button>
    <label>为谁比较<select aria-label="装备比较角色" value={target} onChange={event => setTarget(event.target.value)}>
      {owned.map(([id]) => <option key={id} value={id}>{getTemplate(id)?.name ?? id}</option>)}
    </select></label>
    <p>当前：{current ? equipmentDisplayName(current) : '该槽位未装备'}</p>
    <EquipmentFitPanel player={player} item={item} target={target} />
    {changes.length ? <details className="inventory-item-differences"><summary>物品自身差值 · {changes.length} 项</summary>
    <div className="inventory-stat-deltas">{changes.map(row => <span key={row.label}
      className={row.delta > 0 ? 'text-emerald-800' : 'text-red-800'}>
      {row.label} {row.text}
    </span>)}</div>
    <p className="inventory-action-hint">仅比较两件物品的常驻属性，不包含套装和技能联动。</p>
    </details> : null}
    {blocked ? <p className="inventory-action-hint">{blocked}</p> : null}
    <button type="button" disabled={Boolean(blocked)} onClick={() => {
      setPlayer(previous => {
        if (!previous.roster[target]?.owned) return previous;
        const next = equipItem(previous, item.id, target);
        pushNotice(next === previous ? '未能装备，请检查穿戴条件。'
          : `已为${getTemplate(target)?.name ?? target}装备${equipmentDisplayName(item)}。`);
        return next;
      });
      onGone();
    }}>装备给{getTemplate(target)?.name ?? target}</button>
  </section>;
}

export function DisassembleConfirmation({ name, scavenged, onConfirm, onCancel }: {
  name: string; scavenged?: boolean; onConfirm: () => void; onCancel: () => void;
}) {
  useDialogKeyboard(true, onCancel);
  return <div className="battle-log-backdrop" role="presentation" onClick={onCancel}>
    <section role="alertdialog" aria-modal="true" aria-label="确认分解装备"
      className="disassemble-confirmation" onClick={event => event.stopPropagation()}>
      <h3>分解「{name}」？</h3>
      <p>{scavenged ? '拾遗装备分解不产灵石、碎片或额外材料，仅返还部分强化投入。装备会消失，无法撤销。'
        : '装备会消失并转为材料，无法撤销。特色件或套装件可能适合其他角色，请先检查。'}</p>
      <div><button type="button" onClick={onCancel}>保留装备</button>
        <button type="button" onClick={onConfirm}>确认分解</button></div>
    </section>
  </div>;
}
