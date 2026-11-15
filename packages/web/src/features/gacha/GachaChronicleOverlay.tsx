import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { chroniclePhaseLine } from './gachaChronicle';
import type { GachaPoolMode } from './GachaPoolScene3D';

type GachaChronicleOverlayProps = {
  mode: GachaPoolMode;
  resultCount: number;
  boardActive?: boolean;
  className?: string;
};

export function GachaChronicleOverlay({ mode, boardActive = false, className }: GachaChronicleOverlayProps) {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (mode !== 'stir') {
      setElapsed(0);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      setElapsed(performance.now() - t0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  const caption = mode === 'stir' ? chroniclePhaseLine(mode, elapsed) : null;

  return (
    <div
      className={cn(
        'gx-cinema pointer-events-none absolute inset-0 z-[1]',
        boardActive && 'gx-cinema--board',
        className,
      )}
      aria-hidden
    >
      <div className="gx-cinema-vignette" />
      <div className={cn('gx-cinema-dim', mode === 'result' && !boardActive && 'is-on')} />
      {caption && !boardActive ? <p className="gx-cinema-caption" key={caption}>{caption}</p> : null}
    </div>
  );
}
