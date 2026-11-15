import { GACHA_LEGENDARY_PITY, RIVER_ERAS, type GachaPullItem } from '@moyu/game-core';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { CAST_LINES, riverCastPlan, type RiverCastBeat } from './gachaRiverMotion';
import type { RevealTone } from './gachaRevealTheme';
import { GachaRiverWaves } from './GachaRiverWaves';

type GachaRiverStageProps = {
  casting?: boolean;
  castItems?: GachaPullItem[];
  onCastComplete?: () => void;
  /** 点底栏投卷时触发，与仪式第 0 拍叠震 */
  pullSurge?: boolean;
  pullTen?: boolean;
  /** 每次投卷 +1，驱动仪式计时（勿用 castItems 作 effect 依赖） */
  ritualId?: number;
  className?: string;
};

const FLOATS = [
  { left: '10%', top: '46%', delay: '0s', dur: '6.5s' },
  { left: '82%', top: '50%', delay: '1.1s', dur: '7.2s' },
  { left: '24%', top: '58%', delay: '2.3s', dur: '5.8s' },
  { left: '70%', top: '54%', delay: '0.6s', dur: '8s' },
];

const MOTES = [
  { left: '18%', top: '52%', delay: '0s' },
  { left: '35%', top: '48%', delay: '0.8s' },
  { left: '52%', top: '55%', delay: '1.4s' },
  { left: '68%', top: '50%', delay: '0.3s' },
  { left: '45%', top: '58%', delay: '2s' },
  { left: '78%', top: '56%', delay: '1.1s' },
];

export function GachaRiverStage({
  casting = false,
  castItems,
  onCastComplete,
  pullSurge = false,
  pullTen = false,
  ritualId = 0,
  className,
}: GachaRiverStageProps) {
  const [beat, setBeat] = useState<RiverCastBeat>(0);
  const [lineIdx, setLineIdx] = useState(0);
  const [tone, setTone] = useState<RevealTone>('common');
  const [focusIdx, setFocusIdx] = useState(0);
  const focusEra = RIVER_ERAS[focusIdx % RIVER_ERAS.length]!;

  useEffect(() => {
    if (casting) return;
    const id = window.setInterval(() => {
      setFocusIdx((i) => (i + 1) % RIVER_ERAS.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, [casting]);

  useEffect(() => {
    if (!casting || ritualId === 0) {
      setBeat(0);
      setLineIdx(0);
      return;
    }
    const items = castItems;
    if (!items?.length || !onCastComplete) {
      const fail = window.setTimeout(() => onCastComplete?.(), 80);
      return () => window.clearTimeout(fail);
    }
    const plan = riverCastPlan(items);
    setTone(plan.tone);
    setBeat(0);
    setLineIdx(0);
    const timers: number[] = [];
    plan.beats.forEach((at, i) => {
      if (i === 0) return;
      timers.push(window.setTimeout(() => setBeat(i as RiverCastBeat), at));
    });
    timers.push(window.setTimeout(() => setLineIdx(1), plan.beats[1]));
    timers.push(window.setTimeout(() => setLineIdx(2), plan.beats[2]));
    timers.push(window.setTimeout(() => onCastComplete(), plan.totalMs));
    return () => timers.forEach(clearTimeout);
    // ritualId 标记一次投卷；castItems 取当次渲染快照
    // eslint-disable-next-line react-hooks/exhaustive-deps -- castItems
  }, [casting, ritualId, onCastComplete]);

  const showCastUi = casting && castItems && castItems.length > 0;

  return (
    <div
      className={cn(
        'gr-stage',
        casting && 'gr-stage--casting',
        showCastUi && `gr-stage--beat-${beat}`,
        showCastUi && `gr-cast-tone-${tone}`,
        pullSurge && 'gr-stage--pull-kick',
        pullTen && 'gr-stage--pull-ten',
        className,
      )}
    >
      <div className="gr-stage-frame" aria-hidden />
      <div className="gr-sky-glow" />

      <div className="gr-era-marquee-wrap" aria-hidden>
        <div className="gr-era-marquee">
          {[...RIVER_ERAS, ...RIVER_ERAS].map((era, i) => (
            <span
              key={`${era}-${i}`}
              className={cn('gr-era-chip', era === focusEra && 'gr-era-chip--focus')}
            >
              {era}
            </span>
          ))}
        </div>
      </div>

      <div className="gr-river-bed">
        <div className="gr-river-depth" />
        <GachaRiverWaves fast={casting} />
        <div className="gr-river-sweep" />
        <div className="gr-river-shine" />
        {MOTES.map((m, i) => (
          <span
            key={i}
            className="gr-river-mote"
            style={{ left: m.left, top: m.top, animationDelay: m.delay }}
          />
        ))}
      </div>

      {FLOATS.map((f, i) => (
        <span
          key={i}
          className="gr-float-scroll"
          style={{
            left: f.left,
            top: f.top,
            animationDelay: f.delay,
            animationDuration: f.dur,
          }}
        />
      ))}

      <div className="gr-altar">
        {!casting ? <span className="gr-altar-ripple" aria-hidden /> : null}
        <span className="gr-altar-ring" />
        <span className="gr-altar-ring gr-altar-ring-outer" />
        <div className="gr-altar-core">
          <div className={cn('gr-scroll-idle', showCastUi && beat >= 2 && 'gr-scroll-sink')} />
          {showCastUi && beat >= 2 ? <div className="gr-cast-vortex" aria-hidden /> : null}
        </div>
        {!casting ? (
          <>
            <p className="gr-altar-caption">千载卷宗沉于长河</p>
            <p className="gr-altar-hint">卷宗随浪起伏 · 待君投帖</p>
            <span className="gr-dock-cue" aria-hidden />
          </>
        ) : null}
      </div>

      {showCastUi ? (
        <>
          <div className="gr-cast-dim" aria-hidden />
          <div className="gr-cast-ticket" />
          <div className="gr-cast-splash" />
          {beat >= 2 ? <div className="gr-cast-flash" aria-hidden /> : null}
          <div className="gr-cast-rise">
            <div className="gr-cast-rise-card" />
          </div>
          <p className="gr-cast-line" key={lineIdx}>{CAST_LINES[lineIdx]}</p>
        </>
      ) : null}
    </div>
  );
}

export function GachaPityBar({ pity }: { pity: number }) {
  const left = Math.max(0, GACHA_LEGENDARY_PITY - pity);
  const pct = Math.min(100, (pity / GACHA_LEGENDARY_PITY) * 100);
  return (
    <div className="gr-pity-bar" role="status">
      <span>绝品保底</span>
      <div className="gr-pity-track">
        <div className="gr-pity-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="gr-pity-strong">{left}</span>
    </div>
  );
}
