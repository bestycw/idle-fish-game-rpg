import type { GachaPullItem } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { GachaCardBack } from './GachaCardBack';
import { GachaRevealCardBody } from './GachaRevealCardBody';

export function GachaTenGridCardBack({ index }: { index?: number }) {
  return (
    <div className="gacha-ten-card-shell h-full w-full min-h-0">
      <GachaCardBack variant="ten" index={index} />
    </div>
  );
}

export function GachaTenGridCardFront({
  item,
  selected,
  onNameClick,
}: {
  item: GachaPullItem;
  selected?: boolean;
  onNameClick?: () => void;
}) {
  return (
    <div className={cn('gacha-ten-card-shell h-full w-full min-h-0', selected && 'gacha-reveal-cell-selected')}>
      <GachaRevealCardBody item={item} size="ten" onNameClick={onNameClick} />
    </div>
  );
}
