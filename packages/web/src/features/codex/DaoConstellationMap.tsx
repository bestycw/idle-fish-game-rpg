import { type DaoResonanceDef, type TraitFamily } from '@moyu/game-core';
import { useMemo } from 'react';

interface StarPoint {
  def: DaoResonanceDef;
  x: number;
  y: number;
  primaryFamily: TraitFamily;
  isCross: boolean;
}

const FAMILY_ANCHORS: Record<TraitFamily, { x: number; y: number; label: string; sub: string; color: string; glow: string }> = {
  twin: { x: 200, y: 56, label: '双生', sub: '墨影', color: '#94b8e8', glow: 'rgba(148,184,232,0.45)' },
  regen: { x: 74, y: 266, label: '再生', sub: '青生', color: '#58d1a0', glow: 'rgba(88,209,160,0.45)' },
  chain: { x: 326, y: 266, label: '连锁', sub: '赤雷', color: '#f0b15a', glow: 'rgba(240,177,90,0.45)' },
};

function computeConstellationPoints(resonances: readonly DaoResonanceDef[]): StarPoint[] {
  const buckets = new Map<string, DaoResonanceDef[]>();
  for (const r of resonances) {
    const sorted = [...r.families].sort().join('_');
    const arr = buckets.get(sorted) ?? [];
    arr.push(r);
    buckets.set(sorted, arr);
  }

  const points: StarPoint[] = [];
  for (const [key, list] of buckets.entries()) {
    const [f1, f2] = key.split('_') as [TraitFamily, TraitFamily];
    const a1 = FAMILY_ANCHORS[f1];
    const a2 = FAMILY_ANCHORS[f2];
    const isSame = f1 === f2;

    list.forEach((def, idx) => {
      if (isSame) {
        // Place same-family resonances in an inner halo around the anchor
        const baseAngle = f1 === 'twin' ? -Math.PI / 2 : f1 === 'regen' ? (Math.PI * 5) / 6 : Math.PI / 6;
        const spread = list.length === 1 ? 0 : ((idx / (list.length - 1)) - 0.5) * 1.15;
        const radius = 34 + (idx % 2) * 12;
        points.push({
          def,
          x: a1.x + Math.cos(baseAngle + spread + Math.PI) * radius,
          y: a1.y + Math.sin(baseAngle + spread + Math.PI) * radius,
          primaryFamily: def.families[0],
          isCross: false,
        });
      } else {
        // Arc stars gracefully along the chord between the two family anchors
        const t = (idx + 1) / (list.length + 1);
        const mx = a1.x + (a2.x - a1.x) * t;
        const my = a1.y + (a2.y - a1.y) * t;
        // Normal vector pushing gently outward/inward for breathing space
        const dx = a2.x - a1.x;
        const dy = a2.y - a1.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const arch = Math.sin(t * Math.PI) * (idx % 2 === 0 ? 22 : -18);
        points.push({
          def,
          x: mx + nx * arch,
          y: my + ny * arch,
          primaryFamily: def.families[0],
          isCross: true,
        });
      }
    });
  }
  return points;
}

export function DaoConstellationMap({
  resonances,
  discoveredSet,
  selectedId,
  onSelect,
}: {
  resonances: readonly DaoResonanceDef[];
  discoveredSet: Set<string>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const points = useMemo(() => computeConstellationPoints(resonances), [resonances]);
  const discoveredCount = discoveredSet.size;

  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg
        viewBox="0 0 400 332"
        className="h-auto w-full max-w-[390px] select-none"
        role="img"
        aria-label="三才道韵共鸣星盘"
      >
        <defs>
          <radialGradient id="dao-disc-bg" cx="50%" cy="52%" r="54%">
            <stop offset="0%" stopColor="#1b2d30" stopOpacity="0.88" />
            <stop offset="62%" stopColor="#0f191c" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#0a1113" stopOpacity="1" />
          </radialGradient>
          <filter id="star-glow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Outer celestial compass disc */}
        <circle cx="200" cy="176" r="146" fill="url(#dao-disc-bg)" stroke="rgba(218,170,96,0.3)" strokeWidth="1.2" />
        <circle cx="200" cy="176" r="134" fill="none" stroke="rgba(218,170,96,0.16)" strokeWidth="0.8" strokeDasharray="3 5" />
        <circle cx="200" cy="176" r="78" fill="none" stroke="rgba(218,170,96,0.14)" strokeWidth="0.8" />

        {/* Slowly rotating Bagua tick ring */}
        <g className="astrolabe-ring-spin" style={{ transformOrigin: '200px 176px' }}>
          {Array.from({ length: 24 }).map((_, i) => {
            const angle = (i * Math.PI * 2) / 24;
            const r1 = i % 3 === 0 ? 137 : 141;
            const r2 = 146;
            return (
              <line
                key={i}
                x1={200 + Math.cos(angle) * r1}
                y1={176 + Math.sin(angle) * r1}
                x2={200 + Math.cos(angle) * r2}
                y2={176 + Math.sin(angle) * r2}
                stroke={i % 3 === 0 ? 'rgba(232,186,108,0.55)' : 'rgba(232,186,108,0.22)'}
                strokeWidth={i % 3 === 0 ? 1.4 : 0.8}
              />
            );
          })}
        </g>

        {/* Sacred triad triangle chords */}
        <polygon
          points="200,56 74,266 326,266"
          fill="rgba(218,170,96,0.03)"
          stroke="rgba(218,170,96,0.22)"
          strokeWidth="1"
          strokeDasharray="4 4"
        />

        {/* Center Taiji emblem */}
        <circle cx="200" cy="186" r="24" fill="rgba(16,28,30,0.9)" stroke="rgba(218,170,96,0.34)" strokeWidth="1" />
        <text
          x="200"
          y="184"
          textAnchor="middle"
          fill="#f2d39b"
          fontSize="12"
          fontFamily="var(--font-display)"
          fontWeight="700"
        >
          道藏
        </text>
        <text
          x="200"
          y="198"
          textAnchor="middle"
          fill="#a8b5b2"
          fontSize="9"
          fontFamily="var(--font-mono)"
        >
          {discoveredCount}/{resonances.length}
        </text>

        {/* Resonance links from star to its two family anchors */}
        {points.map((pt) => {
          const known = discoveredSet.has(pt.def.id);
          const isSel = selectedId === pt.def.id;
          const a1 = FAMILY_ANCHORS[pt.def.families[0]];
          const a2 = FAMILY_ANCHORS[pt.def.families[1]];
          if (!known && !isSel) return null;
          return (
            <g key={`link-${pt.def.id}`}>
              <line
                x1={pt.x}
                y1={pt.y}
                x2={a1.x}
                y2={a1.y}
                stroke={isSel ? '#fbbf24' : 'rgba(232,186,108,0.52)'}
                strokeWidth={isSel ? 1.5 : 0.9}
              />
              {pt.isCross ? (
                <line
                  x1={pt.x}
                  y1={pt.y}
                  x2={a2.x}
                  y2={a2.y}
                  stroke={isSel ? '#fbbf24' : 'rgba(232,186,108,0.52)'}
                  strokeWidth={isSel ? 1.5 : 0.9}
                />
              ) : null}
            </g>
          );
        })}

        {/* 3 Cardinal Dao Nodes */}
        {(Object.entries(FAMILY_ANCHORS) as [TraitFamily, typeof FAMILY_ANCHORS['twin']][]).map(
          ([key, anchor]) => (
            <g key={key}>
              <circle cx={anchor.x} cy={anchor.y} r="23" fill={anchor.glow} opacity="0.22" />
              <circle
                cx={anchor.x}
                cy={anchor.y}
                r="18"
                fill="#101b1d"
                stroke={anchor.color}
                strokeWidth="1.6"
              />
              <text
                x={anchor.x}
                y={anchor.y - 1}
                textAnchor="middle"
                fill={anchor.color}
                fontSize="11"
                fontFamily="var(--font-display)"
                fontWeight="700"
              >
                {anchor.label}
              </text>
              <text
                x={anchor.x}
                y={anchor.y + 10}
                textAnchor="middle"
                fill="rgba(235,232,224,0.72)"
                fontSize="8"
              >
                {anchor.sub}
              </text>
            </g>
          ),
        )}

        {/* 20 Interactive Resonance Stars */}
        {points.map((pt) => {
          const known = discoveredSet.has(pt.def.id);
          const isSel = selectedId === pt.def.id;
          const fill = known ? '#f6c96b' : isSel ? '#f0a656' : 'rgba(186,198,202,0.42)';
          return (
            <g
              key={pt.def.id}
              onClick={() => onSelect(pt.def.id)}
              style={{ cursor: 'pointer' }}
              role="button"
              tabIndex={0}
              aria-label={known ? `已收录共鸣：${pt.def.name}` : `未实证共鸣星位`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(pt.def.id);
                }
              }}
            >
              {/* Generous invisible hit area */}
              <circle cx={pt.x} cy={pt.y} r="13" fill="transparent" />
              {isSel ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="10"
                  fill="rgba(251,191,36,0.18)"
                  stroke="#fbbf24"
                  strokeWidth="1.2"
                />
              ) : null}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={known ? 5.6 : isSel ? 4.8 : 3.6}
                fill={fill}
                stroke={known ? '#fff5dc' : 'rgba(255,255,255,0.3)'}
                strokeWidth={known ? 1.2 : 0.7}
                filter={known || isSel ? 'url(#star-glow)' : undefined}
              />
              {known ? (
                <text
                  x={pt.x}
                  y={pt.y - 9}
                  textAnchor="middle"
                  fill="#fde6b2"
                  fontSize="8.5"
                  fontWeight="600"
                >
                  {pt.def.name}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-center text-[11px] text-amber-200/75">
        点击任意星点查看玉简线索 · 鎏金星轨代表已实证收录
      </p>
    </div>
  );
}
