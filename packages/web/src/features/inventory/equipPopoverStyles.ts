import { cn } from '@/lib/utils';

/** 装备悬停卡：限制宽度并采用 flex 纵向结构，确保底部「穿上/卸下」操作栏永不裁切 */
export function equipPopoverContentClass() {
  return cn(
    'equip-popover-surface z-[80] box-border flex max-h-[min(82vh,540px)] flex-col overflow-hidden rounded-xl border bg-background/98 p-0 shadow-[0_12px_40px_rgba(0,0,0,0.55)] outline-none',
    'w-[min(17.5rem,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)]',
    'equip-rarity-surface',
  );
}

export const equipPopoverScrollClass =
  'equip-popover-scroll box-border min-h-0 flex-1 max-w-full overflow-x-hidden overflow-y-auto overscroll-contain px-2.5 py-2';
