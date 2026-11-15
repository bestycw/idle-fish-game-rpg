import { cn } from '@/lib/utils';

type HubQuickRowProps = {
  title: string;
  hint?: string;
  badge?: string;
  disabled?: boolean;
  onClick: () => void;
};

/** 冒险页历练行：一行一点，少宫格说明文 */
export function HubQuickRow({ title, hint, badge, disabled, onClick }: HubQuickRowProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg border border-border/55 bg-card/45 px-3 py-2.5 text-left transition',
        'hover:border-primary/35 hover:bg-card/70 active:scale-[0.99] disabled:opacity-40 disabled:pointer-events-none',
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {hint ? <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</p> : null}
      </div>
      {badge ? (
        <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary">
          {badge}
        </span>
      ) : (
        <span className="shrink-0 text-lg leading-none text-muted-foreground/70" aria-hidden>
          ›
        </span>
      )}
    </button>
  );
}
