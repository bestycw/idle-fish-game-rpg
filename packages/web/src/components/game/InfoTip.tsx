import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * 交互式玉简浮窗（桌面端鼠标悬停即现 + 点击固定，移动端轻触展开）：
 * 用于将大段机制说明从主画面剥离，保持文字修仙页面的极简留白与呼吸感。
 */
export function InfoTip({
  label,
  title,
  body,
  meta,
  className = '',
  iconOnly = false,
  tone = 'amber',
}: {
  label?: ReactNode;
  title: string;
  body: ReactNode;
  meta?: string;
  className?: string;
  iconOnly?: boolean;
  tone?: 'amber' | 'sky' | 'emerald' | 'rose' | 'stone';
}) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; above: boolean; inModal: boolean } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const open = pinned || hovered;

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const updatePos = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = Math.min(288, window.innerWidth - 24);
    const spaceBelow = window.innerHeight - rect.bottom;
    const above = spaceBelow < 160 && rect.top > 160;
    const rawLeft = rect.left + rect.width / 2 - popW / 2;
    const left = Math.max(12, Math.min(window.innerWidth - popW - 12, rawLeft));
    const top = above ? rect.top - 8 : rect.bottom + 8;
    const inModal = Boolean(el.closest('[role="dialog"], [aria-modal="true"], .z-50'));
    setPos({ top, left, above, inModal });
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onDocClick = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (triggerRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setPinned(false);
      setHovered(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinned(false);
        setHovered(false);
      }
    };
    const onScroll = () => updatePos();
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [open, updatePos]);

  const scheduleHoverOpen = (pointerType?: string) => {
    if (pointerType && pointerType !== 'mouse') return;
    clearTimers();
    if (open) {
      setHovered(true);
      return;
    }
    openTimerRef.current = window.setTimeout(() => {
      updatePos();
      setHovered(true);
    }, 80);
  };

  const scheduleHoverClose = (pointerType?: string) => {
    if (pointerType && pointerType !== 'mouse') return;
    clearTimers();
    closeTimerRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 150);
  };

  // 全站说明浮窗统一克制暖灰/淡金语义，不再出现蓝/绿/粉彩虹虚线干扰主按钮识别
  const toneCls: Record<string, string> = {
    amber: 'text-amber-100/90 border-amber-300/30 hover:border-amber-300/75 hover:text-amber-100',
    sky: 'text-stone-200 border-white/25 hover:border-amber-300/65 hover:text-amber-100',
    emerald: 'text-stone-200 border-white/25 hover:border-amber-300/65 hover:text-amber-100',
    rose: 'text-stone-200 border-white/25 hover:border-amber-300/65 hover:text-amber-100',
    stone: 'text-stone-300 border-white/20 hover:border-amber-300/60 hover:text-amber-100',
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-label={`查看说明：${title}`}
        onPointerEnter={(e) => scheduleHoverOpen(e.pointerType)}
        onPointerLeave={(e) => scheduleHoverClose(e.pointerType)}
        onClick={(e) => {
          e.stopPropagation();
          clearTimers();
          updatePos();
          setPinned((v) => {
            const next = !v;
            if (!next) setHovered(false);
            return next;
          });
        }}
        className={
          iconOnly
            ? `inline-flex h-7 w-7 sm:h-6 sm:w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/20 text-[11px] leading-none text-stone-400 transition hover:border-amber-300/70 hover:text-amber-200 ${className}`
            : `inline-flex min-h-[28px] max-w-full cursor-pointer items-center gap-1 border-b border-dotted pb-px text-left text-xs leading-tight transition ${toneCls[tone]} ${className}`
        }
      >
        {iconOnly ? (
          <span aria-hidden="true">?</span>
        ) : (
          <>
            <span className="min-w-0">{label ?? title}</span>
            <span className="shrink-0 whitespace-nowrap text-[10px] text-stone-400/80" aria-hidden="true">?</span>
          </>
        )}
      </button>

      {open && pos
        ? createPortal(
            <div
              ref={popRef}
              role="dialog"
              aria-label={title}
              onPointerEnter={(e) => scheduleHoverOpen(e.pointerType)}
              onPointerLeave={(e) => scheduleHoverClose(e.pointerType)}
              style={{
                position: 'fixed',
                top: pos.top,
                left: pos.left,
                width: Math.min(288, window.innerWidth - 24),
                transform: pos.above ? 'translateY(-100%)' : undefined,
                zIndex: pos.inModal ? 130 : 48,
              }}
              className="rounded-xl border border-amber-400/45 bg-[#0d1b21]/98 p-3 text-xs text-stone-200 shadow-[0_14px_36px_rgba(0,0,0,0.72)] backdrop-blur-md"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2 border-b border-white/[0.08] pb-1.5">
                <strong className="font-display text-xs font-bold tracking-wide text-amber-100">{title}</strong>
                <button
                  type="button"
                  onClick={() => {
                    clearTimers();
                    setPinned(false);
                    setHovered(false);
                  }}
                  className="text-[11px] leading-none text-stone-400 hover:text-amber-200"
                  aria-label="关闭说明"
                >
                  ✕
                </button>
              </div>
              <div className="mt-2 space-y-1 text-[11px] leading-relaxed text-stone-300/95">{body}</div>
              {meta ? (
                <div className="mt-2 border-t border-white/[0.06] pt-1.5 text-[10px] text-amber-300/85">{meta}</div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
