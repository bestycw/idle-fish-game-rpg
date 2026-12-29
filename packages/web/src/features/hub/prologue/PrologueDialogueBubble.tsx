import { cn } from '@/lib/utils';

type DialogueSide = 'player' | 'npc';

function resolveSide(speaker?: string): DialogueSide {
  if (speaker === '你' || speaker === '我') return 'player';
  return 'npc';
}

function avatarLabel(speaker?: string, side?: DialogueSide): string {
  if (side === 'player') return '我';
  if (speaker === '老板') return '老';
  if (speaker === '系统' || speaker === '说明书') return '系';
  return (speaker?.slice(0, 1) ?? '?');
}

function roleCaption(speaker?: string, side?: DialogueSide): string {
  if (side === 'player') return '你';
  if (speaker === '老板') return '老板 · 语音';
  if (speaker === '系统') return '系统 · 冷嘲';
  return speaker ?? '对话';
}

export function PrologueDialogueBubble({
  speaker,
  text,
  className,
  style,
}: {
  speaker?: string;
  text: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const side = resolveSide(speaker);
  const isPlayer = side === 'player';

  return (
    <div
      className={cn(
        'prologue-line-in flex max-w-[96%] gap-2.5',
        isPlayer ? 'ml-auto flex-row-reverse' : 'mr-auto flex-row',
        className,
      )}
      style={style}
    >
      <div
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-sm font-medium text-foreground',
        )}
        aria-hidden
      >
        {avatarLabel(speaker, side)}
      </div>

      <div className={cn('min-w-0 max-w-[min(100%,18rem)]', isPlayer ? 'items-end' : 'items-start')}>
        <p
          className={cn(
            'mb-1 font-mono text-[10px] tracking-wide',
            isPlayer ? 'text-right text-muted-foreground' : 'text-left text-muted-foreground',
          )}
        >
          {roleCaption(speaker, side)}
        </p>
        <div
          className={cn(
            'prologue-dialogue-bubble relative rounded-md border border-border bg-card px-3.5 py-2.5 text-sm leading-relaxed text-foreground sm:text-[15px]',
          )}
        >
          <p>{text}</p>
        </div>
      </div>
    </div>
  );
}
