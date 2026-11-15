import type { GachaPullItem } from '@moyu/game-core';
import { RARITY_LABELS } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { scrollRarityFrameClass, scrollRarityNameClass } from '@/lib/tones';

type GachaResultScrollCardProps = {
  item: GachaPullItem;
  flipped: boolean;
  focused: boolean;
  size: 'hero' | 'grid';
  staggerMs?: number;
  onPress: () => void;
};

export function GachaResultScrollCard({
  item,
  flipped,
  focused,
  size,
  staggerMs = 0,
  onPress,
}: GachaResultScrollCardProps) {
  const glyph = item.name.slice(0, 1);
  const leg = item.rarity === 'legendary';

  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        'gx-scroll-card',
        size === 'hero' ? 'gx-scroll-card-hero' : 'gx-scroll-card-grid',
        focused && 'is-focus',
        leg && flipped && 'is-leg',
      )}
      style={{ animationDelay: `${staggerMs}ms` }}
    >
      <div className={cn('gx-scroll-flip', flipped && 'is-flipped')}>
        <div className="gx-scroll-inner">
          <div className="gx-scroll-face gx-scroll-back">
            <span className="gx-scroll-seal" aria-hidden />
            <span className="gx-scroll-back-txt">卷</span>
          </div>
          <div className={cn('gx-scroll-face gx-scroll-front', scrollRarityFrameClass(item.rarity))}>
            <span className="gx-scroll-tier">{RARITY_LABELS[item.rarity] ?? item.rarity}</span>
            <span className="gx-scroll-glyph">{glyph}</span>
            <span className={cn('gx-scroll-name', scrollRarityNameClass(item.rarity))}>{item.name}</span>
            {item.kind === 'duplicate' ? (
              <span className="gx-scroll-dup">碎片 +{item.shardsGained}</span>
            ) : (
              <span className="gx-scroll-new">初识</span>
            )}
          </div>
        </div>
      </div>
    </button>
  );
}
