import {
  primaryFreeTicketFocus,
  resolveWorldPreset,
  tItem,
  type PlayerState,
} from '@moyu/game-core';
import { cn } from '@/lib/utils';

type TicketNextTicketStripProps = {
  player: PlayerState;
  onOpenRoutes: () => void;
  className?: string;
};

/** 嵌在召唤舞台上的「下一张」条，不单独占一整页 */
export function TicketNextTicketStrip({
  player,
  onOpenRoutes,
  className,
}: TicketNextTicketStripProps) {
  const preset = resolveWorldPreset(player);
  const ticketName = tItem('ticket', preset);
  const focus = primaryFreeTicketFocus(player, ticketName);
  if (!focus) return null;

  return (
    <div
      className={cn(
        'mx-auto mt-4 flex max-w-sm items-stretch gap-0 overflow-hidden rounded-lg border border-primary/25 bg-black/25',
        className,
      )}
    >
      <div className="flex w-11 shrink-0 flex-col items-center justify-center border-r border-primary/20 bg-primary/10 py-2">
        <span className="font-display text-lg leading-none text-primary">帖</span>
        <span className="mt-0.5 font-mono text-[8px] text-primary/70">免费</span>
      </div>
      <div className="min-w-0 flex-1 px-2.5 py-2 text-left">
        <p className="font-mono text-[9px] tracking-wide text-muted-foreground">下一张{ticketName}</p>
        <p className="font-display text-sm leading-tight text-foreground">{focus.headline}</p>
        <p className="mt-0.5 truncate text-[10px] text-teal-200/80">{focus.detail}</p>
      </div>
      <button
        type="button"
        onClick={onOpenRoutes}
        className="shrink-0 border-l border-primary/20 px-2.5 py-2 font-mono text-[10px] text-primary hover:bg-primary/10"
      >
        途径
      </button>
    </div>
  );
}
