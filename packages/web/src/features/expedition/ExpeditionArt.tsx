import type { ExpeditionNodeKind, ExpeditionRealmId } from '@moyu/game-core';

export function RealmEmblemSvg({ realmId, active }: { realmId: ExpeditionRealmId; active: boolean }) {
  const accent = active ? '#f6c86e' : '#a7bdb6';
  const ink = active ? '#fde8b8' : '#d2e0da';

  if (realmId === 'realm_oil_cavern') {
    return (
      <svg viewBox="0 0 64 42" className="h-9 w-14 shrink-0" aria-hidden="true">
        <path d="M16 34 C16 20 22 14 32 14 C42 14 48 20 48 34 Z" fill="rgba(245,158,11,0.14)" stroke={accent} strokeWidth="1.6" />
        <path d="M22 14 L42 14 M19 34 L45 34 M24 34 L21 39 M40 34 L43 39" stroke={ink} strokeWidth="1.6" strokeLinecap="round" />
        <path d="M32 4 C35 9 37 12 32 18 C27 12 29 9 32 4 Z" fill="rgba(248,113,113,0.45)" stroke="#fca5a5" strokeWidth="1.2" />
        <circle cx="32" cy="24" r="4" fill="none" stroke={accent} strokeWidth="1.2" strokeDasharray="2 2" />
      </svg>
    );
  }

  if (realmId === 'realm_raven_cliff') {
    return (
      <svg viewBox="0 0 64 42" className="h-9 w-14 shrink-0" aria-hidden="true">
        <path d="M4 38 L22 10 L34 26 L44 14 L60 38 Z" fill="rgba(148,184,232,0.12)" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M34 4 L28 17 L35 17 L29 29" fill="none" stroke="#fbbf24" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M10 12 Q15 9 20 12 M44 8 Q49 5 54 8" fill="none" stroke={accent} strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }

  if (realmId === 'realm_blood_tomb') {
    return (
      <svg viewBox="0 0 64 42" className="h-9 w-14 shrink-0" aria-hidden="true">
        <path d="M16 36 L26 8 L38 8 L48 36 Z" fill="rgba(225,29,72,0.14)" stroke={ink} strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M32 6 L32 34 M24 20 L40 20" stroke="#fb7185" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="32" cy="15" r="3" fill="#f43f5e" opacity="0.85" />
      </svg>
    );
  }

  if (realmId === 'realm_mirror_realm') {
    return (
      <svg viewBox="0 0 64 42" className="h-9 w-14 shrink-0" aria-hidden="true">
        <polygon points="32,4 50,21 32,38 14,21" fill="rgba(167,139,250,0.14)" stroke={accent} strokeWidth="1.5" />
        <polygon points="32,11 42,21 32,31 22,21" fill="none" stroke={ink} strokeWidth="1.3" strokeDasharray="2 2" />
        <circle cx="32" cy="21" r="2.8" fill={accent} />
      </svg>
    );
  }

  if (realmId === 'realm_void_abyss') {
    return (
      <svg viewBox="0 0 64 42" className="h-9 w-14 shrink-0" aria-hidden="true">
        <circle cx="32" cy="21" r="16" fill="rgba(248,113,113,0.1)" stroke={accent} strokeWidth="1.4" strokeDasharray="4 3" />
        <circle cx="32" cy="21" r="10" fill="rgba(251,191,36,0.1)" stroke={ink} strokeWidth="1.4" />
        <circle cx="32" cy="21" r="4" fill="#f87171" opacity="0.9" />
        <path d="M12 21 A20 10 0 0 1 52 21" fill="none" stroke="#fbbf24" strokeWidth="1.2" />
      </svg>
    );
  }

  // realm_shield_corridor
  return (
    <svg viewBox="0 0 64 42" className="h-9 w-14 shrink-0" aria-hidden="true">
      <path d="M32 5 L49 12 V24 C49 32 41 37 32 40 C23 37 15 32 15 24 V12 Z" fill="rgba(230,190,114,0.12)" stroke={ink} strokeWidth="1.6" />
      <path d="M32 11 V33 M22 20 H42" stroke={accent} strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="32" cy="20" r="3" fill={accent} />
    </svg>
  );
}

export function DemonForgeAltarSvg({
  infusedCount,
  maxCap,
  pressureMultiplier,
  relicBonusChance,
}: {
  infusedCount: number;
  maxCap: number;
  pressureMultiplier: number;
  relicBonusChance: number;
}) {
  const hot = infusedCount > 0;
  const slots = Array.from({ length: maxCap }, (_, i) => i);

  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg viewBox="0 0 160 148" className="h-32 w-36 shrink-0 select-none" aria-hidden="true">
        <defs>
          <radialGradient id="forge-core" cx="50%" cy="54%" r="48%">
            <stop offset="0%" stopColor={hot ? '#ef4444' : '#d97706'} stopOpacity={hot ? '0.52' : '0.24'} />
            <stop offset="68%" stopColor="#1b1414" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#120f12" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="80" cy="74" r="64" fill="url(#forge-core)" className={hot ? 'furnace-breathe' : undefined} />
        <circle cx="80" cy="74" r="56" fill="none" stroke={hot ? 'rgba(248,113,113,0.45)' : 'rgba(218,170,96,0.3)'} strokeWidth="1.2" strokeDasharray="4 4" />
        <circle cx="80" cy="74" r="42" fill="none" stroke="rgba(218,170,96,0.28)" strokeWidth="1" />

        {/* Ritual cauldron silhouette */}
        <path
          d="M54 64 H106 L101 94 C99 102 91 107 80 107 C69 107 61 102 59 94 Z"
          fill="#1b1a1e"
          stroke={hot ? '#f87171' : '#e2a04a'}
          strokeWidth="1.6"
        />
        <path d="M50 60 H110 M62 106 L57 118 M98 106 L103 118" stroke="#d4a259" strokeWidth="1.8" strokeLinecap="round" />
        <path
          d="M80 42 C87 52 90 58 80 68 C70 58 73 52 80 42 Z"
          fill={hot ? 'rgba(239,68,68,0.65)' : 'rgba(245,158,11,0.35)'}
          stroke={hot ? '#fca5a5' : '#fde68a'}
          strokeWidth="1.1"
        />

        {/* Pressure label inside cauldron & relic bonus below (hide +0% visual noise) */}
        <text x="80" y="88" textAnchor="middle" fill="#fef3c7" fontSize="13.5" fontFamily="var(--font-mono)" fontWeight="700">
          ×{pressureMultiplier.toFixed(2)}
        </text>
        {relicBonusChance > 0 ? (
          <text x="80" y="136" textAnchor="middle" fill={hot ? '#fda4af' : '#fcd34d'} fontSize="10" fontFamily="var(--font-mono)" fontWeight="600">
            奇物掉率 +{Math.round(relicBonusChance * 100)}%
          </text>
        ) : null}

        {/* Orbiting infusion sockets */}
        {slots.map((idx) => {
          const angle = -Math.PI * 0.8 + (idx / Math.max(1, maxCap - 1)) * (Math.PI * 0.6);
          const x = 80 + Math.cos(angle) * 56;
          const y = 74 + Math.sin(angle) * 56;
          const lit = idx < infusedCount;
          return (
            <g key={idx}>
              <circle
                cx={x}
                cy={y}
                r={lit ? 7 : 5.5}
                fill={lit ? '#dc2626' : '#181c20'}
                stroke={lit ? '#fde68a' : 'rgba(218,170,96,0.45)'}
                strokeWidth="1.4"
              />
              <text x={x} y={y + 3} textAnchor="middle" fill={lit ? '#fff7ed' : '#a8a29e'} fontSize="8" fontFamily="var(--font-display)">
                {lit ? '魔' : '空'}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function NodeSigilSvg({ kind }: { kind: ExpeditionNodeKind }) {
  const common = 'h-6 w-6 shrink-0';
  // 全站克制玄墨鎏金单色微符（彻底消除旧版高饱和绿/青/粉/橙彩虹杂色）
  switch (kind) {
    case 'elite':
      return (
        <svg viewBox="0 0 32 32" className={common} aria-hidden="true">
          <polygon points="16,3.5 27.5,11 23.5,26.5 8.5,26.5 4.5,11" fill="rgba(226,185,108,0.10)" stroke="#e2b96c" strokeWidth="1.5" />
          <path d="M11.5 13.5 L15 17 M20.5 13.5 L17 17 M12 21.5 H20" stroke="#f5e6c4" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'stele':
      return (
        <svg viewBox="0 0 32 32" className={common} aria-hidden="true">
          <path d="M9.5 27.5 V9.5 C9.5 6.5 12.2 4.5 16 4.5 C19.8 4.5 22.5 6.5 22.5 9.5 V27.5 Z" fill="rgba(226,185,108,0.08)" stroke="#d4b378" strokeWidth="1.5" />
          <path d="M13 11.5 H19 M13 16 H19 M14 20.5 H18" stroke="#e9dec4" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'anomaly':
      return (
        <svg viewBox="0 0 32 32" className={common} aria-hidden="true">
          <circle cx="16" cy="16" r="10.5" fill="rgba(226,185,108,0.09)" stroke="#e2b96c" strokeWidth="1.5" strokeDasharray="3.5 2.5" />
          <circle cx="16" cy="16" r="4" fill="rgba(200,75,62,0.85)" />
        </svg>
      );
    case 'campfire':
      return (
        <svg viewBox="0 0 32 32" className={common} aria-hidden="true">
          <path d="M16 5.5 C20.5 11 22 15.8 16 22.2 C10 15.8 11.5 11 16 5.5 Z" fill="rgba(238,230,211,0.08)" stroke="#d9d1bf" strokeWidth="1.5" />
          <path d="M9.5 25.5 L22.5 25.5" stroke="#a8b5ae" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'merchant':
      return (
        <svg viewBox="0 0 32 32" className={common} aria-hidden="true">
          <circle cx="16" cy="16" r="10.5" fill="rgba(226,185,108,0.08)" stroke="#d4b378" strokeWidth="1.5" />
          <rect x="12.5" y="12.5" width="7" height="7" fill="none" stroke="#f0dba8" strokeWidth="1.5" />
        </svg>
      );
    case 'retreat':
      return (
        <svg viewBox="0 0 32 32" className={common} aria-hidden="true">
          <circle cx="16" cy="16" r="10.5" fill="rgba(238,230,211,0.06)" stroke="#a8b5ae" strokeWidth="1.45" />
          <path d="M11 16 H21 M16 11.5 L20.8 16 L16 20.5" fill="none" stroke="#e9dec4" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'boss':
      return (
        <svg viewBox="0 0 32 32" className={common} aria-hidden="true">
          <path d="M5.5 10.5 L11.5 15 L16 6.5 L20.5 15 L26.5 10.5 L23.5 24.5 H8.5 Z" fill="rgba(184,59,46,0.22)" stroke="#d4685c" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 32 32" className={common} aria-hidden="true">
          <path d="M8.5 23.5 L23.5 8.5 M18 8.5 H23.5 V14 M8.5 14.5 L17.5 23.5" fill="none" stroke="#c8d0cb" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}
