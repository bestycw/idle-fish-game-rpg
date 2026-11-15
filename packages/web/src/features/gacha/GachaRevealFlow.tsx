import type { GachaPullItem, PlayerState } from '@moyu/game-core';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GachaSkillPanel } from './GachaSkillPanel';
import { GachaRevealBackdrop } from './GachaRevealBackdrop';
import { GachaLegendaryRevealFx } from './GachaLegendaryRevealFx';
import { GachaTenPullReveal } from './GachaTenPullReveal';
import { GachaFlipCard } from './GachaFlipCard';
import { RARITY_LABELS } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { gachaRevealFaceClass, gachaRevealTierClass } from '@/lib/tones';
import { flipTiming, toneFromItemRarity, toneLabel } from './gachaRevealTheme';

type Phase = 'ready' | 'flipping' | 'done';

type GachaRevealFlowProps = {
  player: PlayerState;
  items: GachaPullItem[];
  deployHint?: string;
  onDone: () => void;
};

function SinglePullReveal({
  player,
  item,
  deployHint,
  onDone,
}: {
  player: PlayerState;
  item: GachaPullItem;
  deployHint?: string;
  onDone: () => void;
}) {
  const tone = toneFromItemRarity(item.rarity);
  const timing = flipTiming(tone);
  const legendary = item.rarity === 'legendary';
  const copy = toneLabel(tone, false);
  const [phase, setPhase] = useState<Phase>('ready');
  const [cardOpen, setCardOpen] = useState(false);
  const [skillOpen, setSkillOpen] = useState(false);

  useEffect(() => {
    setPhase('ready');
    setCardOpen(false);
    setSkillOpen(false);
  }, [item.templateId]);

  const startFlip = useCallback(() => {
    if (phase !== 'ready') return;
    setPhase('flipping');
    if (legendary && timing.chargeMs > 0) {
      window.setTimeout(() => setCardOpen(true), timing.chargeMs);
      window.setTimeout(() => setPhase('done'), timing.chargeMs + timing.flipMs);
    } else {
      setCardOpen(true);
      window.setTimeout(() => setPhase('done'), timing.flipMs);
    }
  }, [legendary, phase, timing.chargeMs, timing.flipMs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (phase === 'ready') startFlip();
      else if (phase === 'done') onDone();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone, phase, startFlip]);

  return createPortal(
    <GachaRevealBackdrop className="gacha-reveal-screen">
      <header className="gx-hud">
        <div>
          <p className="gx-hud-title">{phase === 'done' && legendary ? '绝品现世' : copy.title}</p>
          <p className="gx-hud-sub">
            {phase === 'ready'
              ? copy.hint
              : phase === 'flipping' && legendary && !cardOpen
                ? '金芒透卷……'
                : phase === 'flipping'
                  ? '开卷……'
                  : '点将名看战法'}
          </p>
        </div>
        <span className="gx-pill">{phase === 'ready' ? '待开卷' : phase === 'flipping' ? '揭晓中' : '已识将'}</span>
      </header>

      <div className="gx-stage relative flex items-center justify-center px-4">
        <GachaLegendaryRevealFx active={legendary && (phase === 'flipping' || phase === 'done')} />

        <div className="relative z-[2]">
          {phase === 'done' ? (
            <GachaFlipCard
              item={item}
              flipped
              faceOnly
              size="lg"
              onNameClick={() => setSkillOpen((v) => !v)}
            />
          ) : (
            <button
              type="button"
              onClick={startFlip}
              disabled={phase === 'flipping'}
              className="block text-left outline-none"
              aria-label="开卷识将"
            >
              <GachaFlipCard
                item={item}
                flipped={cardOpen}
                legendaryCharge={legendary && phase === 'flipping' && !cardOpen}
                size="lg"
                awaitGlow={phase === 'ready'}
              />
            </button>
          )}
        </div>
      </div>

      {skillOpen && phase === 'done' ? (
        <div
          className="absolute inset-0 z-30 flex items-end justify-center bg-black/55 px-3 pb-[max(5.2rem,env(safe-area-inset-bottom))]"
          onClick={() => setSkillOpen(false)}
          role="presentation"
        >
          <div
            className={cn('gacha-skill-sheet', gachaRevealFaceClass(item.rarity))}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <div className="gacha-skill-sheet-head">
              <span className={cn('gacha-reveal-tier', gachaRevealTierClass(item.rarity))}>
                {RARITY_LABELS[item.rarity]}
              </span>
              <p className="gacha-skill-sheet-hero">{item.name}</p>
              <p className="gacha-skill-sheet-kicker">招牌战法</p>
            </div>
            <GachaSkillPanel templateId={item.templateId} player={player} variant="reveal" />
          </div>
        </div>
      ) : null}

      <footer className="gx-dock">
        {deployHint ? <p className="mb-1.5 truncate text-center text-[11px] text-teal-200/85">{deployHint}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={phase !== 'ready'} onClick={startFlip} className="gx-btn">
            开卷识将
            <span className="gx-btn-sub">揭卷见名</span>
          </button>
          <button type="button" disabled={phase !== 'done'} onClick={onDone} className="gx-btn gx-btn-steel">
            编入阵册
            <span className="gx-btn-sub">赴沙场</span>
          </button>
        </div>
      </footer>
    </GachaRevealBackdrop>,
    document.body,
  );
}

export function GachaRevealFlow({ player, items, deployHint, onDone }: GachaRevealFlowProps) {
  if (items.length > 1) {
    return <GachaTenPullReveal player={player} items={items} deployHint={deployHint} onDone={onDone} />;
  }
  return <SinglePullReveal player={player} item={items[0]!} deployHint={deployHint} onDone={onDone} />;
}
