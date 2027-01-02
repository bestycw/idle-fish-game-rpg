import { Popover } from 'radix-ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { equipPopoverContentClass, equipPopoverScrollClass } from './equipPopoverStyles';
import { equipmentRarity, equipmentRarityStyle } from '@/lib/equipmentRarity';

const VIEWPORT_PAD = 24;

type EquipPopoverContentProps = {
  rarity?: string;
  children: ReactNode;
  /** 格子在行囊里优先朝下，避免左右顶出屏 */
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  topCollisionPadding?: number;
  footer?: ReactNode;
  showArrow?: boolean;
  onContentMouseEnter?: () => void;
  onContentMouseLeave?: () => void;
};

export function EquipPopoverContent({
  rarity,
  children,
  side = 'bottom',
  align = 'center',
  topCollisionPadding,
  footer,
  showArrow = false,
  onContentMouseEnter,
  onContentMouseLeave,
}: EquipPopoverContentProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [hasOverflow, setHasOverflow] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => {
      setHasOverflow(el.scrollHeight - el.clientHeight > 8 && el.scrollTop + el.clientHeight < el.scrollHeight - 4);
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    return () => el.removeEventListener('scroll', check);
  }, [children]);

  return (
    <Popover.Portal>
      <Popover.Content
        side={side}
        align={align}
        sideOffset={10}
        collisionPadding={
          topCollisionPadding != null
            ? { top: topCollisionPadding, bottom: VIEWPORT_PAD, left: VIEWPORT_PAD, right: VIEWPORT_PAD }
            : VIEWPORT_PAD
        }
        sticky="partial"
        avoidCollisions
        onOpenAutoFocus={(e) => e.preventDefault()}
        onMouseEnter={onContentMouseEnter}
        onMouseLeave={onContentMouseLeave}
        className={equipPopoverContentClass()}
        data-rarity={equipmentRarity(rarity)}
        style={equipmentRarityStyle(rarity)}
      >
        <div className="equip-popover-heading shrink-0"><span>装备检视</span>
          <Popover.Close aria-label="关闭装备详情" type="button">×</Popover.Close>
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div ref={scrollRef} className={equipPopoverScrollClass}>{children}</div>
          {hasOverflow ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 flex h-7 items-end justify-center bg-gradient-to-t from-[#0b181f] via-[#0b181f]/85 to-transparent pb-0.5"
            >
              <span className="font-mono text-[9px] tracking-wider text-amber-200/70">↓ 可下滑查看完整词缀</span>
            </div>
          ) : null}
        </div>
        {footer ? (
          <div className="shrink-0 border-t border-white/10 bg-[#0b181f]/98 px-2.5 py-2">
            {footer}
          </div>
        ) : null}
        {showArrow ? <Popover.Arrow className="fill-background" width={12} height={7} /> : null}
      </Popover.Content>
    </Popover.Portal>
  );
}

