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
            className="game-obtain-float-line m-0 inline-flex items-center whitespace-nowrap rounded-md border border-amber-500/25 bg-[rgba(10,14,22,0.88)] px-4 py-1.5 font-display text-[15px] shadow-[0_4px_20px_rgba(0,0,0,0.45)] sm:text-base"
            style={{ animationDelay: `${i * (OBTAIN_FLOAT_STAGGER_MS / 1000)}s` }}
          >
            <span className="text-amber-300/95">获得</span>
            <span className="ml-2 text-[#fff8ec]">{line}</span>
          </p>
        ))}
      </div>
    </div>
  );
}
