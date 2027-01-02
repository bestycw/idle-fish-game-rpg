import type { ExpeditionNode } from '@moyu/game-core';

const CN_LAYER = ['', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];

/**
 * 秘境纤细横卷进度脉络（由 160px 大画布压为 ~36px 紧凑单行，为下方选签与队伍释放主视野）
 */
export function ExpeditionStarMap({
  depth,
  maxDepth,
  choices,
  canClickChoices,
}: {
  depth: number;
  maxDepth: number;
  choices: readonly ExpeditionNode[];
  canClickChoices: boolean;
  onPickNode: (nodeId: string) => void;
}) {
  return (
    <div
      className="flex items-center gap-1.5 border-y border-white/[0.06] py-2"
      aria-label="秘境进度脉络"
    >
      {Array.from({ length: maxDepth }, (_, i) => {
        const layer = i + 1;
        const passed = layer < depth;
        const current = layer === depth;
        const isBoss = layer === maxDepth;

        return (
          <div
            key={layer}
            className={
              i === 0
                ? 'flex shrink-0 items-center'
                : 'flex min-w-0 flex-1 items-center gap-1.5'
            }
          >
            {i > 0 ? (
              <span
                className={`h-px flex-1 ${
                  passed || current ? 'bg-amber-300/55' : 'bg-white/[0.12]'
                }`}
                aria-hidden="true"
              />
            ) : null}

            <div
              className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] transition ${
                current
                  ? 'bg-amber-400/16 font-semibold text-amber-200 ring-1 ring-amber-300/40'
                  : passed
                    ? 'bg-white/[0.04] text-amber-200/75'
                    : isBoss
                      ? 'bg-[#a62b22]/18 text-rose-200/90'
                      : 'text-stone-500'
              }`}
              title={isBoss ? `第${layer}层 · 终层魔主` : `第${layer}层`}
            >
              {passed ? (
                <span aria-hidden="true">✓</span>
              ) : isBoss ? (
                <span className="font-display">{current ? '终层·魔主' : '魔主'}</span>
              ) : (
                <span className="font-display">{CN_LAYER[layer] ?? layer}</span>
              )}
              {current && canClickChoices && choices.length > 0 && !isBoss ? (
                <span className="hidden text-[9px] text-amber-300/80 sm:inline">
                  · {choices.length}岔
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
