import { cn } from '@/lib/utils';

/** 装备悬停卡：限制宽度，避免撑破面板/视口 */
export function equipPopoverContentClass() {
  return cn(
    'equip-popover-surface z-[80] box-border overflow-hidden rounded-xl border bg-background/98 p-0 shadow-[0_12px_40px_rgba(0,0,0,0.55)] outline-none',
    'w-[min(15.5rem,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)]',
    'equip-rarity-surface',
  );
}

export const equipPopoverScrollClass =
  'equip-popover-scroll box-border max-w-full overflow-x-hidden overflow-y-auto overscroll-contain px-2.5 py-2';
