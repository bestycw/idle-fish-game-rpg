import type { GachaPullItem } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { GachaCardBack } from './GachaCardBack';
import { GachaRevealCardBody } from './GachaRevealCardBody';
import { gachaRevealFaceClass } from '@/lib/tones';

type GachaFlipCardProps = {
  item?: GachaPullItem;
  flipped: boolean;
  size: 'lg' | 'sm';
  selected?: boolean;
  onNameClick?: () => void;
  faceOnly?: boolean;
  awaitGlow?: boolean;
  /** 绝品蓄力：未 rotateY，金光轻抖 */
  legendaryCharge?: boolean;
};

export function GachaFlipCard({
  item,
  flipped,
  size,
  selected,
  onNameClick,
  faceOnly,
  awaitGlow,
  legendaryCharge = false,
}: GachaFlipCardProps) {
  const legendary = item?.rarity === 'legendary';
  const showLegendaryFlipFx = Boolean(legendary && (legendaryCharge || flipped));

  if (faceOnly && item) {
    return (
      <div
        className={cn(
          size === 'lg' ? 'h-[16.8rem] w-[11.5rem]' : 'aspect-[10/13] w-full',
          'gacha-result-pop gacha-reveal-card p-1',
          item.rarity === 'legendary' && 'gacha-reveal-legendary gacha-result-legendary',
          item.rarity === 'epic' && 'gacha-reveal-epic',
          item.rarity === 'rare' && 'gacha-reveal-rare',
          selected && 'z-[2] ring-1 ring-primary/40',
        )}
      >
        <GachaRevealCardBody item={item} size={size} onNameClick={onNameClick} />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'gacha-flip-scene relative',
        size === 'lg' ? 'h-[16.8rem] w-[11.5rem]' : 'aspect-[10/13] w-full',
        selected && 'z-[2]',
        awaitGlow && 'gacha-card-await-glow cursor-pointer',
        legendaryCharge && 'gacha-leg-charge',
        flipped && legendary && 'gacha-leg-flip-ritual',
        flipped && legendary && 'gacha-ten-legendary-core',
      )}
    >
      {showLegendaryFlipFx ? (
        <div className="gacha-leg-cell-glow pointer-events-none absolute -inset-2 rounded-lg" aria-hidden />
      ) : null}
      <div
        className={cn(
          'gacha-flip-inner relative z-[1] h-full w-full',
          flipped && 'is-flipped',
          flipped && legendary && 'gacha-leg-flip-duration',
          flipped && !legendary && 'gacha-ten-flip-duration',
        )}
      >
        <div className="gacha-flip-face gacha-flip-back absolute inset-0 overflow-hidden rounded-lg">
          <GachaCardBack compact={size === 'sm'} />
        </div>

        {item && flipped ? (
          <div
            className={cn(
              'gacha-flip-face gacha-flip-front absolute inset-0 overflow-hidden rounded-lg p-1',
              gachaRevealFaceClass(item.rarity),
              legendary && 'gacha-result-legendary',
            )}
          >
            <GachaRevealCardBody item={item} size={size} onNameClick={onNameClick} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
