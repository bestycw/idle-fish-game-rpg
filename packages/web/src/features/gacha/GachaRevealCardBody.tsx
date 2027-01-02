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
      <span className="gacha-reveal-tag">
        {item.ticketGained
          ? `寻访帖+${item.ticketGained}`
          : item.goldGained
            ? `灵石+${item.goldGained}`
            : `命魂+${item.shardsGained}`}
      </span>
    );

  const auraBg =
    item.rarity === 'legendary'
      ? 'bg-gradient-to-b from-amber-400/32 via-amber-700/24 to-[#1a1307]/85 ring-1 ring-amber-300/65 shadow-[inset_0_0_24px_rgba(245,158,11,0.28)]'
      : item.rarity === 'epic'
        ? 'bg-gradient-to-b from-fuchsia-500/28 via-purple-900/28 to-[#160f1d]/85 ring-1 ring-fuchsia-300/55 shadow-[inset_0_0_20px_rgba(217,70,239,0.22)]'
        : 'bg-gradient-to-b from-sky-400/24 via-cyan-900/24 to-[#0d1a22]/85 ring-1 ring-sky-300/45 shadow-[inset_0_0_16px_rgba(56,189,248,0.18)]';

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
            transparentFallback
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
          transparentFallback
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
