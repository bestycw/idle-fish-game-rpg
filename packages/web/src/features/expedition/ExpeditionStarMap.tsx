import type { ExpeditionNode, ExpeditionNodeKind } from '@moyu/game-core';

const KIND_ICON: Record<ExpeditionNodeKind, { glyph: string; label: string; tone: string }> = {
  skirmish: { glyph: '⚔', label: '战斗', tone: '#cbd5e1' },
  elite: { glyph: '炎', label: '精英', tone: '#fb923c' },
  stele: { glyph: '碑', label: '奇遇', tone: '#fbbf24' },
  anomaly: { glyph: '异', label: '异象', tone: '#fb7185' },
  campfire: { glyph: '泉', label: '营火', tone: '#34d399' },
  merchant: { glyph: '商', label: '行脚商', tone: '#fde047' },
  retreat: { glyph: '阵', label: '撤离阵', tone: '#22d3ee' },
  boss: { glyph: '魔', label: '魔主', tone: '#f87171' },
};

/**
 * 秘境「山海迷雾分支星图」：
 * 一眼看清整趟 6~8 层路线拓扑、已走路径、当前可点发光分支与终层魔主山巅。
 */
export function ExpeditionStarMap({
  depth,
  maxDepth,
  choices,
  canClickChoices,
  onPickNode,
}: {
  depth: number;
  maxDepth: number;
  choices: readonly ExpeditionNode[];
  canClickChoices: boolean;
  onPickNode: (nodeId: string) => void;
}) {
  const width = 740;
  const height = 186;
  const padX = 48;
  const stepX = maxDepth > 1 ? (width - padX * 2) / (maxDepth - 1) : 0;

  const xOf = (layer: number) => padX + (layer - 1) * stepX;
  const yRows = (count: number): number[] => {
    if (count === 1) return [height / 2];
    if (count === 2) return [height * 0.3, height * 0.7];
    return [32, 90, 148];
  };

  const currentYs = yRows(Math.max(1, choices.length));

  return (
    <div className="overflow-x-auto border-y border-amber-400/10 bg-gradient-to-r from-transparent via-[#071317]/65 to-transparent py-1">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mx-auto h-[146px] min-w-[460px] w-full max-w-[780px] select-none"
        aria-label="秘境分支星图"
      >
        <defs>
          <radialGradient id="node-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* 层间连接线 */}
        {Array.from({ length: maxDepth - 1 }, (_, i) => {
          const fromLayer = i + 1;
          const toLayer = i + 2;
          const x1 = xOf(fromLayer);
          const x2 = xOf(toLayer);
          const fromYs = fromLayer === depth ? currentYs : [height / 2];
          const toYs = toLayer === depth ? currentYs : toLayer === maxDepth ? [height / 2] : [height * 0.3, height * 0.7];
          const passed = toLayer <= depth;

          return fromYs.flatMap((y1, fi) =>
            toYs.map((y2, ti) => (
              <path
                key={`e-${fromLayer}-${fi}-${toLayer}-${ti}`}
                d={`M ${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`}
                fill="none"
                stroke={
                  passed
                    ? 'rgba(251, 191, 36, 0.7)'
                    : fromLayer === depth || toLayer === depth
                      ? 'rgba(251, 191, 36, 0.38)'
                      : 'rgba(148, 163, 184, 0.16)'
                }
                strokeWidth={passed ? 2 : 1.3}
                strokeDasharray={passed ? undefined : '4 4'}
              />
            )),
          );
        })}

        {/* 各层节点 */}
        {Array.from({ length: maxDepth }, (_, i) => {
          const layer = i + 1;
          const cx = xOf(layer);

          // 1. 当前层：绘制真实可交互的发光岔路节点
          if (layer === depth && choices.length > 0) {
            return choices.map((node, idx) => {
              const cy = currentYs[idx] ?? height / 2;
              const meta = KIND_ICON[node.kind];
              return (
                <g
                  key={node.id}
                  onClick={() => {
                    if (canClickChoices) onPickNode(node.id);
                  }}
                  className={canClickChoices ? 'cursor-pointer' : undefined}
                >
                  <circle cx={cx} cy={cy} r="22" fill="url(#node-glow)" />
                  <circle
                    cx={cx}
                    cy={cy}
                    r="14"
                    fill="#14292e"
                    stroke={meta.tone}
                    strokeWidth="2.2"
                  />
                  <text
                    x={cx}
                    y={cy + 4}
                    textAnchor="middle"
                    fill={meta.tone}
                    fontSize="12"
                    fontWeight="700"
                  >
                    {meta.glyph}
                  </text>
                  <text
                    x={cx}
                    y={cy + 25}
                    textAnchor="middle"
                    fill="#fde68a"
                    fontSize="10"
                    fontWeight="600"
                  >
                    {meta.label}
                  </text>
                </g>
              );
            });
          }

          // 2. 已通关层
          if (layer < depth) {
            return (
              <g key={`p-${layer}`}>
                <circle cx={cx} cy={height / 2} r="11" fill="#7f1d1d" stroke="#fbbf24" strokeWidth="1.6" />
                <text x={cx} y={height / 2 + 4} textAnchor="middle" fill="#fef3c7" fontSize="10" fontWeight="700">
                  ✓
                </text>
                <text x={cx} y={height - 10} textAnchor="middle" fill="rgba(203,213,225,0.6)" fontSize="9">
                  第{layer}层
                </text>
              </g>
            );
          }

          // 3. 终层魔主峰顶
          if (layer === maxDepth) {
            return (
              <g key={`boss-${layer}`}>
                <circle cx={cx} cy={height / 2} r="16" fill="#3b1218" stroke="#f87171" strokeWidth="1.8" />
                <text x={cx} y={height / 2 + 5} textAnchor="middle" fill="#fecaca" fontSize="13" fontWeight="700">
                  魔
                </text>
                <text x={cx} y={height / 2 + 29} textAnchor="middle" fill="#fca5a5" fontSize="10" fontWeight="600">
                  终层魔主
                </text>
              </g>
            );
          }

          // 4. 迷雾未知层
          return [height * 0.3, height * 0.7].map((cy, mi) => (
            <g key={`fog-${layer}-${mi}`}>
              <circle cx={cx} cy={cy} r="9" fill="#0f2126" stroke="rgba(148,163,184,0.28)" strokeWidth="1.2" />
              <text x={cx} y={cy + 3.5} textAnchor="middle" fill="rgba(148,163,184,0.45)" fontSize="10">
                ?
              </text>
            </g>
          ));
        })}
      </svg>
    </div>
  );
}
