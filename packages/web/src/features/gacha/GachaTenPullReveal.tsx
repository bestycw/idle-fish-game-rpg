import { RARITY_LABELS, type GachaPullItem, type PlayerState } from '@moyu/game-core';
import { cn } from '@/lib/utils';
import { gachaRevealFaceClass, gachaRevealTierClass } from '@/lib/tones';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GachaSkillPanel } from './GachaSkillPanel';
import { GachaRevealBackdrop } from './GachaRevealBackdrop';
import { LEGENDARY_FLIP_MS } from './gachaRevealTheme';
import { GachaTenFlipCell, flipDurationMs } from './GachaTenFlipCell';

const FLIP_ALL_STAGGER_MS = 145;

type GachaTenPullRevealProps = {
  player: PlayerState;
  items: GachaPullItem[];
  deployHint?: string;
  onDone: () => void;
};

export function GachaTenPullReveal({ player, items, deployHint, onDone }: GachaTenPullRevealProps) {
  const [revealed, setRevealed] = useState<boolean[]>(() => items.map(() => false));
  const [flipping, setFlipping] = useState<Record<number, boolean>>({});
  const [charging, setCharging] = useState<Record<number, boolean>>({});
  const [skillIndex, setSkillIndex] = useState<number | null>(null);
  const revealedRef = useRef(revealed);
  revealedRef.current = revealed;
  const busyRef = useRef<Record<number, boolean>>({});

  useEffect(() => {
    setRevealed(items.map(() => false));
    setFlipping({});
    setCharging({});
    busyRef.current = {};
    setSkillIndex(null);
  }, [items]);

  const revealedCount = useMemo(() => revealed.filter(Boolean).length, [revealed]);
  const allDone = revealedCount === items.length;

  const beginFlip = useCallback(
    (index: number) => {
      if (revealedRef.current[index] || busyRef.current[index]) return;
      busyRef.current[index] = true;
      const item = items[index]!;
      const legendary = item.rarity === 'legendary';

      const finishReveal = () => {
        busyRef.current[index] = false;
        setRevealed((prev) => {
          if (prev[index]) return prev;
          const next = [...prev];
          next[index] = true;
          return next;
        });
        setFlipping((prev) => ({ ...prev, [index]: false }));
        setCharging((prev) => ({ ...prev, [index]: false }));
      };

      if (legendary) {
        setCharging((prev) => ({ ...prev, [index]: true }));
        window.setTimeout(() => {
          setCharging((prev) => ({ ...prev, [index]: false }));
          setFlipping((prev) => ({ ...prev, [index]: true }));
          window.setTimeout(finishReveal, LEGENDARY_FLIP_MS.flip);
        }, LEGENDARY_FLIP_MS.charge);
        return;
      }

      setFlipping((prev) => ({ ...prev, [index]: true }));
      window.setTimeout(finishReveal, flipDurationMs(item));
    },
    [items],
  );

  const flipAll = useCallback(() => {
    if (allDone) return;
    let delay = 0;
    for (let i = 0; i < items.length; i++) {
      if (revealedRef.current[i]) continue;
      window.setTimeout(() => beginFlip(i), delay);
      delay += FLIP_ALL_STAGGER_MS;
    }
  }, [allDone, beginFlip, items.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (skillIndex != null && e.key === 'Escape') {
        setSkillIndex(null);
        return;
      }
      if (e.key === ' ' && skillIndex == null) {
        e.preventDefault();
        if (!allDone) flipAll();
        return;
      }
      if (e.key === 'Enter' && allDone && skillIndex == null) {
        e.preventDefault();
        onDone();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [allDone, flipAll, onDone, skillIndex]);

  const skillItem = skillIndex != null ? items[skillIndex] : undefined;

  return createPortal(
    <GachaRevealBackdrop>
      <header className="gx-hud">
        <div>
          <p className="gx-hud-title">十连投卷</p>
          <p className="gx-hud-sub">逐卷开识 · 全凭手气</p>
        </div>
        <span className="gx-pill">
          已开 <strong>{revealedCount}</strong> / {items.length}
        </span>
      </header>

      <main className="gx-stage gacha-ten-stage px-2 py-1">
        <p className="gacha-ten-hint pointer-events-none">
          {allDone ? '点将名可看招牌战法' : '点卷开识 · 空格翻开全部'}
        </p>
        <div className="gacha-ten-mat">
          <div className="gacha-ten-board">
            {items.map((item, i) => (
              <div
                key={`${item.templateId}-${i}`}
                className="gacha-ten-slot"
                style={{ animationDelay: `${i * 45}ms` }}
              >
                <GachaTenFlipCell
                  item={item}
                  index={i}
                  revealed={revealed[i]!}
                  charging={Boolean(charging[i])}
                  flipping={Boolean(flipping[i])}
                selected={skillIndex === i}
                onTapFlip={!revealed[i] ? () => beginFlip(i) : undefined}
                onNameClick={revealed[i] ? () => setSkillIndex((c) => (c === i ? null : i)) : undefined}
                />
              </div>
            ))}
          </div>
        </div>
      </main>

      {skillItem ? (
        <div
          className="absolute inset-0 z-30 flex items-end justify-center bg-black/55 px-3 pb-[max(5.2rem,env(safe-area-inset-bottom))]"
          onClick={() => setSkillIndex(null)}
          role="presentation"
        >
          <div
            className={cn('gacha-skill-sheet', gachaRevealFaceClass(skillItem.rarity))}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <div className="gacha-skill-sheet-head">
              <span className={cn('gacha-reveal-tier', gachaRevealTierClass(skillItem.rarity))}>
                {RARITY_LABELS[skillItem.rarity]}
              </span>
              <p className="gacha-skill-sheet-hero">{skillItem.name}</p>
              <p className="gacha-skill-sheet-kicker">招牌战法</p>
            </div>
            <GachaSkillPanel templateId={skillItem.templateId} player={player} variant="reveal" />
          </div>
        </div>
      ) : null}

      <footer className="gx-dock">
        {deployHint ? <p className="mb-1.5 truncate text-center text-[11px] text-teal-200/85">{deployHint}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={allDone} onClick={flipAll} className="gx-btn">
            翻开全部
          </button>
          <button type="button" disabled={!allDone} onClick={onDone} className="gx-btn gx-btn-steel">
            收入名册
          </button>
        </div>
      </footer>
    </GachaRevealBackdrop>,
    document.body,
  );
}
