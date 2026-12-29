import {
  obtainLinesFromPlayerDelta,
  obtainLinesFromSettlement,
  resolveWorldPreset,
  type BattleSettlement,
  type PlayerState,
} from '@moyu/game-core';
import { useEffect, useRef, useState } from 'react';
import {
  OBTAIN_FLOAT_LINE_MS,
  OBTAIN_FLOAT_STAGGER_MS,
} from '@/components/game/ObtainOverlay';

export function useToastNotifications(playerRef: React.RefObject<PlayerState>) {
  const [notice, setNotice] = useState<string | null>(null);
  const [obtainLines, setObtainLines] = useState<string[] | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const obtainTimerRef = useRef<number | null>(null);

  const dismissNotice = () => {
    if (noticeTimerRef.current != null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(null);
  };

  const pushNotice = (msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current != null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => dismissNotice(), 3000);
  };

  const dismissObtain = () => {
    if (obtainTimerRef.current != null) {
      window.clearTimeout(obtainTimerRef.current);
      obtainTimerRef.current = null;
    }
    setObtainLines(null);
  };

  const showObtainLines = (lines: string[]) => {
    if (!lines.length) return;
    dismissObtain();
    setObtainLines(lines);
    const total =
      OBTAIN_FLOAT_LINE_MS + Math.max(0, lines.length - 1) * OBTAIN_FLOAT_STAGGER_MS;
    obtainTimerRef.current = window.setTimeout(() => dismissObtain(), total);
  };

  const pushObtain = (before: PlayerState, after: PlayerState) => {
    const preset = resolveWorldPreset(after);
    showObtainLines(obtainLinesFromPlayerDelta(before, after, preset));
  };

  const pushObtainSettlement = (settlement: BattleSettlement) => {
    const preset = resolveWorldPreset(playerRef.current);
    showObtainLines(obtainLinesFromSettlement(settlement, preset));
  };

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current != null) window.clearTimeout(noticeTimerRef.current);
      if (obtainTimerRef.current != null) window.clearTimeout(obtainTimerRef.current);
    };
  }, []);

  return {
    notice,
    obtainLines,
    dismissNotice,
    pushNotice,
    pushObtain,
    pushObtainSettlement,
  };
}
