import type { GachaPullItem } from '@moyu/game-core';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { peakRarity, revealTone } from './gachaRevealTheme';

const LINES = [
  { at: 0, text: '投帖入河，浪起千层……' },
  { at: 420, text: '沙里淘金，卷宗浮沉……' },
  { at: 900, text: '名将应召，破水而出！' },
];

type GachaRiverCastProps = {
  items: GachaPullItem[];
  onComplete: () => void;
  className?: string;
};

export function GachaRiverCast({ items, onComplete, className }: GachaRiverCastProps) {
  const tone = revealTone(peakRarity(items));
  const [line, setLine] = useState(LINES[0]!.text);
  const duration = tone === 'legendary' ? 2000 : tone === 'epic' ? 1750 : 1500;

  useEffect(() => {
    const timers = LINES.map((l) =>
      window.setTimeout(() => setLine(l.text), l.at),
    );
    const done = window.setTimeout(onComplete, duration);
    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(done);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仪式只随本批寻访播放一次
  }, [duration]);

  return (
    <div className={cn('gr-cast-layer', className)}>
      <div className="gr-cast-ticket" />
      <div className="gr-cast-splash" />
      {tone === 'legendary' ? <div className="gr-cast-flash-leg" /> : null}
      {tone === 'epic' ? <div className="gr-cast-flash-leg gr-cast-flash-epic" /> : null}
      {tone === 'rare' ? <div className="gr-cast-flash-leg gr-cast-flash-rare" /> : null}
      <p className="gr-cast-line" key={line}>{line}</p>
    </div>
  );
}
