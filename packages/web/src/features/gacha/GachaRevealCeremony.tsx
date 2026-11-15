import { GACHA_LEGENDARY_PITY, type GachaPullItem, type PlayerState } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { rarityNameTone } from '@/lib/tones';
import { GachaRevealFlow } from './GachaRevealFlow';

type GachaRevealCeremonyProps = {
  player: PlayerState;
  items: GachaPullItem[];
  open: boolean;
  deployHint?: string;
  onDone: () => void;
};

export function GachaRevealCeremony({
  player,
  items,
  open,
  deployHint,
  onDone,
}: GachaRevealCeremonyProps) {
  if (!open || items.length === 0) return null;
  return <GachaRevealFlow player={player} items={items} deployHint={deployHint} onDone={onDone} />;
}

export function GachaResultStrip({ items }: { items: GachaPullItem[] }) {
  if (!items.length) return null;
  return (
    <div className="gx-last">
      {items.slice(0, 10).map((it, i) => (
        <div key={`${it.templateId}-${i}`} className={cn('gx-last-chip', rarityNameTone(it.rarity))}>
          {it.name.slice(0, 2)}
        </div>
      ))}
    </div>
  );
}

export function GachaPityChip({ pity }: { pity: number }) {
  const left = Math.max(0, GACHA_LEGENDARY_PITY - pity);
  return (
    <span className="gx-pill">
      绝品保底 <strong>{left}</strong>
    </span>
  );
}
