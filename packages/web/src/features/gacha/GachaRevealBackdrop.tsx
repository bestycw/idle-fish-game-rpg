import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function GachaRevealBackdrop({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('gx-screen fixed inset-0 z-[200] flex flex-col text-foreground', className)}>
      {children}
    </div>
  );
}
