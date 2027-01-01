import {
  characterIntro,
  getTemplate,
  normalizeFormation,
  roleLabel,
  skillDisplayFor,
  type GachaPullItem,
  type PlayerState,
  type Rarity,
} from '@moyu/game-core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { GachaFlipCard } from './GachaFlipCard';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';

type GachaSimpleRevealProps = {
  player: PlayerState;
  items: GachaPullItem[];
  deployHint?: string;
  onDeployAndDone?: (templateId: string, name: string) => void;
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

function pickSpotlightItem(items: GachaPullItem[]): GachaPullItem | undefined {
  if (items.length === 0) return undefined;
  const sorted = [...items].sort((a, b) => {
    const ra = RARITY_RANK.indexOf(a.rarity);
    const rb = RARITY_RANK.indexOf(b.rarity);
    if (ra !== rb) return ra - rb;
    if (a.kind === 'new' && b.kind !== 'new') return -1;
    if (b.kind === 'new' && a.kind !== 'new') return 1;
    return 0;
  });
  return sorted[0];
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

export function GachaSimpleReveal({
  player,
  items,
  deployHint,
  onDeployAndDone,
  onDone,
}: GachaSimpleRevealProps) {
  const [flippedCount, setFlippedCount] = useState(0);
  const [chargingIndex, setChargingIndex] = useState<number | null>(null);
  const isSingle = items.length === 1;
  const isTen = items.length === 10;
  const peak = useMemo(() => peakRarity(items), [items]);
  const allFlipped = flippedCount >= items.length;
  const spotlight = useMemo(() => pickSpotlightItem(items), [items]);
  const spotlightTemplate = spotlight ? getTemplate(spotlight.templateId) : undefined;
  const spotlightSkill = spotlight ? skillDisplayFor(spotlight.templateId, player) : null;
  const spotlightIntro = spotlight ? characterIntro(spotlight.templateId) : '';

  const deployCandidate = useMemo(() => {
    const formation = normalizeFormation(player.formation);
    if (Object.keys(formation).length >= 5) return undefined;
    const sorted = [...items].sort((a, b) => RARITY_RANK.indexOf(a.rarity) - RARITY_RANK.indexOf(b.rarity));
    return sorted.find((it) => it.kind === 'new' && !formation[it.templateId]);
  }, [items, player.formation]);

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

  const headerTitle =
    allFlipped && peak === 'legendary'
      ? '✦ 金光破霄 · 传说名宿降世 ✦'
      : allFlipped && peak === 'epic'
        ? '◈ 紫气东来 · 史诗道友现身 ◈'
        : '寻访揭晓';
  const subHint = !allFlipped ? '开卷中… 点击空白可跳过' : `共寻得 ${items.length} 位道友`;

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-[60] flex flex-col backdrop-blur-md',
        allFlipped ? backdropClass(peak) : 'gacha-simple-bg',
      )}
      role="dialog"
      aria-modal="true"
      aria-label="寻访结果"
      onClick={() => {
        if (!allFlipped) skipToEnd();
      }}
    >
      <header
        className="shrink-0 border-b border-border/40 px-4 py-2.5 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          className={cn(
            'font-display text-lg tracking-wider',
            allFlipped && peak === 'legendary'
              ? 'text-amber-200 drop-shadow-[0_0_16px_rgba(245,158,11,0.75)]'
              : allFlipped && peak === 'epic'
                ? 'text-fuchsia-200 drop-shadow-[0_0_12px_rgba(217,70,239,0.55)]'
                : 'text-foreground',
          )}
        >
          {headerTitle}
        </h2>
        <p className="text-[11px] text-muted-foreground">{subHint}</p>
      </header>

      <div
        className="gacha-simple-stage flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-3 py-3"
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
            layout={isTen ? 'cols' : 'scroll'}
            flippedCount={flippedCount}
            chargingIndex={chargingIndex}
          />
        )}

        {allFlipped && spotlight ? (
          <div
            className={cn(
              'reveal-up w-full max-w-md rounded-xl border px-3.5 py-2.5 text-left backdrop-blur-sm',
              spotlight.rarity === 'legendary'
                ? 'border-amber-400/55 bg-amber-950/35'
                : spotlight.rarity === 'epic'
                  ? 'border-fuchsia-400/45 bg-fuchsia-950/30'
                  : 'border-white/12 bg-[#0d1920]/85',
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <strong className="font-display text-sm text-amber-100">
                {spotlight.name}
                {spotlightTemplate ? (
                  <span className="ml-1.5 font-body text-[11px] font-normal text-emerald-300">
                    {roleLabel(spotlightTemplate.role)}
                  </span>
                ) : null}
              </strong>
              {spotlightSkill ? (
                <span className="rounded border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[10px] text-amber-200">
                  绝技 · {spotlightSkill.name}
                </span>
              ) : null}
            </div>
            {spotlightIntro ? (
              <p className="mt-1 text-xs italic text-stone-200/90">“{spotlightIntro}”</p>
            ) : null}
            {spotlightSkill?.blurb ? (
              <p className="mt-1 text-[11px] leading-relaxed text-stone-300/90">
                {spotlightSkill.blurb}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {allFlipped && deployHint ? (
        <p className="shrink-0 px-4 pb-1 text-center text-[11px] text-emerald-300">{deployHint}</p>
      ) : null}

      <footer
        className="flex shrink-0 flex-wrap items-center justify-center gap-2.5 border-t border-border/40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        {allFlipped && deployCandidate && onDeployAndDone ? (
          <button
            type="button"
            onClick={() => onDeployAndDone(deployCandidate.templateId, deployCandidate.name)}
            className="btn-seal w-full max-w-xs py-2.5 text-sm font-semibold sm:w-auto sm:px-6"
          >
            ✦ 收下并让 {deployCandidate.name} 立即上阵
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => (allFlipped ? onDone() : skipToEnd())}
          className={cn(
            'w-full max-w-xs rounded-lg py-2.5 text-sm font-medium transition sm:w-auto sm:px-8',
            allFlipped && deployCandidate && onDeployAndDone
              ? 'btn-jade'
              : 'bg-primary text-primary-foreground hover:brightness-110',
          )}
        >
          {allFlipped ? '收下' : '跳过开卷'}
        </button>
      </footer>
    </div>,
    document.body,
  );
}
