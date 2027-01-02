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
    // V26 单抽蓄力悬念拍：保留神秘聚气心跳（紫卡 0.72s 紫光聚气 / 金卡 1.05s 金芒蓄势），点击空白可一键跳过
    if (item.rarity === 'legendary') return 1080;
    if (item.rarity === 'epic') return 820;
    return 520;
  }
  const base = item.rarity === 'legendary' ? 460 : item.rarity === 'epic' ? 300 : 180;
  return base + index * 95;
}

const FLIP_SETTLE_MS = 280;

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
            legendaryCharge={chargingIndex === i && item.rarity === 'legendary'}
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
  const [revealReady, setRevealReady] = useState(false);
  const [chargingIndex, setChargingIndex] = useState<number | null>(null);
  const [chargingRarity, setChargingRarity] = useState<'epic' | 'legendary' | null>(null);
  const isSingle = items.length === 1;
  const isTen = items.length === 10;
  const peak = useMemo(() => peakRarity(items), [items]);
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
    if (revealReady) onDone();
    else {
      setChargingIndex(null);
      setFlippedCount(items.length);
      setRevealReady(true);
    }
  });

  const skipToEnd = useCallback(() => {
    setChargingIndex(null);
    setFlippedCount(items.length);
    setRevealReady(true);
  }, [items.length]);

  useEffect(() => {
    setFlippedCount(0);
    setRevealReady(false);
    setChargingIndex(null);
    setChargingRarity(null);
    const timers: number[] = [];
    let maxDelay = 0;
    items.forEach((item, index) => {
      const delay = flipDelayMs(item, index, items.length);
      if (delay > maxDelay) maxDelay = delay;
      if (item.rarity === 'legendary' || (isSingle && item.rarity === 'epic')) {
        const rarity = item.rarity as 'epic' | 'legendary';
        timers.push(
          window.setTimeout(() => {
            setChargingIndex(index);
            setChargingRarity(rarity);
          }, Math.max(0, isSingle ? 160 : delay - 240)),
        );
      }
      timers.push(
        window.setTimeout(() => {
          setChargingIndex((cur) => (cur === index ? null : cur));
          setChargingRarity(null);
          setFlippedCount((c) => Math.max(c, index + 1));
        }, delay),
      );
    });
    // 严格等待卡面完成翻转（+280ms）即同步点亮品阶标题、人物简介与上阵按钮，既杜绝翻牌前剧透又消除翻开后空转滞留！
    timers.push(window.setTimeout(() => setRevealReady(true), maxDelay + FLIP_SETTLE_MS));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [items, isSingle]);

  const headerTitle =
    revealReady && peak === 'legendary'
      ? '✦ 金光破霄 · 传说名宿降世 ✦'
      : revealReady && peak === 'epic'
        ? '◈ 紫气东来 · 史诗道友现身 ◈'
        : revealReady
          ? '寻访揭晓'
          : '✦ 长河涌动 · 气机牵引…';
  const subHint = !revealReady ? '开卷中… 点击空白可立即揭晓' : `共寻得 ${items.length} 位道友`;

  return createPortal(
    <div
      className={cn(
        'fixed inset-0 z-[85] flex flex-col backdrop-blur-md transition-colors duration-500',
        revealReady
          ? backdropClass(peak)
          : chargingRarity === 'legendary'
            ? 'gacha-simple-bg gacha-simple-bg--legendary'
            : chargingRarity === 'epic'
              ? 'gacha-simple-bg gacha-simple-bg--epic'
              : 'gacha-simple-bg',
      )}
      style={
        revealReady && peak === 'legendary'
          ? {
              backgroundImage:
                'radial-gradient(ellipse 85% 65% at 50% 45%, rgba(245,158,11,0.34), rgba(120,53,15,0.28) 38%, rgba(7,14,18,0.97) 78%)',
            }
          : revealReady && peak === 'epic'
            ? {
                backgroundImage:
                  'radial-gradient(ellipse 82% 62% at 50% 45%, rgba(192,132,252,0.30), rgba(88,28,135,0.26) 40%, rgba(7,14,18,0.97) 78%)',
              }
            : revealReady
              ? {
                  backgroundImage:
                    'radial-gradient(ellipse 75% 58% at 50% 46%, rgba(56,189,248,0.20), rgba(14,45,62,0.22) 40%, rgba(7,14,18,0.97) 76%)',
                }
              : undefined
      }
      role="dialog"
      aria-modal="true"
      aria-label="寻访结果"
      onClick={() => {
        if (!revealReady) skipToEnd();
      }}
    >
      <header
        className="shrink-0 border-b border-border/40 px-4 py-2.5 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          className={cn(
            'font-display text-lg tracking-wider transition-all duration-300',
            (revealReady && peak === 'legendary') || chargingRarity === 'legendary'
              ? 'text-amber-200 drop-shadow-[0_0_20px_rgba(245,158,11,0.85)]'
              : (revealReady && peak === 'epic') || chargingRarity === 'epic'
                ? 'text-fuchsia-200 drop-shadow-[0_0_14px_rgba(217,70,239,0.65)]'
                : 'text-foreground',
          )}
        >
          {headerTitle}
        </h2>
        <p className="text-[11px] text-muted-foreground">{subHint}</p>
      </header>

      <div
        className="gacha-simple-stage relative flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-hidden px-3 py-3"
        style={
          revealReady && peak === 'legendary'
            ? {
                backgroundImage:
                  'radial-gradient(ellipse 75% 60% at 50% 48%, rgba(245,158,11,0.30), rgba(146,64,14,0.16) 44%, transparent 76%)',
              }
            : revealReady && peak === 'epic'
              ? {
                  backgroundImage:
                    'radial-gradient(ellipse 72% 58% at 50% 48%, rgba(192,132,252,0.28), rgba(88,28,135,0.18) 44%, transparent 76%)',
                }
              : revealReady
                ? {
                    backgroundImage:
                      'radial-gradient(ellipse 68% 55% at 50% 48%, rgba(56,189,248,0.20), rgba(14,45,62,0.14) 44%, transparent 76%)',
                  }
                : undefined
        }
        onClick={(e) => e.stopPropagation()}
      >
        {(revealReady && (peak === 'legendary' || peak === 'epic')) || chargingRarity != null ? (
          <>
            <div
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute left-1/2 top-1/2 z-0 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-all duration-500',
                (revealReady ? peak === 'legendary' : chargingRarity === 'legendary')
                  ? 'h-[34rem] w-[34rem] bg-amber-400/28 shadow-[0_0_180px_rgba(245,158,11,0.55)]'
                  : 'h-[28rem] w-[28rem] bg-fuchsia-500/28 shadow-[0_0_140px_rgba(192,132,252,0.52)]',
              )}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 z-0 h-[38rem] w-[38rem] -translate-x-1/2 -translate-y-1/2 animate-[spin_20s_linear_infinite] rounded-full opacity-55"
              style={{
                background:
                  (revealReady ? peak === 'legendary' : chargingRarity === 'legendary')
                    ? 'repeating-conic-gradient(from 0deg, rgba(251,191,36,0.34) 0deg 10deg, transparent 10deg 30deg)'
                    : 'repeating-conic-gradient(from 0deg, rgba(192,132,252,0.32) 0deg 8deg, transparent 8deg 28deg)',
                maskImage: 'radial-gradient(circle, black 10%, transparent 66%)',
                WebkitMaskImage: 'radial-gradient(circle, black 10%, transparent 66%)',
              }}
            />
          </>
        ) : null}
        <div className="relative z-10 flex w-full flex-col items-center gap-3">
        {isSingle ? (
          <div className="gacha-simple-single">
            <GachaFlipCard
              item={items[0]}
              flipped={flippedCount >= 1}
              size="lg"
              awaitGlow={flippedCount < 1}
              legendaryCharge={chargingIndex === 0 && items[0]?.rarity === 'legendary'}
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

        {revealReady && spotlight ? (
          <div
            className={cn(
              'reveal-up w-full max-w-md rounded-xl border px-3.5 py-2.5 text-left backdrop-blur-sm',
              spotlight.rarity === 'legendary'
                ? 'border-amber-400/65 bg-amber-950/45 shadow-[0_0_28px_rgba(245,158,11,0.25)]'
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
      </div>

      {revealReady && deployHint ? (
        <p className="shrink-0 px-4 pb-1 text-center text-[11px] text-emerald-300">{deployHint}</p>
      ) : null}

      <footer
        className="flex shrink-0 flex-wrap items-center justify-center gap-2.5 border-t border-border/40 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        {revealReady && deployCandidate && onDeployAndDone ? (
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
          onClick={() => (revealReady ? onDone() : skipToEnd())}
          className={cn(
            'w-full max-w-xs rounded-lg py-2.5 text-sm font-medium transition sm:w-auto sm:px-8',
            revealReady && deployCandidate && onDeployAndDone
              ? 'btn-jade'
              : 'bg-primary text-primary-foreground hover:brightness-110',
          )}
        >
          {revealReady ? '收下' : '跳过开卷'}
        </button>
      </footer>
    </div>,
    document.body,
  );
}
