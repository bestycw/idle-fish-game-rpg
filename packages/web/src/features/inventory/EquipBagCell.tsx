import { SLOT_SHORT_NAMES, itemPower, formatPower, arrowName, ARROW_VARIANTS, type Equipment, type WorldPreset } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { EquipmentArt } from '@/components/game/EquipmentArt';
import { EquipmentRarityBadge } from '@/components/game/EquipmentRarityBadge';
import { equipmentDisplayName, equipmentRarityLabel, equipmentRarityStyle } from '@/lib/equipmentRarity';

function UpgradeArrowGlyph({ className }: { className?: string }) {
  return (
    <svg
      width="9"
      height="10"
      viewBox="0 0 10 12"
      className={cn('drop-shadow-[0_0_5px_rgba(52,211,153,0.4)]', className)}
      aria-hidden
    >
      <path d="M5 1 L9 6 H6 V11 H4 V6 H1 Z" fill="currentColor" />
    </svg>
  );
}

type EquipBagCellProps = {
  item?: Equipment;
  preset?: WorldPreset;
  selected?: boolean;
  unseen?: boolean;
  worn?: boolean;
  /** 穿戴者简称（洗练页展示「赵云/华佗/旅人」替代单一「穿」字） */
  wearerLabel?: string;
  blocked?: boolean;
  /** 相对当前槽位穿戴件战力更高 */
  showUpgradeArrow?: boolean;
  /** 与角色六核玄器槽统一的仙道战力换算倍率（提供时显示仙道战力而非百位旧器评） */
  powerScale?: number;
  onSelect?: () => void;
};

export function EquipBagCell({
  item,
  preset,
  selected,
  unseen,
  worn,
  wearerLabel,
  blocked,
  showUpgradeArrow,
  powerScale,
  onSelect,
}: EquipBagCellProps) {
  if (!item) {
    return (
      <div
        className="aspect-square w-full rounded-[3px] border border-border bg-card shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]"
        aria-hidden
      />
    );
  }

  const rule = item.ruleId ? ' · '+arrowName(item.arrowVariant) : '';
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`${item.favorite ? '已收藏 ' : ''}${unseen ? '新 ' : ''}${equipmentRarityLabel(item.rarity)} ${equipmentDisplayName(item)}${rule}`}
      title={`${equipmentRarityLabel(item.rarity)} · ${equipmentDisplayName(item)}${rule}`}
      data-rarity={item.rarity}
      style={equipmentRarityStyle(item.rarity)}
      className={cn(
        'stage-equipment-cell equip-rarity-surface relative aspect-square w-full overflow-hidden rounded-[3px] border text-left',
        selected && 'equip-selected',
        blocked && 'opacity-55',
      )}
    >
      <span className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/15" />
      <EquipmentRarityBadge rarity={item.rarity} short />
      {item.favorite ? <span className="equip-cell-favorite" title="收藏保护">★</span> : null}
      {item.enhanceLevel > 0 ? (
        <span className="equip-cell-enhance">
          +{item.enhanceLevel}
        </span>
      ) : null}
      {showUpgradeArrow && !unseen && !worn ? (
        <span
          className="equip-cell-upgrade"
          title="角色参考分提升，且未移除已生效的套装或器纹；不代表战斗必胜"
        >
          <UpgradeArrowGlyph />
        </span>
      ) : null}
      {unseen ? (
        <span className="equip-state-marker equip-state-marker--new">
          新
        </span>
      ) : worn ? (
        <span className="equip-state-marker max-w-[3.2rem] truncate px-1" title={wearerLabel ? `穿戴中 · ${wearerLabel}` : '穿戴中'}>
          {wearerLabel ? wearerLabel.slice(0, 2) : '穿'}
        </span>
      ) : selected ? (
        <span className="equip-state-marker" aria-hidden="true">
          ✓
        </span>
      ) : null}
      <span className="equip-cell-art-wrap">
        <EquipmentArt slot={item.slot} preset={preset} itemName={item.name} className="stage-equipment-cell-art equip-rarity-art" />
      </span>
      <span className="stage-equipment-cell-slot">{item.arrowVariant ? ARROW_VARIANTS[item.arrowVariant]?.name : SLOT_SHORT_NAMES[item.slot]}</span>
      {(() => {
        const rawPow = itemPower(item);
        const scaledPow = powerScale && powerScale > 1 ? Math.round(rawPow * powerScale) : rawPow;
        const powLabel = powerScale && powerScale > 1 ? formatPower(scaledPow) : `评${rawPow}`;
        return (
          <span
            className="equip-cell-power"
            title={powerScale && powerScale > 1 ? `仙道战力 ${formatPower(scaledPow)}` : `装备器评 ${rawPow}`}
          >
            {powLabel}
          </span>
        );
      })()}
      <span className="equip-cell-effect-dots absolute bottom-1 right-1 flex gap-0.5">
        {(item.conditions?.length ?? 0) > 0 ? (
          <i className="size-1.5 rotate-45 bg-violet-400/90" />
        ) : null}
        {item.effectAffixId ? <i className="size-1.5 rounded-full bg-teal-400/90" /> : null}
      </span>
    </button>
  );
}
