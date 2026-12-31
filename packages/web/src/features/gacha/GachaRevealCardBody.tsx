import { RARITY_LABELS, getTemplate, jobLabel, roleLabel, type GachaPullItem } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { InkPortrait } from '@/components/game/InkArt';
import {
  gachaRevealFaceClass,
  gachaRevealGlyphClass,
  gachaRevealNameClass,
  gachaRevealTierClass,
} from '@/lib/tones';

type GachaRevealCardBodyProps = {
  item: GachaPullItem;
  size: 'lg' | 'sm' | 'ten';
  onNameClick?: () => void;
};

export function GachaRevealCardBody({ item, size, onNameClick }: GachaRevealCardBodyProps) {
  const t = getTemplate(item.templateId);
  const role = t ? roleLabel(t.role) : '';
  const job = t ? jobLabel(t.job) : '';
  const tier = RARITY_LABELS[item.rarity] ?? item.rarity;

  const tag =
    item.kind === 'new' ? (
      <span className="gacha-reveal-tag gacha-reveal-tag-new">初识</span>
    ) : (
      <span className="gacha-reveal-tag">{item.stardustGained ? `命缘+${item.stardustGained}` : `碎片+${item.shardsGained}`}</span>
    );

  const auraBg =
    item.rarity === 'legendary'
      ? 'bg-gradient-to-b from-amber-500/20 via-amber-950/30 to-black/30 ring-1 ring-amber-400/45'
      : item.rarity === 'epic'
        ? 'bg-gradient-to-b from-fuchsia-500/18 via-purple-950/25 to-black/30 ring-1 ring-fuchsia-400/35'
        : 'bg-gradient-to-b from-sky-500/16 via-cyan-950/25 to-black/30 ring-1 ring-sky-400/30';

  if (size === 'ten') {
    return (
      <div
        className={cn(
          'gacha-reveal-face gacha-reveal-face-ten',
          gachaRevealFaceClass(item.rarity),
        )}
      >
        <div className={cn('gacha-reveal-ribbon', gachaRevealTierClass(item.rarity))}>{tier}</div>
        <div className={cn('gacha-reveal-ten-glyph relative overflow-hidden rounded-md', gachaRevealGlyphClass(item.rarity), auraBg)}>
          <InkPortrait
            id={item.templateId}
            fallbackGlyph={item.name.slice(0, 1)}
            highlight={item.rarity === 'legendary'}
            className="h-full w-full"
          />
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onNameClick?.();
          }}
          className={cn('gacha-reveal-ten-name', gachaRevealNameClass(item.rarity))}
        >
          {item.name}
        </button>
        <div className="gacha-reveal-ten-foot">{tag}</div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'gacha-reveal-face',
        gachaRevealFaceClass(item.rarity),
        size === 'lg' ? 'gacha-reveal-face-lg' : 'gacha-reveal-face-sm',
      )}
    >
      <div className="gacha-reveal-top">
        <span className={cn('gacha-reveal-tier', gachaRevealTierClass(item.rarity))}>{tier}</span>
        {tag}
      </div>

      <div className={cn('gacha-reveal-glyph relative flex items-center justify-center overflow-hidden rounded-md', gachaRevealGlyphClass(item.rarity), auraBg)}>
        <InkPortrait
          id={item.templateId}
          fallbackGlyph={item.name.slice(0, 1)}
          highlight={item.rarity === 'legendary'}
          className="h-full w-full"
        />
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onNameClick?.();
        }}
        className={cn('gacha-reveal-name', gachaRevealNameClass(item.rarity))}
      >
        {item.name}
      </button>

      {role ? (
        <p className={cn('gacha-reveal-role', size === 'sm' && 'gacha-reveal-role-sm')}>
          {role}
          {job ? ` · ${job}` : ''}
        </p>
      ) : null}
    </div>
  );
}
