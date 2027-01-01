import { cn } from '@/lib/utils';

type BattleEncounterBarProps = {
  turn: number;
  maxTurns: number;
  statusLine: string;
  encounterName: string;
  encounterTier?: 'normal' | 'elite' | 'boss';
  modifierLabels: string[];
  resonanceLabels: string[];
  onBossKey?: () => void;
};

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full truncate rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** 战斗中顶栏：关名 + 回合 + 内联老板键 + 词缀/共鸣 chip（无战前长文） */
export function BattleEncounterBar({
  turn,
  maxTurns,
  statusLine,
  encounterName,
  encounterTier = 'normal',
  modifierLabels,
  resonanceLabels,
  onBossKey,
}: BattleEncounterBarProps) {
  const nearCap = turn >= maxTurns - 2;

  return (
    <header
      className={cn(
        'battle-tactical-header shrink-0',
        encounterTier === 'boss'
          ? 'border-amber-400/45 bg-gradient-to-r from-amber-500/18 via-card/60 to-card/50 shadow-[0_0_20px_rgba(251,191,36,0.08)]'
          : encounterTier === 'elite'
            ? 'border-rose-400/40 bg-gradient-to-r from-rose-500/15 via-card/60 to-card/50'
            : 'border-border/70 bg-card/50',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display flex min-w-0 items-center gap-1.5 truncate text-sm leading-tight sm:text-base">
          {encounterTier === 'boss' ? (
            <span className="shrink-0 rounded border border-amber-400/50 bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] font-semibold tracking-wide text-amber-200">
              首领
            </span>
          ) : encounterTier === 'elite' ? (
            <span className="shrink-0 rounded border border-rose-400/45 bg-rose-500/20 px-1 py-0.5 font-mono text-[9px] font-semibold tracking-wide text-rose-200">
              精锐
            </span>
          ) : null}
          <span className="truncate">{encounterName}</span>
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={cn(
              'shrink-0 font-mono text-[10px] tabular-nums',
              nearCap ? 'text-amber-300' : 'text-muted-foreground',
            )}
          >
            {turn}/{maxTurns} · {statusLine}
          </span>
          {onBossKey ? (
            <button
              type="button"
              onClick={onBossKey}
              aria-label="摸鱼老板键伪装"
              title="摸鱼老板键（Alt+B / Option+B）"
              className="inline-flex min-h-[26px] shrink-0 items-center justify-center rounded border border-white/15 bg-black/35 px-2 py-0.5 text-[11px] text-stone-200 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              伪装
            </button>
          ) : null}
        </div>
      </div>
      {modifierLabels.length > 0 || resonanceLabels.length > 0 ? (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {modifierLabels.map((l) => (
            <Chip key={l} className="border-amber-400/35 bg-amber-500/12 text-amber-200">
              {l}
            </Chip>
          ))}
          {resonanceLabels.map((l) => (
            <Chip key={l} className="border-teal-400/35 bg-teal-500/12 text-teal-200">
              {l}
            </Chip>
          ))}
        </div>
      ) : null}
    </header>
  );
}
