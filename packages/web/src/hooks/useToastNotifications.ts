import {
  obtainLinesFromPlayerDelta,
  obtainLinesFromSettlement,
  resolveWorldPreset,
  type BattleSettlement,
  type PlayerState,
} from '@moyu/game-core';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  OBTAIN_FLOAT_LINE_MS,
  OBTAIN_FLOAT_STAGGER_MS,
} from '@/components/game/ObtainOverlay';

export function useToastNotifications(playerRef: React.RefObject<PlayerState>) {
  const [notice, setNotice] = useState<string | null>(null);
  const [obtainLines, setObtainLines] = useState<string[] | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const obtainTimerRef = useRef<number | null>(null);

  const dismissNotice = useCallback(() => {
    if (noticeTimerRef.current != null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(null);
  }, []);

  const pushNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current != null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      noticeTimerRef.current = null;
      setNotice(null);
    }, 4200);
  }, []);

  const dismissObtain = useCallback(() => {
    if (obtainTimerRef.current != null) {
      window.clearTimeout(obtainTimerRef.current);
      obtainTimerRef.current = null;
    }
    setObtainLines(null);
  }, []);

  const showObtainLines = useCallback(
    (lines: string[]) => {
      if (!lines.length) return;
      dismissObtain();
      setObtainLines(lines);
      const total =
        OBTAIN_FLOAT_LINE_MS + Math.max(0, lines.length - 1) * OBTAIN_FLOAT_STAGGER_MS;
      obtainTimerRef.current = window.setTimeout(() => {
        obtainTimerRef.current = null;
        setObtainLines(null);
      }, total);
    },
    [dismissObtain],
  );

  const pushObtain = useCallback(
    (before: PlayerState, after: PlayerState) => {
      const preset = resolveWorldPreset(after);
      showObtainLines(obtainLinesFromPlayerDelta(before, after, preset));
    },
    [showObtainLines],
  );

  const pushObtainSettlement = useCallback(
    (settlement: BattleSettlement) => {
      const preset = resolveWorldPreset(playerRef.current);
      showObtainLines(obtainLinesFromSettlement(settlement, preset));
    },
    [playerRef, showObtainLines],
  );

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
    dismissObtain,
    pushNotice,
    pushObtain,
    pushObtainSettlement,
  };
}
