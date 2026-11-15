import type { GachaPullItem } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { legendaryFlipTotalMs } from './gachaRevealTheme';
import { GachaTenGridCardBack, GachaTenGridCardFront } from './GachaTenGridCard';

const FLIP_MS = { normal: 420 } as const;

type GachaTenFlipCellProps = {
  item: GachaPullItem;
  index: number;
  revealed: boolean;
  /** 绝品蓄力：金光抖动，尚未 rotateY */
  charging?: boolean;
  flipping: boolean;
  selected?: boolean;
  onTapFlip?: () => void;
  onNameClick?: () => void;
};

export function flipDurationMs(item: GachaPullItem) {
  return item.rarity === 'legendary' ? legendaryFlipTotalMs() : FLIP_MS.normal;
}

export function GachaTenFlipCell({
  item,
  index,
  revealed,
  charging = false,
  flipping,
  selected,
  onTapFlip,
  onNameClick,
}: GachaTenFlipCellProps) {
  const legendary = item.rarity === 'legendary';
  const open = revealed || (flipping && !charging);
  const legRitual = legendary && (charging || flipping);

  const wrap = (child: React.ReactNode) => (
    <div
      className={cn(
        'gacha-ten-cell relative h-full min-h-0 w-full',
        charging && legendary && 'gacha-leg-charge',
        flipping && legendary && 'gacha-leg-flip-ritual',
        flipping && !legendary && 'gacha-ten-cell-flip-active',
        revealed && legendary && 'gacha-ten-cell-leg-done',
      )}
    >
      {legRitual ? (
        <>
          <div className="gacha-leg-cell-glow pointer-events-none absolute -inset-1 rounded-md" aria-hidden />
          {flipping ? (
            <div className="gacha-ten-leg-ring pointer-events-none absolute -inset-0.5 rounded-md" aria-hidden />
          ) : null}
        </>
      ) : null}
      {child}
    </div>
  );

  if (revealed) {
    return wrap(
      <GachaTenGridCardFront item={item} selected={selected} onNameClick={onNameClick} />,
    );
  }

  const cell = wrap(
    <div className="gacha-flip-scene h-full min-h-0 w-full">
      <div
        className={cn(
          'gacha-flip-inner h-full w-full',
          open && 'is-flipped',
          flipping && legendary && !charging && 'gacha-leg-flip-duration',
          flipping && !legendary && 'gacha-ten-flip-duration',
        )}
      >
        <div className="gacha-flip-face gacha-flip-back absolute inset-0">
          <GachaTenGridCardBack index={index} />
        </div>
        <div className="gacha-flip-face gacha-flip-front absolute inset-0">
          <GachaTenGridCardFront item={item} />
        </div>
      </div>
    </div>,
  );

  if (onTapFlip && !flipping && !charging) {
    return (
      <button
        type="button"
        onClick={onTapFlip}
        className="gacha-ten-cell-btn h-full min-h-0 w-full rounded-md text-left outline-none"
        aria-label="翻开这张卡"
      >
        {cell}
      </button>
    );
  }

  return cell;
}
