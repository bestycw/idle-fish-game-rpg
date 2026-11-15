import { cn } from '@/lib/utils';

type GachaRiverWavesProps = {
  fast?: boolean;
  className?: string;
};

/** 河面 SVG 波浪（替代斜纹贴图） */
export function GachaRiverWaves({ fast = false, className }: GachaRiverWavesProps) {
  return (
    <svg
      className={cn('gr-river-waves', fast && 'gr-river-waves--fast', className)}
      viewBox="0 0 800 160"
      preserveAspectRatio="none"
      aria-hidden
    >
      <defs>
        <linearGradient id="grWaveG1" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="rgba(160, 210, 255, 0.22)" />
          <stop offset="100%" stopColor="rgba(40, 80, 130, 0.05)" />
        </linearGradient>
        <linearGradient id="grWaveG2" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="rgba(226, 160, 74, 0.12)" />
          <stop offset="100%" stopColor="rgba(20, 40, 70, 0.02)" />
        </linearGradient>
      </defs>
      <g className="gr-wave-layer gr-wave-layer-a">
        <path
          fill="url(#grWaveG1)"
          d="M0,72 C80,48 160,96 240,72 S400,48 480,72 640,96 720,72 800,80 L800,160 L0,160 Z"
        />
        <path
          fill="none"
          stroke="rgba(180, 220, 255, 0.35)"
          strokeWidth="1.2"
          d="M0,72 C80,48 160,96 240,72 S400,48 480,72 640,96 720,72 800,80"
        />
      </g>
      <g className="gr-wave-layer gr-wave-layer-b">
        <path
          fill="url(#grWaveG2)"
          d="M0,98 C100,118 200,78 300,98 S500,118 600,88 700,108 800,94 L800,160 L0,160 Z"
        />
        <path
          fill="none"
          stroke="rgba(226, 160, 74, 0.22)"
          strokeWidth="1"
          d="M0,98 C100,118 200,78 300,98 S500,118 600,88 700,108 800,94"
        />
      </g>
    </svg>
  );
}
