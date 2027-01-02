import { cn } from '@/lib/utils';

export type BattleSpeed = 1 | 2 | 3;

type BattleSpeedControlsProps = {
  speed: BattleSpeed;
  onSpeed: (speed: BattleSpeed) => void;
  onSkip: () => void;
  /** DEV · 秒杀本场 */
  onDevInstantWin?: () => void;
  disabled?: boolean;
};

const SPEEDS: BattleSpeed[] = [1, 2, 3];

export function BattleSpeedControls({
  speed,
  onSpeed,
  onSkip,
  disabled,
}: BattleSpeedControlsProps) {
  return (
    <div
      className="battle-speed-controls flex shrink-0 items-center justify-between gap-2"
      aria-label="战斗倍速"
    >
      <div className="flex items-center gap-1">
        {SPEEDS.map((s) => {
          const on = speed === s;
          return (
            <button
              key={s}
              type="button"
              disabled={disabled}
              onClick={() => onSpeed(s)}
              className={cn(
                'min-h-[36px] min-w-[36px] rounded-md border px-2 py-1 font-mono text-[11px] tabular-nums transition',
                on
                  ? 'border-amber-400/70 bg-primary text-primary-foreground shadow-sm'
                  : 'border-white/12 bg-white/[0.04] text-stone-200 hover:border-amber-400/40 hover:bg-white/[0.1] hover:text-amber-100',
                disabled && 'pointer-events-none opacity-45',
              )}
            >
              {s}×
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={disabled}
          onClick={onSkip}
          className={cn(
            'min-h-[36px] min-w-[44px] rounded-md border border-border/70 px-3 py-1 font-mono text-[11px] text-foreground/90 transition',
            'hover:border-primary/45 hover:bg-primary/10 hover:text-primary',
            disabled && 'pointer-events-none opacity-45',
          )}
        >
          跳过
        </button>
      </div>
    </div>
  );
}
