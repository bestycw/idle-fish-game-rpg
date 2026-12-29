import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Hub 层级基元（设计规则见 docs/superpowers/specs/2026-12-04-hub-ui-redesign.md）
 * - Panel：所有面板同一外壳；标题 11px 等宽，内容区决定密度
 * - Badge：状态角标；一种含义一种颜色，无状态不打角标
 * - PrimaryButton：一屏只允许出现一个
 */

export type BadgeTone = 'amber' | 'emerald' | 'cyan' | 'rose' | 'muted';

const BADGE_TONE: Record<BadgeTone, string> = {
  amber: 'border-amber-400/40 bg-amber-400/12 text-amber-800',
  emerald: 'border-emerald-400/35 bg-emerald-400/10 text-emerald-800',
  cyan: 'border-cyan-400/35 bg-cyan-400/10 text-cyan-800',
  rose: 'border-rose-400/40 bg-rose-400/12 text-rose-800',
  muted: 'border-border/70 bg-muted text-muted-foreground',
};

export function Badge({
  tone = 'muted',
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[10px] leading-none tracking-wide',
        BADGE_TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Panel({
  title,
  extra,
  className,
  bodyClassName,
  children,
}: {
  title?: ReactNode;
  extra?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        'min-w-0 rounded-lg border border-border/60 bg-card/40',
        className,
      )}
    >
      {title ? (
        <header className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-2">
          <h3 className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground">
            {title}
          </h3>
          {extra}
        </header>
      ) : null}
      <div className={cn('min-w-0', bodyClassName)}>{children}</div>
    </section>
  );
}

/** 行式入口：左标题/副文，右角标或箭头 */
export function RowButton({
  title,
  hint,
  badge,
  badgeTone,
  disabled,
  onClick,
  className,
}: {
  title: ReactNode;
  hint?: ReactNode;
  badge?: ReactNode;
  badgeTone?: BadgeTone;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 border-b border-border/40 px-3 py-2.5 text-left transition-colors last:border-b-0',
        'hover:bg-white/[0.035] disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] text-foreground">{title}</p>
        {hint ? (
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</p>
        ) : null}
      </div>
      {badge ? (
        <Badge tone={badgeTone}>{badge}</Badge>
      ) : disabled ? null : (
        <span aria-hidden className="shrink-0 text-muted-foreground/60">
          ›
        </span>
      )}
    </button>
  );
}

export function PrimaryButton({
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        'rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-md shadow-primary/15 transition hover:brightness-110 active:scale-[0.99]',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function GhostButton({
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        'rounded-md border border-border/80 px-3 py-2 text-[13px] text-foreground/90 transition hover:border-primary/45 hover:bg-card/70 active:scale-[0.99]',
        className,
      )}
    >
      {children}
    </button>
  );
}
