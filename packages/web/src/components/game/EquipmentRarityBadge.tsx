import { tRarityEquip, type Rarity } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { EQUIPMENT_RARITY_PALETTE, equipmentRarity, equipmentRarityStyle } from '@/lib/equipmentRarity';

export function EquipmentRarityBadge({ rarity, short = false, className }: {
  rarity: Rarity; short?: boolean; className?: string;
}) {
  const resolved = equipmentRarity(rarity);
  const label = tRarityEquip(resolved);
  return <span className={cn('equip-rarity-badge', short && 'equip-rarity-badge--short', className)}
    style={equipmentRarityStyle(rarity)} title={label} aria-label={`${label}装备`}>
    {short ? EQUIPMENT_RARITY_PALETTE[resolved].short : label}
  </span>;
}
