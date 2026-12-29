/** 单条飘字时长（与 index.css `game-obtain-float-line` 一致） */
export const OBTAIN_FLOAT_LINE_MS = 2400;
export const OBTAIN_FLOAT_STAGGER_MS = 130;

type ObtainOverlayProps = {
  lines: string[];
};

/**
 * 居中逐条上浮飘字：无遮罩、无模糊、不挡操作（pointer-events-none）。
 */
export function ObtainOverlay({ lines }: ObtainOverlayProps) {
  if (!lines.length) return null;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center"
    >
      <div className="flex flex-col items-center gap-2.5 px-4">
        {lines.map((line, i) => (
          <p
            key={`${line}-${i}`}
            className="game-obtain-float-line m-0 inline-flex max-w-[calc(100vw-2rem)] items-center rounded-md border border-primary/25 bg-card px-4 py-1.5 font-display text-[15px] sm:text-base"
            style={{ animationDelay: `${i * (OBTAIN_FLOAT_STAGGER_MS / 1000)}s` }}
          >
            <span className="text-amber-800/95">获得</span>
            <span className="ml-2 break-words text-foreground">{line}</span>
          </p>
        ))}
      </div>
    </div>
  );
}
