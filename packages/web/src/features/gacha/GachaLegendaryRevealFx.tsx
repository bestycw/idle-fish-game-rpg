import { cn } from '@/lib/utils';

/** 绝品翻面瞬间：轻暖色晕，无旋转金光 */
export function GachaLegendaryRevealFx({
  active,
  className,
}: {
  active: boolean;
  className?: string;
}) {
  if (!active) return null;

  return (
    <div className={cn('pointer-events-none absolute inset-0 z-[1]', className)} aria-hidden>
      <div className="gacha-ten-gold-rays opacity-55" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_45%_at_50%_40%,rgba(251,191,36,0.22),transparent_72%)] gacha-leg-subtle-pulse" />
      <div className="gacha-leg-rays gacha-leg-rays-slow absolute left-1/2 top-[38%] h-48 w-48 -translate-x-1/2 opacity-30" />
    </div>
  );
}
