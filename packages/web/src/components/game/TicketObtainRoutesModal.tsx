import {
  freeTicketSourceRows,
  resolveWorldPreset,
  tItem,
  type FreeTicketSourceRow,
  type FreeTicketSourceStatus,
  type PlayerState,
} from '@moyu/game-core';
import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { useDialogKeyboard } from '@/lib/useDialogKeyboard';
import { ResourceArt } from './ItemArt';

function routeMark(key: string): string {
  if (key === 'daily_moyu') return '补';
  if (key === 'teach_ch1_elite') return '战';
  if (key.startsWith('first_clear_')) return '章';
  return '帖';
}

function statusTag(status: FreeTicketSourceStatus): string {
  if (status === 'ready') return '可领';
  if (status === 'progress') return '去做';
  return '已领';
}

function RouteTile({ row }: { row: FreeTicketSourceRow }) {
  const hot = row.status === 'ready';
  const active = row.status === 'progress';
  return (
    <div
      className={cn(
        'relative min-h-[5.25rem] overflow-hidden rounded-xl border bg-gradient-to-br p-2.5 text-left',
        hot
          ? 'border-amber-400/45 from-amber-500/20 via-card/90 to-card/50'
          : active
            ? 'border-teal-500/35 from-teal-500/15 via-card/90 to-card/50'
            : 'border-border/40 from-card/70 to-card/40 opacity-70',
      )}
    >
      <div className="absolute -right-1 -top-1 font-display text-3xl text-foreground/[0.06]">
        {routeMark(row.key)}
      </div>
      <span
        className={cn(
          'inline-block rounded px-1.5 py-0.5 font-mono text-[9px]',
          hot ? 'bg-amber-500/25 text-amber-800' : 'bg-background/50 text-muted-foreground',
        )}
      >
        {statusTag(row.status)}
      </span>
      <p className="relative mt-1 font-display text-[15px] leading-tight tracking-wide">
        {row.label}
      </p>
      <p className="relative mt-0.5 font-mono text-[11px] text-primary/90">{row.rewardLabel}</p>
      <p className="relative mt-1 line-clamp-2 text-[10px] leading-snug text-muted-foreground">
        {row.where.replace(/^冒险 · /, '')}
      </p>
    </div>
  );
}

type TicketObtainRoutesModalProps = {
  player: PlayerState;
  open: boolean;
  onClose: () => void;
};

/** 寻访帖途径 · 游戏内浮层（宫格，非任务清单页） */
export function TicketObtainRoutesModal({ player, open, onClose }: TicketObtainRoutesModalProps) {
  useDialogKeyboard(open, onClose);
  const preset = resolveWorldPreset(player);
  const ticketName = tItem('ticket', preset);
  const rows = useMemo(() => freeTicketSourceRows(player, ticketName), [player, ticketName]);
  const [showDone, setShowDone] = useState(false);
  const pending = rows.filter((r) => r.status !== 'done');
  const done = rows.filter((r) => r.status === 'done');
  const visible = showDone ? rows : pending.length > 0 ? pending : rows;

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal
      aria-labelledby="ticket-routes-title"
    >
      <button
        type="button"
        aria-label="关闭"
        className="absolute inset-0 bg-black/55"
        onClick={onClose}
      />
      <div
        className="relative w-full max-w-md overflow-hidden rounded-t-2xl border border-primary/30 bg-gradient-to-b from-card via-card to-card shadow-[0_-8px_40px_rgba(0,0,0,0.5)] sm:rounded-2xl"
      >
        <div className="border-b border-primary/20 px-4 py-3">
          <p className="font-mono text-[10px] tracking-[0.2em] text-primary/75">卷一 · 免费</p>
          <h2 id="ticket-routes-title" className="resource-with-label font-display text-xl tracking-wide">
            <ResourceArt itemId="ticket" preset={preset} />{ticketName}途径
          </h2>
        </div>
        <div className="max-h-[min(58vh,22rem)] overflow-y-auto px-3 py-3">
          <div className="grid grid-cols-2 gap-2">
            {visible.map((row) => (
              <RouteTile key={row.key} row={row} />
            ))}
          </div>
          {done.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowDone((v) => !v)}
              className="mt-3 w-full rounded-lg border border-border/50 py-2 font-mono text-[10px] text-muted-foreground hover:border-primary/30 hover:text-foreground"
            >
              {showDone ? '收起已完成' : `查看已完成（${done.length}）`}
            </button>
          ) : null}
        </div>
        <div className="border-t border-border/40 p-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-primary/40 bg-primary/15 py-3 font-display text-sm tracking-wide text-primary hover:brightness-110"
          >
            知道了
          </button>
        </div>
      </div>
    </div>
  );
}
