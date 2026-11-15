import type { GachaPullItem } from '@moyu/game-core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { GachaResultScrollCard } from './GachaResultScrollCard';

type GachaResultBoardProps = {
  items: GachaPullItem[];
  flipAllNonce: number;
  focusIndex: number | null;
  onPick: (index: number) => void;
  className?: string;
};

export function GachaResultBoard({ items, flipAllNonce, focusIndex, onPick, className }: GachaResultBoardProps) {
  const key = useMemo(
    () => items.map((it) => `${it.templateId}:${it.kind}:${it.shardsGained}`).join('|'),
    [items],
  );
  const [flipped, setFlipped] = useState<boolean[]>(() => items.map(() => false));

  useEffect(() => {
    setFlipped(items.map(() => false));
  }, [key, items]);

  const lastFlipAll = useRef(0);
  useEffect(() => {
    if (flipAllNonce === lastFlipAll.current) return;
    lastFlipAll.current = flipAllNonce;
    setFlipped(items.map(() => true));
  }, [flipAllNonce, items]);

  const onCard = (i: number) => {
    if (!flipped[i]) {
      setFlipped((prev) => {
        const next = [...prev];
        next[i] = true;
        return next;
      });
      return;
    }
    onPick(i);
  };

  if (!items.length) return null;

  const multi = items.length > 1;

  return (
    <div className={cn('gx-scroll-board', className)} role="group" aria-label="寻访结果卷宗">
      <p className="gx-scroll-board-hint">{multi ? '点卷开识 · 已开卷可观战法' : '点卷开识'}</p>
      {multi ? (
        <div className="gx-board">
          {items.map((it, i) => (
            <div key={`${it.templateId}-${i}`} className="gx-slot">
              <GachaResultScrollCard
                item={it}
                flipped={flipped[i] ?? false}
                focused={focusIndex === i}
                size="grid"
                staggerMs={i * 45}
                onPress={() => onCard(i)}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="gx-scroll-hero-wrap">
          <GachaResultScrollCard
            item={items[0]!}
            flipped={flipped[0] ?? false}
            focused={focusIndex === 0}
            size="hero"
            onPress={() => onCard(0)}
          />
        </div>
      )}
    </div>
  );
}
