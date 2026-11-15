import { RARITY_LABELS, getTemplate, jobLabel, roleLabel, type GachaPullItem } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { rarityNameTone } from '@/lib/tones';
import type { RevealTone } from './gachaRevealTheme';

type GachaRevealCardProps = {
  item?: GachaPullItem;
  size?: 'lg' | 'sm';
  face: 'back' | 'front';
  tone?: RevealTone;
  onNameClick?: () => void;
  onClick?: () => void;
};

export function GachaRevealCard({
  item,
  face,
  onNameClick,
  onClick,
}: GachaRevealCardProps) {
  const t = item ? getTemplate(item.templateId) : undefined;
  const role = t ? roleLabel(t.role) : '';
  const job = t ? jobLabel(t.job) : '';
  const legendary = item?.rarity === 'legendary';

  if (face === 'back') {
    const inner = (
      <div className="gx-hero gx-unit-back">
        <span className="gx-unit-mark" style={{ width: '2.2rem', height: '2.2rem' }} />
      </div>
    );
    if (onClick) {
      return (
        <button type="button" onClick={onClick} className="text-left" aria-label="翻开卡牌">
          {inner}
        </button>
      );
    }
    return inner;
  }

  if (!item) return null;

  return (
    <div className={cn('gx-hero', legendary && 'is-leg')}>
      <div className="gx-hero-bar">
        <span>{RARITY_LABELS[item.rarity]}</span>
        <span className={item.kind === 'new' ? 'text-teal-300' : 'tabular-nums'}>
          {item.kind === 'new' ? '新' : `+${item.shardsGained}`}
        </span>
      </div>
      <div className={cn('gx-hero-face', rarityNameTone(item.rarity))}>{item.name.slice(0, 1)}</div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onNameClick?.();
        }}
        className={cn('gx-hero-name hover:underline', rarityNameTone(item.rarity))}
      >
        {item.name}
      </button>
      {role ? (
        <p className="gx-hero-sub">
          {role}
          {job ? ` · ${job}` : ''}
        </p>
      ) : null}
    </div>
  );
}
