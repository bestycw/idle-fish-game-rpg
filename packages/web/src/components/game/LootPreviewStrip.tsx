import {
  tItem,
  type GearLootRarityMixEntry,
  type LootPreviewEquipTile,
  type LootPreviewTile,
  type WorldPreset,
} from '@moyu/game-core';
import { useState, type ReactNode } from 'react';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { ResourceArt } from './ItemArt';
import { equipmentRarityLabel, equipmentRarityStyle } from '@/lib/equipmentRarity';
import { EquipmentRarityBadge } from './EquipmentRarityBadge';

function formatDropTag(p: number): string {
  if (p >= 1) return '必掉';
  const pct = Math.round(p * 100);
  return pct > 0 ? `${pct}%` : '<1%';
}

function ItemStackPreviewCell({ itemId, preset }: { itemId: string; preset: WorldPreset }) {
  const label = tItem(itemId, preset);
  const mark = label.slice(0, 1);

  return (
    <div
      className="relative flex aspect-square w-12 shrink-0 flex-col items-center justify-center rounded-[3px] border border-border/50 bg-card"
      title={label}
    >
      <ResourceArt itemId={itemId} preset={preset} fallback={<span className="font-display text-sm text-foreground/90">{mark}</span>} />
      <span className="mt-0.5 max-w-full truncate px-0.5 text-[10px] text-muted-foreground">{label}</span>
    </div>
  );
}

function EquipLootPreviewCell({ tile, onInspect }: { tile: LootPreviewEquipTile; onInspect: () => void }) {
  const tag = formatDropTag(tile.dropChance);
  const frame = tile.rarityFrame;

  return (
    <button
      type="button"
      onClick={onInspect}
      className="loot-roll-card relative shrink-0 overflow-hidden rounded-[3px] border"
      data-rarity={frame}
      style={equipmentRarityStyle(frame)}
      aria-label={`${tile.dropChance >= 1 ? '基础保底1件装备' : `基础独立追加判定${tag}，成功加1件`}，品级上限${equipmentRarityLabel(frame)}`}
    >
      <span className="loot-roll-chance">{tile.dropChance >= 1 ? '保底' : tag}</span>
      <strong>{tile.dropChance >= 1 ? '1件' : '+1件'}</strong>
      <span className="loot-roll-ceiling">≤{equipmentRarityLabel(frame)}</span>
    </button>
  );
}

function RarityMixRow({ mix }: { mix: GearLootRarityMixEntry[] }) {
  if (mix.length === 0) return null;
  return (
    <p className="equip-preview-rarity-mix mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
      <span className="text-muted-foreground">通用品级（基础）</span>
      {mix.map((row) => (
        <span key={row.rarity} className="equip-rarity-name whitespace-nowrap" style={equipmentRarityStyle(row.rarity)}>
          {equipmentRarityLabel(row.rarity)}
          <span className="equip-drop-percentage ml-0.5">{row.pct}%</span>
        </span>
      ))}
    </p>
  );
}

type LootPreviewStripProps = {
  tiles: LootPreviewTile[];
  preset: WorldPreset;
  rarityMix?: GearLootRarityMixEntry[];
  extra?: ReactNode;
  extraLabel?: string;
};

export function LootPreviewStrip({ tiles, preset, rarityMix, extra, extraLabel }: LootPreviewStripProps) {
  const [inspecting, setInspecting] = useState<LootPreviewEquipTile | null>(null);
  useDialogKeyboard(Boolean(inspecting), () => setInspecting(null));
  if (tiles.length === 0 && !extra && !rarityMix?.length) return null;

  const equipTiles = tiles.filter((t): t is LootPreviewEquipTile => t.kind === 'equip_random');
  const resourceTiles = tiles.filter(tile => tile.kind === 'item');

  return (
    <div className="mt-3 min-w-0">
      <div className="stage-section-caption mb-2"><span>掉落预览 · 点击检视</span></div>
      <div className="loot-preview-groups">
        {equipTiles.length ? <section className="loot-preview-quantity" aria-label="装备数量">
          <header><strong>装备数量</strong><small>基础独立判定</small></header>
          <div className="loot-preview-cells">
        {equipTiles.map((tile) => (
          <EquipLootPreviewCell key={`equip-${tile.equipSlot}`} tile={tile} onInspect={() => setInspecting(tile)} />
        ))}
          </div>
        </section> : null}
        {resourceTiles.length ? <section className="loot-preview-resources" aria-label="胜利资源">
          <header><strong>胜利资源</strong></header>
          <div className="loot-preview-cells">{resourceTiles.map((tile, i) =>
            <ItemStackPreviewCell key={`${tile.itemId}-${i}`} itemId={tile.itemId} preset={preset} />)}</div>
        </section> : null}
        {extra ? <section className="loot-preview-signatures" aria-label="可能掉落的特色装备">
          <header><strong>可能掉落</strong><small>不是额外奖励</small></header>
          <div className="loot-preview-cells">{extra}</div>
          {extraLabel ? <p className="loot-preview-pool">{extraLabel}</p> : null}
        </section> : null}
      </div>
      {rarityMix && rarityMix.length > 0 ? <RarityMixRow mix={rarityMix} /> : null}
      <p className="equip-preview-note">{extra ? '特色装备占用同一次掉落，不另加件数。' : '品级上限不代表必得该品级。'}</p>
      {inspecting ? <div className="battle-log-backdrop" role="presentation" onClick={() => setInspecting(null)}>
        <section className="stage-signature-dialog" style={equipmentRarityStyle(inspecting.rarityFrame)} role="dialog" aria-modal="true" aria-label="随机装备掉落说明" onClick={event => event.stopPropagation()}>
          <header><h3>随机装备</h3><button type="button" onClick={() => setInspecting(null)}>关闭</button></header>
          <p>品级上限：<EquipmentRarityBadge rarity={inspecting.rarityFrame} /></p>
          <p>{inspecting.dropChance >= 1 ? '胜利保底生成1件装备。' : `本次基础追加判定：${formatDropTag(inspecting.dropChance)}，成功增加1件装备。`}</p>
          <p className="stage-help">追加判定相互独立；前一次失败不阻止后一次。数字卡表示件数，不指定武器槽位；角色幸运可能改变追加机会。</p>
          <p className="stage-help">每件装备再随机决定品级、槽位和词缀；也可能来自来源特色池，不是额外送装。下方是通用池的基础品级比例，不能与件数或特色概率相加。</p>
          {rarityMix ? <RarityMixRow mix={rarityMix} /> : null}
          <p className="stage-help">{inspecting.showSetDot ? '可能生成套装件。' : ''}{inspecting.showT3Dot ? '可能带装备特技。' : ''}来源与难度决定掉落池，不保证某件装备或完美属性。</p>
        </section>
      </div> : null}
    </div>
  );
}
