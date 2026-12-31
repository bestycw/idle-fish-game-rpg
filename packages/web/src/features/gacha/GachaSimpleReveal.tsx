import type { GachaPullItem, Rarity } from '@moyu/game-core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { GachaFlipCard } from './GachaFlipCard';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';

type GachaSimpleRevealProps = {
  items: GachaPullItem[];
  deployHint?: string;
  onDone: () => void;
};

/** 十连：双列 2×5（默认） / 卷轴横滑 */
type TenLayout = 'cols' | 'scroll';

const RARITY_RANK: Rarity[] = ['legendary', 'epic', 'rare', 'uncommon', 'common'];

function peakRarity(items: GachaPullItem[]): Rarity {
  let best: Rarity = 'common';
  let bestIdx = RARITY_RANK.length;
  for (const it of items) {
    const idx = RARITY_RANK.indexOf(it.rarity);
    if (idx >= 0 && idx < bestIdx) {
      bestIdx = idx;
      best = it.rarity;
    }
  }
  return best;
}

function flipDelayMs(item: GachaPullItem, index: number, total: number): number {
  if (total === 1) {
    return item.rarity === 'legendary' ? 420 : 220;
  }
  const base = item.rarity === 'legendary' ? 280 : 160;
  return base + index * 95;
}

function backdropClass(rarity: Rarity): string {
  if (rarity === 'legendary') return 'gacha-simple-bg gacha-simple-bg--legendary';
  if (rarity === 'epic') return 'gacha-simple-bg gacha-simple-bg--epic';
  if (rarity === 'rare') return 'gacha-simple-bg gacha-simple-bg--rare';
  if (rarity === 'uncommon') return 'gacha-simple-bg gacha-simple-bg--uncommon';
  return 'gacha-simple-bg';
}

function TenPullCards({
  items,
  layout,
  flippedCount,
  chargingIndex,
}: {
  items: GachaPullItem[];
  layout: TenLayout;
  flippedCount: number;
  chargingIndex: number | null;
}) {
  const wrapClass = layout === 'scroll' ? 'gacha-simple-hscroll' : 'gacha-simple-grid-cols';
  return (
    <div className={wrapClass}>
      {items.map((item, i) => (
        <div key={`${item.templateId}-${i}`} className="gacha-simple-cell">
          <GachaFlipCard
            item={item}
            flipped={i < flippedCount}
            size="sm"
            awaitGlow={i === 0 && flippedCount === 0}
            legendaryCharge={chargingIndex === i}
          />
        </div>
      ))}
    </div>
  );
}

export function GachaSimpleReveal({ items, deployHint, onDone }: GachaSimpleRevealProps) {
  const [flippedCount, setFlippedCount] = useState(0);
  const [chargingIndex, setChargingIndex] = useState<number | null>(null);
  const [tenLayout, setTenLayout] = useState<TenLayout>('cols');
  const isSingle = items.length === 1;
  const isTen = items.length === 10;
  const peak = useMemo(() => peakRarity(items), [items]);
  const allFlipped = flippedCount >= items.length;
  useDialogKeyboard(true, () => {
    if (allFlipped) onDone();
    else setFlippedCount(items.length);
  });

  const skipToEnd = useCallback(() => {
    setChargingIndex(null);
    setFlippedCount(items.length);
  }, [items.length]);

  useEffect(() => {
    setFlippedCount(0);
    setChargingIndex(null);
    const timers: number[] = [];
    items.forEach((item, index) => {
      const delay = flipDelayMs(item, index, items.length);
      if (item.rarity === 'legendary') {
        timers.push(
          window.setTimeout(() => setChargingIndex(index), Math.max(0, delay - 200)),
        );
      }
      timers.push(
        window.setTimeout(() => {
          setChargingIndex((cur) => (cur === index ? null : cur));
          setFlippedCount((c) => Math.max(c, index + 1));
        }, delay),
      );
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [items]);

  const subHint =
    !allFlipped
      ? '开卷中… 点击空白可跳过'
      : isTen && tenLayout === 'scroll'
        ? `共 ${items.length} 名 · 左右滑动查看`
        : `共 ${items.length} 名`;

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-[60] flex flex-col backdrop-blur-sm',
        backdropClass(peak),
      )}
      role="dialog"
      aria-modal="true"
      aria-label="寻访结果"
      onClick={() => {
        if (!allFlipped) skipToEnd();
      }}
    >
      <header
        className="shrink-0 border-b border-border/40 px-4 py-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-lg text-foreground">寻访结果</h2>
            <p className="text-[11px] text-muted-foreground">{subHint}</p>
          </div>
          {isTen ? (
            <div className="flex shrink-0 rounded-md border border-border/60 p-0.5 text-[10px]">
              <button
                type="button"
                className={cn(
                  'rounded px-2 py-0.5',
                  tenLayout === 'cols' ? 'bg-primary/20 text-primary' : 'text-muted-foreground',
                )}
                onClick={() => setTenLayout('cols')}
              >
                双列
              </button>
              <button
                type="button"
                className={cn(
                  'rounded px-2 py-0.5',
                  tenLayout === 'scroll' ? 'bg-primary/20 text-primary' : 'text-muted-foreground',
                )}
                onClick={() => setTenLayout('scroll')}
              >
                卷轴
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <div
        className="gacha-simple-stage flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2 py-3"
        onClick={(e) => e.stopPropagation()}
      >
        {isSingle ? (
          <div className="gacha-simple-single">
            <GachaFlipCard
              item={items[0]}
              flipped={flippedCount >= 1}
              size="lg"
              awaitGlow={flippedCount < 1}
              legendaryCharge={chargingIndex === 0}
            />
          </div>
        ) : (
          <TenPullCards
            items={items}
            layout={isTen ? tenLayout : 'scroll'}
            flippedCount={flippedCount}
            chargingIndex={chargingIndex}
          />
        )}
      </div>

      {deployHint ? (
        <p className="shrink-0 px-4 pb-1 text-center text-[11px] text-teal-800/90">{deployHint}</p>
      ) : null}

      <footer
        className="shrink-0 border-t border-border/40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => (allFlipped ? onDone() : skipToEnd())}
          className="mx-auto block w-full max-w-sm rounded-lg bg-primary py-2.5 text-sm font-medium text-primary-foreground hover:brightness-110"
        >
          {allFlipped ? '收下' : '跳过开卷'}
        </button>
      </footer>
    </div>,
    document.body,
  );
}
